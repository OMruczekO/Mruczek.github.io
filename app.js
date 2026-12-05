// ============================================================================
// TURNIEJ O GRACH — Główna Logika Aplikacji, Tryb Sieciowy, Tools & Edytor (v3)
// ============================================================================

(() => {
  const HOST_PASSWORD = "CATCODE";
  const HOST_AUTH_SESSION_KEY = "tog_host_auth_v3";
  const STORAGE_KEY = "turniej_o_grach_state_v2";
  const IDB_NAME = "TurniejOGrachMediaDB";
  const IDB_STORE = "files";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function compressImageToDataUrl(file, maxSize = 256) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Nie udało się odczytać pliku"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Nieprawidłowy plik obrazu"));
        img.onload = () => {
          const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/webp", 0.84));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function toast(msg, color = null) {
    const container = $("#toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    if (color) el.style.borderLeftColor = color;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateX(20px)";
      el.style.transition = "all 0.24s ease";
      setTimeout(() => el.remove(), 250);
    }, 3200);
  }

  // -------------------- CENTER-SCREEN SCORE SPLASH --------------------
  let splashTimeout = null;
  function showScoreSplash(teamIdx, delta, reason = "", broadcast = true) {
    const team = state.config.teams[teamIdx];
    if (!team) return;
    const wrap = $("#score-splash");
    const card = $("#score-splash-card");
    const isNeg = Number(delta) < 0;
    const sign = Number(delta) >= 0 ? "+" : "";

    $("#splash-team-icon").textContent = team.icon || "⭐";
    $("#splash-team-name").textContent = team.name;
    $("#splash-delta").textContent = `${sign}${delta} PKT`;
    $("#splash-reason").textContent = reason || "";

    card.style.setProperty("--splash-color", isNeg ? "#ef4444" : team.color);
    card.classList.toggle("is-negative", isNeg);

    wrap.classList.remove("hidden");
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "";

    if (splashTimeout) clearTimeout(splashTimeout);
    splashTimeout = setTimeout(() => wrap.classList.add("hidden"), 1880);

    if (broadcast && window.TurniejNet?.isHost()) {
      window.TurniejNet.broadcastSplash(teamIdx, delta, reason);
    }
  }

  let buzzerSplashTimeout = null;
  function showBuzzerSplash(firstEntry) {
    if (!firstEntry) return;
    const team = state.config.teams[firstEntry.teamIdx] || { icon: "⭐", name: "Drużyna", color: "#fbbf24" };
    const wrap = $("#buzzer-splash");
    const card = $("#buzzer-splash-card");
    if (!wrap || !card) return;

    $("#buzzer-splash-who").textContent = `${team.icon || "🔔"} ${firstEntry.playerName}`;
    $("#buzzer-splash-team").textContent = team.name;
    card.style.setProperty("--buzz-color", team.color || "#fbbf24");

    wrap.classList.remove("hidden");
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "";

    if (buzzerSplashTimeout) clearTimeout(buzzerSplashTimeout);
    buzzerSplashTimeout = setTimeout(() => wrap.classList.add("hidden"), 2150);
  }

  // -------------------- INDEXED DB DLA MEDIÓW --------------------
  const mediaBlobCache = new Map();
  let idbPromise = null;

  function openMediaDB() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve) => {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    return idbPromise;
  }

  async function saveFileToIDB(file) {
    const key = `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    mediaBlobCache.set(key, URL.createObjectURL(file));
    const db = await openMediaDB();
    if (db) {
      await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(file, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
    return `idb://${key}`;
  }

  async function resolveMediaUrl(url) {
    if (!url) return "";
    if (!url.startsWith("idb://")) return url;
    const key = url.slice(6);
    if (mediaBlobCache.has(key)) return mediaBlobCache.get(key);
    const db = await openMediaDB();
    if (!db) return "";
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        if (req.result) {
          const blobUrl = URL.createObjectURL(req.result);
          mediaBlobCache.set(key, blobUrl);
          resolve(blobUrl);
        } else resolve("");
      };
      req.onerror = () => resolve("");
    });
  }

  function extractYouTubeEmbed(url) {
    if (!url) return "";
    try {
      const u = new URL(url);
      let id = "";
      if (u.hostname.includes("youtu.be")) id = u.pathname.slice(1).split("/")[0];
      else if (u.pathname.startsWith("/shorts/")) id = u.pathname.split("/")[2];
      else if (u.pathname.startsWith("/embed/")) id = u.pathname.split("/")[2];
      else id = u.searchParams.get("v") || "";
      if (!id) return url;
      const start = u.searchParams.get("t") || u.searchParams.get("start") || "";
      const startSec = start ? parseInt(start, 10) : 0;
      return `https://www.youtube.com/embed/${encodeURIComponent(id)}?rel=0${startSec ? `&start=${startSec}` : ""}`;
    } catch {
      return url;
    }
  }

  // -------------------- KONFETTI --------------------
  const confetti = (() => {
    const canvas = $("#confetti-canvas");
    const ctx = canvas.getContext("2d");
    let particles = [];
    let raf = null;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener("resize", resize);
    resize();

    function burst(count = 100, colors = ["#00e5ff", "#ff2a6d", "#fbbf24", "#8b5cf6", "#10b981"]) {
      for (let i = 0; i < count; i++) {
        particles.push({
          x: Math.random() * canvas.width,
          y: -15 - Math.random() * 80,
          vx: (Math.random() - 0.5) * 7,
          vy: 2.5 + Math.random() * 5.5,
          size: 5 + Math.random() * 7,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.25,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 150 + Math.random() * 80
        });
      }
      if (!raf) loop();
    }

    function loop() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles = particles.filter((p) => p.life > 0 && p.y < canvas.height + 30);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.rot += p.vrot;
        p.life -= 1;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.min(1, p.life / 40);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
      if (particles.length > 0) raf = requestAnimationFrame(loop);
      else raf = null;
    }

    return { burst };
  })();

  // -------------------- STAN APLIKACJI --------------------
  function buildFreshRuntime(config) {
    return {
      view: "lobby",
      docksVisible: true,
      focusMode: false,
      spotlight: null,
      toolsState: {
        open: false,
        tab: "coin",
        coinText: "RZUĆ!",
        diceText: "🎲",
        numText: "?",
        wheelText: "Kliknij „Losuj”",
        cardRank: "🃏",
        cardSuit: "",
        cardRed: false,
        cardLabel: "Wylosuj kartę z talii 52 kart",
        timerLeft: 30
      },
      bingoOwners: {},
      bingoAwardedLines: [],
      bingoActiveKey: null,
      bingoAnswerShown: false,
      cluesRoundIndex: 0,
      cluesRevealed: [false, false, false, false],
      cluesAnswerShown: false,
      auctionDone: {},
      auctionStage: "bidding",
      auctionBid: 0,
      auctionLeaderIdx: null,
      auctionActiveCatId: null,
      auctionAnswerShown: false,
      numbersPhase: "draft",
      numbersTurnIdx: 0,
      numbersClaims: {},
      numbersRevealed: {},
      numbersPeek: false,
      numbersOrder: config.numbersGame.tiles.map((t) => t.id)
    };
  }

  function loadState() {
    const defConfig = deepClone(window.DEFAULT_TOURNAMENT_DATA);
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("turniej_o_grach_state_v1");
      if (!raw) return { config: defConfig, runtime: buildFreshRuntime(defConfig) };
      const parsed = JSON.parse(raw);
      if (!parsed.config || !parsed.runtime) return { config: defConfig, runtime: buildFreshRuntime(defConfig) };

      parsed.config.meta = {
        ...defConfig.meta,
        ...parsed.config.meta,
        host: { ...defConfig.meta.host, ...(parsed.config.meta?.host || {}) }
      };
      if (parsed.config.meta.title === "TURNIEJ O GRACH") {
        parsed.config.meta.title = "TURNIEJ WIEDZY";
      }
      parsed.config.teams = (parsed.config.teams || defConfig.teams).map((t, i) => ({
        icon: i === 0 ? "⚡" : "🔥",
        ...defConfig.teams[i],
        ...t,
        players: (t.players || defConfig.teams[i].players).slice(0, 2)
      }));
      parsed.config.bingo = { ...defConfig.bingo, ...parsed.config.bingo };
      parsed.config.fourClues = { ...defConfig.fourClues, ...parsed.config.fourClues };
      parsed.config.auction = { ...defConfig.auction, ...parsed.config.auction };
      parsed.config.numbersGame = { ...defConfig.numbersGame, ...parsed.config.numbersGame };

      const freshRt = buildFreshRuntime(parsed.config);
      parsed.runtime = { ...freshRt, ...parsed.runtime };
      if (parsed.runtime.auctionStage === "grid") parsed.runtime.auctionStage = "bidding";
      return parsed;
    } catch {
      return { config: defConfig, runtime: buildFreshRuntime(defConfig) };
    }
  }

  let state = loadState();
  let activeBingoCellKey = null;
  let auctionTimerHandle = null;
  let auctionTimeLeft = state.config.auction.timerSeconds || 10;
  let numbersTradeFirstId = null;
  let numbersIsShuffling = false;
  let editorTab = "general";
  let editorSelectedBingoKey = "0-0";
  let activeToolTab = "coin";
  let netModalTab = "host";
  let toolTimerHandle = null;
  let toolTimerLeft = 30;
  let toolWheelItems = ["Team 1", "Team 2", "Gracz 1", "Gracz 2", "Gracz 3", "Gracz 4"];
  let pendingGateTeamImage = "";
  let pendingGateAvatar = "";
  let selectedGateTeamIdx = 0;
  let gateRoomProbeInfo = null;
  let hostPreviewMode = false;

  // -------------------- SANITYZACJA STANU DLA GRACZY (BEZ SPOILERÓW!) --------------------
  function buildPublicState() {
    const pub = deepClone(state);
    // Ukryj wszystkie nieodsłonięte odpowiedzi Bingo
    Object.keys(pub.config.bingo.cells).forEach((k) => {
      const c = pub.config.bingo.cells[k];
      const isActiveAndRevealed = k === pub.runtime.bingoActiveKey && pub.runtime.bingoAnswerShown;
      if (!isActiveAndRevealed) c.answer = "";
      if (k !== pub.runtime.bingoActiveKey) {
        c.question = "";
      }
    });
    // Ukryj nieodblurowane podpowiedzi oraz odpowiedź 4 Materiałów
    pub.config.fourClues.rounds = pub.config.fourClues.rounds.map((r, rIdx) => {
      const isCur = rIdx === pub.runtime.cluesRoundIndex;
      return {
        ...r,
        answer: isCur && pub.runtime.cluesAnswerShown ? r.answer : "",
        clues: r.clues.map((cl, cIdx) => {
          const open = isCur && pub.runtime.cluesRevealed[cIdx];
          return open ? cl : { label: cl.label, type: "text", content: "••••••••••••", mediaUrl: "" };
        })
      };
    });
    // Ukryj pytania i odpowiedzi Licytacji poza aktywnym pytaniem
    pub.config.auction.categories = pub.config.auction.categories.map((cat) => {
      const isActiveQ = pub.runtime.auctionStage === "question" && cat.id === pub.runtime.auctionActiveCatId;
      return {
        ...cat,
        question: isActiveQ ? cat.question : "",
        answer: isActiveQ && pub.runtime.auctionAnswerShown ? cat.answer : ""
      };
    });
    // Ukryj zawartość zakrytych kart Numerków
    pub.runtime.numbersPeek = false;
    pub.config.numbersGame.tiles = pub.config.numbersGame.tiles.map((t) => {
      if (pub.runtime.numbersRevealed[t.id]) return t;
      return { id: t.id, type: "empty", value: 0, label: "?", desc: "", icon: "❓" };
    });
    return pub;
  }

  function saveState(skipBroadcast = false) {
    if (!window.TurniejNet || window.TurniejNet.isHost()) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        const status = $("#editor-save-status");
        if (status) status.textContent = "✅ Zapisano (" + new Date().toLocaleTimeString("pl-PL") + ")";
      } catch {
        toast("Pamięć przeglądarki jest pełna — wyeksportuj JSON!", "#ef4444");
      }
      if (!skipBroadcast && window.TurniejNet?.isRoomActive()) {
        window.TurniejNet.broadcastFullState();
      }
    }
  }

  function applyThemeColors() {
    document.documentElement.style.setProperty("--team1", state.config.teams[0]?.color || "#00e5ff");
    document.documentElement.style.setProperty("--team2", state.config.teams[1]?.color || "#ff2a6d");
  }

  function changeTeamScore(teamIdx, delta, reason = "", showSplash = true) {
    const team = state.config.teams[teamIdx];
    if (!team) return;
    team.score = Number(team.score || 0) + Number(delta || 0);
    saveState();
    renderScoreboardBar(teamIdx);
    renderLobby();
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "bidding") renderAuction();
    if (showSplash && Number(delta) !== 0) showScoreSplash(teamIdx, delta, reason, true);
  }

  function stopAllActiveMedia(root = document) {
    $$("video:not(.cam-video), audio", root).forEach((m) => {
      try { m.pause(); } catch {}
    });
    $$("iframe", root).forEach((f) => {
      const src = f.src;
      f.src = src;
    });
  }

  // -------------------- RENDEROWANIE AVATARÓW + KAMEREK + OBWÓDEK MÓWIENIA --------------------
  async function renderCamAvatar({ slotKey, name, avatarUrl, fallbackIcon, color, sizeClass = "size-xl" }) {
    const initials = fallbackIcon || (name || "?").trim().slice(0, 2).toUpperCase();
    let fallbackHtml = `<span class="avatar-fallback-txt">${esc(initials)}</span>`;
    if (avatarUrl) {
      const resolved = await resolveMediaUrl(avatarUrl);
      if (resolved) fallbackHtml = `<img class="avatar-fallback-img" src="${esc(resolved)}" alt="${esc(name)}" />`;
    }
    const isOnline = slotKey !== "host" && window.TurniejNet?.isSlotConnected(slotKey);

    return `
      <div class="cam-avatar-frame ${sizeClass}" style="--tc:${esc(color)}" data-voice-slot="${esc(slotKey)}">
        ${fallbackHtml}
        <video class="cam-video hidden" data-cam-slot="${esc(slotKey)}" autoplay playsinline muted></video>
        <span class="speaking-mic-pill">🎙️</span>
        ${isOnline ? '<span class="online-dot" title="Połączony online"></span>' : ""}
      </div>
    `;
  }

  function renderHeader() {
    $("#tournament-title").textContent = state.config.meta.title || "TURNIEJ WIEDZY";
    $("#tournament-subtitle").textContent = state.config.meta.subtitle || "";
    document.title = `${state.config.meta.title || "TURNIEJ WIEDZY"} — ${window.TurniejNet?.isHost() ? "Panel Hosta" : "Gracz"}`;
    updateNetworkButtonStatus();
  }

  function updateNetworkButtonStatus() {
    const btn = $("#btn-open-network");
    if (!btn || !window.TurniejNet) return;
    if (!window.TurniejNet.isRoomActive()) {
      btn.textContent = "🌐 Online";
      return;
    }
    const code = window.TurniejNet.getRoomCode();
    if (window.TurniejNet.isHost()) {
      const cnt = window.TurniejNet.getConnectedPeers().length;
      btn.textContent = `🌐 ${code} (${cnt})`;
    } else {
      const slot = window.TurniejNet.getMySlot();
      btn.textContent = `🌐 ${code}`;
      const pfd = $("#pfd-ident");
      if (pfd) {
        const team = state.config.teams[slot.teamIdx];
        pfd.innerHTML = `<span style="color:${esc(team?.color || "#00e5ff")}">${esc(team?.icon || "🎮")} ${esc(slot.name)}</span> ${slot.isCaptain ? '<span class="captain-hint-pill">👑 KAPITAN</span>' : '<span class="muted">Zawodnik</span>'}`;
      }
      const pCam = $("#btn-player-cam");
      const pMic = $("#btn-player-mic");
      const pAv = $("#btn-player-av");
      if (pCam) pCam.classList.toggle("btn-success", window.TurniejNet.isCamEnabled());
      if (pMic) pMic.classList.toggle("btn-success", window.TurniejNet.isMicEnabled());
      if (pAv) pAv.classList.toggle("btn-success", window.TurniejNet.isCamEnabled() && window.TurniejNet.isMicEnabled());
      const pGain = $("#player-mic-gain");
      const pGainLbl = $("#player-mic-gain-label");
      const pct = window.TurniejNet.getMicVolumePct();
      if (pGain && document.activeElement !== pGain) pGain.value = pct;
      if (pGainLbl) pGainLbl.textContent = `${pct}%`;
    }
  }

  function renderTeamEmblemHtml(team, imgClass = "team-logo-img") {
    if (team.image) {
      return `<img class="${imgClass}" src="${esc(team.image)}" alt="${esc(team.name)}" />`;
    }
    return esc(team.icon || "⭐");
  }

  async function renderScoreboardBar(bumpedIdx = -1) {
    const bar = $("#scoreboard-bar");
    const host = state.config.meta.host || { name: "Gospodarz", icon: "🎙️", avatar: "" };
    const hostCamHtml = await renderCamAvatar({
      slotKey: "host",
      name: host.name,
      avatarUrl: host.avatar,
      fallbackIcon: host.icon || "🎙️",
      color: "#fbbf24",
      sizeClass: "size-host"
    });

    const camOn = window.TurniejNet?.isHost() && window.TurniejNet?.isCamEnabled();
    const micOn = window.TurniejNet?.isHost() && window.TurniejNet?.isMicEnabled();

    const renderTeam = (team, idx) => `
      <div class="sb-team ${idx === 1 ? "team-right" : ""}" style="--tc:${esc(team.color)}">
        <div class="sb-team-ident">
          <div class="sb-icon">${renderTeamEmblemHtml(team, "team-logo-img")}</div>
          <div class="sb-name">${esc(team.name)}</div>
        </div>
        <div class="sb-score-wrap">
          <div class="sb-score ${bumpedIdx === idx ? "bump" : ""}">${team.score}</div>
          <div class="sb-quick-btns host-only">
            <button class="score-mini-btn" data-score-delta="${idx}:-10">-10</button>
            <button class="score-mini-btn" data-score-delta="${idx}:-5">-5</button>
            <button class="score-mini-btn" data-score-delta="${idx}:5">+5</button>
            <button class="score-mini-btn" data-score-delta="${idx}:10">+10</button>
            <button class="score-mini-btn" data-score-custom="${idx}" title="Własna liczba pkt">±</button>
          </div>
        </div>
      </div>
    `;

    const hostCardHtml = `
      <div class="host-studio-card" data-voice-slot="host" title="Gospodarz Turnieju">
        ${hostCamHtml}
        <div class="host-studio-meta">
          <span class="host-studio-label">GOSPODARZ</span>
          <span class="host-studio-name">${esc(host.name || "Gospodarz")}</span>
          <div class="host-media-btns host-only">
            <button class="mini-media-btn ${camOn ? "active" : ""}" id="btn-host-cam" title="Kamerka Gospodarza">📷</button>
            <button class="mini-media-btn ${micOn ? "active" : ""}" id="btn-host-mic" title="Mikrofon Gospodarza">🎙️</button>
            <button class="mini-media-btn ${camOn && micOn ? "active" : ""}" id="btn-host-av" title="Włącz/wyłącz kamerkę i mikrofon razem">🎥</button>
            <button class="mini-media-btn" id="btn-spotlight-host" title="Powiększ Gospodarza na cały ekran">⛶</button>
          </div>
        </div>
      </div>
    `;

    bar.innerHTML = `${renderTeam(state.config.teams[0], 0)}${hostCardHtml}${renderTeam(state.config.teams[1], 1)}`;
    window.TurniejNet?.attachStreamsToDOM();
  }

  // -------------------- PODŚWIETLENIA ODRÓŻNIAJĄCE DRUŻYNY (WIDOCZNE DLA WSZYSTKICH!) --------------------
  function getSuggestionMeta(kind, targetId) {
    const sugMap = window.TurniejNet?.getSuggestions() || {};
    const matches = Object.values(sugMap).filter((s) => s.kind === kind && String(s.targetId) === String(targetId));
    const hasT0 = matches.some((m) => m.teamIdx === 0);
    const hasT1 = matches.some((m) => m.teamIdx === 1);
    let cls = "";
    if (hasT0 && hasT1) cls = "has-sug-both";
    else if (hasT0) cls = "has-sug-t0";
    else if (hasT1) cls = "has-sug-t1";

    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];
    let badges = "";
    if (hasT0) badges += `<span class="sug-badge-left" title="Sugestia ${esc(t0.name)}">${esc(t0.icon || "1")}</span>`;
    if (hasT1) badges += `<span class="sug-badge-right" title="Sugestia ${esc(t1.name)}">${esc(t1.icon || "2")}</span>`;
    return { matches, hasT0, hasT1, cls, badges };
  }

  async function renderPlayersDocks() {
    const showDocks = state.runtime.docksVisible && state.runtime.view !== "lobby";
    $("#arena-shell").classList.toggle("no-docks", !showDocks);
    if (!showDocks) return;

    const bState = window.TurniejNet?.getBuzzerState() || { locked: false, entries: [] };
    const isHost = window.TurniejNet?.isHost();
    const mySlot = window.TurniejNet?.getMySlot();

    for (let idx = 0; idx < 2; idx++) {
      const team = state.config.teams[idx];
      const dock = $(`#players-dock-${idx}`);
      dock.style.setProperty("--tc", team.color);

      const playersHtml = (
        await Promise.all(
          team.players.slice(0, 2).map(async (p, pIdx) => {
            const slotKey = `p-${idx}-${pIdx}`;
            const mod = window.TurniejNet?.getSlotModeration(slotKey) || { muted: false, camDisabled: false };
            const peerObj = window.TurniejNet?.getPeerBySlot(slotKey);
            return `
            <div class="dock-player-card" data-voice-slot="${slotKey}" style="--tc:${esc(team.color)}">
              <button class="mini-media-btn dock-player-zoom host-only" data-spotlight-player="${idx}:${pIdx}" title="Powiększ gracza na cały ekran">⛶</button>
              ${await renderCamAvatar({
                slotKey,
                name: p.name,
                avatarUrl: p.avatar,
                color: team.color,
                sizeClass: "size-xl"
              })}
              <div class="dock-player-name">${esc(p.name)}</div>
              ${p.role ? `<div class="dock-player-role">${esc(p.role)}</div>` : ""}
              ${
                mod.muted || mod.camDisabled
                  ? `<div class="mod-status-badges">
                      ${mod.muted ? `<span class="mod-badge">🔇 Wyciszony</span>` : ""}
                      ${mod.camDisabled ? `<span class="mod-badge">📷🚫 Wył.</span>` : ""}
                    </div>`
                  : ""
              }
              <div class="host-mod-row host-only">
                <button class="mod-btn ${mod.muted ? "active" : ""}" data-mod-mute="${slotKey}" title="${mod.muted ? "Odcisz gracza" : "Wycisz gracza"}">${mod.muted ? "🔇" : "🎙️"}</button>
                <button class="mod-btn ${mod.camDisabled ? "active" : ""}" data-mod-cam="${slotKey}" title="${mod.camDisabled ? "Odblokuj kamerę" : "Wyłącz kamerę"}">${mod.camDisabled ? "🚫📷" : "📷"}</button>
                ${
                  peerObj
                    ? `<button class="mod-btn" data-move-player="${esc(peerObj.id)}" title="Przenieś do drugiej drużyny">⇄</button>
                       <button class="mod-btn ${peerObj.isCaptain ? "active" : ""}" data-toggle-cap="${esc(peerObj.id)}" title="Nadaj / odbierz Kapitana">👑</button>`
                    : ""
                }
              </div>
            </div>`;
          })
        )
      ).join("");

      const emptyDockNote = !team.players.length
        ? `<div class="muted" style="text-align:center;font-size:0.78rem;padding:12px 4px">Brak graczy (0/2)</div>`
        : "";

      const lifelinesHtml = team.lifelines
        .map((l, lIdx) => {
          const sug = getSuggestionMeta("lifeline", l.id);
          return `
          <button class="lifeline-pill ${l.used ? "used" : ""} ${sug.cls}"
            data-toggle-lifeline="${idx}:${lIdx}"
            title="${esc(l.desc || l.name)}">
            <span>${esc(l.icon || "⭐")}</span>
            <span>${esc(l.name)}</span>
            ${sug.matches.length ? `<span class="lifeline-suggest-tag" style="background:${esc(team.color)};color:${idx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>` : ""}
          </button>`;
        })
        .join("");

      // Okrągły 3D Buzzer pod kołami ratunkowymi dla każdej drużyny!
      const teamBuzzIdx = bState.entries.findIndex((e) => e.teamIdx === idx);
      const teamEntry = teamBuzzIdx >= 0 ? bState.entries[teamBuzzIdx] : null;
      const isTeamFirst = teamBuzzIdx === 0;
      const isTeamLater = teamBuzzIdx > 0;
      const canClick = isHost ? !bState.locked && !teamEntry : mySlot?.teamIdx === idx && !bState.locked && !bState.entries.some((e) => e.slotKey === mySlot.slotKey);

      let rbIcon = "🔔";
      let rbText = "ZGŁASZAM SIĘ!";
      let rbSub = !isHost && mySlot?.teamIdx === idx ? "SPACJA" : team.name;
      let rbCls = "";
      if (isTeamFirst) {
        rbIcon = "🥇";
        rbText = "PIERWSI!";
        rbSub = teamEntry.playerName;
        rbCls = "is-team-first";
      } else if (isTeamLater) {
        rbIcon = teamBuzzIdx === 1 ? "🥈" : `#${teamBuzzIdx + 1}`;
        rbText = `+${(teamEntry.deltaMs / 1000).toFixed(2)}s`;
        rbSub = teamEntry.playerName;
        rbCls = "is-team-second";
      } else if (bState.locked) {
        rbIcon = "🔒";
        rbText = "BLOKADA";
        rbSub = "";
      }

      dock.innerHTML = `
        <div class="dock-head-actions">
          <div class="dock-head" style="flex:1">
            ${team.image ? `<img class="dock-team-logo" src="${esc(team.image)}" alt="${esc(team.name)}" />` : `<span>${esc(team.icon || "⭐")}</span>`}
            <span>${esc(team.name)}</span>
          </div>
          <button class="mini-media-btn host-only" data-spotlight-team="${idx}" title="Zoom całej drużyny z kołami i aktywnym pytaniem (${idx === 0 ? "Q" : "W"})">🎯</button>
        </div>
        <div class="dock-players-list">${playersHtml || emptyDockNote}</div>
        <div class="dock-lifelines">
          <div class="dock-lifelines-label">Koła Ratunkowe</div>
          ${lifelinesHtml}
        </div>
        <div class="dock-buzzer-zone">
          <div class="round-buzzer-bezel">
            <button class="round-buzzer-btn ${rbCls}" data-dock-buzzer="${idx}" ${canClick ? "" : "disabled"} title="Zgłoś się do odpowiedzi (${esc(team.name)})">
              <span class="rb-ico">${esc(rbIcon)}</span>
              <span class="rb-txt">${esc(rbText)}</span>
              ${rbSub ? `<span class="rb-sub">${esc(rbSub)}</span>` : ""}
            </button>
          </div>
        </div>
      `;
    }
    window.TurniejNet?.attachStreamsToDOM();
  }

  async function renderLobby() {
    $("#lobby-rules-list").innerHTML = state.config.meta.rules
      .map((r) => `<li><span>${esc(r)}</span></li>`)
      .join("");

    for (let idx = 0; idx < 2; idx++) {
      const team = state.config.teams[idx];
      const box = $(`#lobby-team-${idx}`);
      box.style.setProperty("--tc", team.color);

      const playersHtml = (
        await Promise.all(
          team.players.slice(0, 2).map(async (p, pIdx) => {
            const slotKey = `p-${idx}-${pIdx}`;
            const peerObj = window.TurniejNet?.getPeerBySlot(slotKey);
            return `
            <div class="player-roster-card" data-voice-slot="${slotKey}" style="--tc:${esc(team.color)}">
              ${await renderCamAvatar({
                slotKey,
                name: p.name,
                avatarUrl: p.avatar,
                color: team.color,
                sizeClass: "size-lg"
              })}
              <div style="flex:1">
                <div style="font-weight:800;font-size:1.12rem">${esc(p.name)}</div>
                <div class="muted" style="font-size:0.8rem">${esc(p.role || "Zawodnik")}</div>
              </div>
              ${
                peerObj
                  ? `<div class="host-mod-row host-only">
                      <button class="mod-btn" data-move-player="${esc(peerObj.id)}" title="Przenieś do drugiej drużyny">⇄</button>
                      <button class="mod-btn ${peerObj.isCaptain ? "active" : ""}" data-toggle-cap="${esc(peerObj.id)}" title="Kapitan">👑</button>
                    </div>`
                  : ""
              }
            </div>`;
          })
        )
      ).join("");

      const lifelinesHtml = team.lifelines
        .map((l, lIdx) => {
          const sug = getSuggestionMeta("lifeline", l.id);
          return `
          <div class="lifeline-card ${l.used ? "used" : ""} ${sug.cls}" data-toggle-lifeline="${idx}:${lIdx}">
            <div class="lifeline-ico-box">${esc(l.icon || "⭐")}</div>
            <div style="flex:1">
              <strong>${esc(l.name)} ${sug.matches.length ? `<span class="lifeline-suggest-tag" style="margin-left:6px;background:${esc(team.color)};color:${idx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>` : ""}</strong>
              <p class="muted" style="font-size:0.78rem;margin-top:2px">${esc(l.desc || "")}</p>
            </div>
          </div>`;
        })
        .join("");

      box.innerHTML = `
        <div class="tsc-header">
          <div class="tsc-name">${team.image ? `<img class="dock-team-logo" style="width:36px;height:36px" src="${esc(team.image)}" alt="" />` : `<span>${esc(team.icon || "⭐")}</span>`}<span>${esc(team.name)}</span></div>
          <div class="tsc-score">${team.score}</div>
        </div>
        <div class="tsc-section-label">Zawodnicy (${team.players.length})</div>
        ${playersHtml || '<p class="muted">Dodaj graczy w ⚙️</p>'}
        <div class="tsc-section-label">Koła Ratunkowe</div>
        ${lifelinesHtml}
      `;
    }
    window.TurniejNet?.attachStreamsToDOM();
  }

  // -------------------- BUZZER UI (GLOBALNY + 4 MATERIAŁY + STATUS GRACZA) --------------------
  function renderBuzzerBar(isNewFirst = false) {
    const bState = window.TurniejNet?.getBuzzerState() || { locked: false, entries: [] };
    const disp = $("#buzzer-status-display");
    const globalWrap = $("#global-buzzer-wrap");
    const globalBar = $("#global-buzzer-bar");

    const lockBtn = $("#btn-buzzer-lock");
    if (lockBtn) lockBtn.textContent = bState.locked ? "🔓 Odblokuj" : "🔒 Zablokuj";

    const myKey = window.TurniejNet?.getMySlot()?.slotKey;
    const myRankIdx = bState.entries.findIndex((e) => e.slotKey === myKey);
    const iBuzzed = myRankIdx >= 0;

    // Przyciski buzzera dla gracza (w 4 Materiałach i dolnym pasku)
    const buzzBtn = $("#btn-clues-buzz");
    const quickBuzzBtn = $("#btn-player-quick-buzz");
    const pfdStatus = $("#pfd-buzz-status");

    if (buzzBtn) {
      buzzBtn.disabled = bState.locked || iBuzzed;
      buzzBtn.classList.toggle("is-winner", myRankIdx === 0);
      const txtEl = $(".buzzer-dome-text", buzzBtn);
      if (txtEl) {
        if (myRankIdx === 0) txtEl.textContent = "🥇 BYŁEŚ PIERWSZY!";
        else if (myRankIdx > 0) txtEl.textContent = `#${myRankIdx + 1} ZGŁOSZONY`;
        else if (bState.locked) txtEl.textContent = "🔒 ZABLOKOWANY";
        else txtEl.textContent = "ZGŁASZAM SIĘ!";
      }
    }
    if (quickBuzzBtn) quickBuzzBtn.disabled = bState.locked || iBuzzed;

    if (pfdStatus) {
      if (myRankIdx === 0) {
        pfdStatus.textContent = "🥇 BYŁEŚ PIERWSZY!";
        pfdStatus.className = "pfd-buzz-status is-first";
      } else if (myRankIdx > 0) {
        const me = bState.entries[myRankIdx];
        pfdStatus.textContent = `#${myRankIdx + 1} (+${(me.deltaMs / 1000).toFixed(2)}s)`;
        pfdStatus.className = "pfd-buzz-status";
      } else if (bState.entries.length > 0) {
        pfdStatus.textContent = `🥇 1. był: ${bState.entries[0].playerName}`;
        pfdStatus.className = "pfd-buzz-status";
      } else {
        pfdStatus.className = "pfd-buzz-status hidden";
      }
    }

    if (!bState.entries.length) {
      if (globalWrap) globalWrap.classList.add("hidden");
      if (disp) {
        disp.innerHTML = bState.locked
          ? `<span class="muted">🔒 Buzzer zablokowany przez Gospodarza.</span>`
          : `<span style="font-weight:800;color:#fca5a5">🔔 Buzzer gotowy — kto pierwszy zgłosi się do odpowiedzi?</span>`;
      }
      return;
    }

    const first = bState.entries[0];
    const team = state.config.teams[first.teamIdx] || { icon: "⭐", name: "Team", color: "#fbbf24" };
    const rankEmojis = ["🥇", "🥈", "🥉"];

    const queueHtml = bState.entries
      .slice(1)
      .map((e, i) => {
        const t = state.config.teams[e.teamIdx] || { icon: "⭐", color: "#fff" };
        const medal = rankEmojis[i + 1] || `#${i + 2}`;
        return `<span class="buzzer-queue-item" style="border-color:${esc(t.color)}">${medal} ${esc(t.icon)} ${esc(e.playerName)} (+${(e.deltaMs / 1000).toFixed(2)}s)</span>`;
      })
      .join("");

    const winnerHtml = `
      <div class="buzzer-winner-pill" style="--tc:${esc(team.color)}">
        <span>🥇 PIERWSZY:</span>
        <span>${esc(team.icon)} ${esc(first.playerName)}</span>
        <span style="font-size:0.82rem;opacity:0.85">(${esc(team.name)})</span>
      </div>
      ${queueHtml}
    `;

    if (disp) disp.innerHTML = winnerHtml;
    if (globalWrap && globalBar) {
      globalWrap.classList.remove("hidden");
      globalBar.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">${winnerHtml}</div>
        <button class="btn btn-xs btn-warning host-only" id="btn-global-buzzer-reset">🔄 Reset Buzzera</button>
      `;
    }

    if (isNewFirst) {
      showBuzzerSplash(first);
    }
    renderPlayersDocks();
  }

  // -------------------- GRA 1 & 2: BINGO --------------------
  function getBingoWinningCells() {
    const owners = state.runtime.bingoOwners;
    const size = 7;
    const lines = [];
    for (let r = 0; r < size; r++) lines.push({ id: `row-${r}`, keys: Array.from({ length: size }, (_, c) => `${r}-${c}`) });
    for (let c = 0; c < size; c++) lines.push({ id: `col-${c}`, keys: Array.from({ length: size }, (_, r) => `${r}-${c}`) });
    lines.push({ id: "diag-1", keys: Array.from({ length: size }, (_, i) => `${i}-${i}`) });
    lines.push({ id: "diag-2", keys: Array.from({ length: size }, (_, i) => `${i}-${size - 1 - i}`) });

    const winningCellSet = new Set();
    const completedLines = [];
    for (const teamId of ["team1", "team2"]) {
      for (const line of lines) {
        const allOwned = line.keys.every((k) => {
          const cell = state.config.bingo.cells[k];
          return owners[k] === teamId || (cell && cell.isFree && (!owners[k] || owners[k] === teamId));
        });
        const realCount = line.keys.filter((k) => owners[k] === teamId).length;
        if (allOwned && realCount >= size - 1) {
          completedLines.push({ teamId, lineId: `${teamId}:${line.id}`, keys: line.keys });
          line.keys.forEach((k) => winningCellSet.add(k));
        }
      }
    }
    return { winningCellSet, completedLines };
  }

  function checkAndCelebrateNewBingo() {
    const { completedLines } = getBingoWinningCells();
    const bonus = Number(state.config.bingo.bingoLineBonus || 0);
    for (const item of completedLines) {
      if (!state.runtime.bingoAwardedLines.includes(item.lineId)) {
        state.runtime.bingoAwardedLines.push(item.lineId);
        const teamIdx = item.teamId === "team1" ? 0 : 1;
        const team = state.config.teams[teamIdx];
        SoundFX.bingo();
        confetti.burst(150, [team.color, "#fbbf24", "#ffffff"]);
        if (bonus > 0) changeTeamScore(teamIdx, bonus, "LINIA BINGO!", true);
      }
    }
  }

  function renderBingo() {
    const board = $("#bingo-board");
    const cats = state.config.bingo.categories;
    const tiers = state.config.bingo.pointTiers;
    const owners = state.runtime.bingoOwners;
    const { winningCellSet } = getBingoWinningCells();
    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];

    const t1Count = Object.values(owners).filter((v) => v === "team1").length;
    const t2Count = Object.values(owners).filter((v) => v === "team2").length;
    const missCount = Object.values(owners).filter((v) => v === "missed").length;

    $("#bingo-stats").innerHTML = `
      <span class="bingo-stat-pill" style="border-color:${esc(t0.color)};color:${esc(t0.color)}">${esc(t0.icon)} ${t1Count}</span>
      <span class="bingo-stat-pill" style="border-color:${esc(t1.color)};color:${esc(t1.color)}">${esc(t1.icon)} ${t2Count}</span>
      <span class="bingo-stat-pill" style="border-color:#64748b;color:#94a3b8" title="Szare">⬜ ${missCount}</span>
      <span class="bingo-stat-pill" style="color:var(--gold)">🏆 +${state.config.bingo.bingoLineBonus}</span>
    `;

    let html = `<div class="bingo-corner">PKT</div>`;
    for (let c = 0; c < 7; c++) html += `<div class="bingo-col-header">${esc(cats[c] || `Kat ${c + 1}`)}</div>`;

    for (let r = 0; r < 7; r++) {
      const pts = tiers[r] ?? (r + 1) * 5;
      html += `<div class="bingo-row-header">${pts}</div>`;
      for (let c = 0; c < 7; c++) {
        const key = `${r}-${c}`;
        const cell = state.config.bingo.cells[key] || { question: "Brak pytania", answer: "" };
        const owner = owners[key] || "";
        const ownerClass = owner ? `owner-${owner}` : "";
        const freeClass = cell.isFree ? "is-free" : "";
        const winClass = winningCellSet.has(key) ? "in-bingo-line" : "";
        const sug = getSuggestionMeta("bingo", key);
        const ownerBadge =
          owner === "team1" ? esc(t0.icon || "⚡") : owner === "team2" ? esc(t1.icon || "🔥") : owner === "missed" ? "—" : "";
        const hasMedia = cell.mediaType && cell.mediaType !== "none" && cell.mediaUrl;

        html += `
          <button class="bingo-cell ${ownerClass} ${freeClass} ${winClass} ${sug.cls}" data-bingo-cell="${key}">
            ${sug.badges}
            ${hasMedia ? '<span class="bingo-media-dot">📎</span>' : ""}
            <span>${cell.isFree ? "FREE" : pts}</span>
            ${ownerBadge ? `<span class="bingo-owner-tag">${ownerBadge}</span>` : ""}
          </button>
        `;
      }
    }
    board.innerHTML = html;
  }

  async function openBingoModal(key, fromSync = false) {
    activeBingoCellKey = key;
    if (!fromSync && window.TurniejNet?.isHost()) {
      state.runtime.bingoActiveKey = key;
      state.runtime.bingoAnswerShown = false;
      saveState();
    }

    const [r, c] = key.split("-").map(Number);
    const cat = state.config.bingo.categories[c] || "Kategoria";
    const pts = state.config.bingo.pointTiers[r] ?? (r + 1) * 5;
    const cell = state.config.bingo.cells[key] || { question: "Brak pytania", answer: "" };
    const currentOwner = state.runtime.bingoOwners[key] || "";
    const isTeamOwned = currentOwner === "team1" || currentOwner === "team2";

    $("#bm-category").textContent = cat;
    $("#bm-points").textContent = cell.isFree ? "FREE" : `${pts} PKT`;
    $("#bm-question").textContent = cell.question || "Brak treści pytania.";
    $("#bm-answer").textContent = cell.answer || "Brak odpowiedzi.";

    const showAns = Boolean(state.runtime.bingoAnswerShown);
    $("#bm-answer-box").classList.toggle("hidden", !showAns);
    $("#bm-toggle-answer").textContent = showAns ? "🙈 Ukryj" : "👁️ Odpowiedź";

    $("#bm-double-pts").checked = false;
    $("#bm-steal-mode").checked = isTeamOwned;
    $("#bm-steal-badge").classList.toggle("hidden", !isTeamOwned);

    const mediaBox = $("#bm-media");
    mediaBox.innerHTML = "";
    mediaBox.classList.add("hidden");
    if (cell.mediaType && cell.mediaType !== "none" && cell.mediaUrl) {
      const resolved = await resolveMediaUrl(cell.mediaUrl);
      if (resolved) {
        mediaBox.classList.remove("hidden");
        if (cell.mediaType === "image") mediaBox.innerHTML = `<img class="clue-media-img" src="${esc(resolved)}" alt="Materiał" data-zoom-media="image" data-zoom-src="${esc(resolved)}" />`;
        else if (cell.mediaType === "video") mediaBox.innerHTML = `<video class="clue-media-video" controls src="${esc(resolved)}"></video>`;
        else if (cell.mediaType === "audio") mediaBox.innerHTML = `<audio class="clue-media-audio" controls src="${esc(resolved)}"></audio>`;
        else if (cell.mediaType === "youtube") mediaBox.innerHTML = `<iframe class="clue-media-iframe" src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
      }
    }

    renderBingoModalActions();
    $("#bingo-modal").classList.remove("hidden");
    if (!fromSync) SoundFX.bingoOpen();
  }

  function closeBingoModal() {
    stopAllActiveMedia($("#bingo-modal"));
    $("#bingo-modal").classList.add("hidden");
    activeBingoCellKey = null;
    if (window.TurniejNet?.isHost()) {
      state.runtime.bingoActiveKey = null;
      state.runtime.bingoAnswerShown = false;
      saveState();
    }
  }

  function renderBingoModalActions() {
    if (!activeBingoCellKey) return;
    const [r] = activeBingoCellKey.split("-").map(Number);
    const cell = state.config.bingo.cells[activeBingoCellKey] || {};
    const basePts = cell.isFree ? 20 : Number(state.config.bingo.pointTiers[r] ?? 5);
    const effectivePts = basePts * ($("#bm-double-pts").checked ? 2 : 1);
    $("#bm-steal-badge").classList.toggle("hidden", !$("#bm-steal-mode").checked);

    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];

    const dot1 = $("#bm-paint-t1");
    dot1.style.setProperty("--tc", t0.color);
    dot1.textContent = t0.icon || "1";
    const dot2 = $("#bm-paint-t2");
    dot2.style.setProperty("--tc", t1.color);
    dot2.textContent = t1.icon || "2";

    $("#bm-actions-grid").innerHTML = `
      <button class="btn btn-team-plus" style="--tc:${esc(t0.color)}" data-bm-resolve="0:win">
        <span>${esc(t0.icon)} ${esc(t0.name)}</span><span class="delta-chip-plus">+${effectivePts}</span>
      </button>
      <button class="btn btn-team-plus" style="--tc:${esc(t1.color)}" data-bm-resolve="1:win">
        <span>${esc(t1.icon)} ${esc(t1.name)}</span><span class="delta-chip-plus">+${effectivePts}</span>
      </button>
      <button class="btn btn-team-minus" style="--tc:${esc(t0.color)}" data-bm-resolve="0:lose">
        <span>${esc(t0.icon)} ${esc(t0.name)}</span><span class="delta-chip-minus">-${effectivePts}</span>
      </button>
      <button class="btn btn-team-minus" style="--tc:${esc(t1.color)}" data-bm-resolve="1:lose">
        <span>${esc(t1.icon)} ${esc(t1.name)}</span><span class="delta-chip-minus">-${effectivePts}</span>
      </button>
    `;
  }

  // -------------------- GRA 3: 4 MATERIAŁY --------------------
  async function renderFourClues() {
    renderBuzzerBar();
    const rounds = state.config.fourClues.rounds;
    if (!rounds.length) {
      $("#clues-grid").innerHTML = `<div class="glass-panel" style="padding:30px;grid-column:1/-1;text-align:center">Brak rund — dodaj w ⚙️</div>`;
      return;
    }

    if (state.runtime.cluesRoundIndex >= rounds.length) state.runtime.cluesRoundIndex = 0;
    if (state.runtime.cluesRoundIndex < 0) state.runtime.cluesRoundIndex = rounds.length - 1;

    const round = rounds[state.runtime.cluesRoundIndex];
    const revealed = state.runtime.cluesRevealed;
    const revealedCount = revealed.filter(Boolean).length;
    const ptsTable = state.config.fourClues.pointsByRevealed || [40, 30, 20, 10];
    const currentPts = ptsTable[Math.max(0, Math.min(3, revealedCount - 1))] ?? 10;

    $("#clues-round-indicator").textContent = `${state.runtime.cluesRoundIndex + 1} / ${rounds.length}`;
    $("#clues-round-title").textContent = round.title || `Runda ${state.runtime.cluesRoundIndex + 1}`;
    $("#clues-current-pts").textContent = `${currentPts} PKT`;
    $("#clues-answer-text").textContent = round.answer || "Brak odpowiedzi";
    $("#clues-answer-box").classList.toggle("hidden", !state.runtime.cluesAnswerShown);
    $("#btn-clues-reveal-answer").textContent = state.runtime.cluesAnswerShown ? "🙈 Ukryj" : "👁️ Odpowiedź";

    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];
    $("#clues-award-actions").innerHTML = `
      <button class="btn btn-sm btn-team-plus" style="--tc:${esc(t0.color)}" data-clues-award="0:${currentPts}">
        <span>${esc(t0.icon)} ${esc(t0.name)}</span><span class="delta-chip-plus">+${currentPts}</span>
      </button>
      <button class="btn btn-sm btn-team-minus" style="--tc:${esc(t0.color)}" data-clues-award="0:${-currentPts}">
        <span>${esc(t0.icon)}</span><span class="delta-chip-minus">-${currentPts}</span>
      </button>
      <button class="btn btn-sm btn-team-plus" style="--tc:${esc(t1.color)}" data-clues-award="1:${currentPts}">
        <span>${esc(t1.icon)} ${esc(t1.name)}</span><span class="delta-chip-plus">+${currentPts}</span>
      </button>
      <button class="btn btn-sm btn-team-minus" style="--tc:${esc(t1.color)}" data-clues-award="1:${-currentPts}">
        <span>${esc(t1.icon)}</span><span class="delta-chip-minus">-${currentPts}</span>
      </button>
    `;

    const grid = $("#clues-grid");
    const typeIcons = { text: "📝", image: "🖼️", video: "🎬", audio: "🎵", youtube: "▶️" };
    const isHost = window.TurniejNet?.isHost();

    const cardsHtml = await Promise.all(
      round.clues.slice(0, 4).map(async (clue, idx) => {
        const isOpen = Boolean(revealed[idx]);
        const label = clue.label || `#${idx + 1}`;
        const typeIco = typeIcons[clue.type] || "📦";
        const resolved = await resolveMediaUrl(clue.mediaUrl || "");

        let contentHtml = "";
        if (clue.type === "image" && resolved) {
          contentHtml = `
            <img class="clue-media-img" src="${esc(resolved)}" alt="${esc(label)}" data-zoom-media="image" data-zoom-src="${esc(resolved)}" data-zoom-title="${esc(label)}" />
            ${clue.content ? `<p class="muted" style="text-align:center">${esc(clue.content)}</p>` : ""}
          `;
        } else if (clue.type === "video" && resolved) {
          contentHtml = `<video class="clue-media-video" ${isOpen ? "controls" : ""} src="${esc(resolved)}"></video>${clue.content ? `<p class="muted">${esc(clue.content)}</p>` : ""}`;
        } else if (clue.type === "audio" && resolved) {
          contentHtml = `<div style="font-size:2.4rem">🎧</div><audio class="clue-media-audio" ${isOpen ? "controls" : ""} src="${esc(resolved)}"></audio>${clue.content ? `<p class="muted" style="text-align:center">${esc(clue.content)}</p>` : ""}`;
        } else if (clue.type === "youtube" && resolved) {
          contentHtml = isOpen
            ? `<iframe class="clue-media-iframe" src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`
            : `<div class="clue-text-display">▶️ YouTube Clip #${idx + 1}</div>`;
        } else {
          contentHtml = `<div class="clue-text-display">${esc(clue.content || "Materiał")}</div>`;
        }

        const canZoom = isOpen;
        const sug = getSuggestionMeta("clues", String(idx));
        const isCap = window.TurniejNet?.isCaptain();

        return `
          <div class="clue-card ${isOpen ? "revealed" : "is-blurred"} ${sug.cls}" ${!isOpen && (isHost || isCap) ? `data-clue-reveal="${idx}"` : ""}>
            ${sug.badges}
            <div class="clue-card-top">
              <strong>${typeIco} ${esc(label)}</strong>
              <div style="display:flex;gap:6px">
                ${canZoom && isHost ? `<button class="btn btn-xs btn-secondary" data-spotlight-clue="${idx}" title="Powiększ kafelek na cały ekran">⛶</button>` : ""}
                ${isHost && isOpen ? `<button class="btn btn-xs btn-ghost" data-clue-hide="${idx}" title="Zabluruj z powrotem">🌫️</button>` : ""}
              </div>
            </div>
            <div class="clue-card-body-wrap">
              <div class="clue-card-body">${contentHtml}</div>
            </div>
          </div>
        `;
      })
    );

    grid.innerHTML = cardsHtml.join("");
  }

  // -------------------- GRA 4: LICYTACJA --------------------
  function getTeamAuctionMax(teamIdx) {
    const score = Number(state.config.teams[teamIdx].score || 0);
    if (state.config.auction.allowNegativeCredit) return Math.max(score, Number(state.config.auction.baseCreditIfZero || 50));
    return Math.max(0, score);
  }

  function stopAuctionTimer() {
    if (auctionTimerHandle) {
      clearInterval(auctionTimerHandle);
      auctionTimerHandle = null;
    }
  }

  function resetAuctionTimer() {
    stopAuctionTimer();
    auctionTimeLeft = Number(state.config.auction.timerSeconds || 10);
    const el = $("#auction-timer");
    if (el) {
      el.textContent = `${auctionTimeLeft}s`;
      el.classList.remove("urgent");
    }
  }

  function startAuctionTimer() {
    stopAuctionTimer();
    if (auctionTimeLeft <= 0) auctionTimeLeft = Number(state.config.auction.timerSeconds || 10);
    auctionTimerHandle = setInterval(() => {
      auctionTimeLeft -= 1;
      const el = $("#auction-timer");
      if (el) {
        el.textContent = `${Math.max(0, auctionTimeLeft)}s`;
        el.classList.toggle("urgent", auctionTimeLeft <= 3);
      }
      if (auctionTimeLeft > 0) SoundFX.tick();
      else {
        stopAuctionTimer();
        SoundFX.gavel();
        if (state.runtime.auctionLeaderIdx !== null && state.runtime.auctionBid > 0) {
          toast("🔨 SPRZEDANE! Wybierzcie kategorię!", "#fbbf24");
          lockAuctionToPick();
        } else toast("⏱️ Czas minął!", "#ef4444");
      }
    }, 1000);
  }

  function lockAuctionToPick() {
    if (state.runtime.auctionLeaderIdx === null || state.runtime.auctionBid <= 0) return;
    stopAuctionTimer();
    SoundFX.gavel();
    state.runtime.auctionStage = "pick";
    saveState();
    renderAuction();
  }

  function renderAuction() {
    const stage = state.runtime.auctionStage || "bidding";
    $("#auction-stage-bidding").classList.toggle("hidden", stage !== "bidding");
    $("#auction-stage-pick").classList.toggle("hidden", stage !== "pick");
    $("#auction-stage-question").classList.toggle("hidden", stage !== "question");
    $("#btn-auction-random").classList.toggle("hidden", stage !== "pick");
    $$("[data-astep]").forEach((p) => p.classList.toggle("active", p.dataset.astep === stage));

    const remainingCats = state.config.auction.categories.filter((c) => !state.runtime.auctionDone[c.id]);
    const isHost = window.TurniejNet?.isHost();

    if (stage === "bidding") {
      $("#auction-remaining-count").textContent = `Dostępne kategorie: ${remainingCats.length}`;
      $("#auction-current-bid").textContent = `${state.runtime.auctionBid} PKT`;
      const leaderEl = $("#auction-leader-badge");
      if (state.runtime.auctionLeaderIdx === null) {
        leaderEl.textContent = "Brak ofert";
        leaderEl.style.color = "var(--text-muted)";
      } else {
        const leader = state.config.teams[state.runtime.auctionLeaderIdx];
        leaderEl.textContent = `${leader.icon} ${leader.name}`;
        leaderEl.style.color = leader.color;
      }

      $("#btn-auction-lock").disabled = state.runtime.auctionLeaderIdx === null || state.runtime.auctionBid <= 0 || remainingCats.length === 0;

      for (let idx = 0; idx < 2; idx++) {
        const team = state.config.teams[idx];
        const maxBudget = getTeamAuctionMax(idx);
        const side = $(`#bid-side-${idx}`);
        side.style.setProperty("--tc", team.color);
        side.classList.toggle("leading", state.runtime.auctionLeaderIdx === idx);

        const minNext = state.runtime.auctionBid + Number(state.config.auction.minBid || 5);
        const canBidMin = maxBudget >= minNext;

        side.innerHTML = `
          <div class="bid-side-head">
            <h3 style="color:${esc(team.color)};font-size:1.25rem">${esc(team.icon)} ${esc(team.name)}</h3>
            <span class="bid-available">💰 <strong>${maxBudget}</strong></span>
          </div>
          ${
            isHost
              ? `
            <div class="bid-quick-grid">
              <button class="btn btn-sm btn-secondary" data-place-bid="${idx}:add:5" ${maxBudget < state.runtime.auctionBid + 5 ? "disabled" : ""}>+5</button>
              <button class="btn btn-sm btn-secondary" data-place-bid="${idx}:add:10" ${maxBudget < state.runtime.auctionBid + 10 ? "disabled" : ""}>+10</button>
              <button class="btn btn-sm btn-secondary" data-place-bid="${idx}:add:25" ${maxBudget < state.runtime.auctionBid + 25 ? "disabled" : ""}>+25</button>
              <button class="btn btn-sm btn-secondary" data-place-bid="${idx}:add:50" ${maxBudget < state.runtime.auctionBid + 50 ? "disabled" : ""}>+50</button>
              <button class="btn btn-sm btn-secondary" data-place-bid="${idx}:add:100" ${maxBudget < state.runtime.auctionBid + 100 ? "disabled" : ""}>+100</button>
              <button class="btn btn-sm btn-gold" data-place-bid="${idx}:allin:0" ${maxBudget <= state.runtime.auctionBid ? "disabled" : ""}>ALL IN</button>
            </div>
            <div class="bid-custom-row">
              <input class="input" type="number" id="custom-bid-input-${idx}" min="${minNext}" max="${maxBudget}" placeholder="Min. ${minNext}" />
              <button class="btn btn-sm btn-primary" data-place-bid="${idx}:custom:0" ${!canBidMin ? "disabled" : ""}>Podbij</button>
            </div>`
              : `<div class="muted" style="text-align:center;padding:12px">Budżet drużyny: <strong>${maxBudget} PKT</strong></div>`
          }
        `;
      }

      $("#auction-preview-chips").innerHTML = state.config.auction.categories
        .map((c) => `<span class="auction-preview-chip ${state.runtime.auctionDone[c.id] ? "done" : ""}">${esc(c.icon)} ${esc(c.name)}</span>`)
        .join("");
    } else if (stage === "pick") {
      stopAuctionTimer();
      const winner = state.config.teams[state.runtime.auctionLeaderIdx] || state.config.teams[0];
      const pill = $("#auction-pick-winner");
      pill.textContent = `${winner.icon} ${winner.name}`;
      pill.style.borderColor = winner.color;
      pill.style.color = winner.color;
      $("#auction-pick-stake").textContent = `Stawka: ${state.runtime.auctionBid} PKT`;

      $("#auction-categories-grid").innerHTML = state.config.auction.categories
        .map((cat) => {
          const done = state.runtime.auctionDone[cat.id];
          const sug = getSuggestionMeta("auction-cat", cat.id);
          let badge = "";
          if (done) {
            const wTeam = state.config.teams[done.winnerIdx];
            badge = `<span class="auction-done-badge">${esc(wTeam?.icon || "")} ${done.correct ? "+" : "-"}${done.bid}</span>`;
          }
          return `
            <button class="auction-cat-card ${done ? "done" : ""} ${sug.cls}" style="position:relative" data-auction-pick-cat="${esc(cat.id)}" ${done ? "disabled" : ""}>
              ${sug.badges}
              <span class="auction-cat-ico">${esc(cat.icon || "🎯")}</span>
              <span class="auction-cat-name">${esc(cat.name)}</span>
              ${badge}
            </button>
          `;
        })
        .join("");
    } else if (stage === "question") {
      const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId);
      const winner = state.config.teams[state.runtime.auctionLeaderIdx] || state.config.teams[0];
      const stake = state.runtime.auctionBid;
      if (!cat) {
        state.runtime.auctionStage = "pick";
        renderAuction();
        return;
      }

      $("#auction-q-cat").textContent = `${cat.icon || "🎯"} ${cat.name}`;
      const wp = $("#auction-winner-pill");
      wp.textContent = `${winner.icon} ${winner.name}`;
      wp.style.borderColor = winner.color;
      wp.style.color = winner.color;
      $("#auction-stake-pill").textContent = `${stake} PKT`;

      $("#auction-q-text").textContent = cat.question || "Brak pytania.";
      $("#auction-a-text").textContent = cat.answer || "Brak odpowiedzi.";
      $("#auction-answer-box").classList.toggle("hidden", !state.runtime.auctionAnswerShown);
      $("#btn-auction-show-answer").textContent = state.runtime.auctionAnswerShown ? "🙈 Ukryj" : "👁️ Odpowiedź";

      $("#auction-resolve-btns").innerHTML = `
        <button class="btn btn-lg btn-team-plus" style="--tc:${esc(winner.color)}" data-auction-resolve="correct">
          <span>${esc(winner.icon)} ${esc(winner.name)}</span><span class="delta-chip-plus">+${stake} PKT</span>
        </button>
        <button class="btn btn-lg btn-team-minus" style="--tc:${esc(winner.color)}" data-auction-resolve="wrong">
          <span>${esc(winner.icon)} ${esc(winner.name)}</span><span class="delta-chip-minus">-${stake} PKT</span>
        </button>
        <button class="btn btn-sm btn-ghost" data-auction-resolve="back-pick">↩ Zmień kategorię</button>
      `;
    }
  }

  function runAuctionRoulette() {
    const cards = $$(".auction-cat-card:not(.done)");
    if (!cards.length) return;
    if (cards.length === 1) return selectAuctionCategory(cards[0].dataset.auctionPickCat);
    let steps = 16 + Math.floor(Math.random() * 9);
    let idx = 0;
    const interval = setInterval(() => {
      cards.forEach((c) => c.classList.remove("roulette-highlight"));
      const current = cards[idx % cards.length];
      current.classList.add("roulette-highlight");
      SoundFX.tick();
      idx++;
      steps--;
      if (steps <= 0) {
        clearInterval(interval);
        SoundFX.correct();
        setTimeout(() => selectAuctionCategory(current.dataset.auctionPickCat), 600);
      }
    }, 90);
  }

  function selectAuctionCategory(catId) {
    state.runtime.auctionActiveCatId = catId;
    state.runtime.auctionStage = "question";
    state.runtime.auctionAnswerShown = false;
    SoundFX.flip();
    saveState();
    renderAuction();
  }

  // -------------------- GRA 5: NUMERKI --------------------
  function renderNumbersGame(flashSwapIds = []) {
    $("#numbers-title").textContent = `🎲 ${state.config.numbersGame.title || "NUMERKI"}`;
    const phase = state.runtime.numbersPhase || "draft";

    $$("[data-num-phase]").forEach((b) => b.classList.toggle("active", b.dataset.numPhase === phase));
    $("#numbers-turn-switcher").classList.toggle("hidden", phase !== "draft");

    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];
    for (let i = 0; i < 2; i++) {
      const btn = $(`#turn-btn-${i}`);
      btn.textContent = `${state.config.teams[i].icon} ${state.config.teams[i].name}`;
      btn.style.setProperty("--tc", state.config.teams[i].color);
      btn.classList.toggle("active", state.runtime.numbersTurnIdx === i);
    }

    $("#btn-numbers-peek").textContent = state.runtime.numbersPeek ? "🙈" : "👁️";

    const claims = state.runtime.numbersClaims || {};
    const c0 = Object.values(claims).filter((v) => v === 0).length;
    const c1 = Object.values(claims).filter((v) => v === 1).length;
    const revCount = Object.keys(state.runtime.numbersRevealed || {}).length;

    $("#numbers-counts").innerHTML = `
      <span class="bingo-stat-pill" style="border-color:${esc(t0.color)};color:${esc(t0.color)}">${esc(t0.icon)} ${esc(t0.name)}: ${c0}</span>
      <span class="bingo-stat-pill" style="border-color:${esc(t1.color)};color:${esc(t1.color)}">${esc(t1.icon)} ${esc(t1.name)}: ${c1}</span>
      <span class="bingo-stat-pill">🔓 ${revCount} / ${state.config.numbersGame.tiles.length}</span>
    `;

    const tips = {
      draft: `✋ Wybieranie zakrytych kart — wybiera: ${state.config.teams[state.runtime.numbersTurnIdx].icon} ${state.config.teams[state.runtime.numbersTurnIdx].name}`,
      trade:
        numbersTradeFirstId !== null
          ? `🤝 Wybrano #${state.runtime.numbersOrder.indexOf(numbersTradeFirstId) + 1} — kliknij DRUGĄ kartę, aby zamienić!`
          : `🤝 Tryb Targowania / Wymiany — zamiana właścicieli kart`,
      reveal: `🔓 Gospodarz odsłania karty — punkty liczą się na żywo!`
    };
    $("#numbers-phase-tip").textContent = tips[phase];

    const tileMap = new Map(state.config.numbersGame.tiles.map((t) => [t.id, t]));
    const validOrder = state.runtime.numbersOrder.filter((id) => tileMap.has(id));
    for (const t of state.config.numbersGame.tiles) {
      if (!validOrder.includes(t.id)) validOrder.push(t.id);
    }
    state.runtime.numbersOrder = validOrder;

    $("#numbers-grid").innerHTML = validOrder
      .map((tileId, visualIdx) => {
        const tile = tileMap.get(tileId);
        const ownerIdx = claims[tileId];
        const hasOwner = ownerIdx === 0 || ownerIdx === 1;
        const ownerTeam = hasOwner ? state.config.teams[ownerIdx] : null;
        const isRev = Boolean(state.runtime.numbersRevealed[tileId]);
        const isTradeSel = phase === "trade" && numbersTradeFirstId === tileId;
        const isFlash = flashSwapIds.includes(tileId);
        const sug = getSuggestionMeta("numbers", tileId);

        return `
          <div class="num-tile ${isRev ? "revealed" : ""} ${hasOwner ? `claimed-team${ownerIdx}` : ""} ${isTradeSel ? "trade-selected" : ""} ${isFlash ? "swap-flash" : ""}" data-num-tile="${tileId}">
            <div class="num-face num-front ${sug.cls}">
              ${sug.badges}
              <div class="num-front-number">${visualIdx + 1}</div>
              ${
                ownerTeam
                  ? `<span class="num-owner-pill" style="--tc:${esc(ownerTeam.color)}">${esc(ownerTeam.icon)} ${esc(ownerTeam.name)}</span>`
                  : `<span class="muted" style="font-size:0.72rem">Wolne</span>`
              }
              ${state.runtime.numbersPeek && window.TurniejNet?.isHost() ? `<div class="num-peek-hint">${esc(tile.icon)} ${esc(tile.label)}</div>` : ""}
            </div>
            <div class="num-face num-back type-${esc(tile.type || "points")}">
              ${ownerTeam ? `<span class="num-picker-tag" style="color:${esc(ownerTeam.color)}">${esc(ownerTeam.icon)} ${esc(ownerTeam.name)}</span>` : `<span class="num-picker-tag">Wolne</span>`}
              <div class="num-back-ico">${esc(tile.icon || "🎁")}</div>
              <div class="num-back-label">${esc(tile.label)}</div>
              <div class="num-back-desc">${esc(tile.desc || "")}</div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function applyNumberTileEffect(tile, teamIdx) {
    const otherIdx = teamIdx === 0 ? 1 : 0;
    const team = state.config.teams[teamIdx];
    const other = state.config.teams[otherIdx];
    const val = Number(tile.value || 0);

    switch (tile.type) {
      case "points":
        changeTeamScore(teamIdx, val, `NUMERKI: ${tile.label}`, true);
        if (val >= 50) {
          SoundFX.jackpot();
          confetti.burst(110, [team.color, "#fbbf24"]);
        } else SoundFX.correct();
        break;
      case "trap":
      case "impostor":
        changeTeamScore(teamIdx, -Math.abs(val), tile.type === "impostor" ? "IMPOSTOR!" : "PUŁAPKA", true);
        SoundFX.trap();
        break;
      case "steal":
        changeTeamScore(otherIdx, -Math.abs(val), "", false);
        changeTeamScore(teamIdx, Math.abs(val), `KRADZIEŻ OD ${other.name.toUpperCase()}!`, true);
        SoundFX.lifeline();
        confetti.burst(60, [team.color, "#8b5cf6"]);
        break;
      case "swap": {
        const tmp = team.score;
        team.score = other.score;
        other.score = tmp;
        saveState();
        renderScoreboardBar();
        renderLobby();
        SoundFX.lifeline();
        confetti.burst(90, [team.color, other.color, "#fbbf24"]);
        toast(`🔄 ZAMIANA PUNKTÓW! ${team.name} (${team.score}) ⇄ ${other.name} (${other.score})`, "#8b5cf6");
        break;
      }
      case "double": {
        const gain = team.score > 0 ? Math.min(team.score, 50) : 40;
        changeTeamScore(teamIdx, gain, "MNOŻNIK x2", true);
        SoundFX.jackpot();
        confetti.burst(90, [team.color, "#fbbf24"]);
        break;
      }
      case "gift":
        changeTeamScore(otherIdx, Math.abs(val), `PREZENT OD ${team.name.toUpperCase()}!`, true);
        SoundFX.wrong();
        break;
      case "extra":
        changeTeamScore(teamIdx, val, "EXTRA BONUS", true);
        SoundFX.correct();
        break;
      default:
        SoundFX.click();
        toast(`${team.icon} ${team.name} — Pusto (0 pkt)`, "#94a3b8");
        break;
    }
  }

  function handleNumberTileClick(tileId) {
    if (numbersIsShuffling) return;

    // Kapitan (gracz sieciowy) może TYLKO sugerować numerek!
    if (!window.TurniejNet?.isHost()) {
      if (window.TurniejNet?.isCaptain()) {
        const visualNum = state.runtime.numbersOrder.indexOf(tileId) + 1;
        window.TurniejNet.sendCaptainSuggestion("numbers", String(tileId), `Numerek #${visualNum}`);
      }
      return;
    }

    const phase = state.runtime.numbersPhase || "draft";
    const isRev = Boolean(state.runtime.numbersRevealed[tileId]);

    if (phase === "draft") {
      if (isRev) return;
      const curOwner = state.runtime.numbersClaims[tileId];
      if (curOwner === 0 || curOwner === 1) {
        delete state.runtime.numbersClaims[tileId];
        SoundFX.click();
      } else {
        state.runtime.numbersClaims[tileId] = state.runtime.numbersTurnIdx;
        state.runtime.numbersTurnIdx = state.runtime.numbersTurnIdx === 0 ? 1 : 0;
        SoundFX.bid();
      }
      saveState();
      renderNumbersGame();
    } else if (phase === "trade") {
      if (isRev) return toast("Nie można wymienić odsłoniętej karty!", "#ef4444");
      if (numbersTradeFirstId === null) {
        numbersTradeFirstId = tileId;
        SoundFX.click();
        renderNumbersGame();
      } else if (numbersTradeFirstId === tileId) {
        numbersTradeFirstId = null;
        SoundFX.click();
        renderNumbersGame();
      } else {
        const firstId = numbersTradeFirstId;
        const ownerA = state.runtime.numbersClaims[firstId];
        const ownerB = state.runtime.numbersClaims[tileId];
        if (ownerB === undefined) delete state.runtime.numbersClaims[firstId];
        else state.runtime.numbersClaims[firstId] = ownerB;
        if (ownerA === undefined) delete state.runtime.numbersClaims[tileId];
        else state.runtime.numbersClaims[tileId] = ownerA;
        const numA = state.runtime.numbersOrder.indexOf(firstId) + 1;
        const numB = state.runtime.numbersOrder.indexOf(tileId) + 1;
        numbersTradeFirstId = null;
        SoundFX.swap();
        toast(`🤝 Zamieniono karty #${numA} ⇄ #${numB}!`, "#fbbf24");
        saveState();
        renderNumbersGame([firstId, tileId]);
      }
    } else if (phase === "reveal") {
      if (isRev) return;
      const tile = state.config.numbersGame.tiles.find((t) => t.id === tileId);
      if (!tile) return;
      state.runtime.numbersRevealed[tileId] = true;
      SoundFX.flip();
      const ownerIdx = state.runtime.numbersClaims[tileId];
      if (ownerIdx === 0 || ownerIdx === 1) applyNumberTileEffect(tile, ownerIdx);
      else toast(`🔓 Wolne pole: ${tile.icon} ${tile.label}`, "#94a3b8");
      saveState();
      renderNumbersGame();
    }
  }

  async function animateNumbersShuffle() {
    if (numbersIsShuffling || !window.TurniejNet?.isHost()) return;
    numbersIsShuffling = true;
    numbersTradeFirstId = null;

    state.runtime.numbersRevealed = {};
    state.runtime.numbersClaims = {};
    state.runtime.numbersPhase = "draft";
    renderNumbersGame();

    const tiles = $$(".num-tile", $("#numbers-grid"));
    SoundFX.shuffle();

    for (let pass = 0; pass < 3; pass++) {
      tiles.forEach((el) => {
        el.classList.add("shuffling");
        const rx = (Math.random() - 0.5) * 90;
        const ry = (Math.random() - 0.5) * 70;
        const rot = (Math.random() - 0.5) * 24;
        const scale = 0.86 + Math.random() * 0.2;
        el.style.transform = `translate(${rx}px, ${ry}px) rotate(${rot}deg) scale(${scale})`;
      });
      if (pass > 0) SoundFX.shuffle();
      await new Promise((r) => setTimeout(r, 250));
    }

    const ids = state.config.numbersGame.tiles.map((t) => t.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    state.runtime.numbersOrder = ids;

    tiles.forEach((el) => (el.style.transform = ""));
    await new Promise((r) => setTimeout(r, 260));

    numbersIsShuffling = false;
    SoundFX.correct();
    saveState();
    renderNumbersGame();
    toast("🔀 Plansza przetasowana!", "#8b5cf6");
  }

  // -------------------- MODAL SIECIOWY (🌐 ONLINE) --------------------
  function openNetworkModal(tab = netModalTab, prefillCode = "") {
    netModalTab = tab;
    $("#network-modal").classList.remove("hidden");
    renderNetworkModal(prefillCode);
  }

  function renderNetworkModal(prefillCode = "") {
    $$("[data-net-tab]").forEach((b) => b.classList.toggle("active", b.dataset.netTab === netModalTab));
    const body = $("#network-modal-body");
    const net = window.TurniejNet;

    if (netModalTab === "host") {
      const active = net.isRoomActive() && net.isHost();
      const code = net.getRoomCode();
      const inviteUrl = net.getInviteUrl();
      const peers = net.getConnectedPeers();

      body.innerHTML = `
        <div class="ed-section">
          <h3>👑 Pokój Gospodarza</h3>
          ${
            active
              ? `
            <div class="room-code-hero">${esc(code)}</div>
            <div class="field" style="margin-top:12px">
              <label>Link zaproszenia dla Graczy (automatycznie wpisuje kod)</label>
              <div style="display:flex;gap:8px">
                <input class="input" readonly id="net-invite-input" value="${esc(inviteUrl)}" />
                <button class="btn btn-sm btn-primary" id="btn-copy-invite">📋 Kopiuj</button>
              </div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
              <button class="btn btn-sm ${net.isCamEnabled() ? "btn-success" : "btn-secondary"}" id="btn-net-cam">📷 ${net.isCamEnabled() ? "Kamera WŁ." : "Kamera"}</button>
              <button class="btn btn-sm ${net.isMicEnabled() ? "btn-success" : "btn-secondary"}" id="btn-net-mic">🎙️ ${net.isMicEnabled() ? "Mikrofon WŁ." : "Mikrofon"}</button>
              <button class="btn btn-sm btn-primary" id="btn-net-av">🎥+🎙️ Razem</button>
              <button class="btn btn-sm ${net.isRemoteAudioOn() ? "btn-success" : "btn-ghost"}" id="btn-net-remote-audio" title="Odtwarzaj głos graczy przez stronę">🔊 Głos graczy: ${net.isRemoteAudioOn() ? "WŁ." : "WYŁ."}</button>
              <button class="btn btn-sm btn-danger" id="btn-stop-room">⏹ Zamknij pokój</button>
              <button class="btn btn-sm btn-ghost" id="btn-host-logout" title="Wyloguj Gospodarza">🔒 Wyloguj Hosta</button>
            </div>
            <div class="gate-volume-row" style="margin-top:10px">
              <label class="muted" for="host-mic-gain" style="font-size:0.8rem">🎙️ Głośność mikrofonu Gospodarza:</label>
              <input type="range" id="host-mic-gain" min="0" max="200" value="${net.getMicVolumePct()}" />
              <span id="host-mic-gain-label" style="font-family:var(--font-mono);font-size:0.8rem;min-width:42px">${net.getMicVolumePct()}%</span>
            </div>

            <div style="margin-top:16px">
              <strong style="font-size:0.86rem;color:var(--text-muted)">POŁĄCZENI GRACZE (${peers.length}):</strong>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
                ${
                  peers.length
                    ? peers
                        .map((p) => {
                          const t = state.config.teams[p.teamIdx];
                          return `<span class="net-peer-chip" style="border-color:${esc(t?.color || "#10b981")}">${esc(t?.icon || "🎮")} ${esc(p.name)} ${p.isCaptain ? "👑" : ""}</span>`;
                        })
                        .join("")
                    : `<span class="muted">Nikt jeszcze nie dołączył — wyślij kod pokoju <strong>${esc(code)}</strong> znajomym!</span>`
                }
              </div>
            </div>
          `
              : `
            <p class="muted" style="margin-bottom:12px">
              Otwórz pokój, aby gracze mogli połączyć się do Twojej gry na żywo (kamerki, obwódki mówienia, buzzer w „4 Materiałach” i sugestie Kapitanów).
            </p>
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button class="btn btn-lg btn-success" id="btn-start-host-room">🚀 Otwórz Pokój Online</button>
              <button class="btn btn-sm btn-ghost" id="btn-host-logout">🔒 Wyloguj Hosta</button>
            </div>
            <p class="muted" style="margin-top:12px;font-size:0.8rem">
              💡 <strong>Wskazówka do kamerek i gry przez internet:</strong> Przeciągnij folder <code>turniej-o-grach</code> na darmowy <strong>Netlify Drop</strong> (lub GitHub Pages), żeby dostać link <code>https://</code> — wtedy znajomi łączą się jednym kliknięciem z kamerkami i mikrofonem! Do lokalnego uruchomienia na tym PC użyj pliku <code>START-SERWER.bat</code>.
            </p>
          `
          }
        </div>
      `;
    } else {
      const savedCode = prefillCode || new URLSearchParams(window.location.search).get("room") || net.getRoomCode() || "";
      const t0 = state.config.teams[0];
      const t1 = state.config.teams[1];

      body.innerHTML = `
        <div class="ed-section">
          <h3>🎮 Dołącz do Turnieju jako Gracz / Kapitan</h3>
          <div class="ed-grid-2">
            <div class="field">
              <label>Kod Pokoju od Gospodarza</label>
              <input class="input" id="join-room-code" placeholder="np. TOG-A4K92" value="${esc(savedCode)}" style="text-transform:uppercase;font-family:var(--font-mono);font-weight:800" />
            </div>
            <div class="field">
              <label>Twój Nick</label>
              <input class="input" id="join-player-name" placeholder="np. Mruczek" value="${esc(net.getMySlot().name !== "Gospodarz" ? net.getMySlot().name : "")}" />
            </div>
          </div>
          <div class="ed-grid-2">
            <div class="field">
              <label>Drużyna</label>
              <select class="select" id="join-team-idx">
                <option value="0">${esc(t0.icon)} ${esc(t0.name)}</option>
                <option value="1">${esc(t1.icon)} ${esc(t1.name)}</option>
              </select>
            </div>
            <div class="field">
              <label>Miejsce (Avatar/Kamerka w drużynie)</label>
              <select class="select" id="join-player-idx">
                <option value="0">Slot #1 (Kapitan / Gracz 1)</option>
                <option value="1">Slot #2 (Gracz 2)</option>
                <option value="2">Slot #3 (Gracz 3)</option>
                <option value="3">Slot #4 (Gracz 4)</option>
              </select>
            </div>
          </div>
          <div style="margin:10px 0 16px">
            <label class="toggle-chip">
              <input type="checkbox" id="join-is-captain" />
              <span>👑 Jestem Kapitanem drużyny (mogę wysyłać sugestie pól/kategorii Hostowi)</span>
            </label>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn btn-lg btn-primary" id="btn-join-room-submit">🚀 Dołącz do gry!</button>
            ${net.isRoomActive() && !net.isHost() ? `<button class="btn btn-danger" id="btn-leave-room-modal">🚪 Rozłącz</button>` : ""}
          </div>
        </div>
      `;
    }
  }

  // -------------------- TOOLS (NARZĘDZIA LOSOWOŚCI — ZSYNCHRONIZOWANE NA ŻYWO DLA GRACZY!) --------------------
  function getToolsState() {
    if (!state.runtime.toolsState) {
      state.runtime.toolsState = {
        open: false,
        tab: "coin",
        coinText: "RZUĆ!",
        diceText: "🎲",
        numText: "?",
        wheelText: "Kliknij „Losuj”",
        cardRank: "🃏",
        cardSuit: "",
        cardRed: false,
        cardLabel: "Wylosuj kartę z talii 52 kart",
        timerLeft: 30
      };
    }
    return state.runtime.toolsState;
  }

  function openToolsModal(tab = activeToolTab) {
    const ts = getToolsState();
    activeToolTab = tab || ts.tab || "coin";
    ts.open = true;
    ts.tab = activeToolTab;
    $("#tools-modal").classList.remove("hidden");
    renderToolsModal();
    if (window.TurniejNet?.isHost()) saveState();
  }

  function closeToolsModal() {
    const ts = getToolsState();
    ts.open = false;
    $("#tools-modal").classList.add("hidden");
    if (window.TurniejNet?.isHost()) saveState();
  }

  function syncToolsFromState() {
    const ts = getToolsState();
    activeToolTab = ts.tab || "coin";
    $("#tools-modal").classList.toggle("hidden", !ts.open);
    if (ts.open) renderToolsModal();
  }

  function renderToolsModal() {
    const ts = getToolsState();
    const isHost = window.TurniejNet?.isHost();
    $$("[data-tool-tab]").forEach((b) => b.classList.toggle("active", b.dataset.toolTab === ts.tab));
    const body = $("#tools-body");

    if (ts.tab === "coin") {
      body.innerHTML = `
        <div class="tool-stage">
          <div class="coin-visual" id="tool-coin-visual">
            <span style="font-size:2.4rem">💰</span>
            <span id="tool-coin-text">${esc(ts.coinText)}</span>
          </div>
          ${isHost ? `<button class="btn btn-lg btn-gold" id="btn-tool-flip-coin">💰 Rzuć Monetą (Orzeł / Reszka)</button>` : `<span class="muted">Gospodarz rzuca monetą na żywo...</span>`}
        </div>`;
    } else if (ts.tab === "dice") {
      body.innerHTML = `
        <div class="tool-stage">
          <div class="dice-result-box" id="tool-dice-result">${esc(ts.diceText)}</div>
          ${isHost ? `<div class="tool-btn-row">${[4, 6, 8, 10, 12, 20, 100].map((s) => `<button class="btn btn-primary" data-roll-die="${s}">K${s}</button>`).join("")}</div>` : `<span class="muted">Rzut kością na żywo</span>`}
        </div>`;
    } else if (ts.tab === "number") {
      body.innerHTML = `
        <div class="tool-stage">
          <div class="dice-result-box" style="width:200px" id="tool-rand-num">${esc(ts.numText)}</div>
          ${
            isHost
              ? `<div style="display:flex;gap:10px;align-items:center"><label class="muted">Od:</label><input class="input" type="number" id="tool-num-min" value="1" style="width:90px" /><label class="muted">Do:</label><input class="input" type="number" id="tool-num-max" value="100" style="width:90px" /></div><button class="btn btn-lg btn-accent" id="btn-tool-roll-num">🔢 Losuj Liczbę</button>`
              : `<span class="muted">Losowanie liczby na żywo</span>`
          }
        </div>`;
    } else if (ts.tab === "wheel") {
      body.innerHTML = `
        <div class="tool-stage">
          <div class="wheel-result-banner" id="tool-wheel-result">${esc(ts.wheelText)}</div>
          ${
            isHost
              ? `<div class="tool-btn-row"><button class="btn btn-xs btn-secondary" id="btn-wheel-preset-teams">👥 Drużyny</button><button class="btn btn-xs btn-secondary" id="btn-wheel-preset-players">🎮 Gracze</button><button class="btn btn-xs btn-secondary" id="btn-wheel-preset-kpn">✊ KPN</button></div><textarea class="textarea" id="tool-wheel-textarea" style="max-width:560px;min-height:110px">${esc(toolWheelItems.join("\n"))}</textarea><button class="btn btn-lg btn-gold" id="btn-tool-spin-wheel">🎡 Losuj z Listy!</button>`
              : `<span class="muted">Losowanie z listy na żywo</span>`
          }
        </div>`;
    } else if (ts.tab === "card") {
      body.innerHTML = `
        <div class="tool-stage">
          <div class="playing-card-visual ${ts.cardRed ? "is-red" : ""}" id="tool-card-visual">
            <span>${esc(ts.cardRank)}</span>${ts.cardSuit ? `<span>${esc(ts.cardSuit)}</span>` : ""}
          </div>
          <div id="tool-card-label" style="font-weight:800;font-size:1.1rem">${esc(ts.cardLabel)}</div>
          ${isHost ? `<button class="btn btn-lg btn-primary" id="btn-tool-draw-card">🃏 Losuj Kartę</button>` : `<span class="muted">Losowanie karty na żywo</span>`}
        </div>`;
    } else if (ts.tab === "timer") {
      body.innerHTML = `
        <div class="tool-stage">
          <div class="dice-result-box" style="width:220px" id="tool-timer-display">${ts.timerLeft}s</div>
          ${
            isHost
              ? `<div class="tool-btn-row">${[10, 15, 30, 45, 60].map((s) => `<button class="btn btn-sm btn-secondary" data-set-tool-timer="${s}">${s}s</button>`).join("")}</div><div class="tool-btn-row"><button class="btn btn-success" id="btn-tool-timer-start">▶ Start</button><button class="btn btn-danger" id="btn-tool-timer-stop">⏹ Stop</button></div>`
              : `<span class="muted">Odliczanie stopera na żywo</span>`
          }
        </div>`;
    }
  }

  // -------------------- LIGHTBOX & PODIUM --------------------
  function openMediaLightbox(type, src, title = "Podgląd") {
    $("#media-modal-title").textContent = title;
    const body = $("#media-modal-body");
    if (type === "image") body.innerHTML = `<img src="${esc(src)}" alt="${esc(title)}" />`;
    else if (type === "video") body.innerHTML = `<video controls autoplay src="${esc(src)}"></video>`;
    else if (type === "youtube") body.innerHTML = `<iframe src="${esc(extractYouTubeEmbed(src))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
    $("#media-modal").classList.remove("hidden");
  }

  function openPodiumModal() {
    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];
    let title = "REMIS!";
    let sub = "Wyrównany pojedynek!";
    if (t0.score > t1.score) {
      title = `${t0.icon} ZWYCIĘŻA ${t0.name.toUpperCase()}!`;
      sub = `Przewaga ${t0.score - t1.score} PKT`;
    } else if (t1.score > t0.score) {
      title = `${t1.icon} ZWYCIĘŻA ${t1.name.toUpperCase()}!`;
      sub = `Przewaga ${t1.score - t0.score} PKT`;
    }
    $("#podium-winner-title").textContent = title;
    $("#podium-subtitle").textContent = sub;
    $("#podium-scores").innerHTML = `
      <div class="podium-team-box" style="--tc:${esc(t0.color)}"><div style="color:${esc(t0.color)};font-weight:900;font-size:1.3rem">${esc(t0.icon)} ${esc(t0.name)}</div><strong>${t0.score}</strong></div>
      <div class="podium-team-box" style="--tc:${esc(t1.color)}"><div style="color:${esc(t1.color)};font-weight:900;font-size:1.3rem">${esc(t1.icon)} ${esc(t1.name)}</div><strong>${t1.score}</strong></div>
    `;
    $("#podium-modal").classList.remove("hidden");
    SoundFX.jackpot();
    confetti.burst(180, [t0.color, t1.color, "#fbbf24", "#ffffff"]);
  }

  // -------------------- EDYTOR HOSTA --------------------
  function openEditor(tab = editorTab) {
    editorTab = tab;
    $("#editor-modal").classList.remove("hidden");
    renderEditor();
  }

  function renderEditor() {
    $$(".ed-tab", $("#editor-modal")).forEach((b) => b.classList.toggle("active", b.dataset.edTab === editorTab));
    const body = $("#editor-body");

    if (editorTab === "general") {
      const host = state.config.meta.host || { name: "Gospodarz", icon: "🎙️", avatar: "" };
      body.innerHTML = `
        <div class="ed-section">
          <h3>🎙️ Gospodarz (Host) &amp; Turniej</h3>
          <div class="ed-grid-3">
            <div class="field"><label>Nazwa Gospodarza</label><input class="input" data-host-field="name" value="${esc(host.name)}" /></div>
            <div class="field"><label>Ikona Gospodarza</label><input class="input" style="text-align:center" data-host-field="icon" value="${esc(host.icon || "🎙️")}" /></div>
            <div class="field">
              <label>Avatar Gospodarza</label>
              <label class="btn btn-sm btn-secondary">🖼️ Wgraj zdjęcie Hosta<input type="file" accept="image/*" hidden id="upload-host-avatar" /></label>
            </div>
          </div>
          <div class="ed-grid-2">
            <div class="field"><label>Nazwa Turnieju</label><input class="input" data-bind="meta.title" value="${esc(state.config.meta.title)}" /></div>
            <div class="field"><label>Podtytuł</label><input class="input" data-bind="meta.subtitle" value="${esc(state.config.meta.subtitle)}" /></div>
          </div>
          <div class="field"><label>Zasady (po 1 w linii)</label><textarea class="textarea" id="ed-rules-textarea">${esc(state.config.meta.rules.join("\n"))}</textarea></div>
        </div>

        <div class="ed-grid-2">
          ${state.config.teams
            .map(
              (team, tIdx) => `
            <div class="ed-section" style="border-top:4px solid ${esc(team.color)}">
              <h3>Drużyna ${tIdx + 1}</h3>
              <div class="ed-grid-4">
                <div class="field"><label>Ikona</label><input class="input" style="text-align:center" data-team-field="${tIdx}:icon" value="${esc(team.icon || "⭐")}" /></div>
                <div class="field"><label>Nazwa</label><input class="input" data-team-field="${tIdx}:name" value="${esc(team.name)}" /></div>
                <div class="field"><label>Kolor</label><input class="input" type="color" style="height:38px;padding:3px" data-team-field="${tIdx}:color" value="${esc(team.color)}" /></div>
                <div class="field"><label>Punkty</label><input class="input" type="number" data-team-field="${tIdx}:score" value="${team.score}" /></div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
                <label class="btn btn-xs btn-secondary">🖼️ Obraz (Logo) Drużyny<input type="file" accept="image/*" hidden data-upload-team-logo="${tIdx}" /></label>
                ${team.image ? `<button class="btn btn-xs btn-ghost" data-clear-team-logo="${tIdx}">✕ Usuń logo</button>` : ""}
              </div>
              <h3 style="margin-top:12px"><span>👤 Gracze</span><button class="btn btn-xs btn-primary" data-ed-add-player="${tIdx}">+ Gracz</button></h3>
              ${team.players
                .map(
                  (p, pIdx) => `
                <div class="ed-item-row">
                  <input class="input" style="flex:1;min-width:100px" placeholder="Nick" data-player-field="${tIdx}:${pIdx}:name" value="${esc(p.name)}" />
                  <input class="input" style="width:95px" placeholder="Rola" data-player-field="${tIdx}:${pIdx}:role" value="${esc(p.role || "")}" />
                  <label class="btn btn-xs btn-secondary">🖼️ Avatar<input type="file" accept="image/*" hidden data-upload-avatar="${tIdx}:${pIdx}" /></label>
                  <button class="btn btn-xs btn-danger" data-ed-del-player="${tIdx}:${pIdx}">✕</button>
                </div>`
                )
                .join("")}
              <h3 style="margin-top:12px"><span>🎡 Koła Ratunkowe</span><button class="btn btn-xs btn-primary" data-ed-add-lifeline="${tIdx}">+ Koło</button></h3>
              ${team.lifelines
                .map(
                  (l, lIdx) => `
                <div class="ed-item-row">
                  <input class="input" style="width:50px;text-align:center" data-lifeline-field="${tIdx}:${lIdx}:icon" value="${esc(l.icon)}" />
                  <input class="input" style="flex:1;min-width:110px" data-lifeline-field="${tIdx}:${lIdx}:name" value="${esc(l.name)}" />
                  <input class="input" style="flex:1.2;min-width:130px" data-lifeline-field="${tIdx}:${lIdx}:desc" value="${esc(l.desc || "")}" />
                  <button class="btn btn-xs btn-danger" data-ed-del-lifeline="${tIdx}:${lIdx}">✕</button>
                </div>`
                )
                .join("")}
            </div>`
            )
            .join("")}
        </div>
      `;
    } else if (editorTab === "bingo") {
      const [sr, sc] = editorSelectedBingoKey.split("-").map(Number);
      const cell = state.config.bingo.cells[editorSelectedBingoKey] || { question: "", answer: "", mediaType: "none", mediaUrl: "" };
      const cats = state.config.bingo.categories;
      const tiers = state.config.bingo.pointTiers;

      body.innerHTML = `
        <div class="ed-section">
          <h3>⚙️ Kategorie i Bonus</h3>
          <div class="ed-grid-2">
            <div class="field"><label>7 Kategorii</label><input class="input" id="ed-bingo-cats" value="${esc(cats.join(", "))}" /></div>
            <div class="field"><label>Bonus za linię BINGO</label><input class="input" type="number" id="ed-bingo-bonus" value="${state.config.bingo.bingoLineBonus}" /></div>
          </div>
        </div>
        <div class="ed-section">
          <h3>🎯 Pole 7×7</h3>
          <div class="ed-bingo-mini-grid">
            ${cats.map((cat) => `<div style="text-align:center;font-size:0.7rem;font-weight:800;color:var(--text-muted)">${esc(cat)}</div>`).join("")}
            ${Array.from({ length: 7 }, (_, r) =>
              Array.from({ length: 7 }, (_, c) => {
                const k = `${r}-${c}`;
                const cc = state.config.bingo.cells[k] || {};
                return `<button class="ed-bingo-btn ${k === editorSelectedBingoKey ? "selected" : ""}" data-ed-select-bingo="${k}">${cc.isFree ? "FREE" : tiers[r]}</button>`;
              }).join("")
            ).join("")}
          </div>
          <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
            <h4 style="margin-bottom:8px;color:var(--team1)">${esc(cats[sc])} — ${tiers[sr]} PKT</h4>
            <div class="field"><label>Pytanie</label><textarea class="textarea" data-ed-bingo-cell="question">${esc(cell.question || "")}</textarea></div>
            <div class="field"><label>Odpowiedź</label><textarea class="textarea" style="min-height:50px" data-ed-bingo-cell="answer">${esc(cell.answer || "")}</textarea></div>
            <div class="ed-grid-3">
              <div class="field"><label>Materiał</label><select class="select" data-ed-bingo-cell="mediaType"><option value="none" ${cell.mediaType === "none" ? "selected" : ""}>Brak</option><option value="image" ${cell.mediaType === "image" ? "selected" : ""}>Obrazek</option><option value="video" ${cell.mediaType === "video" ? "selected" : ""}>Wideo</option><option value="audio" ${cell.mediaType === "audio" ? "selected" : ""}>Audio</option><option value="youtube" ${cell.mediaType === "youtube" ? "selected" : ""}>YouTube</option></select></div>
              <div class="field"><label>Link / ścieżka</label><input class="input" data-ed-bingo-cell="mediaUrl" value="${esc(cell.mediaUrl || "")}" /></div>
              <div class="field"><label>Plik / FREE</label><div style="display:flex;gap:8px;align-items:center"><label class="btn btn-sm btn-secondary" style="flex:1">📁 Plik<input type="file" hidden id="ed-bingo-file-upload" /></label><label class="toggle-chip"><input type="checkbox" data-ed-bingo-free ${cell.isFree ? "checked" : ""} /><span>FREE</span></label></div></div>
            </div>
          </div>
        </div>
      `;
    } else if (editorTab === "clues") {
      const rounds = state.config.fourClues.rounds;
      body.innerHTML = `
        <div class="ed-section">
          <h3><span>🎬 Rundy „4 Materiały” (${rounds.length})</span><button class="btn btn-sm btn-primary" id="ed-add-clue-round">+ Runda</button></h3>
          ${rounds
            .map(
              (round, rIdx) => `
            <div class="ed-section" style="background:rgba(0,0,0,0.22)">
              <h3><span>Runda ${rIdx + 1}</span><button class="btn btn-xs btn-danger" data-ed-del-clue-round="${rIdx}">🗑️</button></h3>
              <div class="ed-grid-2">
                <div class="field"><label>Tytuł</label><input class="input" data-clue-round-field="${rIdx}:title" value="${esc(round.title)}" /></div>
                <div class="field"><label>Odpowiedź</label><input class="input" data-clue-round-field="${rIdx}:answer" value="${esc(round.answer)}" /></div>
              </div>
              ${round.clues
                .map(
                  (c, cIdx) => `
                <div class="ed-item-row">
                  <strong>#${cIdx + 1}</strong>
                  <select class="select" style="width:125px" data-clue-item-field="${rIdx}:${cIdx}:type">
                    <option value="text" ${c.type === "text" ? "selected" : ""}>📝 Tekst</option>
                    <option value="image" ${c.type === "image" ? "selected" : ""}>🖼️ Obraz</option>
                    <option value="video" ${c.type === "video" ? "selected" : ""}>🎬 Wideo</option>
                    <option value="audio" ${c.type === "audio" ? "selected" : ""}>🎵 Audio</option>
                    <option value="youtube" ${c.type === "youtube" ? "selected" : ""}>▶️ YouTube</option>
                  </select>
                  <input class="input" style="flex:1.2;min-width:150px" placeholder="Tekst / podpis" data-clue-item-field="${rIdx}:${cIdx}:content" value="${esc(c.content || "")}" />
                  <input class="input" style="flex:1;min-width:140px" placeholder="URL / plik" data-clue-item-field="${rIdx}:${cIdx}:mediaUrl" value="${esc(c.mediaUrl || "")}" />
                  <label class="btn btn-xs btn-secondary">📁 Plik<input type="file" hidden data-upload-clue-media="${rIdx}:${cIdx}" /></label>
                </div>`
                )
                .join("")}
            </div>`
            )
            .join("")}
        </div>
      `;
    } else if (editorTab === "auction") {
      const a = state.config.auction;
      body.innerHTML = `
        <div class="ed-section">
          <h3>⚙️ Ustawienia Licytacji</h3>
          <div class="ed-grid-3">
            <div class="field"><label>Timer młotka (s)</label><input class="input" type="number" id="ed-auction-timer" value="${a.timerSeconds}" /></div>
            <div class="field"><label>Min. podbicie</label><input class="input" type="number" id="ed-auction-minbid" value="${a.minBid}" /></div>
            <div class="field"><label>Kredyt przy 0 pkt</label><input class="input" type="number" id="ed-auction-credit" value="${a.baseCreditIfZero}" /></div>
          </div>
          <label class="toggle-chip"><input type="checkbox" id="ed-auction-allow-credit" ${a.allowNegativeCredit ? "checked" : ""} /><span>Pozwól licytować na kredyt gdy wynik ≤ 0</span></label>
        </div>
        <div class="ed-section">
          <h3><span>🔨 Kategorie (${a.categories.length})</span><button class="btn btn-sm btn-primary" id="ed-add-auction-cat">+ Kategoria</button></h3>
          ${a.categories
            .map(
              (cat, idx) => `
            <div class="ed-item-row">
              <input class="input" style="width:50px;text-align:center" data-auction-field="${idx}:icon" value="${esc(cat.icon || "🎯")}" />
              <input class="input" style="width:155px" data-auction-field="${idx}:name" value="${esc(cat.name)}" />
              <input class="input" style="flex:1.5;min-width:190px" data-auction-field="${idx}:question" value="${esc(cat.question)}" />
              <input class="input" style="flex:1;min-width:130px" data-auction-field="${idx}:answer" value="${esc(cat.answer)}" />
              <button class="btn btn-xs btn-danger" data-ed-del-auction="${idx}">✕</button>
            </div>`
            )
            .join("")}
        </div>
      `;
    } else if (editorTab === "numbers") {
      const ng = state.config.numbersGame;
      body.innerHTML = `
        <div class="ed-section">
          <h3><span>🎲 Kafelki Numerków (${ng.tiles.length})</span><button class="btn btn-sm btn-primary" id="ed-add-num-tile">+ Numer</button></h3>
          <div class="field"><label>Tytuł gry</label><input class="input" data-bind="numbersGame.title" value="${esc(ng.title)}" /></div>
          ${ng.tiles
            .map(
              (t, idx) => `
            <div class="ed-item-row">
              <strong style="width:28px">#${idx + 1}</strong>
              <input class="input" style="width:50px;text-align:center" data-num-field="${idx}:icon" value="${esc(t.icon || "🎁")}" />
              <select class="select" style="width:140px" data-num-field="${idx}:type">
                <option value="points" ${t.type === "points" ? "selected" : ""}>💰 Punkty (+)</option>
                <option value="trap" ${t.type === "trap" ? "selected" : ""}>💣 Pułapka (-)</option>
                <option value="steal" ${t.type === "steal" ? "selected" : ""}>🦝 Kradzież</option>
                <option value="double" ${t.type === "double" ? "selected" : ""}>⚡ Podwojenie</option>
                <option value="swap" ${t.type === "swap" ? "selected" : ""}>🔄 Zamiana</option>
                <option value="gift" ${t.type === "gift" ? "selected" : ""}>🎁 Prezent</option>
                <option value="impostor" ${t.type === "impostor" ? "selected" : ""}>ඞ IMPOSTOR</option>
                <option value="extra" ${t.type === "extra" ? "selected" : ""}>🎲 Extra</option>
                <option value="empty" ${t.type === "empty" ? "selected" : ""}>💨 Pusto</option>
              </select>
              <input class="input" type="number" style="width:78px" data-num-field="${idx}:value" value="${t.value}" />
              <input class="input" style="width:140px" data-num-field="${idx}:label" value="${esc(t.label)}" />
              <input class="input" style="flex:1;min-width:140px" data-num-field="${idx}:desc" value="${esc(t.desc || "")}" />
              <button class="btn btn-xs btn-danger" data-ed-del-num="${idx}">✕</button>
            </div>`
            )
            .join("")}
        </div>
      `;
    } else if (editorTab === "io") {
      body.innerHTML = `
        <div class="ed-section">
          <h3>💾 Eksport / Import</h3>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn btn-primary" id="btn-export-json">⬇️ Eksport JSON</button>
            <label class="btn btn-secondary">⬆️ Import JSON<input type="file" accept=".json" hidden id="input-import-json" /></label>
            <button class="btn btn-accent" id="btn-export-datajs">📄 Pobierz data.js</button>
          </div>
        </div>
        <div class="ed-section" style="border-color:rgba(239,68,68,0.45)">
          <h3>⚠️ Reset</h3>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="btn btn-warning" id="btn-ed-reset-progress">↺ Resetuj wyniki i plansze</button>
            <button class="btn btn-danger" id="btn-ed-factory-reset">🗑️ Ustawienia fabryczne</button>
          </div>
        </div>
      `;
    }
  }

  // -------------------- NAWIGACJA & RENDER ALL --------------------
  function switchView(viewName, fromSync = false) {
    stopAllActiveMedia($("#stage"));
    state.runtime.view = viewName;
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${viewName}`));
    $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
    if (!fromSync) saveState();
    renderPlayersDocks();

    if (viewName === "lobby") renderLobby();
    if (viewName === "bingo") renderBingo();
    if (viewName === "clues") renderFourClues();
    if (viewName === "auction") renderAuction();
    if (viewName === "numbers") renderNumbersGame();
  }

  function resetMatchProgress() {
    if (!confirm("Zresetować punkty, koła i stan plansz?")) return;
    state.config.teams.forEach((t) => {
      t.score = 0;
      t.lifelines.forEach((l) => (l.used = false));
    });
    const currentView = state.runtime.view;
    state.runtime = buildFreshRuntime(state.config);
    state.runtime.view = currentView;
    numbersTradeFirstId = null;
    window.TurniejNet?.resetBuzzer();
    window.TurniejNet?.clearSuggestions();
    saveState();
    renderAll();
    toast("↺ Mecz zresetowany!", "#00e5ff");
  }

  // -------------------- SPOTLIGHT (PEŁNY EKRAN GOSPODARZ / GRACZ / KAFELEK) & FOCUS MODE --------------------
  function applyFocusMode() {
    const active = Boolean(state.runtime.focusMode);
    document.body.classList.toggle("focus-stage", active);
    const exitBtn = $("#btn-exit-focus");
    if (exitBtn) exitBtn.classList.toggle("hidden", !active || !window.TurniejNet?.isHost());
  }

  async function renderSpotlight() {
    const sp = state.runtime.spotlight;
    const modal = $("#spotlight-modal");
    const box = $("#spotlight-content");
    if (!sp) {
      stopAllActiveMedia(modal);
      modal.classList.add("hidden");
      box.innerHTML = "";
      return;
    }

    modal.classList.remove("hidden");
    if (sp.kind === "host") {
      const host = state.config.meta.host || { name: "Gospodarz", icon: "🎙️", avatar: "" };
      let fallbackHtml = `<span class="avatar-fallback-txt">${esc(host.icon || "🎙️")}</span>`;
      if (host.avatar) {
        const res = await resolveMediaUrl(host.avatar);
        if (res) fallbackHtml = `<img class="avatar-fallback-img" src="${esc(res)}" alt="${esc(host.name)}" />`;
      }
      box.innerHTML = `
        <div class="section-pill">GOSPODARZ NA ŻYWO</div>
        <div class="spotlight-cam-wrap" style="--tc:#fbbf24" data-voice-slot="host">
          ${fallbackHtml}
          <video class="cam-video hidden" data-cam-slot="host" autoplay playsinline muted></video>
          <span class="speaking-mic-pill" style="font-size:1rem;padding:4px 10px">🎙️ MÓWI</span>
        </div>
        <div class="spotlight-title" style="--tc:#fbbf24">${esc(host.name || "Gospodarz")}</div>
      `;
      window.TurniejNet?.attachStreamsToDOM();
    } else if (sp.kind === "player") {
      const team = state.config.teams[sp.teamIdx];
      const p = team?.players[sp.playerIdx];
      if (!team || !p) return;
      const slotKey = `p-${sp.teamIdx}-${sp.playerIdx}`;
      let fallbackHtml = `<span class="avatar-fallback-txt">${esc((p.name || "?").slice(0, 2).toUpperCase())}</span>`;
      if (p.avatar) {
        const res = await resolveMediaUrl(p.avatar);
        if (res) fallbackHtml = `<img class="avatar-fallback-img" src="${esc(res)}" alt="${esc(p.name)}" />`;
      }
      box.innerHTML = `
        <div class="section-pill" style="border-color:${esc(team.color)};color:${esc(team.color)}">${esc(team.icon)} ${esc(team.name)}</div>
        <div class="spotlight-cam-wrap" style="--tc:${esc(team.color)}" data-voice-slot="${esc(slotKey)}">
          ${fallbackHtml}
          <video class="cam-video hidden" data-cam-slot="${esc(slotKey)}" autoplay playsinline muted></video>
          <span class="speaking-mic-pill" style="font-size:1rem;padding:4px 10px">🎙️ MÓWI</span>
        </div>
        <div class="spotlight-title" style="--tc:${esc(team.color)}">${esc(p.name)}</div>
      `;
      window.TurniejNet?.attachStreamsToDOM();
    } else if (sp.kind === "clue") {
      const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex];
      const clue = round?.clues[sp.clueIdx];
      if (!clue) return;
      const resolved = await resolveMediaUrl(clue.mediaUrl || "");
      let mediaHtml = "";
      if (clue.type === "image" && resolved) mediaHtml = `<div class="spotlight-clue-media"><img src="${esc(resolved)}" alt="" /></div>`;
      else if (clue.type === "video" && resolved) mediaHtml = `<div class="spotlight-clue-media"><video controls autoplay src="${esc(resolved)}"></video></div>`;
      else if (clue.type === "audio" && resolved) mediaHtml = `<div style="font-size:5rem">🎧</div><audio style="width:min(560px,80vw)" controls autoplay src="${esc(resolved)}"></audio>`;
      else if (clue.type === "youtube" && resolved) mediaHtml = `<div class="spotlight-clue-media"><iframe src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;

      box.innerHTML = `
        <div class="section-pill">${esc(clue.label || `Podpowiedź #${sp.clueIdx + 1}`)}</div>
        ${mediaHtml}
        ${clue.content ? `<div class="spotlight-clue-text">${esc(clue.content)}</div>` : ""}
      `;
    } else if (sp.kind === "team") {
      const team = state.config.teams[sp.teamIdx];
      if (!team) return;

      // Wykryj aktualne aktywne pytanie (Bingo / Licytacja / 4 Materiały)
      let activeQBadge = "";
      let activeQText = "";
      let activeAText = "";
      let showAns = false;

      if (state.runtime.bingoActiveKey) {
        const [r, c] = state.runtime.bingoActiveKey.split("-").map(Number);
        const cell = state.config.bingo.cells[state.runtime.bingoActiveKey] || {};
        activeQBadge = `🎯 BINGO • ${state.config.bingo.categories[c] || ""} (${cell.isFree ? "FREE" : (state.config.bingo.pointTiers[r] ?? 5) + " PKT"})`;
        activeQText = cell.question || "";
        activeAText = cell.answer || "";
        showAns = Boolean(state.runtime.bingoAnswerShown);
      } else if (state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId) {
        const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId);
        if (cat) {
          activeQBadge = `🔨 LICYTACJA • ${cat.icon || ""} ${cat.name} (${state.runtime.auctionBid} PKT)`;
          activeQText = cat.question || "";
          activeAText = cat.answer || "";
          showAns = Boolean(state.runtime.auctionAnswerShown);
        }
      } else if (state.runtime.view === "clues") {
        const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex];
        if (round) {
          activeQBadge = `🎬 4 MATERIAŁY • ${round.title || ""}`;
          activeQText = `Drużyna ${team.name} odpowiada na zagadkę!`;
          activeAText = round.answer || "";
          showAns = Boolean(state.runtime.cluesAnswerShown);
        }
      }

      const membersHtml = (
        await Promise.all(
          team.players.slice(0, 2).map(async (p, pIdx) => {
            const slotKey = `p-${sp.teamIdx}-${pIdx}`;
            return `
              <div class="spotlight-member-card" style="--tc:${esc(team.color)}" data-voice-slot="${slotKey}">
                ${await renderCamAvatar({
                  slotKey,
                  name: p.name,
                  avatarUrl: p.avatar,
                  color: team.color,
                  sizeClass: "spotlight-member-cam"
                })}
                <div style="font-weight:900;font-size:1.35rem">${esc(p.name)}</div>
                <div class="muted">${esc(p.role || "Zawodnik")}</div>
              </div>
            `;
          })
        )
      ).join("");

      const lifelinesHtml = team.lifelines
        .map((l, lIdx) => {
          const sug = getSuggestionMeta("lifeline", l.id);
          return `
            <button class="lifeline-pill ${l.used ? "used" : ""} ${sug.cls}" data-toggle-lifeline="${sp.teamIdx}:${lIdx}">
              <span>${esc(l.icon || "⭐")}</span>
              <span>${esc(l.name)}</span>
              ${sug.matches.length ? `<span class="lifeline-suggest-tag" style="background:${esc(team.color)};color:${sp.teamIdx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>` : ""}
            </button>
          `;
        })
        .join("");

      box.innerHTML = `
        <div class="spotlight-team-stage" style="--tc:${esc(team.color)}">
          <div style="display:flex;align-items:center;justify-content:center;gap:12px">
            ${team.image ? `<img class="dock-team-logo" style="width:44px;height:44px" src="${esc(team.image)}" alt="" />` : `<span style="font-size:2rem">${esc(team.icon || "⭐")}</span>`}
            <div class="spotlight-title" style="--tc:${esc(team.color)}">${esc(team.name)} — ${team.score} PKT</div>
          </div>
          ${
            activeQText
              ? `<div class="spotlight-question-banner" style="--tc:${esc(team.color)}">
                  <div class="section-pill" style="margin-bottom:8px">${esc(activeQBadge)}</div>
                  <div class="big-question-text">${esc(activeQText)}</div>
                  ${showAns && activeAText ? `<div class="answer-reveal-box" style="margin-top:12px"><strong>${esc(activeAText)}</strong></div>` : ""}
                </div>`
              : ""
          }
          <div class="spotlight-team-players">
            ${membersHtml || '<p class="muted">Brak graczy w drużynie</p>'}
          </div>
          <div>
            <div class="muted" style="margin-bottom:8px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;font-size:0.74rem">Koła Ratunkowe</div>
            <div class="spotlight-lifelines-row">${lifelinesHtml}</div>
          </div>
        </div>
      `;
      window.TurniejNet?.attachStreamsToDOM();
    }
  }

  function renderAll() {
    applyThemeColors();
    applyFocusMode();
    renderHeader();
    renderScoreboardBar();
    renderPlayersDocks();
    renderSpotlight();
    renderLobby();
    renderBingo();
    renderFourClues();
    renderAuction();
    renderNumbersGame();
  }

  // -------------------- INICJALIZACJA SIECI --------------------
  if (window.TurniejNet) {
    window.TurniejNet.init({
      getPublicState: buildPublicState,
      getTeamsMeta: () => state.config.teams.map((t) => ({ name: t.name, icon: t.icon, color: t.color })),
      onToast: (m, c) => toast(m, c),
      onMicLevel: (pct) => {
        const meter = $("#gate-mic-meter");
        if (meter) meter.style.width = `${pct}%`;
      },
      onRoomProbeInfo: (info) => {
        gateRoomProbeInfo = info;
        renderGateTeamCards();
      },
      onJoinRejected: (reason) => {
        toast(`❌ ${reason}`, "#ef4444");
        showEntryGate("player", $("#gate-room-code")?.value || "");
      },
      onRosterSync: (peers) => {
        // Pokój online: pokazujemy WYŁĄCZNIE żywych, połączonych graczy (maks. 2 na drużynę)!
        for (let tIdx = 0; tIdx < 2; tIdx++) {
          const teamPeers = peers
            .filter((p) => p.teamIdx === tIdx)
            .sort((a, b) => a.playerIdx - b.playerIdx)
            .slice(0, 2);
          state.config.teams[tIdx].players = teamPeers.map((p) => ({
            name: p.name,
            role: p.isCaptain ? "👑 Kapitan" : "Zawodnik",
            avatar: p.avatar || ""
          }));
        }
        saveState(true);
        renderPlayersDocks();
        renderLobby();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      },
      onTeamImageUpdate: (teamIdx, dataUrl) => {
        const team = state.config.teams[teamIdx];
        if (!team) return;
        team.image = dataUrl;
        saveState();
        renderScoreboardBar();
        renderPlayersDocks();
        renderLobby();
        toast(`🖼️ Kapitan ustawił obraz drużyny ${team.name}!`, team.color);
      },
      onStatusChange: () => {
        updateNetworkButtonStatus();
        updateGateMediaButtons();
        renderScoreboardBar();
        renderPlayersDocks();
        renderLobby();
        if (!$("#network-modal").classList.contains("hidden")) renderNetworkModal();
      },
      onBuzzerUpdate: (_bState, isNewFirst) => renderBuzzerBar(Boolean(isNewFirst)),
      onModerationUpdate: () => renderPlayersDocks(),
      onSuggestionUpdate: () => {
        renderPlayersDocks();
        renderLobby();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        if (state.runtime.view === "bingo") renderBingo();
        if (state.runtime.view === "clues") renderFourClues();
        if (state.runtime.view === "auction") renderAuction();
        if (state.runtime.view === "numbers") renderNumbersGame();
      },
      onRemoteSplash: ({ teamIdx, delta, reason }) => showScoreSplash(teamIdx, delta, reason, false),
      onStateSync: (pubState) => {
        state = pubState;
        applyThemeColors();
        applyFocusMode();
        renderHeader();
        renderScoreboardBar();
        switchView(state.runtime.view || "lobby", true);
        renderSpotlight();
        syncToolsFromState();
        if (state.runtime.bingoActiveKey) {
          openBingoModal(state.runtime.bingoActiveKey, true);
        } else if (!$("#bingo-modal").classList.contains("hidden")) {
          $("#bingo-modal").classList.add("hidden");
        }
      }
    });
  }

  // -------------------- EKRAN WEJŚCIOWY (CZYSTY WYBÓR DRUŻYNY + PROBE + HASŁO CATCODE) --------------------
  function renderGateTeamCards() {
    const wrap = $("#gate-team-cards");
    if (!wrap) return;
    const teamsInfo = gateRoomProbeInfo?.teams || state.config.teams.map((t, i) => ({
      idx: i,
      name: t.name,
      icon: t.icon,
      color: t.color,
      count: 0,
      max: 2,
      hasCaptain: false,
      players: []
    }));

    // Jeśli wybrana drużyna jest pełna, automatycznie przełącz na wolną!
    if (teamsInfo[selectedGateTeamIdx]?.count >= 2 && teamsInfo[1 - selectedGateTeamIdx]?.count < 2) {
      selectedGateTeamIdx = 1 - selectedGateTeamIdx;
    }

    wrap.innerHTML = teamsInfo
      .map((t) => {
        const isFull = t.count >= (t.max || 2);
        const isSel = selectedGateTeamIdx === t.idx;
        return `
          <button type="button" class="gate-team-card ${isSel ? "selected" : ""}" style="--tc:${esc(t.color)}" data-select-gate-team="${t.idx}" ${isFull ? "disabled" : ""}>
            <span style="font-size:1.45rem">${esc(t.icon || "⭐")}</span>
            <span class="gtc-name">${esc(t.name)}</span>
            <span class="gtc-meta">${isFull ? "PEŁNA (2/2)" : `${t.count} / 2 graczy`} ${t.hasCaptain ? "• 👑" : ""}</span>
          </button>
        `;
      })
      .join("");

    // Blokada opcji Kapitana jeśli w wybranej drużynie już jest Kapitan!
    const selTeam = teamsInfo[selectedGateTeamIdx];
    const capChk = $("#gate-is-captain");
    const capChip = $("#gate-captain-chip");
    const capLbl = $("#gate-captain-label");
    if (capChk && capChip && capLbl) {
      const capTaken = Boolean(selTeam?.hasCaptain);
      capChk.disabled = capTaken;
      if (capTaken) {
        capChk.checked = false;
        $("#gate-team-logo-row")?.classList.add("hidden");
      }
      capChip.classList.toggle("is-disabled", capTaken);
      capLbl.textContent = capTaken ? "👑 Kapitan już wybrany" : "👑 Kapitan drużyny";
    }
  }

  function populateEntryGate() {
    $("#gate-title").textContent = state.config.meta.title || "TURNIEJ WIEDZY";
    renderGateTeamCards();
    updateGateMediaButtons();
  }

  function updateGateMediaButtons() {
    const camBtn = $("#btn-gate-cam");
    const micBtn = $("#btn-gate-mic");
    const avBtn = $("#btn-gate-av");
    const camOn = Boolean(window.TurniejNet?.isCamEnabled());
    const micOn = Boolean(window.TurniejNet?.isMicEnabled());
    if (camBtn) {
      camBtn.textContent = camOn ? "📷 Kamera WŁ." : "📷 Kamera";
      camBtn.classList.toggle("btn-success", camOn);
      camBtn.classList.toggle("btn-secondary", !camOn);
    }
    if (micBtn) {
      micBtn.textContent = micOn ? "🎙️ Mikrofon WŁ." : "🎙️ Mikrofon";
      micBtn.classList.toggle("btn-success", micOn);
      micBtn.classList.toggle("btn-secondary", !micOn);
    }
    if (avBtn) {
      avBtn.classList.toggle("btn-success", camOn && micOn);
      avBtn.classList.toggle("btn-primary", !(camOn && micOn));
    }
  }

  function showEntryGate(tab = "player", prefillRoom = "") {
    gateRoomProbeInfo = null;
    populateEntryGate();
    if (prefillRoom) {
      const codeInp = $("#gate-room-code");
      if (codeInp) codeInp.value = prefillRoom.toUpperCase();
      window.TurniejNet?.probeRoom(prefillRoom);
    }
    switchGateTab(tab);
    $("#entry-gate").classList.remove("hidden");
    document.body.classList.add("role-locked");
  }

  function toggleHostPreviewMode(forceVal = null) {
    if (!window.TurniejNet?.isHost()) return;
    hostPreviewMode = forceVal !== null ? Boolean(forceVal) : !hostPreviewMode;
    document.body.classList.toggle("host-preview-mode", hostPreviewMode);
    SoundFX.click();
    if (hostPreviewMode) toast("👁️ Tryb Prezentacji (Widok Gracza) — naciśnij P, aby wrócić!", "#00e5ff");
  }

  function switchGateTab(tab) {
    $$("[data-gate-tab]").forEach((b) => b.classList.toggle("active", b.dataset.gateTab === tab));
    $("#gate-panel-player").classList.toggle("hidden", tab !== "player");
    $("#gate-panel-host").classList.toggle("hidden", tab !== "host");
    $("#gate-host-error").classList.add("hidden");
    if (tab === "host") setTimeout(() => $("#gate-host-password")?.focus(), 40);
  }

  function attemptHostLogin() {
    const inp = $("#gate-host-password");
    const val = (inp?.value || "").trim();
    if (val !== HOST_PASSWORD) {
      $("#gate-host-error").classList.remove("hidden");
      SoundFX.wrong();
      return;
    }
    sessionStorage.setItem(HOST_AUTH_SESSION_KEY, HOST_PASSWORD);
    if (inp) inp.value = "";
    $("#gate-host-error").classList.add("hidden");
    $("#entry-gate").classList.add("hidden");
    window.TurniejNet?.unlockHostRole();
    state = loadState();
    renderAll();
    switchView(state.runtime.view || "lobby", true);
    SoundFX.correct();
    toast("🔓 Odblokowano Panel Gospodarza!", "#10b981");
  }

  // -------------------- GLOBALNY DELEGAT KLIKNIĘĆ --------------------
  document.addEventListener("click", async (e) => {
    const target = e.target.closest(
      "button, [data-bingo-cell], [data-clue-reveal], [data-auction-pick-cat], [data-num-tile], [data-toggle-lifeline], [data-zoom-media], [data-goto]"
    );
    if (!target) return;

    // Nawigacja (tylko Host może zmieniać widoki w trakcie meczu sieciowego)
    if (target.matches(".nav-btn")) {
      if (!window.TurniejNet?.isHost()) {
        toast("Widokiem steruje Gospodarz!", "#fbbf24");
        return;
      }
      SoundFX.nav();
      switchView(target.dataset.view);
      return;
    }
    if (target.dataset.goto) {
      if (!window.TurniejNet?.isHost()) return;
      SoundFX.click();
      switchView(target.dataset.goto);
      return;
    }
    if (target.dataset.close) {
      if (target.dataset.close === "bingo-modal") {
        closeBingoModal();
        return;
      }
      const modal = $(`#${target.dataset.close}`);
      if (modal) {
        stopAllActiveMedia(modal);
        modal.classList.add("hidden");
      }
      return;
    }

    // Entry Gate akcje
    if (target.dataset.gateTab) {
      switchGateTab(target.dataset.gateTab);
      return;
    }
    if (target.id === "btn-gate-cam") {
      await window.TurniejNet?.toggleCamera();
      updateGateMediaButtons();
      return;
    }
    if (target.id === "btn-gate-mic") {
      await window.TurniejNet?.toggleMic();
      updateGateMediaButtons();
      return;
    }
    if (target.id === "btn-gate-av") {
      await window.TurniejNet?.toggleCameraAndMic();
      updateGateMediaButtons();
      return;
    }
    if (target.id === "btn-edit-rules-inline") {
      $("#inline-rules-textarea").value = state.config.meta.rules.join("\n");
      $("#inline-rules-editor").classList.toggle("hidden");
      return;
    }
    if (target.id === "btn-cancel-rules-inline") {
      $("#inline-rules-editor").classList.add("hidden");
      return;
    }
    if (target.id === "btn-save-rules-inline") {
      state.config.meta.rules = $("#inline-rules-textarea").value.split("\n").map((s) => s.trim()).filter(Boolean);
      $("#inline-rules-editor").classList.add("hidden");
      saveState();
      renderLobby();
      toast("💾 Regulamin zaktualizowany!", "#10b981");
      return;
    }
    if (target.dataset.modMute) {
      window.TurniejNet?.toggleHostModeration(target.dataset.modMute, "mute");
      return;
    }
    if (target.dataset.modCam) {
      window.TurniejNet?.toggleHostModeration(target.dataset.modCam, "cam");
      return;
    }
    if (target.dataset.dockBuzzer !== undefined) {
      window.TurniejNet?.pressBuzzer(Number(target.dataset.dockBuzzer));
      return;
    }
    if (target.id === "btn-close-tools") {
      closeToolsModal();
      return;
    }
    if (target.id === "btn-gate-host-login") {
      attemptHostLogin();
      return;
    }
    if (target.dataset.selectGateTeam !== undefined) {
      selectedGateTeamIdx = Number(target.dataset.selectGateTeam);
      SoundFX.click();
      renderGateTeamCards();
      return;
    }
    if (target.dataset.movePlayer) {
      window.TurniejNet?.hostMovePlayerToOtherTeam(target.dataset.movePlayer);
      return;
    }
    if (target.dataset.toggleCap) {
      window.TurniejNet?.hostTogglePlayerCaptain(target.dataset.toggleCap);
      return;
    }
    if (target.dataset.spotlightTeam !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const tIdx = Number(target.dataset.spotlightTeam);
      state.runtime.spotlight = { kind: "team", teamIdx: tIdx };
      SoundFX.spotlight();
      saveState();
      renderSpotlight();
      return;
    }
    if (target.id === "btn-host-preview" || target.id === "btn-exit-preview") {
      toggleHostPreviewMode();
      return;
    }
    if (target.id === "btn-open-hotkeys") {
      $("#hotkeys-modal").classList.remove("hidden");
      return;
    }
    if (target.id === "btn-gate-join") {
      const code = ($("#gate-room-code")?.value || "").trim().toUpperCase();
      const nick = ($("#gate-player-name")?.value || "").trim();
      const teamIdx = selectedGateTeamIdx;
      const isCaptain = Boolean($("#gate-is-captain")?.checked && !$("#gate-is-captain")?.disabled);
      if (!code) return toast("Wpisz kod pokoju od Gospodarza!", "#ef4444");
      if (!nick) return toast("Wpisz swój nick przed dołączeniem!", "#ef4444");

      const ok = window.TurniejNet?.joinRoom({
        code,
        teamIdx,
        name: nick,
        isCaptain,
        avatar: pendingGateAvatar,
        pendingTeamImage: isCaptain ? pendingGateTeamImage : ""
      });
      if (ok) {
        $("#entry-gate").classList.add("hidden");
        SoundFX.join();
      }
      return;
    }

    // Powiększenia (Spotlight Gospodarza / Gracza / Kafelka + Focus Mode planszy)
    if (target.id === "btn-spotlight-host") {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.spotlight = { kind: "host" };
      SoundFX.spotlight();
      saveState();
      renderSpotlight();
      return;
    }
    if (target.dataset.spotlightPlayer) {
      if (!window.TurniejNet?.isHost()) return;
      const [teamIdx, playerIdx] = target.dataset.spotlightPlayer.split(":").map(Number);
      state.runtime.spotlight = { kind: "player", teamIdx, playerIdx };
      SoundFX.flip();
      saveState();
      renderSpotlight();
      return;
    }
    if (target.dataset.spotlightClue !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.spotlight = { kind: "clue", clueIdx: Number(target.dataset.spotlightClue) };
      SoundFX.flip();
      saveState();
      renderSpotlight();
      return;
    }
    if (target.id === "btn-close-spotlight") {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.spotlight = null;
      saveState();
      renderSpotlight();
      return;
    }
    if (target.dataset.toggleFocus) {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.focusMode = !state.runtime.focusMode;
      SoundFX.click();
      saveState();
      applyFocusMode();
      return;
    }
    if (target.id === "btn-exit-focus") {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.focusMode = false;
      saveState();
      applyFocusMode();
      return;
    }
    if (target.dataset.clearTeamLogo !== undefined) {
      state.config.teams[Number(target.dataset.clearTeamLogo)].image = "";
      saveState();
      renderAll();
      renderEditor();
      return;
    }

    // Kamerka / Mikrofon / Razem (Host i Gracz)
    if (target.id === "btn-host-cam" || target.id === "btn-net-cam" || target.id === "btn-player-cam") {
      await window.TurniejNet?.toggleCamera();
      return;
    }
    if (target.id === "btn-host-mic" || target.id === "btn-net-mic" || target.id === "btn-player-mic") {
      await window.TurniejNet?.toggleMic();
      return;
    }
    if (target.id === "btn-host-av" || target.id === "btn-net-av" || target.id === "btn-player-av") {
      await window.TurniejNet?.toggleCameraAndMic();
      return;
    }

    // Buzzer
    if (target.id === "btn-clues-buzz" || target.id === "btn-player-quick-buzz") {
      window.TurniejNet?.pressBuzzer();
      return;
    }
    if (target.id === "btn-buzzer-reset" || target.id === "btn-global-buzzer-reset") {
      SoundFX.click();
      window.TurniejNet?.resetBuzzer();
      return;
    }
    if (target.id === "btn-buzzer-lock") {
      SoundFX.click();
      window.TurniejNet?.toggleBuzzerLock();
      return;
    }

    // Sugestie Kapitana — czyszczenie przez Hosta lub sugestia licytacji
    if (target.id === "btn-clear-suggestions") {
      window.TurniejNet?.clearSuggestions();
      return;
    }
    if (target.dataset.capBid) {
      window.TurniejNet?.sendCaptainSuggestion("auction-bid", target.dataset.capBid, `Licytacja: ${target.dataset.capBid}`);
      return;
    }

    // Modal Sieciowy (🌐 Online — tylko Host)
    if (target.dataset.netTab) {
      if (target.dataset.netTab === "host" && !window.TurniejNet?.isHost()) return;
      netModalTab = target.dataset.netTab;
      renderNetworkModal();
      return;
    }
    if (target.id === "btn-start-host-room") {
      window.TurniejNet?.startHostRoom();
      renderNetworkModal();
      return;
    }
    if (target.id === "btn-stop-room") {
      window.TurniejNet?.stopNetwork(false);
      renderNetworkModal();
      toast("Pokój online zamknięty.");
      return;
    }
    if (target.id === "btn-host-logout") {
      sessionStorage.removeItem(HOST_AUTH_SESSION_KEY);
      window.TurniejNet?.stopNetwork(true);
      $("#network-modal").classList.add("hidden");
      showEntryGate("host");
      toast("🔒 Wylogowano Gospodarza.");
      return;
    }
    if (target.id === "btn-player-leave" || target.id === "btn-leave-room-modal") {
      const lastCode = window.TurniejNet?.getRoomCode() || "";
      window.TurniejNet?.stopNetwork(true);
      showEntryGate("player", lastCode);
      toast("Rozłączono — możesz zmienić nick/kamerkę i dołączyć ponownie.");
      return;
    }
    if (target.id === "btn-copy-invite") {
      const inp = $("#net-invite-input");
      if (inp) {
        navigator.clipboard?.writeText(inp.value).catch(() => {});
        toast("📋 Skopiowano link zaproszenia!", "#10b981");
      }
      return;
    }
    if (target.id === "btn-net-remote-audio") {
      window.TurniejNet?.toggleRemoteAudio();
      renderNetworkModal();
      return;
    }
    if (target.id === "btn-join-room-submit") {
      const code = $("#join-room-code")?.value || "";
      const teamIdx = Number($("#join-team-idx")?.value || 0);
      const playerIdx = Number($("#join-player-idx")?.value || 0);
      const customName = $("#join-player-name")?.value?.trim();
      const defaultName = state.config.teams[teamIdx]?.players[playerIdx]?.name || `Gracz ${playerIdx + 1}`;
      const isCaptain = Boolean($("#join-is-captain")?.checked);
      window.TurniejNet?.joinRoom({ code, teamIdx, playerIdx, name: customName || defaultName, isCaptain });
      $("#network-modal").classList.add("hidden");
      return;
    }

    // Koła ratunkowe (Host aktywuje, Kapitan sugeruje!)
    if (target.dataset.toggleLifeline) {
      const [tIdx, lIdx] = target.dataset.toggleLifeline.split(":").map(Number);
      const team = state.config.teams[tIdx];
      const ll = team?.lifelines[lIdx];
      if (!ll) return;
      if (!window.TurniejNet?.isHost()) {
        if (window.TurniejNet?.isCaptain() && window.TurniejNet.getMySlot().teamIdx === tIdx && !ll.used) {
          window.TurniejNet.sendCaptainSuggestion("lifeline", ll.id, `Koło: ${ll.icon} ${ll.name}`);
        }
        return;
      }
      ll.used = !ll.used;
      saveState();
      renderPlayersDocks();
      renderLobby();
      if (ll.used) {
        SoundFX.lifeline();
        confetti.burst(45, [team.color, "#fbbf24"]);
        toast(`${team.icon} ${team.name}: ${ll.icon} ${ll.name}`, team.color);
      } else SoundFX.click();
      return;
    }

    // Szybkie punkty (Host only)
    if (target.dataset.scoreDelta) {
      if (!window.TurniejNet?.isHost()) return;
      const [tIdx, delta] = target.dataset.scoreDelta.split(":").map(Number);
      SoundFX.click();
      changeTeamScore(tIdx, delta, "", false);
      return;
    }
    if (target.dataset.scoreCustom !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const tIdx = Number(target.dataset.scoreCustom);
      const val = prompt(`Dodaj lub odejmij pkt dla ${state.config.teams[tIdx].name}:`, "10");
      if (val !== null && val.trim() !== "" && !isNaN(Number(val))) changeTeamScore(tIdx, Number(val), "KOREKTA HOSTA", true);
      return;
    }

    // BINGO: Host otwiera pytanie, Kapitan wysyła sugestię pola!
    if (target.dataset.bingoCell) {
      const key = target.dataset.bingoCell;
      if (!window.TurniejNet?.isHost()) {
        if (window.TurniejNet?.isCaptain()) {
          const [r, c] = key.split("-").map(Number);
          const cat = state.config.bingo.categories[c] || "Kat";
          const pts = state.config.bingo.pointTiers[r] ?? 5;
          window.TurniejNet.sendCaptainSuggestion("bingo", key, `${cat} — ${pts} PKT`);
        }
        return;
      }
      openBingoModal(key);
      return;
    }

    // BINGO MODAL rozstrzygnięcie
    if (target.dataset.bmResolve) {
      if (!window.TurniejNet?.isHost()) return;
      const [tIdxStr, outcome] = target.dataset.bmResolve.split(":");
      const tIdx = Number(tIdxStr);
      const teamId = tIdx === 0 ? "team1" : "team2";
      const [r] = activeBingoCellKey.split("-").map(Number);
      const cell = state.config.bingo.cells[activeBingoCellKey] || {};
      const basePts = cell.isFree ? 20 : Number(state.config.bingo.pointTiers[r] ?? 5);
      const pts = basePts * ($("#bm-double-pts").checked ? 2 : 1);
      const curOwner = state.runtime.bingoOwners[activeBingoCellKey];

      if (outcome === "win") {
        state.runtime.bingoOwners[activeBingoCellKey] = teamId;
        SoundFX.correct();
        confetti.burst(55, [state.config.teams[tIdx].color, "#fbbf24"]);
        changeTeamScore(tIdx, pts, "BINGO", true);
        checkAndCelebrateNewBingo();
      } else {
        if (curOwner !== "team1" && curOwner !== "team2") state.runtime.bingoOwners[activeBingoCellKey] = "missed";
        SoundFX.wrong();
        changeTeamScore(tIdx, -pts, "BINGO — BŁĄD", true);
      }
      window.TurniejNet?.clearSuggestions();
      closeBingoModal();
      renderBingo();
      return;
    }

    // 4 MATERIAŁY (Host odsłania, Kapitan podświetla sugerowaną podpowiedź!)
    if (target.dataset.clueReveal !== undefined) {
      const idx = Number(target.dataset.clueReveal);
      if (!window.TurniejNet?.isHost()) {
        if (window.TurniejNet?.isCaptain()) {
          window.TurniejNet.sendCaptainSuggestion("clues", String(idx), `Podpowiedź #${idx + 1}`);
        }
        return;
      }
      state.runtime.cluesRevealed[idx] = true;
      SoundFX.clueUnblur();
      saveState();
      renderFourClues();
      return;
    }
    if (target.dataset.clueHide !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      stopAllActiveMedia($("#view-clues"));
      state.runtime.cluesRevealed[Number(target.dataset.clueHide)] = false;
      SoundFX.click();
      saveState();
      renderFourClues();
      return;
    }
    if (target.dataset.cluesAward) {
      if (!window.TurniejNet?.isHost()) return;
      const [tIdx, pts] = target.dataset.cluesAward.split(":").map(Number);
      if (pts > 0) {
        SoundFX.correct();
        confetti.burst(55, [state.config.teams[tIdx].color, "#fbbf24"]);
      } else SoundFX.wrong();
      changeTeamScore(tIdx, pts, "4 MATERIAŁY", true);
      return;
    }

    // Lightbox
    if (target.dataset.zoomMedia) {
      openMediaLightbox(target.dataset.zoomMedia, target.dataset.zoomSrc, target.dataset.zoomTitle || "Podgląd");
      return;
    }

    // LICYTACJA
    if (target.dataset.placeBid) {
      if (!window.TurniejNet?.isHost()) return;
      const [idxStr, action, amtStr] = target.dataset.placeBid.split(":");
      const idx = Number(idxStr);
      const maxBudget = getTeamAuctionMax(idx);
      let nextBid = state.runtime.auctionBid;
      if (action === "add") nextBid += Number(amtStr);
      else if (action === "allin") nextBid = maxBudget;
      else if (action === "custom") nextBid = Number($(`#custom-bid-input-${idx}`)?.value || 0);
      if (nextBid <= state.runtime.auctionBid) return toast("Oferta musi być wyższa!", "#ef4444");
      if (nextBid > maxBudget) return toast(`Maksymalny budżet to ${maxBudget} pkt!`, "#ef4444");
      state.runtime.auctionBid = nextBid;
      state.runtime.auctionLeaderIdx = idx;
      SoundFX.bid();
      resetAuctionTimer();
      saveState();
      renderAuction();
      return;
    }

    if (target.dataset.auctionPickCat) {
      const catId = target.dataset.auctionPickCat;
      if (!window.TurniejNet?.isHost()) {
        if (window.TurniejNet?.isCaptain()) {
          const cat = state.config.auction.categories.find((c) => c.id === catId);
          if (cat) window.TurniejNet.sendCaptainSuggestion("auction-cat", catId, `${cat.icon} ${cat.name}`);
        }
        return;
      }
      window.TurniejNet?.clearSuggestions();
      selectAuctionCategory(catId);
      return;
    }

    if (target.dataset.auctionResolve) {
      if (!window.TurniejNet?.isHost()) return;
      const action = target.dataset.auctionResolve;
      if (action === "back-pick") {
        state.runtime.auctionStage = "pick";
        saveState();
        renderAuction();
        return;
      }
      const idx = state.runtime.auctionLeaderIdx;
      const bid = state.runtime.auctionBid;
      const catId = state.runtime.auctionActiveCatId;
      const isCorrect = action === "correct";
      state.runtime.auctionDone[catId] = { winnerIdx: idx, bid, correct: isCorrect };
      if (isCorrect) {
        SoundFX.correct();
        confetti.burst(85, [state.config.teams[idx].color, "#fbbf24"]);
        changeTeamScore(idx, bid, "LICYTACJA", true);
      } else {
        SoundFX.wrong();
        changeTeamScore(idx, -bid, "LICYTACJA — BŁĄD", true);
      }
      state.runtime.auctionStage = "bidding";
      state.runtime.auctionBid = 0;
      state.runtime.auctionLeaderIdx = null;
      state.runtime.auctionActiveCatId = null;
      state.runtime.auctionAnswerShown = false;
      resetAuctionTimer();
      saveState();
      renderAuction();
      return;
    }

    // NUMERKI
    if (target.dataset.numPhase) {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.numbersPhase = target.dataset.numPhase;
      numbersTradeFirstId = null;
      SoundFX.click();
      saveState();
      renderNumbersGame();
      return;
    }
    if (target.dataset.turn !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.numbersTurnIdx = Number(target.dataset.turn);
      SoundFX.click();
      saveState();
      renderNumbersGame();
      return;
    }
    if (target.dataset.numTile !== undefined) {
      handleNumberTileClick(Number(target.dataset.numTile));
      return;
    }

    // TOOLS (ZSYNCHRONIZOWANE NA ŻYWO DLA GRACZY!)
    if (target.dataset.toolTab) {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      ts.tab = target.dataset.toolTab;
      activeToolTab = ts.tab;
      renderToolsModal();
      saveState();
      return;
    }
    if (target.id === "btn-tool-flip-coin") {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      const coin = $("#tool-coin-visual");
      const txt = $("#tool-coin-text");
      coin.classList.remove("spinning");
      void coin.offsetWidth;
      coin.classList.add("spinning");
      SoundFX.coin();
      ts.coinText = "...";
      txt.textContent = "...";
      saveState();
      setTimeout(() => {
        const res = Math.random() < 0.5 ? "ORZEŁ 🦅" : "RESZKA 👑";
        ts.coinText = res;
        const el = $("#tool-coin-text");
        if (el) el.textContent = res;
        SoundFX.correct();
        saveState();
      }, 720);
      return;
    }
    if (target.dataset.rollDie) {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      const sides = Number(target.dataset.rollDie);
      const box = $("#tool-dice-result");
      box.classList.remove("rolling");
      void box.offsetWidth;
      box.classList.add("rolling");
      SoundFX.shuffle();
      let ticks = 8;
      const iv = setInterval(() => {
        const v = String(Math.floor(Math.random() * sides) + 1);
        ts.diceText = v;
        if ($("#tool-dice-result")) $("#tool-dice-result").textContent = v;
        ticks--;
        if (ticks <= 0) {
          clearInterval(iv);
          const finalV = `${Math.floor(Math.random() * sides) + 1}`;
          ts.diceText = finalV;
          if ($("#tool-dice-result")) $("#tool-dice-result").textContent = finalV;
          SoundFX.correct();
          saveState();
        }
      }, 55);
      return;
    }
    if (target.id === "btn-tool-roll-num") {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      const min = Number($("#tool-num-min").value || 1);
      const max = Number($("#tool-num-max").value || 100);
      const lo = Math.min(min, max);
      const hi = Math.max(min, max);
      SoundFX.shuffle();
      let ticks = 10;
      const iv = setInterval(() => {
        const v = String(Math.floor(Math.random() * (hi - lo + 1)) + lo);
        ts.numText = v;
        if ($("#tool-rand-num")) $("#tool-rand-num").textContent = v;
        ticks--;
        if (ticks <= 0) {
          clearInterval(iv);
          SoundFX.correct();
          saveState();
        }
      }, 55);
      return;
    }
    if (target.id === "btn-wheel-preset-teams") {
      toolWheelItems = state.config.teams.map((t) => `${t.icon} ${t.name}`);
      $("#tool-wheel-textarea").value = toolWheelItems.join("\n");
      return;
    }
    if (target.id === "btn-wheel-preset-players") {
      toolWheelItems = state.config.teams.flatMap((t) => t.players.map((p) => `${t.icon} ${p.name}`));
      $("#tool-wheel-textarea").value = toolWheelItems.join("\n");
      return;
    }
    if (target.id === "btn-wheel-preset-kpn") {
      toolWheelItems = ["🪨 Kamień", "📄 Papier", "✂️ Nożyce"];
      $("#tool-wheel-textarea").value = toolWheelItems.join("\n");
      return;
    }
    if (target.id === "btn-tool-spin-wheel") {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      const lines = $("#tool-wheel-textarea").value.split("\n").map((s) => s.trim()).filter(Boolean);
      if (!lines.length) return;
      toolWheelItems = lines;
      let ticks = 16;
      const iv = setInterval(() => {
        const cur = lines[Math.floor(Math.random() * lines.length)];
        ts.wheelText = cur;
        if ($("#tool-wheel-result")) $("#tool-wheel-result").textContent = cur;
        SoundFX.tick();
        ticks--;
        if (ticks <= 0) {
          clearInterval(iv);
          const win = `🎯 ${lines[Math.floor(Math.random() * lines.length)]}`;
          ts.wheelText = win;
          if ($("#tool-wheel-result")) $("#tool-wheel-result").textContent = win;
          SoundFX.jackpot();
          confetti.burst(65);
          saveState();
        }
      }, 80);
      return;
    }
    if (target.id === "btn-tool-draw-card") {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      const suits = [
        { s: "♥", name: "Kier (Czerwona)", red: true },
        { s: "♦", name: "Karo (Czerwona)", red: true },
        { s: "♠", name: "Pik (Czarna)", red: false },
        { s: "♣", name: "Trefl (Czarna)", red: false }
      ];
      const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
      const suit = suits[Math.floor(Math.random() * suits.length)];
      const rank = ranks[Math.floor(Math.random() * ranks.length)];
      ts.cardRank = rank;
      ts.cardSuit = suit.s;
      ts.cardRed = suit.red;
      ts.cardLabel = `${rank} ${suit.name}`;
      renderToolsModal();
      SoundFX.flip();
      saveState();
      return;
    }
    if (target.dataset.setToolTimer) {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      if (toolTimerHandle) clearInterval(toolTimerHandle);
      toolTimerHandle = null;
      toolTimerLeft = Number(target.dataset.setToolTimer);
      ts.timerLeft = toolTimerLeft;
      if ($("#tool-timer-display")) $("#tool-timer-display").textContent = `${toolTimerLeft}s`;
      saveState();
      return;
    }
    if (target.id === "btn-tool-timer-start") {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      if (toolTimerHandle) clearInterval(toolTimerHandle);
      if (toolTimerLeft <= 0) toolTimerLeft = 10;
      toolTimerHandle = setInterval(() => {
        toolTimerLeft--;
        ts.timerLeft = Math.max(0, toolTimerLeft);
        if ($("#tool-timer-display")) $("#tool-timer-display").textContent = `${ts.timerLeft}s`;
        saveState();
        if (toolTimerLeft > 0) SoundFX.tick();
        else {
          clearInterval(toolTimerHandle);
          toolTimerHandle = null;
          SoundFX.gavel();
          toast("⏱️ CZAS MINĄŁ!", "#ef4444");
        }
      }, 1000);
      return;
    }
    if (target.id === "btn-tool-timer-stop") {
      if (toolTimerHandle) clearInterval(toolTimerHandle);
      toolTimerHandle = null;
      return;
    }

    // EDYTOR
    if (target.dataset.edTab) {
      editorTab = target.dataset.edTab;
      renderEditor();
      return;
    }
    if (target.dataset.edSelectBingo) {
      editorSelectedBingoKey = target.dataset.edSelectBingo;
      renderEditor();
      return;
    }
    if (target.dataset.edAddPlayer !== undefined) {
      const team = state.config.teams[Number(target.dataset.edAddPlayer)];
      if (team.players.length >= 2) {
        toast("Maksymalnie 2 graczy w jednej drużynie!", "#fbbf24");
        return;
      }
      team.players.push({ name: `Gracz ${team.players.length + 1}`, role: "Zawodnik", avatar: "" });
      saveState();
      renderAll();
      renderEditor();
      return;
    }
    if (target.dataset.edDelPlayer) {
      const [tIdx, pIdx] = target.dataset.edDelPlayer.split(":").map(Number);
      state.config.teams[tIdx].players.splice(pIdx, 1);
      saveState();
      renderAll();
      renderEditor();
      return;
    }
    if (target.dataset.edAddLifeline !== undefined) {
      state.config.teams[Number(target.dataset.edAddLifeline)].lifelines.push({ id: `ll_${Date.now()}`, name: "Nowe Koło", icon: "🌟", desc: "Opis...", used: false });
      saveState();
      renderAll();
      renderEditor();
      return;
    }
    if (target.dataset.edDelLifeline) {
      const [tIdx, lIdx] = target.dataset.edDelLifeline.split(":").map(Number);
      state.config.teams[tIdx].lifelines.splice(lIdx, 1);
      saveState();
      renderAll();
      renderEditor();
      return;
    }
    if (target.id === "ed-add-clue-round") {
      const n = state.config.fourClues.rounds.length + 1;
      state.config.fourClues.rounds.push({
        id: `fc_${Date.now()}`,
        title: `Runda ${n}`,
        answer: "Odpowiedź...",
        clues: [
          { label: "Podpowiedź #1", type: "text", content: "", mediaUrl: "" },
          { label: "Podpowiedź #2", type: "text", content: "", mediaUrl: "" },
          { label: "Podpowiedź #3", type: "text", content: "", mediaUrl: "" },
          { label: "Podpowiedź #4", type: "text", content: "", mediaUrl: "" }
        ]
      });
      saveState();
      renderFourClues();
      renderEditor();
      return;
    }
    if (target.dataset.edDelClueRound !== undefined) {
      state.config.fourClues.rounds.splice(Number(target.dataset.edDelClueRound), 1);
      saveState();
      renderFourClues();
      renderEditor();
      return;
    }
    if (target.id === "ed-add-auction-cat") {
      state.config.auction.categories.push({ id: `cat_${Date.now()}`, name: "Nowa Kategoria", icon: "🎯", question: "Pytanie...", answer: "Odpowiedź..." });
      saveState();
      renderAuction();
      renderEditor();
      return;
    }
    if (target.dataset.edDelAuction !== undefined) {
      state.config.auction.categories.splice(Number(target.dataset.edDelAuction), 1);
      saveState();
      renderAuction();
      renderEditor();
      return;
    }
    if (target.id === "ed-add-num-tile") {
      const maxId = state.config.numbersGame.tiles.reduce((m, t) => Math.max(m, t.id), 0);
      const newTile = { id: maxId + 1, type: "points", value: 20, label: "+20 PKT", desc: "Bonus!", icon: "⭐" };
      state.config.numbersGame.tiles.push(newTile);
      state.runtime.numbersOrder.push(newTile.id);
      saveState();
      renderNumbersGame();
      renderEditor();
      return;
    }
    if (target.dataset.edDelNum !== undefined) {
      const removed = state.config.numbersGame.tiles.splice(Number(target.dataset.edDelNum), 1)[0];
      if (removed) {
        state.runtime.numbersOrder = state.runtime.numbersOrder.filter((id) => id !== removed.id);
        delete state.runtime.numbersRevealed[removed.id];
        delete state.runtime.numbersClaims[removed.id];
      }
      saveState();
      renderNumbersGame();
      renderEditor();
      return;
    }
    if (target.id === "btn-export-json") {
      const blob = new Blob([JSON.stringify(state.config, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "turniej-konfiguracja.json";
      a.click();
      return;
    }
    if (target.id === "btn-export-datajs") {
      const content = `// Wygenerowano z Edytora Turnieju o Grach\nwindow.DEFAULT_TOURNAMENT_DATA = ${JSON.stringify(state.config, null, 2)};\n`;
      const blob = new Blob([content], { type: "application/javascript" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "data.js";
      a.click();
      return;
    }
    if (target.id === "btn-ed-reset-progress") return resetMatchProgress();
    if (target.id === "btn-ed-factory-reset") {
      if (confirm("Przywrócić WSZYSTKO do ustawień fabrycznych?")) {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem("turniej_o_grach_state_v1");
        state = loadState();
        renderAll();
        renderEditor();
      }
    }
  });

  // -------------------- INPUT / CHANGE --------------------
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (el.id === "gate-room-code") {
      const val = el.value.trim().toUpperCase();
      if (val.length >= 5) window.TurniejNet?.probeRoom(val);
      return;
    }
    // Suwaki głośności mikrofonu (Entry Gate / Player Dock / Host Online Modal)
    if (el.id === "gate-mic-gain" || el.id === "player-mic-gain" || el.id === "host-mic-gain") {
      const pct = window.TurniejNet?.setMicVolume(el.value) ?? Number(el.value);
      if ($("#gate-mic-gain-label")) $("#gate-mic-gain-label").textContent = `${pct}%`;
      if ($("#player-mic-gain-label")) $("#player-mic-gain-label").textContent = `${pct}%`;
      if ($("#host-mic-gain-label")) $("#host-mic-gain-label").textContent = `${pct}%`;
      return;
    }
    if (el.dataset.hostField) {
      if (!state.config.meta.host) state.config.meta.host = { name: "Gospodarz", icon: "🎙️", avatar: "" };
      state.config.meta.host[el.dataset.hostField] = el.value;
      saveState();
      renderScoreboardBar();
    } else if (el.dataset.bind) {
      const [sect, key] = el.dataset.bind.split(".");
      state.config[sect][key] = el.value;
      saveState();
      renderHeader();
      if (sect === "numbersGame") renderNumbersGame();
    } else if (el.id === "ed-rules-textarea") {
      state.config.meta.rules = el.value.split("\n").map((s) => s.trim()).filter(Boolean);
      saveState();
      renderLobby();
    } else if (el.dataset.teamField) {
      const [tIdx, field] = el.dataset.teamField.split(":");
      state.config.teams[Number(tIdx)][field] = field === "score" ? Number(el.value || 0) : el.value;
      saveState();
      renderAll();
    } else if (el.dataset.playerField) {
      const [tIdx, pIdx, field] = el.dataset.playerField.split(":");
      state.config.teams[Number(tIdx)].players[Number(pIdx)][field] = el.value;
      saveState();
      renderPlayersDocks();
      renderLobby();
    } else if (el.dataset.lifelineField) {
      const [tIdx, lIdx, field] = el.dataset.lifelineField.split(":");
      state.config.teams[Number(tIdx)].lifelines[Number(lIdx)][field] = el.value;
      saveState();
      renderPlayersDocks();
      renderLobby();
    } else if (el.id === "ed-bingo-cats") {
      const arr = el.value.split(",").map((s) => s.trim());
      for (let i = 0; i < 7; i++) state.config.bingo.categories[i] = arr[i] || `Kat ${i + 1}`;
      saveState();
      renderBingo();
    } else if (el.id === "ed-bingo-bonus") {
      state.config.bingo.bingoLineBonus = Number(el.value || 0);
      saveState();
      renderBingo();
    } else if (el.dataset.edBingoCell) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "", mediaType: "none", mediaUrl: "" };
      state.config.bingo.cells[editorSelectedBingoKey][el.dataset.edBingoCell] = el.value;
      saveState();
      renderBingo();
    } else if (el.dataset.clueRoundField) {
      const [rIdx, field] = el.dataset.clueRoundField.split(":");
      state.config.fourClues.rounds[Number(rIdx)][field] = el.value;
      saveState();
      renderFourClues();
    } else if (el.dataset.clueItemField) {
      const [rIdx, cIdx, field] = el.dataset.clueItemField.split(":");
      state.config.fourClues.rounds[Number(rIdx)].clues[Number(cIdx)][field] = el.value;
      saveState();
      renderFourClues();
    } else if (el.id === "ed-auction-timer") {
      state.config.auction.timerSeconds = Math.max(3, Number(el.value || 10));
      saveState();
    } else if (el.id === "ed-auction-minbid") {
      state.config.auction.minBid = Math.max(1, Number(el.value || 5));
      saveState();
    } else if (el.id === "ed-auction-credit") {
      state.config.auction.baseCreditIfZero = Math.max(0, Number(el.value || 50));
      saveState();
    } else if (el.dataset.auctionField) {
      const [idx, field] = el.dataset.auctionField.split(":");
      state.config.auction.categories[Number(idx)][field] = el.value;
      saveState();
      renderAuction();
    } else if (el.dataset.numField) {
      const [idx, field] = el.dataset.numField.split(":");
      state.config.numbersGame.tiles[Number(idx)][field] = field === "value" ? Number(el.value || 0) : el.value;
      saveState();
      renderNumbersGame();
    }
  });

  document.addEventListener("change", async (e) => {
    const el = e.target;
    if (el.id === "bm-double-pts" || el.id === "bm-steal-mode") return renderBingoModalActions();
    if (el.id === "ed-auction-allow-credit") {
      state.config.auction.allowNegativeCredit = el.checked;
      saveState();
      return;
    }
    if (el.matches("[data-ed-bingo-free]")) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "" };
      state.config.bingo.cells[editorSelectedBingoKey].isFree = el.checked;
      saveState();
      renderBingo();
      renderEditor();
      return;
    }
    if (el.id === "gate-avatar-input" && el.files?.[0]) {
      try {
        pendingGateAvatar = await compressImageToDataUrl(el.files[0], 256);
        const prev = $("#gate-avatar-preview");
        if (prev) {
          prev.src = pendingGateAvatar;
          prev.classList.remove("hidden");
        }
        $("#gate-avatar-icon")?.classList.add("hidden");
        toast("🖼️ Wybrano swój avatar!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.id === "player-self-avatar-input" && el.files?.[0]) {
      try {
        const dataUrl = await compressImageToDataUrl(el.files[0], 256);
        window.TurniejNet?.sendMyAvatar(dataUrl);
        toast("🖼️ Zaktualizowano Twój avatar (widoczny dla wszystkich)!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.id === "gate-is-captain") {
      $("#gate-team-logo-row")?.classList.toggle("hidden", !el.checked);
      return;
    }
    if (el.id === "gate-team-logo-input" && el.files?.[0]) {
      try {
        pendingGateTeamImage = await compressImageToDataUrl(el.files[0], 256);
        const prev = $("#gate-team-logo-preview");
        if (prev) {
          prev.src = pendingGateTeamImage;
          prev.classList.remove("hidden");
        }
        toast("🖼️ Wybrano obraz drużyny!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.id === "captain-team-logo-input" && el.files?.[0]) {
      if (!window.TurniejNet?.isCaptain()) return;
      try {
        const dataUrl = await compressImageToDataUrl(el.files[0], 256);
        window.TurniejNet.sendTeamImage(dataUrl);
        toast("🖼️ Wysłano nowy obraz drużyny!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.dataset.uploadTeamLogo !== undefined && el.files?.[0]) {
      try {
        const tIdx = Number(el.dataset.uploadTeamLogo);
        state.config.teams[tIdx].image = await compressImageToDataUrl(el.files[0], 256);
        saveState();
        renderAll();
        renderEditor();
        toast("🖼️ Zapisano obraz drużyny!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.id === "upload-host-avatar" && el.files?.[0]) {
      try {
        if (!state.config.meta.host) state.config.meta.host = { name: "Gospodarz", icon: "🎙️", avatar: "" };
        state.config.meta.host.avatar = await compressImageToDataUrl(el.files[0], 256);
        saveState();
        renderScoreboardBar();
        toast("🖼️ Zapisano avatar Gospodarza (widoczny dla wszystkich)!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.dataset.uploadAvatar && el.files?.[0]) {
      try {
        const [tIdx, pIdx] = el.dataset.uploadAvatar.split(":").map(Number);
        state.config.teams[tIdx].players[pIdx].avatar = await compressImageToDataUrl(el.files[0], 256);
        saveState();
        renderPlayersDocks();
        renderLobby();
        toast("🖼️ Zapisano avatar gracza (widoczny dla wszystkich)!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.id === "ed-bingo-file-upload" && el.files?.[0]) {
      const file = el.files[0];
      const cell = state.config.bingo.cells[editorSelectedBingoKey] || {};
      cell.mediaUrl = await saveFileToIDB(file);
      if (file.type.startsWith("image/")) cell.mediaType = "image";
      else if (file.type.startsWith("video/")) cell.mediaType = "video";
      else if (file.type.startsWith("audio/")) cell.mediaType = "audio";
      state.config.bingo.cells[editorSelectedBingoKey] = cell;
      saveState();
      renderBingo();
      renderEditor();
      return;
    }
    if (el.dataset.uploadClueMedia && el.files?.[0]) {
      const [rIdx, cIdx] = el.dataset.uploadClueMedia.split(":").map(Number);
      const file = el.files[0];
      const clue = state.config.fourClues.rounds[rIdx].clues[cIdx];
      clue.mediaUrl = await saveFileToIDB(file);
      if (file.type.startsWith("image/")) clue.type = "image";
      else if (file.type.startsWith("video/")) clue.type = "video";
      else if (file.type.startsWith("audio/")) clue.type = "audio";
      saveState();
      renderFourClues();
      renderEditor();
      return;
    }
    if (el.id === "input-import-json" && el.files?.[0]) {
      try {
        const imported = JSON.parse(await el.files[0].text());
        if (!imported.teams || !imported.bingo) throw new Error("Zły plik JSON.");
        state.config = imported;
        state.runtime = buildFreshRuntime(state.config);
        saveState();
        renderAll();
        renderEditor();
        toast("✅ Zaimportowano!", "#10b981");
      } catch (err) {
        toast(`Błąd: ${err.message}`, "#ef4444");
      }
    }
  });

  // -------------------- PRZYCISKI DEDYKOWANE --------------------
  $("#brand-header").addEventListener("click", () => {
    if (window.TurniejNet?.isHost()) switchView("lobby");
  });
  $("#btn-open-network").addEventListener("click", () => openNetworkModal(window.TurniejNet?.isHost() ? "host" : "join"));
  $("#btn-open-tools").addEventListener("click", () => openToolsModal());
  $("#btn-toggle-hud").addEventListener("click", () => {
    state.runtime.docksVisible = !state.runtime.docksVisible;
    saveState(true);
    renderPlayersDocks();
  });
  $("#btn-sound").addEventListener("click", () => {
    const muted = SoundFX.toggleMute();
    $("#btn-sound").textContent = muted ? "🔇" : "🔊";
    if (!muted) SoundFX.click();
  });
  $("#btn-podium").addEventListener("click", openPodiumModal);
  $("#btn-more-confetti").addEventListener("click", () => {
    SoundFX.jackpot();
    confetti.burst(150);
  });
  $("#btn-open-editor").addEventListener("click", () => openEditor());
  $("#btn-reset-match").addEventListener("click", resetMatchProgress);

  // Bingo
  $("#btn-bingo-reset").addEventListener("click", () => {
    if (!confirm("Wyczyścić planszę Bingo?")) return;
    state.runtime.bingoOwners = {};
    state.runtime.bingoAwardedLines = [];
    saveState();
    renderBingo();
  });
  $("#bm-toggle-answer").addEventListener("click", () => {
    state.runtime.bingoAnswerShown = !state.runtime.bingoAnswerShown;
    $("#bm-answer-box").classList.toggle("hidden", !state.runtime.bingoAnswerShown);
    $("#bm-toggle-answer").textContent = state.runtime.bingoAnswerShown ? "🙈 Ukryj" : "👁️ Odpowiedź";
    SoundFX.click();
    saveState();
  });
  $("#bm-paint-t1").addEventListener("click", () => {
    state.runtime.bingoOwners[activeBingoCellKey] = "team1";
    checkAndCelebrateNewBingo();
    closeBingoModal();
    renderBingo();
  });
  $("#bm-paint-t2").addEventListener("click", () => {
    state.runtime.bingoOwners[activeBingoCellKey] = "team2";
    checkAndCelebrateNewBingo();
    closeBingoModal();
    renderBingo();
  });
  $("#bm-paint-missed").addEventListener("click", () => {
    state.runtime.bingoOwners[activeBingoCellKey] = "missed";
    SoundFX.click();
    closeBingoModal();
    renderBingo();
  });
  $("#bm-paint-none").addEventListener("click", () => {
    delete state.runtime.bingoOwners[activeBingoCellKey];
    closeBingoModal();
    renderBingo();
  });

  // 4 Materiały
  $("#btn-clues-prev").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRoundIndex--;
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesAnswerShown = false;
    window.TurniejNet?.resetBuzzer();
    SoundFX.click();
    saveState();
    renderFourClues();
  });
  $("#btn-clues-next").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRoundIndex++;
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesAnswerShown = false;
    window.TurniejNet?.resetBuzzer();
    SoundFX.flip();
    saveState();
    renderFourClues();
  });
  $("#btn-clues-hide-all").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesAnswerShown = false;
    SoundFX.click();
    saveState();
    renderFourClues();
  });
  $("#btn-clues-reveal-answer").addEventListener("click", () => {
    state.runtime.cluesAnswerShown = !state.runtime.cluesAnswerShown;
    SoundFX.click();
    saveState();
    renderFourClues();
  });

  // Licytacja
  $("#btn-auction-random").addEventListener("click", runAuctionRoulette);
  $("#btn-auction-reset").addEventListener("click", () => {
    if (!confirm("Odblokować wszystkie kategorie licytacji?")) return;
    stopAuctionTimer();
    state.runtime.auctionDone = {};
    state.runtime.auctionStage = "bidding";
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionActiveCatId = null;
    state.runtime.auctionAnswerShown = false;
    resetAuctionTimer();
    saveState();
    renderAuction();
  });
  $("#btn-timer-start").addEventListener("click", startAuctionTimer);
  $("#btn-timer-reset").addEventListener("click", resetAuctionTimer);
  $("#btn-auction-lock").addEventListener("click", lockAuctionToPick);
  $("#btn-auction-clear-bids").addEventListener("click", () => {
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    resetAuctionTimer();
    saveState();
    renderAuction();
  });
  $("#btn-auction-back-to-bid").addEventListener("click", () => {
    state.runtime.auctionStage = "bidding";
    resetAuctionTimer();
    saveState();
    renderAuction();
  });
  $("#btn-auction-show-answer").addEventListener("click", () => {
    state.runtime.auctionAnswerShown = !state.runtime.auctionAnswerShown;
    $("#auction-answer-box").classList.toggle("hidden", !state.runtime.auctionAnswerShown);
    $("#btn-auction-show-answer").textContent = state.runtime.auctionAnswerShown ? "🙈 Ukryj" : "👁️ Odpowiedź";
    SoundFX.click();
    saveState();
  });

  // Numerki
  $("#btn-numbers-peek").addEventListener("click", () => {
    state.runtime.numbersPeek = !state.runtime.numbersPeek;
    saveState(true);
    renderNumbersGame();
  });
  $("#btn-numbers-shuffle").addEventListener("click", animateNumbersShuffle);

  // Skróty klawiszowe
  document.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;

    // SPACJA dla połączonego gracza = BUZZER!
    if (e.code === "Space" && window.TurniejNet && !window.TurniejNet.isHost()) {
      e.preventDefault();
      window.TurniejNet.pressBuzzer();
      return;
    }

    if (e.key === "Escape") {
      if (state.runtime.spotlight && window.TurniejNet?.isHost()) {
        state.runtime.spotlight = null;
        saveState();
        renderSpotlight();
        return;
      }
      if (state.runtime.focusMode && window.TurniejNet?.isHost()) {
        state.runtime.focusMode = false;
        saveState();
        applyFocusMode();
        return;
      }
      if (state.runtime.toolsState?.open && window.TurniejNet?.isHost()) {
        closeToolsModal();
        return;
      }
      if (!$("#bingo-modal").classList.contains("hidden") && window.TurniejNet?.isHost()) {
        closeBingoModal();
        return;
      }
      $$(".modal-backdrop:not(.hidden)").forEach((m) => {
        if (m.id === "bingo-modal" && !window.TurniejNet?.isHost()) return;
        stopAllActiveMedia(m);
        m.classList.add("hidden");
      });
      return;
    }

    if (!window.TurniejNet?.isHost()) return;

    const k = e.key.toLowerCase();
    if (k === "p") {
      toggleHostPreviewMode();
      return;
    }
    if (k === "h" || e.key === "?") {
      $("#hotkeys-modal").classList.toggle("hidden");
      return;
    }
    if (k === "g") {
      state.runtime.spotlight = state.runtime.spotlight?.kind === "host" ? null : { kind: "host" };
      if (state.runtime.spotlight) SoundFX.spotlight();
      saveState();
      renderSpotlight();
      return;
    }
    if (k === "q" || k === "w") {
      const tIdx = k === "q" ? 0 : 1;
      const same = state.runtime.spotlight?.kind === "team" && state.runtime.spotlight?.teamIdx === tIdx;
      state.runtime.spotlight = same ? null : { kind: "team", teamIdx: tIdx };
      if (state.runtime.spotlight) SoundFX.spotlight();
      saveState();
      renderSpotlight();
      return;
    }
    if (k === "f") {
      state.runtime.focusMode = !state.runtime.focusMode;
      SoundFX.click();
      saveState();
      applyFocusMode();
      return;
    }
    if (k === "r") {
      SoundFX.click();
      window.TurniejNet.resetBuzzer();
      toast("🔄 Buzzer zresetowany (R)", "#fbbf24");
      return;
    }
    if (k === "a") {
      if (state.runtime.bingoActiveKey) {
        $("#bm-toggle-answer")?.click();
      } else if (state.runtime.view === "clues") {
        $("#btn-clues-reveal-answer")?.click();
      } else if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") {
        $("#btn-auction-show-answer")?.click();
      }
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      return;
    }
    if (k === "c") {
      window.TurniejNet.toggleCamera();
      return;
    }
    if (k === "m") {
      window.TurniejNet.toggleMic();
      return;
    }
    if (k === "t") {
      if (state.runtime.toolsState?.open) closeToolsModal();
      else openToolsModal();
      return;
    }
    const viewMap = { "1": "lobby", "2": "bingo", "3": "clues", "4": "auction", "5": "numbers" };
    if (viewMap[e.key] && !$$(".modal-backdrop:not(.hidden)").length) {
      SoundFX.nav();
      switchView(viewMap[e.key]);
    }
  });

  // Suwak głośności w Ekranie Wejściowym (ustawiany przy wejściu)
  $("#gate-volume-slider")?.addEventListener("input", (e) => {
    const pct = Number(e.target.value || 0);
    $("#gate-volume-label").textContent = `${pct}%`;
    SoundFX.setVolume(pct / 100);
    if (pct === 0 && !SoundFX.isMuted()) SoundFX.toggleMute();
    else if (pct > 0 && SoundFX.isMuted()) SoundFX.toggleMute();
  });

  $("#gate-host-password")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") attemptHostLogin();
  });

  // START — Wymagane hasło Gospodarza (CATCODE) lub Dołączenie jako Gracz!
  const urlRoom = new URLSearchParams(window.location.search).get("room");
  const hasHostSession = sessionStorage.getItem(HOST_AUTH_SESSION_KEY) === HOST_PASSWORD;

  if (urlRoom) {
    // Link zaproszenia zawsze otwiera ekran wejściowy dla Gracza (bez dostępu do odpowiedzi Hosta!)
    showEntryGate("player", urlRoom);
  } else if (hasHostSession) {
    $("#entry-gate").classList.add("hidden");
    window.TurniejNet?.unlockHostRole();
    renderAll();
    switchView(state.runtime.view || "lobby", true);
  } else {
    // Pierwsze wejście — zablokowane do wpisania CATCODE (Host) lub dołączenia jako Gracz!
    showEntryGate("player", "");
  }
})();
