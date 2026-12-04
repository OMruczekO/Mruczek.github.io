// ============================================================================
// NETWORK.JS — Tryb Sieciowy (PeerJS WebRTC + Local BroadcastChannel),
// Kamerki, Obwódki Mówienia (VAD), Buzzer (Kto pierwszy!) & Sugestie Kapitana
// ============================================================================

window.TurniejNet = (() => {
  const PEER_PREFIX = "tog26-";

  let role = "host"; // "host" | "player"
  let roomCode = "";
  let isRoomActive = false;
  let transport = "none"; // "none" | "peerjs" | "local" | "both"

  // Dane lokalnego gracza (gdy role === "player")
  let mySlot = {
    slotKey: "host",
    teamIdx: -1,
    playerIdx: -1,
    name: "Gospodarz",
    isCaptain: false
  };

  // Połączenia PeerJS (Host -> mapa peerId -> conn) oraz BroadcastChannel
  let peer = null;
  let hostConn = null;
  let clientConns = new Map(); // peerId -> DataConnection
  let bc = null;
  let myLocalId = "cli_" + Math.random().toString(36).slice(2, 9);

  // Stan połączonych graczy, kamer i mówienia
  let connectedPeers = new Map(); // id -> { id, slotKey, teamIdx, playerIdx, name, isCaptain }
  const streamsBySlot = new Map(); // slotKey -> MediaStream
  const speakingBySlot = new Map(); // slotKey -> boolean
  const vadMonitors = new Map(); // slotKey -> { stop }

  // Lokalne media (kamera + mikrofon)
  let localVideoTrack = null;
  let localAudioTrack = null;
  let localCombinedStream = null;
  let camEnabled = false;
  let micEnabled = false;
  let playRemoteAudio = false; // domyślnie wyciszone w przeglądarce (brak echa z Discordem!)

  // Buzzer i Sugestie Kapitana
  let buzzerState = {
    locked: false,
    entries: [] // { slotKey, teamIdx, playerIdx, playerName, deltaMs, at }
  };
  let captainSuggestions = {}; // teamIdx ("0"|"1") -> { kind, targetId, label, playerName, teamIdx, at }

  // Callbacki ustawiane przez app.js
  let callbacks = {
    onStateSync: () => {},
    onStatusChange: () => {},
    onBuzzerUpdate: () => {},
    onSuggestionUpdate: () => {},
    onToast: () => {},
    getPublicState: () => null,
    getTeamMeta: () => null
  };

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return `TOG-${code}`;
  }

  // -------------------- DOM SYNC DLA KAMER I OBWÓDEK MÓWIENIA --------------------
  function attachStreamsToDOM() {
    document.querySelectorAll("video[data-cam-slot]").forEach((video) => {
      const slot = video.dataset.camSlot;
      const stream = streamsBySlot.get(slot);
      if (stream && stream.getVideoTracks().some((t) => t.readyState === "live" && t.enabled)) {
        if (video.srcObject !== stream) {
          video.srcObject = stream;
        }
        video.muted = slot === mySlot.slotKey || !playRemoteAudio;
        video.classList.remove("hidden");
        video.play().catch(() => {});
        const parent = video.closest(".cam-avatar-frame");
        if (parent) parent.classList.add("has-cam");
      } else {
        if (video.srcObject) video.srcObject = null;
        video.classList.add("hidden");
        const parent = video.closest(".cam-avatar-frame");
        if (parent) parent.classList.remove("has-cam");
      }
    });
    applySpeakingToDOM();
  }

  function applySpeakingToDOM() {
    document.querySelectorAll("[data-voice-slot]").forEach((el) => {
      const slot = el.dataset.voiceSlot;
      const isSpeaking = Boolean(speakingBySlot.get(slot));
      el.classList.toggle("is-speaking", isSpeaking);
    });
  }

  function setSlotSpeaking(slotKey, isSpeaking, shouldBroadcast = false) {
    const prev = Boolean(speakingBySlot.get(slotKey));
    if (prev === isSpeaking) return;
    speakingBySlot.set(slotKey, isSpeaking);
    applySpeakingToDOM();

    if (shouldBroadcast && isRoomActive) {
      const msg = { type: "speaking", slotKey, speaking: isSpeaking };
      if (role === "host") broadcastToClients(msg);
      else sendToHost(msg);
    }
  }

  // -------------------- VOICE ACTIVITY DETECTION (VAD — OBWÓDKI MÓWIENIA) --------------------
  let vadAudioCtx = null;

  function startVAD(stream, slotKey, shouldBroadcast = false) {
    stopVAD(slotKey);
    if (!stream || !stream.getAudioTracks().length) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      if (!vadAudioCtx) vadAudioCtx = new AudioCtx();
      if (vadAudioCtx.state === "suspended") vadAudioCtx.resume().catch(() => {});

      const source = vadAudioCtx.createMediaStreamSource(stream);
      const analyser = vadAudioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let holdUntil = 0;
      let stopped = false;

      const interval = setInterval(() => {
        if (stopped) return;
        const tracks = stream.getAudioTracks();
        if (!tracks.length || !tracks[0].enabled || tracks[0].readyState !== "live") {
          setSlotSpeaking(slotKey, false, shouldBroadcast);
          return;
        }
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const now = performance.now();
        if (rms > 0.028) {
          holdUntil = now + 300;
          setSlotSpeaking(slotKey, true, shouldBroadcast);
        } else if (now > holdUntil) {
          setSlotSpeaking(slotKey, false, shouldBroadcast);
        }
      }, 65);

      vadMonitors.set(slotKey, {
        stop() {
          stopped = true;
          clearInterval(interval);
          try { source.disconnect(); } catch {}
          setSlotSpeaking(slotKey, false, shouldBroadcast);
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

  // -------------------- LOKALNA KAMERA I MIKROFON --------------------
  function rebuildLocalStream() {
    const tracks = [];
    if (localVideoTrack && localVideoTrack.readyState === "live") tracks.push(localVideoTrack);
    if (localAudioTrack && localAudioTrack.readyState === "live") tracks.push(localAudioTrack);

    if (tracks.length) {
      localCombinedStream = new MediaStream(tracks);
      streamsBySlot.set(mySlot.slotKey, localCombinedStream);
    } else {
      localCombinedStream = null;
      streamsBySlot.delete(mySlot.slotKey);
    }

    if (localAudioTrack && localAudioTrack.readyState === "live" && micEnabled) {
      startVAD(new MediaStream([localAudioTrack]), mySlot.slotKey, true);
    } else {
      stopVAD(mySlot.slotKey);
    }

    attachStreamsToDOM();
    pushMediaToPeers();
    callbacks.onStatusChange();
  }

  async function toggleCamera() {
    if (camEnabled && localVideoTrack) {
      localVideoTrack.stop();
      localVideoTrack = null;
      camEnabled = false;
      rebuildLocalStream();
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callbacks.onToast("Kamera wymaga HTTPS lub http://localhost (użyj START-SERWER.bat)!", "#ef4444");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false
      });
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
      callbacks.onToast(`Brak dostępu do kamery: ${err.message}`, "#ef4444");
      return false;
    }
  }

  async function toggleMic() {
    if (micEnabled && localAudioTrack) {
      localAudioTrack.stop();
      localAudioTrack = null;
      micEnabled = false;
      rebuildLocalStream();
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      callbacks.onToast("Mikrofon wymaga HTTPS lub http://localhost!", "#ef4444");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localAudioTrack = stream.getAudioTracks()[0];
      micEnabled = true;
      localAudioTrack.onended = () => {
        micEnabled = false;
        localAudioTrack = null;
        rebuildLocalStream();
      };
      rebuildLocalStream();
      callbacks.onToast("🎙️ Mikrofon aktywny — obwódka mówienia działa!", "#10b981");
      return true;
    } catch (err) {
      callbacks.onToast(`Brak dostępu do mikrofonu: ${err.message}`, "#ef4444");
      return false;
    }
  }

  function pushMediaToPeers() {
    if (!peer || !localCombinedStream || !isRoomActive) return;
    if (role === "host") {
      clientConns.forEach((conn, peerId) => {
        try {
          peer.call(peerId, localCombinedStream, { metadata: { slotKey: mySlot.slotKey } });
        } catch {}
      });
    } else if (role === "player" && hostConn && hostConn.open) {
      try {
        peer.call(PEER_PREFIX + roomCode, localCombinedStream, { metadata: { slotKey: mySlot.slotKey } });
      } catch {}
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
      connected: Array.from(connectedPeers.values())
    });
  }

  // -------------------- OBSŁUGA WIADOMOŚCI PO STRONIE HOSTA --------------------
  function handleHostIncoming(senderId, msg) {
    if (!msg || !msg.type) return;

    if (msg.type === "hello") {
      const info = {
        id: senderId,
        slotKey: msg.slotKey,
        teamIdx: msg.teamIdx,
        playerIdx: msg.playerIdx,
        name: msg.name || "Gracz",
        isCaptain: Boolean(msg.isCaptain)
      };
      connectedPeers.set(senderId, info);
      callbacks.onToast(`🌐 Dołączył: ${info.name}${info.isCaptain ? " (👑 Kapitan)" : ""}`, "#00e5ff");
      callbacks.onStatusChange();
      broadcastFullState();
      // Wyślij kamerę Hosta do nowo podłączonego gracza
      if (peer && localCombinedStream && clientConns.has(senderId)) {
        try {
          peer.call(senderId, localCombinedStream, { metadata: { slotKey: "host" } });
        } catch {}
      }
      return;
    }

    if (msg.type === "bye") {
      const info = connectedPeers.get(senderId);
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

    if (msg.type === "buzz") {
      if (buzzerState.locked) return;
      const already = buzzerState.entries.some((e) => e.slotKey === msg.slotKey);
      if (already) return;
      const now = Date.now();
      const firstAt = buzzerState.entries.length ? buzzerState.entries[0].at : now;
      const entry = {
        slotKey: msg.slotKey,
        teamIdx: msg.teamIdx,
        playerIdx: msg.playerIdx,
        playerName: msg.playerName || "Gracz",
        deltaMs: now - firstAt,
        at: now
      };
      buzzerState.entries.push(entry);
      if (buzzerState.entries.length === 1 && window.SoundFX) {
        window.SoundFX.buzz();
      }
      broadcastToClients({ type: "buzzer", buzzer: buzzerState });
      callbacks.onBuzzerUpdate(buzzerState);
      return;
    }

    if (msg.type === "suggest") {
      const peerInfo = connectedPeers.get(senderId);
      if (peerInfo && !peerInfo.isCaptain) return; // Tylko Kapitan może sugerować!
      const teamKey = String(msg.teamIdx);
      captainSuggestions[teamKey] = {
        kind: msg.kind,
        targetId: msg.targetId,
        label: msg.label,
        playerName: msg.playerName || peerInfo?.name || "Kapitan",
        teamIdx: msg.teamIdx,
        at: Date.now()
      };
      if (window.SoundFX) window.SoundFX.suggest();
      broadcastToClients({ type: "suggestions", suggestions: captainSuggestions });
      callbacks.onSuggestionUpdate(captainSuggestions);
      return;
    }
  }

  // -------------------- OBSŁUGA WIADOMOŚCI PO STRONIE GRACZA --------------------
  function handlePlayerIncoming(msg) {
    if (!msg || !msg.type) return;

    if (msg.type === "state") {
      buzzerState = msg.buzzer || buzzerState;
      captainSuggestions = msg.suggestions || {};
      connectedPeers.clear();
      (msg.connected || []).forEach((p) => connectedPeers.set(p.id, p));
      callbacks.onStateSync(msg.payload);
      callbacks.onBuzzerUpdate(buzzerState);
      callbacks.onSuggestionUpdate(captainSuggestions);
      callbacks.onStatusChange();
      return;
    }

    if (msg.type === "buzzer") {
      const wasEmpty = buzzerState.entries.length === 0;
      buzzerState = msg.buzzer || { locked: false, entries: [] };
      if (wasEmpty && buzzerState.entries.length > 0 && window.SoundFX) {
        window.SoundFX.buzz();
      }
      callbacks.onBuzzerUpdate(buzzerState);
      return;
    }

    if (msg.type === "suggestions") {
      captainSuggestions = msg.suggestions || {};
      callbacks.onSuggestionUpdate(captainSuggestions);
      return;
    }

    if (msg.type === "speaking") {
      if (msg.slotKey !== mySlot.slotKey) {
        setSlotSpeaking(msg.slotKey, Boolean(msg.speaking), false);
      }
      return;
    }

    if (msg.type === "splash") {
      if (callbacks.onRemoteSplash) callbacks.onRemoteSplash(msg);
    }
  }

  // -------------------- START POKOJU (HOST) --------------------
  function startHostRoom(customCode = "") {
    stopNetwork();
    role = "host";
    mySlot = { slotKey: "host", teamIdx: -1, playerIdx: -1, name: "Gospodarz", isCaptain: false };
    roomCode = (customCode || generateRoomCode()).trim().toUpperCase();
    isRoomActive = true;
    transport = "local";

    // 1. Zawsze włącz BroadcastChannel (instant testy w 2 kartach tej samej przeglądarki)
    if (window.BroadcastChannel) {
      bc = new BroadcastChannel(PEER_PREFIX + roomCode);
      bc.onmessage = (ev) => {
        if (ev.data && ev.data.from !== "host") {
          handleHostIncoming(ev.data.from, ev.data.msg);
        }
      };
    }

    // 2. Włącz PeerJS (prawdziwe połączenie sieciowe WebRTC + Kamerki!)
    if (window.Peer) {
      try {
        peer = new window.Peer(PEER_PREFIX + roomCode, {
          debug: 1,
          config: {
            iceServers: [
              { urls: "stun:stun.l.google.com:19302" },
              { urls: "stun:stun1.l.google.com:19302" }
            ]
          }
        });

        peer.on("open", () => {
          transport = "both";
          callbacks.onToast(`🌐 Pokój Online gotowy: ${roomCode}`, "#10b981");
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
          const remoteSlot = call.metadata?.slotKey;
          call.answer(localCombinedStream || undefined);
          call.on("stream", (remoteStream) => {
            if (!remoteSlot) return;
            streamsBySlot.set(remoteSlot, remoteStream);
            if (remoteStream.getAudioTracks().length) {
              startVAD(remoteStream, remoteSlot, true);
            }
            attachStreamsToDOM();
          });
        });

        peer.on("error", (err) => {
          console.warn("PeerJS host info:", err?.type || err);
          if (err?.type === "unavailable-id") {
            callbacks.onToast("Ten kod pokoju jest zajęty — wylosuj nowy!", "#ef4444");
          }
          callbacks.onStatusChange();
        });
      } catch (e) {
        console.warn("PeerJS init fallback to local:", e);
      }
    }

    document.body.classList.remove("role-player");
    document.body.classList.remove("role-captain");
    callbacks.onStatusChange();
    return roomCode;
  }

  // -------------------- DOŁĄCZENIE DO POKOJU (GRACZ / KAPITAN) --------------------
  function joinRoom({ code, teamIdx, playerIdx, name, isCaptain }) {
    stopNetwork();
    role = "player";
    roomCode = String(code || "").trim().toUpperCase();
    if (!roomCode) {
      callbacks.onToast("Wpisz kod pokoju!", "#ef4444");
      return;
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
    document.body.classList.add("role-player");
    document.body.classList.toggle("role-captain", mySlot.isCaptain);

    const helloPayload = {
      type: "hello",
      slotKey: mySlot.slotKey,
      teamIdx: mySlot.teamIdx,
      playerIdx: mySlot.playerIdx,
      name: mySlot.name,
      isCaptain: mySlot.isCaptain
    };

    // 1. BroadcastChannel (jeśli Host jest w drugiej karcie tej samej przeglądarki)
    let gotLocalSync = false;
    if (window.BroadcastChannel) {
      bc = new BroadcastChannel(PEER_PREFIX + roomCode);
      bc.onmessage = (ev) => {
        if (ev.data && ev.data.from === "host") {
          gotLocalSync = true;
          transport = "local";
          handlePlayerIncoming(ev.data.msg);
        }
      };
      bc.postMessage({ from: myLocalId, msg: helloPayload });
    }

    // 2. PeerJS (połączenie sieciowe z innego komputera / telefonu)
    if (window.Peer) {
      setTimeout(() => {
        if (gotLocalSync || !isRoomActive) return;
        try {
          peer = new window.Peer(undefined, {
            debug: 1,
            config: {
              iceServers: [
                { urls: "stun:stun.l.google.com:19302" },
                { urls: "stun:stun1.l.google.com:19302" }
              ]
            }
          });
          peer.on("open", () => {
            hostConn = peer.connect(PEER_PREFIX + roomCode, { reliable: true });
            hostConn.on("open", () => {
              transport = "peerjs";
              hostConn.send(helloPayload);
              pushMediaToPeers();
              callbacks.onToast(`🌐 Połączono z pokojem ${roomCode}!`, "#10b981");
              callbacks.onStatusChange();
            });
            hostConn.on("data", (data) => handlePlayerIncoming(data));
            hostConn.on("close", () => {
              callbacks.onToast("Rozłączono z Gospodarzem.", "#ef4444");
              callbacks.onStatusChange();
            });
          });
          peer.on("call", (call) => {
            const remoteSlot = call.metadata?.slotKey || "host";
            call.answer(localCombinedStream || undefined);
            call.on("stream", (remoteStream) => {
              streamsBySlot.set(remoteSlot, remoteStream);
              if (remoteStream.getAudioTracks().length) {
                startVAD(remoteStream, remoteSlot, false);
              }
              attachStreamsToDOM();
            });
          });
          peer.on("error", (err) => {
            console.warn("PeerJS player error:", err?.type || err);
            callbacks.onToast(`Błąd połączenia z pokojem ${roomCode} (${err?.type || "offline"}).`, "#ef4444");
          });
        } catch (e) {
          console.warn(e);
        }
      }, 280);
    }

    callbacks.onStatusChange();
  }

  function stopNetwork() {
    if (role === "player" && isRoomActive) {
      sendToHost({ type: "bye" });
    }
    if (bc) {
      try { bc.close(); } catch {}
      bc = null;
    }
    if (hostConn) {
      try { hostConn.close(); } catch {}
      hostConn = null;
    }
    clientConns.forEach((c) => {
      try { c.close(); } catch {}
    });
    clientConns.clear();
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
    connectedPeers.clear();
    isRoomActive = false;
    transport = "none";
    role = "host";
    mySlot = { slotKey: "host", teamIdx: -1, playerIdx: -1, name: "Gospodarz", isCaptain: false };
    document.body.classList.remove("role-player", "role-captain");
    callbacks.onStatusChange();
  }

  // -------------------- AKCJE BUZZERA & SUGESTII --------------------
  function pressBuzzer() {
    if (role === "player") {
      if (buzzerState.locked) {
        callbacks.onToast("Buzzer jest aktualnie zablokowany przez Hosta!", "#fbbf24");
        return;
      }
      sendToHost({
        type: "buzz",
        slotKey: mySlot.slotKey,
        teamIdx: mySlot.teamIdx,
        playerIdx: mySlot.playerIdx,
        playerName: mySlot.name
      });
      if (window.SoundFX) window.SoundFX.buzz();
    }
  }

  function resetBuzzer() {
    if (role !== "host") return;
    buzzerState = { locked: false, entries: [] };
    broadcastToClients({ type: "buzzer", buzzer: buzzerState });
    callbacks.onBuzzerUpdate(buzzerState);
  }

  function toggleBuzzerLock() {
    if (role !== "host") return;
    buzzerState.locked = !buzzerState.locked;
    broadcastToClients({ type: "buzzer", buzzer: buzzerState });
    callbacks.onBuzzerUpdate(buzzerState);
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
    callbacks.onToast(`👑 Wysłano sugestię: ${label}`, "#fbbf24");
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
    init(cbs) {
      callbacks = { ...callbacks, ...cbs };
    },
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
    isCamEnabled: () => camEnabled,
    isMicEnabled: () => micEnabled,
    isRemoteAudioOn: () => playRemoteAudio,
    toggleRemoteAudio: () => {
      playRemoteAudio = !playRemoteAudio;
      attachStreamsToDOM();
      return playRemoteAudio;
    },
    startHostRoom,
    joinRoom,
    stopNetwork,
    broadcastFullState,
    broadcastSplash,
    toggleCamera,
    toggleMic,
    attachStreamsToDOM,
    applySpeakingToDOM,
    setSlotSpeaking,
    pressBuzzer,
    resetBuzzer,
    toggleBuzzerLock,
    sendCaptainSuggestion,
    clearSuggestions
  };
})();
