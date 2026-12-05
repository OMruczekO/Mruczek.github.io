// ============================================================================
// NETWORK.JS — Pełny WebRTC Mesh (PeerJS + Local BroadcastChannel),
// Niezawodne Audio (<audio> + GainNode 0-200%), Kamerki, VAD Obwódki,
// Moderacja Hosta (Mute / Wyłącz Kamerę), Buzzer & Podświetlenia Drużyn
// ============================================================================

window.TurniejNet = (() => {
  const PEER_PREFIX = "tog26-";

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
  let clientConns = new Map(); // peerId -> DataConnection
  let activeMediaCalls = new Map(); // remotePeerId -> MediaConnection
  let bc = null;
  let myLocalId = "cli_" + Math.random().toString(36).slice(2, 9);
  const localRTCPeers = new Map();

  let connectedPeers = new Map(); // id -> { id, peerId, slotKey, teamIdx, playerIdx, name, isCaptain }
  const streamsBySlot = new Map(); // slotKey -> MediaStream
  const speakingBySlot = new Map(); // slotKey -> boolean
  const vadMonitors = new Map(); // slotKey -> { stop }
  const remoteAudioEls = new Map(); // slotKey -> HTMLAudioElement

  // Moderacja Hosta per slot: { muted: boolean, camDisabled: boolean }
  let moderationBySlot = {};

  // Lokalne media + GainNode do głośności mikrofonu (0% - 200%)
  let localVideoTrack = null;
  let rawMicTrack = null;
  let processedMicTrack = null;
  let micGainNode = null;
  let micGainValue = 1.0; // 100%
  let micDestNode = null;
  let micSourceNode = null;
  let localCombinedStream = null;
  let camEnabled = false;
  let micEnabled = false;
  let playRemoteAudio = true; // DOMYŚLNIE WŁĄCZONE — dźwięk przechodzi od razu na GitHub Pages!

  let buzzerState = { locked: false, entries: [] };
  let captainSuggestions = {}; // "${teamIdx}:lifeline" | "${teamIdx}:board"

  let callbacks = {
    onStateSync: () => {},
    onStatusChange: () => {},
    onPlayerJoin: () => {},
    onTeamImageUpdate: () => {},
    onBuzzerUpdate: () => {},
    onSuggestionUpdate: () => {},
    onModerationUpdate: () => {},
    onRemoteSplash: () => {},
    onMicLevel: () => {},
    onToast: () => {},
    getPublicState: () => null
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

  // -------------------- DEDYKOWANE ODTWARZANIE AUDIO WEBRTC --------------------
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
    // Usuń nieistniejące sloty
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
      if (audioEl.srcObject !== stream) {
        audioEl.srcObject = stream;
      }
      const mod = moderationBySlot[slot] || {};
      audioEl.muted = !playRemoteAudio || Boolean(mod.muted);
      audioEl.volume = 1.0;
      audioEl.play().catch(() => {});
    });
  }

  // Odblokuj autoplay audio przy dowolnym kliknięciu użytkownika (wymóg przeglądarek)
  document.addEventListener("pointerdown", () => {
    remoteAudioEls.forEach((el) => {
      if (el.paused && el.srcObject) el.play().catch(() => {});
    });
    if (sharedAudioCtx && sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
  });

  // -------------------- DOM SYNC DLA KAMER I OBWÓDEK MÓWIENIA --------------------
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
      const hasLiveVideo =
        !mod.camDisabled && stream && stream.getVideoTracks().some((t) => t.readyState === "live" && t.enabled);
      const parent = video.closest(".cam-avatar-frame, .spotlight-cam-wrap");
      if (hasLiveVideo) {
        if (video.srcObject !== stream) video.srcObject = stream;
        // Audio odtwarzane jest przez dedykowany <audio>, więc <video> jest wyciszone (brak podwójnego dźwięku!)
        video.muted = true;
        video.classList.remove("hidden");
        video.play().catch(() => {});
        if (parent) parent.classList.add("has-cam");
      } else {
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
    if (micGainNode && sharedAudioCtx) {
      micGainNode.gain.setValueAtTime(micGainValue, sharedAudioCtx.currentTime);
    }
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

  // -------------------- LOKALNA KAMERA, MIKROFON I MODERACJA --------------------
  function applyLocalModerationToTracks() {
    const mod = moderationBySlot[mySlot.slotKey] || {};
    if (localVideoTrack) localVideoTrack.enabled = camEnabled && !mod.camDisabled;
    if (rawMicTrack) rawMicTrack.enabled = micEnabled && !mod.muted;
    if (processedMicTrack) processedMicTrack.enabled = micEnabled && !mod.muted;
  }

  function rebuildLocalStream(oldSlotKey = null) {
    if (oldSlotKey && oldSlotKey !== mySlot.slotKey) {
      stopVAD(oldSlotKey);
      streamsBySlot.delete(oldSlotKey);
    }
    applyLocalModerationToTracks();

    const tracks = [];
    if (localVideoTrack && localVideoTrack.readyState === "live") tracks.push(localVideoTrack);
    const activeAudio = processedMicTrack && processedMicTrack.readyState === "live" ? processedMicTrack : rawMicTrack;
    if (activeAudio && activeAudio.readyState === "live") tracks.push(activeAudio);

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

  // -------------------- PEERJS FULL MESH CALLS (KAŻDY SŁYSZY I WIDZI KAŻDEGO!) --------------------
  function bindMediaCall(call, fallbackSlotKey) {
    const remotePeerId = call.peer;
    const prev = activeMediaCalls.get(remotePeerId);
    if (prev && prev !== call) {
      try { prev.close(); } catch {}
    }
    activeMediaCalls.set(remotePeerId, call);

    call.on("stream", (remoteStream) => {
      const slot = call.metadata?.slotKey || fallbackSlotKey;
      if (!slot) return;
      streamsBySlot.set(slot, remoteStream);
      if (remoteStream.getAudioTracks().length) {
        startVAD(remoteStream, slot, role === "host", false);
      }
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
    } catch (e) {
      console.warn("callPeerWithStream error:", e);
    }
  }

  function pushMediaToPeers() {
    if (!localCombinedStream || !isRoomActive) return;
    if (peer) {
      if (role === "host") {
        connectedPeers.forEach((p) => {
          if (p.peerId) callPeerWithStream(p.peerId, p.slotKey);
        });
      } else if (role === "player") {
        // Zadzwoń do Hosta ORAZ do wszystkich pozostałych podłączonych graczy (Mesh!)
        if (hostConn && hostConn.open) callPeerWithStream(PEER_PREFIX + roomCode, "host");
        connectedPeers.forEach((p) => {
          if (p.peerId && p.peerId !== myPeerId) callPeerWithStream(p.peerId, p.slotKey);
        });
      }
    }
    if (bc) {
      if (role === "host") {
        connectedPeers.forEach((p, id) => {
          if (!clientConns.has(id)) startLocalRTCOffer(id).catch(() => {});
        });
      } else if (role === "player" && transport === "local") {
        startLocalRTCOffer("host").catch(() => {});
      }
    }
  }

  // -------------------- WYSYŁANIE WIADOMOŚCI --------------------
  function broadcastToClients(msg) {
    if (role !== "host" || !isRoomActive) return;
    clientConns.forEach((conn) => {
      if (conn.open) {
        try { conn.send(msg); } catch {}
      }
    });
    if (bc) {
      try { bc.postMessage({ from: "host", msg }); } catch {}
    }
  }

  function sendToHost(msg) {
    if (role !== "player" || !isRoomActive) return;
    if (hostConn && hostConn.open) {
      try { hostConn.send(msg); } catch {}
    }
    if (bc) {
      try { bc.postMessage({ from: myLocalId, msg }); } catch {}
    }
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
      connected: Array.from(connectedPeers.values())
    });
  }

  // -------------------- OBSŁUGA WIADOMOŚCI (HOST) --------------------
  function handleHostIncoming(senderId, msg) {
    if (!msg || !msg.type) return;
    if (msg.type.startsWith("rtc-")) {
      handleLocalRTCSignal(senderId, msg).catch(() => {});
      return;
    }

    if (msg.type === "hello") {
      const info = {
        id: senderId,
        peerId: msg.peerId || (clientConns.has(senderId) ? senderId : ""),
        slotKey: msg.slotKey,
        teamIdx: Number(msg.teamIdx),
        playerIdx: Number(msg.playerIdx),
        name: (msg.name || "Gracz").trim(),
        isCaptain: Boolean(msg.isCaptain)
      };
      connectedPeers.set(senderId, info);
      callbacks.onPlayerJoin(info);
      callbacks.onToast(`🌐 Dołączył: ${info.name}${info.isCaptain ? " (👑 Kapitan)" : ""}`, "#00e5ff");
      callbacks.onStatusChange();
      broadcastFullState();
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
        connectedPeers.delete(senderId);
        attachStreamsToDOM();
        callbacks.onStatusChange();
        broadcastFullState();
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
        callbacks.onTeamImageUpdate(Number(msg.teamIdx), msg.dataUrl);
      }
      return;
    }

    if (msg.type === "buzz") {
      if (buzzerState.locked) return;
      if (buzzerState.entries.some((e) => e.slotKey === msg.slotKey)) return;
      const now = Date.now();
      const isNewFirst = buzzerState.entries.length === 0;
      const firstAt = isNewFirst ? now : buzzerState.entries[0].at;
      buzzerState.entries.push({
        slotKey: msg.slotKey,
        teamIdx: Number(msg.teamIdx),
        playerIdx: Number(msg.playerIdx),
        playerName: msg.playerName || "Gracz",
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
      const group = msg.kind === "lifeline" ? "lifeline" : "board";
      const key = `${msg.teamIdx}:${group}`;
      const existing = captainSuggestions[key];
      if (existing && existing.kind === msg.kind && String(existing.targetId) === String(msg.targetId)) {
        delete captainSuggestions[key];
      } else {
        captainSuggestions[key] = {
          kind: msg.kind,
          targetId: msg.targetId,
          label: msg.label,
          playerName: msg.playerName || peerInfo?.name || "Kapitan",
          teamIdx: Number(msg.teamIdx),
          at: Date.now()
        };
        if (window.SoundFX) window.SoundFX.suggest();
      }
      broadcastToClients({ type: "suggestions", suggestions: captainSuggestions });
      callbacks.onSuggestionUpdate(captainSuggestions);
    }
  }

  // -------------------- OBSŁUGA WIADOMOŚCI (GRACZ) --------------------
  function handlePlayerIncoming(senderId, msg) {
    if (!msg || !msg.type) return;
    if (msg.type.startsWith("rtc-")) {
      handleLocalRTCSignal(senderId, msg).catch(() => {});
      return;
    }

    if (msg.type === "state") {
      buzzerState = msg.buzzer || buzzerState;
      captainSuggestions = msg.suggestions || {};
      moderationBySlot = msg.moderation || {};
      const prevPeerIds = new Set(Array.from(connectedPeers.values()).map((p) => p.peerId).filter(Boolean));
      connectedPeers.clear();
      (msg.connected || []).forEach((p) => connectedPeers.set(p.id, p));

      applyLocalModerationToTracks();
      callbacks.onStateSync(msg.payload);
      callbacks.onBuzzerUpdate(buzzerState, false);
      callbacks.onSuggestionUpdate(captainSuggestions);
      callbacks.onModerationUpdate(moderationBySlot);
      callbacks.onStatusChange();

      // Nowo podłączeni koledzy w Meshu (PeerJS): zadzwoń z własnym strumieniem!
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

    if (msg.type === "speaking") {
      if (msg.slotKey !== mySlot.slotKey) setSlotSpeaking(msg.slotKey, Boolean(msg.speaking), false);
      return;
    }

    if (msg.type === "splash") callbacks.onRemoteSplash(msg);
  }

  // -------------------- MODERACJA HOSTA (MUTE / CAM-OFF) --------------------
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
    const prevSlot = mySlot.slotKey;
    role = "host";
    mySlot = { slotKey: "host", teamIdx: -1, playerIdx: -1, name: "Gospodarz", isCaptain: false };
    document.body.classList.remove("role-locked", "role-player", "role-captain");
    rebuildLocalStream(prevSlot);
    callbacks.onStatusChange();
  }

  function startHostRoom(customCode = "") {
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
      } catch (e) {
        console.warn("PeerJS fallback:", e);
      }
    }

    document.body.classList.remove("role-locked", "role-player", "role-captain");
    rebuildLocalStream(prevSlot);
    callbacks.onStatusChange();
    return roomCode;
  }

  function joinRoom({ code, teamIdx, playerIdx, name, isCaptain, pendingTeamImage = "" }) {
    closeConnectionsOnly();
    const prevSlot = mySlot.slotKey;
    role = "player";
    roomCode = String(code || "").trim().toUpperCase();
    if (!roomCode) {
      callbacks.onToast("Wpisz kod pokoju od Gospodarza!", "#ef4444");
      return false;
    }

    const slotKey = `p-${teamIdx}-${playerIdx}`;
    mySlot = {
      slotKey,
      teamIdx: Number(teamIdx),
      playerIdx: Number(playerIdx),
      name: (name || "Gracz").trim(),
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
      playerIdx: mySlot.playerIdx,
      name: mySlot.name,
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
        } catch (e) {
          console.warn(e);
        }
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

  // -------------------- BUZZER, LOGO & PODŚWIETLENIA --------------------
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
      // Pozwala Hostowi kliknąć okrągły buzzer drużyny podczas gry offline / testów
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

  function sendCaptainSuggestion(kind, targetId, label) {
    if (role !== "player" || !mySlot.isCaptain) return;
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
    isSlotConnected: (slotKey) => Array.from(connectedPeers.values()).some((p) => p.slotKey === slotKey),
    getBuzzerState: () => buzzerState,
    getSuggestions: () => captainSuggestions,
    getModeration: () => moderationBySlot,
    getSlotModeration: (slotKey) => moderationBySlot[slotKey] || { muted: false, camDisabled: false },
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
    unlockHostRole,
    startHostRoom,
    joinRoom,
    stopNetwork,
    broadcastFullState,
    broadcastSplash,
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
    clearSuggestions
  };
})();
