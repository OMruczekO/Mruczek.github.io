// ============================================================================
// NETWORK.JS — Pełny WebRTC Mesh (PeerJS + BroadcastChannel), Room Probe,
// Limit 2 graczy/drużynę, 1 Kapitan/drużynę, Przydział przez Hosta,
// Znikający gracze po rozłączeniu, Audio GainNode, Moderacja & Avatary
// ============================================================================

window.TurniejNet = (() => {
  const PEER_PREFIX = "tog26-";
  const MAX_PER_TEAM = 2;

  let role = "locked"; // "locked" | "host" | "player"
  let roomCode = "";
  let isRoomActive = false;
  let transport = "none";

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
  let myLocalId = "cli_" + Math.random().toString(36).slice(2, 9);
  const localRTCPeers = new Map();

  let connectedPeers = new Map(); // id -> { id, peerId, slotKey, teamIdx, playerIdx, name, avatar, isCaptain }
  const streamsBySlot = new Map();
  const speakingBySlot = new Map();
  const vadMonitors = new Map();
  const remoteAudioEls = new Map();

  let moderationBySlot = {};
  let camActiveBySlot = {}; // Jawna synchronizacja stanu kamery (eliminuje czarny ekran po wyłączeniu kamerki!)

  let localVideoTrack = null;
  let rawMicTrack = null;
  let processedMicTrack = null;
  let micGainNode = null;
  let micGainValue = 1.0;
  let micDestNode = null;
  let micSourceNode = null;
  let localCombinedStream = null;
  let camEnabled = false;
  let micEnabled = false;
  let playRemoteAudio = true;

  let buzzerState = { locked: false, entries: [] };
  let captainSuggestions = {};
  let secretPeeksForMe = []; // U gracza: trwała lista kart tajnie pokazanych JEGO drużynie!
  let secretPeeksByTeam = { 0: [], 1: [] }; // U Hosta: niezależne trwałe podglądy dla obu drużyn równocześnie!
  let secretCluesForMe = []; // U gracza: tajny Ekstra Materiał w 4 Materiałach (TYLKO dla drużyny, która użyła koła!)
  let secretCluesByTeam = { 0: [], 1: [] }; // U Hosta: { 0: [{ clueIdx, clue }], 1: [...] }
  let focusAwayBySlot = {}; // Cichy wskaźnik "Poza oknem podczas pytania" (boolean) — TYLKO u Hosta!
  const lastSuggestAtBySender = new Map();
  const ALLOWED_SUGGEST_KINDS = new Set(["bingo", "numbers", "lifeline", "abcd"]);

  let callbacks = {
    onStateSync: () => {},
    onStatusChange: () => {},
    onRosterSync: () => {},
    onTeamImageUpdate: () => {},
    onRoomProbeInfo: () => {},
    onJoinRejected: () => {},
    onBuzzerUpdate: () => {},
    onSuggestionUpdate: () => {},
    onModerationUpdate: () => {},
    onSecretPeekUpdate: () => {},
    onFocusStatusUpdate: () => {},
    onRemoteSplash: () => {},
    onRemoteAnswerSplash: () => {},
    onRemoteFx: () => {},
    onMicLevel: () => {},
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

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return `TOG-${code}`;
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
    const container = getRemoteAudioContainer();
    remoteAudioEls.forEach((audioEl, slot) => {
      if (!streamsBySlot.has(slot) || slot === mySlot.slotKey) {
        audioEl.srcObject = null;
        audioEl.remove();
        remoteAudioEls.delete(slot);
      }
    });

    streamsBySlot.forEach((stream, slot) => {
      if (slot === mySlot.slotKey) return;
      const hasAudio = stream && stream.getAudioTracks().some((t) => t.readyState === "live");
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
    remoteAudioEls.forEach((el) => {
      if (el.paused && el.srcObject) el.play().catch(() => {});
    });
    if (sharedAudioCtx && sharedAudioCtx.state === "suspended") sharedAudioCtx.resume().catch(() => {});
  });

  // -------------------- DOM SYNC KAMER I OBWÓDEK MÓWIENIA --------------------
  function attachStreamsToDOM() {
    const gateVid = document.getElementById("gate-cam-preview");
    const gatePh = document.getElementById("gate-cam-placeholder");
    if (gateVid && gatePh) {
      if (localVideoTrack && localVideoTrack.readyState === "live" && camEnabled) {
        const previewStream = new MediaStream([localVideoTrack]);
        if (gateVid.srcObject !== previewStream) gateVid.srcObject = previewStream;
        gateVid.classList.remove("hidden");
        gatePh.classList.add("hidden");
        gateVid.play().catch(() => {});
      } else {
        gateVid.srcObject = null;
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
      const parent = video.closest(".cam-avatar-frame, .spotlight-cam-wrap");
      if (hasLiveVideo) {
        if (video.srcObject !== stream) video.srcObject = stream;
        video.muted = true;
        video.classList.remove("hidden");
        video.play().catch(() => {});
        if (parent) parent.classList.add("has-cam");
      } else {
        try { video.pause(); } catch {}
        if (video.srcObject) video.srcObject = null;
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
  }

  function setSlotSpeaking(slotKey, isSpeaking, shouldBroadcast = false) {
    const mod = moderationBySlot[slotKey] || {};
    const effective = !mod.muted && Boolean(isSpeaking);
    const prev = Boolean(speakingBySlot.get(slotKey));
    if (prev === effective) return;
    speakingBySlot.set(slotKey, effective);
    applySpeakingToDOM();

    if (shouldBroadcast && isRoomActive) {
      const msg = { type: "speaking", slotKey, speaking: effective };
      if (role === "host") broadcastToClients(msg);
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

  function buildProcessedMicTrack() {
    if (micSourceNode) { try { micSourceNode.disconnect(); } catch {} micSourceNode = null; }
    if (micGainNode) { try { micGainNode.disconnect(); } catch {} micGainNode = null; }
    micDestNode = null;
    processedMicTrack = null;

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
    stopVAD(slotKey);
    if (!stream || !stream.getAudioTracks().length) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;

    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.3;
      source.connect(analyser);

      const data = new Uint8Array(analyser.fftSize);
      let holdUntil = 0;
      let stopped = false;

      const interval = setInterval(() => {
        if (stopped) return;
        const tracks = stream.getAudioTracks();
        const mod = moderationBySlot[slotKey] || {};
        if (mod.muted || !tracks.length || !tracks[0].enabled || tracks[0].readyState !== "live") {
          setSlotSpeaking(slotKey, false, shouldBroadcast);
          if (isLocalMic) callbacks.onMicLevel(0);
          return;
        }
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        if (isLocalMic) callbacks.onMicLevel(Math.min(100, Math.round(rms * 580)));
        const now = performance.now();
        if (rms > 0.01) {
          holdUntil = now + 380;
          setSlotSpeaking(slotKey, true, shouldBroadcast);
        } else if (now > holdUntil) {
          setSlotSpeaking(slotKey, false, shouldBroadcast);
        }
      }, 60);

      vadMonitors.set(slotKey, {
        stop() {
          stopped = true;
          clearInterval(interval);
          try { source.disconnect(); } catch {}
          setSlotSpeaking(slotKey, false, shouldBroadcast);
          if (isLocalMic) callbacks.onMicLevel(0);
        }
      });
    } catch (err) {
      console.warn("VAD error:", err);
    }
  }

  function stopVAD(slotKey) {
    const mon = vadMonitors.get(slotKey);
    if (mon) {
      mon.stop();
      vadMonitors.delete(slotKey);
    }
  }

  // -------------------- LOKALNA KAMERA & MIKROFON --------------------
  function applyLocalModerationToTracks() {
    const mod = moderationBySlot[mySlot.slotKey] || {};
    if (localVideoTrack) localVideoTrack.enabled = camEnabled && !mod.camDisabled;
    if (rawMicTrack) rawMicTrack.enabled = micEnabled && !mod.muted;
    if (processedMicTrack) processedMicTrack.enabled = micEnabled && !mod.muted;
  }

  function broadcastCamStateNow() {
    if (!mySlot?.slotKey) return;
    const effectiveCam = Boolean(camEnabled && localVideoTrack && localVideoTrack.readyState === "live");
    camActiveBySlot[mySlot.slotKey] = effectiveCam;
    if (!isRoomActive) return;
    const msg = { type: "cam-state", slotKey: mySlot.slotKey, camOn: effectiveCam };
    if (role === "host") broadcastToClients(msg);
    else if (role === "player") sendToHost(msg);
  }

  function applyRemoteCamState(slotKey, camOn) {
    if (!slotKey) return;
    camActiveBySlot[slotKey] = Boolean(camOn);
    if (!camOn) {
      const st = streamsBySlot.get(slotKey);
      if (st) {
        const hasAudio = st.getAudioTracks().some((t) => t.readyState === "live");
        if (!hasAudio) streamsBySlot.delete(slotKey);
      }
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

  function rebuildLocalStream(oldSlotKey = null) {
    if (oldSlotKey && oldSlotKey !== mySlot.slotKey) {
      stopVAD(oldSlotKey);
      streamsBySlot.delete(oldSlotKey);
      delete camActiveBySlot[oldSlotKey];
    }
    applyLocalModerationToTracks();

    const tracks = [];
    if (localVideoTrack && localVideoTrack.readyState === "live" && camEnabled) tracks.push(localVideoTrack);
    const activeAudio = processedMicTrack && processedMicTrack.readyState === "live" ? processedMicTrack : rawMicTrack;
    if (activeAudio && activeAudio.readyState === "live" && micEnabled) tracks.push(activeAudio);

    if (tracks.length) {
      localCombinedStream = new MediaStream(tracks);
      streamsBySlot.set(mySlot.slotKey, localCombinedStream);
    } else {
      localCombinedStream = null;
      streamsBySlot.delete(mySlot.slotKey);
    }

    if (activeAudio && activeAudio.readyState === "live" && micEnabled) {
      startVAD(new MediaStream([activeAudio]), mySlot.slotKey, true, true);
    } else {
      stopVAD(mySlot.slotKey);
      callbacks.onMicLevel(0);
    }

    broadcastCamStateNow();
    attachStreamsToDOM();
    pushMediaToPeers();
    callbacks.onStatusChange();
  }

  async function toggleCamera() {
    const mod = moderationBySlot[mySlot.slotKey] || {};
    if (role === "player" && mod.camDisabled && !camEnabled) {
      callbacks.onToast("🚫 Twoja kamera jest wyłączona przez Gospodarza!", "#ef4444");
      return false;
    }
    if (camEnabled && localVideoTrack) {
      localVideoTrack.stop();
      localVideoTrack = null;
      camEnabled = false;
      rebuildLocalStream();
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callbacks.onToast("Kamera wymaga HTTPS (GitHub Pages) lub http://localhost!", "#ef4444");
      return false;
    }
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
      localVideoTrack = stream.getVideoTracks()[0];
      camEnabled = true;
      localVideoTrack.onended = () => {
        camEnabled = false;
        localVideoTrack = null;
        rebuildLocalStream();
      };
      rebuildLocalStream();
      callbacks.onToast("📷 Kamera włączona!", "#10b981");
      return true;
    } catch (err) {
      callbacks.onToast(`Brak dostępu do kamery (${err.name || err.message})`, "#ef4444");
      return false;
    }
  }

  async function toggleMic() {
    ensureAudioCtx();
    const mod = moderationBySlot[mySlot.slotKey] || {};
    if (role === "player" && mod.muted && !micEnabled) {
      callbacks.onToast("🔇 Twój mikrofon jest wyciszony przez Gospodarza!", "#ef4444");
      return false;
    }
    if (micEnabled && rawMicTrack) {
      rawMicTrack.stop();
      rawMicTrack = null;
      processedMicTrack = null;
      micEnabled = false;
      rebuildLocalStream();
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callbacks.onToast("Mikrofon wymaga HTTPS (GitHub Pages) lub http://localhost!", "#ef4444");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      rawMicTrack = stream.getAudioTracks()[0];
      micEnabled = true;
      buildProcessedMicTrack();
      rawMicTrack.onended = () => {
        micEnabled = false;
        rawMicTrack = null;
        processedMicTrack = null;
        rebuildLocalStream();
      };
      rebuildLocalStream();
      callbacks.onToast("🎙️ Mikrofon włączony!", "#10b981");
      return true;
    } catch (err) {
      callbacks.onToast(`Brak dostępu do mikrofonu (${err.name || err.message})`, "#ef4444");
      return false;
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
  async function startLocalRTCOffer(targetId) {
    if (!bc || !localCombinedStream || !window.RTCPeerConnection) return;
    closeLocalRTC(targetId);
    const pc = new RTCPeerConnection(ICE_CONFIG);
    localRTCPeers.set(targetId, pc);
    localCombinedStream.getTracks().forEach((t) => pc.addTrack(t, localCombinedStream));

    pc.onicecandidate = (ev) => {
      if (ev.candidate && bc) {
        bc.postMessage({
          from: role === "host" ? "host" : myLocalId,
          to: targetId,
          msg: { type: "rtc-ice", candidate: ev.candidate.toJSON(), slotKey: mySlot.slotKey }
        });
      }
    };
    pc.ontrack = (ev) => {
      const remStream = ev.streams?.[0] || new MediaStream([ev.track]);
      const peerInfo = connectedPeers.get(targetId);
      const remSlot = role === "host" ? peerInfo?.slotKey : "host";
      if (remSlot) {
        streamsBySlot.set(remSlot, remStream);
        bindRemoteVideoTrackListeners(remStream, remSlot);
        if (remStream.getAudioTracks().length) startVAD(remStream, remSlot, role === "host", false);
        attachStreamsToDOM();
      }
    };

    const offer = await pc.createOffer();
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
      closeLocalRTC(senderId);
      const pc = new RTCPeerConnection(ICE_CONFIG);
      localRTCPeers.set(senderId, pc);
      if (localCombinedStream) localCombinedStream.getTracks().forEach((t) => pc.addTrack(t, localCombinedStream));
      pc.onicecandidate = (ev) => {
        if (ev.candidate && bc) {
          bc.postMessage({
            from: role === "host" ? "host" : myLocalId,
            to: senderId,
            msg: { type: "rtc-ice", candidate: ev.candidate.toJSON(), slotKey: mySlot.slotKey }
          });
        }
      };
      pc.ontrack = (ev) => {
        const remStream = ev.streams?.[0] || new MediaStream([ev.track]);
        const remSlot = msg.slotKey || (role === "host" ? connectedPeers.get(senderId)?.slotKey : "host");
        if (remSlot) {
          streamsBySlot.set(remSlot, remStream);
          bindRemoteVideoTrackListeners(remStream, remSlot);
          if (remStream.getAudioTracks().length) startVAD(remStream, remSlot, role === "host", false);
          attachStreamsToDOM();
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      bc.postMessage({
        from: role === "host" ? "host" : myLocalId,
        to: senderId,
        msg: { type: "rtc-answer", sdp: pc.localDescription.toJSON(), slotKey: mySlot.slotKey }
      });
    } else if (msg.type === "rtc-answer") {
      const pc = localRTCPeers.get(senderId);
      if (pc) await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
    } else if (msg.type === "rtc-ice") {
      const pc = localRTCPeers.get(senderId);
      if (pc && msg.candidate) await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
    }
  }

  function closeLocalRTC(id) {
    const pc = localRTCPeers.get(id);
    if (pc) {
      try { pc.close(); } catch {}
      localRTCPeers.delete(id);
    }
  }

  // -------------------- PEERJS FULL MESH --------------------
  function bindMediaCall(call, fallbackSlotKey) {
    const remotePeerId = call.peer;
    const prev = activeMediaCalls.get(remotePeerId);
    if (prev && prev !== call) { try { prev.close(); } catch {} }
    activeMediaCalls.set(remotePeerId, call);

    call.on("stream", (remoteStream) => {
      const slot = call.metadata?.slotKey || fallbackSlotKey;
      if (!slot) return;
      streamsBySlot.set(slot, remoteStream);
      bindRemoteVideoTrackListeners(remoteStream, slot);
      if (remoteStream.getAudioTracks().length) startVAD(remoteStream, slot, role === "host", false);
      attachStreamsToDOM();
    });
    call.on("close", () => {
      if (activeMediaCalls.get(remotePeerId) === call) activeMediaCalls.delete(remotePeerId);
    });
  }

  function callPeerWithStream(remotePeerId, fallbackSlotKey) {
    if (!peer || !localCombinedStream || !remotePeerId || remotePeerId === myPeerId) return;
    try {
      const call = peer.call(remotePeerId, localCombinedStream, { metadata: { slotKey: mySlot.slotKey } });
      if (call) bindMediaCall(call, fallbackSlotKey);
    } catch {}
  }

  function pushMediaToPeers() {
    if (!localCombinedStream || !isRoomActive) return;
    if (peer) {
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
    const conn = clientConns.get(clientId);
    if (conn && conn.open) {
      try { conn.send(msg); } catch {}
    } else if (bc) {
      try { bc.postMessage({ from: "host", to: clientId, msg }); } catch {}
    }
  }

  function broadcastToClients(msg) {
    if (role !== "host" || !isRoomActive) return;
    clientConns.forEach((conn) => {
      if (conn.open) { try { conn.send(msg); } catch {} }
    });
    if (bc) {
      try { bc.postMessage({ from: "host", msg }); } catch {}
    }
  }

  function sendToHost(msg) {
    if (role !== "player" || !isRoomActive) return;
    if (hostConn && hostConn.open) { try { hostConn.send(msg); } catch {} }
    if (bc) { try { bc.postMessage({ from: myLocalId, msg }); } catch {} }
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

  function normalizeTeamIndices() {
    for (let tIdx = 0; tIdx < 2; tIdx++) {
      const members = Array.from(connectedPeers.values())
        .filter((p) => p.teamIdx === tIdx)
        .sort((a, b) => a.playerIdx - b.playerIdx);
      members.forEach((p, newIdx) => {
        const oldSlot = p.slotKey;
        const newSlot = `p-${tIdx}-${newIdx}`;
        p.playerIdx = newIdx;
        p.slotKey = newSlot;
        if (oldSlot !== newSlot && streamsBySlot.has(oldSlot)) {
          streamsBySlot.set(newSlot, streamsBySlot.get(oldSlot));
          streamsBySlot.delete(oldSlot);
        }
      });
    }
  }

  function syncHostRosterAndBroadcast() {
    normalizeTeamIndices();
    callbacks.onRosterSync(Array.from(connectedPeers.values()));
    broadcastFullState();
    syncSecretPeeksToPeers();
    syncSecretCluesToPeers();
    // Wyślij zaktualizowane info o wolnych miejscach także osobom na Entry Gate!
    broadcastToClients({ type: "room-info", info: buildRoomProbeSummary() });
  }

  function broadcastFullState() {
    if (role !== "host" || !isRoomActive) return;
    const pubState = callbacks.getPublicState();
    if (!pubState) return;
    broadcastToClients({
      type: "state",
      payload: pubState,
      buzzer: buzzerState,
      suggestions: captainSuggestions,
      moderation: moderationBySlot,
      camActive: camActiveBySlot,
      connected: Array.from(connectedPeers.values())
    });
  }

  // -------------------- ROOM PROBE (SPRAWDZENIE WOLNYCH MIEJSC PRZED WEJŚCIEM!) --------------------
  function stopProbe() {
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
          callbacks.onRoomProbeInfo(ev.data.msg.info);
        }
      };
      probeBc.postMessage({ from: myLocalId, msg: { type: "probe" } });
    }

    if (window.Peer) {
      setTimeout(() => {
        if (gotLocal) return;
        try {
          probePeer = new window.Peer(undefined, { debug: 0, config: ICE_CONFIG });
          probePeer.on("open", () => {
            const c = probePeer.connect(PEER_PREFIX + clean, { reliable: true });
            c.on("open", () => c.send({ type: "probe" }));
            c.on("data", (d) => {
              if (d?.type === "room-info") {
                callbacks.onRoomProbeInfo(d.info);
                setTimeout(stopProbe, 200);
              }
            });
          });
        } catch {}
      }, 240);
    }
  }

  // -------------------- OBSŁUGA WIADOMOŚCI (HOST) --------------------
  function handleHostIncoming(senderId, msg) {
    if (!msg || !msg.type) return;
    if (msg.type.startsWith("rtc-")) {
      handleLocalRTCSignal(senderId, msg).catch(() => {});
      return;
    }

    if (msg.type === "probe") {
      sendToClient(senderId, { type: "room-info", info: buildRoomProbeSummary() });
      return;
    }

    if (msg.type === "hello") {
      const reqTeam = Number(msg.teamIdx) === 1 ? 1 : 0;
      const existingSame = connectedPeers.get(senderId);
      const teamMembers = Array.from(connectedPeers.values()).filter((p) => p.teamIdx === reqTeam && p.id !== senderId);

      // ŚCISŁY LIMIT: MAKS 2 OSOBY W DRUŻYNIE!
      if (teamMembers.length >= MAX_PER_TEAM) {
        sendToClient(senderId, {
          type: "join-rejected",
          reason: `Drużyna ${reqTeam + 1} jest już pełna (maks. ${MAX_PER_TEAM} osoby)! Wybierz drugą drużynę.`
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
        peerId: msg.peerId || (clientConns.has(senderId) ? senderId : ""),
        slotKey: assignedSlot,
        teamIdx: reqTeam,
        playerIdx: assignedIdx,
        name: (msg.name || "Gracz").trim().slice(0, 24),
        avatar: typeof msg.avatar === "string" && msg.avatar.startsWith("data:image/") ? msg.avatar : existingSame?.avatar || "",
        isCaptain: grantedCaptain
      };

      connectedPeers.set(senderId, info);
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
      syncHostRosterAndBroadcast();
      callbacks.onStatusChange();

      if (localCombinedStream) {
        if (peer && info.peerId) callPeerWithStream(info.peerId, info.slotKey);
        else if (bc) startLocalRTCOffer(senderId).catch(() => {});
      }
      return;
    }

    if (msg.type === "bye") {
      const info = connectedPeers.get(senderId);
      closeLocalRTC(senderId);
      if (info) {
        stopVAD(info.slotKey);
        streamsBySlot.delete(info.slotKey);
        delete camActiveBySlot[info.slotKey];
        delete focusAwayBySlot[info.slotKey];
        connectedPeers.delete(senderId);
        if (window.SoundFX) window.SoundFX.leave();
        callbacks.onToast(`👋 Rozłączył się: ${info.name}`, "#94a3b8");
        syncHostRosterAndBroadcast();
        attachStreamsToDOM();
        callbacks.onStatusChange();
      }
      return;
    }

    if (msg.type === "player-focus") {
      const info = connectedPeers.get(senderId);
      if (info) {
        const isAway = Boolean(msg.away);
        const prevAway = Boolean(focusAwayBySlot[info.slotKey]);
        if (prevAway !== isAway) {
          if (isAway) focusAwayBySlot[info.slotKey] = true;
          else delete focusAwayBySlot[info.slotKey];
          callbacks.onFocusStatusUpdate(focusAwayBySlot, info.slotKey, isAway);
        }
      }
      return;
    }

    if (msg.type === "player-avatar") {
      const info = connectedPeers.get(senderId);
      if (info && typeof msg.dataUrl === "string" && msg.dataUrl.startsWith("data:image/")) {
        info.avatar = msg.dataUrl;
        syncHostRosterAndBroadcast();
      }
      return;
    }

    if (msg.type === "cam-state") {
      const info = connectedPeers.get(senderId);
      const slotKey = info ? info.slotKey : msg.slotKey;
      if (slotKey) {
        applyRemoteCamState(slotKey, Boolean(msg.camOn));
        broadcastToClients({ type: "cam-state", slotKey, camOn: Boolean(msg.camOn) });
      }
      return;
    }

    if (msg.type === "speaking") {
      setSlotSpeaking(msg.slotKey, Boolean(msg.speaking), true);
      return;
    }

    if (msg.type === "team-image") {
      const peerInfo = connectedPeers.get(senderId);
      if (peerInfo && !peerInfo.isCaptain) return;
      if (typeof msg.dataUrl === "string" && msg.dataUrl.startsWith("data:image/")) {
        callbacks.onTeamImageUpdate(peerInfo ? peerInfo.teamIdx : Number(msg.teamIdx), msg.dataUrl);
      }
      return;
    }

    if (msg.type === "buzz") {
      if (buzzerState.locked) return;
      const peerInfo = connectedPeers.get(senderId);
      const slotKey = peerInfo ? peerInfo.slotKey : msg.slotKey;
      if (buzzerState.entries.some((e) => e.slotKey === slotKey)) return;
      const now = Date.now();
      const isNewFirst = buzzerState.entries.length === 0;
      const firstAt = isNewFirst ? now : buzzerState.entries[0].at;
      buzzerState.entries.push({
        slotKey,
        teamIdx: peerInfo ? peerInfo.teamIdx : Number(msg.teamIdx),
        playerIdx: peerInfo ? peerInfo.playerIdx : Number(msg.playerIdx),
        playerName: peerInfo ? peerInfo.name : msg.playerName || "Gracz",
        deltaMs: now - firstAt,
        at: now
      });
      if (isNewFirst && window.SoundFX) window.SoundFX.buzz();
      broadcastToClients({ type: "buzzer", buzzer: buzzerState, isNewFirst });
      callbacks.onBuzzerUpdate(buzzerState, isNewFirst);
      return;
    }

    if (msg.type === "suggest") {
      const peerInfo = connectedPeers.get(senderId);
      if (peerInfo && !peerInfo.isCaptain) return;
      if (!ALLOWED_SUGGEST_KINDS.has(msg.kind)) return;
      const now = Date.now();
      const lastAt = lastSuggestAtBySender.get(senderId) || 0;
      if (now - lastAt < 420) return;
      lastSuggestAtBySender.set(senderId, now);
      const tIdx = peerInfo ? peerInfo.teamIdx : Number(msg.teamIdx);
      const group = msg.kind === "lifeline" ? "lifeline" : "board";
      const key = `${tIdx}:${group}`;
      const existing = captainSuggestions[key];
      if (existing && existing.kind === msg.kind && String(existing.targetId) === String(msg.targetId)) {
        delete captainSuggestions[key];
      } else {
        captainSuggestions[key] = {
          kind: msg.kind,
          targetId: msg.targetId,
          label: msg.label,
          playerName: peerInfo?.name || msg.playerName || "Kapitan",
          teamIdx: tIdx,
          at: now
        };
        if (window.SoundFX) window.SoundFX.suggest();
      }
      broadcastToClients({ type: "suggestions", suggestions: captainSuggestions });
      callbacks.onSuggestionUpdate(captainSuggestions);
    }
  }

  // -------------------- PRZYDZIAŁ DRUŻYN PRZEZ HOSTA --------------------
  function hostMovePlayerToOtherTeam(peerId) {
    if (role !== "host") return;
    const p = connectedPeers.get(peerId);
    if (!p) return;
    const fromTeam = p.teamIdx;
    const toTeam = fromTeam === 0 ? 1 : 0;
    const targetMembers = Array.from(connectedPeers.values()).filter((x) => x.teamIdx === toTeam);

    if (targetMembers.length >= MAX_PER_TEAM) {
      // Zamień z ostatnim graczem z drugiej drużyny!
      const swapped = targetMembers[targetMembers.length - 1];
      swapped.teamIdx = fromTeam;
      swapped.isCaptain = false;
      p.teamIdx = toTeam;
      p.isCaptain = false;
      normalizeTeamIndices();
      sendToClient(swapped.id, {
        type: "assign-slot",
        slotKey: swapped.slotKey,
        teamIdx: swapped.teamIdx,
        playerIdx: swapped.playerIdx,
        isCaptain: swapped.isCaptain
      });
    } else {
      const targetHasCap = targetMembers.some((x) => x.isCaptain);
      p.teamIdx = toTeam;
      if (targetHasCap) p.isCaptain = false;
      normalizeTeamIndices();
    }

    sendToClient(p.id, {
      type: "assign-slot",
      slotKey: p.slotKey,
      teamIdx: p.teamIdx,
      playerIdx: p.playerIdx,
      isCaptain: p.isCaptain
    });
    if (window.SoundFX) window.SoundFX.teamMove();
    syncHostRosterAndBroadcast();
    callbacks.onStatusChange();
  }

  function hostTogglePlayerCaptain(peerId) {
    if (role !== "host") return;
    const p = connectedPeers.get(peerId);
    if (!p) return;
    const makeCaptain = !p.isCaptain;
    if (makeCaptain) {
      // Zabierz rolę kapitana ewentualnemu dotychczasowemu kapitanowi w tej samej drużynie
      connectedPeers.forEach((other) => {
        if (other.teamIdx === p.teamIdx && other.id !== p.id && other.isCaptain) {
          other.isCaptain = false;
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
  function handlePlayerIncoming(senderId, msg) {
    if (!msg || !msg.type) return;
    if (msg.type.startsWith("rtc-")) {
      handleLocalRTCSignal(senderId, msg).catch(() => {});
      return;
    }

    if (msg.type === "join-rejected") {
      callbacks.onJoinRejected(msg.reason || "Nie można dołączyć do tej drużyny.");
      stopNetwork(true);
      return;
    }

    if (msg.type === "assign-slot") {
      const oldSlot = mySlot.slotKey;
      mySlot.slotKey = msg.slotKey;
      mySlot.teamIdx = Number(msg.teamIdx);
      mySlot.playerIdx = Number(msg.playerIdx);
      mySlot.isCaptain = Boolean(msg.isCaptain);
      document.body.classList.toggle("role-captain", mySlot.isCaptain);
      if (msg.captainDenied) {
        callbacks.onToast("Ta drużyna ma już Kapitana — dołączyłeś jako Zawodnik!", "#fbbf24");
      }
      if (oldSlot !== mySlot.slotKey) rebuildLocalStream(oldSlot);
      callbacks.onStatusChange();
      return;
    }

    if (msg.type === "room-info") {
      callbacks.onRoomProbeInfo(msg.info);
      return;
    }

    if (msg.type === "state") {
      buzzerState = msg.buzzer || buzzerState;
      captainSuggestions = msg.suggestions || {};
      moderationBySlot = msg.moderation || {};
      if (msg.camActive && typeof msg.camActive === "object") {
        camActiveBySlot = { ...msg.camActive, [mySlot.slotKey]: Boolean(camEnabled && localVideoTrack && localVideoTrack.readyState === "live") };
      }
      const prevPeerIds = new Set(Array.from(connectedPeers.values()).map((p) => p.peerId).filter(Boolean));
      connectedPeers.clear();
      (msg.connected || []).forEach((p) => connectedPeers.set(p.id, p));

      applyLocalModerationToTracks();
      callbacks.onStateSync(msg.payload);
      callbacks.onBuzzerUpdate(buzzerState, false);
      callbacks.onSuggestionUpdate(captainSuggestions);
      callbacks.onModerationUpdate(moderationBySlot);
      callbacks.onStatusChange();

      if (peer && localCombinedStream && myPeerId) {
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
      const nowMine = moderationBySlot[mySlot.slotKey] || {};
      applyLocalModerationToTracks();
      if (!prevMine.muted && nowMine.muted) callbacks.onToast("🔇 Gospodarz wyciszył Twój mikrofon!", "#ef4444");
      if (prevMine.muted && !nowMine.muted) callbacks.onToast("🎙️ Gospodarz odciszył Twój mikrofon!", "#10b981");
      if (!prevMine.camDisabled && nowMine.camDisabled) callbacks.onToast("📷 Gospodarz wyłączył Twoją kamerę!", "#ef4444");
      if (prevMine.camDisabled && !nowMine.camDisabled) callbacks.onToast("📷 Gospodarz odblokował Twoją kamerę!", "#10b981");
      attachStreamsToDOM();
      callbacks.onModerationUpdate(moderationBySlot);
      return;
    }

    if (msg.type === "buzzer") {
      const wasEmpty = buzzerState.entries.length === 0;
      buzzerState = msg.buzzer || { locked: false, entries: [] };
      const isNewFirst = Boolean(msg.isNewFirst || (wasEmpty && buzzerState.entries.length > 0));
      if (isNewFirst && window.SoundFX) window.SoundFX.buzz();
      callbacks.onBuzzerUpdate(buzzerState, isNewFirst);
      return;
    }

    if (msg.type === "suggestions") {
      captainSuggestions = msg.suggestions || {};
      callbacks.onSuggestionUpdate(captainSuggestions);
      return;
    }

    if (msg.type === "cam-state") {
      if (msg.slotKey !== mySlot.slotKey) applyRemoteCamState(msg.slotKey, Boolean(msg.camOn));
      return;
    }

    if (msg.type === "speaking") {
      if (msg.slotKey !== mySlot.slotKey) setSlotSpeaking(msg.slotKey, Boolean(msg.speaking), false);
      return;
    }

    if (msg.type === "secret-peeks") {
      const prevLen = secretPeeksForMe.length;
      secretPeeksForMe = Array.isArray(msg.peeks) ? msg.peeks : [];
      if (secretPeeksForMe.length > prevLen && window.SoundFX) window.SoundFX.clueUnblur();
      callbacks.onSecretPeekUpdate(secretPeeksForMe);
      return;
    }

    if (msg.type === "secret-clues") {
      const prevLen = secretCluesForMe.length;
      secretCluesForMe = Array.isArray(msg.clues) ? msg.clues : [];
      if (secretCluesForMe.length > prevLen && window.SoundFX) window.SoundFX.clueUnblur();
      callbacks.onSecretPeekUpdate(secretCluesForMe);
      return;
    }

    if (msg.type === "splash") callbacks.onRemoteSplash(msg);
    if (msg.type === "answer-splash") callbacks.onRemoteAnswerSplash(msg);
    if (msg.type === "fx") callbacks.onRemoteFx(msg);
  }

  // -------------------- TRWAŁE TAJNE PODGLĄDY KART DLA OBU DRUŻYN RÓWNOCZEŚNIE --------------------
  function syncSecretPeeksToPeers() {
    connectedPeers.forEach((p) => {
      const tIdx = p.teamIdx === 1 ? 1 : 0;
      sendToClient(p.id, { type: "secret-peeks", peeks: secretPeeksByTeam[tIdx] || [] });
    });
  }

  function hostSecretPeekTile(targetTeamIdx, tileId, visualNum, tileData) {
    if (role !== "host") return;
    const tIdx = Number(targetTeamIdx) === 1 ? 1 : 0;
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

    syncSecretPeeksToPeers();
    if (window.SoundFX) window.SoundFX.clueUnblur();
    callbacks.onSecretPeekUpdate(secretPeeksByTeam);
  }

  function hostRemoveSecretPeekTile(targetTeamIdx, tileId) {
    if (role !== "host") return;
    const tIdx = Number(targetTeamIdx) === 1 ? 1 : 0;
    secretPeeksByTeam[tIdx] = (secretPeeksByTeam[tIdx] || []).filter((x) => x.tileId !== tileId);
    syncSecretPeeksToPeers();
    callbacks.onSecretPeekUpdate(secretPeeksByTeam);
  }

  function hostClearSecretPeek(targetTeamIdx = null) {
    if (role !== "host") return;
    if (targetTeamIdx === 0 || targetTeamIdx === 1) {
      secretPeeksByTeam[targetTeamIdx] = [];
    } else {
      secretPeeksByTeam = { 0: [], 1: [] };
    }
    syncSecretPeeksToPeers();
    callbacks.onSecretPeekUpdate(secretPeeksByTeam);
  }

  // -------------------- TAJNY EKSTRA MATERIAŁ (4 MATERIAŁY — WIDOCZNY TYLKO DLA DRUŻYNY, KTÓRA UŻYŁA!) --------------------
  function syncSecretCluesToPeers() {
    connectedPeers.forEach((p) => {
      const tIdx = p.teamIdx === 1 ? 1 : 0;
      sendToClient(p.id, { type: "secret-clues", clues: secretCluesByTeam[tIdx] || [] });
    });
  }

  function hostAddSecretClue(targetTeamIdx, clueIdx, clueObj) {
    if (role !== "host") return;
    const tIdx = Number(targetTeamIdx) === 1 ? 1 : 0;
    const arr = secretCluesByTeam[tIdx] || [];
    const entry = { clueIdx: Number(clueIdx), clue: { ...clueObj } };
    const idx = arr.findIndex((x) => x.clueIdx === entry.clueIdx);
    if (idx >= 0) arr[idx] = entry;
    else arr.push(entry);
    secretCluesByTeam[tIdx] = arr;
    syncSecretCluesToPeers();
    if (window.SoundFX) window.SoundFX.clueUnblur();
    callbacks.onSecretPeekUpdate(secretCluesByTeam);
  }

  function hostRemoveSecretClue(targetTeamIdx, clueIdx) {
    if (role !== "host") return;
    const tIdx = Number(targetTeamIdx) === 1 ? 1 : 0;
    secretCluesByTeam[tIdx] = (secretCluesByTeam[tIdx] || []).filter((x) => x.clueIdx !== Number(clueIdx));
    syncSecretCluesToPeers();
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
      if (moderationBySlot[slotKey].muted) speakingBySlot.set(slotKey, false);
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

  function startHostRoom(customCode = "") {
    stopProbe();
    closeConnectionsOnly();
    const prevSlot = mySlot.slotKey;
    role = "host";
    mySlot = { slotKey: "host", teamIdx: -1, playerIdx: -1, name: "Gospodarz", isCaptain: false };
    roomCode = (customCode || generateRoomCode()).trim().toUpperCase();
    isRoomActive = true;
    transport = "local";

    if (window.BroadcastChannel) {
      bc = new BroadcastChannel(PEER_PREFIX + roomCode);
      bc.onmessage = (ev) => {
        if (!ev.data || ev.data.from === "host") return;
        if (ev.data.to && ev.data.to !== "host") return;
        handleHostIncoming(ev.data.from, ev.data.msg);
      };
    }

    if (window.Peer) {
      try {
        peer = new window.Peer(PEER_PREFIX + roomCode, { debug: 1, config: ICE_CONFIG });
        peer.on("open", (id) => {
          myPeerId = id;
          transport = "both";
          callbacks.onToast(`🌐 Pokój Online otwarty: ${roomCode}`, "#10b981");
          callbacks.onStatusChange();
        });
        peer.on("connection", (conn) => {
          clientConns.set(conn.peer, conn);
          conn.on("data", (data) => handleHostIncoming(conn.peer, data));
          conn.on("close", () => {
            clientConns.delete(conn.peer);
            handleHostIncoming(conn.peer, { type: "bye" });
          });
        });
        peer.on("call", (call) => {
          call.answer(localCombinedStream || undefined);
          bindMediaCall(call, call.metadata?.slotKey);
        });
        peer.on("error", (err) => {
          console.warn("PeerJS host info:", err?.type || err);
          if (err?.type === "unavailable-id") callbacks.onToast("Kod pokoju zajęty — spróbuj ponownie!", "#ef4444");
          callbacks.onStatusChange();
        });
      } catch {}
    }

    document.body.classList.remove("role-locked", "role-player", "role-captain");
    // Wyczyść pustych graczy przy otwarciu pokoju online — pojawią się wyłącznie żywi połączeni gracze!
    syncHostRosterAndBroadcast();
    rebuildLocalStream(prevSlot);
    callbacks.onStatusChange();
    return roomCode;
  }

  function joinRoom({ code, teamIdx, name, isCaptain, avatar = "", pendingTeamImage = "" }) {
    stopProbe();
    closeConnectionsOnly();
    const prevSlot = mySlot.slotKey;
    role = "player";
    roomCode = String(code || "").trim().toUpperCase();
    if (!roomCode) {
      callbacks.onToast("Wpisz kod pokoju od Gospodarza!", "#ef4444");
      return false;
    }

    const tIdx = Number(teamIdx) === 1 ? 1 : 0;
    const slotKey = `p-${tIdx}-0`;
    mySlot = {
      slotKey,
      teamIdx: tIdx,
      playerIdx: 0,
      name: (name || "Gracz").trim().slice(0, 24),
      isCaptain: Boolean(isCaptain)
    };
    isRoomActive = true;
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
      avatar,
      camOn: Boolean(camEnabled && localVideoTrack && localVideoTrack.readyState === "live"),
      isCaptain: mySlot.isCaptain
    });

    const sendPendingLogo = () => {
      if (mySlot.isCaptain && pendingTeamImage) sendTeamImage(pendingTeamImage);
    };

    let gotLocalSync = false;
    if (window.BroadcastChannel) {
      bc = new BroadcastChannel(PEER_PREFIX + roomCode);
      bc.onmessage = (ev) => {
        if (!ev.data || ev.data.from !== "host") return;
        if (ev.data.to && ev.data.to !== myLocalId) return;
        if (!gotLocalSync) {
          gotLocalSync = true;
          transport = "local";
          sendPendingLogo();
          if (localCombinedStream) startLocalRTCOffer("host").catch(() => {});
        }
        handlePlayerIncoming("host", ev.data.msg);
      };
      bc.postMessage({ from: myLocalId, msg: buildHello("") });
    }

    if (window.Peer) {
      setTimeout(() => {
        if (gotLocalSync || !isRoomActive) return;
        try {
          peer = new window.Peer(undefined, { debug: 1, config: ICE_CONFIG });
          peer.on("open", (id) => {
            myPeerId = id;
            hostConn = peer.connect(PEER_PREFIX + roomCode, { reliable: true });
            hostConn.on("open", () => {
              transport = "peerjs";
              hostConn.send(buildHello(myPeerId));
              sendPendingLogo();
              pushMediaToPeers();
              callbacks.onToast(`🌐 Połączono z pokojem ${roomCode}!`, "#10b981");
              callbacks.onStatusChange();
            });
            hostConn.on("data", (data) => handlePlayerIncoming("host", data));
            hostConn.on("close", () => {
              callbacks.onToast("Rozłączono z Gospodarzem.", "#ef4444");
              callbacks.onStatusChange();
            });
          });
          peer.on("call", (call) => {
            call.answer(localCombinedStream || undefined);
            bindMediaCall(call, call.metadata?.slotKey || "host");
          });
          peer.on("error", (err) => {
            callbacks.onToast(`Błąd połączenia z pokojem ${roomCode} (${err?.type || "błąd"}).`, "#ef4444");
          });
        } catch {}
      }, 260);
    }

    callbacks.onStatusChange();
    return true;
  }

  function closeConnectionsOnly() {
    if (role === "player" && isRoomActive) sendToHost({ type: "bye" });
    localRTCPeers.forEach((pc) => { try { pc.close(); } catch {} });
    localRTCPeers.clear();
    activeMediaCalls.forEach((c) => { try { c.close(); } catch {} });
    activeMediaCalls.clear();
    if (bc) { try { bc.close(); } catch {} bc = null; }
    if (hostConn) { try { hostConn.close(); } catch {} hostConn = null; }
    clientConns.forEach((c) => { try { c.close(); } catch {} });
    clientConns.clear();
    if (peer) { try { peer.destroy(); } catch {} peer = null; }
    myPeerId = "";
    connectedPeers.clear();
    isRoomActive = false;
    transport = "none";
  }

  function stopNetwork(returnToLocked = false) {
    closeConnectionsOnly();
    if (returnToLocked) {
      role = "locked";
      mySlot = { slotKey: "entry", teamIdx: -1, playerIdx: -1, name: "", isCaptain: false };
      document.body.classList.add("role-player", "role-locked");
      document.body.classList.remove("role-captain");
    }
    callbacks.onStatusChange();
  }

  // -------------------- BUZZER, AVATAR, LOGO & PODŚWIETLENIA --------------------
  function pressBuzzer(forcedTeamIdx = null) {
    if (role === "player") {
      if (buzzerState.locked) {
        callbacks.onToast("🔒 Buzzer jest zablokowany przez Gospodarza!", "#fbbf24");
        return;
      }
      if (buzzerState.entries.some((e) => e.slotKey === mySlot.slotKey)) return;
      sendToHost({
        type: "buzz",
        slotKey: mySlot.slotKey,
        teamIdx: mySlot.teamIdx,
        playerIdx: mySlot.playerIdx,
        playerName: mySlot.name
      });
      if (window.SoundFX) window.SoundFX.buzz();
    } else if (role === "host" && forcedTeamIdx !== null) {
      handleHostIncoming(`host_team_${forcedTeamIdx}`, {
        type: "buzz",
        slotKey: `team_${forcedTeamIdx}`,
        teamIdx: forcedTeamIdx,
        playerIdx: 0,
        playerName: `Drużyna ${forcedTeamIdx + 1}`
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

  let lastClientSuggestAt = 0;
  function sendCaptainSuggestion(kind, targetId, label) {
    if (role !== "player" || !mySlot.isCaptain) return;
    if (!ALLOWED_SUGGEST_KINDS.has(kind)) return;
    const now = Date.now();
    if (now - lastClientSuggestAt < 420) return;
    lastClientSuggestAt = now;
    sendToHost({
      type: "suggest",
      kind,
      targetId,
      label,
      teamIdx: mySlot.teamIdx,
      playerName: mySlot.name
    });
    if (window.SoundFX) window.SoundFX.suggest();
  }

  function sendTeamImage(dataUrl) {
    if (role !== "player" || !mySlot.isCaptain || !dataUrl) return;
    sendToHost({ type: "team-image", teamIdx: mySlot.teamIdx, dataUrl });
  }

  function sendMyAvatar(dataUrl) {
    if (role !== "player" || !dataUrl) return;
    sendToHost({ type: "player-avatar", dataUrl });
  }

  function sendFocusAway(isAway) {
    if (role !== "player" || !isRoomActive) return;
    sendToHost({ type: "player-focus", away: Boolean(isAway) });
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
    broadcastToClients({ type: "answer-splash", ...payload });
  }

  function broadcastFx(count, colors, fxType, sound = "") {
    if (role !== "host" || !isRoomActive) return;
    broadcastToClients({ type: "fx", count, colors, fxType, sound });
  }

  function getInviteUrl() {
    if (!roomCode) return "";
    const url = new URL(window.location.href);
    url.searchParams.set("room", roomCode);
    return url.toString();
  }

  window.addEventListener("beforeunload", () => {
    if (role === "player" && isRoomActive) sendToHost({ type: "bye" });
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
    getMicVolumePct: () => Math.round(micGainValue * 100),
    setMicVolume,
    isRemoteAudioOn: () => playRemoteAudio,
    toggleRemoteAudio: () => {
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
    sendTeamImage,
    sendMyAvatar,
    clearSuggestions
  };
})();
