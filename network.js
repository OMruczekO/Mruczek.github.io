// ============================================================================
// NETWORK.JS — Pełny WebRTC Mesh (PeerJS + BroadcastChannel), Room Probe,
// Limit 2 graczy/drużynę, 1 Kapitan/drużynę, Przydział przez Hosta,
// Atomowa migracja slotów, Heartbeat & Auto-Reconnect, Anti-Cheat, Audio VAD
// ============================================================================

window.TurniejNet = (() => {
  const PEER_PREFIX = "tog26-";
  const MAX_PER_TEAM = 2;
  const MAX_IMAGE_DATAURL_LEN = 1_500_000;
  const SAFE_IMAGE_DATAURL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i;
  const HEARTBEAT_INTERVAL_MS = 5000;
  const PEER_TIMEOUT_MS = 30000;

  let role = "locked"; // "locked" | "host" | "player"
  let roomCode = "";
  let isRoomActive = false;
  let transport = "none"; // "none" | "local" | "peerjs" | "both"
  let connectionState = "idle"; // "idle" | "connecting" | "connected" | "reconnecting" | "disconnected"

  let mySlot = {
    slotKey: "entry",
    teamIdx: -1,
    playerIdx: -1,
    name: "Gospodarz",
    isCaptain: false
  };

  let peer = null;
  let myPeerId = "";
  let hostConn = null;
  let clientConns = new Map();
  let activeMediaCalls = new Map();
  let bc = null;
  let probeBc = null;
  let probePeer = null;
  let probePeerTimer = null;
  let probeTimeoutTimer = null;
  let joinPeerTimer = null;
  let joinAttemptToken = 0;
  let hostReconnectTimer = null;
  let playerReconnectTimer = null;
  let playerSignalingReconnectTimer = null;
  let heartbeatInterval = null;
  let lastSeenAtByPeer = new Map();
  let lastHostSeenAt = 0;
  let myLocalId = "cli_" + Math.random().toString(36).slice(2, 9);
  const localRTCPeers = new Map();
  const localRTCIceQueues = new Map();

  let connectedPeers = new Map(); // id -> { id, peerId, slotKey, teamIdx, playerIdx, name, avatar, isCaptain }
  const streamsBySlot = new Map();
  const remoteStreamByPeerKey = new Map(); // peerId / remoteId -> MediaStream (przetrwa zamianę slotów 1:1!)
  const speakingBySlot = new Map();
  const vadMonitors = new Map();
  const remoteAudioEls = new Map();

  let moderationBySlot = {};
  let camActiveBySlot = {}; // Jawna synchronizacja stanu kamery (eliminuje czarny ekran po wyłączeniu kamerki!)

  let localVideoTrack = null;
  let gatePreviewStream = null;
  let rawMicTrack = null;
  let processedMicTrack = null;
  let localVadTrack = null;
  let localVadStream = null;
  let micGainNode = null;
  let micGainValue = 1.0;
  let micDestNode = null;
  let micSourceNode = null;
  let localCombinedStream = null;
  let camEnabled = false;
  let micEnabled = false;
  let camBusy = false;
  let micBusy = false;
  let playRemoteAudio = true;
  let discordVoiceMode = true; // Domyślnie Tryb Discord: lokalny VAD + podświetlenie bez przesyłania dźwięku po WebRTC!

  const VAD_INTERVAL_MS = 75;
  const VAD_RELEASE_HOLD_MS = 280;
  const VAD_OPEN_RMS = 0.015;
  const VAD_CLOSE_RMS = 0.009;
  const VAD_OPEN_PEAK = 0.045;
  const VAD_CLOSE_PEAK = 0.028;

  let buzzerState = { locked: false, entries: [] };
  let captainSuggestions = {};
  let secretPeeksForMe = []; // U gracza: trwała lista kart tajnie pokazanych JEGO drużynie!
  let secretPeeksByTeam = { 0: [], 1: [] }; // U Hosta: niezależne trwałe podglądy dla obu drużyn równocześnie!
  let secretCluesForMe = []; // U gracza: tajny Ekstra Materiał w 4 Materiałach (TYLKO dla drużyny, która użyła koła!)
  let secretCluesByTeam = { 0: [], 1: [] }; // U Hosta: { 0: [{ clueIdx, clue }], 1: [...] }
  let lastSecretPeeksJson = "[]";
  let lastSecretCluesJson = "[]";
  let focusAwayBySlot = {}; // Cichy wskaźnik "Poza oknem podczas pytania" (boolean) — TYLKO u Hosta!
  let pendingTeamLogoToSend = "";
  let myAvatarDataUrl = "";
  let hasInitialSlotAssigned = false;
  let lastLocalFocusAway = false;
  let hostClosedIntentionally = false;
  let hostOpenedOnce = false;
  let localBuzzAt = 0;
  let lastClientSuggestAt = 0;
  let lastClientAuctionActAt = 0;
  let lastClientAnswerInputAt = 0;
  let lastClientNumbersPickAt = 0;
  let lastClientLifelineAt = 0;
  let pendingEstimateTimer = null;
  let pendingEstimatePayload = null;
  const lastSuggestAtBySender = new Map();
  const lastAuctionActAtBySender = new Map();
  const lastAnswerInputAtBySender = new Map();
  const lastNumbersPickAtBySender = new Map();
  const lastLifelineAtBySender = new Map();
  const ALLOWED_SUGGEST_KINDS = new Set(["bingo", "numbers", "lifeline", "abcd"]);
  const ALLOWED_AUCTION_ACT_KINDS = new Set(["bid", "pass", "loan"]);
  const ALLOWED_AUCTION_BID_MODES = new Set(["add", "allin", "custom"]);
  const ALLOWED_ANSWER_INPUT_KINDS = new Set([
    "abcd",
    "tf",
    "order-swap",
    "order-move",
    "order-reshuffle",
    "pair-link",
    "pair-unlink",
    "pair-clear",
    "estimate",
    "luck-pick"
  ]);
  const SAFE_ABCD_LETTER_RE = /^[A-J]$/;
  const SAFE_LUCK_ACT_RE = /^(orzel|reszka|high|low|even|odd|higher|lower|red|black|safe|risk|chest:[0-5]|vault:[0-5])$/;
  const ESTIMATE_ABS_LIMIT = 1_000_000_000;
  const ALLOWED_LIFELINE_MODES = new Set(["bingo", "clues", "auction", "numbers"]);
  const ALLOWED_REMOTE_SOUNDS = new Set([
    "bid", "lifeline", "click", "wrong", "correct", "gavel",
    "clueUnblur", "jackpot", "trap", "bingo", "swap", "coin", "teamMove"
  ]);

  let callbacks = {
    onStateSync: () => {},
    onStatusChange: () => {},
    onRosterSync: () => {},
    onTeamImageUpdate: () => {},
    onRoomProbeInfo: () => {},
    onJoinRejected: () => {},
    onBuzzerUpdate: () => {},
    onSuggestionUpdate: () => {},
    isSuggestionAllowed: () => true,
    onCaptainAuctionAction: () => {},
    onCaptainAnswerInput: () => {},
    onCaptainNumbersPick: () => {},
    onPlayerUseLifeline: () => {},
    onModerationUpdate: () => {},
    onSecretPeekUpdate: () => {},
    onFocusStatusUpdate: () => {},
    onRemoteSplash: () => {},
    onRemoteAnswerSplash: () => {},
    onRemoteFx: () => {},
    onRemoteToast: null,
    isBuzzerAllowed: null,
    onMicLevel: () => {},
    onVoiceActivity: () => {},
    onToast: () => {},
    getPublicState: () => null,
    getTeamsMeta: () => []
  };

  const ICE_CONFIG = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" }
    ]
  };

  function isSafeImageDataUrl(val) {
    return (
      typeof val === "string" &&
      val.length > 0 &&
      val.length <= MAX_IMAGE_DATAURL_LEN &&
      SAFE_IMAGE_DATAURL_RE.test(val)
    );
  }

  function toStrictInt(val, min, max) {
    if (val === null || val === undefined || val === "" || typeof val === "boolean") return null;
    const n = Number(val);
    if (!Number.isInteger(n) || n < min || n > max) return null;
    return n;
  }

  function clearPendingEstimateFlush() {
    if (pendingEstimateTimer) {
      clearTimeout(pendingEstimateTimer);
      pendingEstimateTimer = null;
    }
    pendingEstimatePayload = null;
  }

  function sanitizeCaptainAnswerInput(raw) {
    if (!raw || typeof raw !== "object") return null;
    const kind = String(raw.kind || "");
    if (!ALLOWED_ANSWER_INPUT_KINDS.has(kind)) return null;

    if (kind === "abcd") {
      if (raw.letter === null || raw.letter === "") return { kind: "abcd", letter: null };
      const letter = String(raw.letter || "").trim().toUpperCase();
      if (!SAFE_ABCD_LETTER_RE.test(letter)) return null;
      return { kind: "abcd", letter };
    }

    if (kind === "tf") {
      if (raw.value === null || raw.value === "") return { kind: "tf", value: null };
      const val =
        raw.value === true ? "true" : raw.value === false ? "false" : String(raw.value || "").trim().toLowerCase();
      if (val !== "true" && val !== "false") return null;
      return { kind: "tf", value: val };
    }

    if (kind === "order-swap") {
      const idxA = toStrictInt(raw.idxA !== undefined ? raw.idxA : raw.fromIdx, 0, 15);
      const idxB = toStrictInt(raw.idxB !== undefined ? raw.idxB : raw.toIdx, 0, 15);
      if (idxA === null || idxB === null || idxA === idxB) return null;
      return { kind: "order-swap", idxA, idxB };
    }

    if (kind === "order-move") {
      const idx = toStrictInt(raw.idx, 0, 15);
      const dir = toStrictInt(raw.dir, -1, 1);
      if (idx === null || (dir !== -1 && dir !== 1)) return null;
      return { kind: "order-move", idx, dir };
    }

    if (kind === "order-reshuffle") {
      return { kind: "order-reshuffle" };
    }

    if (kind === "pair-link") {
      const leftIdx = toStrictInt(raw.leftIdx, 0, 15);
      const rightIdx = toStrictInt(raw.rightIdx, 0, 15);
      if (leftIdx === null || rightIdx === null) return null;
      return { kind: "pair-link", leftIdx, rightIdx };
    }

    if (kind === "pair-unlink") {
      const hasLeft = raw.leftIdx !== undefined && raw.leftIdx !== null && raw.leftIdx !== "";
      const hasRight = raw.rightIdx !== undefined && raw.rightIdx !== null && raw.rightIdx !== "";
      if (!hasLeft && !hasRight) return null;
      const out = { kind: "pair-unlink" };
      if (hasLeft) {
        const leftIdx = toStrictInt(raw.leftIdx, 0, 15);
        if (leftIdx === null) return null;
        out.leftIdx = leftIdx;
      }
      if (hasRight) {
        const rightIdx = toStrictInt(raw.rightIdx, 0, 15);
        if (rightIdx === null) return null;
        out.rightIdx = rightIdx;
      }
      return out;
    }

    if (kind === "pair-clear") {
      return { kind: "pair-clear" };
    }

    if (kind === "estimate") {
      if (raw.value === null || raw.value === undefined) return { kind: "estimate", value: null };
      if (typeof raw.value === "boolean") return null;
      if (typeof raw.value === "string" && raw.value.trim() === "") return { kind: "estimate", value: null };
      const num = Number(raw.value);
      if (!Number.isFinite(num) || Math.abs(num) > ESTIMATE_ABS_LIMIT) return null;
      return { kind: "estimate", value: num };
    }

    if (kind === "luck-pick") {
      const act = String(raw.act || "").trim().toLowerCase();
      if (!SAFE_LUCK_ACT_RE.test(act)) return null;
      return { kind: "luck-pick", act };
    }

    return null;
  }

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return `TOG-${code}`;
  }

  function setConnectionState(next) {
    if (connectionState === next) return;
    connectionState = next;
  }

  // -------------------- DEDYKOWANE AUDIO WEBRTC --------------------
  function getRemoteAudioContainer() {
    let box = document.getElementById("webrtc-audio-pool");
    if (!box) {
      box = document.createElement("div");
      box.id = "webrtc-audio-pool";
      box.style.cssText = "position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;";
      document.body.appendChild(box);
    }
    return box;
  }

  function syncRemoteAudioElements() {
    if (discordVoiceMode) {
      remoteAudioEls.forEach((audioEl) => {
        audioEl.muted = true;
        audioEl.srcObject = null;
        audioEl.remove();
      });
      remoteAudioEls.clear();
      return;
    }

    const container = getRemoteAudioContainer();
    remoteAudioEls.forEach((audioEl, slot) => {
      const stream = streamsBySlot.get(slot);
      const hasLiveAudio = Boolean(stream && stream.getAudioTracks().some((t) => t.readyState === "live"));
      if (!stream || !hasLiveAudio || slot === mySlot.slotKey) {
        audioEl.srcObject = null;
        audioEl.remove();
        remoteAudioEls.delete(slot);
      }
    });

    streamsBySlot.forEach((stream, slot) => {
      if (slot === mySlot.slotKey) return;
      const hasAudio = Boolean(stream && stream.getAudioTracks().some((t) => t.readyState === "live"));
      if (!hasAudio) return;

      let audioEl = remoteAudioEls.get(slot);
      if (!audioEl) {
        audioEl = document.createElement("audio");
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        audioEl.dataset.audioSlot = slot;
        container.appendChild(audioEl);
        remoteAudioEls.set(slot, audioEl);
      }
      if (audioEl.srcObject !== stream) audioEl.srcObject = stream;
      const mod = moderationBySlot[slot] || {};
      audioEl.muted = !playRemoteAudio || Boolean(mod.muted);
      audioEl.volume = 1.0;
      audioEl.play().catch(() => {});
    });
  }

  document.addEventListener("pointerdown", () => {
    if (!discordVoiceMode && remoteAudioEls.size > 0) {
      remoteAudioEls.forEach((el) => {
        if (el.paused && el.srcObject) el.play().catch(() => {});
      });
    }
    if (sharedAudioCtx && sharedAudioCtx.state === "suspended") sharedAudioCtx.resume().catch(() => {});
  });

  // -------------------- DOM SYNC KAMER I OBWÓDEK MÓWIENIA --------------------
  function attachStreamsToDOM() {
    const gateVid = document.getElementById("gate-cam-preview");
    const gatePh = document.getElementById("gate-cam-placeholder");
    if (gateVid && gatePh) {
      if (localVideoTrack && localVideoTrack.readyState === "live" && camEnabled) {
        if (!gatePreviewStream || gatePreviewStream.getVideoTracks()[0] !== localVideoTrack) {
          gatePreviewStream = new MediaStream([localVideoTrack]);
        }
        if (gateVid.srcObject !== gatePreviewStream) gateVid.srcObject = gatePreviewStream;
        gateVid.muted = true;
        gateVid.defaultMuted = true;
        gateVid.classList.remove("hidden");
        gatePh.classList.add("hidden");
        gateVid.play().catch(() => {});
      } else {
        gatePreviewStream = null;
        if (gateVid.srcObject) gateVid.srcObject = null;
        gateVid.classList.add("hidden");
        gatePh.classList.remove("hidden");
      }
    }

    document.querySelectorAll("video[data-cam-slot]").forEach((video) => {
      const slot = video.dataset.camSlot;
      const mod = moderationBySlot[slot] || {};
      const stream = streamsBySlot.get(slot);
      const isMine = slot === mySlot.slotKey;
      const declaredCamOn = isMine ? camEnabled : Boolean(camActiveBySlot[slot]);
      const hasLiveVideo =
        !mod.camDisabled &&
        declaredCamOn &&
        Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === "live" && t.enabled && !t.muted));
      const parent = video.closest(".cam-avatar-frame, .spotlight-cam-wrap, .cam-box");
      if (hasLiveVideo) {
        if (video.srcObject !== stream) video.srcObject = stream;
        video.muted = true;
        video.defaultMuted = true;
        video.classList.remove("hidden");
        video.play().catch(() => {});
        if (parent) parent.classList.add("has-cam");
      } else {
        try { video.pause(); } catch {}
        if (video.srcObject) video.srcObject = null;
        video.muted = true;
        video.defaultMuted = true;
        video.classList.add("hidden");
        if (parent) parent.classList.remove("has-cam");
      }
    });

    syncRemoteAudioElements();
    applySpeakingToDOM();
  }

  function applySpeakingToDOM() {
    document.querySelectorAll("[data-voice-slot]").forEach((el) => {
      const slot = el.dataset.voiceSlot;
      const mod = moderationBySlot[slot] || {};
      el.classList.toggle("is-speaking", !mod.muted && Boolean(speakingBySlot.get(slot)));
    });
    document.querySelectorAll("[data-cam-slot]").forEach((el) => {
      const slot = el.dataset.camSlot;
      const mod = moderationBySlot[slot] || {};
      const active = !mod.muted && Boolean(speakingBySlot.get(slot));
      el.classList.toggle("is-speaking", active);
      if (el.tagName === "VIDEO") {
        const wrap = el.closest(".cam-avatar-frame, .spotlight-cam-wrap, .cam-box");
        if (wrap && !wrap.hasAttribute("data-voice-slot")) {
          wrap.classList.toggle("is-speaking", active);
        }
      }
    });
  }

  function getSpeakingSlots() {
    const out = {};
    speakingBySlot.forEach((val, key) => {
      const mod = moderationBySlot[key] || {};
      out[key] = !mod.muted && Boolean(val);
    });
    return out;
  }

  function broadcastLocalVoiceStateNow() {
    if (!mySlot?.slotKey) return;
    const mod = moderationBySlot[mySlot.slotKey] || {};
    const effective = !mod.muted && Boolean(speakingBySlot.get(mySlot.slotKey));
    try { callbacks.onVoiceActivity(mySlot.slotKey, effective, 0); } catch {}
    if (!isRoomActive) return;
    if (role === "player" && !hasInitialSlotAssigned) return;
    const msg = { type: "voice-state", slotKey: mySlot.slotKey, speaking: effective };
    if (role === "host") broadcastToClients(msg);
    else if (role === "player") sendToHost(msg);
  }

  function setSlotSpeaking(slotKey, isSpeaking, shouldBroadcast = false, level = 0, excludeClientId = null) {
    if (!slotKey) return;
    const mod = moderationBySlot[slotKey] || {};
    const effective = !mod.muted && Boolean(isSpeaking);
    const prev = Boolean(speakingBySlot.get(slotKey));
    if (prev === effective) return;
    speakingBySlot.set(slotKey, effective);
    applySpeakingToDOM();
    try {
      callbacks.onVoiceActivity(slotKey, effective, effective ? Number(level) || 0 : 0);
    } catch {}

    if (shouldBroadcast && isRoomActive) {
      if (role === "player" && !hasInitialSlotAssigned) return;
      const msg = { type: "voice-state", slotKey, speaking: effective };
      if (role === "host") broadcastToClients(msg, false, excludeClientId);
      else if (role === "player") sendToHost(msg);
    }
  }

  // -------------------- AUDIO CONTEXT, MIC GAIN & VAD --------------------
  let sharedAudioCtx = null;

  function ensureAudioCtx() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume().catch(() => {});
    return sharedAudioCtx;
  }

  function cleanupMicNodes() {
    if (micSourceNode) { try { micSourceNode.disconnect(); } catch {} micSourceNode = null; }
    if (micGainNode) { try { micGainNode.disconnect(); } catch {} micGainNode = null; }
    if (processedMicTrack && processedMicTrack !== rawMicTrack) {
      try { processedMicTrack.stop(); } catch {}
    }
    micDestNode = null;
    processedMicTrack = null;
  }

  function buildProcessedMicTrack() {
    cleanupMicNodes();

    if (!rawMicTrack || rawMicTrack.readyState !== "live") return null;
    const ctx = ensureAudioCtx();
    if (!ctx) {
      processedMicTrack = rawMicTrack;
      return processedMicTrack;
    }

    try {
      micSourceNode = ctx.createMediaStreamSource(new MediaStream([rawMicTrack]));
      micGainNode = ctx.createGain();
      micGainNode.gain.value = micGainValue;
      micDestNode = ctx.createMediaStreamDestination();
      micSourceNode.connect(micGainNode);
      micGainNode.connect(micDestNode);
      processedMicTrack = micDestNode.stream.getAudioTracks()[0] || rawMicTrack;
      applyLocalModerationToTracks();
      return processedMicTrack;
    } catch {
      cleanupMicNodes();
      processedMicTrack = rawMicTrack;
      return processedMicTrack;
    }
  }

  function setMicVolume(pct) {
    const clamped = Math.max(0, Math.min(200, Number(pct)));
    micGainValue = clamped / 100;
    if (micGainNode && sharedAudioCtx) micGainNode.gain.setValueAtTime(micGainValue, sharedAudioCtx.currentTime);
    return clamped;
  }

  function startVAD(stream, slotKey, shouldBroadcast = false, isLocalMic = false) {
    if (!stream || !stream.getAudioTracks().length) {
      stopVAD(slotKey);
      return;
    }
    const existing = vadMonitors.get(slotKey);
    const nextTrack = stream.getAudioTracks()[0];
    if (existing && existing.track === nextTrack && existing.isLocalMic === isLocalMic && nextTrack.readyState === "live") {
      return;
    }
    stopVAD(slotKey);

    const ctx = ensureAudioCtx();
    if (!ctx) return;

    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.35;
      source.connect(analyser);

      const data = new Uint8Array(analyser.fftSize);
      let holdUntil = 0;
      let smoothedRms = 0;
      let smoothedPeak = 0;
      let isCurrentlySpeaking = false;
      let stopped = false;

      const interval = setInterval(() => {
        if (stopped) return;
        const tracks = stream.getAudioTracks();
        if (!tracks.length || tracks[0].readyState === "ended") {
          stopVAD(slotKey);
          return;
        }
        const mod = moderationBySlot[slotKey] || {};
        if (mod.muted || !tracks[0].enabled || tracks[0].readyState !== "live") {
          smoothedRms = 0;
          smoothedPeak = 0;
          isCurrentlySpeaking = false;
          setSlotSpeaking(slotKey, false, shouldBroadcast, 0);
          if (isLocalMic) callbacks.onMicLevel(0);
          return;
        }
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          const absV = v < 0 ? -v : v;
          if (absV > peak) peak = absV;
          sumSq += v * v;
        }
        const rawRms = Math.sqrt(sumSq / data.length);
        // W Trybie Discord analizujemy rawMicTrack (poza micGainNode), więc respektujemy suwak czułości micGainValue
        const gainScale = isLocalMic && tracks[0] === rawMicTrack ? micGainValue : 1.0;
        const rms = rawRms * gainScale;
        const scaledPeak = peak * gainScale;
        smoothedRms = smoothedRms * 0.45 + rms * 0.55;
        smoothedPeak = smoothedPeak * 0.45 + scaledPeak * 0.55;

        const level = Math.min(100, Math.round(Math.max(smoothedRms * 580, smoothedPeak * 180)));
        if (isLocalMic) callbacks.onMicLevel(level);

        const now = performance.now();
        if (!isCurrentlySpeaking) {
          if (smoothedRms >= VAD_OPEN_RMS || smoothedPeak >= VAD_OPEN_PEAK) {
            isCurrentlySpeaking = true;
            holdUntil = now + VAD_RELEASE_HOLD_MS;
            setSlotSpeaking(slotKey, true, shouldBroadcast, level);
          }
        } else {
          if (smoothedRms >= VAD_CLOSE_RMS || smoothedPeak >= VAD_CLOSE_PEAK) {
            holdUntil = now + VAD_RELEASE_HOLD_MS;
          } else if (now >= holdUntil) {
            isCurrentlySpeaking = false;
            setSlotSpeaking(slotKey, false, shouldBroadcast, level);
          }
        }
      }, VAD_INTERVAL_MS);

      vadMonitors.set(slotKey, {
        track: nextTrack,
        isLocalMic,
        stop(silent = false) {
          if (stopped) return;
          stopped = true;
          clearInterval(interval);
          try { source.disconnect(); } catch {}
          if (isLocalMic && localVadTrack === nextTrack) localVadTrack = null;
          if (!silent) setSlotSpeaking(slotKey, false, shouldBroadcast, 0);
          if (isLocalMic) callbacks.onMicLevel(0);
        }
      });
      if (isLocalMic) localVadTrack = nextTrack;
    } catch (err) {
      console.warn("VAD error:", err);
    }
  }

  function stopVAD(slotKey, silent = false) {
    const mon = vadMonitors.get(slotKey);
    if (mon) {
      vadMonitors.delete(slotKey);
      mon.stop(silent);
    }
  }

  // -------------------- LOKALNA KAMERA & MIKROFON --------------------
  function applyLocalModerationToTracks() {
    const mod = moderationBySlot[mySlot.slotKey] || {};
    if (localVideoTrack) localVideoTrack.enabled = camEnabled && !mod.camDisabled;
    if (rawMicTrack) rawMicTrack.enabled = micEnabled && !mod.muted;
    if (processedMicTrack) processedMicTrack.enabled = micEnabled && !mod.muted;
  }

  function getLocalEffectiveMediaFlags() {
    const mod = moderationBySlot[mySlot.slotKey] || {};
    const activeAudio = discordVoiceMode
      ? rawMicTrack
      : (processedMicTrack && processedMicTrack.readyState === "live" ? processedMicTrack : rawMicTrack);
    return {
      camOn: Boolean(camEnabled && !mod.camDisabled && localVideoTrack && localVideoTrack.readyState === "live"),
      micOn: Boolean(micEnabled && !mod.muted && activeAudio && activeAudio.readyState === "live")
    };
  }

  function getOutgoingMediaStream() {
    if (!localCombinedStream) return null;
    const tracks = localCombinedStream.getTracks().filter((t) => {
      if (t.readyState !== "live") return false;
      if (discordVoiceMode && t.kind === "audio") return false;
      return true;
    });
    if (!tracks.length) return null;
    return tracks.length === localCombinedStream.getTracks().length
      ? localCombinedStream
      : new MediaStream(tracks);
  }

  function stripOutgoingAudioSenders() {
    activeMediaCalls.forEach((call) => {
      const pc = call?.peerConnection;
      if (pc && typeof pc.getSenders === "function") {
        pc.getSenders().forEach((sender) => {
          if (sender.track && sender.track.kind === "audio") {
            try { sender.replaceTrack(null); } catch {}
          }
        });
      }
    });
    localRTCPeers.forEach((pc) => {
      if (typeof pc.getSenders === "function") {
        pc.getSenders().forEach((sender) => {
          if (sender.track && sender.track.kind === "audio") {
            try { sender.replaceTrack(null); } catch {}
          }
        });
      }
    });
  }

  function setDiscordVoiceMode(enabled) {
    const next = Boolean(enabled);
    if (next === discordVoiceMode) return discordVoiceMode;
    discordVoiceMode = next;

    if (discordVoiceMode) {
      // Natychmiast odetnij zdalny dźwięk WebRTC, zdalne VAD i wszystkie wychodzące ścieżki audio
      syncRemoteAudioElements();
      Array.from(vadMonitors.keys()).forEach((slot) => {
        if (slot !== mySlot.slotKey) stopVAD(slot, true);
      });
      stripOutgoingAudioSenders();
      cleanupMicNodes();
    } else {
      if (micEnabled && rawMicTrack && rawMicTrack.readyState === "live") {
        buildProcessedMicTrack();
      }
      // W trybie klasycznym WebRTC wznów zdalny VAD dla aktywnych strumieni audio, jeśli istnieją
      streamsBySlot.forEach((stream, slot) => {
        if (slot === mySlot.slotKey) return;
        if (stream && stream.getAudioTracks().some((t) => t.readyState === "live")) {
          startVAD(stream, slot, role === "host", false);
        }
      });
    }

    rebuildLocalStream(null, true);
    return discordVoiceMode;
  }

  function broadcastCamStateNow() {
    if (!mySlot?.slotKey) return;
    const { camOn, micOn } = getLocalEffectiveMediaFlags();
    camActiveBySlot[mySlot.slotKey] = camOn;
    if (!isRoomActive) return;
    if (role === "player" && !hasInitialSlotAssigned) return;
    const msg = { type: "cam-state", slotKey: mySlot.slotKey, camOn, micOn };
    if (role === "host") broadcastToClients(msg);
    else if (role === "player") sendToHost(msg);
  }

  function applyRemoteCamState(slotKey, camOn, micOn = undefined) {
    if (!slotKey) return;
    camActiveBySlot[slotKey] = Boolean(camOn);
    if (!camOn) {
      const st = streamsBySlot.get(slotKey);
      if (st) {
        const hasAudio = !discordVoiceMode && micOn !== false && st.getAudioTracks().some((t) => t.readyState === "live");
        if (!hasAudio) {
          stopVAD(slotKey, micOn !== false);
          streamsBySlot.delete(slotKey);
        }
      }
    }
    if (micOn === false) {
      stopVAD(slotKey, true);
      setSlotSpeaking(slotKey, false, role === "host", 0);
    }
    attachStreamsToDOM();
  }

  function bindRemoteVideoTrackListeners(remStream, remSlot) {
    if (!remStream) return;
    remStream.getVideoTracks().forEach((vt) => {
      const refresh = () => {
        if (vt.readyState === "ended" || vt.muted) {
          camActiveBySlot[remSlot] = false;
        } else if (vt.enabled) {
          camActiveBySlot[remSlot] = true;
        }
        attachStreamsToDOM();
      };
      vt.onended = refresh;
      vt.onmute = refresh;
      vt.onunmute = refresh;
      if (vt.readyState === "live" && vt.enabled && !vt.muted) {
        camActiveBySlot[remSlot] = true;
      }
    });
  }

  function rebuildLocalStream(oldSlotKey = null, forcePushMedia = false) {
    const slotChanged = Boolean(oldSlotKey && oldSlotKey !== mySlot.slotKey);
    if (slotChanged) {
      const prevWasSpeaking = Boolean(speakingBySlot.get(oldSlotKey));
      stopVAD(oldSlotKey, true);
      streamsBySlot.delete(oldSlotKey);
      speakingBySlot.delete(oldSlotKey);
      delete camActiveBySlot[oldSlotKey];
      if (prevWasSpeaking) {
        try { callbacks.onVoiceActivity(oldSlotKey, false, 0); } catch {}
      }
    }
    applyLocalModerationToTracks();

    const prevOutgoingKey = localCombinedStream
      ? localCombinedStream.getTracks().map((t) => `${t.kind}:${t.id}`).join("|")
      : "";

    const tracks = [];
    if (localVideoTrack && localVideoTrack.readyState === "live" && camEnabled) tracks.push(localVideoTrack);
    const activeAudio = processedMicTrack && processedMicTrack.readyState === "live" ? processedMicTrack : rawMicTrack;
    // W Trybie Discord NIGDY nie dołączamy ścieżki audio do strumienia WebRTC (zero echa / podwójnego głosu)!
    if (!discordVoiceMode && activeAudio && activeAudio.readyState === "live" && micEnabled) {
      tracks.push(activeAudio);
    }

    const nextOutgoingKey = tracks.map((t) => `${t.kind}:${t.id}`).join("|");
    const outgoingChanged = forcePushMedia || slotChanged || prevOutgoingKey !== nextOutgoingKey;

    if (tracks.length) {
      if (outgoingChanged || !localCombinedStream) {
        localCombinedStream = new MediaStream(tracks);
      }
      streamsBySlot.set(mySlot.slotKey, localCombinedStream);
    } else {
      localCombinedStream = null;
      streamsBySlot.delete(mySlot.slotKey);
    }

    const vadAudioTrack = discordVoiceMode ? rawMicTrack : activeAudio;
    if (vadAudioTrack && vadAudioTrack.readyState === "live" && micEnabled) {
      if (!localVadStream || localVadStream.getAudioTracks()[0] !== vadAudioTrack) {
        localVadStream = new MediaStream([vadAudioTrack]);
      }
      if (slotChanged || localVadTrack !== vadAudioTrack || !vadMonitors.has(mySlot.slotKey)) {
        startVAD(localVadStream, mySlot.slotKey, true, true);
      }
    } else {
      stopVAD(mySlot.slotKey);
      localVadTrack = null;
      localVadStream = null;
      callbacks.onMicLevel(0);
    }

    broadcastCamStateNow();
    attachStreamsToDOM();
    if (outgoingChanged) pushMediaToPeers();
    callbacks.onStatusChange();
  }

  async function toggleCamera() {
    if (camBusy) return camEnabled;
    const mod = moderationBySlot[mySlot.slotKey] || {};
    if (role === "player" && mod.camDisabled && !camEnabled) {
      callbacks.onToast("🚫 Twoja kamera jest wyłączona przez Gospodarza!", "#ef4444");
      return false;
    }
    if (camEnabled && localVideoTrack) {
      localVideoTrack.onended = null;
      localVideoTrack.stop();
      localVideoTrack = null;
      gatePreviewStream = null;
      camEnabled = false;
      rebuildLocalStream();
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callbacks.onToast("Kamera wymaga HTTPS (GitHub Pages) lub http://localhost!", "#ef4444");
      return false;
    }
    camBusy = true;
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      const nextTrack = stream.getVideoTracks()[0];
      if (!nextTrack) return false;
      if (localVideoTrack) {
        localVideoTrack.onended = null;
        try { localVideoTrack.stop(); } catch {}
      }
      localVideoTrack = nextTrack;
      camEnabled = true;
      localVideoTrack.onended = () => {
        if (localVideoTrack !== nextTrack) return;
        camEnabled = false;
        localVideoTrack = null;
        gatePreviewStream = null;
        rebuildLocalStream();
      };
      rebuildLocalStream();
      callbacks.onToast("📷 Kamera włączona!", "#10b981");
      return true;
    } catch (err) {
      callbacks.onToast(`Brak dostępu do kamery (${err.name || err.message})`, "#ef4444");
      return false;
    } finally {
      camBusy = false;
    }
  }

  async function toggleMic() {
    if (micBusy) return micEnabled;
    ensureAudioCtx();
    const mod = moderationBySlot[mySlot.slotKey] || {};
    if (role === "player" && mod.muted && !micEnabled) {
      callbacks.onToast("🔇 Twój mikrofon jest wyciszony przez Gospodarza!", "#ef4444");
      return false;
    }
    if (micEnabled && rawMicTrack) {
      rawMicTrack.onended = null;
      rawMicTrack.stop();
      rawMicTrack = null;
      localVadStream = null;
      cleanupMicNodes();
      micEnabled = false;
      rebuildLocalStream();
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callbacks.onToast("Mikrofon wymaga HTTPS (GitHub Pages) lub http://localhost!", "#ef4444");
      return false;
    }
    micBusy = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      const nextTrack = stream.getAudioTracks()[0];
      if (!nextTrack) return false;
      if (rawMicTrack) {
        rawMicTrack.onended = null;
        try { rawMicTrack.stop(); } catch {}
      }
      rawMicTrack = nextTrack;
      micEnabled = true;
      if (discordVoiceMode) {
        cleanupMicNodes();
        localVadStream = new MediaStream([rawMicTrack]);
      } else {
        buildProcessedMicTrack();
        const activeAudio = processedMicTrack && processedMicTrack.readyState === "live" ? processedMicTrack : rawMicTrack;
        localVadStream = new MediaStream([activeAudio]);
      }
      rawMicTrack.onended = () => {
        if (rawMicTrack !== nextTrack) return;
        micEnabled = false;
        rawMicTrack = null;
        localVadStream = null;
        cleanupMicNodes();
        rebuildLocalStream();
      };
      rebuildLocalStream();
      callbacks.onToast(
        discordVoiceMode ? "🎙️ Mikrofon włączony (Tryb Discord — podświetlenie bez dźwięku)" : "🎙️ Mikrofon włączony!",
        "#10b981"
      );
      return true;
    } catch (err) {
      callbacks.onToast(`Brak dostępu do mikrofonu (${err.name || err.message})`, "#ef4444");
      return false;
    } finally {
      micBusy = false;
    }
  }

  async function toggleCameraAndMic() {
    const turnOn = !(camEnabled && micEnabled);
    if (turnOn) {
      if (!camEnabled) await toggleCamera();
      if (!micEnabled) await toggleMic();
    } else {
      if (camEnabled) await toggleCamera();
      if (micEnabled) await toggleMic();
    }
  }

  // -------------------- LOKALNY WEBRTC BRIDGE (BROADCASTCHANNEL) --------------------
  function createLocalRTCPeer(remoteId, fallbackSlotKey) {
    closeLocalRTC(remoteId);
    const pc = new RTCPeerConnection(ICE_CONFIG);
    localRTCPeers.set(remoteId, pc);
    localRTCIceQueues.set(remoteId, []);

    const outgoing = getOutgoingMediaStream();
    if (outgoing) {
      outgoing.getTracks().forEach((t) => pc.addTrack(t, outgoing));
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate && bc) {
        bc.postMessage({
          from: role === "host" ? "host" : myLocalId,
          to: remoteId,
          msg: { type: "rtc-ice", candidate: ev.candidate.toJSON(), slotKey: mySlot.slotKey }
        });
      }
    };

    pc.ontrack = (ev) => {
      const remStream = ev.streams?.[0] || new MediaStream([ev.track]);
      const remSlot =
        role === "host"
          ? connectedPeers.get(remoteId)?.slotKey || fallbackSlotKey
          : "host";
      if (remSlot) {
        streamsBySlot.set(remSlot, remStream);
        bindRemoteVideoTrackListeners(remStream, remSlot);
        if (!discordVoiceMode && remStream.getAudioTracks().some((t) => t.readyState === "live")) {
          startVAD(remStream, remSlot, role === "host", false);
        }
        attachStreamsToDOM();
      }
    };

    pc.onconnectionstatechange = () => {
      if (localRTCPeers.get(remoteId) !== pc) return;
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        closeLocalRTC(remoteId);
      }
    };

    return pc;
  }

  async function flushLocalRTCIceQueue(remoteId, pc) {
    const queue = localRTCIceQueues.get(remoteId);
    if (!queue || !queue.length) return;
    localRTCIceQueues.set(remoteId, []);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {}
    }
  }

  async function startLocalRTCOffer(targetId) {
    const outgoing = getOutgoingMediaStream();
    if (!bc || !outgoing || !window.RTCPeerConnection) return;
    const peerInfo = connectedPeers.get(targetId);
    const pc = createLocalRTCPeer(targetId, role === "host" ? peerInfo?.slotKey : "host");

    const offer = await pc.createOffer();
    if (localRTCPeers.get(targetId) !== pc) return;
    await pc.setLocalDescription(offer);
    bc.postMessage({
      from: role === "host" ? "host" : myLocalId,
      to: targetId,
      msg: { type: "rtc-offer", sdp: pc.localDescription.toJSON(), slotKey: mySlot.slotKey }
    });
  }

  async function handleLocalRTCSignal(senderId, msg) {
    if (!bc || !window.RTCPeerConnection) return;
    if (msg.type === "rtc-offer") {
      const fallbackSlot = role === "host" ? connectedPeers.get(senderId)?.slotKey : "host";
      if (!fallbackSlot) return;
      const pc = createLocalRTCPeer(senderId, fallbackSlot);
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      if (localRTCPeers.get(senderId) !== pc) return;
      await flushLocalRTCIceQueue(senderId, pc);
      const answer = await pc.createAnswer();
      if (localRTCPeers.get(senderId) !== pc) return;
      await pc.setLocalDescription(answer);
      bc.postMessage({
        from: role === "host" ? "host" : myLocalId,
        to: senderId,
        msg: { type: "rtc-answer", sdp: pc.localDescription.toJSON(), slotKey: mySlot.slotKey }
      });
    } else if (msg.type === "rtc-answer") {
      const pc = localRTCPeers.get(senderId);
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
        await flushLocalRTCIceQueue(senderId, pc);
      }
    } else if (msg.type === "rtc-ice") {
      if (!msg.candidate) return;
      const pc = localRTCPeers.get(senderId);
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      } else {
        const q = localRTCIceQueues.get(senderId) || [];
        if (q.length < 64) q.push(msg.candidate);
        localRTCIceQueues.set(senderId, q);
      }
    } else if (msg.type === "rtc-close") {
      closeLocalRTC(senderId);
      const remSlot = role === "host" ? connectedPeers.get(senderId)?.slotKey : "host";
      if (remSlot) {
        stopVAD(remSlot);
        streamsBySlot.delete(remSlot);
        camActiveBySlot[remSlot] = false;
        attachStreamsToDOM();
      }
    }
  }

  function closeLocalRTC(id) {
    localRTCIceQueues.delete(id);
    const pc = localRTCPeers.get(id);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      try { pc.close(); } catch {}
      localRTCPeers.delete(id);
    }
  }

  function hasLiveIncomingTracks(pc) {
    if (!pc || typeof pc.getReceivers !== "function") return false;
    try {
      return pc.getReceivers().some((r) => {
        if (!r.track || r.track.readyState !== "live" || r.track.muted) return false;
        if (discordVoiceMode && r.track.kind === "audio") return false;
        return true;
      });
    } catch {
      return false;
    }
  }

  // -------------------- PEERJS FULL MESH --------------------
  function resolveSlotForPeerId(remotePeerId, fallbackSlotKey = "") {
    if (!remotePeerId) return fallbackSlotKey;
    if (role === "player" && roomCode && remotePeerId === PEER_PREFIX + roomCode) return "host";
    for (const p of connectedPeers.values()) {
      if (p.peerId === remotePeerId) return p.slotKey;
    }
    return fallbackSlotKey;
  }

  function shouldRejectIncomingForGlare(call) {
    const remotePeerId = call?.peer;
    if (!remotePeerId || !myPeerId) return false;
    const prev = activeMediaCalls.get(remotePeerId);
    return Boolean(
      prev &&
      prev !== call &&
      prev._isOutgoing &&
      !prev._hasStream &&
      Date.now() - (prev._createdAt || 0) < 4000 &&
      String(myPeerId) < String(remotePeerId)
    );
  }

  function bindMediaCall(call, fallbackSlotKey, isOutgoing = false) {
    const remotePeerId = call.peer;
    const prev = activeMediaCalls.get(remotePeerId);

    // Deterministyczne rozwiązywanie glare (równoczesne połączenia A<->B)
    if (!isOutgoing && shouldRejectIncomingForGlare(call)) {
      try { call.close(); } catch {}
      return;
    }

    call._isOutgoing = isOutgoing;
    call._hasStream = false;
    call._createdAt = Date.now();
    activeMediaCalls.set(remotePeerId, call);
    if (prev && prev !== call) {
      try { prev.close(); } catch {}
    }

    const cleanupIfCurrent = () => {
      if (activeMediaCalls.get(remotePeerId) !== call) return;
      activeMediaCalls.delete(remotePeerId);
      remoteStreamByPeerKey.delete(remotePeerId);
      const slot = resolveSlotForPeerId(remotePeerId, call.metadata?.slotKey || fallbackSlotKey);
      if (slot && slot !== mySlot.slotKey) {
        stopVAD(slot);
        streamsBySlot.delete(slot);
        camActiveBySlot[slot] = false;
        attachStreamsToDOM();
      }
    };

    call.on("stream", (remoteStream) => {
      if (activeMediaCalls.get(remotePeerId) !== call) return;
      call._hasStream = true;
      remoteStreamByPeerKey.set(remotePeerId, remoteStream);
      const slot = resolveSlotForPeerId(remotePeerId, call.metadata?.slotKey || fallbackSlotKey);
      if (!slot) return;
      streamsBySlot.set(slot, remoteStream);
      bindRemoteVideoTrackListeners(remoteStream, slot);
      if (!discordVoiceMode && remoteStream.getAudioTracks().some((t) => t.readyState === "live")) {
        startVAD(remoteStream, slot, role === "host", false);
      } else {
        stopVAD(slot, true);
      }
      attachStreamsToDOM();
    });
    call.on("close", cleanupIfCurrent);
    call.on("error", cleanupIfCurrent);
  }

  function callPeerWithStream(remotePeerId, fallbackSlotKey) {
    const outgoing = getOutgoingMediaStream();
    if (!peer || peer.destroyed || !outgoing || !remotePeerId || remotePeerId === myPeerId) return;
    try {
      const call = peer.call(remotePeerId, outgoing, { metadata: { slotKey: mySlot.slotKey } });
      if (call) bindMediaCall(call, fallbackSlotKey, true);
    } catch {}
  }

  function stopOutgoingMediaOnPeers() {
    activeMediaCalls.forEach((call, remotePeerId) => {
      const pc = call?.peerConnection;
      if (pc && typeof pc.getSenders === "function") {
        pc.getSenders().forEach((sender) => {
          try { sender.replaceTrack(null); } catch {}
        });
      }
      if (!hasLiveIncomingTracks(pc)) {
        try { call.close(); } catch {}
        if (activeMediaCalls.get(remotePeerId) === call) activeMediaCalls.delete(remotePeerId);
      }
    });

    localRTCPeers.forEach((pc, targetId) => {
      if (typeof pc.getSenders === "function") {
        pc.getSenders().forEach((sender) => {
          try { sender.replaceTrack(null); } catch {}
        });
      }
      if (!hasLiveIncomingTracks(pc)) {
        closeLocalRTC(targetId);
        if (bc) {
          try {
            bc.postMessage({
              from: role === "host" ? "host" : myLocalId,
              to: targetId,
              msg: { type: "rtc-close", slotKey: mySlot.slotKey }
            });
          } catch {}
        }
      }
    });
  }

  function pushMediaToPeers() {
    if (!isRoomActive) return;
    const outgoing = getOutgoingMediaStream();
    if (!outgoing) {
      stopOutgoingMediaOnPeers();
      return;
    }
    if (peer && !peer.destroyed) {
      if (role === "host") {
        connectedPeers.forEach((p) => { if (p.peerId) callPeerWithStream(p.peerId, p.slotKey); });
      } else if (role === "player") {
        if (hostConn && hostConn.open) callPeerWithStream(PEER_PREFIX + roomCode, "host");
        connectedPeers.forEach((p) => { if (p.peerId && p.peerId !== myPeerId) callPeerWithStream(p.peerId, p.slotKey); });
      }
    }
    if (bc) {
      if (role === "host") {
        connectedPeers.forEach((p, id) => { if (!clientConns.has(id)) startLocalRTCOffer(id).catch(() => {}); });
      } else if (role === "player" && transport === "local") {
        startLocalRTCOffer("host").catch(() => {});
      }
    }
  }

  // -------------------- WYSYŁANIE WIADOMOŚCI --------------------
  function sendToClient(clientId, msg) {
    if (clientConns.has(clientId)) {
      const conn = clientConns.get(clientId);
      if (conn && conn.open) {
        try { conn.send(msg); } catch {}
      }
      return;
    }
    if (bc) {
      try { bc.postMessage({ from: "host", to: clientId, msg }); } catch {}
    }
  }

  function broadcastToClients(msg, includeUnregistered = false, excludeClientId = null) {
    if (role !== "host" || !isRoomActive) return;
    clientConns.forEach((conn, id) => {
      if (excludeClientId && id === excludeClientId) return;
      if (!includeUnregistered && !connectedPeers.has(id)) return;
      if (conn.open) { try { conn.send(msg); } catch {} }
    });
    if (bc) {
      try { bc.postMessage({ from: "host", exclude: excludeClientId || undefined, msg }); } catch {}
    }
  }

  function sendToHost(msg) {
    if (role !== "player" || !isRoomActive) return;
    if (transport === "peerjs") {
      if (hostConn && hostConn.open) { try { hostConn.send(msg); } catch {} }
      return;
    }
    if (transport === "local") {
      if (bc) { try { bc.postMessage({ from: myLocalId, msg }); } catch {} }
      return;
    }
    if (hostConn && hostConn.open) { try { hostConn.send(msg); } catch {} }
    else if (bc) { try { bc.postMessage({ from: myLocalId, msg }); } catch {} }
  }

  function buildRoomProbeSummary() {
    const metaTeams = callbacks.getTeamsMeta() || [];
    const peersArr = Array.from(connectedPeers.values());
    return {
      roomCode,
      teams: [0, 1].map((idx) => {
        const list = peersArr.filter((p) => p.teamIdx === idx);
        const t = metaTeams[idx] || { name: `Team ${idx + 1}`, icon: idx === 0 ? "⚡" : "🔥", color: idx === 0 ? "#00e5ff" : "#ff2a6d" };
        return {
          idx,
          name: t.name,
          icon: t.icon,
          color: t.color,
          count: list.length,
          max: MAX_PER_TEAM,
          hasCaptain: list.some((p) => p.isCaptain),
          players: list.map((p) => p.name)
        };
      })
    };
  }

  // -------------------- ATOMOWA MIGRACJA SLOTÓW --------------------
  function normalizeTeamIndices(skipNotifyIds = new Set()) {
    const changes = [];
    const activePlayerSlots = new Set();

    for (let tIdx = 0; tIdx < 2; tIdx++) {
      const members = Array.from(connectedPeers.values())
        .filter((p) => p.teamIdx === tIdx)
        .sort((a, b) => a.playerIdx - b.playerIdx);
      members.forEach((p, newIdx) => {
        const oldSlot = p.slotKey;
        const newSlot = `p-${tIdx}-${newIdx}`;
        activePlayerSlots.add(newSlot);
        p.playerIdx = newIdx;
        p.slotKey = newSlot;
        if (oldSlot && oldSlot !== newSlot) {
          changes.push({ peer: p, oldSlot, newSlot });
        }
      });
    }

    // Faza 1: Snapshot całego stanu przenoszonych slotów przed jakąkolwiek mutacją
    if (changes.length) {
      const snapshots = changes.map((c) => ({
        ...c,
        stream: streamsBySlot.get(c.oldSlot),
        hasCamActive: Object.prototype.hasOwnProperty.call(camActiveBySlot, c.oldSlot),
        camActive: camActiveBySlot[c.oldSlot],
        mod: moderationBySlot[c.oldSlot] ? { ...moderationBySlot[c.oldSlot] } : null,
        speaking: speakingBySlot.get(c.oldSlot),
        focusAway: Boolean(focusAwayBySlot[c.oldSlot]),
        hadVad: vadMonitors.has(c.oldSlot)
      }));

      // Wyczyść stare wpisy (bez nadpisywania w miejscu przy zamianie drużyn)
      snapshots.forEach((s) => {
        stopVAD(s.oldSlot, true);
        streamsBySlot.delete(s.oldSlot);
        speakingBySlot.delete(s.oldSlot);
        delete camActiveBySlot[s.oldSlot];
        delete moderationBySlot[s.oldSlot];
        delete focusAwayBySlot[s.oldSlot];
        if (s.speaking) {
          try { callbacks.onVoiceActivity(s.oldSlot, false, 0); } catch {}
        }
      });

      // Faza 2: Odtwórz stan pod nowymi slotami
      snapshots.forEach((s) => {
        if (s.stream) {
          streamsBySlot.set(s.newSlot, s.stream);
          bindRemoteVideoTrackListeners(s.stream, s.newSlot);
          if (!discordVoiceMode && s.hadVad && s.stream.getAudioTracks().some((t) => t.readyState === "live")) {
            startVAD(s.stream, s.newSlot, role === "host", false);
          }
        }
        if (s.hasCamActive) camActiveBySlot[s.newSlot] = s.camActive;
        if (s.mod) moderationBySlot[s.newSlot] = s.mod;
        if (s.speaking) {
          speakingBySlot.set(s.newSlot, true);
          try { callbacks.onVoiceActivity(s.newSlot, true, 0); } catch {}
        }
        if (s.focusAway) focusAwayBySlot[s.newSlot] = true;
      });

      // Jednorazowa atomowa aktualizacja wpisów buzzera (bez wielokrotnego nadpisania przy zamianie)
      const slotMigrationMap = new Map(snapshots.map((s) => [s.oldSlot, s]));
      buzzerState.entries.forEach((entry) => {
        const migrated = slotMigrationMap.get(entry.slotKey);
        if (migrated) {
          entry.slotKey = migrated.newSlot;
          entry.teamIdx = migrated.peer.teamIdx;
          entry.playerIdx = migrated.peer.playerIdx;
        }
      });

      // Faza 3: Wyślij assign-slot do każdego gracza, któremu zmienił się slotKey
      snapshots.forEach((s) => {
        if (!skipNotifyIds.has(s.peer.id)) {
          sendToClient(s.peer.id, {
            type: "assign-slot",
            slotKey: s.peer.slotKey,
            teamIdx: s.peer.teamIdx,
            playerIdx: s.peer.playerIdx,
            isCaptain: s.peer.isCaptain
          });
        }
      });
    }

    // Usuń osierocone wpisy po rozłączonych graczach (zapobiega dziedziczeniu mute/camDisabled/focusAway)
    const isOrphanPlayerSlot = (k) => typeof k === "string" && k.startsWith("p-") && !activePlayerSlots.has(k);
    Object.keys(moderationBySlot).forEach((k) => { if (isOrphanPlayerSlot(k)) delete moderationBySlot[k]; });
    Object.keys(camActiveBySlot).forEach((k) => { if (isOrphanPlayerSlot(k)) delete camActiveBySlot[k]; });
    Object.keys(focusAwayBySlot).forEach((k) => { if (isOrphanPlayerSlot(k)) delete focusAwayBySlot[k]; });
    Array.from(streamsBySlot.keys()).forEach((k) => { if (isOrphanPlayerSlot(k)) streamsBySlot.delete(k); });
    Array.from(speakingBySlot.keys()).forEach((k) => {
      if (isOrphanPlayerSlot(k)) {
        const wasSp = Boolean(speakingBySlot.get(k));
        speakingBySlot.delete(k);
        if (wasSp) {
          try { callbacks.onVoiceActivity(k, false, 0); } catch {}
        }
      }
    });
    Array.from(vadMonitors.keys()).forEach((k) => { if (isOrphanPlayerSlot(k)) stopVAD(k, true); });
  }

  function syncHostRosterAndBroadcast(skipNotifyIds = new Set()) {
    normalizeTeamIndices(skipNotifyIds);
    callbacks.onRosterSync(Array.from(connectedPeers.values()));
    broadcastFullState();
    syncSecretPeeksToPeers();
    syncSecretCluesToPeers();
    // Wyślij zaktualizowane info o wolnych miejscach także osobom na Entry Gate!
    broadcastToClients({ type: "room-info", info: buildRoomProbeSummary() }, true);
  }

  function buildLightweightConnectedList() {
    // Bez duplikowania base64 avatarów (są już w pubState.config.teams[].players[])
    return Array.from(connectedPeers.values()).map((p) => ({
      id: p.id,
      peerId: p.peerId,
      slotKey: p.slotKey,
      teamIdx: p.teamIdx,
      playerIdx: p.playerIdx,
      name: p.name,
      isCaptain: p.isCaptain
    }));
  }

  function broadcastFullState() {
    if (role !== "host" || !isRoomActive) return;
    const pubState = callbacks.getPublicState();
    if (!pubState) return;
    broadcastToClients({
      type: "state",
      hostNow: Date.now(),
      payload: pubState,
      buzzer: buzzerState,
      suggestions: captainSuggestions,
      moderation: moderationBySlot,
      camActive: camActiveBySlot,
      speaking: getSpeakingSlots(),
      connected: buildLightweightConnectedList()
    });
  }

  // -------------------- HEARTBEAT (WYKRYWANIE MARTWYCH POŁĄCZEŃ) --------------------
  function stopHeartbeat() {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
  }

  function startHostHeartbeat() {
    stopHeartbeat();
    heartbeatInterval = setInterval(() => {
      if (role !== "host" || !isRoomActive) {
        stopHeartbeat();
        return;
      }
      const now = Date.now();
      const staleIds = [];
      connectedPeers.forEach((p, id) => {
        const conn = clientConns.get(id);
        if (conn) {
          if (!conn.open) {
            staleIds.push(id);
            return;
          }
          const lastSeen = lastSeenAtByPeer.get(id) || 0;
          if (lastSeen && now - lastSeen > PEER_TIMEOUT_MS) {
            staleIds.push(id);
            return;
          }
          try { conn.send({ type: "ping", t: now }); } catch {}
        }
      });
      staleIds.forEach((id) => {
        const conn = clientConns.get(id);
        clientConns.delete(id);
        if (conn) { try { conn.close(); } catch {} }
        handleHostPeerDisconnect(id);
      });
      // Sprzątnij niezarejestrowane połączenia (np. stare probe PeerJS), które wiszą > 15s bez hello
      const staleUnreg = [];
      clientConns.forEach((conn, id) => {
        if (connectedPeers.has(id)) return;
        const lastSeen = lastSeenAtByPeer.get(id) || 0;
        if (!conn.open || (lastSeen && now - lastSeen > 15000)) {
          staleUnreg.push(id);
        }
      });
      staleUnreg.forEach((id) => {
        const conn = clientConns.get(id);
        clientConns.delete(id);
        lastSeenAtByPeer.delete(id);
        if (conn) { try { conn.close(); } catch {} }
      });
    }, HEARTBEAT_INTERVAL_MS);
  }

  function startPlayerHeartbeat(myToken) {
    stopHeartbeat();
    lastHostSeenAt = Date.now();
    heartbeatInterval = setInterval(() => {
      if (role !== "player" || !isRoomActive || myToken !== joinAttemptToken) {
        stopHeartbeat();
        return;
      }
      if (transport !== "peerjs") return;
      const now = Date.now();
      if (!hostConn || !hostConn.open) return;
      if (lastHostSeenAt && now - lastHostSeenAt > PEER_TIMEOUT_MS) {
        try { hostConn.close(); } catch {}
        return;
      }
      try { hostConn.send({ type: "ping", t: now }); } catch {}
    }, HEARTBEAT_INTERVAL_MS);
  }

  // -------------------- ROOM PROBE (SPRAWDZENIE WOLNYCH MIEJSC PRZED WEJŚCIEM!) --------------------
  function stopProbe() {
    if (probePeerTimer) { clearTimeout(probePeerTimer); probePeerTimer = null; }
    if (probeTimeoutTimer) { clearTimeout(probeTimeoutTimer); probeTimeoutTimer = null; }
    if (probeBc) { try { probeBc.close(); } catch {} probeBc = null; }
    if (probePeer) { try { probePeer.destroy(); } catch {} probePeer = null; }
  }

  function probeRoom(code) {
    stopProbe();
    const clean = String(code || "").trim().toUpperCase();
    if (clean.length < 4) return;
    let gotLocal = false;

    if (window.BroadcastChannel) {
      probeBc = new BroadcastChannel(PEER_PREFIX + clean);
      probeBc.onmessage = (ev) => {
        if (ev.data?.from === "host" && ev.data?.msg?.type === "room-info") {
          gotLocal = true;
          if (probePeerTimer) { clearTimeout(probePeerTimer); probePeerTimer = null; }
          callbacks.onRoomProbeInfo(ev.data.msg.info);
        }
      };
      probeBc.postMessage({ from: myLocalId, msg: { type: "probe" } });
    }

    if (window.Peer) {
      probePeerTimer = setTimeout(() => {
        probePeerTimer = null;
        if (gotLocal) return;
        try {
          const p = new window.Peer(undefined, { debug: 0, config: ICE_CONFIG });
          probePeer = p;
          probeTimeoutTimer = setTimeout(() => {
            if (probePeer === p) stopProbe();
          }, 6000);
          p.on("open", () => {
            if (probePeer !== p) { try { p.destroy(); } catch {} return; }
            const c = p.connect(PEER_PREFIX + clean, { reliable: true });
            c.on("open", () => {
              if (probePeer === p) c.send({ type: "probe" });
            });
            c.on("data", (d) => {
              if (d?.type === "room-info") {
                callbacks.onRoomProbeInfo(d.info);
                setTimeout(() => { if (probePeer === p) stopProbe(); }, 180);
              }
            });
            c.on("error", () => { if (probePeer === p) stopProbe(); });
          });
          p.on("error", () => { if (probePeer === p) stopProbe(); });
        } catch {
          stopProbe();
        }
      }, 240);
    }
  }

  // -------------------- POMOCNICZE DLA HOSTA (BUZZER, SUGESTIE & DISCONNECT) --------------------
  function clearTeamSuggestions(teamIdx) {
    if (teamIdx !== 0 && teamIdx !== 1) return false;
    const prefix = `${teamIdx}:`;
    let changed = false;
    Object.keys(captainSuggestions).forEach((k) => {
      if (k.startsWith(prefix)) {
        delete captainSuggestions[k];
        changed = true;
      }
    });
    if (changed) callbacks.onSuggestionUpdate(captainSuggestions);
    return changed;
  }

  function recordHostBuzz({ slotKey, teamIdx, playerIdx, playerName }) {
    if (role !== "host" || buzzerState.locked) return;
    if (typeof callbacks.isBuzzerAllowed === "function" && !callbacks.isBuzzerAllowed()) return;
    if (!slotKey || buzzerState.entries.some((e) => e.slotKey === slotKey)) return;
    const now = Date.now();
    const isNewFirst = buzzerState.entries.length === 0;
    const firstAt = isNewFirst ? now : buzzerState.entries[0].at;
    buzzerState.entries.push({
      slotKey,
      teamIdx: Number(teamIdx) === 1 ? 1 : 0,
      playerIdx: Number(playerIdx) || 0,
      playerName: String(playerName || "Gracz").slice(0, 24),
      deltaMs: now - firstAt,
      at: now
    });
    if (isNewFirst && window.SoundFX) window.SoundFX.buzz();
    broadcastToClients({ type: "buzzer", buzzer: buzzerState, isNewFirst });
    callbacks.onBuzzerUpdate(buzzerState, isNewFirst);
  }

  function handleHostPeerDisconnect(senderId) {
    const info = connectedPeers.get(senderId);
    closeLocalRTC(senderId);
    lastSuggestAtBySender.delete(senderId);
    lastAuctionActAtBySender.delete(senderId);
    lastAnswerInputAtBySender.delete(senderId);
    lastNumbersPickAtBySender.delete(senderId);
    lastLifelineAtBySender.delete(senderId);
    lastSeenAtByPeer.delete(senderId);
    if (!info) return;

    if (info.peerId) {
      remoteStreamByPeerKey.delete(info.peerId);
      const call = activeMediaCalls.get(info.peerId);
      if (call) {
        activeMediaCalls.delete(info.peerId);
        try { call.close(); } catch {}
      }
    }
    const oldSlot = info.slotKey;
    // Odepnij slotKey w historii buzzera przed migracją, aby kolega z drużyny po przesunięciu na p-X-0 nie odziedziczył cudzego buzzu!
    buzzerState.entries.forEach((entry) => {
      if (entry.slotKey === oldSlot) entry.slotKey = `left:${senderId}`;
    });
    const wasSpeaking = Boolean(speakingBySlot.get(oldSlot));
    stopVAD(oldSlot, true);
    streamsBySlot.delete(oldSlot);
    speakingBySlot.delete(oldSlot);
    delete camActiveBySlot[oldSlot];
    delete focusAwayBySlot[oldSlot];
    delete moderationBySlot[oldSlot];
    connectedPeers.delete(senderId);
    if (info.isCaptain) clearTeamSuggestions(info.teamIdx);
    if (wasSpeaking) {
      try { callbacks.onVoiceActivity(oldSlot, false, 0); } catch {}
    }
    broadcastToClients({ type: "voice-state", slotKey: oldSlot, speaking: false });

    if (window.SoundFX) window.SoundFX.leave();
    callbacks.onToast(`👋 Rozłączył się: ${info.name}`, "#94a3b8");
    syncHostRosterAndBroadcast();
    attachStreamsToDOM();
    callbacks.onModerationUpdate(moderationBySlot);
    callbacks.onFocusStatusUpdate(focusAwayBySlot, oldSlot, false);
    callbacks.onStatusChange();
  }

  function pruneDeadClientConns() {
    const dead = [];
    clientConns.forEach((conn, id) => {
      if (!conn || !conn.open) dead.push(id);
    });
    dead.forEach((id) => {
      clientConns.delete(id);
      handleHostPeerDisconnect(id);
    });
  }

  // -------------------- OBSŁUGA WIADOMOŚCI (HOST) --------------------
  function handleHostIncoming(senderId, msg) {
    if (!msg || !msg.type) return;
    if (connectedPeers.has(senderId)) {
      lastSeenAtByPeer.set(senderId, Date.now());
    }

    if (msg.type === "ping") {
      if (connectedPeers.has(senderId)) sendToClient(senderId, { type: "pong", t: msg.t });
      return;
    }
    if (msg.type === "pong") return;

    if (msg.type.startsWith("rtc-")) {
      if (!connectedPeers.has(senderId)) return;
      handleLocalRTCSignal(senderId, msg).catch(() => {});
      return;
    }

    if (msg.type === "probe") {
      sendToClient(senderId, { type: "room-info", info: buildRoomProbeSummary() });
      return;
    }

    if (msg.type === "hello") {
      pruneDeadClientConns();
      const existingSame = connectedPeers.get(senderId);
      const verifiedPeerId = clientConns.has(senderId) ? senderId : "";

      // In-place reconnect lub ponowne hello już zarejestrowanego gracza: zachowaj autorytatywną drużynę, slot i rolę Kapitana od Hosta!
      if (existingSame) {
        existingSame.peerId = verifiedPeerId;
        existingSame.name = String(msg.name || existingSame.name || "Gracz").trim().slice(0, 24) || existingSame.name;
        if (isSafeImageDataUrl(msg.avatar)) existingSame.avatar = msg.avatar;
        lastSeenAtByPeer.set(senderId, Date.now());
        camActiveBySlot[existingSame.slotKey] = Boolean(msg.camOn);
        sendToClient(senderId, {
          type: "assign-slot",
          slotKey: existingSame.slotKey,
          teamIdx: existingSame.teamIdx,
          playerIdx: existingSame.playerIdx,
          isCaptain: existingSame.isCaptain,
          captainDenied: false
        });
        syncHostRosterAndBroadcast(new Set([senderId]));
        callbacks.onStatusChange();
        if (getOutgoingMediaStream()) {
          if (peer && !peer.destroyed && existingSame.peerId) callPeerWithStream(existingSame.peerId, existingSame.slotKey);
          else if (bc && !clientConns.has(senderId)) startLocalRTCOffer(senderId).catch(() => {});
        }
        return;
      }

      const reqTeam = Number(msg.teamIdx) === 1 ? 1 : 0;
      const teamMembers = Array.from(connectedPeers.values()).filter((p) => p.teamIdx === reqTeam && p.id !== senderId);

      // ŚCISŁY LIMIT: MAKS 2 OSOBY W DRUŻYNIE!
      if (teamMembers.length >= MAX_PER_TEAM) {
        const metaTeams = callbacks.getTeamsMeta() || [];
        const teamLabel = metaTeams[reqTeam]?.name || `Drużyna ${reqTeam + 1}`;
        sendToClient(senderId, {
          type: "join-rejected",
          reason: `${teamLabel} jest już pełna (maks. ${MAX_PER_TEAM} osoby)! Wybierz drugą drużynę.`
        });
        return;
      }

      // ŚCISŁY LIMIT: MAKS 1 KAPITAN NA DRUŻYNĘ!
      const alreadyHasCaptain = teamMembers.some((p) => p.isCaptain);
      const grantedCaptain = Boolean(msg.isCaptain) && !alreadyHasCaptain;
      const assignedIdx = teamMembers.some((p) => p.playerIdx === 0) ? 1 : 0;
      const assignedSlot = `p-${reqTeam}-${assignedIdx}`;

      const info = {
        id: senderId,
        peerId: verifiedPeerId,
        slotKey: assignedSlot,
        teamIdx: reqTeam,
        playerIdx: assignedIdx,
        name: String(msg.name || "Gracz").trim().slice(0, 24) || "Gracz",
        avatar: isSafeImageDataUrl(msg.avatar) ? msg.avatar : "",
        isCaptain: grantedCaptain
      };

      connectedPeers.set(senderId, info);
      lastSeenAtByPeer.set(senderId, Date.now());
      normalizeTeamIndices(new Set([senderId]));
      camActiveBySlot[info.slotKey] = Boolean(msg.camOn);
      sendToClient(senderId, {
        type: "assign-slot",
        slotKey: info.slotKey,
        teamIdx: info.teamIdx,
        playerIdx: info.playerIdx,
        isCaptain: info.isCaptain,
        captainDenied: Boolean(msg.isCaptain) && !grantedCaptain
      });

      if (window.SoundFX) window.SoundFX.join();
      callbacks.onToast(`🌐 Dołączył: ${info.name}${info.isCaptain ? " (👑 Kapitan)" : ""}`, "#00e5ff");
      syncHostRosterAndBroadcast(new Set([senderId]));
      callbacks.onStatusChange();

      if (getOutgoingMediaStream()) {
        if (peer && !peer.destroyed && info.peerId) callPeerWithStream(info.peerId, info.slotKey);
        else if (bc && !clientConns.has(senderId)) startLocalRTCOffer(senderId).catch(() => {});
      }
      return;
    }

    if (msg.type === "bye") {
      handleHostPeerDisconnect(senderId);
      return;
    }

    // Wszystkie poniższe wiadomości wymagają zarejestrowanego gracza (anti-cheat / autoryzacja)
    const peerInfo = connectedPeers.get(senderId);
    if (!peerInfo) return;

    if (msg.type === "player-focus") {
      const isAway = Boolean(msg.away);
      const prevAway = Boolean(focusAwayBySlot[peerInfo.slotKey]);
      if (prevAway !== isAway) {
        if (isAway) focusAwayBySlot[peerInfo.slotKey] = true;
        else delete focusAwayBySlot[peerInfo.slotKey];
        callbacks.onFocusStatusUpdate(focusAwayBySlot, peerInfo.slotKey, isAway);
      }
      return;
    }

    if (msg.type === "player-avatar") {
      if (isSafeImageDataUrl(msg.dataUrl)) {
        peerInfo.avatar = msg.dataUrl;
        syncHostRosterAndBroadcast();
      }
      return;
    }

    if (msg.type === "cam-state") {
      const camOn = Boolean(msg.camOn);
      const micOn = typeof msg.micOn === "boolean" ? msg.micOn : undefined;
      applyRemoteCamState(peerInfo.slotKey, camOn, micOn);
      broadcastToClients({ type: "cam-state", slotKey: peerInfo.slotKey, camOn, micOn });
      return;
    }

    if (msg.type === "voice-state" || msg.type === "speaking") {
      setSlotSpeaking(peerInfo.slotKey, Boolean(msg.speaking), true, 0, senderId);
      return;
    }

    if (msg.type === "team-image") {
      if (!peerInfo.isCaptain) return;
      if (isSafeImageDataUrl(msg.dataUrl)) {
        callbacks.onTeamImageUpdate(peerInfo.teamIdx, msg.dataUrl);
      }
      return;
    }

    if (msg.type === "buzz") {
      recordHostBuzz({
        slotKey: peerInfo.slotKey,
        teamIdx: peerInfo.teamIdx,
        playerIdx: peerInfo.playerIdx,
        playerName: peerInfo.name
      });
      return;
    }

    if (msg.type === "suggest") {
      if (!peerInfo.isCaptain) return;
      if (peerInfo.teamIdx !== 0 && peerInfo.teamIdx !== 1) return;
      if (msg.teamIdx !== undefined && toStrictInt(msg.teamIdx, 0, 1) !== peerInfo.teamIdx) return;
      if (!ALLOWED_SUGGEST_KINDS.has(msg.kind)) return;
      if (typeof callbacks.isSuggestionAllowed === "function" && !callbacks.isSuggestionAllowed(peerInfo.teamIdx, msg.kind)) {
        return;
      }
      const now = Date.now();
      const lastAt = lastSuggestAtBySender.get(senderId) || 0;
      if (now - lastAt < 420) return;
      lastSuggestAtBySender.set(senderId, now);

      const tIdx = peerInfo.teamIdx;
      const safeTargetId = String(msg.targetId ?? "").slice(0, 64);
      const safeLabel = String(msg.label ?? "").slice(0, 120);
      const group = msg.kind === "lifeline" ? "lifeline" : "board";
      const key = `${tIdx}:${group}`;
      const existing = captainSuggestions[key];
      if (existing && existing.kind === msg.kind && String(existing.targetId) === safeTargetId) {
        delete captainSuggestions[key];
      } else {
        captainSuggestions[key] = {
          kind: msg.kind,
          targetId: safeTargetId,
          label: safeLabel,
          playerName: peerInfo.name || "Kapitan",
          teamIdx: tIdx,
          at: now
        };
        if (window.SoundFX) window.SoundFX.suggest();
      }
      broadcastToClients({ type: "suggestions", suggestions: captainSuggestions });
      callbacks.onSuggestionUpdate(captainSuggestions);
      return;
    }

    if (msg.type === "auction-action") {
      if (!peerInfo.isCaptain) return;
      if (peerInfo.teamIdx !== 0 && peerInfo.teamIdx !== 1) return;
      if (msg.teamIdx !== undefined && toStrictInt(msg.teamIdx, 0, 1) !== peerInfo.teamIdx) return;
      if (!ALLOWED_AUCTION_ACT_KINDS.has(msg.kind)) return;
      const safeMode = String(msg.mode || "");
      const rawAmt = Number(msg.amount || 0);
      const safeAmt = Number.isFinite(rawAmt) ? Math.round(rawAmt) : 0;
      if (msg.kind === "bid") {
        if (!ALLOWED_AUCTION_BID_MODES.has(safeMode)) return;
        if (safeMode !== "allin" && (safeAmt <= 0 || safeAmt > 1_000_000)) return;
      }
      const now = Date.now();
      const lastAt = lastAuctionActAtBySender.get(senderId) || 0;
      if (now - lastAt < 280) return;
      lastAuctionActAtBySender.set(senderId, now);
      callbacks.onCaptainAuctionAction(peerInfo.teamIdx, peerInfo.name || "Kapitan", {
        kind: msg.kind,
        mode: msg.kind === "bid" ? safeMode : "",
        amount: msg.kind === "bid" ? safeAmt : 0
      });
      return;
    }

    if (msg.type === "captain-answer-input") {
      if (peerInfo.teamIdx !== 0 && peerInfo.teamIdx !== 1) return;
      if (msg.teamIdx !== undefined && toStrictInt(msg.teamIdx, 0, 1) !== peerInfo.teamIdx) return;
      const rawPayload = msg.payload && typeof msg.payload === "object" ? msg.payload : msg;
      const clean = sanitizeCaptainAnswerInput(rawPayload);
      if (!clean) return;
      const now = Date.now();
      const lastAt = lastAnswerInputAtBySender.get(senderId) || 0;
      const minGap = clean.kind === "estimate" ? 35 : 55;
      if (now - lastAt < minGap) return;
      lastAnswerInputAtBySender.set(senderId, now);
      callbacks.onCaptainAnswerInput(peerInfo.teamIdx, peerInfo.name || "Gracz", clean);
      return;
    }

    if (msg.type === "captain-numbers-pick") {
      if (!peerInfo.isCaptain) return;
      if (peerInfo.teamIdx !== 0 && peerInfo.teamIdx !== 1) return;
      if (msg.teamIdx !== undefined && toStrictInt(msg.teamIdx, 0, 1) !== peerInfo.teamIdx) return;
      const cleanTileId = toStrictInt(msg.tileId, 1, 9999);
      if (cleanTileId === null) return;
      const now = Date.now();
      const lastAt = lastNumbersPickAtBySender.get(senderId) || 0;
      if (now - lastAt < 200) return;
      lastNumbersPickAtBySender.set(senderId, now);
      callbacks.onCaptainNumbersPick(peerInfo.teamIdx, peerInfo.name || "Kapitan", cleanTileId);
      return;
    }

    if (msg.type === "use-lifeline") {
      if (!peerInfo.isCaptain) return;
      if (peerInfo.teamIdx !== 0 && peerInfo.teamIdx !== 1) return;
      if (msg.teamIdx !== undefined && toStrictInt(msg.teamIdx, 0, 1) !== peerInfo.teamIdx) return;
      const mode = String(msg.mode || "");
      const lIdx = toStrictInt(msg.lIdx, 0, 12);
      if (!ALLOWED_LIFELINE_MODES.has(mode) || lIdx === null) return;
      const now = Date.now();
      const lastAt = lastLifelineAtBySender.get(senderId) || 0;
      if (now - lastAt < 450) return;
      lastLifelineAtBySender.set(senderId, now);
      callbacks.onPlayerUseLifeline(peerInfo.teamIdx, peerInfo.name || "Kapitan", mode, lIdx);
      return;
    }
  }

  // -------------------- PRZYDZIAŁ DRUŻYN PRZEZ HOSTA --------------------
  function hostMovePlayerToOtherTeam(peerId) {
    if (role !== "host") return;
    const p = connectedPeers.get(peerId);
    if (!p) return;
    const fromTeam = p.teamIdx;
    const toTeam = fromTeam === 0 ? 1 : 0;
    const targetMembers = Array.from(connectedPeers.values())
      .filter((x) => x.teamIdx === toTeam)
      .sort((a, b) => a.playerIdx - b.playerIdx);
    const manuallyNotified = new Set([p.id]);
    const pWasCaptain = p.isCaptain;
    let swapped = null;
    let swappedWasCaptain = false;

    if (targetMembers.length >= MAX_PER_TEAM) {
      // Zamień miejscami z ostatnim graczem z drugiej drużyny bez ruszania pozostałych slotów!
      swapped = targetMembers[targetMembers.length - 1];
      swappedWasCaptain = swapped.isCaptain;
      const pOldIdx = p.playerIdx;
      const sOldIdx = swapped.playerIdx;
      swapped.teamIdx = fromTeam;
      swapped.playerIdx = pOldIdx;
      swapped.isCaptain = false;
      p.teamIdx = toTeam;
      p.playerIdx = sOldIdx;
      p.isCaptain = false;
      manuallyNotified.add(swapped.id);
    } else {
      const targetHasCap = targetMembers.some((x) => x.isCaptain);
      p.teamIdx = toTeam;
      p.playerIdx = 99; // Dołącz na koniec docelowej drużyny, nie przesuwając obecnego gracza z slotu 0
      if (targetHasCap) p.isCaptain = false;
    }

    if (pWasCaptain) clearTeamSuggestions(fromTeam);
    if (swappedWasCaptain) clearTeamSuggestions(toTeam);

    // Atomowa migracja map i powiadomienie ewentualnych innych przesuniętych graczy
    normalizeTeamIndices(manuallyNotified);

    if (swapped) {
      sendToClient(swapped.id, {
        type: "assign-slot",
        slotKey: swapped.slotKey,
        teamIdx: swapped.teamIdx,
        playerIdx: swapped.playerIdx,
        isCaptain: swapped.isCaptain
      });
    }
    sendToClient(p.id, {
      type: "assign-slot",
      slotKey: p.slotKey,
      teamIdx: p.teamIdx,
      playerIdx: p.playerIdx,
      isCaptain: p.isCaptain
    });
    if (window.SoundFX) window.SoundFX.teamMove();
    syncHostRosterAndBroadcast(manuallyNotified);
    attachStreamsToDOM();
    callbacks.onModerationUpdate(moderationBySlot);
    callbacks.onFocusStatusUpdate(focusAwayBySlot, null, false);
    callbacks.onStatusChange();
  }

  function hostTogglePlayerCaptain(peerId) {
    if (role !== "host") return;
    const p = connectedPeers.get(peerId);
    if (!p) return;
    const makeCaptain = !p.isCaptain;
    let captainRevoked = !makeCaptain;
    if (makeCaptain) {
      // Zabierz rolę kapitana ewentualnemu dotychczasowemu kapitanowi w tej samej drużynie
      connectedPeers.forEach((other) => {
        if (other.teamIdx === p.teamIdx && other.id !== p.id && other.isCaptain) {
          other.isCaptain = false;
          captainRevoked = true;
          sendToClient(other.id, {
            type: "assign-slot",
            slotKey: other.slotKey,
            teamIdx: other.teamIdx,
            playerIdx: other.playerIdx,
            isCaptain: false
          });
        }
      });
    }
    p.isCaptain = makeCaptain;
    if (captainRevoked) clearTeamSuggestions(p.teamIdx);
    sendToClient(p.id, {
      type: "assign-slot",
      slotKey: p.slotKey,
      teamIdx: p.teamIdx,
      playerIdx: p.playerIdx,
      isCaptain: p.isCaptain
    });
    if (window.SoundFX) window.SoundFX.click();
    syncHostRosterAndBroadcast();
  }

  // -------------------- OBSŁUGA WIADOMOŚCI (GRACZ) --------------------
  function clearLocalSecrets(notify = false) {
    const hadAny = secretPeeksForMe.length > 0 || secretCluesForMe.length > 0;
    secretPeeksForMe = [];
    secretCluesForMe = [];
    lastSecretPeeksJson = "[]";
    lastSecretCluesJson = "[]";
    if (notify && hadAny) callbacks.onSecretPeekUpdate([]);
  }

  function applyAssignedSlot(nextSlot) {
    const oldSlot = mySlot.slotKey;
    const oldTeamIdx = mySlot.teamIdx;
    const wasAssigned = hasInitialSlotAssigned;
    hasInitialSlotAssigned = true;

    mySlot.slotKey = nextSlot.slotKey;
    mySlot.teamIdx = Number(nextSlot.teamIdx);
    mySlot.playerIdx = Number(nextSlot.playerIdx);
    mySlot.isCaptain = Boolean(nextSlot.isCaptain);
    document.body.classList.toggle("role-captain", mySlot.isCaptain);

    // Jeśli gracz został przeniesiony do drugiej drużyny, natychmiast wyczyść tajne podglądy/materiały starej drużyny!
    if (wasAssigned && oldTeamIdx !== -1 && oldTeamIdx !== mySlot.teamIdx) {
      clearLocalSecrets(true);
      clearPendingEstimateFlush();
    }

    if (pendingTeamLogoToSend) {
      const logo = pendingTeamLogoToSend;
      pendingTeamLogoToSend = "";
      if (mySlot.isCaptain) sendTeamImage(logo);
    }

    if (oldSlot !== mySlot.slotKey) {
      rebuildLocalStream(oldSlot, true);
    } else if (!wasAssigned) {
      broadcastCamStateNow();
      if (getOutgoingMediaStream()) {
        pushMediaToPeers();
        attachStreamsToDOM();
      }
    }
    if (!wasAssigned || oldSlot !== mySlot.slotKey) {
      broadcastLocalVoiceStateNow();
    }

    // Po pierwszym przydziale lub reconnect — odśwież status "Poza oknem" jeśli gracz faktycznie jest poza oknem
    if (!wasAssigned && lastLocalFocusAway && (document.hidden || !document.hasFocus())) {
      sendToHost({ type: "player-focus", away: true });
    }
  }

  function applyClockSkewToPayload(payload, hostNow) {
    if (!payload || !payload.runtime || typeof hostNow !== "number" || !Number.isFinite(hostNow)) return;
    const clockDelta = Date.now() - hostNow;
    if (!Number.isFinite(clockDelta) || Math.abs(clockDelta) < 25) return;
    const rt = payload.runtime;
    if (rt.qTimer && rt.qTimer.running && Number(rt.qTimer.endAt) > 0) {
      rt.qTimer.endAt = Number(rt.qTimer.endAt) + clockDelta;
    }
    if (rt.auctionTimer && rt.auctionTimer.running && Number(rt.auctionTimer.endAt) > 0) {
      rt.auctionTimer.endAt = Number(rt.auctionTimer.endAt) + clockDelta;
    }
    if (rt.bingoBonusHighlight && Number(rt.bingoBonusHighlight.at) > 0) {
      rt.bingoBonusHighlight.at = Number(rt.bingoBonusHighlight.at) + clockDelta;
    }
  }

  function syncClientPeerStreamsOnRosterChange(prevPeersById, myId) {
    const activeSlots = new Set(["host", mySlot.slotKey]);
    connectedPeers.forEach((p) => {
      if (p.slotKey) activeSlots.add(p.slotKey);
    });

    const migrated = [];
    const disconnected = [];

    prevPeersById.forEach((prevPeer, id) => {
      if (id === myId || (myPeerId && prevPeer.peerId === myPeerId)) return;
      const nextPeer = connectedPeers.get(id);
      if (!nextPeer) {
        disconnected.push(prevPeer);
      } else if (prevPeer.slotKey && nextPeer.slotKey && prevPeer.slotKey !== nextPeer.slotKey) {
        migrated.push({
          prevSlot: prevPeer.slotKey,
          nextSlot: nextPeer.slotKey,
          peerId: nextPeer.peerId || prevPeer.peerId || ""
        });
      }
    });

    // Faza 1: Snapshot strumieni przenoszonych graczy (z fallbackiem do remoteStreamByPeerKey na wypadek zamiany 1:1!)
    const snapshots = migrated.map((m) => {
      const fromPeerMap = m.peerId ? remoteStreamByPeerKey.get(m.peerId) : null;
      const fromSlotMap = m.prevSlot !== mySlot.slotKey ? streamsBySlot.get(m.prevSlot) : null;
      const stream = fromPeerMap || fromSlotMap || null;
      return {
        ...m,
        stream,
        speaking: m.prevSlot !== mySlot.slotKey ? Boolean(speakingBySlot.get(m.prevSlot)) : false,
        hadVad: m.prevSlot !== mySlot.slotKey ? vadMonitors.has(m.prevSlot) : false
      };
    });

    // Zamknij połączenia medialne po rozłączonych graczach i oczyść ich stare sloty
    disconnected.forEach((dp) => {
      if (dp.peerId) {
        remoteStreamByPeerKey.delete(dp.peerId);
        const call = activeMediaCalls.get(dp.peerId);
        if (call) {
          activeMediaCalls.delete(dp.peerId);
          try { call.close(); } catch {}
        }
      }
      if (dp.slotKey && dp.slotKey !== mySlot.slotKey) {
        const wasSp = Boolean(speakingBySlot.get(dp.slotKey));
        stopVAD(dp.slotKey, true);
        streamsBySlot.delete(dp.slotKey);
        speakingBySlot.delete(dp.slotKey);
        if (wasSp) {
          try { callbacks.onVoiceActivity(dp.slotKey, false, 0); } catch {}
        }
      }
    });

    // Wyczyść stare sloty przenoszonych graczy (nie dotykając własnego slotu)
    snapshots.forEach((s) => {
      if (s.prevSlot !== mySlot.slotKey) {
        stopVAD(s.prevSlot, true);
        streamsBySlot.delete(s.prevSlot);
        speakingBySlot.delete(s.prevSlot);
        if (s.speaking) {
          try { callbacks.onVoiceActivity(s.prevSlot, false, 0); } catch {}
        }
      }
    });

    // Faza 2: Odtwórz strumienie pod nowymi slotami i przepnij listenery wideo + VAD
    snapshots.forEach((s) => {
      if (s.nextSlot === mySlot.slotKey) return;
      if (s.stream) {
        streamsBySlot.set(s.nextSlot, s.stream);
        bindRemoteVideoTrackListeners(s.stream, s.nextSlot);
        if (!discordVoiceMode && s.stream.getAudioTracks().some((t) => t.readyState === "live")) {
          startVAD(s.stream, s.nextSlot, false, false);
        }
      }
      if (s.speaking) {
        speakingBySlot.set(s.nextSlot, true);
        try { callbacks.onVoiceActivity(s.nextSlot, true, 0); } catch {}
      }
    });

    // Sprzątanie osieroconych slotów graczy po stronie klienta
    const isOrphan = (k) => typeof k === "string" && k.startsWith("p-") && !activeSlots.has(k);
    Array.from(streamsBySlot.keys()).forEach((k) => { if (isOrphan(k)) streamsBySlot.delete(k); });
    Array.from(speakingBySlot.keys()).forEach((k) => {
      if (isOrphan(k)) {
        const wasSp = Boolean(speakingBySlot.get(k));
        speakingBySlot.delete(k);
        if (wasSp) {
          try { callbacks.onVoiceActivity(k, false, 0); } catch {}
        }
      }
    });
    Array.from(vadMonitors.keys()).forEach((k) => { if (isOrphan(k)) stopVAD(k, true); });
  }

  function handlePlayerIncoming(senderId, msg) {
    if (!msg || !msg.type) return;
    lastHostSeenAt = Date.now();

    if (msg.type === "ping") {
      sendToHost({ type: "pong", t: msg.t });
      return;
    }
    if (msg.type === "pong") return;

    if (msg.type.startsWith("rtc-")) {
      handleLocalRTCSignal(senderId, msg).catch(() => {});
      return;
    }

    if (msg.type === "join-rejected") {
      pendingTeamLogoToSend = "";
      const reason = msg.reason || "Nie można dołączyć do tej drużyny.";
      stopNetwork(true);
      callbacks.onJoinRejected(reason);
      return;
    }

    if (msg.type === "host-closed") {
      hostClosedIntentionally = true;
      stopHeartbeat();
      clearPendingEstimateFlush();
      if (playerReconnectTimer) { clearTimeout(playerReconnectTimer); playerReconnectTimer = null; }
      if (playerSignalingReconnectTimer) { clearTimeout(playerSignalingReconnectTimer); playerSignalingReconnectTimer = null; }
      clearRemoteMediaOnly();
      connectedPeers.clear();
      clearLocalSecrets(true);
      hasInitialSlotAssigned = false;
      setConnectionState("disconnected");
      callbacks.onToast("⏹ Gospodarz zamknął pokój.", "#ef4444");
      callbacks.onStatusChange();
      return;
    }

    if (msg.type === "assign-slot") {
      setConnectionState("connected");
      if (msg.captainDenied) {
        callbacks.onToast("Ta drużyna ma już Kapitana — dołączyłeś jako Zawodnik!", "#fbbf24");
      }
      applyAssignedSlot(msg);
      callbacks.onStatusChange();
      return;
    }

    if (msg.type === "room-info") {
      callbacks.onRoomProbeInfo(msg.info);
      return;
    }

    if (msg.type === "state") {
      setConnectionState("connected");
      applyClockSkewToPayload(msg.payload, msg.hostNow);
      buzzerState = msg.buzzer || buzzerState;
      captainSuggestions = msg.suggestions || {};
      moderationBySlot = msg.moderation || {};

      const prevPeersById = new Map(connectedPeers);
      const prevPeerIds = new Set(Array.from(prevPeersById.values()).map((p) => p.peerId).filter(Boolean));
      connectedPeers.clear();
      (msg.connected || []).forEach((p) => connectedPeers.set(p.id, p));

      // Pasek bezpieczeństwa: uzgodnij własny slot z listą od Hosta, jeśli kiedykolwiek się rozjechał
      const meInList = (msg.connected || []).find(
        (p) => (myPeerId && p.peerId === myPeerId) || p.id === myLocalId
      );
      if (
        meInList &&
        (!hasInitialSlotAssigned ||
          meInList.slotKey !== mySlot.slotKey ||
          meInList.teamIdx !== mySlot.teamIdx ||
          meInList.playerIdx !== mySlot.playerIdx ||
          meInList.isCaptain !== mySlot.isCaptain)
      ) {
        applyAssignedSlot(meInList);
      }

      syncClientPeerStreamsOnRosterChange(prevPeersById, meInList?.id || myPeerId || myLocalId);

      if (msg.camActive && typeof msg.camActive === "object") {
        camActiveBySlot = {
          ...msg.camActive,
          [mySlot.slotKey]: getLocalEffectiveMediaFlags().camOn
        };
      }

      if (msg.speaking && typeof msg.speaking === "object") {
        const nextSpeakingMap = msg.speaking;
        const allKnownSlots = new Set([
          ...Array.from(speakingBySlot.keys()),
          ...Object.keys(nextSpeakingMap)
        ]);
        allKnownSlots.forEach((slot) => {
          if (slot === mySlot.slotKey) return;
          const mod = moderationBySlot[slot] || {};
          const nextVal = !mod.muted && Boolean(nextSpeakingMap[slot]);
          const prevVal = Boolean(speakingBySlot.get(slot));
          if (nextVal) speakingBySlot.set(slot, true);
          else speakingBySlot.delete(slot);
          if (prevVal !== nextVal) {
            try { callbacks.onVoiceActivity(slot, nextVal, 0); } catch {}
          }
        });
      }

      applyLocalModerationToTracks();
      callbacks.onStateSync(msg.payload);
      callbacks.onBuzzerUpdate(buzzerState, false);
      callbacks.onSuggestionUpdate(captainSuggestions);
      callbacks.onModerationUpdate(moderationBySlot);
      attachStreamsToDOM();
      callbacks.onStatusChange();

      const myOutgoing = getOutgoingMediaStream();
      if (peer && !peer.destroyed && myOutgoing && myPeerId) {
        connectedPeers.forEach((p) => {
          if (p.peerId && p.peerId !== myPeerId && !prevPeerIds.has(p.peerId) && !activeMediaCalls.has(p.peerId)) {
            callPeerWithStream(p.peerId, p.slotKey);
          }
        });
      }
      return;
    }

    if (msg.type === "moderation") {
      const prevMine = moderationBySlot[mySlot.slotKey] || {};
      moderationBySlot = msg.moderation || {};
      Object.keys(moderationBySlot).forEach((slot) => {
        if (moderationBySlot[slot]?.muted) {
          const wasSp = Boolean(speakingBySlot.get(slot));
          speakingBySlot.set(slot, false);
          if (wasSp) {
            try { callbacks.onVoiceActivity(slot, false, 0); } catch {}
          }
        }
      });
      const nowMine = moderationBySlot[mySlot.slotKey] || {};
      applyLocalModerationToTracks();
      if (!prevMine.muted && nowMine.muted) callbacks.onToast("🔇 Gospodarz wyciszył Twój mikrofon!", "#ef4444");
      if (prevMine.muted && !nowMine.muted) callbacks.onToast("🎙️ Gospodarz odciszył Twój mikrofon!", "#10b981");
      if (!prevMine.camDisabled && nowMine.camDisabled) callbacks.onToast("📷 Gospodarz wyłączył Twoją kamerę!", "#ef4444");
      if (prevMine.camDisabled && !nowMine.camDisabled) callbacks.onToast("📷 Gospodarz odblokował Twoją kamerę!", "#10b981");
      if (Boolean(prevMine.camDisabled) !== Boolean(nowMine.camDisabled) || Boolean(prevMine.muted) !== Boolean(nowMine.muted)) {
        broadcastCamStateNow();
      }
      attachStreamsToDOM();
      callbacks.onModerationUpdate(moderationBySlot);
      return;
    }

    if (msg.type === "buzzer") {
      const wasEmpty = buzzerState.entries.length === 0;
      buzzerState = msg.buzzer || { locked: false, entries: [] };
      const isNewFirst = Boolean(msg.isNewFirst || (wasEmpty && buzzerState.entries.length > 0));
      const firstIsMeJustPressed =
        buzzerState.entries[0]?.slotKey === mySlot.slotKey && Date.now() - localBuzzAt < 2500;
      if (isNewFirst && !firstIsMeJustPressed && window.SoundFX) window.SoundFX.buzz();
      callbacks.onBuzzerUpdate(buzzerState, isNewFirst);
      return;
    }

    if (msg.type === "suggestions") {
      captainSuggestions = msg.suggestions || {};
      callbacks.onSuggestionUpdate(captainSuggestions);
      return;
    }

    if (msg.type === "cam-state") {
      if (msg.slotKey !== mySlot.slotKey) {
        applyRemoteCamState(msg.slotKey, Boolean(msg.camOn), msg.micOn);
      }
      return;
    }

    if (msg.type === "voice-state" || msg.type === "speaking") {
      if (msg.slotKey && msg.slotKey !== mySlot.slotKey) {
        setSlotSpeaking(msg.slotKey, Boolean(msg.speaking), false, 0);
      }
      return;
    }

    if (msg.type === "secret-peeks") {
      if (
        msg.targetTeamIdx !== undefined &&
        hasInitialSlotAssigned &&
        (mySlot.teamIdx === 0 || mySlot.teamIdx === 1) &&
        toStrictInt(msg.targetTeamIdx, 0, 1) !== mySlot.teamIdx
      ) {
        return;
      }
      const rawPeeks = Array.isArray(msg.peeks) ? msg.peeks : [];
      const nextPeeks =
        hasInitialSlotAssigned && (mySlot.teamIdx === 0 || mySlot.teamIdx === 1)
          ? rawPeeks.filter((x) => x && (x.targetTeamIdx === undefined || Number(x.targetTeamIdx) === mySlot.teamIdx))
          : rawPeeks;
      const nextJson = JSON.stringify(nextPeeks);
      if (nextJson === lastSecretPeeksJson) return;
      const prevIds = new Set(secretPeeksForMe.map((x) => x.tileId));
      const hasNew = nextPeeks.some((x) => !prevIds.has(x.tileId));
      secretPeeksForMe = nextPeeks;
      lastSecretPeeksJson = nextJson;
      if (hasNew && window.SoundFX) window.SoundFX.clueUnblur();
      callbacks.onSecretPeekUpdate(secretPeeksForMe);
      return;
    }

    if (msg.type === "secret-clues") {
      if (
        msg.targetTeamIdx !== undefined &&
        hasInitialSlotAssigned &&
        (mySlot.teamIdx === 0 || mySlot.teamIdx === 1) &&
        toStrictInt(msg.targetTeamIdx, 0, 1) !== mySlot.teamIdx
      ) {
        return;
      }
      const nextClues = Array.isArray(msg.clues) ? msg.clues : [];
      const nextJson = JSON.stringify(nextClues);
      if (nextJson === lastSecretCluesJson) return;
      const prevIds = new Set(secretCluesForMe.map((x) => x.clueIdx));
      const hasNew = nextClues.some((x) => !prevIds.has(x.clueIdx));
      secretCluesForMe = nextClues;
      lastSecretCluesJson = nextJson;
      if (hasNew && window.SoundFX) window.SoundFX.clueUnblur();
      callbacks.onSecretPeekUpdate(secretCluesForMe);
      return;
    }

    if (msg.type === "toast") {
      const text = String(msg.msg || "").slice(0, 260);
      if (!text) return;
      const color = msg.color ? String(msg.color).slice(0, 32) : null;
      const sound = typeof msg.sound === "string" ? msg.sound : "";
      if (typeof callbacks.onRemoteToast === "function") {
        callbacks.onRemoteToast(text, color, sound);
      } else {
        callbacks.onToast(text, color);
      }
      if (sound && ALLOWED_REMOTE_SOUNDS.has(sound) && window.SoundFX && typeof window.SoundFX[sound] === "function") {
        window.SoundFX[sound]();
      }
      return;
    }

    if (msg.type === "splash") callbacks.onRemoteSplash(msg);
    if (msg.type === "answer-splash") callbacks.onRemoteAnswerSplash(msg);
    if (msg.type === "fx") callbacks.onRemoteFx(msg);
  }

  // -------------------- TRWAŁE TAJNE PODGLĄDY KART DLA OBU DRUŻYN RÓWNOCZEŚNIE --------------------
  function syncSecretPeeksToPeers(onlyTeamIdx = null) {
    connectedPeers.forEach((p) => {
      if (p.teamIdx !== 0 && p.teamIdx !== 1) return;
      const tIdx = p.teamIdx;
      if (onlyTeamIdx !== null && tIdx !== onlyTeamIdx) return;
      sendToClient(p.id, { type: "secret-peeks", targetTeamIdx: tIdx, peeks: secretPeeksByTeam[tIdx] || [] });
    });
  }

  function hostSecretPeekTile(targetTeamIdx, tileId, visualNum, tileData) {
    if (role !== "host") return;
    const tIdx = toStrictInt(targetTeamIdx, 0, 1);
    if (tIdx === null || !tileData || typeof tileData !== "object") return;
    const payload = {
      targetTeamIdx: tIdx,
      tileId,
      visualNum,
      icon: tileData.icon || "🎁",
      label: tileData.label || "",
      desc: tileData.desc || "",
      type: tileData.type || "points"
    };
    const arr = secretPeeksByTeam[tIdx] || [];
    const existsIdx = arr.findIndex((x) => x.tileId === tileId);
    if (existsIdx >= 0) arr[existsIdx] = payload;
    else arr.push(payload);
    secretPeeksByTeam[tIdx] = arr;

    syncSecretPeeksToPeers(tIdx);
    if (window.SoundFX) window.SoundFX.clueUnblur();
    callbacks.onSecretPeekUpdate(secretPeeksByTeam);
  }

  function hostRemoveSecretPeekTile(targetTeamIdx, tileId) {
    if (role !== "host") return;
    const tIdx = toStrictInt(targetTeamIdx, 0, 1);
    if (tIdx === null) return;
    const prev = secretPeeksByTeam[tIdx] || [];
    const next = prev.filter((x) => x.tileId !== tileId);
    if (next.length === prev.length) return;
    secretPeeksByTeam[tIdx] = next;
    syncSecretPeeksToPeers(tIdx);
    callbacks.onSecretPeekUpdate(secretPeeksByTeam);
  }

  function hostClearSecretPeek(targetTeamIdx = null) {
    if (role !== "host") return;
    if (targetTeamIdx === 0 || targetTeamIdx === 1) {
      secretPeeksByTeam[targetTeamIdx] = [];
      syncSecretPeeksToPeers(targetTeamIdx);
    } else {
      secretPeeksByTeam = { 0: [], 1: [] };
      syncSecretPeeksToPeers();
    }
    callbacks.onSecretPeekUpdate(secretPeeksByTeam);
  }

  // -------------------- TAJNY EKSTRA MATERIAŁ (4 MATERIAŁY — WIDOCZNY TYLKO DLA DRUŻYNY, KTÓRA UŻYŁA!) --------------------
  function syncSecretCluesToPeers(onlyTeamIdx = null) {
    connectedPeers.forEach((p) => {
      if (p.teamIdx !== 0 && p.teamIdx !== 1) return;
      const tIdx = p.teamIdx;
      if (onlyTeamIdx !== null && tIdx !== onlyTeamIdx) return;
      sendToClient(p.id, { type: "secret-clues", targetTeamIdx: tIdx, clues: secretCluesByTeam[tIdx] || [] });
    });
  }

  function hostAddSecretClue(targetTeamIdx, clueIdx, clueObj) {
    if (role !== "host") return;
    const tIdx = toStrictInt(targetTeamIdx, 0, 1);
    if (tIdx === null || !clueObj || typeof clueObj !== "object") return;
    const arr = secretCluesByTeam[tIdx] || [];
    const entry = { clueIdx: Number(clueIdx), clue: { ...clueObj } };
    const idx = arr.findIndex((x) => x.clueIdx === entry.clueIdx);
    if (idx >= 0) arr[idx] = entry;
    else arr.push(entry);
    secretCluesByTeam[tIdx] = arr;
    syncSecretCluesToPeers(tIdx);
    if (window.SoundFX) window.SoundFX.clueUnblur();
    callbacks.onSecretPeekUpdate(secretCluesByTeam);
  }

  function hostRemoveSecretClue(targetTeamIdx, clueIdx) {
    if (role !== "host") return;
    const tIdx = toStrictInt(targetTeamIdx, 0, 1);
    if (tIdx === null) return;
    const prev = secretCluesByTeam[tIdx] || [];
    const next = prev.filter((x) => x.clueIdx !== Number(clueIdx));
    if (next.length === prev.length) return;
    secretCluesByTeam[tIdx] = next;
    syncSecretCluesToPeers(tIdx);
    callbacks.onSecretPeekUpdate(secretCluesByTeam);
  }

  function hostClearSecretClues() {
    if (role !== "host") return;
    secretCluesByTeam = { 0: [], 1: [] };
    syncSecretCluesToPeers();
    callbacks.onSecretPeekUpdate(secretCluesByTeam);
  }

  // -------------------- MODERACJA HOSTA --------------------
  function toggleHostModeration(slotKey, kind) {
    if (role !== "host") return;
    if (!moderationBySlot[slotKey]) moderationBySlot[slotKey] = { muted: false, camDisabled: false };
    if (kind === "mute") {
      moderationBySlot[slotKey].muted = !moderationBySlot[slotKey].muted;
      if (moderationBySlot[slotKey].muted) {
        const wasSp = Boolean(speakingBySlot.get(slotKey));
        speakingBySlot.set(slotKey, false);
        if (wasSp) {
          try { callbacks.onVoiceActivity(slotKey, false, 0); } catch {}
          broadcastToClients({ type: "voice-state", slotKey, speaking: false });
        }
      }
    } else if (kind === "cam") {
      moderationBySlot[slotKey].camDisabled = !moderationBySlot[slotKey].camDisabled;
    }
    attachStreamsToDOM();
    broadcastToClients({ type: "moderation", moderation: moderationBySlot });
    callbacks.onModerationUpdate(moderationBySlot);
  }

  // -------------------- ROLE & POKÓJ --------------------
  function unlockHostRole() {
    stopProbe();
    const prevSlot = mySlot.slotKey;
    role = "host";
    mySlot = { slotKey: "host", teamIdx: -1, playerIdx: -1, name: "Gospodarz", isCaptain: false };
    document.body.classList.remove("role-locked", "role-player", "role-captain");
    rebuildLocalStream(prevSlot);
    callbacks.onStatusChange();
  }

  function startHostRoom(customCode = "", autoRetryCount = 0) {
    stopProbe();
    closeConnectionsOnly();
    const myToken = ++joinAttemptToken;
    const prevSlot = mySlot.slotKey;
    role = "host";
    mySlot = { slotKey: "host", teamIdx: -1, playerIdx: -1, name: "Gospodarz", isCaptain: false };
    roomCode = (customCode || generateRoomCode()).trim().toUpperCase();
    isRoomActive = true;
    transport = "local";
    setConnectionState(window.Peer ? "connecting" : "connected");

    if (window.BroadcastChannel) {
      bc = new BroadcastChannel(PEER_PREFIX + roomCode);
      bc.onmessage = (ev) => {
        if (myToken !== joinAttemptToken) return;
        if (!ev.data || ev.data.from === "host") return;
        if (ev.data.to && ev.data.to !== "host") return;
        handleHostIncoming(ev.data.from, ev.data.msg);
      };
    }

    if (window.Peer) {
      try {
        const p = new window.Peer(PEER_PREFIX + roomCode, { debug: 1, config: ICE_CONFIG });
        peer = p;
        p.on("open", (id) => {
          if (myToken !== joinAttemptToken || peer !== p) return;
          myPeerId = id;
          transport = "both";
          const wasReconnecting = hostOpenedOnce && connectionState === "reconnecting";
          const firstOpen = !hostOpenedOnce;
          hostOpenedOnce = true;
          setConnectionState("connected");
          if (firstOpen) callbacks.onToast(`🌐 Pokój Online otwarty: ${roomCode}`, "#10b981");
          else if (wasReconnecting) callbacks.onToast(`🌐 Połączenie z serwerem pokoju przywrócone`, "#10b981");
          callbacks.onStatusChange();
        });
        p.on("connection", (conn) => {
          if (myToken !== joinAttemptToken || peer !== p) { try { conn.close(); } catch {} return; }
          const prevConn = clientConns.get(conn.peer);
          clientConns.set(conn.peer, conn);
          lastSeenAtByPeer.set(conn.peer, Date.now());
          if (prevConn && prevConn !== conn) {
            try { prevConn.close(); } catch {}
          }
          conn.on("data", (data) => {
            if (myToken !== joinAttemptToken || clientConns.get(conn.peer) !== conn) return;
            handleHostIncoming(conn.peer, data);
          });
          const onConnDrop = () => {
            if (clientConns.get(conn.peer) !== conn) return;
            clientConns.delete(conn.peer);
            if (myToken !== joinAttemptToken) return;
            handleHostPeerDisconnect(conn.peer);
          };
          conn.on("close", onConnDrop);
          conn.on("error", onConnDrop);
        });
        p.on("call", (call) => {
          if (myToken !== joinAttemptToken || peer !== p || shouldRejectIncomingForGlare(call)) {
            try { call.close(); } catch {}
            return;
          }
          call.answer(getOutgoingMediaStream() || undefined);
          bindMediaCall(call, call.metadata?.slotKey, false);
        });
        p.on("disconnected", () => {
          if (myToken !== joinAttemptToken || peer !== p || !isRoomActive || p.destroyed) return;
          setConnectionState("reconnecting");
          callbacks.onStatusChange();
          if (hostReconnectTimer) clearTimeout(hostReconnectTimer);
          hostReconnectTimer = setTimeout(() => {
            hostReconnectTimer = null;
            if (myToken === joinAttemptToken && peer === p && isRoomActive && !p.destroyed && p.disconnected) {
              try { p.reconnect(); } catch {}
            }
          }, 1500);
        });
        p.on("error", (err) => {
          if (myToken !== joinAttemptToken || peer !== p) return;
          console.warn("PeerJS host info:", err?.type || err);
          if (err?.type === "unavailable-id") {
            if (!customCode && autoRetryCount < 3) {
              startHostRoom("", autoRetryCount + 1);
              return;
            }
            callbacks.onToast("Kod pokoju zajęty — spróbuj ponownie!", "#ef4444");
          } else if (err?.type === "network" || err?.type === "server-error") {
            setConnectionState("reconnecting");
            if (!hostReconnectTimer && p.disconnected && !p.destroyed) {
              hostReconnectTimer = setTimeout(() => {
                hostReconnectTimer = null;
                if (myToken === joinAttemptToken && peer === p && isRoomActive && !p.destroyed && p.disconnected) {
                  try { p.reconnect(); } catch {}
                }
              }, 2000);
            }
          }
          callbacks.onStatusChange();
        });
      } catch {}
    }

    startHostHeartbeat();
    document.body.classList.remove("role-locked", "role-player", "role-captain");
    // Wyczyść pustych graczy przy otwarciu pokoju online — pojawią się wyłącznie żywi połączeni gracze!
    syncHostRosterAndBroadcast();
    rebuildLocalStream(prevSlot);
    callbacks.onStatusChange();
    return roomCode;
  }

  function clearRemoteMediaOnly() {
    Array.from(vadMonitors.keys()).forEach((slot) => {
      if (slot !== mySlot.slotKey) stopVAD(slot, true);
    });
    remoteAudioEls.forEach((audioEl) => {
      audioEl.srcObject = null;
      audioEl.remove();
    });
    remoteAudioEls.clear();
    Array.from(streamsBySlot.keys()).forEach((slot) => {
      if (slot !== mySlot.slotKey) streamsBySlot.delete(slot);
    });
    Array.from(speakingBySlot.keys()).forEach((slot) => {
      if (slot !== mySlot.slotKey) {
        const wasSp = Boolean(speakingBySlot.get(slot));
        speakingBySlot.delete(slot);
        if (wasSp) {
          try { callbacks.onVoiceActivity(slot, false, 0); } catch {}
        }
      }
    });
    const myCamOn = getLocalEffectiveMediaFlags().camOn;
    camActiveBySlot = mySlot?.slotKey ? { [mySlot.slotKey]: myCamOn } : {};
    remoteStreamByPeerKey.clear();
    activeMediaCalls.forEach((c) => { try { c.close(); } catch {} });
    activeMediaCalls.clear();
    localRTCPeers.forEach((pc, id) => closeLocalRTC(id));
    localRTCPeers.clear();
    localRTCIceQueues.clear();
    attachStreamsToDOM();
  }

  function joinRoom({ code, teamIdx, name, isCaptain, avatar = "", pendingTeamImage = "" }) {
    stopProbe();
    closeConnectionsOnly();
    const myToken = ++joinAttemptToken;
    const prevSlot = mySlot.slotKey;
    role = "player";
    hostClosedIntentionally = false;
    roomCode = String(code || "").trim().toUpperCase();
    if (!roomCode) {
      callbacks.onToast("Wpisz kod pokoju od Gospodarza!", "#ef4444");
      return false;
    }

    const tIdx = Number(teamIdx) === 1 ? 1 : 0;
    mySlot = {
      slotKey: "pending",
      teamIdx: tIdx,
      playerIdx: -1,
      name: String(name || "Gracz").trim().slice(0, 24) || "Gracz",
      isCaptain: Boolean(isCaptain)
    };
    myAvatarDataUrl = isSafeImageDataUrl(avatar) ? avatar : "";
    pendingTeamLogoToSend = mySlot.isCaptain && isSafeImageDataUrl(pendingTeamImage) ? pendingTeamImage : "";

    isRoomActive = true;
    setConnectionState("connecting");
    document.body.classList.remove("role-locked");
    document.body.classList.add("role-player");
    document.body.classList.toggle("role-captain", mySlot.isCaptain);

    rebuildLocalStream(prevSlot);

    const buildHello = (pid = "") => ({
      type: "hello",
      peerId: pid,
      slotKey: mySlot.slotKey,
      teamIdx: mySlot.teamIdx,
      name: mySlot.name,
      avatar: myAvatarDataUrl,
      camOn: getLocalEffectiveMediaFlags().camOn,
      isCaptain: mySlot.isCaptain
    });

    let gotLocalSync = false;
    let everConnectedPeerJs = false;
    let reconnectAttempts = 0;
    let pendingReconnectAfterPeerOpen = false;
    let isConnectingHostConn = false;
    const MAX_RECONNECT_ATTEMPTS = 3;

    if (window.BroadcastChannel) {
      bc = new BroadcastChannel(PEER_PREFIX + roomCode);
      bc.onmessage = (ev) => {
        if (myToken !== joinAttemptToken) return;
        if (!ev.data || ev.data.from !== "host") return;
        if (ev.data.to && ev.data.to !== myLocalId) return;
        if (ev.data.exclude && ev.data.exclude === myLocalId) return;
        const incomingType = ev.data.msg?.type;
        if (!gotLocalSync && incomingType !== "join-rejected") {
          gotLocalSync = true;
          if (joinPeerTimer) { clearTimeout(joinPeerTimer); joinPeerTimer = null; }
          transport = "local";
          if (incomingType === "assign-slot" || incomingType === "state") {
            setConnectionState("connected");
          }
        }
        handlePlayerIncoming("host", ev.data.msg);
      };
      bc.postMessage({ from: myLocalId, msg: buildHello("") });
    }

    if (window.Peer) {
      joinPeerTimer = setTimeout(() => {
        joinPeerTimer = null;
        if (myToken !== joinAttemptToken || gotLocalSync || !isRoomActive) return;
        // Przejście na PeerJS: zamknij BroadcastChannel, aby wyeliminować podwójny transport
        if (bc) { try { bc.close(); } catch {} bc = null; }

        const schedulePlayerReconnect = (p) => {
          if (myToken !== joinAttemptToken || peer !== p || !isRoomActive || p.destroyed || hostClosedIntentionally) return;
          if (playerReconnectTimer) return;
          if (everConnectedPeerJs && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            reconnectAttempts += 1;
            setConnectionState("reconnecting");
            callbacks.onToast(`⚠️ Utracono połączenie — ponawiam (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})...`, "#fbbf24");
            callbacks.onStatusChange();
            playerReconnectTimer = setTimeout(() => {
              playerReconnectTimer = null;
              if (myToken !== joinAttemptToken || peer !== p || !isRoomActive || p.destroyed || hostClosedIntentionally) return;
              if (p.disconnected) {
                pendingReconnectAfterPeerOpen = true;
                try { p.reconnect(); } catch {}
              } else {
                openHostDataConn(p);
              }
            }, reconnectAttempts * 2000);
          } else {
            setConnectionState("disconnected");
            callbacks.onToast("Rozłączono z Gospodarzem.", "#ef4444");
            callbacks.onStatusChange();
          }
        };

        const openHostDataConn = (p) => {
          if (myToken !== joinAttemptToken || peer !== p || !isRoomActive || p.destroyed || hostClosedIntentionally) return;
          if (playerReconnectTimer) { clearTimeout(playerReconnectTimer); playerReconnectTimer = null; }
          if (p.disconnected) {
            pendingReconnectAfterPeerOpen = true;
            try { p.reconnect(); } catch {}
            return;
          }
          pendingReconnectAfterPeerOpen = false;
          isConnectingHostConn = true;
          const prevHostConn = hostConn;
          const conn = p.connect(PEER_PREFIX + roomCode, { reliable: true });
          hostConn = conn;
          if (prevHostConn && prevHostConn !== conn) {
            try { prevHostConn.close(); } catch {}
          }
          conn.on("open", () => {
            if (myToken !== joinAttemptToken || hostConn !== conn) return;
            isConnectingHostConn = false;
            const isReconnect = everConnectedPeerJs;
            everConnectedPeerJs = true;
            reconnectAttempts = 0;
            transport = "peerjs";
            setConnectionState("connected");
            conn.send(buildHello(myPeerId));
            startPlayerHeartbeat(myToken);
            callbacks.onToast(
              isReconnect ? `🌐 Przywrócono połączenie z pokojem ${roomCode}!` : `🌐 Połączono z pokojem ${roomCode}!`,
              "#10b981"
            );
            callbacks.onStatusChange();
          });
          conn.on("data", (data) => {
            if (myToken !== joinAttemptToken || hostConn !== conn) return;
            handlePlayerIncoming("host", data);
          });
          const onHostDrop = () => {
            if (myToken !== joinAttemptToken || hostConn !== conn || !isRoomActive) return;
            isConnectingHostConn = false;
            if (hostClosedIntentionally) return;
            stopHeartbeat();
            clearPendingEstimateFlush();
            hasInitialSlotAssigned = false;
            clearLocalSecrets(true);
            clearRemoteMediaOnly();
            connectedPeers.clear();
            schedulePlayerReconnect(p);
          };
          conn.on("close", onHostDrop);
          conn.on("error", onHostDrop);
        };

        try {
          const p = new window.Peer(undefined, { debug: 1, config: ICE_CONFIG });
          peer = p;
          p.on("open", (id) => {
            if (myToken !== joinAttemptToken || peer !== p || hostClosedIntentionally) return;
            myPeerId = id;
            if (pendingReconnectAfterPeerOpen || (!isConnectingHostConn && (!hostConn || !hostConn.open))) {
              openHostDataConn(p);
            }
          });
          p.on("call", (call) => {
            if (myToken !== joinAttemptToken || peer !== p || shouldRejectIncomingForGlare(call)) {
              try { call.close(); } catch {}
              return;
            }
            call.answer(getOutgoingMediaStream() || undefined);
            bindMediaCall(call, call.metadata?.slotKey || "host", false);
          });
          p.on("disconnected", () => {
            if (myToken !== joinAttemptToken || peer !== p || !isRoomActive || p.destroyed || hostClosedIntentionally) return;
            if (!hostConn || !hostConn.open) {
              setConnectionState("reconnecting");
              callbacks.onStatusChange();
            }
            if (playerSignalingReconnectTimer) clearTimeout(playerSignalingReconnectTimer);
            playerSignalingReconnectTimer = setTimeout(() => {
              playerSignalingReconnectTimer = null;
              if (myToken === joinAttemptToken && peer === p && isRoomActive && !p.destroyed && p.disconnected && !hostClosedIntentionally) {
                try { p.reconnect(); } catch {}
              }
            }, 1500);
          });
          p.on("error", (err) => {
            if (myToken !== joinAttemptToken || peer !== p || hostClosedIntentionally) return;
            isConnectingHostConn = false;
            if (err?.type === "peer-unavailable" && !everConnectedPeerJs) {
              const targetCode = roomCode;
              stopNetwork(true);
              callbacks.onJoinRejected(`Nie znaleziono pokoju ${targetCode} — sprawdź kod lub czy Gospodarz otworzył pokój.`);
              return;
            }
            if (
              everConnectedPeerJs &&
              (err?.type === "peer-unavailable" || err?.type === "network" || err?.type === "server-error") &&
              (!hostConn || !hostConn.open)
            ) {
              schedulePlayerReconnect(p);
              return;
            }
            setConnectionState("disconnected");
            callbacks.onToast(`Błąd połączenia z pokojem ${roomCode} (${err?.type || "błąd"}).`, "#ef4444");
            callbacks.onStatusChange();
          });
        } catch {}
      }, 280);
    }

    callbacks.onStatusChange();
    return true;
  }

  function closeConnectionsOnly() {
    if (role === "player" && isRoomActive) sendToHost({ type: "bye" });
    else if (role === "host" && isRoomActive) broadcastToClients({ type: "host-closed" });
    joinAttemptToken += 1;
    stopHeartbeat();
    if (joinPeerTimer) { clearTimeout(joinPeerTimer); joinPeerTimer = null; }
    if (hostReconnectTimer) { clearTimeout(hostReconnectTimer); hostReconnectTimer = null; }
    if (playerReconnectTimer) { clearTimeout(playerReconnectTimer); playerReconnectTimer = null; }
    if (playerSignalingReconnectTimer) { clearTimeout(playerSignalingReconnectTimer); playerSignalingReconnectTimer = null; }

    localRTCPeers.forEach((pc, id) => closeLocalRTC(id));
    localRTCPeers.clear();
    localRTCIceQueues.clear();
    activeMediaCalls.forEach((c) => { try { c.close(); } catch {} });
    activeMediaCalls.clear();
    remoteStreamByPeerKey.clear();
    if (bc) { try { bc.close(); } catch {} bc = null; }
    if (hostConn) { try { hostConn.close(); } catch {} hostConn = null; }
    clientConns.forEach((c) => { try { c.close(); } catch {} });
    clientConns.clear();
    if (peer) { try { peer.destroy(); } catch {} peer = null; }

    // Pełne sprzątanie zdalnych zasobów i stanu sesji (bez ruszania lokalnej kamery/mikrofonu)
    Array.from(vadMonitors.keys()).forEach((slot) => {
      if (slot !== mySlot.slotKey) stopVAD(slot, true);
    });
    remoteAudioEls.forEach((audioEl) => {
      audioEl.srcObject = null;
      audioEl.remove();
    });
    remoteAudioEls.clear();
    Array.from(streamsBySlot.keys()).forEach((slot) => {
      if (slot !== mySlot.slotKey) streamsBySlot.delete(slot);
    });
    Array.from(speakingBySlot.keys()).forEach((slot) => {
      if (slot !== mySlot.slotKey) {
        const wasSp = Boolean(speakingBySlot.get(slot));
        speakingBySlot.delete(slot);
        if (wasSp) {
          try { callbacks.onVoiceActivity(slot, false, 0); } catch {}
        }
      }
    });

    moderationBySlot = {};
    focusAwayBySlot = {};
    camActiveBySlot = mySlot?.slotKey ? { [mySlot.slotKey]: getLocalEffectiveMediaFlags().camOn } : {};
    buzzerState = { locked: false, entries: [] };
    captainSuggestions = {};
    secretPeeksForMe = [];
    secretCluesForMe = [];
    secretPeeksByTeam = { 0: [], 1: [] };
    secretCluesByTeam = { 0: [], 1: [] };
    lastSecretPeeksJson = "[]";
    lastSecretCluesJson = "[]";
    pendingTeamLogoToSend = "";
    myAvatarDataUrl = "";
    hasInitialSlotAssigned = false;
    lastLocalFocusAway = false;
    hostClosedIntentionally = false;
    hostOpenedOnce = false;
    localBuzzAt = 0;
    lastClientSuggestAt = 0;
    lastClientAuctionActAt = 0;
    lastClientAnswerInputAt = 0;
    lastClientNumbersPickAt = 0;
    lastClientLifelineAt = 0;
    clearPendingEstimateFlush();
    lastSuggestAtBySender.clear();
    lastAuctionActAtBySender.clear();
    lastAnswerInputAtBySender.clear();
    lastNumbersPickAtBySender.clear();
    lastLifelineAtBySender.clear();
    lastSeenAtByPeer.clear();
    lastHostSeenAt = 0;

    myPeerId = "";
    connectedPeers.clear();
    isRoomActive = false;
    transport = "none";
    setConnectionState("idle");
    applyLocalModerationToTracks();
    attachStreamsToDOM();
  }

  function stopNetwork(returnToLocked = false) {
    stopProbe();
    closeConnectionsOnly();
    if (returnToLocked) {
      const prevSlot = mySlot.slotKey;
      role = "locked";
      mySlot = { slotKey: "entry", teamIdx: -1, playerIdx: -1, name: "", isCaptain: false };
      document.body.classList.add("role-player", "role-locked");
      document.body.classList.remove("role-captain");
      rebuildLocalStream(prevSlot);
    }
    callbacks.onStatusChange();
  }

  // -------------------- BUZZER, AVATAR, LOGO & PODŚWIETLENIA --------------------
  function pressBuzzer(forcedTeamIdx = null) {
    if (role === "player") {
      if (!isRoomActive || !hasInitialSlotAssigned) return;
      if (buzzerState.locked) {
        callbacks.onToast("🔒 Buzzer jest zablokowany przez Gospodarza!", "#fbbf24");
        return;
      }
      if (buzzerState.entries.some((e) => e.slotKey === mySlot.slotKey)) return;
      localBuzzAt = Date.now();
      sendToHost({
        type: "buzz",
        slotKey: mySlot.slotKey,
        teamIdx: mySlot.teamIdx,
        playerIdx: mySlot.playerIdx,
        playerName: mySlot.name
      });
      if (window.SoundFX) window.SoundFX.buzz();
    } else if (role === "host" && forcedTeamIdx !== null) {
      const metaTeams = callbacks.getTeamsMeta() || [];
      const tIdx = Number(forcedTeamIdx) === 1 ? 1 : 0;
      recordHostBuzz({
        slotKey: `team_${tIdx}`,
        teamIdx: tIdx,
        playerIdx: 0,
        playerName: metaTeams[tIdx]?.name || `Drużyna ${tIdx + 1}`
      });
    }
  }

  function resetBuzzer() {
    if (role !== "host") return;
    buzzerState = { locked: false, entries: [] };
    broadcastToClients({ type: "buzzer", buzzer: buzzerState, isNewFirst: false });
    callbacks.onBuzzerUpdate(buzzerState, false);
  }

  function toggleBuzzerLock() {
    if (role !== "host") return;
    buzzerState.locked = !buzzerState.locked;
    broadcastToClients({ type: "buzzer", buzzer: buzzerState, isNewFirst: false });
    callbacks.onBuzzerUpdate(buzzerState, false);
  }

  function sendCaptainSuggestion(kind, targetId, label) {
    if (role !== "player" || !mySlot.isCaptain || !isRoomActive || !hasInitialSlotAssigned) return;
    if (!ALLOWED_SUGGEST_KINDS.has(kind)) return;
    const now = Date.now();
    if (now - lastClientSuggestAt < 420) return;
    lastClientSuggestAt = now;

    const group = kind === "lifeline" ? "lifeline" : "board";
    const key = `${mySlot.teamIdx}:${group}`;
    const existing = captainSuggestions[key];
    const isToggleOff = Boolean(existing && existing.kind === kind && String(existing.targetId) === String(targetId));

    sendToHost({
      type: "suggest",
      kind,
      targetId,
      label,
      teamIdx: mySlot.teamIdx,
      playerName: mySlot.name
    });
    if (!isToggleOff && window.SoundFX) window.SoundFX.suggest();
  }

  function sendCaptainAuctionAction(payload) {
    if (role !== "player" || !mySlot.isCaptain || !isRoomActive || !hasInitialSlotAssigned) return false;
    if (mySlot.teamIdx !== 0 && mySlot.teamIdx !== 1) return false;
    if (!payload || !ALLOWED_AUCTION_ACT_KINDS.has(payload.kind)) return false;
    const safeMode = String(payload.mode || "");
    const rawAmt = Number(payload.amount || 0);
    const safeAmt = Number.isFinite(rawAmt) ? Math.round(rawAmt) : 0;
    if (payload.kind === "bid") {
      if (!ALLOWED_AUCTION_BID_MODES.has(safeMode)) return false;
      if (safeMode !== "allin" && (safeAmt <= 0 || safeAmt > 1_000_000)) return false;
    }
    const now = Date.now();
    if (now - lastClientAuctionActAt < 280) return false;
    lastClientAuctionActAt = now;
    sendToHost({
      type: "auction-action",
      teamIdx: mySlot.teamIdx,
      kind: payload.kind,
      mode: payload.kind === "bid" ? safeMode : "",
      amount: payload.kind === "bid" ? safeAmt : 0
    });
    return true;
  }

  function sendCaptainAnswerInput(payload) {
    if (role !== "player" || !isRoomActive || !hasInitialSlotAssigned) return false;
    if (mySlot.teamIdx !== 0 && mySlot.teamIdx !== 1) return false;
    const clean = sanitizeCaptainAnswerInput(payload);
    if (!clean) return false;

    const now = Date.now();
    if (clean.kind === "estimate") {
      const wantsFlush = Boolean(payload && payload.flush);
      const minGap = wantsFlush ? 45 : 90;
      const elapsed = now - lastClientAnswerInputAt;
      if (elapsed >= minGap) {
        clearPendingEstimateFlush();
        lastClientAnswerInputAt = now;
        sendToHost({
          type: "captain-answer-input",
          teamIdx: mySlot.teamIdx,
          payload: clean
        });
        return true;
      }
      pendingEstimatePayload = clean;
      if (!pendingEstimateTimer) {
        const delay = Math.max(15, minGap - elapsed);
        pendingEstimateTimer = setTimeout(() => {
          pendingEstimateTimer = null;
          const queued = pendingEstimatePayload;
          pendingEstimatePayload = null;
          if (!queued) return;
          if (role !== "player" || !isRoomActive || !hasInitialSlotAssigned) return;
          if (mySlot.teamIdx !== 0 && mySlot.teamIdx !== 1) return;
          lastClientAnswerInputAt = Date.now();
          sendToHost({
            type: "captain-answer-input",
            teamIdx: mySlot.teamIdx,
            payload: queued
          });
        }, delay);
      }
      return true;
    }

    if (now - lastClientAnswerInputAt < 85) return false;
    clearPendingEstimateFlush();
    lastClientAnswerInputAt = now;
    sendToHost({
      type: "captain-answer-input",
      teamIdx: mySlot.teamIdx,
      payload: clean
    });
    return true;
  }

  function sendCaptainNumbersPick(tileId) {
    if (role !== "player" || !mySlot.isCaptain || !isRoomActive || !hasInitialSlotAssigned) return false;
    if (mySlot.teamIdx !== 0 && mySlot.teamIdx !== 1) return false;
    const cleanTileId = toStrictInt(tileId, 1, 9999);
    if (cleanTileId === null) return false;
    const now = Date.now();
    if (now - lastClientNumbersPickAt < 250) return false;
    lastClientNumbersPickAt = now;
    sendToHost({
      type: "captain-numbers-pick",
      teamIdx: mySlot.teamIdx,
      tileId: cleanTileId
    });
    return true;
  }

  function sendPlayerUseLifeline(mode, lIdx) {
    if (role !== "player" || !mySlot.isCaptain || !isRoomActive || !hasInitialSlotAssigned) return false;
    if (mySlot.teamIdx !== 0 && mySlot.teamIdx !== 1) return false;
    if (!ALLOWED_LIFELINE_MODES.has(String(mode || ""))) return false;
    const idxNum = toStrictInt(lIdx, 0, 12);
    if (idxNum === null) return false;
    const now = Date.now();
    if (now - lastClientLifelineAt < 450) return false;
    lastClientLifelineAt = now;
    sendToHost({
      type: "use-lifeline",
      teamIdx: mySlot.teamIdx,
      mode: String(mode),
      lIdx: idxNum
    });
    return true;
  }

  function sendTeamImage(dataUrl) {
    if (role !== "player" || !mySlot.isCaptain || !hasInitialSlotAssigned || !isSafeImageDataUrl(dataUrl)) return;
    sendToHost({ type: "team-image", teamIdx: mySlot.teamIdx, dataUrl });
  }

  function sendMyAvatar(dataUrl) {
    if (role !== "player" || !isSafeImageDataUrl(dataUrl)) return;
    myAvatarDataUrl = dataUrl;
    if (!hasInitialSlotAssigned) return;
    sendToHost({ type: "player-avatar", dataUrl });
  }

  function sendFocusAway(isAway) {
    lastLocalFocusAway = Boolean(isAway);
    if (role !== "player" || !isRoomActive || !hasInitialSlotAssigned) return;
    sendToHost({ type: "player-focus", away: lastLocalFocusAway });
  }

  function clearAllFocusAway() {
    if (role !== "host") return;
    if (Object.keys(focusAwayBySlot).length === 0) return;
    focusAwayBySlot = {};
    callbacks.onFocusStatusUpdate(focusAwayBySlot, null, false);
  }

  function clearSuggestions() {
    if (role !== "host") return;
    captainSuggestions = {};
    broadcastToClients({ type: "suggestions", suggestions: captainSuggestions });
    callbacks.onSuggestionUpdate(captainSuggestions);
  }

  function broadcastSplash(teamIdx, delta, reason) {
    if (role !== "host" || !isRoomActive) return;
    broadcastToClients({ type: "splash", teamIdx, delta, reason });
  }

  function broadcastAnswerSplash(payload) {
    if (role !== "host" || !isRoomActive) return;
    broadcastToClients({ ...(payload || {}), type: "answer-splash" });
  }

  function broadcastFx(count, colors, fxType) {
    if (role !== "host" || !isRoomActive) return;
    broadcastToClients({ type: "fx", count, colors, fxType });
  }

  function broadcastToast(msg, color = null, sound = "") {
    if (role !== "host" || !isRoomActive) return;
    const text = String(msg || "").slice(0, 260);
    if (!text) return;
    const safeColor = color ? String(color).slice(0, 32) : null;
    const safeSound = typeof sound === "string" && ALLOWED_REMOTE_SOUNDS.has(sound) ? sound : "";
    broadcastToClients({ type: "toast", msg: text, color: safeColor, sound: safeSound });
  }

  function sendToastToTeam(teamIdx, msg, color = null, sound = "") {
    if (role !== "host" || !isRoomActive) return;
    const tIdx = Number(teamIdx);
    if (tIdx !== 0 && tIdx !== 1) return;
    const text = String(msg || "").slice(0, 260);
    if (!text) return;
    const safeColor = color ? String(color).slice(0, 32) : null;
    const safeSound = typeof sound === "string" && ALLOWED_REMOTE_SOUNDS.has(sound) ? sound : "";
    connectedPeers.forEach((p) => {
      if (p.teamIdx === tIdx) {
        sendToClient(p.id, { type: "toast", msg: text, color: safeColor, sound: safeSound });
      }
    });
  }

  function getInviteUrl() {
    if (!roomCode) return "";
    const url = new URL(window.location.href);
    url.searchParams.set("room", roomCode);
    return url.toString();
  }

  window.addEventListener("beforeunload", () => {
    if (role === "player" && isRoomActive) sendToHost({ type: "bye" });
    else if (role === "host" && isRoomActive) broadcastToClients({ type: "host-closed" });
  });

  return {
    MAX_PER_TEAM,
    init(cbs) { callbacks = { ...callbacks, ...cbs }; },
    getRole: () => role,
    isHost: () => role === "host",
    isCaptain: () => role === "player" && mySlot.isCaptain,
    isRoomActive: () => isRoomActive,
    getRoomCode: () => roomCode,
    getTransport: () => transport,
    getConnectionState: () => connectionState,
    getMySlot: () => mySlot,
    getInviteUrl,
    getConnectedPeers: () => Array.from(connectedPeers.values()),
    getPeerBySlot: (slotKey) => Array.from(connectedPeers.values()).find((p) => p.slotKey === slotKey) || null,
    isSlotConnected: (slotKey) => Array.from(connectedPeers.values()).some((p) => p.slotKey === slotKey),
    getBuzzerState: () => buzzerState,
    getSuggestions: () => captainSuggestions,
    getModeration: () => moderationBySlot,
    getSlotModeration: (slotKey) => moderationBySlot[slotKey] || { muted: false, camDisabled: false },
    getSlotFocusAway: (slotKey) => (role === "host" ? Boolean(focusAwayBySlot[slotKey]) : false),
    clearAllFocusAway,
    sendFocusAway,
    getSecretPeeksForMe: () => secretPeeksForMe,
    getHostSecretPeeks: () => secretPeeksByTeam,
    hostSecretPeekTile,
    hostRemoveSecretPeekTile,
    hostClearSecretPeek,
    getSecretCluesForMe: () => secretCluesForMe,
    getHostSecretClues: () => secretCluesByTeam,
    hostAddSecretClue,
    hostRemoveSecretClue,
    hostClearSecretClues,
    isCamEnabled: () => camEnabled,
    isMicEnabled: () => micEnabled,
    isDiscordVoiceMode: () => discordVoiceMode,
    setDiscordVoiceMode,
    getSpeakingSlots,
    getMicVolumePct: () => Math.round(micGainValue * 100),
    setMicVolume,
    isRemoteAudioOn: () => !discordVoiceMode && playRemoteAudio,
    toggleRemoteAudio: () => {
      if (discordVoiceMode) {
        syncRemoteAudioElements();
        callbacks.onToast("🎙️ Tryb Discord jest aktywny — dźwięk przez stronę jest wyłączony (zero echa).", "#00e5ff");
        return false;
      }
      playRemoteAudio = !playRemoteAudio;
      syncRemoteAudioElements();
      return playRemoteAudio;
    },
    probeRoom,
    unlockHostRole,
    startHostRoom,
    joinRoom,
    stopNetwork,
    hostMovePlayerToOtherTeam,
    hostTogglePlayerCaptain,
    broadcastFullState,
    broadcastSplash,
    broadcastAnswerSplash,
    broadcastFx,
    broadcastToast,
    sendToastToTeam,
    toggleCamera,
    toggleMic,
    toggleCameraAndMic,
    toggleHostModeration,
    attachStreamsToDOM,
    applySpeakingToDOM,
    setSlotSpeaking,
    pressBuzzer,
    resetBuzzer,
    toggleBuzzerLock,
    sendCaptainSuggestion,
    sendCaptainAuctionAction,
    sendCaptainAnswerInput,
    sendPlayerAnswerInput: sendCaptainAnswerInput,
    sendCaptainNumbersPick,
    sendPlayerUseLifeline,
    sendTeamImage,
    sendMyAvatar,
    clearSuggestions
  };
})();
