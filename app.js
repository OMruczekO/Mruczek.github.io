// ============================================================================
// TURNIEJ O GRACH — Główna Logika Aplikacji, Tryb Sieciowy, Tools & Edytor (v3)
// ============================================================================

(() => {
  const HOST_PASS_SALT = "TOG26::";
  const HOST_PASS_HASH = "1e0007d360590cd2d443776c988efacc9a221a087a095183facf11f83052118a";
  const HOST_AUTH_SESSION_KEY = "tog_host_auth_v4";
  const STORAGE_KEY = "turniej_o_grach_state_v2";
  const IDB_NAME = "TurniejOGrachMediaDB";
  const IDB_STORE = "files";

  // Przechwyć i natychmiast usuń globalne dane domyślne z window (ochrona przed Zbadaj Element / Konsolą!)
  const PRIVATE_DEFAULT_DATA = JSON.parse(JSON.stringify(window.DEFAULT_TOURNAMENT_DATA || {}));
  try { delete window.DEFAULT_TOURNAMENT_DATA; } catch { window.DEFAULT_TOURNAMENT_DATA = undefined; }

  // SHA-256 (WebCrypto + czysty fallback JS dla http/file:// — nigdzie w kodzie nie ma jawnego hasła!)
  function sha256Fallback(ascii) {
    const rightRotate = (v, a) => (v >>> a) | (v << (32 - a));
    const maxWord = Math.pow(2, 32);
    let result = "";
    const words = [];
    const asciiBitLength = ascii.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += "\x80";
    while ((ascii.length % 64) - 56) ascii += "\x00";
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  async function hashHostSecret(rawInput) {
    const text = HOST_PASS_SALT + String(rawInput || "").trim().toUpperCase();
    try {
      if (window.crypto?.subtle) {
        const buf = new TextEncoder().encode(text);
        const dig = await window.crypto.subtle.digest("SHA-256", buf);
        return Array.from(new Uint8Array(dig)).map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    } catch {}
    return sha256Fallback(text);
  }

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

  // -------------------- INTERAKTYWNY KADRER ZDJĘĆ (AVATARY & LOGO DRUŻYN!) --------------------
  let cropSession = null;

  function drawCropPreview() {
    if (!cropSession) return;
    const { canvas, img, aspect, scale, offX, offY } = cropSession;
    const ctx = canvas.getContext("2d");
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#060a14";
    ctx.fillRect(0, 0, cw, ch);

    // Wyznacz obszar kadru w środku płótna
    const pad = 26;
    let fw = cw - pad * 2;
    let fh = fw / aspect;
    if (fh > ch - pad * 2) {
      fh = ch - pad * 2;
      fw = fh * aspect;
    }
    const fx = (cw - fw) / 2;
    const fy = (ch - fh) / 2;
    cropSession.frame = { fx, fy, fw, fh };

    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const drawX = cw / 2 + offX - drawW / 2;
    const drawY = ch / 2 + offY - drawH / 2;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    // Przyciemniona maska poza kadrem
    ctx.save();
    ctx.fillStyle = "rgba(4, 7, 16, 0.66)";
    ctx.beginPath();
    ctx.rect(0, 0, cw, ch);
    ctx.rect(fx, fy, fw, fh);
    ctx.fill("evenodd");

    // Ramka kadru + linie trójpodziału
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(fx, fy, fw, fh);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx + fw / 3, fy); ctx.lineTo(fx + fw / 3, fy + fh);
    ctx.moveTo(fx + (fw * 2) / 3, fy); ctx.lineTo(fx + (fw * 2) / 3, fy + fh);
    ctx.moveTo(fx, fy + fh / 3); ctx.lineTo(fx + fw, fy + fh / 3);
    ctx.moveTo(fx, fy + (fh * 2) / 3); ctx.lineTo(fx + fw, fy + (fh * 2) / 3);
    ctx.stroke();
    ctx.restore();
  }

  function applyCropPreset(mode = "fill") {
    if (!cropSession) return;
    const { canvas, img, aspect } = cropSession;
    const pad = 26;
    let fw = canvas.width - pad * 2;
    let fh = fw / aspect;
    if (fh > canvas.height - pad * 2) {
      fh = canvas.height - pad * 2;
      fw = fh * aspect;
    }
    const fitScale = Math.min(fw / img.width, fh / img.height);
    const fillScale = Math.max(fw / img.width, fh / img.height);
    cropSession.baseScale = fitScale;
    cropSession.scale = mode === "fit" ? fitScale : fillScale;
    cropSession.offX = 0;
    cropSession.offY = 0;
    const pct = Math.max(50, Math.min(320, Math.round((cropSession.scale / fitScale) * 100)));
    const slider = $("#crop-zoom-slider");
    const lbl = $("#crop-zoom-label");
    if (slider) slider.value = pct;
    if (lbl) lbl.textContent = `${pct}%`;
    drawCropPreview();
  }

  function openImageCropper(file, { title = "✂️ Kadruj zdjęcie", aspect = 4 / 3, outW = 320, outH = 240 } = {}) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Nie udało się odczytać pliku"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Nieprawidłowy plik obrazu"));
        img.onload = () => {
          const modal = $("#crop-modal");
          const canvas = $("#crop-canvas");
          if (!modal || !canvas) {
            compressImageToDataUrl(file, Math.max(outW, outH)).then(resolve).catch(reject);
            return;
          }
          $("#crop-modal-title").textContent = title;
          cropSession = {
            canvas,
            img,
            aspect,
            outW,
            outH,
            baseScale: 1,
            scale: 1,
            offX: 0,
            offY: 0,
            dragging: false,
            lastX: 0,
            lastY: 0,
            resolve,
            reject
          };
          modal.classList.remove("hidden");
          applyCropPreset("fill");
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function closeImageCropper(cancelled = true) {
    const modal = $("#crop-modal");
    if (modal) modal.classList.add("hidden");
    const sess = cropSession;
    cropSession = null;
    if (cancelled && sess?.resolve) sess.resolve(null);
  }

  function finalizeImageCrop() {
    if (!cropSession) return;
    const { canvas, img, scale, offX, offY, frame, outW, outH, resolve } = cropSession;
    const out = document.createElement("canvas");
    out.width = outW;
    out.height = outH;
    const octx = out.getContext("2d");
    octx.fillStyle = "#060a14";
    octx.fillRect(0, 0, outW, outH);

    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const drawX = canvas.width / 2 + offX - drawW / 2;
    const drawY = canvas.height / 2 + offY - drawH / 2;

    const ratioX = outW / frame.fw;
    const ratioY = outH / frame.fh;
    octx.drawImage(
      img,
      (drawX - frame.fx) * ratioX,
      (drawY - frame.fy) * ratioY,
      drawW * ratioX,
      drawH * ratioY
    );
    const dataUrl = out.toDataURL("image/webp", 0.88);
    closeImageCropper(false);
    resolve(dataUrl);
  }

  let toastHideTimer = null;
  function toast(msg, color = null) {
    const container = $("#toast-container");
    if (!container) return;
    if (toastHideTimer) clearTimeout(toastHideTimer);
    container.innerHTML = "";
    const el = document.createElement("div");
    el.className = "toast";
    if (color) el.style.borderLeftColor = color;
    el.textContent = msg;
    container.appendChild(el);
    toastHideTimer = setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateX(16px)";
      el.style.transition = "all 0.2s ease";
      setTimeout(() => { if (el.parentNode) el.remove(); }, 210);
    }, 2200);
  }

  function announceAll(msg, color = null, sound = "") {
    toast(msg, color);
    if (window.TurniejNet?.isHost() && typeof window.TurniejNet.broadcastToast === "function") {
      window.TurniejNet.broadcastToast(msg, color, sound);
    }
  }

  function announceTeam(teamIdx, msg, color = null, sound = "") {
    toast(msg, color);
    if (window.TurniejNet?.isHost() && typeof window.TurniejNet.sendToastToTeam === "function") {
      window.TurniejNet.sendToastToTeam(teamIdx, msg, color, sound);
    }
  }

  function blurActiveFocus(forceAll = false) {
    const ae = document.activeElement;
    if (!ae || ae === document.body) return;
    if (forceAll || !["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName) || ae.offsetParent === null) {
      try { ae.blur(); } catch {}
    }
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

  let answerSplashTimeout = null;
  function formatAnswerDisplayHtml(rawText) {
    const str = String(rawText || "").trim();
    if (!str) return "";
    let lines = str
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    // Jeśli odpowiedź jest w jednej linii z „→” lub „⇄” (np. starszy zapis kolejności/par), rozbij ją czytelnie na wiersze
    if (lines.length === 1 && str.includes("→") && /1\./.test(str)) {
      lines = str
        .split(/\s*→\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (lines.length >= 2) {
      return `<div class="answer-lines-list">${lines.map((ln) => `<div class="answer-line-row">${esc(ln)}</div>`).join("")}</div>`;
    }
    return esc(str);
  }

  function computeAnswerSplashDurationMs(answerText = "") {
    const str = String(answerText || "").trim();
    const lines = str.split(/\r?\n/).filter((x) => x.trim()).length;
    const isArrowList = lines === 1 && str.includes("→") && /1\./.test(str);
    const effLines = isArrowList ? str.split("→").length : lines;
    if (effLines >= 3) return Math.min(8200, Math.max(5800, 3400 + effLines * 950));
    if (effLines === 2 || str.length > 65) return 5400;
    if (str.length > 32) return 4200;
    return 3300;
  }

  function showAnswerRevealSplash({ tag = "📢 POPRAWNA ODPOWIEDŹ", answerText = "", subText = "", color = "#fbbf24", sound = "", broadcast = true }) {
    const wrap = $("#answer-reveal-splash");
    const card = $("#answer-splash-card");
    if (!wrap || !card || !answerText) return;

    const formattedHtml = formatAnswerDisplayHtml(answerText);
    const isMulti = formattedHtml.includes("answer-lines-list") || String(answerText).length > 52;
    const durMs = computeAnswerSplashDurationMs(answerText);

    $("#answer-splash-tag").textContent = tag;
    const textEl = $("#answer-splash-text");
    textEl.innerHTML = formattedHtml;
    textEl.classList.toggle("is-multiline", isMulti);
    const subEl = $("#answer-splash-sub");
    if (subEl) {
      subEl.textContent = subText || "";
      subEl.classList.toggle("hidden", !subText);
    }
    card.style.setProperty("--ans-col", color || "#fbbf24");
    card.style.setProperty("--splash-dur", `${durMs}ms`);

    wrap.classList.remove("hidden");
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "";

    if (answerSplashTimeout) clearTimeout(answerSplashTimeout);
    answerSplashTimeout = setTimeout(() => wrap.classList.add("hidden"), durMs);

    if (!broadcast && sound && window.SoundFX) {
      if (sound === "correct") SoundFX.correct();
      else if (sound === "wrong") SoundFX.wrong();
      else if (sound === "lifeline") SoundFX.lifeline();
    }

    if (broadcast && window.TurniejNet?.isHost()) {
      window.TurniejNet.broadcastAnswerSplash({ tag, answerText, subText, color, sound });
    }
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

  // -------------------- WIELO-EFEKTOWY SILNIK WIZUALNY (6 RÓŻNYCH EFEKTÓW — NIGDY SIĘ NIE POWTARZAJĄ POD RZĄD!) --------------------
  const confetti = (() => {
    const canvas = $("#confetti-canvas");
    const ctx = canvas.getContext("2d");
    let particles = [];
    let rings = [];
    let raf = null;
    const ALL_EFFECTS = ["fireworks", "electric", "starburst", "embers", "confetti", "prism"];
    let bag = [];
    let lastEffect = "";

    function nextEffect() {
      if (!bag.length) {
        bag = [...ALL_EFFECTS];
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        if (bag[bag.length - 1] === lastEffect && bag.length > 1) {
          [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
        }
      }
      lastEffect = bag.pop();
      return lastEffect;
    }

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener("resize", resize);
    resize();

    function drawStar(c, x, y, r, pts = 5) {
      c.beginPath();
      for (let i = 0; i < pts * 2; i++) {
        const rad = i % 2 === 0 ? r : r * 0.44;
        const a = (Math.PI * i) / pts - Math.PI / 2;
        if (i === 0) c.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
        else c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      }
      c.closePath();
      c.fill();
    }

    function burst(count = 95, colors = ["#00e5ff", "#ff2a6d", "#fbbf24", "#8b5cf6", "#10b981"], forcedType = null, broadcast = true) {
      const fx = forcedType || nextEffect();
      if (broadcast && window.TurniejNet?.isHost()) {
        window.TurniejNet.broadcastFx(count, colors, fx);
      }
      const w = canvas.width;
      const h = canvas.height;
      const pick = () => colors[Math.floor(Math.random() * colors.length)];

      if (fx === "fireworks") {
        const bursts = 3;
        for (let b = 0; b < bursts; b++) {
          const cx = w * (0.22 + b * 0.28 + (Math.random() - 0.5) * 0.08);
          const cy = h * (0.24 + Math.random() * 0.28);
          const col = pick();
          rings.push({ x: cx, y: cy, r: 8, maxR: 135, color: col, life: 36, maxLife: 36, lw: 3 });
          const per = Math.max(26, Math.round(count / bursts));
          for (let i = 0; i < per; i++) {
            const ang = (Math.PI * 2 * i) / per + (Math.random() - 0.5) * 0.14;
            const spd = 2.6 + Math.random() * 6.8;
            particles.push({
              shape: "spark",
              x: cx, y: cy,
              vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
              grav: 0.065, drag: 0.975,
              size: 3 + Math.random() * 3.5,
              rot: ang, vrot: 0,
              color: Math.random() < 0.7 ? col : "#ffffff",
              life: 68 + Math.random() * 35, maxLife: 103
            });
          }
        }
      } else if (fx === "electric") {
        const cx = w * 0.5;
        const cy = h * 0.45;
        for (let r = 0; r < 3; r++) {
          const ml = 42 + r * 8;
          rings.push({ x: cx, y: cy, r: 20 + r * 30, maxR: Math.max(w, h) * 0.42, color: pick(), life: ml, maxLife: ml, lw: 4 });
        }
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 4 + Math.random() * 11;
          particles.push({
            shape: "bolt",
            x: cx + (Math.random() - 0.5) * 80, y: cy + (Math.random() - 0.5) * 50,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
            grav: 0.02, drag: 0.955,
            size: 7 + Math.random() * 9,
            rot: ang, vrot: (Math.random() - 0.5) * 0.3,
            color: pick(),
            life: 48 + Math.random() * 28, maxLife: 76
          });
        }
      } else if (fx === "starburst") {
        for (let i = 0; i < count; i++) {
          const fromLeft = i % 2 === 0;
          particles.push({
            shape: "star",
            x: fromLeft ? -10 : w + 10,
            y: h * (0.15 + Math.random() * 0.65),
            vx: (fromLeft ? 1 : -1) * (4.5 + Math.random() * 8.5),
            vy: -3.5 + Math.random() * 4,
            grav: 0.075, drag: 0.985,
            size: 6 + Math.random() * 9,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.22,
            color: pick(),
            life: 95 + Math.random() * 45, maxLife: 140
          });
        }
      } else if (fx === "embers") {
        for (let i = 0; i < count + 20; i++) {
          particles.push({
            shape: "ember",
            x: Math.random() * w,
            y: h + 10 + Math.random() * 60,
            vx: (Math.random() - 0.5) * 3.2,
            vy: -(4.2 + Math.random() * 7.2),
            grav: -0.02, drag: 0.992,
            size: 3.5 + Math.random() * 5.5,
            rot: 0, vrot: 0,
            color: pick(),
            life: 95 + Math.random() * 55, maxLife: 150
          });
        }
      } else if (fx === "prism") {
        const cx = w * 0.5;
        const cy = h * 0.38;
        rings.push({ x: cx, y: cy, r: 15, maxR: 260, color: pick(), life: 38, maxLife: 38, lw: 3 });
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 2.5 + Math.random() * 9;
          particles.push({
            shape: "diamond",
            x: cx, y: cy,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 2,
            grav: 0.1, drag: 0.98,
            size: 7 + Math.random() * 8,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.28,
            color: pick(),
            life: 85 + Math.random() * 45, maxLife: 130
          });
        }
      } else {
        for (let i = 0; i < count; i++) {
          particles.push({
            shape: "ribbon",
            x: Math.random() * w,
            y: -15 - Math.random() * 90,
            vx: (Math.random() - 0.5) * 6.5,
            vy: 2.5 + Math.random() * 5.2,
            grav: 0.08, drag: 0.992,
            size: 6 + Math.random() * 7,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.26,
            wobble: Math.random() * Math.PI * 2,
            color: pick(),
            life: 130 + Math.random() * 70, maxLife: 200
          });
        }
      }

      if (particles.length > 450) particles = particles.slice(-450);
      if (rings.length > 24) rings = rings.slice(-24);
      if (!raf) loop();
    }

    function loop() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      rings = rings.filter((rg) => rg.life > 0);
      for (const rg of rings) {
        const progress = Math.max(0, Math.min(1, 1 - rg.life / Math.max(1, rg.maxLife)));
        rg.r = Math.max(1, 12 + (rg.maxR - 12) * (1 - Math.pow(1 - progress, 3)));
        rg.life -= 1;
        ctx.save();
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = Math.max(0.5, rg.lw * (rg.life / Math.max(1, rg.maxLife)));
        ctx.globalAlpha = Math.max(0, Math.min(1, (rg.life / Math.max(1, rg.maxLife)) * 0.78));
        ctx.shadowBlur = 18;
        ctx.shadowColor = rg.color;
        ctx.stroke();
        ctx.restore();
      }

      particles = particles.filter((p) => p.life > 0 && p.y < canvas.height + 60 && p.y > -120);
      for (const p of particles) {
        p.vx *= p.drag ?? 0.99;
        p.vy = p.vy * (p.drag ?? 0.99) + (p.grav ?? 0.08);
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot || 0;
        p.life -= 1;
        const alpha = Math.min(1, p.life / 32);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);

        if (p.shape === "spark") {
          ctx.shadowBlur = 12;
          ctx.shadowColor = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.9, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "bolt") {
          ctx.shadowBlur = 14;
          ctx.shadowColor = p.color;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.lineTo(-p.size * 0.2, -p.size * 0.38);
          ctx.lineTo(p.size * 0.25, p.size * 0.35);
          ctx.lineTo(p.size, 0);
          ctx.stroke();
        } else if (p.shape === "star") {
          ctx.shadowBlur = 10;
          ctx.shadowColor = p.color;
          drawStar(ctx, 0, 0, p.size, 5);
        } else if (p.shape === "ember") {
          ctx.shadowBlur = 16;
          ctx.shadowColor = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "diamond") {
          ctx.shadowBlur = 10;
          ctx.shadowColor = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.65, 0);
          ctx.lineTo(0, p.size);
          ctx.lineTo(-p.size * 0.65, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          const tilt = Math.cos((p.wobble || 0) + p.life * 0.18);
          ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64 * Math.max(0.25, Math.abs(tilt)));
        }
        ctx.restore();
      }

      if (particles.length > 0 || rings.length > 0) raf = requestAnimationFrame(loop);
      else raf = null;
    }

    return { burst };
  })();

  // -------------------- KOŁA RATUNKOWE PER TRYB GRY --------------------
  const LIFELINE_MODES = [
    { id: "bingo", label: "🎯 Bingo" },
    { id: "clues", label: "🎬 4 Materiały" },
    { id: "auction", label: "🔨 Licytacja" },
    { id: "numbers", label: "🎲 Numerki" }
  ];

  function getActiveLifelineMode() {
    const v = state?.runtime?.view || "lobby";
    if (v === "clues" || v === "auction" || v === "numbers") return v;
    return "bingo";
  }

  function ensureTeamLifelinesByMode(team, tIdx) {
    const defTeam = PRIVATE_DEFAULT_DATA.teams[tIdx] || PRIVATE_DEFAULT_DATA.teams[0];
    if (!team.lifelinesByMode || typeof team.lifelinesByMode !== "object") {
      team.lifelinesByMode = deepClone(defTeam.lifelinesByMode);
      if (Array.isArray(team.lifelines) && team.lifelines.length) {
        team.lifelinesByMode.bingo = team.lifelines;
      }
    }
    for (const m of LIFELINE_MODES) {
      if (!Array.isArray(team.lifelinesByMode[m.id])) {
        team.lifelinesByMode[m.id] = deepClone(defTeam.lifelinesByMode[m.id]);
      }
    }
    return team.lifelinesByMode;
  }

  function getTeamLifelines(team, mode = getActiveLifelineMode()) {
    const tIdx = state.config.teams.indexOf(team);
    const byMode = ensureTeamLifelinesByMode(team, tIdx >= 0 ? tIdx : 0);
    return byMode[mode] || byMode.bingo;
  }

  function isHintLifeline(ll) {
    return Boolean(ll && (ll.isHint || /podpowied/i.test(ll.name || "")));
  }
  function isExtraTimeLifeline(ll) {
    return Boolean(ll && (ll.isExtraTime || /\+15|czas/i.test(ll.name || "")));
  }
  function isSwapQuestionLifeline(ll) {
    return Boolean(ll && (ll.isSwapQuestion || /zmiana pytania/i.test(ll.name || "")));
  }
  function isExtraClueLifeline(ll) {
    return Boolean(ll && (ll.isExtraClue || /ekstra materiał/i.test(ll.name || "")));
  }
  function isShieldLifeline(ll) {
    return Boolean(ll && (ll.isShield || /szansa|bezpieczny|tarcza/i.test(ll.name || "")));
  }
  function isSecretPeekLifeline(ll) {
    return Boolean(ll && (ll.isSecretPeek || /tajny podgląd/i.test(ll.name || "")));
  }
  function isLockCardLifeline(ll) {
    return Boolean(ll && (ll.isLockCard || /blokada karty/i.test(ll.name || "")));
  }
  function isForceSwapLifeline(ll) {
    return Boolean(ll && (ll.isForceSwap || /wymuszona wymiana/i.test(ll.name || "")));
  }

  function getLifelineTiming(ll) {
    if (ll?.timing === "before" || ll?.timing === "during") return ll.timing;
    if (isDoubleLifeline(ll) || isShieldLifeline(ll) || isLockCardLifeline(ll)) return "before";
    return "during";
  }

  function getLifelineTimingTag(ll, mode = getActiveLifelineMode()) {
    const t = getLifelineTiming(ll);
    if (mode === "numbers") {
      return t === "before"
        ? `<span class="ll-timing-tag is-before" title="Użyj przed wymianą">⚡ PRZED</span>`
        : `<span class="ll-timing-tag is-during" title="Użyj w trakcie targowania">🤝 W TRAKCIE</span>`;
    }
    return t === "before"
      ? `<span class="ll-timing-tag is-before" title="Aktywuj PRZED odpowiedzią / pytaniem">⚡ PRZED</span>`
      : `<span class="ll-timing-tag is-during" title="Użyj W TRAKCIE aktywnego pytania">❓ W TRAKCIE</span>`;
  }

  // -------------------- STAN APLIKACJI --------------------
  function buildFreshRuntime(config) {
    const defTimer = Number(config?.meta?.answerTimerSeconds || 30);
    const maxSteals = Math.max(0, Number(config?.bingo?.maxStealsPerTeam ?? 3));
    return {
      view: "lobby",
      docksVisible: true,
      focusMode: false,
      spotlight: null,
      spotlightBoardPeek: false,
      podiumOpen: false,
      activeControlTeamIdx: 0,
      qTimer: {
        duration: defTimer,
        remaining: defTimer,
        running: false,
        endAt: 0
      },
      toolsState: {
        open: false,
        dockLeft: false,
        tab: "coin",
        coinText: "RZUĆ!",
        coinSide: "orzel",
        coinFlipId: 0,
        diceText: "🎲",
        diceRollId: 0,
        numText: "?",
        wheelItems: ["⚡ Team 1", "🔥 Team 2", "🎯 Powtórz", "⭐ Bonus"],
        wheelText: "Zakręć kołem!",
        wheelAngle: 0,
        wheelSpinId: 0,
        cardRank: "🃏",
        cardSuit: "",
        cardRed: false,
        cardFlipId: 0,
        cardLabel: "Wylosuj kartę z talii 52 kart"
      },
      bingoOwners: {},
      bingoAwardedLines: [],
      bingoAwardedRuns: [],
      bingoCellBonusCount: { team1: 0, team2: 0 },
      bingoBonusHighlight: null,
      bingoHiddenModifiers: generateBingoHiddenModifiers(config),
      bingoActiveModifier: null,
      teamStreaks: [0, 0],
      teamStealsLeft: [maxSteals, maxSteals],
      activeDoubleTeams: [false, false],
      activeShieldTeams: [false, false],
      activeHintUsed: null,
      abcdSelected: null,
      abcdEliminated: [],
      orderBlocks: [],
      orderCheckResult: null,
      tfSelected: null,
      pairRightOrder: [],
      pairLinks: {},
      pairLockedLefts: [],
      pairCheckResult: null,
      estimateGuess: null,
      estimateChecked: false,
      estimateHintUsed: false,
      estimateHintRange: null,
      estimateReveal: null,
      luckState: null,
      bingoActiveKey: null,
      bingoAnswerShown: false,
      bingoStealMode: false,
      bingoStealOffer: null,
      usedBackupIds: [],
      cluesRoundIndex: 0,
      cluesRevealed: [false, false, false, false],
      cluesAnswerShown: false,
      cluesFirstLockUntil: 0,
      auctionDone: {},
      auctionStage: "pick",
      auctionBid: 0,
      auctionLeaderIdx: null,
      auctionPassed: [false, false],
      auctionTimer: {
        duration: Math.max(5, Number(config.auction?.timerSeconds ?? 10)),
        remaining: Math.max(5, Number(config.auction?.timerSeconds ?? 10)),
        running: false,
        endAt: 0
      },
      auctionEscrow: { teamIdx: null, amount: 0 },
      auctionWallets: [
        Math.max(0, Number(config.auction?.startingChips ?? 200)),
        Math.max(0, Number(config.auction?.startingChips ?? 200))
      ],
      auctionLoansTaken: [0, 0],
      auctionLoanDebt: [0, 0],
      auctionSettled: false,
      auctionSettlementInfo: null,
      auctionActiveCatId: null,
      auctionAnswerShown: false,
      auctionBidPulseId: 0,
      lastLifelinePulse: null,
      numbersPhase: "draft",
      numbersTurnIdx: 0,
      numbersClaims: {},
      numbersRevealed: {},
      numbersLockedTileIds: [],
      numbersExtraPickQueue: [],
      numbersExtraPickReturnToTrade: false,
      captainNumbersAction: null,
      numbersPeek: false,
      numbersOrder: config.numbersGame.tiles.map((t) => t.id),
      matchStats: buildFreshMatchStats()
    };
  }

  function buildFreshMatchStats() {
    return {
      byMode: {
        bingo: [0, 0],
        clues: [0, 0],
        auction: [0, 0],
        numbers: [0, 0],
        other: [0, 0]
      },
      maxStreak: [0, 0],
      correctCount: [0, 0],
      wrongCount: [0, 0],
      bestAuction: null,
      bestNumbers: null,
      buzzerFirstByTeam: [0, 0],
      buzzerWinsByPlayer: {}
    };
  }

  function ensureMatchStats(rt = state?.runtime) {
    if (!rt) return buildFreshMatchStats();
    const fresh = buildFreshMatchStats();
    if (!rt.matchStats || typeof rt.matchStats !== "object") {
      rt.matchStats = fresh;
      return rt.matchStats;
    }
    const ms = rt.matchStats;
    if (!ms.byMode || typeof ms.byMode !== "object") ms.byMode = fresh.byMode;
    for (const k of ["bingo", "clues", "auction", "numbers", "other"]) {
      if (!Array.isArray(ms.byMode[k]) || ms.byMode[k].length < 2) ms.byMode[k] = [0, 0];
    }
    if (!Array.isArray(ms.maxStreak) || ms.maxStreak.length < 2) ms.maxStreak = [0, 0];
    if (!Array.isArray(ms.correctCount) || ms.correctCount.length < 2) ms.correctCount = [0, 0];
    if (!Array.isArray(ms.wrongCount) || ms.wrongCount.length < 2) ms.wrongCount = [0, 0];
    if (!Array.isArray(ms.buzzerFirstByTeam) || ms.buzzerFirstByTeam.length < 2) ms.buzzerFirstByTeam = [0, 0];
    if (!ms.buzzerWinsByPlayer || typeof ms.buzzerWinsByPlayer !== "object") ms.buzzerWinsByPlayer = {};
    return ms;
  }

  function inferScoreMode(reason = "", view = state?.runtime?.view) {
    const r = String(reason || "").toUpperCase();
    if (r.includes("BINGO")) return "bingo";
    if (r.includes("MATERIAŁ")) return "clues";
    if (r.includes("LICYTAC")) return "auction";
    if (
      r.includes("NUMERKI") ||
      r.includes("DOPŁATA") ||
      r.includes("KRADZIEŻ OD") ||
      r.includes("PREZENT OD") ||
      r.includes("IMPOSTOR") ||
      r.includes("PUŁAPKA") ||
      r.includes("MNOŻNIK") ||
      r.includes("EXTRA BONUS")
    ) {
      return "numbers";
    }
    if (view === "bingo" || view === "clues" || view === "auction" || view === "numbers") return view;
    return "other";
  }

  function recordModePoints(mode, teamIdx, delta) {
    const d = Number(delta || 0);
    if (!d || (teamIdx !== 0 && teamIdx !== 1)) return;
    const ms = ensureMatchStats();
    const key = ["bingo", "clues", "auction", "numbers", "other"].includes(mode) ? mode : "other";
    ms.byMode[key][teamIdx] = Number(ms.byMode[key][teamIdx] || 0) + d;
  }

  function normalizeConfig(rawCfg, migrateBingoV3 = true) {
    const defConfig = deepClone(PRIVATE_DEFAULT_DATA);
    const cfg = rawCfg && typeof rawCfg === "object" ? deepClone(rawCfg) : {};
    cfg.meta = {
      ...defConfig.meta,
      ...(cfg.meta || {}),
      host: { ...defConfig.meta.host, ...(cfg.meta?.host || {}) }
    };
    if (cfg.meta.title === "TURNIEJ O GRACH") {
      cfg.meta.title = "TURNIEJ WIEDZY";
    }
    const rawTeams = Array.isArray(cfg.teams) && cfg.teams.length >= 2 ? cfg.teams.slice(0, 2) : defConfig.teams;
    cfg.teams = rawTeams.map((t, i) => {
      const merged = {
        icon: i === 0 ? "⚡" : "🔥",
        ...defConfig.teams[i],
        ...t,
        players: (t.players || defConfig.teams[i].players).slice(0, 2)
      };
      ensureTeamLifelinesByMode(merged, i);
      return merged;
    });
    cfg.bingo = { ...defConfig.bingo, ...(cfg.bingo || {}) };
    if (!Array.isArray(cfg.bingo.backupQuestions) || !cfg.bingo.backupQuestions.length) {
      cfg.bingo.backupQuestions = deepClone(defConfig.bingo.backupQuestions || []);
    }
    let migratedBingo = false;
    let upgradedBingoV5 = false;
    const prevVer = Number(cfg.bingo.schemaVersion || 0);
    if (migrateBingoV3 && prevVer < 7) {
      cfg.bingo.categories = deepClone(defConfig.bingo.categories);
      cfg.bingo.cells = deepClone(defConfig.bingo.cells);
      cfg.bingo.backupQuestions = deepClone(defConfig.bingo.backupQuestions || []);
      cfg.bingo.bonusEveryCells = Number(defConfig.bingo.bonusEveryCells ?? 4);
      if (cfg.bingo.hiddenModifiersCount === undefined) {
        cfg.bingo.hiddenModifiersCount = defConfig.bingo.hiddenModifiersCount ?? 3;
      }
      if (prevVer < 5 && Number(cfg.bingo.maxStealsPerTeam) === 2) {
        cfg.bingo.maxStealsPerTeam = Number(defConfig.bingo.maxStealsPerTeam ?? 3);
      } else if (cfg.bingo.maxStealsPerTeam === undefined) {
        cfg.bingo.maxStealsPerTeam = Number(defConfig.bingo.maxStealsPerTeam ?? 3);
      }
      if (prevVer < 5 && Array.isArray(cfg.meta.rules) && /^Za udzielenie niepoprawnej odpowiedzi/i.test(String(cfg.meta.rules[0] || ""))) {
        cfg.meta.rules = deepClone(defConfig.meta.rules);
      }
      cfg.bingo.schemaVersion = 7;
      migratedBingo = true;
      if (prevVer < 5) upgradedBingoV5 = true;
    }
    if (migrateBingoV3 && prevVer < 6) {
      if (Array.isArray(cfg.meta.rules)) {
        cfg.meta.rules = cfg.meta.rules.map((r) =>
          /gracze mogą je aktywować sami/i.test(String(r || ""))
            ? "Każdy tryb gry ma własne Koła Ratunkowe (Umiejętności) — aktywuje je wyłącznie Kapitan w swojej turze (bez cofania)!"
            : r
        );
      }
      cfg.teams.forEach((team, ti) => {
        const defModes = defConfig.teams[ti]?.lifelinesByMode || {};
        const byMode = team.lifelinesByMode || {};
        if (Array.isArray(byMode.bingo)) {
          byMode.bingo.forEach((ll) => {
            if (isSwapQuestionLifeline(ll) && /losuje inne wolne pole Bingo/i.test(String(ll.desc || ""))) {
              const defSwap = (defModes.bingo || []).find((x) => x.isSwapQuestion);
              if (defSwap?.desc) ll.desc = defSwap.desc;
            }
          });
        }
        if (Array.isArray(byMode.numbers)) {
          byMode.numbers.forEach((ll) => {
            if (isSecretPeekLifeline(ll) && /^Wysyła trwały tajny podgląd/i.test(String(ll.desc || ""))) {
              const d = (defModes.numbers || []).find((x) => x.isSecretPeek);
              if (d?.desc) ll.desc = d.desc;
            } else if (isLockCardLifeline(ll) && /^Blokuje wybraną kartę drużyny/i.test(String(ll.desc || ""))) {
              const d = (defModes.numbers || []).find((x) => x.isLockCard);
              if (d?.desc) ll.desc = d.desc;
            } else if (isForceSwapLifeline(ll) && /^Zamienia wybraną kartę drużyny/i.test(String(ll.desc || ""))) {
              const d = (defModes.numbers || []).find((x) => x.isForceSwap);
              if (d?.desc) ll.desc = d.desc;
            }
          });
        }
      });
    }
    const prevCluesVer = Number(cfg.fourClues?.schemaVersion || 0);
    cfg.fourClues = { ...defConfig.fourClues, ...(cfg.fourClues || {}) };
    let migratedFourClues = false;
    if (migrateBingoV3 && prevCluesVer < 7) {
      cfg.fourClues.rounds = deepClone(defConfig.fourClues.rounds);
      cfg.fourClues.pointsByRevealed = deepClone(defConfig.fourClues.pointsByRevealed || [40, 30, 20, 10]);
      cfg.fourClues.wrongPenaltyRatio = Number(defConfig.fourClues.wrongPenaltyRatio ?? 0.5);
      cfg.meta.fourCluesTimerSeconds = Number(defConfig.meta.fourCluesTimerSeconds ?? 15);
      cfg.fourClues.schemaVersion = 7;
      migratedFourClues = true;
    }
    if (!Number.isFinite(Number(cfg.meta.fourCluesTimerSeconds))) {
      cfg.meta.fourCluesTimerSeconds = Number(defConfig.meta.fourCluesTimerSeconds ?? 15);
    }
    if (!Number.isFinite(Number(cfg.fourClues.wrongPenaltyRatio))) {
      cfg.fourClues.wrongPenaltyRatio = Number(defConfig.fourClues.wrongPenaltyRatio ?? 0.5);
    }
    const prevAuctionVer = Number(cfg.auction?.schemaVersion || 0);
    cfg.auction = { ...defConfig.auction, ...(cfg.auction || {}) };
    let migratedAuction = false;
    if (migrateBingoV3 && prevAuctionVer < 4) {
      cfg.auction.categories = deepClone(defConfig.auction.categories);
      cfg.auction.timerSeconds = Number(defConfig.auction.timerSeconds || 10);
      cfg.auction.loanFeePct = Number(defConfig.auction.loanFeePct ?? 15);
      cfg.auction.schemaVersion = 4;
      migratedAuction = true;
    }
    delete cfg.auction.allowNegativeCredit;
    delete cfg.auction.baseCreditIfZero;
    const prevNumVer = Number(cfg.numbersGame?.schemaVersion || 0);
    cfg.numbersGame = { ...defConfig.numbersGame, ...(cfg.numbersGame || {}) };
    let migratedNumbers = false;
    if (migrateBingoV3 && prevNumVer < 4) {
      cfg.numbersGame.tiles = deepClone(defConfig.numbersGame.tiles);
      cfg.numbersGame.subtitle = defConfig.numbersGame.subtitle;
      cfg.numbersGame.schemaVersion = 4;
      migratedNumbers = true;
    }
    delete cfg.numbersGame.autoApplyScore;
    return { config: cfg, migratedBingo, upgradedBingoV5, migratedFourClues, migratedAuction, migratedNumbers };
  }

  function ensureActiveBoostArrays(rt = state?.runtime) {
    if (!rt) return;
    if (!Array.isArray(rt.activeDoubleTeams) || rt.activeDoubleTeams.length < 2) {
      const oldIdx = rt.activeDoubleTeamIdx;
      rt.activeDoubleTeams = [oldIdx === 0, oldIdx === 1];
    } else {
      rt.activeDoubleTeams = [Boolean(rt.activeDoubleTeams[0]), Boolean(rt.activeDoubleTeams[1])];
    }
    if (!Array.isArray(rt.activeShieldTeams) || rt.activeShieldTeams.length < 2) {
      const oldIdx = rt.activeShieldTeamIdx;
      rt.activeShieldTeams = [oldIdx === 0, oldIdx === 1];
    } else {
      rt.activeShieldTeams = [Boolean(rt.activeShieldTeams[0]), Boolean(rt.activeShieldTeams[1])];
    }
    delete rt.activeDoubleTeamIdx;
    delete rt.activeShieldTeamIdx;
  }

  function loadState() {
    const defConfig = deepClone(PRIVATE_DEFAULT_DATA);
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("turniej_o_grach_state_v1");
      if (!raw) return { config: defConfig, runtime: buildFreshRuntime(defConfig) };
      const parsed = JSON.parse(raw);
      if (!parsed.config || !parsed.runtime) return { config: defConfig, runtime: buildFreshRuntime(defConfig) };

      const { config: normCfg, migratedBingo, upgradedBingoV5, migratedFourClues, migratedAuction, migratedNumbers } = normalizeConfig(parsed.config, true);
      parsed.config = normCfg;

      const freshRt = buildFreshRuntime(parsed.config);
      parsed.runtime = { ...freshRt, ...parsed.runtime };
      if (migratedBingo) {
        parsed.runtime.bingoOwners = {};
        parsed.runtime.bingoAwardedLines = [];
        parsed.runtime.bingoAwardedRuns = [];
        parsed.runtime.bingoCellBonusCount = { team1: 0, team2: 0 };
        parsed.runtime.bingoBonusHighlight = null;
        parsed.runtime.bingoActiveKey = null;
        parsed.runtime.bingoAnswerShown = false;
        parsed.runtime.bingoStealMode = false;
        parsed.runtime.bingoStealOffer = null;
        parsed.runtime.bingoActiveModifier = null;
        parsed.runtime.bingoHiddenModifiers = generateBingoHiddenModifiers(parsed.config);
        parsed.runtime.usedBackupIds = [];
      }
      if (migratedFourClues) {
        parsed.runtime.cluesRoundIndex = 0;
        parsed.runtime.cluesRevealed = [false, false, false, false];
        parsed.runtime.cluesAnswerShown = false;
        parsed.runtime.cluesFirstLockUntil = 0;
      }
      if (migratedAuction) {
        parsed.runtime.auctionDone = {};
        parsed.runtime.auctionStage = "pick";
        parsed.runtime.auctionActiveCatId = null;
        parsed.runtime.auctionBid = 0;
        parsed.runtime.auctionLeaderIdx = null;
        parsed.runtime.auctionPassed = [false, false];
        parsed.runtime.auctionEscrow = { teamIdx: null, amount: 0 };
        parsed.runtime.auctionAnswerShown = false;
        const tSec = Math.max(5, Number(parsed.config.auction?.timerSeconds || 10));
        parsed.runtime.auctionTimer = { duration: tSec, remaining: tSec, running: false, endAt: 0 };
      }
      if (migratedNumbers) {
        parsed.runtime.numbersPhase = "draft";
        parsed.runtime.numbersClaims = {};
        parsed.runtime.numbersRevealed = {};
        parsed.runtime.numbersLockedTileIds = [];
        parsed.runtime.numbersOrder = parsed.config.numbersGame.tiles.map((t) => t.id);
      }
      parsed.runtime.toolsState = { ...freshRt.toolsState, ...(parsed.runtime.toolsState || {}) };
      parsed.runtime.qTimer = { ...freshRt.qTimer, ...(parsed.runtime.qTimer || {}) };
      if (!parsed.runtime.bingoCellBonusCount) parsed.runtime.bingoCellBonusCount = { team1: 0, team2: 0 };
      if (!Array.isArray(parsed.runtime.bingoAwardedRuns)) parsed.runtime.bingoAwardedRuns = [];
      if (parsed.runtime.bingoOwners && parsed.config?.bingo?.cells) {
        Object.keys(parsed.config.bingo.cells).forEach((k) => {
          if (parsed.config.bingo.cells[k]?.isFree) delete parsed.runtime.bingoOwners[k];
        });
      }
      if (!parsed.runtime.bingoHiddenModifiers || typeof parsed.runtime.bingoHiddenModifiers !== "object") {
        parsed.runtime.bingoHiddenModifiers = generateBingoHiddenModifiers(parsed.config);
      }
      if (!Array.isArray(parsed.runtime.teamStreaks) || parsed.runtime.teamStreaks.length < 2) {
        parsed.runtime.teamStreaks = [0, 0];
      }
      const defMaxSteals = Math.max(0, Number(parsed.config.bingo?.maxStealsPerTeam ?? 3));
      if (!Array.isArray(parsed.runtime.teamStealsLeft) || parsed.runtime.teamStealsLeft.length < 2) {
        parsed.runtime.teamStealsLeft = [defMaxSteals, defMaxSteals];
      } else if (
        upgradedBingoV5 &&
        Object.keys(parsed.runtime.bingoOwners || {}).length === 0 &&
        Number(parsed.runtime.teamStealsLeft[0]) === 2 &&
        Number(parsed.runtime.teamStealsLeft[1]) === 2 &&
        defMaxSteals === 3
      ) {
        parsed.runtime.teamStealsLeft = [3, 3];
      }
      if (!Array.isArray(parsed.runtime.numbersExtraPickQueue)) {
        parsed.runtime.numbersExtraPickQueue = [];
      }
      parsed.runtime.numbersExtraPickReturnToTrade = Boolean(parsed.runtime.numbersExtraPickReturnToTrade);
      if (!Array.isArray(parsed.runtime.usedBackupIds)) {
        parsed.runtime.usedBackupIds = [];
      }
      if (parsed.runtime.numbersPhase !== "trade" || !parsed.runtime.captainNumbersAction || typeof parsed.runtime.captainNumbersAction !== "object") {
        parsed.runtime.captainNumbersAction = null;
      }
      if (!Number.isFinite(Number(parsed.runtime.auctionBidPulseId))) {
        parsed.runtime.auctionBidPulseId = 0;
      }
      if (parsed.runtime.activeControlTeamIdx !== 0 && parsed.runtime.activeControlTeamIdx !== 1) {
        parsed.runtime.activeControlTeamIdx = 0;
      }
      if (!parsed.runtime.auctionEscrow || typeof parsed.runtime.auctionEscrow !== "object") {
        parsed.runtime.auctionEscrow = { teamIdx: null, amount: 0 };
      }
      if (parsed.runtime.auctionStage === "grid") parsed.runtime.auctionStage = "pick";
      if (parsed.runtime.auctionStage === "bidding" && !parsed.runtime.auctionActiveCatId) {
        parsed.runtime.auctionStage = "pick";
      }
      parsed.runtime.spotlightBoardPeek = false;
      parsed.runtime.cluesFirstLockUntil = Number(parsed.runtime.cluesFirstLockUntil || 0);
      delete parsed.runtime.abcdExpanded;
      delete parsed.runtime.cluesFreeRevealBonus;
      ensureActiveBoostArrays(parsed.runtime);
      ensureAuctionWalletRuntime(parsed.runtime, parsed.config);
      ensureMatchStats(parsed.runtime);
      return parsed;
    } catch {
      return { config: defConfig, runtime: buildFreshRuntime(defConfig) };
    }
  }

  let state = loadState();
  let activeBingoCellKey = null;
  let auctionTimerHandle = null;
  let auctionRouletteInterval = null;
  let auctionRouletteTimeout = null;
  let toolCoinTimeout = null;
  let toolDiceInterval = null;
  let toolNumInterval = null;
  let scoreboardRenderSeq = 0;
  let docksRenderSeq = 0;
  let lobbyRenderSeq = 0;
  let spotlightRenderSeq = 0;
  let auctionTimeLeft = state.config.auction.timerSeconds || 10;
  let lastAuctionTimerWholeSec = -1;
  let auctionTimerExpiredNotified = false;
  let numbersTradeFirstId = null;
  let numbersTradeTopup = { fromIdx: 0, amount: 0 };
  let orderSelectedIdx = null;
  let orderDragIdx = null;
  let pairSelectedLeft = null;
  let lastLocalEstimateInputAt = 0;
  let lastRenderedQuestionKey = "";
  let luckResolveTimer = null;
  let numbersActionMode = null; // { kind: "lock"|"force-swap"|"secret-peek", teamIdx, firstTileId: null }
  let numbersIsShuffling = false;
  let lastClaimedBingoKey = null;
  let lastUnblurredClueIdx = -1;
  let lastRevealedNumTileId = null;
  let editorTab = "general";
  let editorLifelineMode = "bingo";
  let editorSelectedBingoKey = "0-0";
  let editorExpandedAuctionIdx = -1;
  let activeToolTab = "coin";
  let netModalTab = "host";
  let toolWheelItems = ["⚡ Team 1", "🔥 Team 2", "🎯 Powtórz", "⭐ Bonus"];
  let lastRenderedCoinFlipId = 0;
  let lastRenderedWheelSpinId = 0;
  let wheelAnimRaf = null;
  let wheelCurrentAngle = 0;
  let lastQTimerWholeSec = -1;
  let qTimerExpiredNotified = false;
  let pendingGateTeamImage = "";
  let pendingGateAvatar = "";
  let selectedGateTeamIdx = 0;
  let gateRoomProbeInfo = null;
  let hostPreviewMode = false;
  let autoZoomEnabled = true;
  let activeControlTeamIdx = Number(state.runtime?.activeControlTeamIdx || 0); // Zsynchronizowana aktywna drużyna (Tab / Z)
  let pendingDirectCropRequest = null;
  let scoreEditTeamIdx = 0;
  let walletEditTeamIdx = 0;
  let streakEditTeamIdx = 0;
  let localBoardPeek = false;
  let lastCluesLockWholeSec = 0;
  let bingoBonusHighlightTimer = null;
  let displayedTeamScores = [
    Number(state?.config?.teams?.[0]?.score || 0),
    Number(state?.config?.teams?.[1]?.score || 0)
  ];
  const scoreRollRafs = [null, null];
  let lastAnimatedBidPulseId = Number(state?.runtime?.auctionBidPulseId || 0);
  let lastActiveViewName = String(state?.runtime?.view || "lobby");
  let lastAuctionStageName = String(state?.runtime?.auctionStage || "pick");
  // Prywatny podgląd odpowiedzi — NIGDY nie jest wysyłany do graczy!
  const hostLocalPeek = { bingo: false, clues: false, auction: false };

  function getMaxStealsPerTeam() {
    return Math.max(0, Number(state.config.bingo?.maxStealsPerTeam ?? 3));
  }

  function getFourCluesWrongPenaltyRatio() {
    const r = Number(state.config.fourClues?.wrongPenaltyRatio ?? 0.5);
    return Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 0.5;
  }

  function getFourCluesWrongPenalty(basePts, mult = 1) {
    return Math.round(Number(basePts || 0) * getFourCluesWrongPenaltyRatio() * Number(mult || 1));
  }

  function getTeamStealsLeft(teamIdx) {
    if (!Array.isArray(state.runtime.teamStealsLeft)) {
      const m = getMaxStealsPerTeam();
      state.runtime.teamStealsLeft = [m, m];
    }
    return Math.max(0, Number(state.runtime.teamStealsLeft[teamIdx] ?? getMaxStealsPerTeam()));
  }

  function consumeTeamSteal(teamIdx) {
    const cur = getTeamStealsLeft(teamIdx);
    state.runtime.teamStealsLeft[teamIdx] = Math.max(0, cur - 1);
  }

  function isQuestionActive() {
    if (state.runtime.bingoActiveKey) return true;
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") return true;
    if (
      state.runtime.view === "clues" &&
      !state.runtime.cluesAnswerShown &&
      Array.isArray(state.runtime.cluesRevealed) &&
      state.runtime.cluesRevealed.some(Boolean)
    ) {
      return true;
    }
    return false;
  }

  function autoResetTimerIfIdle() {
    if (!window.TurniejNet?.isHost()) return;
    if (!isQuestionActive()) {
      resetQuestionTimer(null, false);
      window.TurniejNet?.clearAllFocusAway();
    }
  }

  function switchActiveControlTeam(explicitIdx = null) {
    activeControlTeamIdx = explicitIdx !== null ? (Number(explicitIdx) === 1 ? 1 : 0) : activeControlTeamIdx === 0 ? 1 : 0;
    state.runtime.activeControlTeamIdx = activeControlTeamIdx;
    if (state.runtime.view === "numbers") {
      state.runtime.numbersTurnIdx = activeControlTeamIdx;
    }
    const t = state.config.teams[activeControlTeamIdx];
    SoundFX.click();
    saveState();
    renderScoreboardBar();
    renderPlayersDocks();
    if (state.runtime.view === "numbers") renderNumbersGame();
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") renderAuction();
    if (t) toast(`🎯 Aktywna drużyna (Tab): ${t.icon} ${t.name} (Enter = +, Bksp = -)`, t.color);
  }

  function hasTeamDouble(teamIdx) {
    ensureActiveBoostArrays();
    return Boolean(state.runtime.activeDoubleTeams[teamIdx]);
  }

  function setTeamDouble(teamIdx, val) {
    ensureActiveBoostArrays();
    if (teamIdx === 0 || teamIdx === 1) state.runtime.activeDoubleTeams[teamIdx] = Boolean(val);
  }

  function hasTeamShield(teamIdx) {
    ensureActiveBoostArrays();
    return Boolean(state.runtime.activeShieldTeams[teamIdx]);
  }

  function setTeamShield(teamIdx, val) {
    ensureActiveBoostArrays();
    if (teamIdx === 0 || teamIdx === 1) state.runtime.activeShieldTeams[teamIdx] = Boolean(val);
  }

  function consumeTeamShield(teamIdx) {
    if (hasTeamShield(teamIdx)) {
      setTeamShield(teamIdx, false);
      return true;
    }
    return false;
  }

  function cancelAuctionRoulette() {
    if (auctionRouletteInterval) {
      clearInterval(auctionRouletteInterval);
      auctionRouletteInterval = null;
    }
    if (auctionRouletteTimeout) {
      clearTimeout(auctionRouletteTimeout);
      auctionRouletteTimeout = null;
    }
  }

  function cancelToolsTimers() {
    if (toolCoinTimeout) {
      clearTimeout(toolCoinTimeout);
      toolCoinTimeout = null;
    }
    if (toolDiceInterval) {
      clearInterval(toolDiceInterval);
      toolDiceInterval = null;
    }
    if (toolNumInterval) {
      clearInterval(toolNumInterval);
      toolNumInterval = null;
    }
  }

  function getOptionLetter(idx) {
    return String.fromCharCode(65 + Number(idx));
  }

  function getItemOptionsList(item) {
    if (!item || !Array.isArray(item.options)) return [];
    return item.options
      .map((raw, idx) => ({ idx, letter: getOptionLetter(idx), text: String(raw || "").trim() }))
      .filter((o) => o.text.length > 0);
  }

  function hasVisibleAbcd(item) {
    return getItemOptionsList(item).length >= 2;
  }

  function getFourCluesTimerDuration() {
    return Math.max(5, Math.min(300, Number(state.config.meta?.fourCluesTimerSeconds || 15)));
  }

  function getCluesBuzzerLockRemainingMs() {
    if (state?.runtime?.view !== "clues" || state?.runtime?.cluesAnswerShown) return 0;
    const until = Number(state?.runtime?.cluesFirstLockUntil || 0);
    if (!until) return 0;
    return Math.max(0, until - Date.now());
  }

  function getCluesBuzzerLockRemainingSec() {
    const ms = getCluesBuzzerLockRemainingMs();
    return ms > 0 ? Math.ceil(ms / 1000) : 0;
  }

  function getQuestionTimerDurationForItem(item) {
    const base = Math.max(5, Number(state.config.meta?.answerTimerSeconds || 30));
    if (!item || typeof item !== "object") return base;
    if (hasOrderBlocks(item) || hasMatchPairs(item)) return base + 20;
    if (hasEstimateQuestion(item) || (hasVisibleAbcd(item) && getItemOptionsList(item).length >= 5)) return base + 15;
    return base;
  }

  function stripClueEmojis(raw) {
    return String(raw || "")
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[-–—•:\s]+/, "")
      .trim();
  }

  function getMicButtonTooltip(baseLabel = "Mikrofon") {
    const isDiscord = Boolean(window.TurniejNet?.isDiscordVoiceMode?.());
    return isDiscord
      ? `🎙️ ${baseLabel} (Tryb Discord — podświetlenie bez dźwięku)`
      : `🎙️ ${baseLabel} (przesyłanie dźwięku przez stronę)`;
  }

  function getActiveQuestionSignature() {
    if (state.runtime.bingoActiveKey) {
      const c = state.config.bingo?.cells?.[state.runtime.bingoActiveKey];
      return `bingo:${state.runtime.bingoActiveKey}:${c?.question || ""}`;
    }
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId) {
      return `auction:${state.runtime.auctionActiveCatId}`;
    }
    return "";
  }

  function getInteractiveQuestionControllerTeamIdx() {
    if (state.runtime.bingoActiveKey) {
      if (state.runtime.bingoAnswerShown) return -1;
      const offer = state.runtime.bingoStealOffer;
      if (offer) {
        if (offer.phase === "offer") return -1;
        if (offer.phase === "answering") return Number(offer.rivalTeamIdx);
      }
      const ctrl = Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0);
      return ctrl === 1 ? 1 : 0;
    }
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId) {
      if (state.runtime.auctionAnswerShown) return -1;
      const ctrl = Number(state.runtime.activeControlTeamIdx ?? state.runtime.auctionLeaderIdx ?? -1);
      if (ctrl === 0 || ctrl === 1) return ctrl;
      return -1;
    }
    return -1;
  }

  function canLocalPlayerControlQuestion() {
    if (!window.TurniejNet || window.TurniejNet.isHost()) return false;
    const ctrlTeam = getInteractiveQuestionControllerTeamIdx();
    if (ctrlTeam !== 0 && ctrlTeam !== 1) return false;
    const myTeam = Number(window.TurniejNet.getMySlot()?.teamIdx ?? -1);
    return myTeam === ctrlTeam;
  }

  function canLocalCaptainControlQuestion() {
    return canLocalPlayerControlQuestion();
  }

  function buildCaptainControlBarHtml(canCapCtrl, isHost, showAns, labelText = "🎮 Twoja drużyna steruje — Host zatwierdza") {
    if (isHost || showAns) return "";
    if (canCapCtrl) {
      return `<div class="captain-control-bar"><span class="captain-control-pill">${esc(labelText)}</span></div>`;
    }
    const ctrlIdx = getInteractiveQuestionControllerTeamIdx();
    if (ctrlIdx === 0 || ctrlIdx === 1) {
      const ctrlTeam = state.config.teams[ctrlIdx];
      return `<div class="captain-control-bar"><span class="captain-readonly-pill">👀 Podgląd — steruje ${esc(ctrlTeam?.icon || "")} ${esc(ctrlTeam?.name || "Drużyna")}</span></div>`;
    }
    return "";
  }

  function parseEstimateInputValue(rawVal) {
    if (rawVal === null || rawVal === undefined) return { kind: "empty", value: null };
    const norm = String(rawVal).trim().replace(/\s+/g, "").replace(/,/g, ".");
    if (norm === "") return { kind: "empty", value: null };
    if (/^[+-]?\.?$/.test(norm)) return { kind: "partial", value: null };
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(norm)) return { kind: "invalid", value: null };
    const num = Number(norm);
    if (!Number.isFinite(num) || Math.abs(num) > 1e9) return { kind: "invalid", value: null };
    return { kind: "valid", value: num };
  }

  function flushCaptainEstimateInput(el) {
    if (!el || !(el.id === "input-estimate-guess" || el.dataset?.estimateInput)) return;
    if (window.TurniejNet?.isHost() || !canLocalCaptainControlQuestion() || state.runtime.estimateChecked) return;
    const res = parseEstimateInputValue(el.value);
    if (res.kind === "empty" || res.kind === "valid") {
      lastLocalEstimateInputAt = Date.now();
      state.runtime.estimateGuess = res.value;
      window.TurniejNet.sendCaptainAnswerInput({ kind: "estimate", value: res.value, flush: true });
    }
  }

  function captureFocusedEstimateInput() {
    const ae = document.activeElement;
    if (!ae || !(ae.dataset?.estimateInput || ae.id === "input-estimate-guess")) return null;
    const inSpotlight = Boolean(ae.closest("#spotlight-modal"));
    let selStart = null;
    let selEnd = null;
    try {
      selStart = ae.selectionStart;
      selEnd = ae.selectionEnd;
    } catch {}
    return { inSpotlight, value: ae.value, selStart, selEnd, qSig: getActiveQuestionSignature() };
  }

  function restoreFocusedEstimateInput(snap) {
    if (!snap) return;
    if (snap.qSig !== getActiveQuestionSignature()) return;
    const nextInp = snap.inSpotlight
      ? $("#spotlight-modal:not(.hidden) [data-estimate-input]")
      : $("#auction-stage-question:not(.hidden) [data-estimate-input]");
    if (!nextInp) return;
    if (Date.now() - lastLocalEstimateInputAt < 1200) {
      nextInp.value = snap.value;
    }
    try {
      nextInp.focus({ preventScroll: true });
      if (snap.selStart !== null && snap.selEnd !== null && typeof nextInp.setSelectionRange === "function") {
        const maxPos = nextInp.value.length;
        const sStart = Math.max(0, Math.min(maxPos, Number(snap.selStart)));
        const sEnd = Math.max(sStart, Math.min(maxPos, Number(snap.selEnd)));
        nextInp.setSelectionRange(sStart, sEnd);
      }
    } catch {}
  }

  function getLifelineAccessState(tIdx, mode, ll, opts = {}) {
    if (!ll) {
      return { allowed: false, reason: "used", lockCls: "", badgeHtml: "", tip: "" };
    }
    const asHost = Boolean(opts.asHost);
    const charges = getLifelineCharges(ll);
    if (ll.used || charges <= 0) {
      return {
        allowed: false,
        reason: "used",
        lockCls: "",
        badgeHtml: "",
        tip: asHost ? "Zużyte koło (kliknij, aby przywrócić)" : "Zużyte koło ratunkowe (nie można cofnąć)"
      };
    }

    if (!asHost) {
      const viewerTeamIdx = opts.viewerTeamIdx !== undefined ? Number(opts.viewerTeamIdx) : Number(window.TurniejNet?.getMySlot()?.teamIdx ?? -1);
      const viewerIsCaptain = opts.viewerIsCaptain !== undefined ? Boolean(opts.viewerIsCaptain) : Boolean(window.TurniejNet?.isCaptain());

      if (viewerTeamIdx !== tIdx) {
        return {
          allowed: false,
          reason: "not-my-team",
          lockCls: "",
          badgeHtml: "",
          tip: ll.desc || ll.name
        };
      }

      if (!viewerIsCaptain) {
        return {
          allowed: false,
          reason: "captain-only",
          lockCls: "is-captain-only-locked",
          badgeHtml: `<span class="ll-lock-tag is-captain">👑 Kapitan</span>`,
          tip: "👑 Tylko Kapitan może aktywować koła ratunkowe"
        };
      }
    }

    const view = state.runtime.view;
    const inPlayableMode = ["bingo", "clues", "auction", "numbers"].includes(view);
    if (!inPlayableMode || mode !== getActiveLifelineMode()) {
      return {
        allowed: false,
        reason: "phase-locked",
        lockCls: "is-phase-locked",
        badgeHtml: `<span class="ll-lock-tag is-phase">🔒 W grze</span>`,
        tip: "Koła ratunkowe można aktywować podczas rozgrywki!"
      };
    }

    const timing = getLifelineTiming(ll);

    if (mode === "bingo") {
      const offer = state.runtime.bingoStealOffer;
      if (offer?.phase === "offer") {
        return {
          allowed: false,
          reason: "turn-locked",
          lockCls: "is-turn-locked",
          badgeHtml: `<span class="ll-lock-tag is-turn">⏳ Kradzież</span>`,
          tip: "⏳ Najpierw decyzja o Kradzieży — koła są chwilowo zablokowane!"
        };
      }
      if (offer?.phase === "answering") {
        if (Number(offer.rivalTeamIdx) !== tIdx) {
          return {
            allowed: false,
            reason: "turn-locked",
            lockCls: "is-turn-locked",
            badgeHtml: `<span class="ll-lock-tag is-turn">⏳ Tura rywala</span>`,
            tip: "⏳ Tura drużyny kradnącej — poczekaj na swoją kolej!"
          };
        }
      } else {
        const ctrlIdx = Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0);
        if (ctrlIdx !== tIdx) {
          return {
            allowed: false,
            reason: "turn-locked",
            lockCls: "is-turn-locked",
            badgeHtml: `<span class="ll-lock-tag is-turn">⏳ Tura rywala</span>`,
            tip: asHost
              ? "⏳ Tura drugiej drużyny — wciśnij TAB, aby przełączyć aktywną drużynę!"
              : "⏳ Tura rywala — aktywna drużyna (Tab) używa kół w Bingo!"
          };
        }
      }

      const hasOpenBingoQ = Boolean(state.runtime.bingoActiveKey);
      // ⚡ PRZED (np. Punkty x2) — wyłącznie PRZED otwarciem pola Bingo!
      if (timing === "before") {
        if (hasOpenBingoQ) {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Przed pytaniem</span>`,
            tip: "🔒 Koło PRZED trzeba aktywować przed otwarciem pola Bingo!"
          };
        }
      } else {
        // ❓ W TRAKCIE (np. 50/50, Zmiana Pytania) — wyłącznie PO otwarciu pola Bingo!
        if (!hasOpenBingoQ) {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Na pytaniu</span>`,
            tip: "🔒 To koło działa dopiero po otwarciu pola Bingo!"
          };
        }
        if (
          state.runtime.bingoAnswerShown ||
          state.runtime.orderCheckResult ||
          state.runtime.pairCheckResult ||
          state.runtime.estimateChecked ||
          state.runtime.luckState?.resolved
        ) {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Sprawdzono</span>`,
            tip: "🔒 Pytanie zostało już sprawdzone lub odsłonięte!"
          };
        }
        if (isSwapQuestionLifeline(ll) && offer?.phase === "answering") {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Kradzież</span>`,
            tip: "🔒 Podczas kradzieży nie można zmieniać pytania!"
          };
        }
        if (isHintLifeline(ll)) {
          const cell = state.config.bingo.cells[state.runtime.bingoActiveKey];
          const ls = state.runtime.luckState;
          const canHintLuck =
            hasLuckGame(cell) &&
            ls &&
            !ls.resolved &&
            (ls.kind === "chests3" || ls.kind === "vaults4") &&
            Array.isArray(ls.items) &&
            ls.items.some((it) => !it.eliminated && (it.win === false || Number(it.pts || 0) < 0));
          const canHintOrder = hasOrderBlocks(cell) && (state.runtime.orderBlocks || []).filter((b) => !b.locked).length > 1;
          const canHintPairs = hasMatchPairs(cell) && (state.runtime.pairLockedLefts || []).length < getItemMatchPairs(cell).length;
          const canHintEst = hasEstimateQuestion(cell) && !state.runtime.estimateHintUsed;
          const canHintAbcd = hasVisibleAbcd(cell) && !hasTrueFalse(cell) && getItemOptionsList(cell).filter((o) => !(state.runtime.abcdEliminated || []).includes(o.letter)).length > 2;
          if (!canHintLuck && !canHintOrder && !canHintPairs && !canHintEst && !canHintAbcd) {
            return {
              allowed: false,
              reason: "phase-locked",
              lockCls: "is-phase-locked",
              badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Brak opcji</span>`,
              tip: "💡 50/50 nie działa na tym typie pytania (lub podpowiedź została już użyta)!"
            };
          }
        }
      }
    } else if (mode === "clues") {
      // mode === "clues" celowo pozwala OBU drużynom korzystać z kół niezależnie, z poszanowaniem PRZED / W TRAKCIE!
      if (state.runtime.cluesAnswerShown) {
        return {
          allowed: false,
          reason: "phase-locked",
          lockCls: "is-phase-locked",
          badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Koniec rundy</span>`,
          tip: "🔒 Ta runda 4 Materiałów została już zakończona — przejdź do następnej!"
        };
      }
      const revealedArr = Array.isArray(state.runtime.cluesRevealed) ? state.runtime.cluesRevealed : [false, false, false, false];
      const anyRevealed = revealedArr.some(Boolean);
      const anyHidden = revealedArr.some((v) => !v);
      if (timing === "before") {
        // ⚡ PRZED (Punkty x2, Druga Szansa) — wyłącznie PRZED odsłonięciem 1. podpowiedzi!
        if (anyRevealed) {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Przed 1. kartą</span>`,
            tip: "🔒 Koło PRZED trzeba aktywować przed odsłonięciem 1. podpowiedzi!"
          };
        }
      } else {
        // ❓ W TRAKCIE (Ekstra Materiał) — wyłącznie PO odsłonięciu 1. podpowiedzi!
        if (!anyRevealed) {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Po 1. karcie</span>`,
            tip: "🔒 To koło działa dopiero po odsłonięciu 1. podpowiedzi!"
          };
        }
        if (isExtraClueLifeline(ll) && !anyHidden) {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Wszystko odkryte</span>`,
            tip: "🔍 Wszystkie 4 podpowiedzi są już odsłonięte!"
          };
        }
      }
    } else if (mode === "auction") {
      if (state.runtime.auctionStage === "question") {
        const qCtrlIdx = Number(state.runtime.activeControlTeamIdx ?? state.runtime.auctionLeaderIdx ?? -1);
        if ((qCtrlIdx === 0 || qCtrlIdx === 1) && qCtrlIdx !== tIdx) {
          return {
            allowed: false,
            reason: "turn-locked",
            lockCls: "is-turn-locked",
            badgeHtml: `<span class="ll-lock-tag is-turn">⏳ Tura rywala</span>`,
            tip: asHost
              ? "⏳ Aktywna jest druga drużyna — wciśnij TAB, aby przełączyć!"
              : "⏳ Odpowiada aktywna drużyna (Tab) — poczekaj na swoją kolej!"
          };
        }
        // ⚡ PRZED (Punkty x2, Bezpieczny Zakład) — zablokowane, gdy pytanie jest już widoczne!
        if (timing === "before") {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Przed pytaniem</span>`,
            tip: "🔒 Koło PRZED trzeba aktywować podczas wyboru lub licytacji (przed pytaniem)!"
          };
        }
        if (
          isHintLifeline(ll) &&
          (state.runtime.auctionAnswerShown ||
            state.runtime.orderCheckResult ||
            state.runtime.pairCheckResult ||
            state.runtime.estimateChecked)
        ) {
          return {
            allowed: false,
            reason: "phase-locked",
            lockCls: "is-phase-locked",
            badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Sprawdzono</span>`,
            tip: "🔒 Pytanie zostało już sprawdzone lub odsłonięte!"
          };
        }
      } else if (isExtraTimeLifeline(ll) || timing === "during") {
        return {
          allowed: false,
          reason: "phase-locked",
          lockCls: "is-phase-locked",
          badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Na pytaniu</span>`,
          tip: "🔒 To koło działa dopiero podczas aktywnego pytania!"
        };
      }
    } else if (mode === "numbers") {
      if (state.runtime.numbersPhase !== "trade") {
        return {
          allowed: false,
          reason: "phase-locked",
          lockCls: "is-phase-locked",
          badgeHtml: `<span class="ll-lock-tag is-phase">🔒 Na Targu</span>`,
          tip: "🔒 Koła w Numerkach są dostępne wyłącznie na Stole Targowania!"
        };
      }
      const cna = state.runtime.captainNumbersAction;
      if (cna) {
        const isOther = Number(cna.teamIdx) !== tIdx;
        return {
          allowed: false,
          reason: "turn-locked",
          lockCls: "is-turn-locked",
          badgeHtml: `<span class="ll-lock-tag is-turn">${isOther ? "⏳ Rywal wybiera" : "⏳ Wybierz kartę"}</span>`,
          tip: isOther
            ? "⏳ Rywal właśnie wybiera kartę kołem ratunkowym — poczekaj chwilę!"
            : "⏳ Najpierw dokończ wybór karty na Stole Targowania!"
        };
      }
      const ctrlIdx = Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0);
      if (ctrlIdx !== tIdx) {
        return {
          allowed: false,
          reason: "turn-locked",
          lockCls: "is-turn-locked",
          badgeHtml: `<span class="ll-lock-tag is-turn">⏳ Tura rywala</span>`,
          tip: asHost
            ? "⏳ Tura drugiej drużyny — wciśnij TAB, aby przełączyć aktywną drużynę!"
            : "⏳ Tura rywala — aktywna drużyna (Tab) używa kół na Stole Targowania!"
        };
      }
    }

    if (isDoubleLifeline(ll) && hasTeamDouble(tIdx)) {
      return {
        allowed: false,
        reason: "phase-locked",
        lockCls: "is-phase-locked",
        badgeHtml: `<span class="ll-lock-tag is-phase">⚡ Aktywne</span>`,
        tip: "⚡ Mnożnik 2× jest już aktywny dla tej drużyny!"
      };
    }
    if (isShieldLifeline(ll) && hasTeamShield(tIdx)) {
      return {
        allowed: false,
        reason: "phase-locked",
        lockCls: "is-phase-locked",
        badgeHtml: `<span class="ll-lock-tag is-phase">🛡️ Aktywne</span>`,
        tip: "🛡️ Tarcza ochronna jest już aktywna dla tej drużyny!"
      };
    }

    return {
      allowed: true,
      reason: "ok",
      lockCls: "",
      badgeHtml: "",
      tip: asHost ? ll.desc || ll.name : `👑 Kliknij, aby AKTYWOWAĆ (bez cofania!): ${ll.desc || ll.name}`
    };
  }

  function buildAbcdGridHtml(item, showAns = false) {
    if (!hasVisibleAbcd(item)) return "";
    const opts = getItemOptionsList(item);
    const sel = state.runtime.abcdSelected;
    const elim = Array.isArray(state.runtime.abcdEliminated) ? state.runtime.abcdEliminated : [];
    const correct = String(item.correctOption || "").toUpperCase();
    const isHost = Boolean(window.TurniejNet?.isHost());
    const canCapCtrl = canLocalCaptainControlQuestion() && !showAns;
    const canInteract = isHost || canCapCtrl;

    const isOdd = opts.length >= 3 && opts.length % 2 === 1;
    const ctrlBar = buildCaptainControlBarHtml(canCapCtrl, isHost, showAns, "🎮 Twoja drużyna steruje — zaznacz odpowiedź (Host zatwierdza)");
    return `
      ${ctrlBar}
      <div class="abcd-grid ${opts.length > 4 ? "many-opts" : ""} ${isOdd ? "odd-count" : ""} ${canCapCtrl ? "is-captain-interactive" : !isHost ? "is-readonly-puzzle" : ""}">
        ${opts
          .map(({ letter: lt, text }) => {
            const isElim = elim.includes(lt);
            const isSel = sel === lt;
            const isCor = showAns && correct === lt;
            const isWrg = showAns && isSel && correct && correct !== lt;
            const sug = getSuggestionMeta("abcd", lt);
            const showConfirmTag = isHost && isSel && !showAns && Boolean(correct);
            return `
              <button class="abcd-option ${isSel ? "is-selected" : ""} ${isElim ? "is-eliminated" : ""} ${isCor ? "is-correct" : ""} ${isWrg ? "is-wrong" : ""} ${sug.cls}" data-abcd-pick="${lt}" ${!canInteract || isElim ? "disabled" : ""}>
                ${sug.badges}
                <span class="abcd-letter">${lt}</span>
                <span style="flex:1">${esc(text)}</span>
                ${showConfirmTag ? `<span class="opt-confirm-tag">✓ Kliknij = SPRAWDŹ</span>` : ""}
              </button>
            `;
          })
          .join("")}
      </div>
    `;
  }

  // -------------------- PYTANIA KOLEJNOŚCIOWE (BLOCZKI DO UŁOŻENIA) --------------------
  function getItemOrderList(item) {
    if (!item || !Array.isArray(item.orderItems)) return [];
    return item.orderItems.map((x) => String(x || "").trim()).filter(Boolean);
  }

  function hasOrderBlocks(item) {
    return getItemOrderList(item).length >= 2;
  }

  function initOrderBlocksForItem(item) {
    orderSelectedIdx = null;
    orderDragIdx = null;
    state.runtime.orderCheckResult = null;
    const list = getItemOrderList(item);
    if (list.length < 2) {
      state.runtime.orderBlocks = [];
      return;
    }
    const shuffled = list.map((text) => ({ text, locked: false }));
    for (let attempt = 0; attempt < 8; attempt++) {
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      const sameAsSolution = shuffled.every((b, i) => b.text === list[i]);
      if (!sameAsSolution) break;
    }
    if (shuffled.every((b, i) => b.text === list[i]) && shuffled.length >= 2) {
      [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
    }
    state.runtime.orderBlocks = shuffled;
  }

  function evaluateOrderBlocks(item, silent = false) {
    const solution = getItemOrderList(item);
    const blocks = Array.isArray(state.runtime.orderBlocks) ? state.runtime.orderBlocks : [];
    if (solution.length < 2 || blocks.length !== solution.length) return null;
    let score = 0;
    const marks = blocks.map((b, idx) => {
      const ok = b.text === solution[idx];
      if (ok) score++;
      const correctPos = solution.indexOf(b.text) + 1;
      return { ok, correctPos };
    });
    const res = { score, total: solution.length, marks };
    state.runtime.orderCheckResult = res;
    if (!silent) {
      if (score === solution.length) {
        SoundFX.correct();
        toast(`✅ IDEALNA KOLEJNOŚĆ! (${score}/${solution.length}) — kliknij Enter, aby zaliczyć!`, "#10b981");
      } else {
        SoundFX.wrong();
        toast(`❌ Trafiono ${score}/${solution.length} pozycji!`, "#ef4444");
      }
    }
    return res;
  }

  function getActiveInteractiveQuestionItem() {
    if (state.runtime.bingoActiveKey) {
      return state.config.bingo.cells[state.runtime.bingoActiveKey] || null;
    }
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId) {
      return state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId) || null;
    }
    return null;
  }

  function rerenderActiveQuestionViews() {
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") renderAuction();
    if (
      state.runtime.orderCheckResult ||
      state.runtime.pairCheckResult ||
      state.runtime.estimateChecked ||
      state.runtime.bingoAnswerShown ||
      state.runtime.auctionAnswerShown
    ) {
      renderPlayersDocks();
    }
  }

  function swapOrderBlocks(idxA, idxB) {
    if (!window.TurniejNet?.isHost()) return;
    const blocks = state.runtime.orderBlocks;
    if (!Array.isArray(blocks) || idxA < 0 || idxB < 0 || idxA >= blocks.length || idxB >= blocks.length || idxA === idxB) return;
    if (blocks[idxA]?.locked || blocks[idxB]?.locked) {
      SoundFX.wrong();
      return toast("🔒 Ten bloczek jest zablokowany na właściwym miejscu przez podpowiedź!", "#fbbf24");
    }
    [blocks[idxA], blocks[idxB]] = [blocks[idxB], blocks[idxA]];
    state.runtime.orderCheckResult = null;
    orderSelectedIdx = null;
    SoundFX.swap();
    saveState();
    rerenderActiveQuestionViews();
  }

  function moveOrderBlock(idx, dir) {
    const blocks = state.runtime.orderBlocks;
    if (!Array.isArray(blocks) || !blocks[idx] || blocks[idx].locked) return;
    let target = idx + dir;
    while (target >= 0 && target < blocks.length && blocks[target]?.locked) {
      target += dir;
    }
    if (target >= 0 && target < blocks.length) {
      swapOrderBlocks(idx, target);
    }
  }

  function reshuffleUnlockedOrderBlocks(item) {
    const blocks = Array.isArray(state.runtime.orderBlocks) ? state.runtime.orderBlocks : [];
    const unlockedIdx = [];
    const unlockedItems = [];
    blocks.forEach((b, i) => {
      if (!b.locked) {
        unlockedIdx.push(i);
        unlockedItems.push({ text: b.text, locked: false });
      }
    });
    if (unlockedIdx.length < 2) {
      if (!blocks.length && item) initOrderBlocksForItem(item);
      return;
    }
    const prevTexts = unlockedItems.map((b) => b.text);
    const solution = getItemOrderList(item);
    for (let attempt = 0; attempt < 8; attempt++) {
      for (let i = unlockedItems.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [unlockedItems[i], unlockedItems[j]] = [unlockedItems[j], unlockedItems[i]];
      }
      const changed = unlockedItems.some((b, i) => b.text !== prevTexts[i]);
      const matchesSol = solution.length === blocks.length && unlockedIdx.every((slotIdx, k) => unlockedItems[k].text === solution[slotIdx]);
      if (changed && !matchesSol) break;
    }
    if (unlockedItems.every((b, i) => b.text === prevTexts[i]) && unlockedItems.length >= 2) {
      [unlockedItems[0], unlockedItems[1]] = [unlockedItems[1], unlockedItems[0]];
    }
    unlockedIdx.forEach((slotIdx, k) => {
      blocks[slotIdx] = unlockedItems[k];
    });
    state.runtime.orderCheckResult = null;
    orderSelectedIdx = null;
    orderDragIdx = null;
  }

  function buildOrderBlocksHtml(item, showAns = false, omitIds = false) {
    const blocks = Array.isArray(state.runtime.orderBlocks) ? state.runtime.orderBlocks : [];
    if (blocks.length < 2) return "";
    const isHost = Boolean(window.TurniejNet?.isHost());
    const isStealOffer = state.runtime.bingoStealOffer?.phase === "offer";
    const check = state.runtime.orderCheckResult;
    const canCapCtrl = canLocalCaptainControlQuestion() && !check && !showAns && !isStealOffer;
    const canArrange = (isHost && !isStealOffer) || canCapCtrl;
    const hintText = String(item?.orderHint || "Ułóż bloczki w odpowiedniej kolejności (od #1 do końca)");

    const itemsHtml = blocks
      .map((blk, idx) => {
        const mark = check?.marks?.[idx] || null;
        const isLocked = Boolean(blk.locked);
        const isSel = canArrange && orderSelectedIdx === idx;
        const statusCls = mark ? (mark.ok ? "is-correct" : "is-wrong") : isLocked ? "is-locked" : "";
        return `
          <div class="order-block-row ${statusCls} ${isSel ? "is-selected" : ""} ${canArrange && !isLocked ? "is-draggable" : ""}"
               ${canArrange && !isLocked ? `draggable="true" data-order-drag="${idx}"` : ""}
               data-order-slot="${idx}">
            <div class="order-block-num">${idx + 1}</div>
            ${canArrange && !isLocked ? `<span class="order-drag-handle" title="Przeciągnij lub kliknij dwa bloczki, aby zamienić">⠿</span>` : ""}
            <div class="order-block-text">${esc(blk.text)}</div>
            <div class="order-block-right">
              ${isLocked ? `<span class="order-lock-badge" title="Ustawione podpowiedzią 50/50">🔒 PEWNIAK</span>` : ""}
              ${
                mark
                  ? mark.ok
                    ? `<span class="order-mark-badge ok">✅ #${idx + 1}</span>`
                    : `<span class="order-mark-badge wrong">❌ powinno być #${mark.correctPos}</span>`
                  : ""
              }
              ${
                canArrange && !isLocked
                  ? `<div class="order-move-btns">
                      <button type="button" class="btn btn-xs btn-secondary" data-order-move="${idx}:-1" ${idx === 0 ? "disabled" : ""} title="Przesuń w górę">▲</button>
                      <button type="button" class="btn btn-xs btn-secondary" data-order-move="${idx}:1" ${idx === blocks.length - 1 ? "disabled" : ""} title="Przesuń w dół">▼</button>
                    </div>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");

    const resultPill = check
      ? `<span class="order-result-pill ${check.score === check.total ? "is-perfect" : "is-partial"}">${
          check.score === check.total ? `🎉 ${check.score}/${check.total} IDEALNIE!` : `📊 Trafiono ${check.score}/${check.total}`
        }</span>`
      : "";

    return `
      <div class="order-puzzle-box ${canCapCtrl ? "is-captain-interactive" : !isHost ? "is-readonly-puzzle" : ""}">
        <div class="order-puzzle-head">
          <span class="order-puzzle-hint">🔢 ${esc(hintText)}</span>
          ${resultPill}
          ${
            canCapCtrl
              ? `<span class="captain-control-pill">🎮 Twoja drużyna steruje — Host zatwierdza</span>
                 <div class="order-puzzle-actions is-captain-actions">
                   <button type="button" class="btn btn-xs btn-ghost" data-order-reshuffle="1" title="Wymieszaj niezablokowane bloczki">🔀</button>
                 </div>`
              : isHost && !isStealOffer
              ? `<div class="order-puzzle-actions host-only">
                  <button type="button" class="btn btn-xs btn-gold" ${omitIds ? "" : 'id="btn-order-check" '}data-order-check="1">✅ Sprawdź kolejność</button>
                  <button type="button" class="btn btn-xs btn-ghost" ${omitIds ? "" : 'id="btn-order-reshuffle" '}data-order-reshuffle="1" title="Wymieszaj ponownie">🔀</button>
                </div>`
              : ""
          }
        </div>
        <div class="order-blocks-list">${itemsHtml}</div>
        ${
          isHost && check && !isStealOffer
            ? `<div class="puzzle-finish-row host-only">
                <button type="button" class="btn btn-sm ${check.score === check.total ? "btn-primary" : "btn-danger"}" data-auto-finish-bingo="${check.score === check.total ? "win" : "loss"}">
                  ${check.score === check.total ? "✅ Zatwierdź wygraną (Enter)" : "❌ Zamknij — nieudane (Bksp)"}
                </button>
              </div>`
            : canArrange
            ? `<div class="muted" style="font-size:0.74rem;text-align:center;margin-top:4px">💡 Przeciągnij bloczek, kliknij 2 bloczki żeby zamienić miejscami, albo użyj ▲ / ▼</div>`
            : ""
        }
      </div>
    `;
  }

  // -------------------- UKRYTE MODYFIKATORY PÓL BINGO + ŁADUNKI KÓŁ RATUNKOWYCH --------------------
  function getLifelineCharges(ll) {
    if (!ll) return 0;
    if (ll.used) return 0;
    return Math.max(1, Number(ll.charges || 1));
  }

  function grantTeamExtraLifeline(teamIdx, mode = "bingo") {
    const team = state.config.teams[teamIdx];
    if (!team) return null;
    const list = getTeamLifelines(team, mode);
    if (!list.length) return null;
    // Najpierw spróbuj odnowić zużyte koło; jeśli wszystkie są aktywne, DOPISZ +1 ładunek (np. ×2)!
    const usedPool = list.filter((l) => l.used);
    const chosen = usedPool.length
      ? usedPool[Math.floor(Math.random() * usedPool.length)]
      : list[Math.floor(Math.random() * list.length)];
    if (chosen.used) {
      chosen.used = false;
      chosen.charges = 1;
      return { ll: chosen, mode: "restored", charges: 1 };
    }
    chosen.charges = getLifelineCharges(chosen) + 1;
    return { ll: chosen, mode: "stacked", charges: chosen.charges };
  }

  function generateBingoHiddenModifiers(cfg) {
    const count = Math.max(0, Math.min(5, Number(cfg?.bingo?.hiddenModifiersCount ?? 3)));
    if (count <= 0) return {};
    const cells = cfg?.bingo?.cells || {};
    const candidates = [];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const k = `${r}-${c}`;
        if (k === "3-3" || cells[k]?.isFree) continue;
        // Pomijamy kolumnę Szczęście (col 1), żeby modyfikatory wpadały na pola wiedzy
        if (c === 1) continue;
        candidates.push(k);
      }
    }
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const types = ["double", "extra_steal", "extra_lifeline", "extra_steal", "double"];
    const result = {};
    for (let i = 0; i < Math.min(count, candidates.length); i++) {
      result[candidates[i]] = { type: types[i % types.length], triggered: false };
    }
    return result;
  }

  function getHiddenModifierMeta(type) {
    if (type === "double") {
      return {
        icon: "⚡",
        short: "×2 PKT",
        title: "UKRYTE POLE MODYFIKATORA — PODWÓJNA STAWKA!",
        reward: "To pole ma ukryty mnożnik ×2 — za poprawną odpowiedź zgarniasz PODWÓJNE PUNKTY!"
      };
    }
    if (type === "extra_steal") {
      return {
        icon: "🦊",
        short: "+1 KRADZIEŻ",
        title: "UKRYTE POLE MODYFIKATORA — BONUS KRADZIEŻY!",
        reward: "Za poprawną odpowiedź dostajesz +1 DODATKOWĄ KRADZIEŻ (automatycznie dopisze się do Twojej puli)!"
      };
    }
    return {
      icon: "🎁",
      short: "+1 KOŁO",
      title: "UKRYTE POLE MODYFIKATORA — BONUSOWE KOŁO!",
      reward: "Za poprawną odpowiedź dostajesz BONUSOWE KOŁO RATUNKOWE (odnowienie lub dodatkowy ładunek ×2)!"
    };
  }

  function canRivalStealActiveBingo() {
    const key = state.runtime.bingoActiveKey;
    if (!key) return false;
    if (state.runtime.bingoStealOffer) return false;
    const cell = state.config.bingo?.cells?.[key];
    if (hasLuckGame(cell)) return false;
    const rivalIdx = 1 - activeControlTeamIdx;
    const rivalTeamId = rivalIdx === 0 ? "team1" : "team2";
    if (state.runtime.bingoOwners?.[key] === rivalTeamId) return false;
    return getTeamStealsLeft(rivalIdx) > 0;
  }

  function markHiddenModifierTriggered(key) {
    const mod = state.runtime.bingoHiddenModifiers?.[key];
    if (mod && !mod.triggered) {
      mod.triggered = true;
      mod.revealed = true;
    }
  }

  function applyHiddenModifierWinReward(key, teamIdx) {
    const mods = state.runtime.bingoHiddenModifiers;
    if (!mods || !mods[key] || mods[key].triggered) return "";
    const mod = mods[key];
    const team = state.config.teams[teamIdx];
    mod.triggered = true;
    if (mod.type === "double") {
      return "⚡ UKRYTY MODYFIKATOR ×2";
    }
    if (mod.type === "extra_steal") {
      const prev = getTeamStealsLeft(teamIdx);
      state.runtime.teamStealsLeft[teamIdx] = prev + 1;
      announceAll(`🦊 UKRYTY BONUS POLA! ${team.icon} ${team.name} dostaje +1 Kradzież (teraz ${prev + 1})!`, "#f97316", "lifeline");
      return `🦊 BONUS POLA: +1 Kradzież (masz ${prev + 1})`;
    }
    if (mod.type === "extra_lifeline") {
      const granted = grantTeamExtraLifeline(teamIdx, "bingo");
      if (granted) {
        const txt =
          granted.mode === "stacked"
            ? `${granted.ll.icon} ${granted.ll.name} (teraz ×${granted.charges}!)`
            : `odnowiono ${granted.ll.icon} ${granted.ll.name}!`;
        announceAll(`🎁 UKRYTY BONUS POLA! ${team.icon} ${team.name}: ${txt}`, "#a855f7", "lifeline");
        return `🎁 BONUS POLA: ${txt}`;
      }
    }
    return "";
  }

  // -------------------- PRAWDA / FAŁSZ (TYLKO PYTANIA PROSTE 5–15 PKT) --------------------
  function hasTrueFalse(item) {
    if (item?.isTrueFalse) return true;
    const v = String(item?.tfAnswer || "").toLowerCase();
    return v === "true" || v === "false";
  }

  function buildTrueFalseHtml(item, showAns = false) {
    if (!hasTrueFalse(item)) return "";
    const sel = state.runtime.tfSelected;
    const correct = String(item.tfAnswer || "").toLowerCase();
    const isHost = Boolean(window.TurniejNet?.isHost());
    const canCapCtrl = canLocalCaptainControlQuestion() && !showAns;
    const canInteract = isHost || canCapCtrl;
    const ctrlBar = buildCaptainControlBarHtml(canCapCtrl, isHost, showAns, "🎮 Twoja drużyna steruje — wybierz PRAWDA lub FAŁSZ (Host zatwierdza)");
    const mkBtn = (val, icon, label) => {
      const isSel = sel === val;
      const isCor = showAns && correct === val;
      const isWrg = showAns && isSel && correct && correct !== val;
      const showConfirmTag = isHost && isSel && !showAns;
      return `
        <button type="button" class="tf-option tf-${val} ${isSel ? "is-selected" : ""} ${isCor ? "is-correct" : ""} ${isWrg ? "is-wrong" : ""}" data-tf-pick="${val}" ${!canInteract ? "disabled" : ""}>
          <span class="tf-ico">${icon}</span>
          <span>${label}</span>
          ${showConfirmTag ? `<span class="opt-confirm-tag">✓ Kliknij = SPRAWDŹ</span>` : ""}
        </button>
      `;
    };
    return `${ctrlBar}<div class="tf-grid ${canCapCtrl ? "is-captain-interactive" : !isHost ? "is-readonly-puzzle" : ""}">${mkBtn("true", "✅", "PRAWDA")}${mkBtn("false", "❌", "FAŁSZ")}</div>`;
  }

  // -------------------- POŁĄCZ W PARY (BINGO) --------------------
  const PAIR_COLORS = ["#00e5ff", "#f472b6", "#fbbf24", "#a78bfa", "#34d399", "#fb923c"];

  function getItemMatchPairs(item) {
    if (!item || !Array.isArray(item.matchPairs)) return [];
    return item.matchPairs
      .map((p) => ({ left: String(p?.left || "").trim(), right: String(p?.right || "").trim() }))
      .filter((p) => p.left && p.right);
  }

  function hasMatchPairs(item) {
    return getItemMatchPairs(item).length >= 2;
  }

  function initMatchPairsForItem(item) {
    pairSelectedLeft = null;
    state.runtime.pairLinks = {};
    state.runtime.pairLockedLefts = [];
    state.runtime.pairCheckResult = null;
    const pairs = getItemMatchPairs(item);
    if (pairs.length < 2) {
      state.runtime.pairRightOrder = [];
      return;
    }
    const rights = pairs.map((p) => p.right);
    for (let attempt = 0; attempt < 8; attempt++) {
      for (let i = rights.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rights[i], rights[j]] = [rights[j], rights[i]];
      }
      if (!rights.every((r, i) => r === pairs[i].right)) break;
    }
    if (rights.every((r, i) => r === pairs[i].right) && rights.length >= 2) {
      [rights[0], rights[1]] = [rights[1], rights[0]];
    }
    state.runtime.pairRightOrder = rights;
  }

  function evaluateMatchPairs(item, silent = false) {
    const pairs = getItemMatchPairs(item);
    const rightOrder = Array.isArray(state.runtime.pairRightOrder) ? state.runtime.pairRightOrder : [];
    const links = state.runtime.pairLinks || {};
    if (pairs.length < 2 || rightOrder.length !== pairs.length) return null;
    let score = 0;
    const marks = pairs.map((p, lIdx) => {
      const rIdx = links[lIdx];
      const chosenRight = rIdx !== undefined && rIdx !== null ? rightOrder[rIdx] : "";
      const ok = chosenRight === p.right;
      if (ok) score++;
      return { ok, expectedRight: p.right };
    });
    const res = { score, total: pairs.length, marks };
    state.runtime.pairCheckResult = res;
    if (!silent) {
      if (score === pairs.length) {
        SoundFX.correct();
        toast(`✅ WSZYSTKIE PARY POPRAWNE! (${score}/${pairs.length}) — kliknij Enter, aby zaliczyć!`, "#10b981");
      } else {
        SoundFX.wrong();
        toast(`❌ Poprawnie połączono ${score}/${pairs.length} par!`, "#ef4444");
      }
    }
    return res;
  }

  function buildMatchPairsHtml(item, showAns = false, omitIds = false) {
    const rightOrder = Array.isArray(state.runtime.pairRightOrder) ? state.runtime.pairRightOrder : [];
    const rawPairs = Array.isArray(item?.matchPairs) ? item.matchPairs.filter((p) => String(p?.left || "").trim()) : [];
    if (rawPairs.length < 2 || rightOrder.length < 2) return "";
    const isHost = Boolean(window.TurniejNet?.isHost());
    const isStealOffer = state.runtime.bingoStealOffer?.phase === "offer";
    const links = state.runtime.pairLinks || {};
    const lockedSet = new Set(Array.isArray(state.runtime.pairLockedLefts) ? state.runtime.pairLockedLefts : []);
    const check = state.runtime.pairCheckResult;
    const canCapCtrl = canLocalCaptainControlQuestion() && !check && !showAns && !isStealOffer;
    const canPair = (isHost && !isStealOffer) || canCapCtrl;

    // Odwrotna mapa: rightIdx -> leftIdx
    const rightToLeft = {};
    Object.entries(links).forEach(([lKey, rVal]) => {
      if (rVal !== null && rVal !== undefined) rightToLeft[Number(rVal)] = Number(lKey);
    });

    const leftColHtml = rawPairs
      .map((p, lIdx) => {
        const col = PAIR_COLORS[lIdx % PAIR_COLORS.length];
        const linkedR = links[lIdx];
        const isLinked = linkedR !== undefined && linkedR !== null;
        const isSel = canPair && pairSelectedLeft === lIdx;
        const isLocked = lockedSet.has(lIdx);
        const mark = check?.marks?.[lIdx] || null;
        const stCls = mark ? (mark.ok ? "is-correct" : "is-wrong") : isLocked ? "is-locked" : isLinked ? "is-linked" : "";
        return `
          <button type="button" class="pair-chip ${stCls} ${isSel ? "is-selected" : ""}" style="--pc:${col}" data-pair-left="${lIdx}" ${!canPair ? "disabled" : ""}>
            <span class="pair-num-badge">${lIdx + 1}</span>
            <span class="pair-chip-txt">${esc(p.left)}</span>
            ${isLocked ? `<span class="pair-lock-tag">🔒</span>` : ""}
            ${mark ? (mark.ok ? `<span class="pair-mark ok">✅</span>` : `<span class="pair-mark wrong">→ ${esc(mark.expectedRight)}</span>`) : ""}
          </button>
        `;
      })
      .join("");

    const rightColHtml = rightOrder
      .map((rText, rIdx) => {
        const lIdx = rightToLeft[rIdx];
        const isLinked = lIdx !== undefined;
        const col = isLinked ? PAIR_COLORS[lIdx % PAIR_COLORS.length] : "#64748b";
        const isLocked = isLinked && lockedSet.has(lIdx);
        const mark = isLinked ? check?.marks?.[lIdx] || null : null;
        const stCls = mark ? (mark.ok ? "is-correct" : "is-wrong") : isLocked ? "is-locked" : isLinked ? "is-linked" : "";
        return `
          <button type="button" class="pair-chip pair-right ${stCls}" style="--pc:${col}" data-pair-right="${rIdx}" ${!canPair ? "disabled" : ""}>
            <span class="pair-num-badge">${isLinked ? lIdx + 1 : "?"}</span>
            <span class="pair-chip-txt">${esc(rText)}</span>
          </button>
        `;
      })
      .join("");

    const resultPill = check
      ? `<span class="order-result-pill ${check.score === check.total ? "is-perfect" : "is-partial"}">${
          check.score === check.total ? `🎉 ${check.score}/${check.total} IDEALNIE!` : `📊 Trafiono ${check.score}/${check.total}`
        }</span>`
      : "";

    return `
      <div class="pairs-puzzle-box ${canCapCtrl ? "is-captain-interactive" : !isHost ? "is-readonly-puzzle" : ""}">
        <div class="order-puzzle-head">
          <span class="order-puzzle-hint">🔗 Połącz elementy z lewej kolumny z pasującymi z prawej</span>
          ${resultPill}
          ${
            canCapCtrl
              ? `<span class="captain-control-pill">🎮 Twoja drużyna steruje — Host zatwierdza</span>
                 <div class="order-puzzle-actions is-captain-actions">
                   <button type="button" class="btn btn-xs btn-ghost" data-pairs-clear="1" title="Wyczyść niezablokowane połączenia">↺</button>
                 </div>`
              : isHost && !isStealOffer
              ? `<div class="order-puzzle-actions host-only">
                  <button type="button" class="btn btn-xs btn-gold" ${omitIds ? "" : 'id="btn-pairs-check" '}data-pairs-check="1">✅ Sprawdź pary</button>
                  <button type="button" class="btn btn-xs btn-ghost" ${omitIds ? "" : 'id="btn-pairs-clear" '}data-pairs-clear="1" title="Wyczyść niezablokowane połączenia">↺</button>
                </div>`
              : ""
          }
        </div>
        <div class="pairs-columns">
          <div class="pairs-col">${leftColHtml}</div>
          <div class="pairs-col">${rightColHtml}</div>
        </div>
        ${
          isHost && check && !isStealOffer
            ? `<div class="puzzle-finish-row host-only">
                <button type="button" class="btn btn-sm ${check.score === check.total ? "btn-primary" : "btn-danger"}" data-auto-finish-bingo="${check.score === check.total ? "win" : "loss"}">
                  ${check.score === check.total ? "✅ Zatwierdź wygraną (Enter)" : "❌ Zamknij — nieudane (Bksp)"}
                </button>
              </div>`
            : canPair
            ? `<div class="muted" style="font-size:0.74rem;text-align:center;margin-top:4px">💡 Kliknij element po LEWEJ, a potem jego parę po PRAWEJ (kliknięcie połączonej odłącza).</div>`
            : ""
        }
      </div>
    `;
  }

  // -------------------- STRZAŁ NAJBLIŻEJ PRAWDY (1 DRUŻYNA W BINGO — OŚ LICZBOWA + TOLERANCJA) --------------------
  function hasEstimateQuestion(item) {
    return Boolean(item?.estimate && Number.isFinite(Number(item.estimate.tolerance)) && Number(item.estimate.tolerance) > 0);
  }

  function initEstimateForItem(item) {
    state.runtime.estimateGuess = null;
    state.runtime.estimateChecked = false;
    state.runtime.estimateHintUsed = false;
    state.runtime.estimateHintRange = null;
    state.runtime.estimateReveal = null;
  }

  function evaluateEstimate(item, silent = false) {
    if (!hasEstimateQuestion(item)) return null;
    const est = item.estimate;
    const target = Number(est.target);
    const baseTol = Math.abs(Number(est.tolerance || 10));
    const effTol = state.runtime.estimateHintUsed ? Math.round(baseTol * 2) : baseTol;
    const rawGuess = state.runtime.estimateGuess;
    const hasGuess = rawGuess !== null && rawGuess !== "" && Number.isFinite(Number(rawGuess));
    const guessNum = hasGuess ? Number(rawGuess) : null;
    const diff = hasGuess ? Math.abs(guessNum - target) : null;
    const hit = hasGuess ? diff <= effTol : false;
    const reveal = {
      target,
      effTol,
      unit: est.unit || "",
      guess: guessNum,
      diff,
      hit,
      min: Number.isFinite(Number(est.min)) ? Number(est.min) : Math.min(target - effTol * 3, guessNum ?? target),
      max: Number.isFinite(Number(est.max)) ? Number(est.max) : Math.max(target + effTol * 3, guessNum ?? target)
    };
    state.runtime.estimateChecked = true;
    state.runtime.estimateReveal = reveal;
    if (!silent) {
      if (hasGuess && hit) {
        SoundFX.correct();
        toast(`🎯 TRAFIONY STRZAŁ! Cel: ${target} ${reveal.unit} (różnica tylko ${diff}) — kliknij Enter!`, "#10b981");
      } else if (hasGuess) {
        SoundFX.wrong();
        toast(`❌ ZA DALEKO! Cel: ${target} ${reveal.unit} (różnica ${diff}, margines ±${effTol})`, "#ef4444");
      } else {
        SoundFX.flip();
      }
    }
    return reveal;
  }

  function buildEstimateHtml(item, showAns = false, omitIds = false) {
    if (!hasEstimateQuestion(item)) return "";
    const isHost = Boolean(window.TurniejNet?.isHost());
    const isStealOffer = state.runtime.bingoStealOffer?.phase === "offer";
    const est = item.estimate;
    const unit = est.unit || "";
    const baseTol = Math.abs(Number(est.tolerance || 10));
    const hintUsed = Boolean(state.runtime.estimateHintUsed);
    const effTol = hintUsed ? Math.round(baseTol * 2) : baseTol;
    const hintRange = state.runtime.estimateHintRange;
    const guessVal = state.runtime.estimateGuess ?? "";
    const rev = !isStealOffer && (state.runtime.estimateChecked || showAns) ? state.runtime.estimateReveal : null;
    const canCapCtrl = canLocalCaptainControlQuestion() && !rev && !isStealOffer && !showAns;

    let axisHtml = "";
    if (rev) {
      const lo = Math.min(rev.min, rev.target - rev.effTol * 1.4, rev.guess !== null ? rev.guess : rev.target);
      const hi = Math.max(rev.max, rev.target + rev.effTol * 1.4, rev.guess !== null ? rev.guess : rev.target);
      const span = Math.max(1, hi - lo);
      const pct = (v) => Math.max(2, Math.min(98, ((v - lo) / span) * 100));
      const zoneLeft = pct(rev.target - rev.effTol);
      const zoneRight = pct(rev.target + rev.effTol);
      const targetPct = pct(rev.target);
      const guessPct = rev.guess !== null ? pct(rev.guess) : null;

      axisHtml = `
        <div class="est-axis-wrap">
          <div class="est-axis-track">
            <div class="est-axis-zone" style="left:${zoneLeft}%;width:${Math.max(4, zoneRight - zoneLeft)}%" title="Strefa trafienia: ${rev.target - rev.effTol} – ${rev.target + rev.effTol}"></div>
            <div class="est-pin est-pin-target" style="left:${targetPct}%">
              <span>🎯 ${rev.target}${unit ? ` ${esc(unit)}` : ""}</span>
            </div>
            ${
              guessPct !== null
                ? `<div class="est-pin est-pin-guess ${rev.hit ? "is-hit" : "is-miss"}" style="left:${guessPct}%">
                    <span>📍 ${rev.guess}${unit ? ` ${esc(unit)}` : ""}</span>
                  </div>`
                : ""
            }
          </div>
          <div class="est-verdict ${rev.guess === null ? "" : rev.hit ? "is-hit" : "is-miss"}">
            ${
              rev.guess === null
                ? `🎯 Dokładna odpowiedź: <strong>${rev.target} ${esc(unit)}</strong> (strefa: ${rev.target - rev.effTol} – ${rev.target + rev.effTol})`
                : rev.hit
                ? `✅ TRAFIONY W STREFĘ! Różnica tylko <strong>${rev.diff} ${esc(unit)}</strong> (limit ±${rev.effTol})`
                : `❌ POZA STREFĄ! Różnica: <strong>${rev.diff} ${esc(unit)}</strong> (limit ±${rev.effTol})`
            }
          </div>
          ${
            isHost
              ? `<div class="puzzle-finish-row host-only">
                  <button type="button" class="btn btn-sm ${rev.hit ? "btn-primary" : "btn-danger"}" data-auto-finish-bingo="${rev.hit ? "win" : "loss"}">
                    ${rev.hit ? "✅ Zatwierdź trafienie (Enter)" : "❌ Zamknij — poza strefą (Bksp)"}
                  </button>
                </div>`
              : ""
          }
        </div>
      `;
    }

    return `
      <div class="est-puzzle-box ${canCapCtrl ? "is-captain-interactive" : !isHost ? "is-readonly-puzzle" : ""}">
        <div class="order-puzzle-head">
          <span class="order-puzzle-hint">🎯 Strzał w cel — margines błędu: <strong>±${effTol}${unit ? ` ${esc(unit)}` : ""}</strong>${hintUsed ? " (⚡ 50/50 ×2!)" : ""}</span>
          ${hintRange ? `<span class="order-result-pill is-perfect">💡 Zakres 50/50: ${hintRange[0]} – ${hintRange[1]} ${esc(unit)}</span>` : ""}
        </div>
        ${
          isStealOffer
            ? `<div class="muted" style="font-size:0.86rem;text-align:center;padding:6px 0">🦊 Wynik ukryty — najpierw decyzja o Kradzieży!</div>`
            : isHost && !rev
            ? `<div class="est-input-row host-only">
                <input class="input est-guess-input" type="text" inputmode="decimal" autocomplete="off" ${omitIds ? "" : 'id="input-estimate-guess" '}data-estimate-input="1" value="${esc(String(guessVal))}" placeholder="Wpisz strzał drużyny..." />
                ${unit ? `<span class="muted" style="font-weight:800">${esc(unit)}</span>` : ""}
                <button type="button" class="btn btn-sm btn-gold" ${omitIds ? "" : 'id="btn-estimate-check" '}data-estimate-check="1">🎯 Sprawdź strzał</button>
              </div>`
            : canCapCtrl && !rev
            ? `<div class="est-input-row is-captain-interactive">
                <input class="input est-guess-input" type="text" inputmode="decimal" autocomplete="off" ${omitIds ? "" : 'id="input-estimate-guess" '}data-estimate-input="1" value="${esc(String(guessVal))}" placeholder="Wpisz swój strzał..." />
                ${unit ? `<span class="muted" style="font-weight:800">${esc(unit)}</span>` : ""}
                <span class="captain-control-pill">🎮 Twoja drużyna steruje — Host zatwierdza</span>
              </div>`
            : !rev && guessVal !== ""
            ? `<div class="est-player-guess">📍 Strzał drużyny: <strong>${esc(String(guessVal))} ${esc(unit)}</strong></div>`
            : !rev
            ? `<div class="muted" style="font-size:0.82rem;text-align:center">⏳ Drużyna podaje swój szacunek...</div>`
            : ""
        }
        ${axisHtml}
      </div>
    `;
  }

  // -------------------- INTERAKTYWNE MINI-GRY „SZCZĘŚCIE” (100% AUTOMATYCZNE ROZLICZANIE!) --------------------
  function hasLuckGame(item) {
    return Boolean(item?.luckGame && item.luckGame.kind);
  }

  const LUCK_CARD_RANKS = [
    { val: 2, label: "2" },
    { val: 3, label: "3" },
    { val: 4, label: "4" },
    { val: 5, label: "5" },
    { val: 6, label: "6" },
    { val: 7, label: "7" },
    { val: 8, label: "8" },
    { val: 9, label: "9" },
    { val: 10, label: "10" },
    { val: 11, label: "J" },
    { val: 12, label: "Q" },
    { val: 13, label: "K" },
    { val: 14, label: "A" }
  ];
  const LUCK_SUITS = [
    { sym: "♥️", red: true },
    { sym: "♦️", red: true },
    { sym: "♠️", red: false },
    { sym: "♣️", red: false }
  ];

  function cancelLuckResolveTimer() {
    if (luckResolveTimer) {
      clearTimeout(luckResolveTimer);
      luckResolveTimer = null;
    }
  }

  function initLuckGameForItem(item, rowPts = null) {
    cancelLuckResolveTimer();
    if (!hasLuckGame(item)) {
      state.runtime.luckState = null;
      return;
    }
    const kind = item.luckGame.kind;
    let cellPts = Number(rowPts);
    if (!Number.isFinite(cellPts) || cellPts <= 0) {
      const rIdx = state.runtime.bingoActiveKey ? Number(String(state.runtime.bingoActiveKey).split("-")[0]) : 6;
      cellPts = Number(state.config.bingo?.pointTiers?.[rIdx] ?? 35);
    }
    if (kind === "chests3") {
      const items = [
        { win: true, icon: "💎", label: "SKARB!" },
        { win: true, icon: "💰", label: "ZŁOTO!" },
        { win: false, icon: "💣", label: "PUŁAPKA!" }
      ];
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      state.runtime.luckState = { kind, items, pickedIdx: null, resolved: false, summary: "" };
    } else if (kind === "vaults4") {
      const midPts = cellPts === 35 ? 20 : Math.max(5, Math.round((cellPts * 0.6) / 5) * 5 || Math.max(1, Math.round(cellPts * 0.5)));
      const items = [
        { pts: cellPts, claim: true, icon: "💎", label: `+${cellPts} PKT` },
        { pts: midPts, claim: true, icon: "⭐", label: `+${midPts} PKT` },
        { pts: 0, claim: false, icon: "💨", label: "0 PKT" },
        { pts: -cellPts, claim: false, icon: "💣", label: `-${cellPts} PKT` }
      ];
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
      }
      state.runtime.luckState = { kind, items, pickedIdx: null, resolved: false, summary: "" };
    } else if (kind === "hilow") {
      // Karta startowa z zakresu 5..10 (żeby Wyżej i Niżej były uczciwe i emocjonujące!)
      const startPool = LUCK_CARD_RANKS.filter((r) => r.val >= 5 && r.val <= 10);
      const baseRank = startPool[Math.floor(Math.random() * startPool.length)];
      const baseSuit = LUCK_SUITS[Math.floor(Math.random() * LUCK_SUITS.length)];
      const nextPool = LUCK_CARD_RANKS.filter((r) => r.val !== baseRank.val);
      const nextRank = nextPool[Math.floor(Math.random() * nextPool.length)];
      const nextSuit = LUCK_SUITS[Math.floor(Math.random() * LUCK_SUITS.length)];
      state.runtime.luckState = {
        kind,
        baseCard: { val: baseRank.val, label: baseRank.label, suit: baseSuit.sym, red: baseSuit.red },
        secretNextCard: { val: nextRank.val, label: nextRank.label, suit: nextSuit.sym, red: nextSuit.red },
        revealedNextCard: null,
        choice: null,
        resolved: false,
        summary: ""
      };
    } else {
      const defSafe = Number(item.luckGame.safePts || Math.max(5, Math.round(cellPts / 2)));
      state.runtime.luckState = {
        kind,
        safePts: defSafe,
        choice: null,
        resultIcon: "",
        resultLabel: "",
        resolved: false,
        summary: ""
      };
    }
  }

  function buildLuckGameHtml(item) {
    const ls = state.runtime.luckState;
    if (!hasLuckGame(item) || !ls) return "";
    const isHost = Boolean(window.TurniejNet?.isHost());
    const isStealOffer = state.runtime.bingoStealOffer?.phase === "offer";
    const canCapCtrl = canLocalCaptainControlQuestion() && !ls.resolved && !isStealOffer;
    const canInteract = (isHost || canCapCtrl) && !ls.resolved && !isStealOffer;
    const disabledAttr = !canInteract ? "disabled" : "";
    const pendingAct = !ls.resolved ? String(ls.pendingAct || "") : "";
    const ctrlBar = buildCaptainControlBarHtml(canCapCtrl, isHost, ls.resolved, "🎮 Twoja drużyna steruje — zaznacz wybór (Host zatwierdza i otwiera!)");
    let bodyHtml = "";

    const pickTag = (act) => (pendingAct === act ? `<span class="ll-lock-tag is-captain" style="margin-top:3px">🎮 WYBRANY</span>` : "");

    if (ls.kind === "coin") {
      bodyHtml = `
        <div class="luck-btn-row">
          <button type="button" class="luck-choice-btn ${ls.choice === "orzel" || pendingAct === "orzel" ? "is-picked" : ""}" data-luck-act="orzel" ${disabledAttr}>
            <span class="luck-ico">🦅</span><strong>ORZEŁ</strong>${pickTag("orzel")}
          </button>
          <button type="button" class="luck-choice-btn ${ls.choice === "reszka" || pendingAct === "reszka" ? "is-picked" : ""}" data-luck-act="reszka" ${disabledAttr}>
            <span class="luck-ico">👑</span><strong>RESZKA</strong>${pickTag("reszka")}
          </button>
        </div>
        ${ls.resolved ? `<div class="luck-outcome-banner ${ls.won ? "is-win" : "is-loss"}">${esc(ls.summary)}</div>` : ""}
      `;
    } else if (ls.kind === "chests3") {
      const items = Array.isArray(ls.items) ? ls.items : [{ hidden: true }, { hidden: true }, { hidden: true }];
      bodyHtml = `
        <div class="luck-boxes-grid cols-3">
          ${items
            .map((it, idx) => {
              const isElim = Boolean(it?.eliminated);
              const actKey = `chest:${idx}`;
              const isPicked = ls.pickedIdx === idx || pendingAct === actKey;
              const show = ls.resolved || isElim;
              const stCls = ls.resolved ? (it.win ? "is-win" : "is-loss") : isElim ? "is-eliminated" : "";
              return `
                <button type="button" class="luck-box-card ${stCls} ${isPicked ? "is-picked" : ""}" data-luck-act="${actKey}" ${disabledAttr || isElim ? "disabled" : ""}>
                  <span class="luck-box-num">#${idx + 1}</span>
                  <span class="luck-ico">${show ? esc(it.icon || "🎁") : "🎁"}</span>
                  <strong>${show ? esc(it.label || "?") : pendingAct === actKey ? "🎮 Wybrana" : "Otwórz"}</strong>
                </button>
              `;
            })
            .join("")}
        </div>
        ${ls.resolved ? `<div class="luck-outcome-banner ${ls.won ? "is-win" : "is-loss"}">${esc(ls.summary)}</div>` : ""}
      `;
    } else if (ls.kind === "dice6") {
      bodyHtml = `
        <div class="luck-btn-row cols-2">
          <button type="button" class="luck-choice-btn ${ls.choice === "high" || pendingAct === "high" ? "is-picked" : ""}" data-luck-act="high" ${disabledAttr}>
            <span class="luck-ico">📈</span><strong>WYSOKIE (4, 5, 6)</strong>${pickTag("high")}
          </button>
          <button type="button" class="luck-choice-btn ${ls.choice === "low" || pendingAct === "low" ? "is-picked" : ""}" data-luck-act="low" ${disabledAttr}>
            <span class="luck-ico">📉</span><strong>NISKIE (1, 2, 3)</strong>${pickTag("low")}
          </button>
          <button type="button" class="luck-choice-btn ${ls.choice === "even" || pendingAct === "even" ? "is-picked" : ""}" data-luck-act="even" ${disabledAttr}>
            <span class="luck-ico">⚖️</span><strong>PARZYSTE (2, 4, 6)</strong>${pickTag("even")}
          </button>
          <button type="button" class="luck-choice-btn ${ls.choice === "odd" || pendingAct === "odd" ? "is-picked" : ""}" data-luck-act="odd" ${disabledAttr}>
            <span class="luck-ico">🎲</span><strong>NIEPARZYSTE (1, 3, 5)</strong>${pickTag("odd")}
          </button>
        </div>
        ${ls.resolved ? `<div class="luck-outcome-banner ${ls.won ? "is-win" : "is-loss"}">${esc(ls.summary)}</div>` : ""}
      `;
    } else if (ls.kind === "hilow") {
      const bc = ls.baseCard || { label: "7", suit: "♠️", red: false };
      const nc = ls.revealedNextCard;
      bodyHtml = `
        <div class="luck-cards-stage">
          <div class="luck-playing-card ${bc.red ? "is-red" : ""}">
            <span class="luck-card-rank">${esc(bc.label)}</span>
            <span class="luck-card-suit">${esc(bc.suit)}</span>
          </div>
          <div class="luck-hilow-actions">
            <button type="button" class="luck-choice-btn ${ls.choice === "higher" || pendingAct === "higher" ? "is-picked" : ""}" data-luck-act="higher" ${disabledAttr}>
              <span>⬆️</span><strong>WYŻEJ</strong>${pickTag("higher")}
            </button>
            <button type="button" class="luck-choice-btn ${ls.choice === "lower" || pendingAct === "lower" ? "is-picked" : ""}" data-luck-act="lower" ${disabledAttr}>
              <span>⬇️</span><strong>NIŻEJ</strong>${pickTag("lower")}
            </button>
          </div>
          <div class="luck-playing-card ${nc ? (nc.red ? "is-red" : "") : "is-facedown"}">
            ${nc ? `<span class="luck-card-rank">${esc(nc.label)}</span><span class="luck-card-suit">${esc(nc.suit)}</span>` : `<span class="luck-card-back">🃏</span>`}
          </div>
        </div>
        ${ls.resolved ? `<div class="luck-outcome-banner ${ls.won ? "is-win" : "is-loss"}">${esc(ls.summary)}</div>` : ""}
      `;
    } else if (ls.kind === "card_color") {
      bodyHtml = `
        <div class="luck-btn-row">
          <button type="button" class="luck-choice-btn is-red-btn ${ls.choice === "red" || pendingAct === "red" ? "is-picked" : ""}" data-luck-act="red" ${disabledAttr}>
            <span class="luck-ico">♥️</span><strong>CZERWONA</strong>${pickTag("red")}
          </button>
          <button type="button" class="luck-choice-btn ${ls.choice === "black" || pendingAct === "black" ? "is-picked" : ""}" data-luck-act="black" ${disabledAttr}>
            <span class="luck-ico">♠️</span><strong>CZARNA</strong>${pickTag("black")}
          </button>
        </div>
        ${ls.resolved ? `<div class="luck-outcome-banner ${ls.won ? "is-win" : "is-loss"}">${esc(ls.summary)}</div>` : ""}
      `;
    } else if (ls.kind === "safe_or_risk") {
      const safePts = Number(ls.safePts || 15);
      const rRow = state.runtime.bingoActiveKey ? Number(state.runtime.bingoActiveKey.split("-")[0]) : 5;
      const riskPts = Number(state.config.bingo?.pointTiers?.[rRow] ?? 30);
      bodyHtml = `
        <div class="luck-btn-row">
          <button type="button" class="luck-choice-btn is-safe-btn ${ls.choice === "safe" || pendingAct === "safe" ? "is-picked" : ""}" data-luck-act="safe" ${disabledAttr}>
            <span class="luck-ico">🛡️</span>
            <strong>PEWNIAK +${safePts} PKT</strong>
            <small>100% wygrana i pole od razu!</small>
            ${pickTag("safe")}
          </button>
          <button type="button" class="luck-choice-btn is-risk-btn ${ls.choice === "risk" || pendingAct === "risk" ? "is-picked" : ""}" data-luck-act="risk" ${disabledAttr}>
            <span class="luck-ico">🔥</span>
            <strong>RYZYKUJ 50/50 o +${riskPts} PKT</strong>
            <small>Trafienie = +${riskPts} • Pudło = -${riskPts}</small>
            ${pickTag("risk")}
          </button>
        </div>
        ${ls.resolved ? `<div class="luck-outcome-banner ${ls.won ? "is-win" : "is-loss"}">${esc(ls.summary)}</div>` : ""}
      `;
    } else if (ls.kind === "vaults4") {
      const items = Array.isArray(ls.items) ? ls.items : [{ hidden: true }, { hidden: true }, { hidden: true }, { hidden: true }];
      bodyHtml = `
        <div class="luck-boxes-grid cols-4">
          ${items
            .map((it, idx) => {
              const isElim = Boolean(it?.eliminated);
              const actKey = `vault:${idx}`;
              const isPicked = ls.pickedIdx === idx || pendingAct === actKey;
              const show = ls.resolved || isElim;
              const stCls = ls.resolved ? (it.pts > 0 ? "is-win" : it.pts < 0 ? "is-loss" : "is-neutral") : isElim ? "is-eliminated" : "";
              return `
                <button type="button" class="luck-box-card ${stCls} ${isPicked ? "is-picked" : ""}" data-luck-act="${actKey}" ${disabledAttr || isElim ? "disabled" : ""}>
                  <span class="luck-box-num">#${idx + 1}</span>
                  <span class="luck-ico">${show ? esc(it.icon || "🔐") : "🔐"}</span>
                  <strong>${show ? esc(it.label || "?") : pendingAct === actKey ? "🎮 Wybrany" : "Sejf"}</strong>
                </button>
              `;
            })
            .join("")}
        </div>
        ${ls.resolved ? `<div class="luck-outcome-banner ${ls.outcomePts > 0 ? "is-win" : ls.outcomePts < 0 ? "is-loss" : "is-neutral"}">${esc(ls.summary)}</div>` : ""}
      `;
    }

    const hostConfirmRow =
      isHost && !ls.resolved && !isStealOffer && pendingAct
        ? `<div class="puzzle-finish-row host-only" style="margin-top:8px">
            <button type="button" class="btn btn-sm btn-gold" data-luck-confirm="1">🔓 Zatwierdź i otwórz wybór drużyny (Enter)</button>
          </div>`
        : "";

    return `
      ${ctrlBar}
      <div class="luck-puzzle-box ${canCapCtrl ? "is-captain-interactive" : !isHost ? "is-readonly-puzzle" : ""}">
        ${bodyHtml}
        ${hostConfirmRow}
      </div>
    `;
  }

  function resolveLuckCustomOutcome({ pts, claimCell, tag, answerText }) {
    if (!window.TurniejNet?.isHost() || !state.runtime.bingoActiveKey) return;
    const key = state.runtime.bingoActiveKey;
    const tIdx = state.runtime.bingoStealOffer?.phase === "answering" ? state.runtime.bingoStealOffer.rivalTeamIdx : activeControlTeamIdx;
    const team = state.config.teams[tIdx];
    const teamId = tIdx === 0 ? "team1" : "team2";
    const curOwner = state.runtime.bingoOwners[key];
    const isAlreadyOwnCell = curOwner === teamId;
    const isOpponentOwned = Boolean(curOwner && curOwner !== "missed" && curOwner !== teamId);
    const canStealCell = !isOpponentOwned || getTeamStealsLeft(tIdx) > 0;
    const wasBoardSteal = !isAlreadyOwnCell && (Boolean(state.runtime.bingoStealMode) || isOpponentOwned);
    const mult = getTeamMultiplier(tIdx);
    consumeTeamMultiplier(tIdx);

    if (pts > 0) {
      consumeTeamShield(tIdx);
      if (claimCell && wasBoardSteal && canStealCell && getTeamStealsLeft(tIdx) > 0) {
        consumeTeamSteal(tIdx);
      }
      const { streak, mult: sMult } = incrementTeamStreak(tIdx);
      const finalPts = Math.round(pts * mult * sMult);
      const multNote = formatMultSummary(mult, streak, sMult);
      if (claimCell && canStealCell) {
        state.runtime.bingoOwners[key] = teamId;
        lastClaimedBingoKey = key;
      }
      const modBonusNote = applyHiddenModifierWinReward(key, tIdx);
      SoundFX.jackpot();
      confetti.burst(110, [team.color, "#fbbf24"]);
      changeTeamScore(tIdx, finalPts, `SZCZĘŚCIE${multNote}`, false);
      showAnswerRevealSplash({
        tag: `${tag} — ${team.icon} ${team.name}`,
        answerText,
        subText: `+${finalPts} PKT${multNote}${modBonusNote ? ` • ${modBonusNote}` : ""}`,
        color: "#10b981",
        sound: "correct"
      });
      checkAndCelebrateNewBingo();
    } else if (pts === 0) {
      consumeTeamShield(tIdx);
      if (!state.runtime.bingoOwners[key]) {
        state.runtime.bingoOwners[key] = "missed";
        lastClaimedBingoKey = key;
      }
      markHiddenModifierTriggered(key);
      SoundFX.click();
      showAnswerRevealSplash({
        tag: `${tag} — ${team.icon} ${team.name}`,
        answerText,
        subText: `0 PKT (bezpieczne pole)`,
        color: "#38bdf8"
      });
    } else {
      const shielded = consumeTeamShield(tIdx);
      resetTeamStreak(tIdx);
      const lossAmt = Math.round(Math.abs(pts) * mult);
      if (!state.runtime.bingoOwners[key]) {
        state.runtime.bingoOwners[key] = "missed";
        lastClaimedBingoKey = key;
      }
      markHiddenModifierTriggered(key);
      if (shielded) {
        SoundFX.lifeline();
        showAnswerRevealSplash({
          tag: `🛡️ TARCZA OBRONIŁA ${team.name.toUpperCase()}!`,
          answerText,
          subText: `0 PKT (tarcza obroniła pkt • seria wyzerowana)`,
          color: "#38bdf8",
          sound: "lifeline"
        });
      } else {
        SoundFX.trap();
        changeTeamScore(tIdx, -lossAmt, "SZCZĘŚCIE — PUŁAPKA", false);
        showAnswerRevealSplash({
          tag: `${tag} — ${team.icon} ${team.name}`,
          answerText,
          subText: `-${lossAmt} PKT`,
          color: "#ef4444",
          sound: "wrong"
        });
      }
    }

    state.runtime.bingoStealOffer = null;
    state.runtime.bingoStealMode = false;
    window.TurniejNet?.clearSuggestions();
    closeBingoModal();
    renderScoreboardBar();
    renderBingo();
  }

  function playLuckGameAction(act) {
    if (!window.TurniejNet?.isHost() || !state.runtime.bingoActiveKey) return;
    const ls = state.runtime.luckState;
    if (!ls || ls.resolved || state.runtime.bingoStealOffer?.phase === "offer") return;
    pauseQuestionTimer(true);
    const key = state.runtime.bingoActiveKey;
    let won = false;
    let customOutcome = null;

    if (ls.kind === "coin") {
      const flip = Math.random() < 0.5 ? "orzel" : "reszka";
      won = act === flip;
      ls.choice = act;
      ls.won = won;
      ls.resolved = true;
      ls.summary = `${flip === "orzel" ? "🦅 WYPADŁ ORZEŁ!" : "👑 WYPADŁA RESZKA!"} ${won ? "✅ TRAFIONE!" : "❌ PUDŁO!"}`;
      SoundFX.coin();
    } else if (ls.kind === "chests3") {
      const idx = Number(String(act).split(":")[1]);
      const it = ls.items?.[idx];
      if (!it || it.eliminated) return;
      won = Boolean(it.win);
      ls.pickedIdx = idx;
      ls.won = won;
      ls.resolved = true;
      ls.summary = `Skrzynia #${idx + 1}: ${it.icon} ${it.label} ${won ? "✅ WYGRANA!" : "💥 PUŁAPKA!"}`;
      if (won) SoundFX.correct();
      else SoundFX.trap();
    } else if (ls.kind === "dice6") {
      const roll = Math.floor(Math.random() * 6) + 1;
      won =
        (act === "high" && roll >= 4) ||
        (act === "low" && roll <= 3) ||
        (act === "even" && roll % 2 === 0) ||
        (act === "odd" && roll % 2 === 1);
      ls.choice = act;
      ls.won = won;
      ls.resolved = true;
      ls.summary = `🎲 WYRZUCONO: ${roll} — ${won ? "✅ ZAKŁAD WYGRANY!" : "❌ NIE TYM RAZEM!"}`;
      SoundFX.shuffle();
    } else if (ls.kind === "hilow") {
      const nc = ls.secretNextCard;
      const bc = ls.baseCard;
      won = (act === "higher" && nc.val > bc.val) || (act === "lower" && nc.val < bc.val);
      ls.choice = act;
      ls.revealedNextCard = nc;
      ls.won = won;
      ls.resolved = true;
      ls.summary = `🃏 Następna karta: ${nc.label}${nc.suit} — ${won ? "✅ TRAFIONE!" : "❌ PUDŁO!"}`;
      SoundFX.flip();
    } else if (ls.kind === "card_color") {
      const isRed = Math.random() < 0.5;
      const suit = isRed ? (Math.random() < 0.5 ? "♥️" : "♦️") : Math.random() < 0.5 ? "♠️" : "♣️";
      const rank = LUCK_CARD_RANKS[Math.floor(Math.random() * LUCK_CARD_RANKS.length)].label;
      won = (act === "red" && isRed) || (act === "black" && !isRed);
      ls.choice = act;
      ls.won = won;
      ls.resolved = true;
      ls.summary = `🃏 Wylosowana karta: ${rank}${suit} (${isRed ? "Czerwona" : "Czarna"}) — ${won ? "✅ TRAFIONE!" : "❌ PUDŁO!"}`;
      SoundFX.flip();
    } else if (ls.kind === "safe_or_risk") {
      ls.choice = act;
      ls.resolved = true;
      if (act === "safe") {
        const sp = Number(ls.safePts || 15);
        ls.won = true;
        ls.summary = `🛡️ PEWNIAK! Zgarniacie bezpieczne +${sp} PKT i pole!`;
        customOutcome = { pts: sp, claimCell: true, tag: "🛡️ PEWNIAK SZCZĘŚCIA", answerText: `Bezpieczne +${sp} PKT!` };
        SoundFX.correct();
      } else {
        const rRow = Number(String(key || "5-1").split("-")[0]);
        const riskPts = Number(state.config.bingo?.pointTiers?.[rRow] ?? 30);
        won = Math.random() < 0.5;
        ls.won = won;
        ls.summary = won ? `🔥 RYZYKO SIĘ OPŁACIŁO! +${riskPts} PKT!` : `💥 RYZYKO NIE WYSZŁO! -${riskPts} PKT!`;
        if (won) SoundFX.jackpot();
        else SoundFX.trap();
      }
    } else if (ls.kind === "vaults4") {
      const idx = Number(String(act).split(":")[1]);
      const it = ls.items?.[idx];
      if (!it || it.eliminated) return;
      ls.pickedIdx = idx;
      ls.outcomePts = Number(it.pts || 0);
      ls.won = ls.outcomePts > 0;
      ls.resolved = true;
      ls.summary = `Sejf #${idx + 1}: ${it.icon} ${it.label}!`;
      customOutcome = {
        pts: ls.outcomePts,
        claimCell: Boolean(it.claim),
        tag: ls.outcomePts > 0 ? "💎 SEJF OTWARTY!" : ls.outcomePts === 0 ? "💨 PUSTY SEJF" : "💣 BOMBA W SEJFIE!",
        answerText: `Sejf #${idx + 1}: ${it.icon} ${it.label}`
      };
      if (ls.outcomePts >= 35) SoundFX.jackpot();
      else if (ls.outcomePts > 0) SoundFX.correct();
      else if (ls.outcomePts < 0) SoundFX.trap();
      else SoundFX.click();
    }

    ls.pendingAct = null;
    saveState();
    renderPlayersDocks();
    renderSpotlight();

    cancelLuckResolveTimer();
    luckResolveTimer = setTimeout(() => {
      luckResolveTimer = null;
      if (state.runtime.bingoActiveKey !== key) return;
      if (customOutcome) {
        resolveLuckCustomOutcome(customOutcome);
      } else {
        const actTeamIdx = state.runtime.bingoStealOffer?.phase === "answering" ? state.runtime.bingoStealOffer.rivalTeamIdx : activeControlTeamIdx;
        resolveBingoForTeam(actTeamIdx, won, false);
      }
    }, 1450);
  }

  // -------------------- IN-PLACE ZMIANA PYTANIA (BINGO — BEZ ZDRADZANIA INNYCH PÓL!) --------------------
  function buildLuckSwapTemplate(kind, pts) {
    const safePts = Math.max(5, Math.round(pts / 2));
    const midPts = pts === 35 ? 20 : Math.max(5, Math.round((pts * 0.6) / 5) * 5 || Math.max(1, Math.round(pts * 0.5)));
    const map = {
      coin: {
        question: `🪙 RZUT MONETĄ: Wybierz Orła lub Reszkę — trafienie daje +${pts} PKT!`,
        answer: "Automatyczny rzut monetą",
        luckGame: { kind: "coin" }
      },
      chests3: {
        question: `🎁 3 TAJEMNICZE SKRZYNIE: Dwie kryją nagrodę (+${pts} PKT), a jedna pułapkę (-${pts} PKT). Wybierz mądrze!`,
        answer: "Automatyczne otwarcie skrzyni",
        luckGame: { kind: "chests3" }
      },
      dice6: {
        question: `🎲 RZUT KOŚCIĄ K6: Obstaw Parzyste/Nieparzyste lub Wysokie/Niskie i zakręć kością o ${pts} PKT!`,
        answer: "Automatyczny rzut kością K6",
        luckGame: { kind: "dice6" }
      },
      hilow: {
        question: `🃏 WYŻEJ CZY NIŻEJ?: Odgadnij, czy kolejna karta z talii będzie wyższa, czy niższa o ${pts} PKT!`,
        answer: "Automatyczne losowanie karty",
        luckGame: { kind: "hilow" }
      },
      card_color: {
        question: `♥️♠️ KOLOR KARTY: Czerwona czy Czarna? Trafienie daje +${pts} PKT!`,
        answer: "Automatyczne losowanie koloru",
        luckGame: { kind: "card_color" }
      },
      safe_or_risk: {
        question: `⚖️ PEWNIAK CZY RYZYKO?: Zgarnij bezpieczne +${safePts} PKT od razu ALBO zagraj 50/50 o pełne +${pts} PKT!`,
        answer: "Automatyczne rozliczenie decyzji",
        luckGame: { kind: "safe_or_risk", safePts }
      },
      vaults4: {
        question: `💎 4 ZŁOTE SEJFY (JACKPOT): Wybierz sejf! W środku: +${pts} PKT, +${midPts} PKT, 0 PKT albo bomba -${pts} PKT!`,
        answer: "Automatyczne otwarcie sejfu",
        luckGame: { kind: "vaults4" }
      }
    };
    return map[kind] || null;
  }

  function swapBingoQuestionInPlace(curKey, teamIdx, whoLabel) {
    if (!curKey || !state.config.bingo?.cells?.[curKey]) {
      return { ok: false, reason: "🔄 Zmiana Pytania wymaga otwartego pola Bingo — koło NIE zostało zużyte!" };
    }
    const [curR, curC] = curKey.split("-").map(Number);
    const curCell = state.config.bingo.cells[curKey];
    if (curCell.isFree) {
      return { ok: false, reason: "🔄 Nie można zamienić pola FREE — koło NIE zostało zużyte!" };
    }
    if (
      state.runtime.bingoAnswerShown ||
      state.runtime.orderCheckResult ||
      state.runtime.pairCheckResult ||
      state.runtime.estimateChecked ||
      state.runtime.luckState?.resolved
    ) {
      return { ok: false, reason: "🔄 Pytanie zostało już sprawdzone lub odsłonięte — koło NIE zostało zużyte!" };
    }
    const pts = Number(state.config.bingo.pointTiers?.[curR] ?? (curR + 1) * 5);
    const catName = String(state.config.bingo.categories?.[curC] || "Bingo");
    if (!Array.isArray(state.runtime.usedBackupIds)) state.runtime.usedBackupIds = [];
    const usedSet = new Set(state.runtime.usedBackupIds);

    let nextCell = null;
    let recordedBackupId = "";

    // Przypadek A: kolumna Szczęście (lub komórka z luckGame) — podmiana W MIEJSCU na inną mini-grę!
    if (curC === 1 || hasLuckGame(curCell)) {
      if (state.runtime.luckState?.resolved) {
        return { ok: false, reason: "🔄 Mini-gra Szczęścia została już rozstrzygnięta — koło NIE zostało zużyte!" };
      }
      const allKinds = ["coin", "chests3", "dice6", "hilow", "card_color", "safe_or_risk", "vaults4"];
      const curKind = curCell.luckGame?.kind || "";
      const availKinds = allKinds.filter((k) => k !== curKind && !usedSet.has(`luck:${curKey}:${k}`));
      if (!availKinds.length) {
        return { ok: false, reason: "🔄 Wykorzystano już wszystkie mini-gry Szczęścia dla tego pola — koło NIE zostało zużyte!" };
      }
      const nextKind = availKinds[Math.floor(Math.random() * availKinds.length)];
      const tpl = buildLuckSwapTemplate(nextKind, pts);
      if (!tpl) {
        return { ok: false, reason: "🔄 Brak dostępnej mini-gry zapasowej — koło NIE zostało zużyte!" };
      }
      nextCell = {
        question: tpl.question,
        answer: tpl.answer,
        luckGame: deepClone(tpl.luckGame),
        options: [],
        correctOption: "",
        mediaType: "none",
        mediaUrl: ""
      };
      if (curKind) usedSet.add(`luck:${curKey}:${curKind}`);
      recordedBackupId = `luck:${curKey}:${nextKind}`;
      state.runtime.usedBackupIds = [...usedSet, recordedBackupId];
    } else {
      // Przypadek B: pole wiedzy — podmiana W MIEJSCU z nieużywanej puli bingo.backupQuestions!
      const tier = curR <= 2 ? "simple" : "hard";
      const catNorm = catName.trim().toLowerCase();
      const backupPool = Array.isArray(state.config.bingo.backupQuestions) ? state.config.bingo.backupQuestions : [];
      const curQText = String(curCell.question || "").trim();

      const isUnused = (b) => b && b.id && !usedSet.has(b.id) && String(b.question || "").trim() !== curQText;
      const matchesCat = (b) =>
        String(b.category || "").trim().toLowerCase() === catNorm ||
        (Number.isInteger(Number(b.colIdx)) && Number(b.colIdx) === curC);
      const matchesTier = (b) => String(b.tier || "").toLowerCase() === tier;

      let candidates = backupPool.filter((b) => isUnused(b) && matchesCat(b) && matchesTier(b));
      if (!candidates.length) {
        candidates = backupPool.filter((b) => isUnused(b) && matchesTier(b));
      }
      if (!candidates.length) {
        candidates = backupPool.filter((b) => isUnused(b) && matchesCat(b));
      }
      if (!candidates.length) {
        candidates = backupPool.filter((b) => isUnused(b));
      }
      if (!candidates.length) {
        return { ok: false, reason: "🔄 Wyczerpano pulę pytań zapasowych Bingo — koło NIE zostało zużyte!" };
      }
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      recordedBackupId = picked.id;
      state.runtime.usedBackupIds.push(recordedBackupId);

      nextCell = {
        question: String(picked.question || ""),
        answer: String(picked.answer || ""),
        options: Array.isArray(picked.options) ? [...picked.options] : [],
        correctOption: String(picked.correctOption || ""),
        mediaType: picked.mediaType || "none",
        mediaUrl: picked.mediaUrl || ""
      };
      if (picked.tfAnswer === "true" || picked.tfAnswer === "false") {
        nextCell.tfAnswer = picked.tfAnswer;
      }
      if (Array.isArray(picked.orderItems) && picked.orderItems.length >= 2) {
        nextCell.orderHint = String(picked.orderHint || "");
        nextCell.orderItems = [...picked.orderItems];
      }
      if (Array.isArray(picked.matchPairs) && picked.matchPairs.length >= 2) {
        nextCell.matchPairs = deepClone(picked.matchPairs);
      }
      if (picked.estimate && typeof picked.estimate === "object") {
        nextCell.estimate = deepClone(picked.estimate);
      }
    }

    // Podmień pytanie W MIEJSCU w bieżącej komórce (bingoActiveKey, punkty i ukryty modyfikator ZOSTAJĄ BEZ ZMIAN!)
    state.config.bingo.cells[curKey] = nextCell;
    state.runtime.bingoAnswerShown = false;
    state.runtime.activeHintUsed = null;
    state.runtime.abcdSelected = null;
    state.runtime.abcdEliminated = [];
    state.runtime.tfSelected = null;
    orderSelectedIdx = null;
    orderDragIdx = null;
    pairSelectedLeft = null;
    lastLocalEstimateInputAt = 0;
    hostLocalPeek.bingo = false;

    initOrderBlocksForItem(nextCell);
    initMatchPairsForItem(nextCell);
    initEstimateForItem(nextCell);
    initLuckGameForItem(nextCell, pts);

    const dur = getQuestionTimerDurationForItem(nextCell);
    const autoStart = state.config.meta.answerTimerAutoStart !== false;
    state.runtime.qTimer = {
      duration: dur,
      remaining: dur,
      running: autoStart,
      endAt: autoStart ? Date.now() + dur * 1000 : 0
    };
    qTimerExpiredNotified = false;
    lastQTimerWholeSec = dur;
    window.TurniejNet?.clearSuggestions();

    const team = state.config.teams[teamIdx];
    announceAll(`🔄 ${whoLabel} podmienił pytanie w polu ${catName} (${pts} PKT)!`, team?.color || "#fbbf24", "lifeline");
    return { ok: true };
  }

  // -------------------- INTERAKTYWNE STEROWANIE KAPITANA PYTANIEM (HOST ZATWIERDZA!) --------------------
  function handleCaptainAnswerInput(teamIdx, playerName, payload) {
    if (!window.TurniejNet?.isHost()) return;
    if (teamIdx !== 0 && teamIdx !== 1) return;
    if (!payload || typeof payload !== "object") return;

    const ctrlTeam = getInteractiveQuestionControllerTeamIdx();
    if (ctrlTeam !== teamIdx) return;

    const activeItem = getActiveInteractiveQuestionItem();
    if (!activeItem) return;

    const kind = String(payload.kind || "");

    if (kind === "abcd") {
      if (!hasVisibleAbcd(activeItem)) return;
      const lt = payload.letter ? String(payload.letter).toUpperCase() : null;
      if (lt !== null) {
        const opts = getItemOptionsList(activeItem);
        if (!opts.some((o) => o.letter === lt)) return;
        if ((state.runtime.abcdEliminated || []).includes(lt)) return;
      }
      // Kapitan NIGDY nie auto-sprawdza 2. kliknięciem — tylko zaznacza/odznacza, a Host zatwierdza!
      state.runtime.abcdSelected = lt === null ? null : state.runtime.abcdSelected === lt ? null : lt;
      SoundFX.click();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }

    if (kind === "tf") {
      if (!hasTrueFalse(activeItem)) return;
      const val = payload.value === "true" || payload.value === "false" ? payload.value : null;
      state.runtime.tfSelected = val === null ? null : state.runtime.tfSelected === val ? null : val;
      SoundFX.click();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }

    if (kind === "order-swap") {
      if (!hasOrderBlocks(activeItem) || state.runtime.orderCheckResult) return;
      const blocks = state.runtime.orderBlocks;
      const idxA = Number(payload.idxA);
      const idxB = Number(payload.idxB);
      if (!Array.isArray(blocks) || !Number.isInteger(idxA) || !Number.isInteger(idxB)) return;
      if (idxA < 0 || idxB < 0 || idxA >= blocks.length || idxB >= blocks.length || idxA === idxB) return;
      if (blocks[idxA]?.locked || blocks[idxB]?.locked) return;
      swapOrderBlocks(idxA, idxB);
      return;
    }

    if (kind === "order-move") {
      if (!hasOrderBlocks(activeItem) || state.runtime.orderCheckResult) return;
      const idx = Number(payload.idx);
      const dir = Number(payload.dir) === -1 ? -1 : Number(payload.dir) === 1 ? 1 : 0;
      if (!Number.isInteger(idx) || !dir) return;
      const blocks = state.runtime.orderBlocks;
      if (!Array.isArray(blocks) || idx < 0 || idx >= blocks.length || blocks[idx]?.locked) return;
      moveOrderBlock(idx, dir);
      return;
    }

    if (kind === "order-reshuffle") {
      if (!hasOrderBlocks(activeItem) || state.runtime.orderCheckResult) return;
      reshuffleUnlockedOrderBlocks(activeItem);
      SoundFX.shuffle();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }

    if (kind === "pair-link") {
      if (!hasMatchPairs(activeItem) || state.runtime.pairCheckResult) return;
      const pairs = getItemMatchPairs(activeItem);
      const rightOrder = Array.isArray(state.runtime.pairRightOrder) ? state.runtime.pairRightOrder : [];
      const leftIdx = Number(payload.leftIdx);
      const rightIdx = Number(payload.rightIdx);
      if (!Number.isInteger(leftIdx) || !Number.isInteger(rightIdx)) return;
      if (leftIdx < 0 || leftIdx >= pairs.length || rightIdx < 0 || rightIdx >= rightOrder.length) return;
      const lockedSet = new Set(state.runtime.pairLockedLefts || []);
      if (lockedSet.has(leftIdx)) return;
      const links = { ...(state.runtime.pairLinks || {}) };
      const existingLeft = Object.keys(links).find((k) => Number(links[k]) === rightIdx);
      if (existingLeft !== undefined && lockedSet.has(Number(existingLeft))) return;
      if (existingLeft !== undefined) delete links[existingLeft];
      links[leftIdx] = rightIdx;
      state.runtime.pairLinks = links;
      state.runtime.pairCheckResult = null;
      pairSelectedLeft = null;
      SoundFX.swap();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }

    if (kind === "pair-unlink") {
      if (!hasMatchPairs(activeItem) || state.runtime.pairCheckResult) return;
      const leftIdx = Number(payload.leftIdx);
      if (!Number.isInteger(leftIdx) || leftIdx < 0) return;
      const lockedSet = new Set(state.runtime.pairLockedLefts || []);
      if (lockedSet.has(leftIdx)) return;
      const links = { ...(state.runtime.pairLinks || {}) };
      if (links[leftIdx] === undefined) return;
      delete links[leftIdx];
      state.runtime.pairLinks = links;
      state.runtime.pairCheckResult = null;
      pairSelectedLeft = null;
      SoundFX.click();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }

    if (kind === "pair-clear") {
      if (!hasMatchPairs(activeItem) || state.runtime.pairCheckResult) return;
      const lockedSet = new Set(state.runtime.pairLockedLefts || []);
      const nextLinks = {};
      Object.entries(state.runtime.pairLinks || {}).forEach(([k, v]) => {
        if (lockedSet.has(Number(k))) nextLinks[k] = v;
      });
      state.runtime.pairLinks = nextLinks;
      state.runtime.pairCheckResult = null;
      pairSelectedLeft = null;
      SoundFX.click();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }

    if (kind === "estimate") {
      if (!hasEstimateQuestion(activeItem) || state.runtime.estimateChecked) return;
      let nextVal = null;
      if (payload.value !== null && payload.value !== undefined && payload.value !== "") {
        const num = Number(payload.value);
        if (!Number.isFinite(num) || Math.abs(num) > 1e9) return;
        nextVal = num;
      }
      state.runtime.estimateGuess = nextVal;
      // Aktualizuj pole u Hosta chirurgicznie (bez przeładowywania Spotlight i kamerek!)
      $$("[data-estimate-input], #input-estimate-guess").forEach((inp) => {
        if (document.activeElement !== inp) {
          inp.value = nextVal === null ? "" : String(nextVal);
        }
      });
      saveState();
      return;
    }

    if (kind === "luck-pick") {
      if (!hasLuckGame(activeItem)) return;
      const ls = state.runtime.luckState;
      if (!ls || ls.resolved || state.runtime.bingoStealOffer?.phase === "offer") return;
      const act = String(payload.act || "").trim().toLowerCase();
      let valid = false;
      if (ls.kind === "coin") valid = act === "orzel" || act === "reszka";
      else if (ls.kind === "dice6") valid = ["high", "low", "even", "odd"].includes(act);
      else if (ls.kind === "hilow") valid = act === "higher" || act === "lower";
      else if (ls.kind === "card_color") valid = act === "red" || act === "black";
      else if (ls.kind === "safe_or_risk") valid = act === "safe" || act === "risk";
      else if (ls.kind === "chests3" && /^chest:\d+$/.test(act)) {
        const idx = Number(act.split(":")[1]);
        valid = Boolean(ls.items?.[idx] && !ls.items[idx].eliminated);
      } else if (ls.kind === "vaults4" && /^vault:\d+$/.test(act)) {
        const idx = Number(act.split(":")[1]);
        valid = Boolean(ls.items?.[idx] && !ls.items[idx].eliminated);
      }
      if (!valid) return;
      // Kapitan zaznacza/zmienia wybór (Host zatwierdza i otwiera!)
      ls.pendingAct = ls.pendingAct === act ? null : act;
      SoundFX.click();
      saveState();
      rerenderActiveQuestionViews();
    }
  }

  // -------------------- SERIA POPRAWNYCH ODPOWIEDZI (STREAK MULTIPLIER) --------------------
  function getTeamStreak(teamIdx) {
    return Number(state.runtime.teamStreaks?.[teamIdx] || 0);
  }

  function getStreakMultiplierForCount(streakCount) {
    if (streakCount >= 4) return 1.5;
    if (streakCount === 3) return 1.25;
    if (streakCount === 2) return 1.1;
    return 1;
  }

  function getStreakMultiplier(teamIdx) {
    return getStreakMultiplierForCount(getTeamStreak(teamIdx));
  }

  function incrementTeamStreak(teamIdx) {
    if (!Array.isArray(state.runtime.teamStreaks)) state.runtime.teamStreaks = [0, 0];
    state.runtime.teamStreaks[teamIdx] = Number(state.runtime.teamStreaks[teamIdx] || 0) + 1;
    const streak = state.runtime.teamStreaks[teamIdx];
    const ms = ensureMatchStats();
    ms.correctCount[teamIdx] = Number(ms.correctCount[teamIdx] || 0) + 1;
    if (streak > Number(ms.maxStreak[teamIdx] || 0)) ms.maxStreak[teamIdx] = streak;
    return { streak, mult: getStreakMultiplierForCount(streak) };
  }

  function resetTeamStreak(teamIdx, countWrong = true) {
    if (!Array.isArray(state.runtime.teamStreaks)) state.runtime.teamStreaks = [0, 0];
    state.runtime.teamStreaks[teamIdx] = 0;
    if (countWrong && (teamIdx === 0 || teamIdx === 1)) {
      const ms = ensureMatchStats();
      ms.wrongCount[teamIdx] = Number(ms.wrongCount[teamIdx] || 0) + 1;
    }
  }

  function formatMultSummary(doubleMult, streakCount, streakMult) {
    const parts = [];
    if (doubleMult === 2) parts.push("⚡2×");
    if (streakMult > 1) parts.push(`🔥Seria ${streakCount} (×${streakMult})`);
    return parts.length ? ` (${parts.join(" • ")})` : "";
  }

  function getBingoCellAnswerText(cell) {
    if (!cell) return "";
    const optMatch = getItemOptionsList(cell).find((o) => o.letter === String(cell.correctOption || "").toUpperCase());
    return cell.answer || (optMatch ? `${optMatch.letter}: ${optMatch.text}` : "");
  }

  function acceptBingoStealOffer() {
    if (!window.TurniejNet?.isHost()) return;
    const offer = state.runtime.bingoStealOffer;
    if (!offer || offer.phase !== "offer") return;
    const rIdx = offer.rivalTeamIdx;
    const rivalTeam = state.config.teams[rIdx];
    if (getTeamStealsLeft(rIdx) <= 0) {
      SoundFX.wrong();
      toast(`⚠️ ${rivalTeam.name} nie ma już dostępnych Kradzieży (0/${getMaxStealsPerTeam()})!`, "#ef4444");
      return;
    }

    consumeTeamSteal(rIdx);
    offer.phase = "answering";
    state.runtime.bingoStealMode = true;
    state.runtime.abcdSelected = null;
    state.runtime.abcdEliminated = [];
    state.runtime.activeHintUsed = null;
    state.runtime.tfSelected = null;
    // Wyczyść odpowiedzi z nowych mechanik, żeby kradnąca drużyna układała na czysto bez spoilerów!
    const stealKey = activeBingoCellKey || state.runtime.bingoActiveKey;
    const stealCell = stealKey ? state.config.bingo.cells[stealKey] || {} : {};
    if (hasOrderBlocks(stealCell)) initOrderBlocksForItem(stealCell);
    if (hasMatchPairs(stealCell)) initMatchPairsForItem(stealCell);
    if (hasEstimateQuestion(stealCell)) initEstimateForItem(stealCell);
    if (hasLuckGame(stealCell)) initLuckGameForItem(stealCell);
    activeControlTeamIdx = rIdx;
    state.runtime.activeControlTeamIdx = rIdx;
    state.runtime.spotlight = { kind: "team", teamIdx: rIdx };
    state.runtime.spotlightBoardPeek = false;
    localBoardPeek = false;

    // Uruchom świeży licznik czasu dla drużyny kradnącej (z bonusem dla złożonych pytań!)
    const dur = getQuestionTimerDurationForItem(stealCell);
    const autoStart = state.config.meta.answerTimerAutoStart !== false;
    state.runtime.qTimer = {
      duration: dur,
      remaining: dur,
      running: autoStart,
      endAt: autoStart ? Date.now() + dur * 1000 : 0
    };
    qTimerExpiredNotified = false;
    lastQTimerWholeSec = dur;

    SoundFX.lifeline();
    announceAll(`🦊 ${rivalTeam.icon} ${rivalTeam.name} KRADNIE POLE! Bez ryzyka minusowych pkt!`, "#f97316", "lifeline");
    saveState();
    renderScoreboardBar();
    renderPlayersDocks();
    renderSpotlight();
  }

  function declineBingoStealOffer() {
    if (!window.TurniejNet?.isHost()) return;
    const offer = state.runtime.bingoStealOffer;
    if (!offer) return;
    const key = activeBingoCellKey || state.runtime.bingoActiveKey;
    const cell = state.config.bingo.cells[key] || {};
    const ansText = getBingoCellAnswerText(cell);
    const origTeam = state.config.teams[offer.origTeamIdx];
    const curOwner = state.runtime.bingoOwners[key];

    if (curOwner !== "team1" && curOwner !== "team2") {
      state.runtime.bingoOwners[key] = "missed";
      lastClaimedBingoKey = key;
    }
    markHiddenModifierTriggered(key);
    resetTeamStreak(offer.origTeamIdx);

    if (offer.origShielded) {
      SoundFX.lifeline();
      showAnswerRevealSplash({
        tag: `🛡️ TARCZA OBRONIŁA ${origTeam.name.toUpperCase()}!`,
        answerText: ansText || (offer.fromTimeout ? "CZAS MINĄŁ" : "BŁĘDNA ODPOWIEDŹ"),
        subText: `0 PKT (tarcza obroniła pkt • seria wyzerowana)`,
        color: "#38bdf8",
        sound: "lifeline"
      });
    } else {
      SoundFX.wrong();
      changeTeamScore(
        offer.origTeamIdx,
        -offer.origPts,
        offer.fromTimeout ? "⏱️ CZAS MINĄŁ" : offer.origMult === 2 ? "BINGO ⚡2× — BŁĄD" : "BINGO — BŁĄD",
        false
      );
      showAnswerRevealSplash({
        tag: offer.fromTimeout
          ? `⏱️ CZAS MINĄŁ — PORAŻKA ${origTeam.icon} ${origTeam.name}!`
          : `❌ ${origTeam.icon} ${origTeam.name} — NIE ZALICZONE`,
        answerText: ansText || "NIE ZALICZONE",
        subText: `-${offer.origPts} PKT${offer.origMult === 2 ? " (⚡2×)" : ""}`,
        color: "#ef4444",
        sound: "wrong"
      });
    }

    state.runtime.bingoStealOffer = null;
    state.runtime.bingoStealMode = false;
    window.TurniejNet?.clearSuggestions();
    closeBingoModal();
    renderScoreboardBar();
    renderBingo();
  }

  function resolveBingoStealAnswer(isWin, fromTimeout = false) {
    if (!window.TurniejNet?.isHost()) return;
    const offer = state.runtime.bingoStealOffer;
    if (!offer || offer.phase !== "answering") return;
    const key = activeBingoCellKey || state.runtime.bingoActiveKey;
    const cell = state.config.bingo.cells[key] || {};
    const ansText = getBingoCellAnswerText(cell);
    const origIdx = offer.origTeamIdx;
    const rIdx = offer.rivalTeamIdx;
    const origTeam = state.config.teams[origIdx];
    const rivalTeam = state.config.teams[rIdx];
    const curOwner = state.runtime.bingoOwners[key];

    // Pierwsza drużyna (która podjęła się pytania i nie trafiła) ZAWSZE traci serię i ponosi stratę (chyba że pkt obroniła Tarcza)
    const origLossText = offer.origShielded ? "0 PKT 🛡️ (seria 0)" : `-${offer.origPts} PKT`;
    resetTeamStreak(origIdx);
    if (!offer.origShielded) {
      changeTeamScore(
        origIdx,
        -offer.origPts,
        offer.fromTimeout ? "⏱️ CZAS MINĄŁ" : offer.origMult === 2 ? "BINGO ⚡2× — BŁĄD" : "BINGO — BŁĄD",
        false
      );
    }

    // Tarcza drużyny kradnącej zawsze znika po zakończeniu pytania (wygrana i przegrana)
    consumeTeamShield(rIdx);

    if (isWin) {
      const rMult = getTeamMultiplier(rIdx);
      consumeTeamMultiplier(rIdx);
      const { streak, mult: sMult } = incrementTeamStreak(rIdx);
      const rPts = Math.round(offer.basePts * rMult * sMult);
      const multNote = formatMultSummary(rMult, streak, sMult);
      state.runtime.bingoOwners[key] = rIdx === 0 ? "team1" : "team2";
      lastClaimedBingoKey = key;
      const modBonusNote = applyHiddenModifierWinReward(key, rIdx);
      SoundFX.correct();
      confetti.burst(125, [rivalTeam.color, "#f97316", "#fbbf24"]);
      changeTeamScore(rIdx, rPts, `🦊 KRADZIEŻ BINGO!${multNote}`, false);
      showAnswerRevealSplash({
        tag: `🦊 KRADZIEŻ UDANA! — ${rivalTeam.icon} ${rivalTeam.name}`,
        answerText: ansText || "POPRAWNA ODPOWIEDŹ!",
        subText: `+${rPts} PKT${multNote}${modBonusNote ? ` • ${modBonusNote}` : ""} • ${origTeam.name}: ${origLossText}`,
        color: "#f97316",
        sound: "correct"
      });
      checkAndCelebrateNewBingo();
    } else {
      // Kradnąca drużyna NIE traci punktów przy błędzie ani przy upływie czasu!
      if (curOwner !== "team1" && curOwner !== "team2") {
        state.runtime.bingoOwners[key] = "missed";
        lastClaimedBingoKey = key;
      }
      markHiddenModifierTriggered(key);
      SoundFX.wrong();
      showAnswerRevealSplash({
        tag: fromTimeout
          ? `⏱️ CZAS KRADZIEŻY MINĄŁ — ${rivalTeam.name} BEZ KARY!`
          : `🦊 KRADZIEŻ NIEUDANA — ${rivalTeam.name} BEZ KARY!`,
        answerText: ansText || "NIE ZALICZONE",
        subText: `${rivalTeam.name}: 0 PKT • ${origTeam.name}: ${origLossText}`,
        color: "#ef4444",
        sound: "wrong"
      });
    }

    state.runtime.bingoStealOffer = null;
    state.runtime.bingoStealMode = false;
    window.TurniejNet?.clearSuggestions();
    closeBingoModal();
    renderScoreboardBar();
    renderBingo();
  }

  function resolveBingoForTeam(tIdx, isWin, fromTimeout = false) {
    if (!window.TurniejNet?.isHost()) return;
    const key = activeBingoCellKey || state.runtime.bingoActiveKey;
    if (!key) return;
    activeBingoCellKey = key;

    // Obsługa aktywnej fazy Kradzieży (Steal Offer / Steal Answering)
    const activeOffer = state.runtime.bingoStealOffer;
    if (activeOffer) {
      if (activeOffer.phase === "offer") {
        if (isWin) acceptBingoStealOffer();
        else declineBingoStealOffer();
        return;
      }
      if (activeOffer.phase === "answering") {
        resolveBingoStealAnswer(isWin, fromTimeout);
        return;
      }
    }

    const team = state.config.teams[tIdx];
    const teamId = tIdx === 0 ? "team1" : "team2";
    const [r] = key.split("-").map(Number);
    const cell = state.config.bingo.cells[key] || {};
    const hiddenMod = state.runtime.bingoHiddenModifiers?.[key];
    const hasHiddenDouble = Boolean(hiddenMod && !hiddenMod.triggered && hiddenMod.type === "double");
    const rawBasePts = cell.isFree ? 20 : Number(state.config.bingo.pointTiers[r] ?? 5);
    const winBasePts = hasHiddenDouble ? rawBasePts * 2 : rawBasePts;
    const mult = getTeamMultiplier(tIdx);
    const curOwner = state.runtime.bingoOwners[key];
    const ansText = getBingoCellAnswerText(cell);
    const isAlreadyOwnCell = curOwner === teamId;
    const isOpponentOwned = Boolean(curOwner && curOwner !== "missed" && curOwner !== teamId);
    const wasBoardSteal = !isAlreadyOwnCell && (Boolean(state.runtime.bingoStealMode) || isOpponentOwned);

    if (isWin && isOpponentOwned && getTeamStealsLeft(tIdx) <= 0) {
      SoundFX.wrong();
      toast(`⚠️ ${team.name} nie ma już Kradzieży (0/${getMaxStealsPerTeam()}) — nie może przejąć pola rywala!`, "#ef4444");
      return;
    }

    consumeTeamMultiplier(tIdx);

    if (isWin) {
      consumeTeamShield(tIdx);
      if (wasBoardSteal) consumeTeamSteal(tIdx);
      const { streak, mult: sMult } = incrementTeamStreak(tIdx);
      const pts = Math.round(winBasePts * mult * sMult);
      const multNote = formatMultSummary(mult, streak, sMult);
      state.runtime.bingoOwners[key] = teamId;
      lastClaimedBingoKey = key;
      const modBonusNote = applyHiddenModifierWinReward(key, tIdx);
      SoundFX.correct();
      confetti.burst(wasBoardSteal || modBonusNote ? 115 : sMult > 1 ? 95 : 65, [team.color, "#fbbf24"]);
      changeTeamScore(tIdx, pts, wasBoardSteal ? `🔥 PRZEJĘCIE BINGO!${multNote}` : `BINGO${multNote}`, false);
      showAnswerRevealSplash({
        tag: wasBoardSteal ? `🔥 PRZEJĘCIE POLA! — ${team.icon} ${team.name}` : `✅ ${team.icon} ${team.name} — ZALICZONE!`,
        answerText: ansText || "POPRAWNA ODPOWIEDŹ!",
        subText: `+${pts} PKT${multNote}${modBonusNote ? ` • ${modBonusNote}` : ""}`,
        color: wasBoardSteal ? "#f97316" : "#10b981",
        sound: "correct"
      });
      checkAndCelebrateNewBingo();
      window.TurniejNet?.clearSuggestions();
      closeBingoModal();
      renderScoreboardBar();
      renderBingo();
      return;
    }

    // PORAŻKA PIERWSZEJ DRUŻYNY (błędna odpowiedź lub koniec czasu):
    // Ukryty modyfikator ×2 podwaja WYŁĄCZNIE nagrodę za poprawną odpowiedź — nie podwaja kary!
    const origPts = Math.round(rawBasePts * mult);
    const origShielded = consumeTeamShield(tIdx);
    const rivalIdx = 1 - tIdx;
    const rivalTeamId = rivalIdx === 0 ? "team1" : "team2";
    const rivalSteals = getTeamStealsLeft(rivalIdx);
    const canOfferReboundSteal = rivalSteals > 0 && curOwner !== rivalTeamId && !hasLuckGame(cell);

    if (canOfferReboundSteal) {
      pauseQuestionTimer(true);
      state.runtime.bingoAnswerShown = false;
      state.runtime.estimateReveal = null;
      state.runtime.estimateChecked = false;
      state.runtime.orderCheckResult = null;
      state.runtime.pairCheckResult = null;
      state.runtime.bingoStealOffer = {
        phase: "offer",
        origTeamIdx: tIdx,
        rivalTeamIdx: rivalIdx,
        basePts: winBasePts,
        origPts,
        origMult: mult,
        origShielded,
        fromTimeout
      };
      // Pokaż obie drużyny podczas decyzji o kradzieży (albo po akceptacji przejdzie w zoom kradnącej!)
      state.runtime.spotlight = { kind: "team", teamIdx: "both" };
      SoundFX.wrong();
      announceAll(`🦊 ${team.name} nie trafiło! Czy ${state.config.teams[rivalIdx].name} KRADNIE pole?`, "#f97316", "wrong");
      saveState();
      renderScoreboardBar();
      renderPlayersDocks();
      renderSpotlight();
      return;
    }

    // Przeciwnik nie ma już kradzieży (lub pole już należy do rywala) — standardowe rozstrzygnięcie od razu!
    if (curOwner !== "team1" && curOwner !== "team2") {
      state.runtime.bingoOwners[key] = "missed";
      lastClaimedBingoKey = key;
    }
    markHiddenModifierTriggered(key);
    resetTeamStreak(tIdx);
    if (origShielded) {
      SoundFX.lifeline();
      showAnswerRevealSplash({
        tag: `🛡️ TARCZA OBRONIŁA ${team.name.toUpperCase()}!`,
        answerText: ansText || (fromTimeout ? "CZAS MINĄŁ" : "BŁĘDNA ODPOWIEDŹ"),
        subText: `0 PKT (tarcza obroniła pkt • seria wyzerowana)`,
        color: "#38bdf8",
        sound: "lifeline"
      });
    } else {
      SoundFX.wrong();
      changeTeamScore(tIdx, -origPts, fromTimeout ? "⏱️ CZAS MINĄŁ" : mult === 2 ? "BINGO ⚡2× — BŁĄD" : "BINGO — BŁĄD", false);
      showAnswerRevealSplash({
        tag: fromTimeout
          ? `⏱️ CZAS MINĄŁ — PORAŻKA ${team.icon} ${team.name}!`
          : `❌ ${team.icon} ${team.name} — BŁĘDNA ODPOWIEDŹ`,
        answerText: ansText || "NIE ZALICZONE",
        subText: `-${origPts} PKT${mult === 2 ? " (⚡2×)" : ""}`,
        color: "#ef4444",
        sound: "wrong"
      });
    }
    window.TurniejNet?.clearSuggestions();
    closeBingoModal();
    renderScoreboardBar();
    renderBingo();
  }

  function resolveActiveTeamOutcome(isWin, fromTimeout = false) {
    if (!window.TurniejNet?.isHost()) return;
    const spotTeam =
      state.runtime.view === "clues" &&
      state.runtime.spotlight?.kind === "team" &&
      (state.runtime.spotlight.teamIdx === 0 || state.runtime.spotlight.teamIdx === 1)
        ? Number(state.runtime.spotlight.teamIdx)
        : null;
    const tIdx = spotTeam !== null ? spotTeam : activeControlTeamIdx;
    if (spotTeam !== null && activeControlTeamIdx !== spotTeam) {
      activeControlTeamIdx = spotTeam;
      state.runtime.activeControlTeamIdx = spotTeam;
    }
    const team = state.config.teams[tIdx];

    if (state.runtime.bingoActiveKey) {
      resolveBingoForTeam(tIdx, isWin, fromTimeout);
      return;
    }

    if (state.runtime.view === "clues") {
      if (state.runtime.cluesAnswerShown) {
        toast("ℹ️ Ta runda 4 Materiałów została już zakończona — przejdź do następnej (NEXT ▶)!", "#fbbf24");
        return;
      }
      const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex] || {};
      const rawCount = (state.runtime.cluesRevealed || []).filter(Boolean).length;
      const effectiveCount = Math.max(1, rawCount);
      const ptsTable = state.config.fourClues.pointsByRevealed || [40, 30, 20, 10];
      const basePts = ptsTable[Math.max(0, Math.min(3, effectiveCount - 1))] ?? 10;
      const mult = getTeamMultiplier(tIdx);
      consumeTeamMultiplier(tIdx);

      if (isWin) {
        consumeTeamShield(tIdx);
        state.runtime.activeShieldTeams = [false, false];
        state.runtime.cluesFirstLockUntil = 0;
        stopAllActiveMedia($("#view-clues"));
        const { streak, mult: sMult } = incrementTeamStreak(tIdx);
        const pts = Math.round(basePts * mult * sMult);
        const multNote = formatMultSummary(mult, streak, sMult);
        state.runtime.cluesAnswerShown = true;
        window.TurniejNet?.resetBuzzer();
        SoundFX.correct();
        confetti.burst(sMult > 1 ? 95 : 65, [team.color, "#fbbf24"]);
        changeTeamScore(tIdx, pts, `4 MATERIAŁY${multNote}`, false);
        showAnswerRevealSplash({
          tag: `✅ ${team.icon} ${team.name} — ZGADLI!`,
          answerText: round.answer || "POPRAWNA ODPOWIEDŹ!",
          subText: `+${pts} PKT${multNote}`,
          color: "#10b981",
          sound: "correct"
        });
      } else {
        const penaltyPts = getFourCluesWrongPenalty(basePts, mult);
        const shielded = consumeTeamShield(tIdx);
        resetTeamStreak(tIdx);
        if (shielded) {
          saveState();
          SoundFX.lifeline();
          showAnswerRevealSplash({
            tag: `🛡️ DRUGA SZANSA OBRONIŁA ${team.name.toUpperCase()}!`,
            answerText: fromTimeout ? "Czas minął — brak kary" : "Błędny strzał — brak kary",
            subText: `0 PKT (tarcza obroniła pkt • seria wyzerowana)`,
            color: "#38bdf8",
            sound: "lifeline"
          });
        } else {
          SoundFX.wrong();
          if (penaltyPts > 0) {
            changeTeamScore(tIdx, -penaltyPts, fromTimeout ? "⏱️ CZAS MINĄŁ" : mult === 2 ? "4 MATERIAŁY ⚡2×" : "4 MATERIAŁY", false);
          }
          showAnswerRevealSplash({
            tag: fromTimeout
              ? `⏱️ CZAS MINĄŁ — PORAŻKA ${team.icon} ${team.name}!`
              : `❌ ${team.icon} ${team.name} — PUDŁO!`,
            answerText: fromTimeout ? "Koniec czasu!" : "Błędna odpowiedź!",
            subText: penaltyPts > 0 ? `-${penaltyPts} PKT${mult === 2 ? " (⚡2×)" : ""}` : "0 PKT",
            color: "#ef4444",
            sound: "wrong"
          });
        }
      }
      if (state.runtime.spotlight?.kind === "team") {
        state.runtime.spotlight = null;
        state.runtime.spotlightBoardPeek = false;
        localBoardPeek = false;
        renderSpotlight();
      }
      autoResetTimerIfIdle();
      saveState();
      renderScoreboardBar();
      renderPlayersDocks();
      renderFourClues();
      return;
    }

    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId) {
      resolveAuctionQuestion(isWin, fromTimeout);
      return;
    }

    // Poza pytaniem: szybkie +5 / -5 dla aktywnej drużyny
    SoundFX.click();
    changeTeamScore(tIdx, isWin ? 5 : -5, "", false);
  }

  function ensureAuctionWalletRuntime(rt = state?.runtime, cfg = state?.config) {
    if (!rt) return;
    if (cfg?.auction) {
      if (cfg.auction.startingChips === undefined) cfg.auction.startingChips = 200;
      if (cfg.auction.chipsToPtsRate === undefined) cfg.auction.chipsToPtsRate = 1;
      if (cfg.auction.loanAmount === undefined) cfg.auction.loanAmount = 100;
      if (cfg.auction.loanFeePct === undefined) cfg.auction.loanFeePct = 15;
      if (cfg.auction.maxLoansPerTeam === undefined) cfg.auction.maxLoansPerTeam = 2;
    }
    const startChips = Math.max(0, Number(cfg?.auction?.startingChips ?? 200));
    if (!Array.isArray(rt.auctionWallets) || rt.auctionWallets.length < 2) {
      rt.auctionWallets = [startChips, startChips];
    }
    if (!Array.isArray(rt.auctionLoansTaken) || rt.auctionLoansTaken.length < 2) {
      rt.auctionLoansTaken = [0, 0];
    }
    if (!Array.isArray(rt.auctionLoanDebt) || rt.auctionLoanDebt.length < 2) {
      rt.auctionLoanDebt = [0, 0];
    }
    if (!Array.isArray(rt.auctionPassed) || rt.auctionPassed.length < 2) {
      rt.auctionPassed = [false, false];
    }
    const defSec = Math.max(5, Number(cfg?.auction?.timerSeconds ?? 10));
    if (!rt.auctionTimer || typeof rt.auctionTimer !== "object") {
      rt.auctionTimer = { duration: defSec, remaining: defSec, running: false, endAt: 0 };
    }
    if (typeof rt.auctionSettled !== "boolean") rt.auctionSettled = false;
    if (rt.auctionSettlementInfo === undefined) rt.auctionSettlementInfo = null;
  }

  function getAuctionStartingChips() {
    return Math.max(0, Number(state.config.auction?.startingChips ?? 200));
  }

  function getAuctionChipsRatio() {
    const r = Number(state.config.auction?.chipsToPtsRate ?? 1);
    return Number.isFinite(r) && r > 0 ? r : 1;
  }

  function getAuctionLoanConfig() {
    return {
      amount: Math.max(10, Number(state.config.auction?.loanAmount ?? 100)),
      feePct: Math.max(0, Number(state.config.auction?.loanFeePct ?? 15)),
      maxLoans: Math.max(0, Number(state.config.auction?.maxLoansPerTeam ?? 2))
    };
  }

  function hasAuctionActivity() {
    ensureAuctionWalletRuntime();
    const startChips = getAuctionStartingChips();
    return (
      Object.keys(state.runtime.auctionDone || {}).length > 0 ||
      Number(state.runtime.auctionLoansTaken[0] || 0) > 0 ||
      Number(state.runtime.auctionLoansTaken[1] || 0) > 0 ||
      Number(state.runtime.auctionWallets[0]) !== startChips ||
      Number(state.runtime.auctionWallets[1]) !== startChips
    );
  }

  function getTeamAuctionWallet(teamIdx) {
    ensureAuctionWalletRuntime();
    return Number(state.runtime.auctionWallets[teamIdx] || 0);
  }

  function takeAuctionBankLoan(teamIdx, actorName = null) {
    if (!window.TurniejNet?.isHost()) return false;
    ensureAuctionWalletRuntime();
    const team = state.config.teams[teamIdx];
    if (!team) return false;
    const { amount, feePct, maxLoans } = getAuctionLoanConfig();
    const taken = Number(state.runtime.auctionLoansTaken[teamIdx] || 0);
    if (maxLoans <= 0 || taken >= maxLoans) {
      SoundFX.wrong();
      if (actorName) {
        announceTeam(teamIdx, `🏦 ${team.name} wykorzystało limit pożyczek (${maxLoans}/${maxLoans})!`, "#ef4444", "wrong");
      } else {
        toast(`🏦 ${team.name} wykorzystało limit pożyczek (${maxLoans}/${maxLoans})!`, "#ef4444");
      }
      return false;
    }
    if (state.runtime.auctionSettled) unsettleAuctionFromMatchScore(true);

    let curWallet = Number(state.runtime.auctionWallets[teamIdx] || 0);
    let shiftedDeficit = 0;
    // Jeśli portfel był na minusie (np. po ryzykownym ⚡2×), przesuwamy stary minus do długu (0% ekstra prowizji),
    // żeby pożyczka dała pełną siłę licytacyjną +amount 🪙!
    if (curWallet < 0) {
      shiftedDeficit = Math.abs(curWallet);
      curWallet = 0;
    }
    const repayWithFee = Math.round(amount * (1 + feePct / 100));
    state.runtime.auctionWallets[teamIdx] = curWallet + amount;
    state.runtime.auctionLoansTaken[teamIdx] = taken + 1;
    state.runtime.auctionLoanDebt[teamIdx] = Number(state.runtime.auctionLoanDebt[teamIdx] || 0) + shiftedDeficit + repayWithFee;

    SoundFX.lifeline();
    const whoPrefix = actorName ? `👑 ${actorName} (${team.icon} ${team.name})` : `${team.icon} ${team.name}`;
    announceAll(
      `🏦 ${whoPrefix} bierze pożyczkę +${amount} 🪙 (spłata na Finał: -${repayWithFee} 🪙${feePct > 0 ? `, ${feePct}% prowizji` : ""})!`,
      "#fbbf24",
      "lifeline"
    );
    saveState();
    renderAuction();
    return true;
  }

  function settleAuctionToMatchScore(fromPodium = false) {
    if (!window.TurniejNet?.isHost()) return false;
    ensureAuctionWalletRuntime();
    if (state.runtime.auctionSettled) return false;
    if (fromPodium && !hasAuctionActivity()) return false;

    stopAuctionTimer();
    cancelAuctionRoulette();
    refundAuctionEscrow(true);
    if (state.runtime.auctionStage !== "pick") {
      state.runtime.auctionStage = "pick";
      state.runtime.auctionBid = 0;
      state.runtime.auctionLeaderIdx = null;
      state.runtime.auctionActiveCatId = null;
      state.runtime.auctionAnswerShown = false;
      hostLocalPeek.auction = false;
      resetAuctionTimer();
      autoResetTimerIfIdle();
    }
    const ratio = getAuctionChipsRatio();
    const rawChips = [Number(state.runtime.auctionWallets[0] || 0), Number(state.runtime.auctionWallets[1] || 0)];
    const debt = [Number(state.runtime.auctionLoanDebt[0] || 0), Number(state.runtime.auctionLoanDebt[1] || 0)];
    const netChips = [rawChips[0] - debt[0], rawChips[1] - debt[1]];
    const appliedPts = [Math.round(netChips[0] * ratio), Math.round(netChips[1] * ratio)];

    for (let i = 0; i < 2; i++) {
      state.config.teams[i].score = Number(state.config.teams[i].score || 0) + appliedPts[i];
      if (appliedPts[i] !== 0) {
        recordModePoints("auction", i, appliedPts[i]);
        spawnScoreShower(i, appliedPts[i]);
      }
    }

    state.runtime.auctionSettled = true;
    state.runtime.auctionSettlementInfo = { appliedPts, rawChips, debt, netChips, ratio };
    SoundFX.jackpot();
    saveState();
    renderScoreboardBar();
    renderLobby();
    renderAuction();
    return true;
  }

  function unsettleAuctionFromMatchScore(silent = false) {
    if (!window.TurniejNet?.isHost()) return false;
    ensureAuctionWalletRuntime();
    const info = state.runtime.auctionSettlementInfo;
    if (!state.runtime.auctionSettled || !info) return false;
    const applied = info.appliedPts || [0, 0];
    for (let i = 0; i < 2; i++) {
      const pts = Number(applied[i] || 0);
      state.config.teams[i].score = Number(state.config.teams[i].score || 0) - pts;
      if (pts !== 0) recordModePoints("auction", i, -pts);
    }
    state.runtime.auctionSettled = false;
    state.runtime.auctionSettlementInfo = null;
    if (!silent) {
      SoundFX.click();
      toast("↩ Cofnięto rozliczenie Licytacji — możecie grać dalej!", "#38bdf8");
    }
    saveState();
    renderScoreboardBar();
    renderLobby();
    renderAuction();
    return true;
  }

  function refundAuctionEscrow(silent = false) {
    ensureAuctionWalletRuntime();
    const esc = state.runtime.auctionEscrow;
    if (esc && esc.teamIdx !== null && Number(esc.amount || 0) > 0) {
      const tIdx = Number(esc.teamIdx);
      const amt = Number(esc.amount);
      if (state.config.teams[tIdx]) {
        state.runtime.auctionWallets[tIdx] = Number(state.runtime.auctionWallets[tIdx] || 0) + amt;
      }
    }
    state.runtime.auctionEscrow = { teamIdx: null, amount: 0 };
  }

  function resolveAuctionQuestion(isCorrect, fromTimeout = false) {
    if (!window.TurniejNet?.isHost()) return;
    ensureAuctionWalletRuntime();
    if (state.runtime.auctionSettled) unsettleAuctionFromMatchScore(true);
    const idx = state.runtime.auctionLeaderIdx ?? activeControlTeamIdx;
    const team = state.config.teams[idx];
    const mult = getTeamMultiplier(idx);
    const rawBid = Number(state.runtime.auctionBid || 0);
    const escAmt = state.runtime.auctionEscrow?.teamIdx === idx ? Number(state.runtime.auctionEscrow.amount || 0) : 0;
    state.runtime.auctionEscrow = { teamIdx: null, amount: 0 };

    const catId = state.runtime.auctionActiveCatId;
    const cat = state.config.auction.categories.find((c) => c.id === catId) || {};

    consumeTeamMultiplier(idx);

    if (isCorrect) {
      consumeTeamShield(idx);
      const { streak, mult: sMult } = incrementTeamStreak(idx);
      const profit = Math.round(rawBid * mult * sMult);
      const multNote = formatMultSummary(mult, streak, sMult);
      state.runtime.auctionDone[catId] = { winnerIdx: idx, bid: profit, correct: true };
      SoundFX.correct();
      confetti.burst(sMult > 1 ? 115 : 85, [team.color, "#fbbf24"]);
      // Zwróć zablokowane żetony (escrow) + dodaj wygraną do Portfela Licytacji!
      state.runtime.auctionWallets[idx] = Number(state.runtime.auctionWallets[idx] || 0) + escAmt + profit;
      const ms = ensureMatchStats();
      if (!ms.bestAuction || profit > Number(ms.bestAuction.bid || 0)) {
        ms.bestAuction = { teamIdx: idx, bid: profit, catName: cat.name || "Kategoria" };
      }
      showAnswerRevealSplash({
        tag: `✅ ${team.icon} ${team.name} — WYGRANA LICYTACJA!`,
        answerText: cat.answer || "POPRAWNA ODPOWIEDŹ!",
        subText: `+${profit} 🪙${multNote} • Portfel: ${state.runtime.auctionWallets[idx]} 🪙`,
        color: "#10b981",
        sound: "correct"
      });
    } else {
      const shielded = consumeTeamShield(idx);
      resetTeamStreak(idx);
      const totalRisk = Math.round(rawBid * mult);
      state.runtime.auctionDone[catId] = { winnerIdx: idx, bid: shielded ? 0 : totalRisk, correct: false };
      if (shielded) {
        SoundFX.lifeline();
        if (escAmt > 0) state.runtime.auctionWallets[idx] = Number(state.runtime.auctionWallets[idx] || 0) + escAmt;
        showAnswerRevealSplash({
          tag: `🛡️ BEZPIECZNY ZAKŁAD OBRONIŁ ${team.name.toUpperCase()}!`,
          answerText: cat.answer || "Błędna odpowiedź",
          subText: `0 🪙 (tarcza obroniła pkt • seria wyzerowana • zwrot ${escAmt} 🪙)`,
          color: "#38bdf8",
          sound: "lifeline"
        });
      } else {
        SoundFX.wrong();
        // Stawka escAmt już zeszła z portfela przy licytowaniu! Jeśli było ⚡2×, dopisz różnicę (ryzyko w obie strony)!
        const extraPenalty = totalRisk - escAmt;
        if (extraPenalty !== 0) {
          state.runtime.auctionWallets[idx] = Number(state.runtime.auctionWallets[idx] || 0) - extraPenalty;
        }
        showAnswerRevealSplash({
          tag: fromTimeout
            ? `⏱️ CZAS MINĄŁ — PRZEGRANA LICYTACJA ${team.icon} ${team.name}!`
            : `❌ ${team.icon} ${team.name} — PRZEGRANA LICYTACJA`,
          answerText: cat.answer || "Błędna odpowiedź",
          subText: `-${totalRisk} 🪙${mult === 2 ? " (⚡2×)" : ""} • Portfel: ${state.runtime.auctionWallets[idx]} 🪙`,
          color: "#ef4444",
          sound: "wrong"
        });
      }
    }

    // Wyczyść wszystkie tarcze po zakończeniu pytania Licytacji (żeby żadna nie wyciekła do kolejnej kategorii)
    state.runtime.activeShieldTeams = [false, false];
    state.runtime.spotlight = null;
    state.runtime.spotlightBoardPeek = false;
    localBoardPeek = false;
    state.runtime.auctionStage = "pick";
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionPassed = [false, false];
    state.runtime.auctionActiveCatId = null;
    state.runtime.auctionAnswerShown = false;
    state.runtime.abcdSelected = null;
    state.runtime.abcdEliminated = [];
    state.runtime.tfSelected = null;
    state.runtime.orderBlocks = [];
    state.runtime.orderCheckResult = null;
    state.runtime.pairRightOrder = [];
    state.runtime.pairLinks = {};
    state.runtime.pairLockedLefts = [];
    state.runtime.pairCheckResult = null;
    state.runtime.estimateGuess = null;
    state.runtime.estimateChecked = false;
    state.runtime.estimateHintUsed = false;
    state.runtime.estimateHintRange = null;
    state.runtime.estimateReveal = null;
    lastLocalEstimateInputAt = 0;
    hostLocalPeek.auction = false;
    resetAuctionTimer();
    autoResetTimerIfIdle();
    saveState();
    renderSpotlight();
    renderScoreboardBar();
    renderPlayersDocks();
    renderAuction();
  }

  function factoryResetToBasic() {
    if (!window.TurniejNet?.isHost()) return;
    if (!confirm("Zresetować WSZYSTKIE ustawienia, punkty i pytania do wersji podstawowej (BASIC)?")) return;
    stopAuctionTimer();
    cancelAuctionRoulette();
    cancelToolsTimers();
    if (bingoBonusHighlightTimer) {
      clearTimeout(bingoBonusHighlightTimer);
      bingoBonusHighlightTimer = null;
    }
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("turniej_o_grach_state_v1");
    numbersActionMode = null;
    numbersTradeFirstId = null;
    numbersTradeTopup = { fromIdx: 0, amount: 0 };
    hostLocalPeek.bingo = false;
    hostLocalPeek.clues = false;
    hostLocalPeek.auction = false;
    state = loadState();
    for (let i = 0; i < 2; i++) {
      if (scoreRollRafs[i]) {
        cancelAnimationFrame(scoreRollRafs[i]);
        scoreRollRafs[i] = null;
      }
      displayedTeamScores[i] = Number(state.config.teams[i]?.score || 0);
    }
    lastAnimatedBidPulseId = 0;
    lastAnimatedLifelinePulseId = 0;
    activeControlTeamIdx = 0;
    auctionTimeLeft = state.config.auction.timerSeconds || 10;
    localBoardPeek = false;
    lastCluesLockWholeSec = 0;
    window.TurniejNet?.hostClearSecretPeek();
    window.TurniejNet?.hostClearSecretClues();
    window.TurniejNet?.resetBuzzer();
    window.TurniejNet?.clearSuggestions();
    saveState();
    renderAll();
    if (!$("#editor-modal").classList.contains("hidden")) renderEditor();
    SoundFX.spotlight();
    toast("↺ Przywrócono ustawienia podstawowe (BASIC)!", "#00e5ff");
  }

  function isDoubleLifeline(ll) {
    return Boolean(ll && (ll.isDouble || /x2|2x|podwój/i.test(ll.name || "")));
  }

  function getTeamMultiplier(teamIdx) {
    return hasTeamDouble(teamIdx) ? 2 : 1;
  }

  function consumeTeamMultiplier(teamIdx) {
    setTeamDouble(teamIdx, false);
  }

  // -------------------- LICZNIK CZASU NA ODPOWIEDŹ (ZSYNCHRONIZOWANY HOST + GRACZE) --------------------
  function getQTimer() {
    if (!state.runtime.qTimer) {
      const def = Number(state.config.meta.answerTimerSeconds || 30);
      state.runtime.qTimer = { duration: def, remaining: def, running: false, endAt: 0 };
    }
    return state.runtime.qTimer;
  }

  function getQTimerRemainingSec() {
    const qt = getQTimer();
    if (qt.running && qt.endAt) {
      return Math.max(0, (qt.endAt - Date.now()) / 1000);
    }
    return Math.max(0, Number(qt.remaining ?? qt.duration ?? 30));
  }

  function startQuestionTimer(customSec = null, reset = true) {
    if (!window.TurniejNet?.isHost()) return;
    const qt = getQTimer();
    const defDur = Number(customSec ?? state.config.meta.answerTimerSeconds ?? 30);
    if (reset) {
      qt.duration = defDur;
      qt.remaining = defDur;
    } else if (qt.remaining <= 0.1) {
      qt.remaining = qt.duration || defDur;
    }
    qt.running = true;
    qt.endAt = Date.now() + qt.remaining * 1000;
    qTimerExpiredNotified = false;
    lastQTimerWholeSec = Math.ceil(qt.remaining);
    saveState();
    renderAllQTimers();
  }

  function pauseQuestionTimer(silent = false) {
    if (!window.TurniejNet?.isHost()) return;
    const qt = getQTimer();
    if (!qt.running) return;
    qt.remaining = getQTimerRemainingSec();
    qt.running = false;
    qt.endAt = 0;
    if (!silent) saveState();
    renderAllQTimers();
  }

  function toggleQuestionTimer() {
    if (!window.TurniejNet?.isHost()) return;
    const qt = getQTimer();
    if (qt.running) pauseQuestionTimer();
    else startQuestionTimer(null, false);
  }

  function resetQuestionTimer(customSec = null, autoStart = false) {
    if (!window.TurniejNet?.isHost()) return;
    const qt = getQTimer();
    const activeItem = getActiveInteractiveQuestionItem();
    const defaultDur =
      state.runtime.view === "clues" && !activeItem
        ? getFourCluesTimerDuration()
        : activeItem
        ? getQuestionTimerDurationForItem(activeItem)
        : Number(state.config.meta.answerTimerSeconds ?? 30);
    const dur = Number(customSec ?? defaultDur);
    qt.duration = dur;
    qt.remaining = dur;
    qt.running = Boolean(autoStart);
    qt.endAt = autoStart ? Date.now() + dur * 1000 : 0;
    qTimerExpiredNotified = false;
    lastQTimerWholeSec = Math.ceil(dur);
    saveState();
    renderAllQTimers();
  }

  function addQuestionTimerSeconds(delta = 15, silent = false) {
    if (!window.TurniejNet?.isHost()) return;
    const qt = getQTimer();
    const cur = getQTimerRemainingSec();
    const next = Math.max(0, cur + delta);
    qt.duration = Math.max(qt.duration || 30, Math.ceil(next));
    qt.remaining = next;
    if (qt.running) qt.endAt = Date.now() + next * 1000;
    qTimerExpiredNotified = false;
    lastQTimerWholeSec = Math.ceil(next);
    if (!silent) {
      SoundFX.lifeline();
      saveState();
      renderAllQTimers();
      announceAll(`⏱️ Dodano +${delta}s do licznika odpowiedzi!`, "#00e5ff", "lifeline");
    } else {
      renderAllQTimers();
    }
  }

  function buildQTimerHtml() {
    const qt = getQTimer();
    const rem = getQTimerRemainingSec();
    const dur = Math.max(1, Number(qt.duration || 30));
    const pct = Math.max(0, Math.min(100, (rem / dur) * 100));
    const whole = Math.ceil(rem);
    const cls = whole <= 5 && rem > 0 ? "is-critical" : whole <= 10 && rem > 0 ? "is-amber" : whole === 0 ? "is-critical" : "";
    const isHost = window.TurniejNet?.isHost();
    const isCluesAutoRevealMode =
      state.runtime.view === "clues" &&
      !state.runtime.cluesAnswerShown &&
      !(state.runtime.spotlight?.kind === "team" && (state.runtime.spotlight.teamIdx === 0 || state.runtime.spotlight.teamIdx === 1));
    const nextHiddenClueIdx = isCluesAutoRevealMode
      ? [0, 1, 2, 3].find((i) => !(state.runtime.cluesRevealed || [])[i])
      : undefined;
    const autoRevealPillHtml = isCluesAutoRevealMode
      ? nextHiddenClueIdx !== undefined
        ? `<span class="qtimer-autoreveal-pill" title="Po upływie czasu kolejna podpowiedź odsłoni się automatycznie">🔓 Auto-odsłona #${nextHiddenClueIdx + 1} po 0s</span>`
        : `<span class="qtimer-autoreveal-pill is-all-open" title="Wszystkie 4 podpowiedzi są już odsłonięte">👁️ Wszystkie 4 odkryte</span>`
      : "";
    return `
      <div class="qtimer-bar ${cls} ${isCluesAutoRevealMode ? "is-clues-autoreveal" : ""}" data-qtimer-bar="1">
        <span style="font-size:1rem">⏱️</span>
        <span class="qtimer-digits">${whole}s</span>
        <div class="qtimer-track"><div class="qtimer-fill" style="width:${pct.toFixed(1)}%"></div></div>
        ${autoRevealPillHtml}
        ${
          isHost
            ? `<div class="qtimer-ctrls host-only">
                <button class="btn btn-xs btn-secondary" data-qtimer-act="toggle" title="Start / Pauza">${qt.running ? "⏸" : "▶"}</button>
                <button class="btn btn-xs btn-secondary" data-qtimer-act="add15" title="Dodaj +15 sekund">+15s</button>
                <button class="btn btn-xs btn-ghost" data-qtimer-act="reset" title="Resetuj licznik">↺</button>
              </div>`
            : ""
        }
      </div>
    `;
  }

  function renderAllQTimers() {
    const html = buildQTimerHtml();
    $$(".qtimer-mount").forEach((m) => {
      m.innerHTML = html;
    });
  }

  function evaluateSelectedAnswerOnTimeout() {
    const activeItem = state.runtime.bingoActiveKey
      ? state.config.bingo.cells[state.runtime.bingoActiveKey]
      : state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId
      ? state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId)
      : null;
    if (!activeItem) return { hasSelection: false, isWin: false, label: "" };

    // 1. Prawda / Fałsz
    if (hasTrueFalse(activeItem) && state.runtime.tfSelected) {
      const sel = String(state.runtime.tfSelected).toLowerCase();
      const cor = String(activeItem.tfAnswer || "").toLowerCase();
      return { hasSelection: true, isWin: sel === cor, label: sel === "true" ? "PRAWDA" : "FAŁSZ" };
    }

    // 2. Bloczki kolejnościowe
    if (hasOrderBlocks(activeItem) && Array.isArray(state.runtime.orderBlocks) && state.runtime.orderBlocks.length) {
      const sol = getItemOrderList(activeItem);
      const blks = state.runtime.orderBlocks;
      if (blks.length === sol.length) {
        let okCount = 0;
        blks.forEach((b, i) => {
          if (b.text === sol[i]) okCount++;
        });
        return { hasSelection: true, isWin: okCount === sol.length, label: `kolejność ${okCount}/${sol.length}` };
      }
    }

    // 3. Połącz w pary
    if (hasMatchPairs(activeItem)) {
      const links = state.runtime.pairLinks || {};
      if (Object.keys(links).length > 0) {
        const pairs = getItemMatchPairs(activeItem);
        const rightOrder = Array.isArray(state.runtime.pairRightOrder) ? state.runtime.pairRightOrder : [];
        let okCount = 0;
        pairs.forEach((p, lIdx) => {
          const rIdx = links[lIdx];
          if (rIdx !== undefined && rIdx !== null && rightOrder[rIdx] === p.right) okCount++;
        });
        return { hasSelection: true, isWin: okCount === pairs.length, label: `pary ${okCount}/${pairs.length}` };
      }
    }

    // 4. Strzał w cel (Estimate)
    if (hasEstimateQuestion(activeItem)) {
      const inp = $("#spotlight-modal:not(.hidden) [data-estimate-input]") || $("#input-estimate-guess") || $("[data-estimate-input]");
      if (inp) {
        const parsedEst = parseEstimateInputValue(inp.value);
        if (parsedEst.kind === "valid") state.runtime.estimateGuess = parsedEst.value;
        else if (parsedEst.kind === "empty") state.runtime.estimateGuess = null;
      }
      const rawG = state.runtime.estimateGuess;
      if (rawG !== null && rawG !== "" && Number.isFinite(Number(rawG))) {
        const est = activeItem.estimate;
        const target = Number(est.target);
        const baseTol = Math.abs(Number(est.tolerance || 10));
        const effTol = state.runtime.estimateHintUsed ? Math.round(baseTol * 2) : baseTol;
        const guess = Number(rawG);
        const hit = Math.abs(guess - target) <= effTol;
        return { hasSelection: true, isWin: hit, label: `strzał ${guess}${est.unit ? " " + est.unit : ""}` };
      }
    }

    // 5. ABCD
    if (hasVisibleAbcd(activeItem) && state.runtime.abcdSelected) {
      const sel = String(state.runtime.abcdSelected).toUpperCase();
      const cor = String(activeItem.correctOption || "").toUpperCase();
      if (cor) {
        return { hasSelection: true, isWin: sel === cor, label: `opcja ${sel}` };
      }
    }

    return { hasSelection: false, isWin: false, label: "" };
  }

  setInterval(() => {
    const qt = getQTimer();
    if (!qt.running) return;
    const rem = getQTimerRemainingSec();
    const whole = Math.ceil(rem);
    const dur = Math.max(1, Number(qt.duration || 30));
    const pct = Math.max(0, Math.min(100, (rem / dur) * 100));

    $$("[data-qtimer-bar]").forEach((bar) => {
      const dig = $(".qtimer-digits", bar);
      const fill = $(".qtimer-fill", bar);
      if (dig) dig.textContent = `${whole}s`;
      if (fill) fill.style.width = `${pct.toFixed(1)}%`;
      bar.classList.toggle("is-amber", whole <= 10 && whole > 5);
      bar.classList.toggle("is-critical", whole <= 5);
    });

    if (whole !== lastQTimerWholeSec) {
      lastQTimerWholeSec = whole;
      if (whole > 0 && whole <= 5) SoundFX.tick();
    }
    if (rem <= 0 && !qTimerExpiredNotified) {
      qTimerExpiredNotified = true;
      const isCluesViewActive = state.runtime.view === "clues" && !state.runtime.cluesAnswerShown;
      const isCluesSingleTeamAnswering =
        isCluesViewActive &&
        state.runtime.spotlight?.kind === "team" &&
        (state.runtime.spotlight.teamIdx === 0 || state.runtime.spotlight.teamIdx === 1);
      const isCluesAutoRevealTick = isCluesViewActive && !isCluesSingleTeamAnswering;

      if (window.TurniejNet?.isHost()) {
        qt.running = false;
        qt.remaining = 0;
        qt.endAt = 0;

        if (isCluesAutoRevealTick) {
          const revealed = Array.isArray(state.runtime.cluesRevealed) ? state.runtime.cluesRevealed : [false, false, false, false];
          const nextHiddenIdx = [0, 1, 2, 3].find((i) => !revealed[i]);
          if (nextHiddenIdx !== undefined) {
            state.runtime.cluesRevealed[nextHiddenIdx] = true;
            lastUnblurredClueIdx = nextHiddenIdx;
            const openCnt = (state.runtime.cluesRevealed || []).filter(Boolean).length;
            if (nextHiddenIdx === 0 && openCnt === 1 && state.runtime.cluesRevealed[0]) {
              state.runtime.cluesFirstLockUntil = Date.now() + 5000;
            } else {
              state.runtime.cluesFirstLockUntil = 0;
            }
            SoundFX.clueUnblur();
            const durNext = getFourCluesTimerDuration();
            const autoStart = state.config.meta.answerTimerAutoStart !== false;
            state.runtime.qTimer = {
              duration: durNext,
              remaining: durNext,
              running: autoStart,
              endAt: autoStart ? Date.now() + durNext * 1000 : 0
            };
            qTimerExpiredNotified = false;
            lastQTimerWholeSec = durNext;
            announceAll(`⏱️ Czas minął — odsłaniam Podpowiedź #${nextHiddenIdx + 1}!`, "#38bdf8", "clueUnblur");
            saveState();
            renderFourClues();
            renderPlayersDocks();
            if (state.runtime.spotlight?.kind === "team") renderSpotlight();
          } else {
            SoundFX.click();
            announceAll("⏱️ Wszystkie 4 podpowiedzi są już odsłonięte!", "#fbbf24", "click");
            saveState();
            renderAllQTimers();
          }
          return;
        }

        SoundFX.gavel();
        const isBingoTimeoutEligible = Boolean(state.runtime.bingoActiveKey) && state.runtime.bingoStealOffer?.phase !== "offer";
        const isAuctionTimeoutEligible =
          state.runtime.view === "auction" &&
          state.runtime.auctionStage === "question" &&
          Boolean(state.runtime.auctionActiveCatId);
        const canAutoResolve =
          state.config.meta.answerTimerAutoFail !== false &&
          (isBingoTimeoutEligible || isAuctionTimeoutEligible || isCluesSingleTeamAnswering);
        if (canAutoResolve) {
          const activeItemT = getActiveInteractiveQuestionItem();
          if (
            activeItemT &&
            hasLuckGame(activeItemT) &&
            state.runtime.luckState &&
            !state.runtime.luckState.resolved &&
            state.runtime.luckState.pendingAct
          ) {
            toast("⏱️ CZAS MINĄŁ — otwieram zaznaczony wybór drużyny!", "#fbbf24");
            playLuckGameAction(state.runtime.luckState.pendingAct);
            return;
          }
          const autoEval = evaluateSelectedAnswerOnTimeout();
          if (autoEval.hasSelection && autoEval.isWin) {
            toast(`⏱️ CZAS MINĄŁ — ZALICZONO zaznaczoną odpowiedź (${autoEval.label})!`, "#10b981");
            resolveActiveTeamOutcome(true, true);
          } else if (autoEval.hasSelection) {
            toast(`⏱️ CZAS MINĄŁ — zaznaczona odpowiedź (${autoEval.label}) była błędna!`, "#ef4444");
            resolveActiveTeamOutcome(false, true);
          } else {
            toast("⏱️ CZAS MINĄŁ — brak zaznaczonej odpowiedzi!", "#ef4444");
            resolveActiveTeamOutcome(false, true);
          }
        } else {
          toast("⏱️ CZAS NA ODPOWIEDŹ MINĄŁ!", "#ef4444");
          saveState();
          renderAllQTimers();
        }
      } else if (!isCluesAutoRevealTick) {
        SoundFX.gavel();
        toast("⏱️ CZAS NA ODPOWIEDŹ MINĄŁ!", "#ef4444");
      }
    }
  }, 150);

  // ZSYNCHRONIZOWANY 10-SEKUNDOWY TIMER MŁOTKA LICYTACJI (HOST + KAPITANOWIE + GRACZE)
  setInterval(() => {
    // Live odliczanie 5-sekundowej blokady buzzera po 1. podpowiedzi w „4 Materiałach” (bez przeładowywania kamerek!)
    const lockSec = getCluesBuzzerLockRemainingSec();
    if (lockSec !== lastCluesLockWholeSec) {
      const prevLock = lastCluesLockWholeSec;
      lastCluesLockWholeSec = lockSec;
      if (lockSec > 0) {
        const cooldownBtns = $$(".round-buzzer-btn.is-cooldown");
        if (cooldownBtns.length > 0) {
          cooldownBtns.forEach((btn) => {
            const txt = $(".rb-txt", btn);
            if (txt) txt.textContent = `🔒 ${lockSec}s`;
          });
        } else if (state?.runtime?.view === "clues") {
          renderPlayersDocks();
        }
      } else if (prevLock > 0) {
        if (state?.runtime) state.runtime.cluesFirstLockUntil = 0;
        if (state?.runtime?.view === "clues") {
          SoundFX.click();
          renderPlayersDocks();
        }
      }
    }
    if (state?.runtime?.view !== "auction" || state?.runtime?.auctionStage !== "bidding") return;
    const at = getAuctionTimer();
    const rem = getAuctionTimerRemainingSec();
    const whole = Math.ceil(rem);
    const el = $("#auction-timer");
    if (el) {
      el.textContent = `${Math.max(0, whole)}s`;
      el.classList.toggle("urgent", at.running && whole <= 5);
    }
    if (!at.running) return;
    if (whole !== lastAuctionTimerWholeSec) {
      lastAuctionTimerWholeSec = whole;
      if (whole > 0 && whole <= 5) SoundFX.tick();
    }
    if (rem <= 0 && !auctionTimerExpiredNotified) {
      auctionTimerExpiredNotified = true;
      if (window.TurniejNet?.isHost()) {
        at.running = false;
        at.remaining = 0;
        at.endAt = 0;
        SoundFX.gavel();
        if (state.runtime.auctionLeaderIdx !== null && state.runtime.auctionBid > 0) {
          announceAll("🔨 MŁOTEK! Czas minął — SPRZEDANE!", "#fbbf24", "gavel");
          lockAuctionToQuestion();
        } else {
          announceAll("⏱️ Czas młotka minął — brak ofert!", "#ef4444", "gavel");
          saveState();
          renderAuction();
        }
      }
    }
  }, 150);

  // -------------------- SANITYZACJA STANU DLA GRACZY (BEZ SPOILERÓW!) --------------------
  function buildPublicState() {
    const pub = deepClone(state);
    if (pub.runtime?.qTimer?.running) {
      pub.runtime.qTimer.remaining = getQTimerRemainingSec();
    }
    if (pub.runtime?.auctionTimer?.running) {
      pub.runtime.auctionTimer.remaining = getAuctionTimerRemainingSec();
    }
    if (pub.runtime) {
      const lockRemMs = getCluesBuzzerLockRemainingMs();
      pub.runtime.cluesFirstLockRemainingMs = lockRemMs;
      pub.runtime.cluesFirstLockUntil = lockRemMs > 0 ? Date.now() + lockRemMs : 0;
    }
    if (pub.runtime?.bingoStealOffer?.phase === "offer") {
      pub.runtime.bingoAnswerShown = false;
      pub.runtime.estimateReveal = null;
      pub.runtime.estimateChecked = false;
      pub.runtime.orderCheckResult = null;
      pub.runtime.pairCheckResult = null;
    }
    // KRYTYCZNE: usuń pulę zapasowych pytań Bingo — gracze NIGDY nie mogą zobaczyć backupQuestions!
    if (pub.config?.bingo) {
      delete pub.config.bingo.backupQuestions;
    }
    if (pub.runtime) {
      delete pub.runtime.usedBackupIds;
      if (pub.runtime.captainNumbersAction && typeof pub.runtime.captainNumbersAction === "object") {
        pub.runtime.captainNumbersAction = {
          kind: pub.runtime.captainNumbersAction.kind,
          teamIdx: Number(pub.runtime.captainNumbersAction.teamIdx),
          firstTileId: pub.runtime.captainNumbersAction.firstTileId ?? null
        };
      }
    }
    // Ukryj wszystkie nieodsłonięte odpowiedzi i ukryte dane pól Bingo (zero spoilerów!)
    Object.keys(pub.config.bingo.cells).forEach((k) => {
      const c = pub.config.bingo.cells[k];
      const isActive = k === pub.runtime.bingoActiveKey;
      const isActiveAndRevealed = isActive && pub.runtime.bingoAnswerShown;
      const tfVal = String(c.tfAnswer || "").toLowerCase();
      const isTfCell = tfVal === "true" || tfVal === "false";
      if (!isActiveAndRevealed) {
        c.answer = "";
        c.correctOption = "";
        c.orderItems = [];
        c.tfAnswer = "";
        if (isActive && isTfCell) c.isTrueFalse = true;
        else delete c.isTrueFalse;
        if (Array.isArray(c.matchPairs)) {
          c.matchPairs = isActive ? c.matchPairs.map((p) => ({ left: p.left, right: "" })) : [];
        }
        if (c.estimate && typeof c.estimate === "object") {
          if (isActive) c.estimate = { ...c.estimate, target: null };
          else delete c.estimate;
        }
      }
      if (!isActive) {
        c.question = "";
        c.options = [];
        c.orderHint = "";
        c.mediaUrl = "";
        c.mediaType = "none";
        delete c.isTrueFalse;
        delete c.luckGame;
      }
    });
    // Ukryj tajną zawartość skrzyń/sejfów w mini-grach Szczęścia aż do otwarcia!
    if (pub.runtime?.luckState && !pub.runtime.luckState.resolved) {
      const ls = pub.runtime.luckState;
      if (Array.isArray(ls.items)) {
        ls.items = ls.items.map((it) => (it?.eliminated ? { eliminated: true, label: it.label, icon: it.icon } : { hidden: true }));
      }
      delete ls.secretNextCard;
    }
    // Ukryj nieodkryte modyfikatory Bingo przed graczami online (widoczne dopiero po otwarciu pola)!
    if (pub.runtime?.bingoHiddenModifiers && typeof pub.runtime.bingoHiddenModifiers === "object") {
      const safeMods = {};
      Object.entries(pub.runtime.bingoHiddenModifiers).forEach(([k, m]) => {
        if (m && (m.triggered || m.revealed || k === pub.runtime.bingoActiveKey)) {
          safeMods[k] = m;
        }
      });
      pub.runtime.bingoHiddenModifiers = safeMods;
    }

    // Ukryj nieodblurowane podpowiedzi oraz odpowiedź 4 Materiałów
    pub.config.fourClues.rounds = pub.config.fourClues.rounds.map((r, rIdx) => {
      const isCur = rIdx === pub.runtime.cluesRoundIndex;
      return {
        ...r,
        answer: isCur && pub.runtime.cluesAnswerShown ? r.answer : "",
        clues: r.clues.map((cl, cIdx) => {
          const open = isCur && pub.runtime.cluesRevealed[cIdx];
          return open ? cl : { label: `#${cIdx + 1}`, type: "text", content: "••••••••••••", mediaUrl: "" };
        })
      };
    });
    // Ukryj pytania i odpowiedzi Licytacji poza aktywnym pytaniem (w tym nowe mechaniki: kolejność, pary, strzał w cel!)
    pub.config.auction.categories = pub.config.auction.categories.map((cat) => {
      const isActiveQ = pub.runtime.auctionStage === "question" && cat.id === pub.runtime.auctionActiveCatId;
      const isRevealed = isActiveQ && Boolean(pub.runtime.auctionAnswerShown);
      const safePairs = Array.isArray(cat.matchPairs)
        ? isActiveQ
          ? isRevealed
            ? cat.matchPairs
            : cat.matchPairs.map((p) => ({ left: p.left, right: "" }))
          : []
        : undefined;
      const safeEst =
        cat.estimate && typeof cat.estimate === "object"
          ? isActiveQ
            ? isRevealed
              ? cat.estimate
              : { ...cat.estimate, target: null }
            : undefined
          : undefined;
      const tfVal = String(cat.tfAnswer || "").toLowerCase();
      const isTfCat = tfVal === "true" || tfVal === "false";
      const out = {
        ...cat,
        question: isActiveQ ? cat.question : "",
        answer: isRevealed ? cat.answer : "",
        correctOption: isRevealed ? cat.correctOption || "" : "",
        tfAnswer: isRevealed ? cat.tfAnswer || "" : "",
        options: isActiveQ ? cat.options || [] : [],
        orderItems: isRevealed ? cat.orderItems || [] : [],
        orderHint: isActiveQ ? cat.orderHint || "" : "",
        ...(cat.mediaUrl !== undefined ? { mediaUrl: isActiveQ ? cat.mediaUrl : "" } : {}),
        ...(cat.mediaType !== undefined ? { mediaType: isActiveQ ? cat.mediaType : "none" } : {}),
        ...(safePairs !== undefined ? { matchPairs: safePairs } : {}),
        ...(safeEst !== undefined ? { estimate: safeEst } : { estimate: undefined })
      };
      if (isActiveQ && isTfCat && !isRevealed) out.isTrueFalse = true;
      else delete out.isTrueFalse;
      return out;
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

  function spawnScoreShower(teamIdx, delta) {
    const amt = Number(delta || 0);
    if (!amt) return;
    const isGain = amt > 0;
    const team = state.config.teams[teamIdx];
    const scoreEls = $$(".sb-team .sb-score");
    const anchor = scoreEls[teamIdx];
    const rect = anchor ? anchor.getBoundingClientRect() : { left: teamIdx === 0 ? 220 : window.innerWidth - 220, top: 82, width: 60, height: 40 };
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;

    if (anchor && !isGain) {
      anchor.classList.remove("shake-loss");
      void anchor.offsetWidth;
      anchor.classList.add("shake-loss");
    }

    const count = Math.min(18, Math.max(8, Math.round(Math.abs(amt) / 3) + 6));
    const gainSymbols = [`+${amt}`, "★", "✨", `+${Math.max(1, Math.round(amt / 2))}`, "⚡"];
    const lossSymbols = [`${amt}`, "▼", "💸", `-${Math.max(1, Math.round(Math.abs(amt) / 2))}`, "💥"];

    for (let i = 0; i < count; i++) {
      const p = document.createElement("span");
      p.className = `score-shower-particle ${isGain ? "is-gain" : "is-loss"}`;
      p.textContent = i === 0 ? (isGain ? `+${amt}` : `${amt}`) : (isGain ? gainSymbols : lossSymbols)[i % 5];
      p.style.left = `${originX + (Math.random() - 0.5) * 70}px`;
      p.style.top = `${originY + (Math.random() - 0.5) * 18}px`;
      p.style.color = isGain ? (i % 2 === 0 ? team?.color || "#10b981" : "#fde68a") : i % 2 === 0 ? "#ef4444" : "#fca5a5";
      p.style.setProperty("--dx", `${(Math.random() - 0.5) * 180}px`);
      p.style.setProperty("--dy", `${isGain ? -(75 + Math.random() * 110) : 95 + Math.random() * 140}px`);
      p.style.setProperty("--rot", `${(Math.random() - 0.5) * 60}deg`);
      p.style.setProperty("--dur", `${0.95 + Math.random() * 0.45}s`);
      p.style.animationDelay = `${Math.random() * 0.14}s`;
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 1550);
    }
  }

  function changeTeamScore(teamIdx, delta, reason = "", showSplash = true, statMode = null) {
    const team = state.config.teams[teamIdx];
    if (!team) return;
    const d = Number(delta || 0);
    team.score = Number(team.score || 0) + d;
    if (statMode !== false && d !== 0) {
      recordModePoints(statMode || inferScoreMode(reason, state.runtime.view), teamIdx, d);
    }
    saveState();
    renderScoreboardBar(teamIdx);
    spawnScoreShower(teamIdx, d);
    renderLobby();
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (state.runtime.podiumOpen) renderPodiumModal();
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "bidding") renderAuction();
    if (showSplash && d !== 0) showScoreSplash(teamIdx, d, reason, true);
  }

  function openScoreEditModal(teamIdx) {
    if (!window.TurniejNet?.isHost()) return;
    const team = state.config.teams[teamIdx];
    if (!team) return;
    scoreEditTeamIdx = teamIdx;
    $("#score-edit-title").textContent = `✏️ Moderuj punkty — ${team.icon} ${team.name}`;
    const inp = $("#score-edit-input");
    inp.value = String(Number(team.score || 0));
    $("#score-edit-modal").classList.remove("hidden");
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 30);
  }

  function saveScoreEditModal() {
    if (!window.TurniejNet?.isHost()) return;
    const inp = $("#score-edit-input");
    const raw = Number(inp?.value);
    if (Number.isNaN(raw)) return toast("Wpisz poprawną liczbę punktów!", "#ef4444");
    const team = state.config.teams[scoreEditTeamIdx];
    if (!team) return;
    const diff = raw - Number(team.score || 0);
    team.score = raw;
    if (diff !== 0) recordModePoints("other", scoreEditTeamIdx, diff);
    $("#score-edit-modal").classList.add("hidden");
    saveState();
    renderScoreboardBar(scoreEditTeamIdx);
    if (diff !== 0) spawnScoreShower(scoreEditTeamIdx, diff);
    renderLobby();
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (state.runtime.podiumOpen) renderPodiumModal();
    if (state.runtime.view === "auction") renderAuction();
    SoundFX.click();
    toast(`✅ Ustawiono wynik ${team.name}: ${raw} PKT`, team.color);
  }

  function openWalletEditModal(teamIdx) {
    if (!window.TurniejNet?.isHost()) return;
    ensureAuctionWalletRuntime();
    const team = state.config.teams[teamIdx];
    if (!team) return;
    walletEditTeamIdx = teamIdx;
    const titleEl = $("#wallet-edit-title");
    if (titleEl) titleEl.textContent = `🪙 Edytuj portfel — ${team.icon} ${team.name}`;
    const chipsInp = $("#wallet-edit-chips");
    const debtInp = $("#wallet-edit-debt");
    const loansInp = $("#wallet-edit-loans");
    if (chipsInp) chipsInp.value = String(Number(state.runtime.auctionWallets[teamIdx] || 0));
    if (debtInp) debtInp.value = String(Math.max(0, Number(state.runtime.auctionLoanDebt[teamIdx] || 0)));
    if (loansInp) loansInp.value = String(Math.max(0, Number(state.runtime.auctionLoansTaken[teamIdx] || 0)));
    $("#wallet-edit-modal")?.classList.remove("hidden");
    setTimeout(() => {
      chipsInp?.focus();
      chipsInp?.select?.();
    }, 30);
  }

  function closeWalletEditModal() {
    $("#wallet-edit-modal")?.classList.add("hidden");
  }

  function saveWalletEditModal() {
    if (!window.TurniejNet?.isHost()) return;
    ensureAuctionWalletRuntime();
    const chipsRaw = Number($("#wallet-edit-chips")?.value);
    const debtRaw = Number($("#wallet-edit-debt")?.value || 0);
    const loansRaw = Number($("#wallet-edit-loans")?.value || 0);
    if (Number.isNaN(chipsRaw) || Number.isNaN(debtRaw) || Number.isNaN(loansRaw)) {
      return toast("Wpisz poprawne wartości liczbowe portfela!", "#ef4444");
    }
    const team = state.config.teams[walletEditTeamIdx];
    if (!team) return;
    if (state.runtime.auctionSettled) unsettleAuctionFromMatchScore(true);
    const chips = Math.round(chipsRaw);
    const debt = Math.max(0, Math.round(debtRaw));
    const loans = Math.max(0, Math.min(10, Math.round(loansRaw)));
    state.runtime.auctionWallets[walletEditTeamIdx] = chips;
    state.runtime.auctionLoanDebt[walletEditTeamIdx] = debt;
    state.runtime.auctionLoansTaken[walletEditTeamIdx] = loans;
    closeWalletEditModal();
    saveState();
    renderAuction();
    renderScoreboardBar();
    SoundFX.click();
    toast(`🪙 Portfel ${team.name}: ${chips} 🪙 (dług: ${debt} 🪙, pożyczki: ${loans})`, team.color);
  }

  function openStreakEditModal(teamIdx) {
    if (!window.TurniejNet?.isHost()) return;
    const team = state.config.teams[teamIdx];
    if (!team) return;
    streakEditTeamIdx = teamIdx;
    const titleEl = $("#streak-edit-title");
    if (titleEl) titleEl.textContent = `🔥 Edytuj serię — ${team.icon} ${team.name}`;
    const valInp = $("#streak-edit-val");
    if (valInp) valInp.value = String(getTeamStreak(teamIdx));
    $("#streak-edit-modal")?.classList.remove("hidden");
    setTimeout(() => {
      valInp?.focus();
      valInp?.select?.();
    }, 30);
  }

  function closeStreakEditModal() {
    $("#streak-edit-modal")?.classList.add("hidden");
  }

  function saveStreakEditModal() {
    if (!window.TurniejNet?.isHost()) return;
    const raw = Number($("#streak-edit-val")?.value);
    if (Number.isNaN(raw)) return toast("Wpisz poprawną liczbę serii (0–20)!", "#ef4444");
    const team = state.config.teams[streakEditTeamIdx];
    if (!team) return;
    const nextVal = Math.max(0, Math.min(20, Math.round(raw)));
    if (!Array.isArray(state.runtime.teamStreaks)) state.runtime.teamStreaks = [0, 0];
    state.runtime.teamStreaks[streakEditTeamIdx] = nextVal;
    const ms = ensureMatchStats();
    if (nextVal > Number(ms.maxStreak[streakEditTeamIdx] || 0)) {
      ms.maxStreak[streakEditTeamIdx] = nextVal;
    }
    closeStreakEditModal();
    saveState();
    renderScoreboardBar();
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") renderAuction();
    if (state.runtime.view === "clues") renderFourClues();
    SoundFX.click();
    const mult = getStreakMultiplierForCount(nextVal);
    toast(`🔥 Seria ${team.name}: ${nextVal}${mult > 1 ? ` (×${mult})` : ""}`, team.color);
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
  async function renderCamAvatar({ slotKey, name, avatarUrl, fallbackIcon, color, sizeClass = "size-xl", editableTarget = "" }) {
    const initials = fallbackIcon || (name || "?").trim().slice(0, 2).toUpperCase();
    let fallbackHtml = `<span class="avatar-fallback-txt">${esc(initials)}</span>`;
    if (avatarUrl) {
      const resolved = await resolveMediaUrl(avatarUrl);
      if (resolved) fallbackHtml = `<img class="avatar-fallback-img" src="${esc(resolved)}" alt="${esc(name)}" />`;
    }
    const isOnline = slotKey !== "host" && window.TurniejNet?.isSlotConnected(slotKey);
    const isSpeaking = Boolean(window.TurniejNet?.getSpeakingSlots?.()?.[slotKey]);
    const editAttrs = editableTarget
      ? `data-direct-edit-avatar="${esc(editableTarget)}" title="Kliknij, aby ustawić i wykadrować avatar"`
      : "";

    return `
      <div class="cam-avatar-frame ${sizeClass} ${editableTarget ? "is-direct-editable" : ""} ${isSpeaking ? "is-speaking" : ""}" style="--tc:${esc(color)}" data-voice-slot="${esc(slotKey)}" ${editAttrs}>
        ${fallbackHtml}
        <video class="cam-video hidden ${isSpeaking ? "is-speaking" : ""}" data-cam-slot="${esc(slotKey)}" autoplay playsinline muted></video>
        <span class="speaking-mic-pill">🎙️</span>
        ${editableTarget ? `<span class="direct-edit-overlay">✂️ Avatar</span>` : ""}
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
      if (pMic) {
        pMic.classList.toggle("btn-success", window.TurniejNet.isMicEnabled());
        pMic.title = getMicButtonTooltip("Mikrofon");
      }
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

  let lastAnimatedLifelinePulseId = 0;
  let lastAnimatedLifelinePulseLocalAt = 0;

  function isLifelineJustActivated(tIdx, mode, lIdx) {
    const p = state.runtime?.lastLifelinePulse;
    if (!p || !p.id) return false;
    if (p.id !== lastAnimatedLifelinePulseId) {
      lastAnimatedLifelinePulseId = p.id;
      lastAnimatedLifelinePulseLocalAt = Date.now();
    }
    return (
      Number(p.teamIdx) === Number(tIdx) &&
      p.mode === mode &&
      Number(p.lIdx) === Number(lIdx) &&
      Date.now() - lastAnimatedLifelinePulseLocalAt < 1800
    );
  }

  function animateScoreboardRoll(idx, fromVal, toVal) {
    if (scoreRollRafs[idx]) {
      cancelAnimationFrame(scoreRollRafs[idx]);
      scoreRollRafs[idx] = null;
    }
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scoreEl = $(`[data-sb-score="${idx}"]`);
    if (reduced || !scoreEl || fromVal === toVal) {
      displayedTeamScores[idx] = toVal;
      if (scoreEl) scoreEl.textContent = String(toVal);
      return;
    }
    const duration = Math.min(520, Math.max(240, Math.abs(toVal - fromVal) * 2.5));
    const startAt = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - startAt) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = Math.round(fromVal + (toVal - fromVal) * eased);
      displayedTeamScores[idx] = cur;
      const el = $(`[data-sb-score="${idx}"]`);
      if (el) el.textContent = String(cur);
      if (t < 1) {
        scoreRollRafs[idx] = requestAnimationFrame(step);
      } else {
        scoreRollRafs[idx] = null;
        displayedTeamScores[idx] = toVal;
        if (el) el.textContent = String(toVal);
      }
    };
    scoreRollRafs[idx] = requestAnimationFrame(step);
  }

  async function renderScoreboardBar(bumpedIdx = -1) {
    const seq = ++scoreboardRenderSeq;
    const bar = $("#scoreboard-bar");
    const isHost = window.TurniejNet?.isHost();
    const mySlot = window.TurniejNet?.getMySlot();
    const isCap = window.TurniejNet?.isCaptain();
    const host = state.config.meta.host || { name: "Gospodarz", icon: "🎙️", avatar: "" };
    const hostCamHtml = await renderCamAvatar({
      slotKey: "host",
      name: host.name,
      avatarUrl: host.avatar,
      fallbackIcon: host.icon || "🎙️",
      color: "#fbbf24",
      sizeClass: "size-host",
      editableTarget: isHost ? "host" : ""
    });
    if (seq !== scoreboardRenderSeq) return;

    const camOn = isHost && window.TurniejNet?.isCamEnabled();
    const micOn = isHost && window.TurniejNet?.isMicEnabled();
    const maxSteals = getMaxStealsPerTeam();
    const prevDisplayed = [Number(displayedTeamScores[0] || 0), Number(displayedTeamScores[1] || 0)];

    const renderTeam = (team, idx) => {
      const has2x = hasTeamDouble(idx);
      const hasShield = hasTeamShield(idx);
      const streak = getTeamStreak(idx);
      const streakMult = getStreakMultiplierForCount(streak);
      const stealsLeft = getTeamStealsLeft(idx);
      const teamId = idx === 0 ? "team1" : "team2";
      const activeBingoOwner = state.runtime.bingoActiveKey ? state.runtime.bingoOwners?.[state.runtime.bingoActiveKey] : "";
      const ctrlIdx = Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0);
      const offer = state.runtime.bingoStealOffer;
      const hasSteal = Boolean(
        (offer && offer.rivalTeamIdx === idx) ||
        (state.runtime.bingoActiveKey &&
          state.runtime.bingoStealMode &&
          ((activeBingoOwner && activeBingoOwner !== "missed" && activeBingoOwner !== teamId) || (!activeBingoOwner && ctrlIdx === idx)))
      );
      const escrowAmt = state.runtime.auctionEscrow?.teamIdx === idx ? Number(state.runtime.auctionEscrow.amount || 0) : 0;
      const isActiveCtrl = isHost && activeControlTeamIdx === idx;
      const showTabTurnView =
        state.runtime.view === "bingo" ||
        state.runtime.view === "numbers" ||
        (state.runtime.view === "auction" && state.runtime.auctionStage === "question");
      const isPlayerTurnHighlight = !isHost && showTabTurnView && !offer && ctrlIdx === idx;
      const canEditLogo = isHost || (isCap && mySlot?.teamIdx === idx);
      const targetScore = Number(team.score || 0);
      const scoreDelta = targetScore - prevDisplayed[idx];
      const scoreCls = `${bumpedIdx === idx || scoreDelta !== 0 ? "bump" : ""} ${scoreDelta > 0 ? "is-gain" : scoreDelta < 0 ? "is-loss" : ""}`;

      const statusIcons = [];
      if (isHost || streak >= 1) {
        const sLabel =
          streak >= 1
            ? streakMult > 1
              ? `🔥 Seria ${streak} • ×${streakMult}`
              : `🔥 Seria ${streak}`
            : `🔥 Seria: 0`;
        statusIcons.push(
          `<span class="status-icon-pill status-pill-streak ${streak >= 2 ? "hot" : ""} ${streak === 0 ? "is-zero" : ""} ${isHost ? "is-host-clickable" : ""}" ${
            isHost
              ? `data-edit-streak="${idx}" title="Seria poprawnych odpowiedzi (2=×1.1, 3=×1.25, 4+=×1.5) — kliknij, aby edytować"`
              : `title="Seria poprawnych odpowiedzi (2=×1.1, 3=×1.25, 4+=×1.5)"`
          }>${sLabel}</span>`
        );
      }
      if (hasSteal) {
        statusIcons.push(`<span class="status-icon-pill status-pill-steal" title="Aktywna Kradzież / Przejęcie pola!">🦊 KRADZIEŻ (${stealsLeft}/${maxSteals})</span>`);
      } else if (maxSteals > 0) {
        statusIcons.push(`<span class="status-icon-pill status-pill-steal-stock ${stealsLeft <= 0 ? "is-empty" : ""} ${isHost ? "is-host-clickable" : ""}" ${isHost ? `data-edit-steals="${idx}" title="Dostępne Kradzieże (Steal) drużyny — kliknij, aby moderować ilość"` : `title="Dostępne Kradzieże (Steal) w Bingo"`}>🦊 Steal: ${stealsLeft}/${maxSteals}</span>`);
      }
      if (has2x) {
        statusIcons.push(`<span class="active-2x-pill" title="Podwójne punkty za następną odpowiedź">⚡ 2× PKT</span>`);
      }
      if (hasShield) {
        statusIcons.push(`<span class="active-shield-pill" title="Tarcza chroni przed utratą punktów">🛡️ Tarcza</span>`);
      }
      if (escrowAmt > 0) {
        statusIcons.push(`<span class="status-icon-pill status-pill-escrow" title="Zablokowana stawka w aktualnej licytacji">🔨 Pula: ${escrowAmt}</span>`);
      }

      return `
      <div class="sb-team-col ${idx === 1 ? "is-right" : ""}">
        <div class="sb-team ${idx === 1 ? "team-right" : ""} ${isActiveCtrl || isPlayerTurnHighlight ? "is-active-control-team" : ""}" style="--tc:${esc(team.color)}" ${isHost ? `data-select-active-team="${idx}"` : ""}>
          <div class="sb-team-ident">
            <div class="sb-icon ${canEditLogo ? "is-direct-editable" : ""}" ${canEditLogo ? `data-direct-edit-logo="${idx}" title="Kliknij, aby ustawić i wykadrować logo drużyny"` : ""}>
              ${renderTeamEmblemHtml(team, "team-logo-img")}
              ${canEditLogo ? `<span class="direct-edit-overlay">✂️</span>` : ""}
            </div>
            <div>
              <div class="sb-name">${esc(team.name)}</div>
              ${
                isActiveCtrl
                  ? `<div style="margin-top:2px"><span class="active-ctrl-tag host-only">🎯 AKTYWNA (Tab)</span></div>`
                  : isPlayerTurnHighlight
                  ? `<div style="margin-top:2px"><span class="active-ctrl-tag">🎯 TURA</span></div>`
                  : ""
              }
            </div>
          </div>
          <div class="sb-score-wrap">
            <div class="sb-score ${scoreCls} ${isHost ? "clickable-score" : ""}" data-sb-score="${idx}" ${isHost ? `data-score-custom="${idx}" title="Kliknij, aby ręcznie ustawić punkty drużyny"` : ""}>${scoreDelta !== 0 ? prevDisplayed[idx] : targetScore}</div>
          </div>
        </div>
        <div class="sb-status-strip">${statusIcons.join("")}</div>
      </div>
    `;
    };

    const hostCardHtml = `
      <div class="host-studio-card" title="Gospodarz Turnieju">
        ${hostCamHtml}
        <div class="host-studio-meta">
          <span class="host-studio-label">GOSPODARZ</span>
          <span class="host-studio-name">${esc(host.name || "Gospodarz")}</span>
          <div class="host-media-btns host-only">
            <button class="mini-media-btn ${camOn ? "active" : ""}" id="btn-host-cam" title="Kamerka Gospodarza (C)">📷</button>
            <button class="mini-media-btn ${micOn ? "active" : ""}" id="btn-host-mic" title="${esc(getMicButtonTooltip("Mikrofon Gospodarza (M)"))}">🎙️</button>
            <button class="mini-media-btn ${camOn && micOn ? "active" : ""}" id="btn-host-av" title="Kamera + Mikrofon">🎥</button>
            <button class="mini-media-btn" id="btn-spotlight-host" title="Powiększ Gospodarza (G)">⛶</button>
          </div>
        </div>
      </div>
    `;

    bar.innerHTML = `${renderTeam(state.config.teams[0], 0)}${hostCardHtml}${renderTeam(state.config.teams[1], 1)}`;
    for (let idx = 0; idx < 2; idx++) {
      const targetScore = Number(state.config.teams[idx]?.score || 0);
      if (targetScore !== prevDisplayed[idx]) {
        animateScoreboardRoll(idx, prevDisplayed[idx], targetScore);
      } else {
        displayedTeamScores[idx] = targetScore;
      }
    }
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

  // Chirurgiczna aktualizacja podświetleń Kapitana w DOM (ZERO przeładowywania, ZERO migania!)
  function applySuggestionsToDOM() {
    const syncEl = (el, kind, targetId) => {
      const sug = getSuggestionMeta(kind, targetId);
      el.classList.remove("has-sug-t0", "has-sug-t1", "has-sug-both");
      if (sug.cls) el.classList.add(sug.cls);
      el.querySelectorAll(":scope > .sug-badge-left, :scope > .sug-badge-right").forEach((b) => b.remove());
      if (sug.badges) el.insertAdjacentHTML("afterbegin", sug.badges);
    };

    $$("[data-bingo-cell]").forEach((el) => syncEl(el, "bingo", el.dataset.bingoCell));
    $$("[data-abcd-pick]").forEach((el) => syncEl(el, "abcd", el.dataset.abcdPick));
    $$("[data-num-tile]").forEach((tileEl) => {
      const front = tileEl.querySelector(".num-front");
      if (front) syncEl(front, "numbers", tileEl.dataset.numTile);
    });
    $$("[data-toggle-lifeline]").forEach((el) => {
      const parts = el.dataset.toggleLifeline.split(":");
      const tIdx = Number(parts[0]);
      const mode = parts.length === 3 ? parts[1] : getActiveLifelineMode();
      const lIdx = Number(parts.length === 3 ? parts[2] : parts[1]);
      const team = state.config.teams[tIdx];
      const ll = team ? getTeamLifelines(team, mode)[lIdx] : null;
      if (!ll) return;
      const sug = getSuggestionMeta("lifeline", ll.id);
      el.classList.remove("has-sug-t0", "has-sug-t1", "has-sug-both");
      if (sug.cls) el.classList.add(sug.cls);
      el.querySelectorAll(".lifeline-suggest-tag").forEach((b) => b.remove());
      if (sug.matches.length) {
        const tag = `<span class="lifeline-suggest-tag" style="background:${esc(team.color)};color:${tIdx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>`;
        if (el.classList.contains("lifeline-card")) {
          const st = el.querySelector("strong");
          if (st) st.insertAdjacentHTML("beforeend", " " + tag);
        } else {
          el.insertAdjacentHTML("beforeend", tag);
        }
      }
    });
  }

  async function renderPlayersDocks() {
    const seq = ++docksRenderSeq;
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
            const isAway = isHost ? Boolean(window.TurniejNet?.getSlotFocusAway(slotKey)) : false;
            const peerObj = window.TurniejNet?.getPeerBySlot(slotKey);
            const editTarget = !isHost && mySlot?.slotKey === slotKey ? "self" : isHost ? `player:${idx}:${pIdx}` : "";
            return `
            <div class="dock-player-card" style="--tc:${esc(team.color)}">
              <button class="mini-media-btn dock-player-zoom host-only" data-spotlight-player="${idx}:${pIdx}" title="Powiększ gracza na cały ekran">⛶</button>
              ${await renderCamAvatar({
                slotKey,
                name: p.name,
                avatarUrl: p.avatar,
                color: team.color,
                sizeClass: "size-xl",
                editableTarget: editTarget
              })}
              <div class="dock-player-name">${esc(p.name)}</div>
              ${p.role ? `<div class="dock-player-role">${esc(p.role)}</div>` : ""}
              <span class="host-away-badge host-only ${isAway ? "" : "hidden"}" data-away-badge="${slotKey}" title="Cichy wskaźnik (tylko dla Hosta): gracz jest poza oknem gry w trakcie pytania">👀 Poza oknem</span>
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
      if (seq !== docksRenderSeq) return;

      const emptyDockNote = !team.players.length
        ? `<div class="muted" style="text-align:center;font-size:0.78rem;padding:12px 4px">Brak graczy (0/2)</div>`
        : "";

      const llMode = getActiveLifelineMode();
      const llModeLabel = LIFELINE_MODES.find((m) => m.id === llMode)?.label || "🎯 Bingo";
      const modeLifelines = getTeamLifelines(team, llMode);
      const isMyPlayerTeam = !isHost && mySlot && Number(mySlot.teamIdx) === idx;
      const isMyCaptain = Boolean(isMyPlayerTeam && window.TurniejNet?.isCaptain());
      const lifelinesHtml = modeLifelines
        .map((l, lIdx) => {
          const sug = getSuggestionMeta("lifeline", l.id);
          const timing = getLifelineTiming(l);
          const access = getLifelineAccessState(idx, llMode, l, { asHost: isHost });
          const recNow = Boolean(!l.used && access.allowed);
          const canPlayerClick = Boolean(!isHost && access.allowed);
          const lockForPlayer = !isHost && !canPlayerClick;
          const lockCls = !l.used ? access.lockCls : "";
          const tip = access.tip || l.desc || l.name;
          const rightTagHtml = sug.matches.length
            ? `<span class="lifeline-suggest-tag" style="background:${esc(team.color)};color:${idx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>`
            : access.badgeHtml
            ? access.badgeHtml
            : getLifelineTimingTag(l, llMode);
          const justAct = isLifelineJustActivated(idx, llMode, lIdx);
          return `
          <button class="lifeline-pill ll-${timing} ${recNow ? "is-recommended-now" : ""} ${l.used ? "used" : ""} ${justAct ? "just-activated" : ""} ${canPlayerClick ? "is-player-usable" : ""} ${lockCls} ${sug.cls}"
            data-toggle-lifeline="${idx}:${llMode}:${lIdx}"
            ${lockForPlayer ? "disabled" : ""}
            title="${esc(tip)}">
            <span>${esc(l.icon || "⭐")}</span>
            <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.name)}</span>
            ${getLifelineCharges(l) > 1 ? `<span class="ll-charge-badge">×${getLifelineCharges(l)}</span>` : ""}
            ${rightTagHtml}
          </button>`;
        })
        .join("");
      const dockLifelinesHint =
        isMyPlayerTeam && !isMyCaptain
          ? `<div class="dock-lifelines-hint">👑 Koła ratunkowe aktywuje Kapitan</div>`
          : isMyCaptain && llMode === "numbers" && state.runtime.numbersPhase !== "trade"
          ? `<div class="dock-lifelines-hint">🔒 Koła odblokują się na Stole Targowania</div>`
          : "";

      // Okrągły 3D Buzzer — TYLKO w trybie „4 Materiały”!
      const showBuzzerInDock = state.runtime.view === "clues";
      let buzzerZoneHtml = "";
      if (showBuzzerInDock) {
        const teamBuzzIdx = bState.entries.findIndex((e) => e.teamIdx === idx);
        const teamEntry = teamBuzzIdx >= 0 ? bState.entries[teamBuzzIdx] : null;
        const isTeamFirst = teamBuzzIdx === 0;
        const isTeamLater = teamBuzzIdx > 0;
        const lockSec = getCluesBuzzerLockRemainingSec();
        const isCooldown = lockSec > 0 && !isTeamFirst && !isTeamLater && !bState.locked;
        const canClick =
          !isCooldown &&
          (isHost
            ? !bState.locked && !teamEntry
            : mySlot?.teamIdx === idx && !bState.locked && !bState.entries.some((e) => e.slotKey === mySlot.slotKey));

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
        } else if (isCooldown) {
          rbIcon = "⏳";
          rbText = `🔒 ${lockSec}s`;
          rbSub = "PODPOWIEDŹ #1";
          rbCls = "is-cooldown";
        }
        buzzerZoneHtml = `
          <div class="dock-buzzer-zone">
            <div class="round-buzzer-bezel">
              <button class="round-buzzer-btn ${rbCls}" data-dock-buzzer="${idx}" ${canClick ? "" : "disabled"} title="${isCooldown ? `Buzzer odblokuje się za ${lockSec}s` : `Zgłoś się do odpowiedzi (${esc(team.name)})`}">
                <span class="rb-ico">${esc(rbIcon)}</span>
                <span class="rb-txt">${esc(rbText)}</span>
                ${rbSub ? `<span class="rb-sub">${esc(rbSub)}</span>` : ""}
              </button>
            </div>
          </div>
        `;
      }

      const canEditDockLogo = isHost || (window.TurniejNet?.isCaptain() && mySlot?.teamIdx === idx);
      dock.innerHTML = `
        <div class="dock-head-actions">
          <div class="dock-head ${canEditDockLogo ? "is-direct-editable" : ""}" style="flex:1" ${canEditDockLogo ? `data-direct-edit-logo="${idx}" title="Kliknij, aby ustawić i wykadrować logo drużyny"` : ""}>
            ${team.image ? `<img class="dock-team-logo" src="${esc(team.image)}" alt="${esc(team.name)}" />` : `<span>${esc(team.icon || "⭐")}</span>`}
            <span>${esc(team.name)}</span>
          </div>
          <button class="mini-media-btn host-only" data-spotlight-team="${idx}" title="Zoom całej drużyny z kołami i aktywnym pytaniem (${idx === 0 ? "Q" : "W"})">🎯</button>
        </div>
        <div class="dock-players-list">${playersHtml || emptyDockNote}</div>
        <div class="dock-lifelines">
          <div class="dock-lifelines-label"><span>Koła Ratunkowe</span><span class="mode-ll-badge">${esc(llModeLabel)}</span></div>
          ${lifelinesHtml}
          ${dockLifelinesHint}
        </div>
        ${buzzerZoneHtml}
      `;
    }
    window.TurniejNet?.attachStreamsToDOM();
  }

  async function renderLobby() {
    const seq = ++lobbyRenderSeq;
    $("#lobby-rules-list").innerHTML = state.config.meta.rules
      .map((r) => `<li><span>${esc(r)}</span></li>`)
      .join("");

    const isHost = window.TurniejNet?.isHost();
    const mySlot = window.TurniejNet?.getMySlot();
    const isCap = window.TurniejNet?.isCaptain();

    for (let idx = 0; idx < 2; idx++) {
      const team = state.config.teams[idx];
      const box = $(`#lobby-team-${idx}`);
      box.style.setProperty("--tc", team.color);
      const canEditLogo = isHost || (isCap && mySlot?.teamIdx === idx);

      const playersHtml = (
        await Promise.all(
          team.players.slice(0, 2).map(async (p, pIdx) => {
            const slotKey = `p-${idx}-${pIdx}`;
            const peerObj = window.TurniejNet?.getPeerBySlot(slotKey);
            const editTarget = !isHost && mySlot?.slotKey === slotKey ? "self" : isHost ? `player:${idx}:${pIdx}` : "";
            return `
            <div class="player-roster-card" style="--tc:${esc(team.color)}">
              ${await renderCamAvatar({
                slotKey,
                name: p.name,
                avatarUrl: p.avatar,
                color: team.color,
                sizeClass: "size-lg",
                editableTarget: editTarget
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
      if (seq !== lobbyRenderSeq) return;

      const lobbyLifelines = getTeamLifelines(team, "bingo");
      const lifelinesHtml = lobbyLifelines
        .map((l, lIdx) => {
          const sug = getSuggestionMeta("lifeline", l.id);
          const timing = getLifelineTiming(l);
          return `
          <div class="lifeline-card ll-${timing} ${l.used ? "used" : ""} ${sug.cls}" data-toggle-lifeline="${idx}:bingo:${lIdx}">
            <div class="lifeline-ico-box">${esc(l.icon || "⭐")}</div>
            <div style="flex:1">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <strong>${esc(l.name)} ${sug.matches.length ? `<span class="lifeline-suggest-tag" style="margin-left:6px;background:${esc(team.color)};color:${idx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>` : ""}</strong>
                ${getLifelineTimingTag(l, "bingo")}
              </div>
              <p class="muted" style="font-size:0.78rem;margin-top:2px">${esc(l.desc || "")}</p>
            </div>
          </div>`;
        })
        .join("");

      box.innerHTML = `
        <div class="tsc-header">
          <div class="tsc-name ${canEditLogo ? "is-direct-editable" : ""}" ${canEditLogo ? `data-direct-edit-logo="${idx}" title="Kliknij, aby ustawić i wykadrować logo drużyny"` : ""}>
            ${team.image ? `<img class="dock-team-logo" style="width:36px;height:36px" src="${esc(team.image)}" alt="" />` : `<span>${esc(team.icon || "⭐")}</span>`}
            <span>${esc(team.name)}</span>
          </div>
          <div class="tsc-score ${isHost ? "clickable-score" : ""}" ${isHost ? `data-score-custom="${idx}" title="Kliknij, aby moderować punkty"` : ""}>${team.score}</div>
        </div>
        <div class="tsc-section-label">Zawodnicy (${team.players.length})</div>
        ${playersHtml || '<p class="muted">Dodaj graczy w ⚙️</p>'}
        <div class="tsc-section-label">Koła Ratunkowe (⚡ PRZED / ❓ W TRAKCIE)</div>
        ${lifelinesHtml}
      `;
    }
    window.TurniejNet?.attachStreamsToDOM();
  }

  // -------------------- BUZZER UI (STEROWANY SKRÓTAMI R/L + CENTRALNY SPLASH + OKRĄGŁE GUZIKI DRUŻYN!) --------------------
  function renderBuzzerBar(isNewFirst = false) {
    const bState = window.TurniejNet?.getBuzzerState() || { locked: false, entries: [] };
    const myKey = window.TurniejNet?.getMySlot()?.slotKey;
    const myRankIdx = bState.entries.findIndex((e) => e.slotKey === myKey);
    const pfdStatus = $("#pfd-buzz-status");

    if (pfdStatus) {
      if (state.runtime.view !== "clues") {
        pfdStatus.className = "pfd-buzz-status hidden";
      } else if (myRankIdx === 0) {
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

    if (bState.entries.length && isNewFirst) {
      const first = bState.entries[0];
      showBuzzerSplash(first);
      if (window.TurniejNet?.isHost()) {
        // Wstrzymaj odliczanie auto-odsłaniania kolejnej podpowiedzi, gdy drużyna się zgłosiła!
        if (state.runtime.view === "clues" && !state.runtime.cluesAnswerShown) {
          pauseQuestionTimer(true);
        }
        const ms = ensureMatchStats();
        if (first.teamIdx === 0 || first.teamIdx === 1) {
          ms.buzzerFirstByTeam[first.teamIdx] = Number(ms.buzzerFirstByTeam[first.teamIdx] || 0) + 1;
        }
        const pName = String(first.playerName || "Gracz");
        if (!ms.buzzerWinsByPlayer[pName]) ms.buzzerWinsByPlayer[pName] = { count: 0, teamIdx: first.teamIdx ?? 0 };
        ms.buzzerWinsByPlayer[pName].count += 1;
        if (autoZoomEnabled) {
          activeControlTeamIdx = first.teamIdx;
          state.runtime.activeControlTeamIdx = first.teamIdx;
          state.runtime.spotlight = { kind: "team", teamIdx: first.teamIdx };
          state.runtime.spotlightBoardPeek = false;
          localBoardPeek = false;
          renderScoreboardBar();
          renderSpotlight();
        }
        saveState();
      }
    }
    renderPlayersDocks();
  }

  // -------------------- GRA 1 & 2: BINGO --------------------
  function getTeamBingoCountedKeys(teamId) {
    const keys = [];
    const owners = state.runtime.bingoOwners || {};
    const cells = state.config.bingo?.cells || {};
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const k = `${r}-${c}`;
        if (cells[k]?.isFree || owners[k] === teamId) keys.push(k);
      }
    }
    return keys;
  }

  function getBingoBonusRequiredLength() {
    return Math.max(2, Math.min(7, Math.round(Number(state.config.bingo?.bonusEveryCells || 4))));
  }

  function getAllBingoBoardLines(minLen = 2) {
    const size = 7;
    const cats = state.config.bingo?.categories || [];
    const tiers = state.config.bingo?.pointTiers || [];
    const lines = [];
    for (let r = 0; r < size; r++) {
      lines.push({
        id: `row-${r}`,
        label: `wiersz ${tiers[r] ?? (r + 1) * 5} pkt`,
        keys: Array.from({ length: size }, (_, c) => `${r}-${c}`)
      });
    }
    for (let c = 0; c < size; c++) {
      lines.push({
        id: `col-${c}`,
        label: `kolumna „${cats[c] || `Kat ${c + 1}`}”`,
        keys: Array.from({ length: size }, (_, r) => `${r}-${c}`)
      });
    }
    // Wszystkie przekątne ↘ (r - c = d) o długości >= minLen
    for (let d = -(size - minLen); d <= size - minLen; d++) {
      const keys = [];
      for (let r = 0; r < size; r++) {
        const c = r - d;
        if (c >= 0 && c < size) keys.push(`${r}-${c}`);
      }
      if (keys.length >= minLen) {
        lines.push({
          id: `d1-${d}`,
          label: d === 0 ? "główna przekątna ↘" : "przekątna ↘",
          keys
        });
      }
    }
    // Wszystkie przekątne ↙ (r + c = s) o długości >= minLen
    for (let s = minLen - 1; s <= 2 * (size - 1) - (minLen - 1); s++) {
      const keys = [];
      for (let r = 0; r < size; r++) {
        const c = s - r;
        if (c >= 0 && c < size) keys.push(`${r}-${c}`);
      }
      if (keys.length >= minLen) {
        lines.push({
          id: `d2-${s}`,
          label: s === size - 1 ? "główna przekątna ↙" : "przekątna ↙",
          keys
        });
      }
    }
    return lines;
  }

  function getBingoAdjacentBonusRuns(reqLen = getBingoBonusRequiredLength()) {
    const owners = state.runtime.bingoOwners || {};
    const cells = state.config.bingo?.cells || {};
    const lines = getAllBingoBoardLines(reqLen);
    const completedRuns = [];
    const bonusCellSet = new Set();

    for (const teamId of ["team1", "team2"]) {
      const isOwned = (k) => Boolean(cells[k]?.isFree) || owners[k] === teamId;
      for (const line of lines) {
        let slotIdx = 0;
        let runKeys = [];
        const flushRun = () => {
          // Z jednego ciągłego odcinka długości L można zdobyć Math.floor(L / reqLen) rozłącznych bonusów w tej samej prostej linii
          // (natomiast linie w różnych wierszach/kolumnach/przekątnych MOGĄ przez siebie przechodzić i każda daje osobny bonus!)
          let offset = 0;
          while (runKeys.length - offset >= reqLen) {
            const seg = runKeys.slice(offset, offset + reqLen);
            const realCount = seg.filter((k) => owners[k] === teamId).length;
            if (realCount >= Math.max(1, reqLen - 1)) {
              const runId = `${teamId}:run${reqLen}:${line.id}:${slotIdx}`;
              completedRuns.push({ teamId, runId, lineId: line.id, label: line.label, keys: seg });
              seg.forEach((k) => bonusCellSet.add(k));
              slotIdx++;
            }
            offset += reqLen;
          }
          runKeys = [];
        };

        for (const k of line.keys) {
          if (isOwned(k)) runKeys.push(k);
          else flushRun();
        }
        flushRun();
      }
    }
    return { completedRuns, bonusCellSet };
  }

  function getBingoWinningCells() {
    const owners = state.runtime.bingoOwners || {};
    const cells = state.config.bingo?.cells || {};
    const size = 7;
    const fullLines = getAllBingoBoardLines(size);

    const winningCellSet = new Set();
    const completedLines = [];
    for (const teamId of ["team1", "team2"]) {
      for (const line of fullLines) {
        const allOwned = line.keys.every((k) => Boolean(cells[k]?.isFree) || owners[k] === teamId);
        const realCount = line.keys.filter((k) => owners[k] === teamId).length;
        if (allOwned && realCount >= size - 1) {
          completedLines.push({ teamId, lineId: `${teamId}:${line.id}`, label: line.label, keys: line.keys });
          line.keys.forEach((k) => winningCellSet.add(k));
        }
      }
    }
    // Podświetl też pola należące do ukończonych linii bonusowych (K obok siebie)
    const { bonusCellSet } = getBingoAdjacentBonusRuns();
    bonusCellSet.forEach((k) => winningCellSet.add(k));

    return { winningCellSet, completedLines };
  }

  function triggerBingoBonusHighlight(keys, teamIdx, label, bonusPts) {
    if (!window.TurniejNet?.isHost() || !keys?.length) return;
    const ts = Date.now();
    state.runtime.bingoBonusHighlight = { keys: [...keys], teamIdx, label, bonusPts, at: ts };
    saveState();
    renderBingo();
    if (bingoBonusHighlightTimer) clearTimeout(bingoBonusHighlightTimer);
    bingoBonusHighlightTimer = setTimeout(() => {
      if (state.runtime.bingoBonusHighlight?.at === ts) {
        state.runtime.bingoBonusHighlight = null;
        saveState();
        renderBingo();
      }
    }, 4800);
  }

  function checkAndCelebrateNewBingo() {
    // 1. Automatyczny bonus za K pól OBOK SIEBIE w linii (wiersz / kolumna / dowolna przekątna, z neutralnym FREE; mogą się krzyżować!)
    const reqLen = getBingoBonusRequiredLength();
    const cellBonus = Number(state.config.bingo.bingoCellBonus || 0);
    if (!Array.isArray(state.runtime.bingoAwardedRuns)) state.runtime.bingoAwardedRuns = [];
    if (!state.runtime.bingoCellBonusCount) state.runtime.bingoCellBonusCount = { team1: 0, team2: 0 };

    if (cellBonus > 0 && reqLen < 7) {
      const { completedRuns } = getBingoAdjacentBonusRuns(reqLen);
      for (const run of completedRuns) {
        if (!state.runtime.bingoAwardedRuns.includes(run.runId)) {
          state.runtime.bingoAwardedRuns.push(run.runId);
          state.runtime.bingoCellBonusCount[run.teamId] = Number(state.runtime.bingoCellBonusCount[run.teamId] || 0) + 1;
          const teamIdx = run.teamId === "team1" ? 0 : 1;
          const team = state.config.teams[teamIdx];
          SoundFX.bingo();
          confetti.burst(130, [team.color, "#fbbf24", "#ffffff"]);
          changeTeamScore(teamIdx, cellBonus, `BONUS BINGO (${reqLen} OBOK SIEBIE)!`, true);
          triggerBingoBonusHighlight(
            run.keys,
            teamIdx,
            `🏆 BONUS +${cellBonus} PKT — ${team.icon} ${team.name}: ${reqLen} POLA OBOK SIEBIE (${run.label})!`,
            cellBonus
          );
        }
      }
    }

    // 2. Bonus za PEŁNĄ linię BINGO 7/7 (wiersz / kolumna / główna przekątna)
    const { completedLines } = getBingoWinningCells();
    const lineBonus = Number(state.config.bingo.bingoLineBonus || 0);
    const fullLineReward = lineBonus > 0 ? lineBonus : reqLen === 7 ? cellBonus : 0;
    for (const item of completedLines) {
      if (!state.runtime.bingoAwardedLines.includes(item.lineId)) {
        state.runtime.bingoAwardedLines.push(item.lineId);
        const teamIdx = item.teamId === "team1" ? 0 : 1;
        const team = state.config.teams[teamIdx];
        SoundFX.bingo();
        confetti.burst(150, [team.color, "#fbbf24", "#ffffff"]);
        if (fullLineReward > 0) changeTeamScore(teamIdx, fullLineReward, "PEŁNA LINIA BINGO (7/7)!", true);
        triggerBingoBonusHighlight(
          item.keys,
          teamIdx,
          `👑 PEŁNA LINIA BINGO 7/7! ${fullLineReward > 0 ? `+${fullLineReward} PKT — ` : ""}${team.icon} ${team.name} (${item.label})!`,
          fullLineReward
        );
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

    const t1Owned = Object.values(owners).filter((v) => v === "team1").length;
    const t2Owned = Object.values(owners).filter((v) => v === "team2").length;
    const missCount = Object.values(owners).filter((v) => v === "missed").length;
    const reqLen = getBingoBonusRequiredLength();
    const cellBonus = Number(state.config.bingo.bingoCellBonus ?? 25);

    const inEvery = $("#input-bingo-every");
    const inBonus = $("#input-bingo-bonus-pts");
    if (inEvery && document.activeElement !== inEvery) inEvery.value = reqLen;
    if (inBonus && document.activeElement !== inBonus) inBonus.value = cellBonus;

    const awardedRuns = Array.isArray(state.runtime.bingoAwardedRuns) ? state.runtime.bingoAwardedRuns : [];
    const t1Bonuses = awardedRuns.filter((id) => id.startsWith("team1:")).length;
    const t2Bonuses = awardedRuns.filter((id) => id.startsWith("team2:")).length;

    $("#bingo-stats").innerHTML = `
      <span class="bingo-stat-pill" style="border-color:${esc(t0.color)};color:${esc(t0.color)}" title="Zdobyte pola i zaliczone linie bonusowe (${reqLen} obok siebie)">${esc(t0.icon)} ${t1Owned} pól${t1Bonuses > 0 ? ` • 🏆 ${t1Bonuses}` : ""}</span>
      <span class="bingo-stat-pill" style="border-color:${esc(t1.color)};color:${esc(t1.color)}" title="Zdobyte pola i zaliczone linie bonusowe (${reqLen} obok siebie)">${esc(t1.icon)} ${t2Owned} pól${t2Bonuses > 0 ? ` • 🏆 ${t2Bonuses}` : ""}</span>
      <span class="bingo-stat-pill" style="border-color:rgba(251,191,36,0.55);color:#fde68a" title="Ułóż ${reqLen} pól obok siebie (wiersz, kolumna lub przekątna — FREE się liczy, linie mogą się krzyżować!)">📏 ${reqLen} obok siebie = +${cellBonus} PKT</span>
      <span class="bingo-stat-pill" style="border-color:#64748b;color:#94a3b8" title="Szare">⬜ ${missCount}</span>
    `;

    const bonusHl = state.runtime.bingoBonusHighlight && Date.now() - Number(state.runtime.bingoBonusHighlight.at || 0) < 6000
      ? state.runtime.bingoBonusHighlight
      : null;
    const bonusKeyIndex = new Map((bonusHl?.keys || []).map((k, i) => [k, i]));
    const bonusBanner = $("#bingo-bonus-banner");
    if (bonusBanner) {
      if (bonusHl) {
        bonusBanner.textContent = bonusHl.label || "🏆 BONUS BINGO!";
        bonusBanner.classList.remove("hidden");
      } else {
        bonusBanner.classList.add("hidden");
      }
    }

    let html = `<div class="bingo-corner">PKT</div>`;
    for (let c = 0; c < 7; c++) html += `<div class="bingo-col-header">${esc(cats[c] || `Kat ${c + 1}`)}</div>`;

    for (let r = 0; r < 7; r++) {
      const pts = tiers[r] ?? (r + 1) * 5;
      html += `<div class="bingo-row-header">${pts}</div>`;
      for (let c = 0; c < 7; c++) {
        const key = `${r}-${c}`;
        const cell = state.config.bingo.cells[key] || { question: "Brak pytania", answer: "" };
        const owner = cell.isFree ? "" : owners[key] || "";
        const ownerClass = owner ? `owner-${owner}` : "";
        const freeClass = cell.isFree ? "is-free is-neutral-free" : "";
        const winClass = winningCellSet.has(key) ? "in-bingo-line" : "";
        const sug = getSuggestionMeta("bingo", key);
        const ownerBadge = cell.isFree
          ? `${esc(t0.icon || "⚡")}+${esc(t1.icon || "🔥")}`
          : owner === "team1"
          ? esc(t0.icon || "⚡")
          : owner === "team2"
          ? esc(t1.icon || "🔥")
          : owner === "missed"
          ? "—"
          : "";
        const hasMedia = cell.mediaType && cell.mediaType !== "none" && cell.mediaUrl;
        const hiddenMod = state.runtime.bingoHiddenModifiers?.[key];
        const showRevealedMod = Boolean(hiddenMod && (hiddenMod.revealed || hiddenMod.triggered));
        const modMeta = showRevealedMod ? getHiddenModifierMeta(hiddenMod.type) : null;
        const modCellCls = showRevealedMod ? `had-modifier mod-${hiddenMod.type}` : "";
        const justClaimedCls = lastClaimedBingoKey === key ? "just-claimed" : "";
        const bonusWaveIdx = bonusKeyIndex.has(key) ? bonusKeyIndex.get(key) : -1;
        const bonusCls = bonusWaveIdx >= 0 ? "bingo-bonus-flash" : "";
        const cellStyleAttr = bonusWaveIdx >= 0 ? `style="--wave-i:${bonusWaveIdx}"` : "";

        html += `
          <button class="bingo-cell ${ownerClass} ${freeClass} ${winClass} ${justClaimedCls} ${bonusCls} ${modCellCls} ${sug.cls}" ${cellStyleAttr} data-bingo-cell="${key}" ${modMeta ? `title="${esc(modMeta.title)}"` : ""}>
            ${sug.badges}
            ${showRevealedMod && modMeta ? `<span class="bingo-mod-dot" title="${esc(modMeta.title)}">${modMeta.icon}</span>` : hasMedia ? '<span class="bingo-media-dot" title="Zawiera materiał">📎</span>' : ""}
            <span>${cell.isFree ? "FREE" : pts}</span>
            ${ownerBadge ? `<span class="bingo-owner-tag">${ownerBadge}</span>` : ""}
            ${bonusWaveIdx >= 0 ? `<span class="bingo-cell-bonus-tag">★ +${bonusHl.bonusPts || "BONUS"}</span>` : ""}
          </button>
        `;
      }
    }
    board.innerHTML = html;
    lastClaimedBingoKey = null;
  }

  async function openBingoModal(key, fromSync = false) {
    const targetCell = state.config.bingo.cells[key] || {};
    if (targetCell.isFree && !fromSync) {
      SoundFX.click();
      toast("★ Pole FREE jest neutralne — automatycznie liczy się OBU drużynom do linii Bingo i bonusu za pola!", "#fbbf24");
      return;
    }
    const currentOwner = state.runtime.bingoOwners[key] || "";
    const isTeamOwned = currentOwner === "team1" || currentOwner === "team2";

    if (!fromSync && window.TurniejNet?.isHost()) {
      if (isTeamOwned) {
        const stealerIdx = currentOwner === "team1" ? 1 : 0;
        if (getTeamStealsLeft(stealerIdx) <= 0) {
          SoundFX.wrong();
          toast(`⚠️ ${state.config.teams[stealerIdx].name} nie ma już dostępnych Kradzieży (0/${getMaxStealsPerTeam()})!`, "#ef4444");
          return;
        }
        activeControlTeamIdx = stealerIdx;
        state.runtime.activeControlTeamIdx = stealerIdx;
        state.runtime.bingoStealMode = true;
      } else {
        state.runtime.bingoStealMode = false;
      }
      activeBingoCellKey = key;
      state.runtime.bingoActiveKey = key;
      state.runtime.bingoAnswerShown = false;
      state.runtime.bingoStealOffer = null;
      state.runtime.activeHintUsed = null;
      state.runtime.abcdSelected = null;
      state.runtime.abcdEliminated = [];
      state.runtime.tfSelected = null;
      lastLocalEstimateInputAt = 0;
      const [rowIdx] = key.split("-").map(Number);
      const rowPts = Number(state.config.bingo?.pointTiers?.[rowIdx] ?? (rowIdx + 1) * 5);
      const openCell = state.config.bingo.cells[key] || {};
      initOrderBlocksForItem(openCell);
      initMatchPairsForItem(openCell);
      initEstimateForItem(openCell);
      initLuckGameForItem(openCell, rowPts);
      const hiddenMod = state.runtime.bingoHiddenModifiers?.[key];
      if (hiddenMod && !hiddenMod.triggered) {
        hiddenMod.revealed = true;
        state.runtime.bingoActiveModifier = { ...hiddenMod };
        const mMeta = getHiddenModifierMeta(hiddenMod.type);
        SoundFX.jackpot();
        confetti.burst(65, ["#fbbf24", "#fde047", "#a855f7", "#38bdf8"]);
        announceAll(`${mMeta.icon} ${mMeta.title}`, "#fbbf24", "jackpot");
      } else {
        state.runtime.bingoActiveModifier = null;
      }
      hostLocalPeek.bingo = false;
      blurActiveFocus(true);

      const sug = getSuggestionMeta("bingo", key);
      const focusTarget = sug.hasT0 && !sug.hasT1 ? 0 : sug.hasT1 && !sug.hasT0 ? 1 : "both";
      state.runtime.spotlight = { kind: "team", teamIdx: focusTarget };
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;

      const dur = getQuestionTimerDurationForItem(openCell);
      if (state.config.meta.answerTimerAutoStart !== false) {
        state.runtime.qTimer = { duration: dur, remaining: dur, running: true, endAt: Date.now() + dur * 1000 };
        qTimerExpiredNotified = false;
        lastQTimerWholeSec = dur;
      } else {
        state.runtime.qTimer = { duration: dur, remaining: dur, running: false, endAt: 0 };
      }

      SoundFX.bingoOpen();
      saveState();
      renderScoreboardBar();
      renderPlayersDocks();
      if (state.runtime.bingoActiveModifier) renderBingo();
    } else {
      activeBingoCellKey = key;
    }
    await renderSpotlight();
  }

  function closeBingoModal(skipRenderSpotlight = false) {
    stopAllActiveMedia($("#spotlight-modal"));
    activeBingoCellKey = null;
    if (window.TurniejNet?.isHost()) {
      state.runtime.bingoActiveKey = null;
      state.runtime.bingoAnswerShown = false;
      state.runtime.bingoStealMode = false;
      state.runtime.bingoStealOffer = null;
      state.runtime.activeHintUsed = null;
      state.runtime.abcdSelected = null;
      state.runtime.abcdEliminated = [];
      state.runtime.orderBlocks = [];
      state.runtime.orderCheckResult = null;
      state.runtime.tfSelected = null;
      state.runtime.pairRightOrder = [];
      state.runtime.pairLinks = {};
      state.runtime.pairLockedLefts = [];
      state.runtime.pairCheckResult = null;
      state.runtime.estimateGuess = null;
      state.runtime.estimateChecked = false;
      state.runtime.estimateHintUsed = false;
      state.runtime.estimateHintRange = null;
      state.runtime.estimateReveal = null;
      state.runtime.luckState = null;
      cancelLuckResolveTimer();
      state.runtime.bingoActiveModifier = null;
      orderSelectedIdx = null;
      orderDragIdx = null;
      pairSelectedLeft = null;
      lastLocalEstimateInputAt = 0;
      hostLocalPeek.bingo = false;
      if (state.runtime.spotlight?.kind === "team") {
        state.runtime.spotlight = null;
      }
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
      autoResetTimerIfIdle();
      saveState();
      renderPlayersDocks();
    }
    if (!skipRenderSpotlight) renderSpotlight();
  }

  function closeSpotlightWindow() {
    if (!window.TurniejNet?.isHost()) return;
    const offer = state.runtime.bingoStealOffer;
    if (offer && state.runtime.bingoActiveKey) {
      if (offer.phase === "offer") {
        declineBingoStealOffer();
        return;
      }
      if (offer.phase === "answering") {
        resolveBingoStealAnswer(false, false);
        return;
      }
    }
    stopAllActiveMedia($("#spotlight-modal"));
    state.runtime.spotlight = null;
    state.runtime.spotlightBoardPeek = false;
    localBoardPeek = false;
    if (state.runtime.bingoActiveKey) {
      activeBingoCellKey = null;
      state.runtime.bingoActiveKey = null;
      state.runtime.bingoAnswerShown = false;
      state.runtime.bingoStealMode = false;
      state.runtime.bingoStealOffer = null;
      state.runtime.activeHintUsed = null;
      state.runtime.abcdSelected = null;
      state.runtime.abcdEliminated = [];
      state.runtime.orderBlocks = [];
      state.runtime.orderCheckResult = null;
      state.runtime.tfSelected = null;
      state.runtime.pairRightOrder = [];
      state.runtime.pairLinks = {};
      state.runtime.pairLockedLefts = [];
      state.runtime.pairCheckResult = null;
      state.runtime.estimateGuess = null;
      state.runtime.estimateChecked = false;
      state.runtime.estimateHintUsed = false;
      state.runtime.estimateHintRange = null;
      state.runtime.estimateReveal = null;
      state.runtime.luckState = null;
      cancelLuckResolveTimer();
      state.runtime.bingoActiveModifier = null;
      orderSelectedIdx = null;
      orderDragIdx = null;
      pairSelectedLeft = null;
      lastLocalEstimateInputAt = 0;
      hostLocalPeek.bingo = false;
    }
    autoResetTimerIfIdle();
    saveState();
    renderPlayersDocks();
    renderSpotlight();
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
    const effectiveCount = Math.max(1, revealedCount);
    const ptsTable = state.config.fourClues.pointsByRevealed || [40, 30, 20, 10];
    const activeTierIdx = Math.max(0, Math.min(3, effectiveCount - 1));
    const currentPts = ptsTable[activeTierIdx] ?? 10;

    $("#clues-round-indicator").textContent = `${state.runtime.cluesRoundIndex + 1} / ${rounds.length}`;
    $("#clues-round-title").textContent = stripClueEmojis(round.title) || `Runda ${state.runtime.cluesRoundIndex + 1}`;
    $("#clues-current-pts").textContent = `${currentPts} PKT`;
    const ladderEl = $("#clues-pts-ladder");
    if (ladderEl) {
      ladderEl.innerHTML = [0, 1, 2, 3]
        .map((stepIdx) => {
          const val = ptsTable[stepIdx] ?? Math.max(10, 40 - stepIdx * 10);
          const pen = getFourCluesWrongPenalty(val);
          const cls = stepIdx < activeTierIdx ? "is-passed" : stepIdx === activeTierIdx ? "is-active" : "is-upcoming";
          return `<span class="clues-ladder-step ${cls}" title="Po ${stepIdx + 1}. podpowiedzi: +${val} PKT / błąd -${pen} PKT">#${stepIdx + 1}: <strong>${val}</strong></span>`;
        })
        .join(`<span class="clues-ladder-arrow">›</span>`);
    }
    const isHostRole = window.TurniejNet?.isHost();
    $("#clues-answer-text").textContent = state.runtime.cluesAnswerShown ? (round.answer || "Brak odpowiedzi") : "";
    $("#clues-answer-box").classList.toggle("hidden", !state.runtime.cluesAnswerShown);
    if ($("#clues-peek-text")) $("#clues-peek-text").textContent = isHostRole ? (round.answer || "Brak odpowiedzi") : "";
    if ($("#clues-peek-box")) $("#clues-peek-box").classList.toggle("hidden", !(isHostRole && hostLocalPeek.clues));

    const actTeam = state.config.teams[activeControlTeamIdx] || state.config.teams[0];
    const actMult = getTeamMultiplier(activeControlTeamIdx);
    const nextStreakMult = getStreakMultiplierForCount(getTeamStreak(activeControlTeamIdx) + 1);
    const actWinPts = Math.round(currentPts * actMult * nextStreakMult);
    const actLossPts = getFourCluesWrongPenalty(currentPts, actMult);
    const act2x = actMult === 2 ? " ⚡2×" : "";

    $("#clues-award-actions").innerHTML = `
      <div class="hotkey-inline-hint">
        <span style="color:${esc(actTeam.color)};font-weight:900">${esc(actTeam.icon)} ${esc(actTeam.name)}${act2x}</span>
        <span><kbd>Tab</kbd> drużyna</span>
        <span><kbd>Enter</kbd> +${actWinPts}</span>
        <span><kbd>Bksp</kbd> -${actLossPts}</span>
        <span><kbd>K</kbd> podgląd</span>
        <span><kbd>R</kbd>/<kbd>L</kbd> buzzer</span>
      </div>
    `;

    const grid = $("#clues-grid");
    const isHost = window.TurniejNet?.isHost();
    const mySecretClues = !isHost ? (window.TurniejNet?.getSecretCluesForMe() || []) : [];
    const hostSecretClues = isHost ? (window.TurniejNet?.getHostSecretClues() || { 0: [], 1: [] }) : { 0: [], 1: [] };

    const cardsHtml = await Promise.all(
      round.clues.slice(0, 4).map(async (rawClue, idx) => {
        const mySecret = mySecretClues.find((x) => x.clueIdx === idx);
        const hostSecretTeams = [0, 1].filter((ti) => (hostSecretClues[ti] || []).some((x) => x.clueIdx === idx));
        const isPublicOpen = Boolean(revealed[idx]);
        const isSecretOpenForMe = Boolean(!isPublicOpen && mySecret);
        const isHostSecretOpen = Boolean(!isPublicOpen && isHost && hostSecretTeams.length > 0);
        const isOpen = isPublicOpen || isSecretOpenForMe || isHostSecretOpen;
        const clue = isSecretOpenForMe && mySecret?.clue ? mySecret.clue : rawClue;
        const neutralLabel = `#${idx + 1}`;
        const resolved = await resolveMediaUrl(clue.mediaUrl || "");

        let contentHtml = "";
        if (!isOpen) {
          contentHtml = `<div class="clue-text-display">Materiał ${neutralLabel}</div>`;
        } else if (clue.type === "image" && resolved) {
          contentHtml = `
            <img class="clue-media-img" src="${esc(resolved)}" alt="Materiał ${neutralLabel}" data-zoom-media="image" data-zoom-src="${esc(resolved)}" data-zoom-title="Materiał ${neutralLabel}" />
            ${clue.content ? `<p class="muted" style="text-align:center">${esc(clue.content)}</p>` : ""}
          `;
        } else if (clue.type === "video" && resolved) {
          contentHtml = `<video class="clue-media-video" controls src="${esc(resolved)}"></video>${clue.content ? `<p class="muted">${esc(clue.content)}</p>` : ""}`;
        } else if (clue.type === "audio" && resolved) {
          contentHtml = `<div style="font-size:0.82rem;font-weight:900;letter-spacing:0.08em;color:#cbd5e1">AUDIO ${neutralLabel}</div><audio class="clue-media-audio" controls src="${esc(resolved)}"></audio>${clue.content ? `<p class="muted" style="text-align:center">${esc(clue.content)}</p>` : ""}`;
        } else if (clue.type === "youtube" && resolved) {
          contentHtml = `<iframe class="clue-media-iframe" src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
        } else {
          contentHtml = `<div class="clue-text-display">${esc(clue.content || `Materiał ${neutralLabel}`)}</div>`;
        }

        const canZoom = isPublicOpen;
        const justCls = lastUnblurredClueIdx === idx ? "just-unblurred" : "";
        const secretBadge = isSecretOpenForMe
          ? `<span class="clue-secret-badge">🔍 TYLKO DLA WAS</span>`
          : isHostSecretOpen
          ? hostSecretTeams
              .map((ti) => `<button type="button" class="clue-secret-badge is-removable" data-remove-secret-clue="${ti}:${idx}" title="Kliknij, aby cofnąć tajny materiał dla ${esc(state.config.teams[ti].name)}">🔍 ${esc(state.config.teams[ti].icon)} ${esc(state.config.teams[ti].name)} ✕</button>`)
              .join("")
          : "";

        return `
          <div class="clue-card ${isOpen ? "revealed" : "is-blurred"} ${isSecretOpenForMe || isHostSecretOpen ? "is-secret-clue" : ""} ${justCls}" ${!isPublicOpen && isHost ? `data-clue-reveal="${idx}"` : ""}>
            <div class="clue-card-top">
              <strong>${neutralLabel}</strong>
              <div style="display:flex;gap:6px;align-items:center">
                ${secretBadge}
                ${canZoom && isHost ? `<button class="btn btn-xs btn-secondary" data-spotlight-clue="${idx}" title="Powiększ kafelek na cały ekran">⛶</button>` : ""}
                ${isHost && isPublicOpen ? `<button class="btn btn-xs btn-ghost" data-clue-hide="${idx}" title="Zabluruj z powrotem">🌫️</button>` : ""}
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
    lastUnblurredClueIdx = -1;
    renderAllQTimers();
  }

  // -------------------- GRA 4: LICYTACJA --------------------
  function getTeamAuctionOwnEscrow(teamIdx) {
    return state.runtime.auctionEscrow?.teamIdx === teamIdx ? Number(state.runtime.auctionEscrow.amount || 0) : 0;
  }

  function getTeamAuctionMax(teamIdx) {
    const wallet = getTeamAuctionWallet(teamIdx);
    const totalAvailable = wallet + getTeamAuctionOwnEscrow(teamIdx);
    return Math.max(0, totalAvailable);
  }

  function renderAuctionWalletBar() {
    const bar = $("#auction-wallet-bar");
    if (!bar) return;
    ensureAuctionWalletRuntime();
    const isHost = window.TurniejNet?.isHost();
    const isCap = Boolean(!isHost && window.TurniejNet?.isCaptain());
    const myTeamIdx = isCap ? Number(window.TurniejNet?.getMySlot()?.teamIdx ?? -1) : -1;
    const ratio = getAuctionChipsRatio();
    const ratioLabel = ratio === 1 ? "1 🪙 = 1 PKT" : ratio === 0.5 ? "2 🪙 = 1 PKT" : ratio === 0.25 ? "4 🪙 = 1 PKT" : `×${ratio}`;
    const { amount: loanAmt, feePct, maxLoans } = getAuctionLoanConfig();
    const repayAmt = Math.round(loanAmt * (1 + feePct / 100));
    const settled = Boolean(state.runtime.auctionSettled);
    const playedAny = hasAuctionActivity();

    const teamBoxes = [0, 1].map((ti) => {
      const team = state.config.teams[ti];
      const wallet = getTeamAuctionWallet(ti);
      const ownEsc = getTeamAuctionOwnEscrow(ti);
      const totalChips = wallet + ownEsc;
      const debt = Number(state.runtime.auctionLoanDebt[ti] || 0);
      const loansTaken = Number(state.runtime.auctionLoansTaken[ti] || 0);
      const netChips = totalChips - debt;
      const estPts = Math.round(netChips * ratio);
      const estSign = estPts > 0 ? `+${estPts}` : String(estPts);
      const canLoan = (isHost || (isCap && ti === myTeamIdx && state.runtime.auctionStage === "bidding")) && maxLoans > 0 && loansTaken < maxLoans && !settled;
      return `
          <div class="aw-team-box ${ti === 1 ? "is-right" : ""}" style="--tc:${esc(team.color)}">
            <div class="aw-team-top">
              <strong style="color:${esc(team.color)}">${esc(team.icon)} ${esc(team.name)}</strong>
              <span class="aw-chips-pill ${wallet < 0 ? "is-neg" : ""} ${isHost ? "wallet-edit-trigger" : ""}" ${isHost ? `data-edit-wallet="${ti}" title="Kliknij, aby edytować żetony, dług i pożyczki drużyny"` : ""}>🪙 ${wallet}${ownEsc > 0 ? ` <small>(+${ownEsc} w puli)</small>` : ""}${isHost ? ` <small style="opacity:0.75">✏️</small>` : ""}</span>
            </div>
            <div class="aw-team-sub">
              ${debt > 0 ? `<span class="aw-debt-pill ${isHost ? "wallet-edit-trigger" : ""}" ${isHost ? `data-edit-wallet="${ti}" title="Kliknij, aby edytować portfel i dług"` : ""}>🏦 Dług: -${debt} 🪙 (${loansTaken}/${maxLoans})</span>` : `<span class="muted ${isHost ? "wallet-edit-trigger" : ""}" ${isHost ? `data-edit-wallet="${ti}" title="Kliknij, aby edytować portfel"` : ""}>Brak pożyczek</span>`}
              <span class="aw-est-pill ${estPts < 0 ? "is-neg" : estPts > 0 ? "is-pos" : ""}" title="Automatycznie doliczy się na Finał">➔ ${estSign} PKT</span>
              ${
                canLoan
                  ? `<button type="button" class="btn btn-xs btn-warning" data-auction-loan="${ti}" title="Pożyczka Bankowa +${loanAmt} 🪙 (spłata na Finał: -${repayAmt} 🪙)">🏦 +${loanAmt} 🪙</button>`
                  : ""
              }
            </div>
          </div>
        `;
    });

    const centerHtml = `
      <div class="aw-center-box">
        <span class="aw-ratio-pill" title="Przelicznik Portfela Licytacji na punkty turniejowe">🪙 ${ratioLabel}</span>
        ${
          settled
            ? `<span class="aw-settled-pill">✅ Rozliczono do PKT</span>${
                isHost ? `<button type="button" class="btn btn-xs btn-ghost" id="btn-auction-unsettle" title="Cofnij rozliczenie, aby grać dalej">↩ Cofnij</button>` : ""
              }`
            : isHost
            ? `<button type="button" class="btn btn-xs btn-gold" id="btn-auction-settle" ${!playedAny ? "disabled" : ""} title="Przelicz Portfele Licytacji (minus pożyczki) na punkty turniejowe (robi się też automatycznie na Finał!)">💰 Rozlicz do PKT</button>`
            : `<span class="muted" style="font-size:0.72rem">Auto-przeliczenie na 🏆 Finał</span>`
        }
      </div>
    `;

    bar.innerHTML = `${teamBoxes[0]}${centerHtml}${teamBoxes[1]}`;
  }

  function getAuctionTimer() {
    const defSec = Math.max(5, Number(state.config.auction?.timerSeconds || 10));
    if (!state.runtime.auctionTimer || typeof state.runtime.auctionTimer !== "object") {
      state.runtime.auctionTimer = { duration: defSec, remaining: defSec, running: false, endAt: 0 };
    }
    return state.runtime.auctionTimer;
  }

  function getAuctionTimerRemainingSec() {
    const at = getAuctionTimer();
    if (at.running && at.endAt) {
      return Math.max(0, (at.endAt - Date.now()) / 1000);
    }
    return Math.max(0, Number(at.remaining ?? at.duration ?? 10));
  }

  function syncAuctionTimerDOM() {
    const at = getAuctionTimer();
    const rem = Math.ceil(getAuctionTimerRemainingSec());
    auctionTimeLeft = rem;
    const el = $("#auction-timer");
    if (el) {
      el.textContent = `${Math.max(0, rem)}s`;
      el.classList.toggle("urgent", Boolean(at.running && rem <= 5));
    }
  }

  function stopAuctionTimer() {
    if (auctionTimerHandle) {
      clearInterval(auctionTimerHandle);
      auctionTimerHandle = null;
    }
    if (state?.runtime?.auctionTimer?.running) {
      const rem = getAuctionTimerRemainingSec();
      state.runtime.auctionTimer.running = false;
      state.runtime.auctionTimer.remaining = rem;
      state.runtime.auctionTimer.endAt = 0;
    }
  }

  function resetAuctionTimer() {
    stopAuctionTimer();
    const dur = Math.max(5, Number(state.config.auction?.timerSeconds || 10));
    state.runtime.auctionTimer = { duration: dur, remaining: dur, running: false, endAt: 0 };
    auctionTimeLeft = dur;
    lastAuctionTimerWholeSec = dur;
    auctionTimerExpiredNotified = false;
    syncAuctionTimerDOM();
  }

  function startAuctionTimer() {
    const dur = Math.max(5, Number(state.config.auction?.timerSeconds || 10));
    const at = getAuctionTimer();
    const baseRem = at.running ? getAuctionTimerRemainingSec() : Number(at.remaining || 0) > 0 ? Number(at.remaining) : dur;
    at.duration = dur;
    at.remaining = baseRem;
    at.running = true;
    at.endAt = Date.now() + baseRem * 1000;
    lastAuctionTimerWholeSec = Math.ceil(baseRem);
    auctionTimerExpiredNotified = false;
    syncAuctionTimerDOM();
    if (window.TurniejNet?.isHost()) saveState();
  }

  function resetAndStartAuctionTimer() {
    const dur = Math.max(5, Number(state.config.auction?.timerSeconds || 10));
    state.runtime.auctionTimer = { duration: dur, remaining: dur, running: true, endAt: Date.now() + dur * 1000 };
    auctionTimeLeft = dur;
    lastAuctionTimerWholeSec = dur;
    auctionTimerExpiredNotified = false;
    syncAuctionTimerDOM();
  }

  function executeAuctionBid(idx, action, customVal = 0, actorName = null) {
    if (!window.TurniejNet?.isHost()) return false;
    if (state.runtime.auctionStage !== "bidding") return false;
    ensureAuctionWalletRuntime();
    if (state.runtime.auctionSettled) unsettleAuctionFromMatchScore(true);
    const maxBudget = getTeamAuctionMax(idx);
    const curBid = Number(state.runtime.auctionBid || 0);
    const minStep = Math.max(1, Number(state.config.auction?.minBid || 5));
    const minRequired = curBid + minStep;
    let nextBid = curBid;
    if (action === "add") nextBid += Number(customVal || 0);
    else if (action === "allin") nextBid = maxBudget;
    else if (action === "custom") nextBid = Math.round(Number(customVal || 0));

    if (!Number.isFinite(nextBid) || nextBid <= curBid) {
      if (actorName) announceTeam(idx, "Oferta musi być wyższa!", "#ef4444", "wrong");
      else toast("Oferta musi być wyższa!", "#ef4444");
      return false;
    }
    if (action !== "allin" && nextBid < minRequired) {
      const msg = `Minimalne podbicie to ${minRequired} 🪙 (krok +${minStep})!`;
      if (actorName) announceTeam(idx, msg, "#ef4444", "wrong");
      else toast(msg, "#ef4444");
      return false;
    }
    if (nextBid > maxBudget) {
      const msg = `Maksymalny portfel to ${maxBudget} 🪙!`;
      if (actorName) announceTeam(idx, msg, "#ef4444", "wrong");
      else toast(msg, "#ef4444");
      return false;
    }

    const prevEsc = state.runtime.auctionEscrow || { teamIdx: null, amount: 0 };
    if (prevEsc.teamIdx === idx) {
      const diff = nextBid - Number(prevEsc.amount || 0);
      state.runtime.auctionWallets[idx] = Number(state.runtime.auctionWallets[idx] || 0) - diff;
    } else {
      if (prevEsc.teamIdx !== null && Number(prevEsc.amount || 0) > 0 && state.config.teams[prevEsc.teamIdx]) {
        state.runtime.auctionWallets[prevEsc.teamIdx] =
          Number(state.runtime.auctionWallets[prevEsc.teamIdx] || 0) + Number(prevEsc.amount);
      }
      state.runtime.auctionWallets[idx] = Number(state.runtime.auctionWallets[idx] || 0) - nextBid;
    }

    state.runtime.auctionEscrow = { teamIdx: idx, amount: nextBid };
    state.runtime.auctionBid = nextBid;
    state.runtime.auctionLeaderIdx = idx;
    state.runtime.auctionPassed[idx] = false;
    state.runtime.auctionBidPulseId = Number(state.runtime.auctionBidPulseId || 0) + 1;
    SoundFX.bid();
    // Każde podbicie resetuje i automatycznie odpala 10s młotek!
    resetAndStartAuctionTimer();
    const team = state.config.teams[idx];
    if (team) {
      const bidMsg = actorName
        ? `👑 ${actorName} (${team.icon} ${team.name}) podbija do ${nextBid} 🪙!`
        : `🔨 ${team.icon} ${team.name} podbija do ${nextBid} 🪙!`;
      announceAll(bidMsg, team.color, "bid");
    }
    saveState();
    renderAuction();
    return true;
  }

  function toggleAuctionPass(idx, actorName = null) {
    if (!window.TurniejNet?.isHost()) return;
    if (state.runtime.auctionStage !== "bidding") return;
    ensureAuctionWalletRuntime();
    if (state.runtime.auctionLeaderIdx === idx) {
      if (!actorName) toast("Nie możesz spasować, gdy prowadzisz licytację!", "#fbbf24");
      return;
    }
    const nextVal = !Boolean(state.runtime.auctionPassed[idx]);
    state.runtime.auctionPassed[idx] = nextVal;
    const team = state.config.teams[idx];
    SoundFX.click();
    if (nextVal && team) {
      const otherLeads = state.runtime.auctionLeaderIdx === (idx === 0 ? 1 : 0) && state.runtime.auctionBid > 0;
      const who = actorName ? `${actorName} (${team.icon} ${team.name})` : `${team.icon} ${team.name}`;
      announceAll(
        otherLeads ? `✋ ${who} PASUJE — czas na młotek 🔨!` : `✋ ${who} PASUJE!`,
        "#fbbf24",
        "click"
      );
    }
    saveState();
    renderAuction();
  }

  function handleCaptainAuctionAction(teamIdx, playerName, payload) {
    if (!window.TurniejNet?.isHost()) return;
    if (teamIdx !== 0 && teamIdx !== 1) return;
    if (state.runtime.view !== "auction" || state.runtime.auctionStage !== "bidding") return;
    if (payload.kind === "bid") {
      // Ochrona przed przypadkowym podbiciem samego siebie przez Kapitana
      if (state.runtime.auctionLeaderIdx === teamIdx) return;
      executeAuctionBid(teamIdx, payload.mode, payload.amount, playerName);
    } else if (payload.kind === "pass") {
      toggleAuctionPass(teamIdx, playerName);
    } else if (payload.kind === "loan") {
      takeAuctionBankLoan(teamIdx, playerName);
    }
  }

  function lockAuctionToQuestion() {
    if (state.runtime.auctionLeaderIdx === null || state.runtime.auctionBid <= 0) return;
    stopAuctionTimer();
    cancelAuctionRoulette();
    SoundFX.gavel();
    const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId) || {};
    state.runtime.auctionStage = "question";
    state.runtime.auctionAnswerShown = false;
    state.runtime.activeHintUsed = null;
    state.runtime.abcdSelected = null;
    state.runtime.abcdEliminated = [];
    state.runtime.tfSelected = null;
    initOrderBlocksForItem(cat);
    initMatchPairsForItem(cat);
    initEstimateForItem(cat);
    hostLocalPeek.auction = false;
    if (window.TurniejNet?.isHost()) {
      activeControlTeamIdx = state.runtime.auctionLeaderIdx;
      state.runtime.activeControlTeamIdx = state.runtime.auctionLeaderIdx;
      const dur = getQuestionTimerDurationForItem(cat);
      const auto = state.config.meta.answerTimerAutoStart !== false;
      state.runtime.qTimer = { duration: dur, remaining: dur, running: auto, endAt: auto ? Date.now() + dur * 1000 : 0 };
      qTimerExpiredNotified = false;
      lastQTimerWholeSec = dur;
    }
    if (autoZoomEnabled && window.TurniejNet?.isHost()) {
      state.runtime.spotlight = { kind: "team", teamIdx: state.runtime.auctionLeaderIdx };
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
    }
    saveState();
    renderScoreboardBar();
    renderPlayersDocks();
    renderAuction();
    if (autoZoomEnabled && window.TurniejNet?.isHost()) renderSpotlight();
  }

  function renderAuction() {
    ensureAuctionWalletRuntime();
    renderAuctionWalletBar();
    const stage = state.runtime.auctionStage || "pick";
    const stageChanged = stage !== lastAuctionStageName;
    lastAuctionStageName = stage;
    const stageEls = {
      pick: $("#auction-stage-pick"),
      bidding: $("#auction-stage-bidding"),
      question: $("#auction-stage-question")
    };
    stageEls.pick.classList.toggle("hidden", stage !== "pick");
    stageEls.bidding.classList.toggle("hidden", stage !== "bidding");
    stageEls.question.classList.toggle("hidden", stage !== "question");
    if (stageChanged && stageEls[stage]) {
      stageEls[stage].classList.remove("view-stage-enter");
      void stageEls[stage].offsetWidth;
      stageEls[stage].classList.add("view-stage-enter");
    }
    $("#btn-auction-random").classList.toggle("hidden", stage !== "pick");
    $$("[data-astep]").forEach((p) => p.classList.toggle("active", p.dataset.astep === stage));

    const remainingCats = state.config.auction.categories.filter((c) => !state.runtime.auctionDone[c.id]);
    const isHost = window.TurniejNet?.isHost();

    if (stage === "pick") {
      stopAuctionTimer();
      $("#auction-remaining-count").textContent = `🎯 Wybierz kategorię do licytacji (pozostało ${remainingCats.length})`;
      $("#auction-categories-grid").innerHTML = state.config.auction.categories
        .map((cat) => {
          const done = state.runtime.auctionDone[cat.id];
          let badge = "";
          if (done) {
            const wTeam = state.config.teams[done.winnerIdx];
            badge = `<span class="auction-done-badge">${esc(wTeam?.icon || "")} ${done.correct ? "+" : "-"}${done.bid}</span>`;
          }
          return `
            <button class="auction-cat-card ${done ? "done" : ""}" style="position:relative" ${isHost ? `data-auction-pick-cat="${esc(cat.id)}"` : ""} ${done || !isHost ? "disabled" : ""}>
              <span class="auction-cat-ico">${esc(cat.icon || "🎯")}</span>
              <span class="auction-cat-name">${esc(cat.name)}</span>
              ${badge}
            </button>
          `;
        })
        .join("");
    } else if (stage === "bidding") {
      const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId);
      if (!cat) {
        state.runtime.auctionStage = "pick";
        renderAuction();
        return;
      }
      $("#auction-bidding-cat-ico").textContent = cat.icon || "🎯";
      $("#auction-bidding-cat-name").textContent = cat.name;
      const bidEl = $("#auction-current-bid");
      bidEl.textContent = `${state.runtime.auctionBid} 🪙`;
      const curPulseId = Number(state.runtime.auctionBidPulseId || 0);
      if (curPulseId !== lastAnimatedBidPulseId) {
        lastAnimatedBidPulseId = curPulseId;
        if (state.runtime.auctionBid > 0) {
          bidEl.classList.remove("pot-bump");
          void bidEl.offsetWidth;
          bidEl.classList.add("pot-bump");
        }
      }

      const leaderEl = $("#auction-leader-badge");
      if (state.runtime.auctionLeaderIdx === null) {
        leaderEl.textContent = "Brak ofert";
        leaderEl.style.color = "var(--text-muted)";
      } else {
        const leader = state.config.teams[state.runtime.auctionLeaderIdx];
        leaderEl.textContent = `${leader.icon} ${leader.name}`;
        leaderEl.style.color = leader.color;
      }

      const lockBtn = $("#btn-auction-lock");
      const hasLeader = state.runtime.auctionLeaderIdx !== null && state.runtime.auctionBid > 0;
      const otherPassed = hasLeader && Boolean(state.runtime.auctionPassed?.[state.runtime.auctionLeaderIdx === 0 ? 1 : 0]);
      if (lockBtn) {
        lockBtn.disabled = !hasLeader;
        lockBtn.classList.toggle("is-ready-gavel", otherPassed);
        lockBtn.textContent = otherPassed ? "🔨 PRZYBIJ! (RYWAL PAS)" : "🔨 PRZYBIJ (SPRZEDANE!)";
      }
      syncAuctionTimerDOM();

      const { amount: loanAmt, feePct, maxLoans } = getAuctionLoanConfig();
      const repayAmt = Math.round(loanAmt * (1 + feePct / 100));
      const isCaptain = Boolean(!isHost && window.TurniejNet?.isCaptain());
      const myTeamIdx = isCaptain ? Number(window.TurniejNet?.getMySlot()?.teamIdx ?? -1) : -1;

      for (let idx = 0; idx < 2; idx++) {
        const team = state.config.teams[idx];
        const wallet = getTeamAuctionWallet(idx);
        const ownEscrow = getTeamAuctionOwnEscrow(idx);
        const maxBudget = getTeamAuctionMax(idx);
        const loansTaken = Number(state.runtime.auctionLoansTaken[idx] || 0);
        const debt = Number(state.runtime.auctionLoanDebt[idx] || 0);
        const passed = Boolean(state.runtime.auctionPassed?.[idx]);
        const isLeading = state.runtime.auctionLeaderIdx === idx;
        const canControlSide = isHost || (isCaptain && idx === myTeamIdx);
        const canLoan = canControlSide && maxLoans > 0 && loansTaken < maxLoans && !state.runtime.auctionSettled;
        const capSelfLocked = Boolean(!isHost && isCaptain && isLeading);
        const side = $(`#bid-side-${idx}`);
        side.style.setProperty("--tc", team.color);
        side.classList.toggle("leading", isLeading);
        side.classList.toggle("is-passed", passed && !isLeading);
        side.classList.toggle("is-captain-side", isCaptain && idx === myTeamIdx);

        const minNext = state.runtime.auctionBid + Number(state.config.auction.minBid || 5);
        const canBidMin = maxBudget >= minNext && !capSelfLocked;

        side.innerHTML = `
          <div class="bid-side-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h3 style="color:${esc(team.color)};font-size:1.25rem">${esc(team.icon)} ${esc(team.name)}</h3>
              ${isCaptain && idx === myTeamIdx ? `<span class="bid-cap-badge">👑 STEROWANIE KAPITANA</span>` : ""}
              ${passed && !isLeading ? `<span class="bid-pass-badge">✋ PAS</span>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${ownEscrow > 0 ? `<span class="bid-escrow-pill">🔨 W puli: ${ownEscrow} 🪙</span>` : ""}
              <span class="bid-available" title="Portfel licytacji (${wallet} 🪙 + w puli ${ownEscrow} 🪙 — nie rusza głównych punktów!)">🪙 Maks: <strong>${maxBudget}</strong></span>
            </div>
          </div>
          ${
            canControlSide
              ? capSelfLocked
                ? `
            <div class="bid-leading-banner">
              <strong>👑 PROWADZISZ LICYTACJĘ (${state.runtime.auctionBid} 🪙)!</strong>
              <span class="muted">Czekasz na kontrofertę rywali albo młotek Hosta 🔨</span>
            </div>`
                : `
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
              <button class="btn btn-sm ${passed ? "btn-warning" : "btn-ghost"}" data-auction-pass="${idx}" ${isLeading ? "disabled" : ""} title="Zasygnalizuj PAS w tej kategorii">${passed ? "✋ PAS ✓" : "✋ PAS"}</button>
            </div>
            ${
              !canBidMin && canLoan
                ? `<button type="button" class="btn btn-sm btn-warning" style="width:100%;margin-top:6px" data-auction-loan="${idx}">🏦 Brakuje żetonów? Weź pożyczkę +${loanAmt} 🪙 (spłata -${repayAmt} 🪙)</button>`
                : debt > 0
                ? `<div class="muted" style="font-size:0.74rem;text-align:center;margin-top:4px">🏦 Aktywny dług bankowy: <strong>-${debt} 🪙</strong> (rozliczy się na 🏆 Finał)</div>`
                : ""
            }`
              : `<div class="bid-readonly-status">
                  ${
                    isLeading
                      ? `<div class="bid-ro-pill is-lead">👑 PROWADZĄ (${state.runtime.auctionBid} 🪙)</div>`
                      : passed
                      ? `<div class="bid-ro-pill is-pass">✋ SPASOWALI</div>`
                      : `<div class="muted">👑 Licytuje Kapitan drużyny</div>`
                  }
                  <div class="muted" style="font-size:0.84rem">Portfel: <strong>${wallet} 🪙</strong>${ownEscrow > 0 ? ` • W puli: <strong>${ownEscrow} 🪙</strong>` : ""}${debt > 0 ? ` • 🏦 Dług: <strong>-${debt} 🪙</strong>` : ""}</div>
                </div>`
          }
        `;
      }
    } else if (stage === "question") {
      const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId);
      const winnerIdx = state.runtime.auctionLeaderIdx ?? 0;
      const winner = state.config.teams[winnerIdx] || state.config.teams[0];
      const mult = getTeamMultiplier(winnerIdx);
      const nextStreakMult = getStreakMultiplierForCount(getTeamStreak(winnerIdx) + 1);
      const winStake = Math.round(state.runtime.auctionBid * mult * nextStreakMult);
      const lossStake = Math.round(state.runtime.auctionBid * mult);
      if (!cat) {
        state.runtime.auctionStage = "pick";
        renderAuction();
        return;
      }

      $("#auction-q-cat").textContent = `${cat.icon || "🎯"} ${cat.name}`;
      const wp = $("#auction-winner-pill");
      wp.textContent = `${winner.icon} ${winner.name}${mult === 2 ? " ⚡2×" : ""}`;
      wp.style.borderColor = winner.color;
      wp.style.color = winner.color;
      $("#auction-stake-pill").textContent = nextStreakMult > 1 ? `${lossStake} 🪙 (wygrana +${winStake} 🪙 🔥×${nextStreakMult})` : `${lossStake} 🪙`;

      $("#auction-q-text").textContent = cat.question || "Brak pytania.";
      const abcdMount = $("#auction-abcd-mount");
      const showAns = Boolean(state.runtime.auctionAnswerShown);
      const omitDuplicateIds = state.runtime.spotlight?.kind === "team";
      if (abcdMount) {
        const estSnap = captureFocusedEstimateInput();
        abcdMount.innerHTML = `${buildTrueFalseHtml(cat, showAns)}${buildOrderBlocksHtml(cat, showAns, omitDuplicateIds)}${buildMatchPairsHtml(cat, showAns, omitDuplicateIds)}${buildEstimateHtml(cat, showAns, omitDuplicateIds)}${buildAbcdGridHtml(cat, showAns)}`;
        if (estSnap && !estSnap.inSpotlight) restoreFocusedEstimateInput(estSnap);
      }
      $("#auction-a-text").textContent = state.runtime.auctionAnswerShown ? (cat.answer || "Brak odpowiedzi.") : "";
      $("#auction-answer-box").classList.toggle("hidden", !state.runtime.auctionAnswerShown);
      if ($("#auction-peek-text")) $("#auction-peek-text").textContent = isHost ? (cat.answer || "Brak odpowiedzi.") : "";
      if ($("#auction-peek-box")) $("#auction-peek-box").classList.toggle("hidden", !(isHost && hostLocalPeek.auction));

      $("#auction-resolve-btns").innerHTML = `
        <div class="hotkey-inline-hint">
          <span style="color:${esc(winner.color)};font-weight:900">${esc(winner.icon)} ${esc(winner.name)}</span>
          <span><kbd>Enter</kbd> +${winStake} 🪙</span>
          <span><kbd>Bksp</kbd> -${lossStake} 🪙</span>
          <span><kbd>K</kbd> podgląd</span>
          <button class="btn btn-xs btn-ghost" data-auction-resolve="back-bid">↩ Licytacja</button>
        </div>
      `;
      renderAllQTimers();
    }
  }

  function runAuctionRoulette() {
    cancelAuctionRoulette();
    const cards = $$(".auction-cat-card:not(.done)");
    if (!cards.length) return;
    if (cards.length === 1) return selectAuctionCategory(cards[0].dataset.auctionPickCat);
    let steps = 16 + Math.floor(Math.random() * 9);
    let idx = 0;
    auctionRouletteInterval = setInterval(() => {
      cards.forEach((c) => c.classList.remove("roulette-highlight"));
      const current = cards[idx % cards.length];
      current.classList.add("roulette-highlight");
      SoundFX.tick();
      idx++;
      steps--;
      if (steps <= 0) {
        clearInterval(auctionRouletteInterval);
        auctionRouletteInterval = null;
        SoundFX.correct();
        auctionRouletteTimeout = setTimeout(() => {
          auctionRouletteTimeout = null;
          selectAuctionCategory(current.dataset.auctionPickCat);
        }, 600);
      }
    }, 90);
  }

  function selectAuctionCategory(catId) {
    ensureAuctionWalletRuntime();
    cancelAuctionRoulette();
    if (state.runtime.auctionSettled) unsettleAuctionFromMatchScore(true);
    refundAuctionEscrow(true);
    state.runtime.auctionActiveCatId = catId;
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionPassed = [false, false];
    state.runtime.auctionStage = "bidding";
    state.runtime.auctionAnswerShown = false;
    state.runtime.abcdSelected = null;
    state.runtime.abcdEliminated = [];
    hostLocalPeek.auction = false;
    resetAuctionTimer();
    SoundFX.flip();
    saveState();
    renderScoreboardBar();
    renderPlayersDocks();
    renderAuction();
  }

  // -------------------- GRA 5: NUMERKI (LIMIT NA DRUŻYNĘ -> STÓŁ TARGOWANIA + EXTRA RUCH + TAJNE PODGLĄDY!) --------------------
  function getUnclaimedUnrevealedNumberIds() {
    const claims = state.runtime.numbersClaims || {};
    const rev = state.runtime.numbersRevealed || {};
    const order = Array.isArray(state.runtime.numbersOrder) ? state.runtime.numbersOrder : [];
    return order.filter((id) => !rev[id] && claims[id] === undefined);
  }

  function isJackpotNumberTile(tile) {
    if (!tile) return false;
    return (
      (tile.type === "points" && Number(tile.value || 0) >= 250) ||
      (tile.type === "pct_gain" && Number(tile.value || 0) >= 70) ||
      /jackpot/i.test(String(tile.label || ""))
    );
  }

  function renderNumbersActionBanner() {
    const ab = $("#numbers-action-banner");
    if (!ab) return;
    if (!window.TurniejNet?.isHost()) {
      ab.classList.add("hidden");
      return;
    }
    if (numbersActionMode) {
      const team = state.config.teams[numbersActionMode.teamIdx];
      let msg = "";
      if (numbersActionMode.kind === "lock") {
        msg = `🔒 BLOKADA KARTY (${team.icon} ${team.name}): Kliknij dowolną zakrytą kartę tej drużyny, aby ją ZABLOKOWAĆ przed wymianą!`;
      } else if (numbersActionMode.kind === "secret-peek") {
        msg = `👁️ TAJNY PODGLĄD (${team.icon} ${team.name}): Kliknij dowolną zakrytą kartę, aby na stałe pokazać ją TYLKO tej drużynie!`;
      } else if (numbersActionMode.kind === "force-swap") {
        if (numbersActionMode.firstTileId === null) {
          msg = `🔄 WYMUSZONA WYMIANA (${team.icon} ${team.name}): Kliknij 1. kartę, którą chcesz wymienić!`;
        } else {
          const n1 = state.runtime.numbersOrder.indexOf(numbersActionMode.firstTileId) + 1;
          msg = `🔄 WYMUSZONA WYMIANA: Wybrano kartę #${n1} — teraz kliknij 2. kartę (niezablokowaną), z którą ją zamienić!`;
        }
      }
      ab.classList.remove("hidden");
      ab.innerHTML = `
        <span>${esc(msg)}</span>
        <button class="btn btn-xs btn-ghost" id="btn-cancel-num-action">✕ Anuluj</button>
      `;
      return;
    }

    const extraQ = Array.isArray(state.runtime.numbersExtraPickQueue) ? state.runtime.numbersExtraPickQueue : [];
    const freeCount = getUnclaimedUnrevealedNumberIds().length;
    if (extraQ.length > 0 && freeCount > 0) {
      const eIdx = extraQ[0];
      const eTeam = state.config.teams[eIdx] || state.config.teams[0];
      const inTrade = state.runtime.numbersPhase === "trade";
      ab.classList.remove("hidden");
      ab.innerHTML = inTrade
        ? `
          <span>🎲 EXTRA RUCH (${esc(eTeam.icon)} ${esc(eTeam.name)}): Zgarnęli dodatkowy wybór z planszy! (wolnych kart: ${freeCount}${extraQ.length > 1 ? ` • kolejka: ${extraQ.length}` : ""})</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn btn-xs btn-gold" id="btn-extra-pick-goto-board">🎲 Otwórz planszę i dobierz kartę</button>
            <button class="btn btn-xs btn-ghost" id="btn-cancel-extra-pick">✕ Pomiń</button>
          </div>
        `
        : `
          <span>🎲 EXTRA RUCH (${esc(eTeam.icon)} ${esc(eTeam.name)}): Kliknij dowolną WOLNĄ zakrytą kartę na planszy — od razu przypisze się i odsłoni dla ${esc(eTeam.name)}!</span>
          <button class="btn btn-xs btn-ghost" id="btn-cancel-extra-pick">✕ Pomiń</button>
        `;
      return;
    }

    if (state.runtime.numbersExtraPickReturnToTrade && state.runtime.numbersPhase !== "trade") {
      ab.classList.remove("hidden");
      ab.innerHTML = `
        <span>🎲 Extra Ruch rozliczony! Możesz wrócić do Stołu Targowania, aby odkrywać pozostałe karty.</span>
        <button class="btn btn-xs btn-gold" id="btn-extra-pick-return-trade">🤝 Wróć do Stołu Targowania</button>
      `;
      return;
    }

    ab.classList.add("hidden");
  }

  function renderSecretPeekBanner() {
    const banner = $("#secret-peek-banner");
    if (!banner || !window.TurniejNet) return;

    if (window.TurniejNet.isHost()) {
      const byTeam = window.TurniejNet.getHostSecretPeeks() || { 0: [], 1: [] };
      const all0 = byTeam[0] || [];
      const all1 = byTeam[1] || [];
      if (!all0.length && !all1.length) {
        banner.classList.add("hidden");
        return;
      }
      const t0 = state.config.teams[0];
      const t1 = state.config.teams[1];
      const fmtList = (arr) => arr.map((x) => `#${x.visualNum} (${x.icon} ${x.label})`).join(", ");
      banner.classList.remove("hidden");
      banner.innerHTML = `
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
          <span style="font-size:1.35rem">🕵️</span>
          <div>
            <strong>TRWAŁE TAJNE PODGLĄDY (NA KARTACH):</strong>
            ${all0.length ? `<div style="font-size:0.84rem;color:${esc(t0.color)}">${esc(t0.icon)} ${esc(t0.name)} widzi: <strong>${esc(fmtList(all0))}</strong></div>` : ""}
            ${all1.length ? `<div style="font-size:0.84rem;color:${esc(t1.color)}">${esc(t1.icon)} ${esc(t1.name)} widzi: <strong>${esc(fmtList(all1))}</strong></div>` : ""}
          </div>
        </div>
        <button class="btn btn-xs btn-warning" id="btn-clear-secret-peek">🙈 Wyczyść podglądy</button>
      `;
    } else {
      const peeks = window.TurniejNet.getSecretPeeksForMe() || [];
      if (!peeks.length) {
        banner.classList.add("hidden");
        return;
      }
      banner.classList.remove("hidden");
      banner.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <span style="font-size:1.6rem">🕵️</span>
          <div>
            <div class="peek-tag" style="margin-bottom:3px">TYLKO DLA TWOJEJ DRUŻYNY (WIDOCZNE NA STAŁE!)</div>
            <div style="font-size:1.05rem;font-weight:900;color:#fde68a">
              ${peeks.map((p) => `#${p.visualNum}: ${esc(p.icon)} ${esc(p.label)}`).join("  •  ")}
            </div>
          </div>
        </div>
      `;
    }
  }

  function isValidCaptainNumbersPick(act, tileId, peeksForTeam = []) {
    if (!act || state.runtime.numbersPhase !== "trade") return { ok: false, reason: "Akcja dostępna wyłącznie na Stole Targowania!" };
    const tile = state.config.numbersGame?.tiles?.find((t) => t.id === tileId);
    if (!tile) return { ok: false, reason: "Nieznana karta!" };
    if (state.runtime.numbersRevealed?.[tileId]) return { ok: false, reason: "Wybierz ZAKRYTĄ kartę!" };
    const owner = state.runtime.numbersClaims?.[tileId];
    if (owner !== 0 && owner !== 1) return { ok: false, reason: "Wybierz kartę ze Stołu Targowania!" };
    const lockedSet = new Set(state.runtime.numbersLockedTileIds || []);
    const teamIdx = Number(act.teamIdx);

    if (act.kind === "secret-peek") {
      if ((peeksForTeam || []).some((x) => x.tileId === tileId)) {
        return { ok: false, reason: "👁️ Tę kartę już podglądacie — wybierz inną zakrytą kartę!" };
      }
      return { ok: true };
    }
    if (act.kind === "lock") {
      if (owner !== teamIdx) return { ok: false, reason: "🔒 Wybierz jedną ze SWOICH zakrytych kart!" };
      if (lockedSet.has(tileId)) return { ok: false, reason: "🔒 Ta karta jest już zablokowana — wybierz inną!" };
      return { ok: true };
    }
    if (act.kind === "force-swap") {
      if (act.firstTileId === null || act.firstTileId === undefined) {
        if (owner !== teamIdx) return { ok: false, reason: "🔄 Krok 1/2: najpierw wybierz SWOJĄ niezablokowaną kartę!" };
        if (lockedSet.has(tileId)) return { ok: false, reason: "🔒 Ta karta jest zablokowana — wybierz inną!" };
        return { ok: true };
      }
      if (act.firstTileId === tileId) return { ok: true, isDeselect: true };
      if (owner !== 1 - teamIdx) return { ok: false, reason: "🔄 Krok 2/2: teraz wybierz niezablokowaną kartę RYWALI!" };
      if (lockedSet.has(tileId)) return { ok: false, reason: "🔒 Ta karta rywali jest ZABLOKOWANA — wybierz inną!" };
      return { ok: true };
    }
    return { ok: false, reason: "Nieznana akcja koła Numerków!" };
  }

  function cancelCaptainNumbersAction({ refund = true, reason = "host", silent = false } = {}) {
    if (!window.TurniejNet?.isHost()) return false;
    const act = state.runtime.captainNumbersAction;
    if (!act) return false;
    const teamIdx = Number(act.teamIdx);
    const team = state.config.teams[teamIdx];
    const lIdx = Number(act.lIdx);
    if (refund && team && Number.isInteger(lIdx) && lIdx >= 0) {
      const ll = getTeamLifelines(team, "numbers")[lIdx];
      if (ll) {
        const curCh = getLifelineCharges(ll);
        ll.used = false;
        ll.charges = curCh + 1;
      }
    }
    state.runtime.captainNumbersAction = null;
    if (!silent && team) {
      if (reason === "disconnect") {
        announceAll(`⚠️ Kapitan ${team.icon} ${team.name} rozłączył się — anulowano wybór karty${refund ? " (koło zwrócone)" : ""}!`, "#fbbf24", "click");
      } else if (reason === "no-targets") {
        announceAll(`ℹ️ Brak dostępnych kart dla akcji koła (${team.icon} ${team.name}) — anulowano wybór${refund ? " (koło zwrócone)" : ""}!`, "#94a3b8", "click");
      } else if (reason === "phase") {
        toast(`ℹ️ Zmiana fazy Numerków — anulowano niedokończony wybór karty${refund ? " (koło zwrócone)" : ""}.`, "#94a3b8");
      } else {
        announceAll(`✕ Anulowano wybór karty (${team.icon} ${team.name})${refund ? " — koło zwrócone" : ""}!`, "#94a3b8", "click");
      }
    }
    return true;
  }

  function hasAnyValidCaptainNumbersPick(act) {
    if (!act || state.runtime.numbersPhase !== "trade") return false;
    const tiles = state.config.numbersGame?.tiles || [];
    const teamIdx = Number(act.teamIdx);
    const hostPeeks = (window.TurniejNet?.getHostSecretPeeks() || { 0: [], 1: [] })[teamIdx] || [];
    const lockedSet = new Set(state.runtime.numbersLockedTileIds || []);

    if (act.kind === "force-swap") {
      const hasOwn = tiles.some(
        (t) => !state.runtime.numbersRevealed?.[t.id] && state.runtime.numbersClaims?.[t.id] === teamIdx && !lockedSet.has(t.id)
      );
      const hasRival = tiles.some(
        (t) => !state.runtime.numbersRevealed?.[t.id] && state.runtime.numbersClaims?.[t.id] === 1 - teamIdx && !lockedSet.has(t.id)
      );
      return hasOwn && hasRival;
    }

    return tiles.some((t) => {
      const res = isValidCaptainNumbersPick(act, t.id, hostPeeks);
      return res.ok && !res.isDeselect;
    });
  }

  function ensureCaptainNumbersActionViable() {
    if (!window.TurniejNet?.isHost() || !state.runtime.captainNumbersAction) return false;
    const act = state.runtime.captainNumbersAction;
    if (act.kind === "force-swap" && act.firstTileId !== null && act.firstTileId !== undefined) {
      const fid = Number(act.firstTileId);
      const lockedSet = new Set(state.runtime.numbersLockedTileIds || []);
      if (
        state.runtime.numbersRevealed?.[fid] ||
        state.runtime.numbersClaims?.[fid] !== Number(act.teamIdx) ||
        lockedSet.has(fid)
      ) {
        act.firstTileId = null;
      }
    }
    if (!hasAnyValidCaptainNumbersPick(act)) {
      cancelCaptainNumbersAction({ refund: true, reason: "no-targets" });
      return true;
    }
    return false;
  }

  function executeCaptainNumbersPick(teamIdx, playerName, tileId) {
    if (!window.TurniejNet?.isHost()) return false;
    const act = state.runtime.captainNumbersAction;
    if (!act || state.runtime.view !== "numbers" || state.runtime.numbersPhase !== "trade") return false;
    if (Number(act.teamIdx) !== Number(teamIdx)) return false;

    const team = state.config.teams[teamIdx];
    const tile = state.config.numbersGame?.tiles?.find((t) => t.id === tileId);
    if (!team || !tile) return false;
    const hostPeeks = (window.TurniejNet?.getHostSecretPeeks() || { 0: [], 1: [] })[teamIdx] || [];
    const check = isValidCaptainNumbersPick(act, tileId, hostPeeks);
    if (!check.ok) {
      SoundFX.wrong();
      if (playerName) announceTeam(teamIdx, check.reason, "#ef4444", "wrong");
      else toast(check.reason, "#ef4444");
      return false;
    }

    const visNum = state.runtime.numbersOrder.indexOf(tileId) + 1;
    const who = playerName ? `👑 ${playerName} (${team.icon} ${team.name})` : `${team.icon} ${team.name}`;

    if (act.kind === "secret-peek") {
      window.TurniejNet?.hostSecretPeekTile(teamIdx, tileId, visNum, tile);
      state.runtime.captainNumbersAction = null;
      SoundFX.lifeline();
      // Czysty komunikat BEZ spoilerów zawartości karty!
      announceAll(`👁️ ${who} podejrzał tajnie kartę #${visNum}!`, team.color, "lifeline");
      saveState();
      renderNumbersGame([tileId]);
      renderPlayersDocks();
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      return true;
    }

    if (act.kind === "lock") {
      if (!Array.isArray(state.runtime.numbersLockedTileIds)) state.runtime.numbersLockedTileIds = [];
      if (!state.runtime.numbersLockedTileIds.includes(tileId)) {
        state.runtime.numbersLockedTileIds.push(tileId);
      }
      state.runtime.captainNumbersAction = null;
      SoundFX.lifeline();
      announceAll(`🔒 ${who} zablokował swoją kartę #${visNum} przed wymianą!`, "#fbbf24", "lifeline");
      saveState();
      renderNumbersGame([tileId]);
      renderPlayersDocks();
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      return true;
    }

    if (act.kind === "force-swap") {
      if (act.firstTileId === null || act.firstTileId === undefined) {
        act.firstTileId = tileId;
        SoundFX.click();
        saveState();
        renderNumbersGame();
        return true;
      }
      if (act.firstTileId === tileId) {
        act.firstTileId = null;
        SoundFX.click();
        saveState();
        renderNumbersGame();
        return true;
      }
      const idA = act.firstTileId;
      const idB = tileId;
      const lockedSet = new Set(state.runtime.numbersLockedTileIds || []);
      if (
        state.runtime.numbersRevealed[idA] ||
        state.runtime.numbersClaims[idA] !== teamIdx ||
        lockedSet.has(idA)
      ) {
        act.firstTileId = null;
        SoundFX.wrong();
        if (playerName) announceTeam(teamIdx, "🔄 Wybierz ponownie swoją niezablokowaną kartę!", "#ef4444", "wrong");
        saveState();
        renderNumbersGame();
        return false;
      }
      const ownerA = state.runtime.numbersClaims[idA];
      const ownerB = state.runtime.numbersClaims[idB];
      state.runtime.numbersClaims[idA] = ownerB;
      state.runtime.numbersClaims[idB] = ownerA;
      const numA = state.runtime.numbersOrder.indexOf(idA) + 1;
      const numB = state.runtime.numbersOrder.indexOf(idB) + 1;
      state.runtime.captainNumbersAction = null;
      SoundFX.swap();
      announceAll(`🔄 Wymuszona wymiana (${who}): #${numA} ⇄ #${numB}!`, "#fbbf24", "swap");
      saveState();
      renderNumbersGame([idA, idB]);
      renderPlayersDocks();
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      return true;
    }

    return false;
  }

  function renderCaptainNumbersActionBanner() {
    const banner = $("#captain-numbers-action-banner");
    if (!banner) return;
    const act = state.runtime.captainNumbersAction;
    if (!act || state.runtime.numbersPhase !== "trade") {
      banner.className = "captain-num-action-banner glass-panel hidden";
      banner.innerHTML = "";
      return;
    }
    const tIdx = Number(act.teamIdx);
    const team = state.config.teams[tIdx] || state.config.teams[0];
    const isHost = Boolean(window.TurniejNet?.isHost());
    const isCap = Boolean(!isHost && window.TurniejNet?.isCaptain());
    const isActor = Boolean(isCap && Number(window.TurniejNet?.getMySlot()?.teamIdx ?? -1) === tIdx);
    const kindCls = `kind-${act.kind === "lock" ? "lock" : act.kind === "force-swap" ? "force-swap" : "secret-peek"}`;

    let msg = "";
    if (act.kind === "secret-peek") {
      msg = isActor
        ? `👁️ TAJNY PODGLĄD — Kliknij dowolną zakrytą kartę na stole, aby zobaczyć ją TYLKO dla Was!`
        : isHost
        ? `👁️ Kapitan ${team.icon} ${team.name} wybiera kartę do Tajnego Podglądu... (możesz też kliknąć za niego)`
        : `👁️ ${team.icon} ${team.name} wybiera kartę do Tajnego Podglądu...`;
    } else if (act.kind === "lock") {
      msg = isActor
        ? `🔒 BLOKADA KARTY — Kliknij jedną ze SWOICH zakrytych kart, aby ją zablokować przed wymianą!`
        : isHost
        ? `🔒 Kapitan ${team.icon} ${team.name} wybiera swoją kartę do zablokowania...`
        : `🔒 ${team.icon} ${team.name} wybiera swoją kartę do zablokowania...`;
    } else if (act.kind === "force-swap") {
      if (act.firstTileId === null || act.firstTileId === undefined) {
        msg = isActor
          ? `🔄 WYMUSZONA WYMIANA (1/2) — Kliknij SWOJĄ niezablokowaną kartę, którą chcesz wymienić!`
          : `🔄 ${team.icon} ${team.name} wybiera swoją kartę do Wymuszonej Wymiany (1/2)...`;
      } else {
        const n1 = state.runtime.numbersOrder.indexOf(act.firstTileId) + 1;
        msg = isActor
          ? `🔄 WYMUSZONA WYMIANA (2/2) — Wybrano #${n1}. Teraz kliknij niezablokowaną kartę RYWALI!`
          : `🔄 ${team.icon} ${team.name} wybrało #${n1} — teraz wybiera kartę rywali (2/2)...`;
      }
    }

    banner.style.setProperty("--tc", team.color || "#fbbf24");
    banner.className = `captain-num-action-banner glass-panel ${kindCls} ${isActor ? "is-actor" : "is-observer"}`;
    banner.innerHTML = `
      <span class="cna-text">${esc(msg)}</span>
      ${isHost ? `<button type="button" class="btn btn-xs btn-ghost host-only" id="btn-cancel-captain-num-action" title="Awaryjnie anuluj akcję i zwróć koło drużynie">✕ Anuluj i zwróć koło</button>` : ""}
    `;
  }

  function renderNumbersGame(flashSwapIds = []) {
    renderNumbersActionBanner();
    renderCaptainNumbersActionBanner();
    renderSecretPeekBanner();
    $("#numbers-title").textContent = `🎲 ${state.config.numbersGame.title || "NUMERKI"}`;
    const phase = state.runtime.numbersPhase || "draft";
    const limit = Math.max(1, Number(state.config.numbersGame.picksPerTeam || 4));
    const inLimit = $("#input-num-picks-limit");
    if (inLimit && document.activeElement !== inLimit) inLimit.value = limit;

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

    const peekBtn = $("#btn-numbers-peek");
    if (peekBtn) {
      peekBtn.textContent = state.runtime.numbersPeek ? "🙈 Ukryj Podgląd" : "👁️ Podgląd Hosta";
      peekBtn.classList.toggle("btn-warning", Boolean(state.runtime.numbersPeek));
      peekBtn.classList.toggle("btn-secondary", !state.runtime.numbersPeek);
    }

    const claims = state.runtime.numbersClaims || {};
    const c0 = Object.values(claims).filter((v) => v === 0).length;
    const c1 = Object.values(claims).filter((v) => v === 1).length;
    const revCount = Object.keys(state.runtime.numbersRevealed || {}).length;

    $("#numbers-counts").innerHTML = `
      <span class="bingo-stat-pill" style="border-color:${esc(t0.color)};color:${esc(t0.color)}">${esc(t0.icon)} ${esc(t0.name)}: ${c0}/${limit}</span>
      <span class="bingo-stat-pill" style="border-color:${esc(t1.color)};color:${esc(t1.color)}">${esc(t1.icon)} ${esc(t1.name)}: ${c1}/${limit}</span>
      <span class="bingo-stat-pill">🔓 ${revCount} / ${state.config.numbersGame.tiles.length}</span>
    `;

    const extraQ = Array.isArray(state.runtime.numbersExtraPickQueue) ? state.runtime.numbersExtraPickQueue : [];
    const hasExtraPickPending = extraQ.length > 0 && getUnclaimedUnrevealedNumberIds().length > 0;
    const extraTeam = hasExtraPickPending ? state.config.teams[extraQ[0]] || state.config.teams[0] : null;
    const tips = {
      draft: `✋ Wybierzcie po ${limit} numerków — teraz wybiera: ${state.config.teams[state.runtime.numbersTurnIdx].icon} ${state.config.teams[state.runtime.numbersTurnIdx].name}`,
      trade:
        numbersTradeFirstId !== null
          ? `🤝 Wybrano #${state.runtime.numbersOrder.indexOf(numbersTradeFirstId) + 1} — kliknij DRUGĄ kartę, aby zamienić właścicieli!`
          : `🤝 Stół Targowania — wymiany, blefy, tajny podgląd dla 1 drużyny i odsłanianie!`,
      reveal: `🔓 Pełna plansza — kliknij dowolną kartę, aby ją odsłonić i naliczyć punkty!`
    };
    const tipEl = $("#numbers-phase-tip");
    if (tipEl) {
      tipEl.classList.toggle("is-extra-pick", hasExtraPickPending);
      tipEl.textContent = hasExtraPickPending
        ? `🎲 EXTRA RUCH dla ${extraTeam.icon} ${extraTeam.name}! Wybierają dodatkowy wolny numer z planszy!${extraQ.length > 1 ? ` (kolejka: ${extraQ.length})` : ""}`
        : tips[phase];
    }

    const tileMap = new Map(state.config.numbersGame.tiles.map((t) => [t.id, t]));
    const validOrder = state.runtime.numbersOrder.filter((id) => tileMap.has(id));
    for (const t of state.config.numbersGame.tiles) {
      if (!validOrder.includes(t.id)) validOrder.push(t.id);
    }
    state.runtime.numbersOrder = validOrder;

    const isTradeTable = phase === "trade";
    $("#numbers-grid").classList.toggle("hidden", isTradeTable);
    $("#numbers-trade-table").classList.toggle("hidden", !isTradeTable);

    const isHost = window.TurniejNet?.isHost();
    const isCap = Boolean(!isHost && window.TurniejNet?.isCaptain());
    const myTeamIdx = isCap ? Number(window.TurniejNet?.getMySlot()?.teamIdx ?? -1) : -1;
    const capNumAct = isTradeTable ? state.runtime.captainNumbersAction : null;
    const isCapPickingHere = Boolean(capNumAct && isCap && myTeamIdx === Number(capNumAct.teamIdx));
    renderNumbersTradeTopupBar(isTradeTable && isHost);
    const myPeeks = !isHost ? (window.TurniejNet?.getSecretPeeksForMe() || []) : [];
    const hostPeeksByTeam = isHost ? (window.TurniejNet?.getHostSecretPeeks() || { 0: [], 1: [] }) : { 0: [], 1: [] };

    const getHostPeekTags = (tileId) => {
      const tags = [];
      if ((hostPeeksByTeam[0] || []).some((x) => x.tileId === tileId)) tags.push(`👁️${t0.icon}`);
      if ((hostPeeksByTeam[1] || []).some((x) => x.tileId === tileId)) tags.push(`👁️${t1.icon}`);
      return tags.join(" ");
    };

    if (isTradeTable) {
      for (let tIdx = 0; tIdx < 2; tIdx++) {
        const team = state.config.teams[tIdx];
        const panel = $(`#trade-panel-${tIdx}`);
        panel.style.setProperty("--tc", team.color);
        const ownedIds = validOrder.filter((id) => claims[id] === tIdx);

        const cardsHtml = ownedIds
          .map((tileId) => {
            const tile = tileMap.get(tileId);
            const visualIdx = validOrder.indexOf(tileId);
            const isRev = Boolean(state.runtime.numbersRevealed[tileId]);
            const isTradeSel = numbersTradeFirstId === tileId || numbersActionMode?.firstTileId === tileId;
            const isFlash = flashSwapIds.includes(tileId);
            const isJustRev = lastRevealedNumTileId === tileId;
            const sug = getSuggestionMeta("numbers", tileId);
            const myPeek = myPeeks.find((x) => x.tileId === tileId);
            const hostPeekTag = getHostPeekTags(tileId);
            const isLocked = Array.isArray(state.runtime.numbersLockedTileIds) && state.runtime.numbersLockedTileIds.includes(tileId);
            const pickPulse = numbersActionMode && !isRev ? "pick-target-pulse" : "";
            let capPickCls = "";
            if (capNumAct && (isCapPickingHere || isHost)) {
              const peeksRef = isHost ? hostPeeksByTeam[Number(capNumAct.teamIdx)] || [] : myPeeks;
              if (capNumAct.firstTileId === tileId) {
                capPickCls = "captain-pick-selected";
              } else if (isValidCaptainNumbersPick(capNumAct, tileId, peeksRef).ok) {
                capPickCls = "captain-pick-target";
              } else {
                capPickCls = "captain-pick-disabled";
              }
            }

            return `
              <div class="trade-card-wrap">
                <div class="num-tile ${isRev ? "revealed" : ""} ${isJustRev ? "just-revealed" : ""} ${isLocked ? "is-card-locked" : ""} ${pickPulse} ${capPickCls} claimed-team${tIdx} ${isTradeSel ? "trade-selected" : ""} ${isFlash ? "swap-flash" : ""}" data-num-tile="${tileId}">
                  <div class="num-face num-front ${sug.cls}">
                    ${sug.badges}
                    <div class="num-front-number">${visualIdx + 1}</div>
                    ${isLocked ? `<span class="num-lock-pill">🔒 ZABLOKOWANA</span>` : ""}
                    ${
                      myPeek
                        ? `<div class="num-peek-hint" style="color:#a7f3d0">🕵️ ${esc(myPeek.icon)} ${esc(myPeek.label)}</div>`
                        : state.runtime.numbersPeek && isHost
                        ? `<div class="num-peek-hint">🔒 ${esc(tile.icon)} ${esc(tile.label)}</div>${hostPeekTag ? `<div class="num-peek-hint" style="color:#c4b5fd">${esc(hostPeekTag)}</div>` : ""}`
                        : hostPeekTag
                        ? `<div class="num-peek-hint" style="color:#c4b5fd">${esc(hostPeekTag)}</div>`
                        : `<span class="num-owner-pill" style="--tc:${esc(team.color)}">${esc(team.icon)} ${esc(team.name)}</span>`
                    }
                  </div>
                  <div class="num-face num-back type-${esc(tile.type || "points")} ${isJackpotNumberTile(tile) ? "is-jackpot" : ""}">
                    <span class="num-picker-tag" style="color:${esc(team.color)}">${esc(team.icon)} ${esc(team.name)}</span>
                    <div class="num-back-ico">${esc(tile.icon || "🎁")}</div>
                    <div class="num-back-label">${esc(tile.label)}</div>
                    <div class="num-back-desc">${esc(tile.desc || "")}</div>
                  </div>
                </div>
                ${
                  isHost && !isRev
                    ? `<div class="trade-card-tools">
                        <button class="btn btn-xs btn-secondary ${(hostPeeksByTeam[0] || []).some((x) => x.tileId === tileId) ? "is-peek-active" : ""}" data-secret-peek="0:${tileId}" title="Kliknij, aby włączyć / odklikać tajny podgląd dla ${esc(t0.name)}">👁️${esc(t0.icon)}</button>
                        <button class="btn btn-xs btn-secondary ${(hostPeeksByTeam[1] || []).some((x) => x.tileId === tileId) ? "is-peek-active" : ""}" data-secret-peek="1:${tileId}" title="Kliknij, aby włączyć / odklikać tajny podgląd dla ${esc(t1.name)}">👁️${esc(t1.icon)}</button>
                        ${isLocked ? `<button class="btn btn-xs btn-warning" data-unlock-num-tile="${tileId}" title="Odblokuj kartę">🔓🔒</button>` : ""}
                        <button class="btn btn-xs btn-gold" data-trade-reveal="${tileId}" title="Odsłoń publicznie i nalicz punkty!">🔓</button>
                      </div>`
                    : ""
                }
              </div>
            `;
          })
          .join("");

        panel.innerHTML = `
          <div class="trade-panel-head">
            <h3 style="color:${esc(team.color)};font-size:1.3rem">${esc(team.icon)} Karty ${esc(team.name)}</h3>
            <span class="bingo-stat-pill">${ownedIds.length} kart</span>
          </div>
          <div class="trade-cards-grid">
            ${cardsHtml || '<p class="muted">Brak wybranych kart — wybierz w fazie „1. Wybieranie”.</p>'}
          </div>
        `;
      }
    } else {
      $("#numbers-grid").innerHTML = validOrder
        .map((tileId, visualIdx) => {
          const tile = tileMap.get(tileId);
          const ownerIdx = claims[tileId];
          const hasOwner = ownerIdx === 0 || ownerIdx === 1;
          const ownerTeam = hasOwner ? state.config.teams[ownerIdx] : null;
          const isRev = Boolean(state.runtime.numbersRevealed[tileId]);
          const isJustRev = lastRevealedNumTileId === tileId;
          const isFlash = flashSwapIds.includes(tileId);
          const isLocked = Array.isArray(state.runtime.numbersLockedTileIds) && state.runtime.numbersLockedTileIds.includes(tileId);
          const myPeek = myPeeks.find((x) => x.tileId === tileId);
          const hostPeekTag = getHostPeekTags(tileId);
          const pickPulse = (numbersActionMode && !isRev) || (hasExtraPickPending && !isRev && !hasOwner) ? "pick-target-pulse" : "";
          const sug = getSuggestionMeta("numbers", tileId);

          return `
            <div class="num-tile ${isRev ? "revealed" : ""} ${isJustRev ? "just-revealed" : ""} ${isLocked ? "is-card-locked" : ""} ${pickPulse} ${hasOwner ? `claimed-team${ownerIdx}` : ""} ${isFlash ? "swap-flash" : ""}" data-num-tile="${tileId}">
              <div class="num-face num-front ${sug.cls}">
                ${sug.badges}
                <div class="num-front-number">${visualIdx + 1}</div>
                ${isLocked ? `<span class="num-lock-pill">🔒 ZABLOKOWANA</span>` : ""}
                ${
                  myPeek
                    ? `<div class="num-peek-hint" style="color:#a7f3d0">🕵️ ${esc(myPeek.icon)} ${esc(myPeek.label)}</div>`
                    : ownerTeam
                    ? `<span class="num-owner-pill" style="--tc:${esc(ownerTeam.color)}">${esc(ownerTeam.icon)} ${esc(ownerTeam.name)}</span>`
                    : `<span class="muted" style="font-size:0.72rem">${hasExtraPickPending ? "🎲 Dobierz!" : "Wolne"}</span>`
                }
                ${state.runtime.numbersPeek && isHost ? `<div class="num-peek-hint">🔒 ${esc(tile.icon)} ${esc(tile.label)}</div>` : hostPeekTag ? `<div class="num-peek-hint" style="color:#c4b5fd">${esc(hostPeekTag)}</div>` : ""}
              </div>
              <div class="num-face num-back type-${esc(tile.type || "points")} ${isJackpotNumberTile(tile) ? "is-jackpot" : ""}">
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
    lastRevealedNumTileId = null;
  }

  function renderNumbersTradeTopupBar(visible) {
    const bar = $("#numbers-trade-topup-bar");
    if (!bar) return;
    if (!visible) {
      bar.classList.add("hidden");
      return;
    }
    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];
    const fromIdx = numbersTradeTopup.fromIdx === 1 ? 1 : 0;
    const toIdx = fromIdx === 0 ? 1 : 0;
    const fromTeam = state.config.teams[fromIdx];
    const toTeam = state.config.teams[toIdx];
    const amt = Math.max(0, Math.round(Number(numbersTradeTopup.amount || 0)));
    numbersTradeTopup.amount = amt;

    bar.classList.remove("hidden");
    bar.innerHTML = `
      <div class="trade-topup-main">
        <span class="trade-topup-title">💵 Dopłata w targu:</span>
        <div class="trade-topup-dir-group">
          <button type="button" class="btn btn-xs ${fromIdx === 0 ? "btn-primary" : "btn-secondary"}" data-trade-topup-dir="0" style="${fromIdx === 0 ? `border-color:${esc(t0.color)}` : ""}">
            ${esc(t0.icon)} ${esc(t0.name)} ➔ ${esc(t1.icon)} ${esc(t1.name)}
          </button>
          <button type="button" class="btn btn-xs ${fromIdx === 1 ? "btn-primary" : "btn-secondary"}" data-trade-topup-dir="1" style="${fromIdx === 1 ? `border-color:${esc(t1.color)}` : ""}">
            ${esc(t1.icon)} ${esc(t1.name)} ➔ ${esc(t0.icon)} ${esc(t0.name)}
          </button>
        </div>
        <div class="trade-topup-presets">
          ${[0, 25, 50, 75, 100, 150]
            .map(
              (v) =>
                `<button type="button" class="btn btn-xs ${amt === v ? "btn-gold" : "btn-secondary"}" data-trade-topup-val="${v}">${v === 0 ? "0 (brak)" : `${v} pkt`}</button>`
            )
            .join("")}
          <input class="input trade-topup-input" type="number" id="input-trade-topup-amt" min="0" step="5" value="${amt}" title="Własna kwota dopłaty (PKT)" />
        </div>
        <button type="button" class="btn btn-xs btn-gold" id="btn-trade-topup-now" ${amt <= 0 ? "disabled" : ""} title="Przelej dopłatę od razu bez zamiany kart">
          💸 Przelej teraz
        </button>
      </div>
      <div class="trade-topup-hint ${amt > 0 ? "is-armed" : ""}">
        ${
          amt > 0
            ? `⚡ UZBROJONA DOPŁATA: <strong>${esc(fromTeam.icon)} ${esc(fromTeam.name)} ➔ ${esc(toTeam.icon)} ${esc(toTeam.name)} (+${amt} PKT)</strong> — naliczy się automatycznie przy następnej zamianie kart albo po kliknięciu „Przelej teraz”.`
            : `💡 Ustaw kwotę dopłaty, jeśli jedna drużyna dorzuca punkty do wymiany kart (albo chce odkupić kartę za punkty).`
        }
      </div>
    `;
  }

  function applyNumbersTradeTopup(silentIfZero = false) {
    if (!window.TurniejNet?.isHost()) return 0;
    const amt = Math.max(0, Math.round(Number(numbersTradeTopup.amount || 0)));
    if (amt <= 0) {
      if (!silentIfZero) toast("Wpisz kwotę dopłaty większą niż 0!", "#ef4444");
      return 0;
    }
    const fromIdx = numbersTradeTopup.fromIdx === 1 ? 1 : 0;
    const toIdx = fromIdx === 0 ? 1 : 0;
    const fromTeam = state.config.teams[fromIdx];
    const toTeam = state.config.teams[toIdx];

    numbersTradeTopup.amount = 0;
    changeTeamScore(fromIdx, -amt, `DOPŁATA W TARGU ➔ ${toTeam.name.toUpperCase()}`, false, "numbers");
    changeTeamScore(toIdx, amt, `DOPŁATA W TARGU OD ${fromTeam.name.toUpperCase()}`, true, "numbers");
    return amt;
  }

  function recordBestNumbersHit(teamIdx, amount, label) {
    const val = Number(amount || 0);
    if (val <= 0 || (teamIdx !== 0 && teamIdx !== 1)) return;
    const ms = ensureMatchStats();
    if (!ms.bestNumbers || val > Number(ms.bestNumbers.amount || 0)) {
      ms.bestNumbers = { teamIdx, amount: val, label: String(label || `+${val} PKT`) };
    }
  }

  function applyNumberTileEffect(tile, teamIdx) {
    const otherIdx = teamIdx === 0 ? 1 : 0;
    const team = state.config.teams[teamIdx];
    const other = state.config.teams[otherIdx];
    const val = Number(tile.value || 0);
    const minFloor = Math.max(0, Number(tile.min || 0));

    switch (tile.type) {
      case "points":
        recordBestNumbersHit(teamIdx, val, `${tile.icon || "💎"} ${tile.label}`);
        changeTeamScore(teamIdx, val, `NUMERKI: ${tile.label}`, true, "numbers");
        if (val >= 150) {
          SoundFX.jackpot();
          confetti.burst(115, [team.color, "#fbbf24"]);
        } else SoundFX.correct();
        break;
      case "pct_gain": {
        const cur = Number(team.score || 0);
        const pct = Math.max(5, Math.min(200, Math.abs(val || 25)));
        const floor = minFloor || Math.max(50, pct * 3);
        const rawGain = cur > 0 ? Math.round((cur * pct) / 100) : floor;
        const gain = Math.max(floor, rawGain);
        recordBestNumbersHit(teamIdx, gain, `${tile.icon || "📈"} ${tile.label} (+${gain})`);
        changeTeamScore(teamIdx, gain, `NUMERKI +${pct}% (+${gain} PKT)!`, true, "numbers");
        if (pct >= 50) {
          SoundFX.jackpot();
          confetti.burst(125, [team.color, "#fbbf24"]);
        } else SoundFX.correct();
        break;
      }
      case "pct_loss": {
        const cur = Number(team.score || 0);
        const pct = Math.max(5, Math.min(95, Math.abs(val || 25)));
        const floor = minFloor || Math.max(50, pct * 3);
        const rawLoss = cur > 0 ? Math.round((cur * pct) / 100) : floor;
        const loss = Math.max(floor, rawLoss);
        const reasonTag = tile.isImpostor ? `IMPOSTOR -${pct}% (-${loss} PKT)!` : `PUŁAPKA -${pct}% (-${loss} PKT)!`;
        changeTeamScore(teamIdx, -loss, reasonTag, true, "numbers");
        SoundFX.trap();
        break;
      }
      case "trap":
      case "impostor":
        changeTeamScore(teamIdx, -Math.abs(val), tile.type === "impostor" ? "IMPOSTOR!" : "PUŁAPKA", true, "numbers");
        SoundFX.trap();
        break;
      case "halve": {
        const cur = Number(team.score || 0);
        const pct = Math.max(10, Math.min(90, Math.abs(val || 50)));
        const floor = minFloor || 120;
        const rawCut = cur > 0 ? Math.round((cur * pct) / 100) : floor;
        const loss = Math.max(floor, rawCut);
        changeTeamScore(teamIdx, -loss, `CIĘCIE -${pct}% (-${loss} PKT)!`, true, "numbers");
        SoundFX.trap();
        break;
      }
      case "steal":
        recordBestNumbersHit(teamIdx, Math.abs(val), `${tile.icon || "🦝"} ${tile.label}`);
        changeTeamScore(otherIdx, -Math.abs(val), "KRADZIEŻ NUMERKI", false, "numbers");
        changeTeamScore(teamIdx, Math.abs(val), `KRADZIEŻ OD ${other.name.toUpperCase()}!`, true, "numbers");
        SoundFX.lifeline();
        confetti.burst(65, [team.color, "#8b5cf6"]);
        break;
      case "pct_steal": {
        const otherCur = Number(other.score || 0);
        const pct = Math.max(5, Math.min(75, Math.abs(val || 25)));
        const floor = minFloor || Math.max(70, pct * 4);
        const amt = Math.max(floor, otherCur > 0 ? Math.round((otherCur * pct) / 100) : floor);
        recordBestNumbersHit(teamIdx, amt, `${tile.icon || "🥷"} Kradzież ${pct}% (+${amt})`);
        changeTeamScore(otherIdx, -amt, `SKRADZIONO ${pct}% (-${amt} PKT)`, false, "numbers");
        changeTeamScore(teamIdx, amt, `KRADZIEŻ ${pct}% OD ${other.name.toUpperCase()} (+${amt} PKT)!`, true, "numbers");
        SoundFX.lifeline();
        confetti.burst(pct >= 30 ? 110 : 75, [team.color, "#8b5cf6", "#fbbf24"]);
        break;
      }
      case "equalize": {
        const oldTeam = Number(team.score || 0);
        const oldOther = Number(other.score || 0);
        const avg = Math.round((oldTeam + oldOther) / 2);
        team.score = avg;
        other.score = avg;
        const deltaTeam = avg - oldTeam;
        const deltaOther = avg - oldOther;
        if (deltaTeam !== 0) recordModePoints("numbers", teamIdx, deltaTeam);
        if (deltaOther !== 0) recordModePoints("numbers", otherIdx, deltaOther);
        if (deltaTeam > 0) recordBestNumbersHit(teamIdx, deltaTeam, `⚖️ Wyrównanie wyników (+${deltaTeam})`);
        if (deltaOther > 0) recordBestNumbersHit(otherIdx, deltaOther, `⚖️ Wyrównanie wyników (+${deltaOther})`);
        saveState();
        renderScoreboardBar();
        if (deltaTeam !== 0) spawnScoreShower(teamIdx, deltaTeam);
        if (deltaOther !== 0) spawnScoreShower(otherIdx, deltaOther);
        renderLobby();
        if (state.runtime.podiumOpen) renderPodiumModal(false);
        SoundFX.lifeline();
        confetti.burst(95, [team.color, other.color, "#38bdf8"]);
        showAnswerRevealSplash({
          tag: "⚖️ WYRÓWNANIE WYNIKÓW!",
          answerText: `${team.icon} ${team.name}: ${avg} PKT  =  ${other.icon} ${other.name}: ${avg} PKT`,
          subText: "Obie drużyny zrównały się na dokładnej średniej!",
          color: "#38bdf8",
          sound: "lifeline"
        });
        announceAll(`⚖️ WYRÓWNANIE! Obie drużyny mają teraz po ${avg} PKT!`, "#38bdf8");
        break;
      }
      case "swap": {
        const oldTeam = Number(team.score || 0);
        const oldOther = Number(other.score || 0);
        team.score = oldOther;
        other.score = oldTeam;
        const deltaTeam = team.score - oldTeam;
        const deltaOther = other.score - oldOther;
        if (deltaTeam !== 0) recordModePoints("numbers", teamIdx, deltaTeam);
        if (deltaOther !== 0) recordModePoints("numbers", otherIdx, deltaOther);
        if (deltaTeam > 0) recordBestNumbersHit(teamIdx, deltaTeam, `🔄 Zamiana wyników (+${deltaTeam})`);
        if (deltaOther > 0) recordBestNumbersHit(otherIdx, deltaOther, `🔄 Zamiana wyników (+${deltaOther})`);
        saveState();
        renderScoreboardBar();
        if (deltaTeam !== 0) spawnScoreShower(teamIdx, deltaTeam);
        if (deltaOther !== 0) spawnScoreShower(otherIdx, deltaOther);
        renderLobby();
        if (state.runtime.podiumOpen) renderPodiumModal(false);
        SoundFX.lifeline();
        confetti.burst(95, [team.color, other.color, "#fbbf24"]);
        const swapMsg =
          oldTeam === oldOther
            ? `🔄 ZAMIANA PUNKTÓW! Remis (${team.score} = ${other.score}) — wynik bez zmian!`
            : `🔄 ZAMIANA PUNKTÓW! ${team.icon} ${team.name}: ${team.score} ⇄ ${other.icon} ${other.name}: ${other.score}`;
        showAnswerRevealSplash({
          tag: "🔄 ZAMIANA PUNKTÓW!",
          answerText: `${team.icon} ${team.name}: ${team.score} PKT  ⇄  ${other.icon} ${other.name}: ${other.score} PKT`,
          subText: oldTeam === oldOther ? "Remis — identyczne wyniki!" : "Drużyny zamieniły się CAŁYMI wynikami!",
          color: "#8b5cf6",
          sound: "lifeline"
        });
        announceAll(swapMsg, "#8b5cf6");
        break;
      }
      case "double": {
        const cur = Number(team.score || 0);
        const floor = minFloor || 150;
        const gain = cur > 0 ? Math.max(floor, cur) : floor;
        recordBestNumbersHit(teamIdx, gain, `⚡ Mnożnik x2 (+${gain})`);
        changeTeamScore(teamIdx, gain, `MNOŻNIK x2 (+${gain} PKT)!`, true, "numbers");
        SoundFX.jackpot();
        confetti.burst(130, [team.color, "#fbbf24"]);
        break;
      }
      case "gift":
        recordBestNumbersHit(otherIdx, Math.abs(val), `🎁 Prezent (+${Math.abs(val)})`);
        changeTeamScore(otherIdx, Math.abs(val), `PREZENT OD ${team.name.toUpperCase()}!`, true, "numbers");
        SoundFX.wrong();
        break;
      case "pct_gift": {
        const base = Math.max(Number(team.score || 0), Number(other.score || 0));
        const pct = Math.max(5, Math.min(75, Math.abs(val || 20)));
        const floor = minFloor || Math.max(70, pct * 4);
        const amt = Math.max(floor, base > 0 ? Math.round((base * pct) / 100) : floor);
        recordBestNumbersHit(otherIdx, amt, `🎁 Prezent +${pct}% (+${amt})`);
        changeTeamScore(otherIdx, amt, `PREZENT +${pct}% OD ${team.name.toUpperCase()} (+${amt} PKT)!`, true, "numbers");
        SoundFX.wrong();
        break;
      }
      case "pct_extra": {
        const cur = Number(team.score || 0);
        const pct = Math.max(5, Math.min(100, Math.abs(val || 20)));
        const floor = minFloor || Math.max(60, pct * 3);
        const gain = Math.max(floor, cur > 0 ? Math.round((cur * pct) / 100) : floor);
        recordBestNumbersHit(teamIdx, gain, `🎲 Extra Ruch +${pct}% (+${gain})`);
        changeTeamScore(teamIdx, gain, `EXTRA RUCH +${pct}% (+${gain} PKT)!`, true, "numbers");
        SoundFX.jackpot();
        confetti.burst(95, [team.color, "#fbbf24"]);
        const freeLeft = getUnclaimedUnrevealedNumberIds().length;
        if (freeLeft > 0) {
          if (!Array.isArray(state.runtime.numbersExtraPickQueue)) state.runtime.numbersExtraPickQueue = [];
          state.runtime.numbersExtraPickQueue.push(teamIdx);
          if (state.runtime.numbersPhase === "trade") {
            state.runtime.numbersExtraPickReturnToTrade = true;
          }
          announceAll(
            `🎲 EXTRA RUCH! ${team.icon} ${team.name} zgarnia +${pct}% (+${gain} PKT) i dobiera dodatkowy numer z planszy!`,
            "#fbbf24",
            "jackpot"
          );
        } else {
          announceAll(`🎲 ${team.icon} ${team.name} zgarnia +${pct}% (+${gain} PKT, brak wolnych kart na Extra Ruch)!`, team.color, "correct");
        }
        break;
      }
      case "extra": {
        recordBestNumbersHit(teamIdx, val, `🎲 Extra Ruch (+${val})`);
        changeTeamScore(teamIdx, val, "EXTRA RUCH!", true, "numbers");
        SoundFX.jackpot();
        confetti.burst(85, [team.color, "#fbbf24"]);
        const freeLeft = getUnclaimedUnrevealedNumberIds().length;
        if (freeLeft > 0) {
          if (!Array.isArray(state.runtime.numbersExtraPickQueue)) state.runtime.numbersExtraPickQueue = [];
          state.runtime.numbersExtraPickQueue.push(teamIdx);
          if (state.runtime.numbersPhase === "trade") {
            state.runtime.numbersExtraPickReturnToTrade = true;
          }
          announceAll(
            `🎲 EXTRA RUCH! ${team.icon} ${team.name} zgarnia +${val} PKT i dobiera dodatkowy numer z planszy!`,
            "#fbbf24",
            "jackpot"
          );
        } else {
          announceAll(`🎲 ${team.icon} ${team.name} zgarnia +${val} PKT (brak wolnych kart na Extra Ruch)!`, team.color, "correct");
        }
        break;
      }
      default:
        SoundFX.click();
        announceAll(`💨 ${team.icon} ${team.name} — Pusto (0 pkt)`, "#94a3b8", "click");
        break;
    }
  }

  function handleNumberTileClick(tileId) {
    if (numbersIsShuffling) return;

    // Kapitan: podczas aktywnego koła w Numerkach SAM klika kartę docelową! W przeciwnym razie wysyła sugestię.
    if (!window.TurniejNet?.isHost()) {
      if (window.TurniejNet?.isCaptain()) {
        const act = state.runtime.captainNumbersAction;
        const myTeamIdx = Number(window.TurniejNet.getMySlot()?.teamIdx ?? -1);
        if (act && state.runtime.numbersPhase === "trade" && Number(act.teamIdx) === myTeamIdx) {
          const myPeeks = window.TurniejNet.getSecretPeeksForMe() || [];
          const check = isValidCaptainNumbersPick(act, tileId, myPeeks);
          if (!check.ok) {
            SoundFX.wrong();
            toast(check.reason, "#fbbf24");
            return;
          }
          window.TurniejNet.sendCaptainNumbersPick(tileId);
          return;
        }
        const ctrlIdx = Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0);
        if (myTeamIdx !== ctrlIdx) {
          SoundFX.wrong();
          toast("⏳ Tura drugiej drużyny — poczekaj na swoją kolej (Tab)!", "#fbbf24");
          return;
        }
        const visualNum = state.runtime.numbersOrder.indexOf(tileId) + 1;
        window.TurniejNet.sendCaptainSuggestion("numbers", String(tileId), `Numerek #${visualNum}`);
      }
      return;
    }

    const phase = state.runtime.numbersPhase || "draft";
    const isRev = Boolean(state.runtime.numbersRevealed[tileId]);

    // Host fallback / override gdy aktywna jest akcja koła Kapitana na Stole Targowania
    if (state.runtime.captainNumbersAction && phase === "trade") {
      executeCaptainNumbersPick(Number(state.runtime.captainNumbersAction.teamIdx), null, tileId);
      return;
    }

    // INTERAKTYWNY WYBÓR KARTY DLA KÓŁ RATUNKOWYCH (BLOKADA / TAJNY PODGLĄD / WYMUSZONA WYMIANA)
    if (numbersActionMode) {
      if (isRev) return toast("Wybierz ZAKRYTĄ kartę!", "#ef4444");
      const mode = numbersActionMode;
      const team = state.config.teams[mode.teamIdx];
      const visNum = state.runtime.numbersOrder.indexOf(tileId) + 1;

      if (mode.kind === "lock") {
        const owner = state.runtime.numbersClaims[tileId];
        if (owner !== mode.teamIdx) {
          return toast(`Wybierz kartę należącą do ${team.name}!`, "#ef4444");
        }
        if (!Array.isArray(state.runtime.numbersLockedTileIds)) state.runtime.numbersLockedTileIds = [];
        const existingIdx = state.runtime.numbersLockedTileIds.indexOf(tileId);
        if (existingIdx >= 0) {
          state.runtime.numbersLockedTileIds.splice(existingIdx, 1);
          announceAll(`🔓 Odblokowano kartę #${visNum} (${team.name})!`, "#10b981", "click");
        } else {
          state.runtime.numbersLockedTileIds.push(tileId);
          announceAll(`🔒 Karta #${visNum} (${team.icon} ${team.name}) została ZABLOKOWANA!`, "#fbbf24", "lifeline");
        }
        numbersActionMode = null;
        SoundFX.lifeline();
        saveState();
        renderNumbersGame([tileId]);
        return;
      }

      if (mode.kind === "secret-peek") {
        const tile = state.config.numbersGame.tiles.find((t) => t.id === tileId);
        if (tile) {
          const curPeeks = (window.TurniejNet?.getHostSecretPeeks() || { 0: [], 1: [] })[mode.teamIdx] || [];
          if (curPeeks.some((x) => x.tileId === tileId)) {
            window.TurniejNet?.hostRemoveSecretPeekTile(mode.teamIdx, tileId);
            toast(`🙈 Cofnięto tajny podgląd karty #${visNum} dla ${team.name}!`, "#94a3b8");
          } else {
            window.TurniejNet?.hostSecretPeekTile(mode.teamIdx, tileId, visNum, tile);
            toast(`👁️ Karta #${visNum} widoczna na stałe TAJNIE dla ${team.name}!`, team.color);
          }
        }
        numbersActionMode = null;
        renderNumbersGame([tileId]);
        return;
      }

      if (mode.kind === "force-swap") {
        if (Array.isArray(state.runtime.numbersLockedTileIds) && state.runtime.numbersLockedTileIds.includes(tileId)) {
          SoundFX.wrong();
          return toast("🔒 Ta karta jest ZABLOKOWANA — wybierz inną!", "#ef4444");
        }
        if (mode.firstTileId === null) {
          mode.firstTileId = tileId;
          SoundFX.click();
          renderNumbersGame();
          return;
        }
        if (mode.firstTileId === tileId) {
          mode.firstTileId = null;
          SoundFX.click();
          renderNumbersGame();
          return;
        }
        const idA = mode.firstTileId;
        const idB = tileId;
        const ownerA = state.runtime.numbersClaims[idA];
        const ownerB = state.runtime.numbersClaims[idB];
        if (ownerB === undefined) delete state.runtime.numbersClaims[idA];
        else state.runtime.numbersClaims[idA] = ownerB;
        if (ownerA === undefined) delete state.runtime.numbersClaims[idB];
        else state.runtime.numbersClaims[idB] = ownerA;
        const numA = state.runtime.numbersOrder.indexOf(idA) + 1;
        const numB = state.runtime.numbersOrder.indexOf(idB) + 1;
        numbersActionMode = null;
        SoundFX.swap();
        announceAll(`🔄 Wymuszona wymiana: #${numA} ⇄ #${numB}!`, "#fbbf24", "swap");
        saveState();
        renderNumbersGame([idA, idB]);
        return;
      }
    }

    // OBSŁUGA AKTYWNEGO EXTRA RUCHU NA PEŁNEJ PLANSZY (przypisz wolną kartę drużynie z kolejki i natychmiast ją odsłoń!)
    if (
      phase !== "trade" &&
      !isRev &&
      state.runtime.numbersClaims[tileId] === undefined &&
      Array.isArray(state.runtime.numbersExtraPickQueue) &&
      state.runtime.numbersExtraPickQueue.length > 0
    ) {
      const tile = state.config.numbersGame.tiles.find((t) => t.id === tileId);
      if (!tile) return;
      const extraTeamIdx = state.runtime.numbersExtraPickQueue.shift();
      state.runtime.numbersClaims[tileId] = extraTeamIdx;
      state.runtime.numbersRevealed[tileId] = true;
      if (numbersTradeFirstId === tileId) numbersTradeFirstId = null;
      if (state.runtime.captainNumbersAction?.firstTileId === tileId) {
        state.runtime.captainNumbersAction.firstTileId = null;
      }
      if (Array.isArray(state.runtime.numbersLockedTileIds)) {
        state.runtime.numbersLockedTileIds = state.runtime.numbersLockedTileIds.filter((id) => id !== tileId);
      }
      lastRevealedNumTileId = tileId;
      SoundFX.flip();
      applyNumberTileEffect(tile, extraTeamIdx);
      window.TurniejNet?.hostRemoveSecretPeekTile(0, tileId);
      window.TurniejNet?.hostRemoveSecretPeekTile(1, tileId);
      saveState();
      renderNumbersGame([tileId]);
      return;
    }

    if (phase === "draft") {
      if (isRev) return;
      const limit = Math.max(1, Number(state.config.numbersGame.picksPerTeam || 4));
      const curOwner = state.runtime.numbersClaims[tileId];
      if (curOwner === 0 || curOwner === 1) {
        delete state.runtime.numbersClaims[tileId];
        SoundFX.click();
      } else {
        const claims = state.runtime.numbersClaims;
        let activeTeam = state.runtime.numbersTurnIdx;
        const cActive = Object.values(claims).filter((v) => v === activeTeam).length;
        const cOther = Object.values(claims).filter((v) => v === 1 - activeTeam).length;

        if (cActive >= limit && cOther < limit) {
          activeTeam = 1 - activeTeam;
        } else if (cActive >= limit && cOther >= limit) {
          toast(`Obie drużyny wybrały już po ${limit} kart — przechodzimy do Stołu Targowania!`, "#fbbf24");
          state.runtime.numbersPhase = "trade";
          saveState();
          renderNumbersGame();
          renderPlayersDocks();
          return;
        }

        state.runtime.numbersClaims[tileId] = activeTeam;
        const newC0 = Object.values(state.runtime.numbersClaims).filter((v) => v === 0).length;
        const newC1 = Object.values(state.runtime.numbersClaims).filter((v) => v === 1).length;
        SoundFX.bid();

        if (newC0 >= limit && newC1 >= limit) {
          state.runtime.numbersPhase = "trade";
          toast(`🤝 Obie drużyny dobrały po ${limit} kart — otwieram Stół Targowania!`, "#fbbf24");
          SoundFX.spotlight();
          renderPlayersDocks();
        } else {
          const next = activeTeam === 0 ? 1 : 0;
          const nextTurn = (next === 0 ? newC0 : newC1) < limit ? next : activeTeam;
          state.runtime.numbersTurnIdx = nextTurn;
          activeControlTeamIdx = nextTurn;
          state.runtime.activeControlTeamIdx = nextTurn;
          renderScoreboardBar();
          renderPlayersDocks();
        }
      }
      saveState();
      renderNumbersGame();
    } else if (phase === "trade") {
      if (isRev) return toast("Nie można wymienić odsłoniętej karty!", "#ef4444");
      if (Array.isArray(state.runtime.numbersLockedTileIds) && state.runtime.numbersLockedTileIds.includes(tileId)) {
        SoundFX.wrong();
        return toast("🔒 Ta karta jest ZABLOKOWANA kołem ratunkowym!", "#fbbf24");
      }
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
        if (ownerA === ownerB) {
          numbersTradeFirstId = null;
          SoundFX.wrong();
          renderNumbersGame();
          return toast("🤝 Wybierz karty DWÓCH RÓŻNYCH drużyn, aby wykonać zamianę!", "#fbbf24");
        }
        if (ownerB === undefined) delete state.runtime.numbersClaims[firstId];
        else state.runtime.numbersClaims[firstId] = ownerB;
        if (ownerA === undefined) delete state.runtime.numbersClaims[tileId];
        else state.runtime.numbersClaims[tileId] = ownerA;
        const numA = state.runtime.numbersOrder.indexOf(firstId) + 1;
        const numB = state.runtime.numbersOrder.indexOf(tileId) + 1;
        numbersTradeFirstId = null;
        SoundFX.swap();
        const topupFromIdx = numbersTradeTopup.fromIdx === 1 ? 1 : 0;
        const topupToIdx = topupFromIdx === 0 ? 1 : 0;
        const paidAmt = applyNumbersTradeTopup(true);
        if (paidAmt > 0) {
          const ft = state.config.teams[topupFromIdx];
          const tt = state.config.teams[topupToIdx];
          announceAll(`🤝 Zamieniono #${numA} ⇄ #${numB} + dopłata ${paidAmt} PKT (${ft.name} ➔ ${tt.name})!`, "#fbbf24", "swap");
        } else {
          announceAll(`🤝 Zamieniono karty #${numA} ⇄ #${numB}!`, "#fbbf24", "swap");
        }
        saveState();
        renderNumbersGame([firstId, tileId]);
      }
    } else if (phase === "reveal") {
      if (isRev) return;
      const tile = state.config.numbersGame.tiles.find((t) => t.id === tileId);
      if (!tile) return;
      state.runtime.numbersRevealed[tileId] = true;
      if (numbersTradeFirstId === tileId) numbersTradeFirstId = null;
      if (state.runtime.captainNumbersAction?.firstTileId === tileId) {
        state.runtime.captainNumbersAction.firstTileId = null;
      }
      if (Array.isArray(state.runtime.numbersLockedTileIds)) {
        state.runtime.numbersLockedTileIds = state.runtime.numbersLockedTileIds.filter((id) => id !== tileId);
      }
      lastRevealedNumTileId = tileId;
      SoundFX.flip();
      const ownerIdx = state.runtime.numbersClaims[tileId];
      if (ownerIdx === 0 || ownerIdx === 1) applyNumberTileEffect(tile, ownerIdx);
      else announceAll(`🔓 Wolne pole: ${tile.icon} ${tile.label}`, "#94a3b8", "click");
      window.TurniejNet?.hostRemoveSecretPeekTile(0, tileId);
      window.TurniejNet?.hostRemoveSecretPeekTile(1, tileId);
      saveState();
      renderNumbersGame();
    }
  }

  async function animateNumbersShuffle() {
    if (numbersIsShuffling || !window.TurniejNet?.isHost()) return;
    numbersIsShuffling = true;
    numbersTradeFirstId = null;
    numbersActionMode = null;
    numbersTradeTopup = { fromIdx: 0, amount: 0 };

    state.runtime.numbersRevealed = {};
    state.runtime.numbersClaims = {};
    state.runtime.numbersLockedTileIds = [];
    state.runtime.numbersExtraPickQueue = [];
    state.runtime.numbersExtraPickReturnToTrade = false;
    state.runtime.captainNumbersAction = null;
    state.runtime.numbersTurnIdx = 0;
    state.runtime.numbersPhase = "draft";
    renderPlayersDocks();
    window.TurniejNet?.hostClearSecretPeek();
    window.TurniejNet?.clearSuggestions();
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
    const isDiscordMode = Boolean(net?.isDiscordVoiceMode?.());
    const discordChk = $("#chk-discord-voice-mode");
    if (discordChk) discordChk.checked = isDiscordMode;

    if (netModalTab === "host") {
      const active = net.isRoomActive() && net.isHost();
      const code = net.getRoomCode();
      const inviteUrl = net.getInviteUrl();
      const peers = net.getConnectedPeers();

      body.innerHTML = `
        <div class="ed-section">
          <h3>👑 Pokój Gospodarza</h3>
          ${
            isDiscordMode
              ? `<div style="margin-bottom:10px"><span class="discord-voice-badge">🎙️ Tryb Discord: podświetlenie głosu aktywne, bez przesyłania dźwięku (0 echa)</span></div>`
              : ""
          }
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
              <button class="btn btn-sm ${net.isMicEnabled() ? "btn-success" : "btn-secondary"}" id="btn-net-mic" title="${esc(getMicButtonTooltip("Mikrofon"))}">🎙️ ${net.isMicEnabled() ? "Mikrofon WŁ." : "Mikrofon"}</button>
              <button class="btn btn-sm btn-primary" id="btn-net-av">🎥+🎙️ Razem</button>
              <button class="btn btn-sm ${!isDiscordMode && net.isRemoteAudioOn() ? "btn-success" : "btn-ghost"}" id="btn-net-remote-audio" ${isDiscordMode ? "disabled" : ""} title="${isDiscordMode ? "Wyłączone w Trybie Discord (dźwięk idzie przez Discord bez echa)" : "Odtwarzaj głos graczy przez stronę"}">🔊 Głos graczy: ${isDiscordMode ? "DISCORD" : net.isRemoteAudioOn() ? "WŁ." : "WYŁ."}</button>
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

  // -------------------- PŁYWAJĄCE NARZĘDZIA LOSOWOŚCI 3D (PONAD PYTANIEM, BEZ ZASŁANIANIA!) --------------------
  function getToolsState() {
    if (!state.runtime.toolsState) {
      state.runtime.toolsState = {
        open: false,
        dockLeft: false,
        tab: "coin",
        coinText: "RZUĆ!",
        coinSide: "orzel",
        coinFlipId: 0,
        diceText: "🎲",
        diceRollId: 0,
        numText: "?",
        wheelItems: ["⚡ Team 1", "🔥 Team 2", "🎯 Powtórz", "⭐ Bonus"],
        wheelText: "Zakręć kołem!",
        wheelAngle: 0,
        wheelSpinId: 0,
        cardRank: "🃏",
        cardSuit: "",
        cardRed: false,
        cardFlipId: 0,
        cardLabel: "Wylosuj kartę z talii 52 kart"
      };
    }
    return state.runtime.toolsState;
  }

  function openToolsModal(tab = activeToolTab) {
    const ts = getToolsState();
    activeToolTab = tab || ts.tab || "coin";
    ts.open = true;
    ts.tab = activeToolTab;
    const layer = $("#tools-modal");
    layer.classList.remove("hidden");
    layer.classList.toggle("dock-left-side", Boolean(ts.dockLeft));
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
    const layer = $("#tools-modal");
    layer.classList.toggle("hidden", !ts.open);
    layer.classList.toggle("dock-left-side", Boolean(ts.dockLeft));
    if (ts.open) renderToolsModal(true);
  }

  const WHEEL_PALETTE = ["#00b4d8", "#ff2a6d", "#8b5cf6", "#f59e0b", "#10b981", "#ec4899", "#3b82f6", "#14b8a6"];

  function drawFortuneWheel(canvas, items, angleRad) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const size = canvas.width;
    const cx = size / 2;
    const cy = size / 2;
    const r = cx - 6;
    const list = items && items.length ? items : ["Team 1", "Team 2"];
    const slice = (Math.PI * 2) / list.length;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);

    for (let i = 0; i < list.length; i++) {
      const start = i * slice;
      const end = start + slice;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, start, end);
      ctx.closePath();
      ctx.fillStyle = WHEEL_PALETTE[i % WHEEL_PALETTE.length];
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(8, 12, 24, 0.72)";
      ctx.stroke();

      ctx.save();
      ctx.rotate(start + slice / 2);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${list.length > 8 ? 11 : 13}px Outfit, sans-serif`;
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = 4;
      const lbl = String(list[i]).slice(0, 15);
      ctx.fillText(lbl, r - 12, 0);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fillStyle = "#0b1120";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#fbbf24";
    ctx.stroke();

    ctx.fillStyle = "#fde68a";
    ctx.font = "900 14px Outfit, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", 0, 1);
    ctx.restore();
  }

  function animateFortuneWheel(targetAngle, items, onDone) {
    if (wheelAnimRaf) cancelAnimationFrame(wheelAnimRaf);
    const startAngle = wheelCurrentAngle % (Math.PI * 2);
    const totalDelta = targetAngle - startAngle;
    const duration = 2600;
    const startTime = performance.now();
    let lastSliceIdx = -1;
    const slice = (Math.PI * 2) / Math.max(1, items.length);

    function frame(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - t, 4);
      const cur = startAngle + totalDelta * ease;
      wheelCurrentAngle = cur;
      const canvas = $("#tool-wheel-canvas");
      if (canvas) drawFortuneWheel(canvas, items, cur);

      const norm = (((-Math.PI / 2 - cur) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const sIdx = Math.floor(norm / slice);
      if (sIdx !== lastSliceIdx && t < 0.96) {
        lastSliceIdx = sIdx;
        SoundFX.tick();
      }
      if (t < 1) {
        wheelAnimRaf = requestAnimationFrame(frame);
      } else {
        wheelAnimRaf = null;
        if (onDone) onDone();
      }
    }
    wheelAnimRaf = requestAnimationFrame(frame);
  }

  function renderToolsModal(fromSync = false) {
    const ts = getToolsState();
    const isHost = window.TurniejNet?.isHost();
    $$("[data-tool-tab]").forEach((b) => b.classList.toggle("active", b.dataset.toolTab === ts.tab));
    const body = $("#tools-body");

    if (ts.tab === "coin") {
      const side = ts.coinSide || "orzel";
      const isNewFlip = ts.coinFlipId && ts.coinFlipId !== lastRenderedCoinFlipId;
      if (isNewFlip) lastRenderedCoinFlipId = ts.coinFlipId;
      body.innerHTML = `
        <div class="tool-stage" style="gap:12px">
          <div class="coin-3d-scene ${isNewFlip ? "is-flipping" : ""}" id="tool-coin-scene">
            <div class="coin-3d-body ${isNewFlip ? (side === "reszka" ? "flip-reszka" : "flip-orzel") : side === "reszka" ? "show-reszka" : ""}" id="tool-coin-3d">
              <div class="coin-face coin-face-front">
                <span class="coin-face-ico">🦅</span>
                <span class="coin-face-lbl">ORZEŁ</span>
              </div>
              <div class="coin-face coin-face-back">
                <span class="coin-face-ico">👑</span>
                <span class="coin-face-lbl">RESZKA</span>
              </div>
            </div>
            <div class="coin-3d-shadow"></div>
          </div>
          <div class="wheel-result-mini" id="tool-coin-text">${esc(ts.coinText)}</div>
          ${isHost ? `<button class="btn btn-gold" id="btn-tool-flip-coin" style="width:100%">💰 Rzuć Monetą 3D</button>` : `<span class="muted" style="font-size:0.78rem">Rzut monetą 3D na żywo</span>`}
        </div>`;
    } else if (ts.tab === "wheel") {
      const items = Array.isArray(ts.wheelItems) && ts.wheelItems.length ? ts.wheelItems : toolWheelItems;
      toolWheelItems = items;
      const isNewSpin = ts.wheelSpinId && ts.wheelSpinId !== lastRenderedWheelSpinId;
      if (isNewSpin) lastRenderedWheelSpinId = ts.wheelSpinId;

      body.innerHTML = `
        <div class="tool-stage" style="gap:8px">
          <div class="wheel-canvas-wrap">
            <div class="wheel-pointer"></div>
            <canvas id="tool-wheel-canvas" width="186" height="186"></canvas>
          </div>
          <div class="wheel-result-mini" id="tool-wheel-result">${esc(ts.wheelText)}</div>
          ${
            isHost
              ? `<div class="tool-btn-row">
                  <button class="btn btn-xs btn-secondary" id="btn-wheel-preset-teams">👥 Drużyny</button>
                  <button class="btn btn-xs btn-secondary" id="btn-wheel-preset-players">🎮 Gracze</button>
                  <button class="btn btn-xs btn-secondary" id="btn-wheel-preset-kpn">✊ KPN</button>
                </div>
                <textarea class="textarea" id="tool-wheel-textarea" style="min-height:46px;max-height:76px;font-size:0.78rem;padding:6px 8px">${esc(items.join("\n"))}</textarea>
                <button class="btn btn-sm btn-gold" id="btn-tool-spin-wheel" style="width:100%">🎡 Zakręć Kołem Fortuny!</button>`
              : `<span class="muted" style="font-size:0.78rem">Koło Fortuny na żywo</span>`
          }
        </div>`;

      const canvas = $("#tool-wheel-canvas");
      if (isNewSpin && fromSync) {
        animateFortuneWheel(ts.wheelAngle || 0, items, () => {
          SoundFX.jackpot();
          confetti.burst(65);
        });
      } else {
        wheelCurrentAngle = ts.wheelAngle || 0;
        drawFortuneWheel(canvas, items, wheelCurrentAngle);
      }
    } else if (ts.tab === "dice") {
      body.innerHTML = `
        <div class="tool-stage" style="gap:12px">
          <div class="dice-result-box" id="tool-dice-result" style="width:128px;height:128px;font-size:3.2rem">${esc(ts.diceText)}</div>
          ${isHost ? `<div class="tool-btn-row">${[4, 6, 8, 10, 12, 20, 100].map((s) => `<button class="btn btn-xs btn-primary" data-roll-die="${s}">K${s}</button>`).join("")}</div>` : `<span class="muted" style="font-size:0.78rem">Rzut kością 3D na żywo</span>`}
        </div>`;
    } else if (ts.tab === "number") {
      body.innerHTML = `
        <div class="tool-stage" style="gap:12px">
          <div class="dice-result-box" style="width:170px;height:110px;font-size:3rem" id="tool-rand-num">${esc(ts.numText)}</div>
          ${
            isHost
              ? `<div style="display:flex;gap:8px;align-items:center"><label class="muted">Od:</label><input class="input" type="number" id="tool-num-min" value="1" style="width:76px" /><label class="muted">Do:</label><input class="input" type="number" id="tool-num-max" value="100" style="width:76px" /></div><button class="btn btn-accent" id="btn-tool-roll-num" style="width:100%">🔢 Losuj Liczbę</button>`
              : `<span class="muted" style="font-size:0.78rem">Losowanie liczby na żywo</span>`
          }
        </div>`;
    } else if (ts.tab === "card") {
      body.innerHTML = `
        <div class="tool-stage" style="gap:10px">
          <div class="playing-card-visual ${ts.cardRed ? "is-red" : ""}" id="tool-card-visual" style="width:124px;height:172px;font-size:2.6rem">
            <span>${esc(ts.cardRank)}</span>${ts.cardSuit ? `<span>${esc(ts.cardSuit)}</span>` : ""}
          </div>
          <div id="tool-card-label" style="font-weight:800;font-size:0.95rem">${esc(ts.cardLabel)}</div>
          ${isHost ? `<button class="btn btn-primary" id="btn-tool-draw-card" style="width:100%">🃏 Losuj Kartę</button>` : `<span class="muted" style="font-size:0.78rem">Losowanie karty na żywo</span>`}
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

  async function renderPodiumModal(celebrate = false) {
    const modal = $("#podium-modal");
    if (!modal) return;
    if (!state.runtime.podiumOpen) {
      modal.classList.add("hidden");
      return;
    }

    const t0 = state.config.teams[0];
    const t1 = state.config.teams[1];
    const isTie = t0.score === t1.score;
    const winIdx = t0.score > t1.score ? 0 : t1.score > t0.score ? 1 : -1;

    let title = "🤝 WIELKI REMIS!";
    let sub = "Niesamowicie wyrównany pojedynek obu drużyn!";
    if (winIdx === 0) {
      title = `🏆 ZWYCIĘŻA ${t0.name.toUpperCase()}!`;
      sub = `Przewaga ${t0.score - t1.score} PKT • Wynik końcowy ${t0.score} : ${t1.score}`;
    } else if (winIdx === 1) {
      title = `🏆 ZWYCIĘŻA ${t1.name.toUpperCase()}!`;
      sub = `Przewaga ${t1.score - t0.score} PKT • Wynik końcowy ${t1.score} : ${t0.score}`;
    }

    $("#podium-winner-title").textContent = title;
    $("#podium-subtitle").textContent = sub;

    const winnersStage = $("#podium-winners-stage");
    if (winnersStage) {
      const winnerTeams = isTie ? [0, 1] : [winIdx];
      const blocks = await Promise.all(
        winnerTeams.map(async (ti) => {
          const team = state.config.teams[ti];
          const playersHtml = (
            await Promise.all(
              (team.players || []).slice(0, 2).map(async (p, pIdx) => `
                <div class="podium-winner-player">
                  ${await renderCamAvatar({
                    slotKey: `p-${ti}-${pIdx}`,
                    name: p.name,
                    avatarUrl: p.avatar,
                    color: team.color,
                    sizeClass: "size-podium"
                  })}
                  <div class="podium-winner-name">${esc(p.name)}</div>
                  <div class="muted" style="font-size:0.78rem">${esc(p.role || "Mistrz")}</div>
                </div>
              `)
            )
          ).join("");
          return `
            <div class="podium-champion-banner" style="--tc:${esc(team.color)}">
              <div class="podium-champion-head">
                ${team.image ? `<img class="dock-team-logo" style="width:44px;height:44px" src="${esc(team.image)}" alt="" />` : `<span style="font-size:2rem">${esc(team.icon || "🏆")}</span>`}
                <span style="font-size:1.55rem;font-weight:900;color:${esc(team.color)}">${esc(team.name)}</span>
                <span class="active-2x-pill" style="font-size:0.9rem;padding:4px 12px">🥇 ${team.score} PKT</span>
              </div>
              <div class="podium-winners-grid">${playersHtml || `<div class="muted">Zespół ${esc(team.name)}</div>`}</div>
            </div>
          `;
        })
      );
      winnersStage.innerHTML = blocks.join("");
    }

    const scoreCards = await Promise.all(
      [0, 1].map(async (ti) => {
        const team = state.config.teams[ti];
        const isChamp = isTie || winIdx === ti;
        const miniAvatars = (
          await Promise.all(
            (team.players || []).slice(0, 2).map(async (p, pIdx) =>
              renderCamAvatar({
                slotKey: `p-${ti}-${pIdx}`,
                name: p.name,
                avatarUrl: p.avatar,
                color: team.color,
                sizeClass: "size-podium-sm"
              })
            )
          )
        ).join("");
        return `
          <div class="podium-team-box ${isChamp ? "is-champion" : ""}" style="--tc:${esc(team.color)}">
            <div style="display:flex;align-items:center;gap:10px;text-align:left">
              <div style="display:flex;gap:6px">${miniAvatars}</div>
              <div>
                <div style="color:${esc(team.color)};font-weight:900;font-size:1.15rem">${isChamp ? "🥇" : "🥈"} ${esc(team.icon)} ${esc(team.name)}</div>
                <div class="muted" style="font-size:0.78rem">${(team.players || []).map((p) => esc(p.name)).join(" & ") || "Drużyna"}</div>
              </div>
            </div>
            <strong>${team.score}</strong>
          </div>
        `;
      })
    );
    $("#podium-scores").innerHTML = scoreCards.join("");

    const analyticsEl = $("#podium-analytics");
    if (analyticsEl) {
      const ms = ensureMatchStats();
      const fmtSigned = (n) => {
        const v = Number(n || 0);
        return v > 0 ? `+${v}` : String(v);
      };

      const modeRows = [
        { key: "bingo", icon: "🎯", label: "Bingo 7×7" },
        { key: "clues", icon: "🎬", label: "4 Materiały" },
        { key: "auction", icon: "🔨", label: "Licytacja" },
        { key: "numbers", icon: "🎲", label: "Numerki Skyen" },
        { key: "other", icon: "✏️", label: "Korekty / Inne" }
      ];

      const maxAbsMode = Math.max(
        10,
        ...modeRows.flatMap((m) => [Math.abs(Number(ms.byMode[m.key]?.[0] || 0)), Math.abs(Number(ms.byMode[m.key]?.[1] || 0))])
      );

      const breakdownHtml = modeRows
        .map((m) => {
          const v0 = Number(ms.byMode[m.key]?.[0] || 0);
          const v1 = Number(ms.byMode[m.key]?.[1] || 0);
          if (m.key === "other" && v0 === 0 && v1 === 0) return "";
          const w0 = Math.round((Math.abs(v0) / maxAbsMode) * 100);
          const w1 = Math.round((Math.abs(v1) / maxAbsMode) * 100);
          return `
            <div class="podium-bd-row">
              <div class="podium-bd-val left ${v0 < 0 ? "is-neg" : v0 > 0 ? "is-pos" : ""}" style="--tc:${esc(t0.color)}">
                <span>${fmtSigned(v0)}</span>
                <div class="podium-bd-bar-track left"><div class="podium-bd-bar-fill ${v0 < 0 ? "is-neg" : ""}" style="width:${w0}%"></div></div>
              </div>
              <div class="podium-bd-mode">${m.icon} ${esc(m.label)}</div>
              <div class="podium-bd-val right ${v1 < 0 ? "is-neg" : v1 > 0 ? "is-pos" : ""}" style="--tc:${esc(t1.color)}">
                <div class="podium-bd-bar-track right"><div class="podium-bd-bar-fill ${v1 < 0 ? "is-neg" : ""}" style="width:${w1}%"></div></div>
                <span>${fmtSigned(v1)}</span>
              </div>
            </div>
          `;
        })
        .filter(Boolean)
        .join("");

      // MVP wyróżnienia
      const awards = [];

      // 1. Najdłuższa seria (Streak)
      const s0 = Number(ms.maxStreak?.[0] || 0);
      const s1 = Number(ms.maxStreak?.[1] || 0);
      if (s0 > 0 || s1 > 0) {
        const bestTeam = s0 === s1 ? null : s0 > s1 ? t0 : t1;
        const bestVal = Math.max(s0, s1);
        awards.push({
          icon: "🔥",
          title: "Najdłuższa Seria",
          who: bestTeam ? `${bestTeam.icon} ${bestTeam.name}` : "Remis obu drużyn",
          value: `${bestVal} z rzędu`,
          color: bestTeam ? bestTeam.color : "#fbbf24"
        });
      }

      // 2. Celność odpowiedzi
      const c0 = Number(ms.correctCount?.[0] || 0);
      const w0 = Number(ms.wrongCount?.[0] || 0);
      const c1 = Number(ms.correctCount?.[1] || 0);
      const w1 = Number(ms.wrongCount?.[1] || 0);
      if (c0 + w0 > 0 || c1 + w1 > 0) {
        const acc0 = c0 + w0 > 0 ? Math.round((c0 / (c0 + w0)) * 100) : 0;
        const acc1 = c1 + w1 > 0 ? Math.round((c1 / (c1 + w1)) * 100) : 0;
        const bestTeam = acc0 === acc1 ? null : acc0 > acc1 ? t0 : t1;
        awards.push({
          icon: "🎯",
          title: "Celność Odpowiedzi",
          who: bestTeam ? `${bestTeam.icon} ${bestTeam.name}` : `${t0.icon} ${acc0}% • ${t1.icon} ${acc1}%`,
          value: bestTeam ? `${Math.max(acc0, acc1)}% (${bestTeam === t0 ? `${c0}/${c0 + w0}` : `${c1}/${c1 + w1}`})` : `${acc0}%`,
          color: bestTeam ? bestTeam.color : "#38bdf8"
        });
      }

      // 3. Król Licytacji
      if (ms.bestAuction && Number(ms.bestAuction.bid || 0) > 0) {
        const bt = state.config.teams[ms.bestAuction.teamIdx] || t0;
        awards.push({
          icon: "🔨",
          title: "Król Licytacji",
          who: `${bt.icon} ${bt.name}`,
          value: `+${ms.bestAuction.bid} 🪙 (${ms.bestAuction.catName})`,
          color: bt.color
        });
      }

      // 4. Największy hit w Numerkach
      if (ms.bestNumbers && Number(ms.bestNumbers.amount || 0) > 0) {
        const nt = state.config.teams[ms.bestNumbers.teamIdx] || t0;
        awards.push({
          icon: "🎲",
          title: "Największy Fart",
          who: `${nt.icon} ${nt.name}`,
          value: `${ms.bestNumbers.label}`,
          color: nt.color
        });
      }

      // 5. Mistrz Buzzera
      const buzzEntries = Object.entries(ms.buzzerWinsByPlayer || {}).sort((a, b) => (b[1]?.count || 0) - (a[1]?.count || 0));
      if (buzzEntries.length > 0 && buzzEntries[0][1]?.count > 0) {
        const [pName, pMeta] = buzzEntries[0];
        const bt = state.config.teams[pMeta.teamIdx] || t0;
        awards.push({
          icon: "🔔",
          title: "Mistrz Buzzera",
          who: `${bt.icon} ${pName}`,
          value: `${pMeta.count}× pierwszy`,
          color: bt.color
        });
      }

      const settleInfo = state.runtime.auctionSettlementInfo;
      const settleHtml = settleInfo
        ? `
          <div class="podium-section-box podium-settle-box">
            <div class="podium-section-head">
              <span>🪙 AUTOMATYCZNE ROZLICZENIE PORTFELA LICYTACJI</span>
              <span class="muted" style="font-size:0.74rem">Przelicznik: ${settleInfo.ratio === 1 ? "1 🪙 = 1 PKT" : settleInfo.ratio === 0.5 ? "2 🪙 = 1 PKT" : settleInfo.ratio === 0.25 ? "4 🪙 = 1 PKT" : `×${settleInfo.ratio}`}</span>
            </div>
            <div class="podium-settle-grid">
              ${[0, 1]
                .map((ti) => {
                  const tm = state.config.teams[ti];
                  const rc = Number(settleInfo.rawChips?.[ti] || 0);
                  const db = Number(settleInfo.debt?.[ti] || 0);
                  const ap = Number(settleInfo.appliedPts?.[ti] || 0);
                  return `
                    <div class="podium-settle-card" style="--tc:${esc(tm.color)}">
                      <strong style="color:${esc(tm.color)}">${esc(tm.icon)} ${esc(tm.name)}</strong>
                      <div class="podium-settle-math">
                        <span>Portfel: <strong>${rc} 🪙</strong></span>
                        ${db > 0 ? `<span class="is-debt">− Pożyczki: <strong>-${db} 🪙</strong></span>` : `<span class="muted">Pożyczki: 0</span>`}
                        <span class="podium-settle-res ${ap < 0 ? "is-neg" : "is-pos"}">= ${fmtSigned(ap)} PKT</span>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
          </div>
        `
        : "";

      analyticsEl.innerHTML = `
        ${settleHtml}
        <div class="podium-section-box">
          <div class="podium-section-head">
            <span>📊 BILANS PUNKTÓW WG GIER</span>
            <div class="podium-bd-legend">
              <span style="color:${esc(t0.color)}">${esc(t0.icon)} ${esc(t0.name)}</span>
              <span class="muted">vs</span>
              <span style="color:${esc(t1.color)}">${esc(t1.icon)} ${esc(t1.name)}</span>
            </div>
          </div>
          <div class="podium-bd-list">${breakdownHtml}</div>
        </div>
        ${
          awards.length
            ? `
          <div class="podium-section-box">
            <div class="podium-section-head"><span>🏅 WYRÓŻNIENIA MVP MECZU</span></div>
            <div class="podium-mvp-grid">
              ${awards
                .map(
                  (a) => `
                <div class="podium-mvp-card" style="--tc:${esc(a.color)}">
                  <div class="podium-mvp-ico">${a.icon}</div>
                  <div class="podium-mvp-meta">
                    <div class="podium-mvp-title">${esc(a.title)}</div>
                    <div class="podium-mvp-who">${esc(a.who)}</div>
                    <div class="podium-mvp-val">${esc(a.value)}</div>
                  </div>
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        `
            : ""
        }
      `;
      analyticsEl.classList.remove("hidden");
    }

    modal.classList.remove("hidden");
    window.TurniejNet?.attachStreamsToDOM();

    if (celebrate) {
      SoundFX.jackpot();
      confetti.burst(190, [t0.color, t1.color, "#fbbf24", "#ffffff"]);
    }
  }

  function openPodiumModal() {
    if (!window.TurniejNet?.isHost()) return;
    if (!state.runtime.auctionSettled && hasAuctionActivity()) {
      const didSettle = settleAuctionToMatchScore(true);
      if (didSettle) {
        toast("🪙 Automatycznie rozliczono Portfel Licytacji na punkty końcowe!", "#fbbf24");
      }
    }
    state.runtime.podiumOpen = true;
    saveState();
    renderPodiumModal(true);
  }

  function closePodiumModal() {
    if (!window.TurniejNet?.isHost()) return;
    state.runtime.podiumOpen = false;
    saveState();
    renderPodiumModal(false);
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
      const curTimerSec = Number(state.config.meta.answerTimerSeconds || 30);
      body.innerHTML = `
        <div class="ed-section">
          <h3>🎛️ Ustawienia Studia (Licznik Czasu &amp; Auto-Zoom)</h3>
          <div class="ed-grid-3">
            <div class="field">
              <label>Czas na odpowiedź (sek.)</label>
              <input class="input" type="number" id="ed-qtimer-sec" min="5" max="300" value="${curTimerSec}" />
            </div>
            <div class="field">
              <label>Szybki wybór czasu</label>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${[15, 30, 45, 60].map((s) => `<button class="btn btn-xs ${curTimerSec === s ? "btn-primary" : "btn-secondary"}" data-set-qtimer-default="${s}">${s}s</button>`).join("")}
              </div>
            </div>
            <div class="field">
              <label>Automatyzacja</label>
              <div style="display:flex;flex-direction:column;gap:6px">
                <label class="toggle-chip" style="padding:5px 10px"><input type="checkbox" id="chk-qtimer-autostart" ${state.config.meta.answerTimerAutoStart !== false ? "checked" : ""} /><span>▶ Auto-start licznika</span></label>
                <label class="toggle-chip" style="padding:5px 10px"><input type="checkbox" id="chk-qtimer-autofail" ${state.config.meta.answerTimerAutoFail !== false ? "checked" : ""} /><span>⏱️ Auto-sprawdzenie / porażka po 0s</span></label>
                <label class="toggle-chip" style="padding:5px 10px"><input type="checkbox" id="chk-auto-zoom" ${autoZoomEnabled ? "checked" : ""} /><span>⚡ Auto-Zoom przy pytaniu/buzzerze</span></label>
              </div>
            </div>
          </div>
        </div>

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
              <h3 style="margin-top:12px">
                <span>🎡 Koła Ratunkowe (${esc(LIFELINE_MODES.find((m) => m.id === editorLifelineMode)?.label || "Bingo")})</span>
                <button class="btn btn-xs btn-primary" data-ed-add-lifeline="${tIdx}:${editorLifelineMode}">+ Koło</button>
              </h3>
              <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px">
                ${LIFELINE_MODES.map((m) => `<button class="btn btn-xs ${editorLifelineMode === m.id ? "btn-accent" : "btn-ghost"}" data-ed-ll-mode="${m.id}">${esc(m.label)}</button>`).join("")}
              </div>
              ${getTeamLifelines(team, editorLifelineMode)
                .map(
                  (l, lIdx) => `
                <div class="ed-item-row">
                  <input class="input" style="width:50px;text-align:center" data-lifeline-field="${tIdx}:${editorLifelineMode}:${lIdx}:icon" value="${esc(l.icon)}" />
                  <input class="input" style="flex:1;min-width:110px" data-lifeline-field="${tIdx}:${editorLifelineMode}:${lIdx}:name" value="${esc(l.name)}" />
                  <input class="input" style="flex:1.2;min-width:130px" data-lifeline-field="${tIdx}:${editorLifelineMode}:${lIdx}:desc" value="${esc(l.desc || "")}" />
                  <button class="btn btn-xs btn-danger" data-ed-del-lifeline="${tIdx}:${editorLifelineMode}:${lIdx}">✕</button>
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
          <h3>⚙️ Kategorie i Auto-Bonusy Bingo</h3>
          <div class="field"><label>7 Kategorii (oddzielone przecinkiem)</label><input class="input" id="ed-bingo-cats" value="${esc(cats.join(", "))}" /></div>
          <div class="ed-grid-4">
            <div class="field"><label>Bonus: ile pól obok siebie (2–7)</label><input class="input" type="number" id="input-bingo-every" min="2" max="7" value="${getBingoBonusRequiredLength()}" /></div>
            <div class="field"><label>PKT za bonus (obok siebie)</label><input class="input" type="number" id="input-bingo-bonus-pts" min="0" max="500" value="${state.config.bingo.bingoCellBonus ?? 25}" /></div>
            <div class="field"><label>Bonus za pełną linię 7/7</label><input class="input" type="number" id="ed-bingo-bonus" value="${state.config.bingo.bingoLineBonus}" /></div>
            <div class="field"><label>🦊 Maks. Kradzieży / ⚡ Ukryte mod.</label><div style="display:flex;gap:6px"><input class="input" type="number" id="ed-bingo-max-steals" min="0" max="20" value="${getMaxStealsPerTeam()}" title="Maks. Kradzieży na drużynę" /><input class="input" type="number" id="ed-bingo-hidden-mods" min="0" max="5" value="${state.config.bingo.hiddenModifiersCount ?? 3}" title="Liczba ukrytych modyfikatorów na planszy (0–5)" /></div></div>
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
            <div class="ed-section" style="background:rgba(139,92,246,0.08);margin-top:8px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
                <h4 style="margin:0;color:#c4b5fd">🔤 Opcje wyboru (A / B / C / D / E / F...) — Podpowiedź usuwa połowę błędnych!</h4>
                <button class="btn btn-xs btn-primary" data-ed-bingo-add-opt="1">+ Dodaj opcję</button>
              </div>
              <div>
                ${(() => {
                  const arr = Array.isArray(cell.options) && cell.options.length ? cell.options : ["", "", "", ""];
                  const count = Math.max(4, arr.length);
                  return Array.from({ length: count }, (_, oIdx) => {
                    const lt = getOptionLetter(oIdx);
                    return `
                      <div class="ed-abcd-opt-row">
                        <span class="ed-abcd-opt-badge">${lt}</span>
                        <input class="input" style="flex:1" data-ed-bingo-opt="${oIdx}" value="${esc(arr[oIdx] || "")}" placeholder="Treść opcji ${lt}..." />
                        ${count > 2 ? `<button class="btn btn-xs btn-danger" data-ed-bingo-del-opt="${oIdx}" title="Usuń opcję ${lt}">✕</button>` : ""}
                      </div>`;
                  }).join("");
                })()}
              </div>
              <div class="ed-grid-2" style="align-items:center;margin-top:8px">
                <div class="field">
                  <label>Poprawna litera</label>
                  <select class="select" data-ed-bingo-cell="correctOption">
                    <option value="" ${!cell.correctOption ? "selected" : ""}>Brak (pytanie otwarte)</option>
                    ${Array.from({ length: Math.max(4, Array.isArray(cell.options) ? cell.options.length : 4) }, (_, oIdx) => {
                      const lt = getOptionLetter(oIdx);
                      return `<option value="${lt}" ${cell.correctOption === lt ? "selected" : ""}>${lt}</option>`;
                    }).join("")}
                  </select>
                </div>
                <div class="muted" style="font-size:0.8rem;margin-top:8px">
                  💡 Zostaw puste dla prostych pytań otwartych. Wypełnij dla trudnych pytań — koło <strong>Podpowiedź 50/50</strong> wykreśla połowę błędnych!
                </div>
              </div>
            </div>
            <div class="ed-section" style="background:rgba(14,165,233,0.08);margin-top:8px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
                <h4 style="margin:0;color:#7dd3fc">🔢 Pytanie kolejnościowe (Bloczki do ułożenia — wpisz w POPRAWNEJ kolejności!)</h4>
                <div style="display:flex;gap:6px">
                  <button class="btn btn-xs btn-primary" data-ed-bingo-add-order="1">+ Dodaj bloczek</button>
                  ${Array.isArray(cell.orderItems) && cell.orderItems.length ? `<button class="btn btn-xs btn-ghost" data-ed-bingo-clear-order="1" title="Usuń wszystkie bloczki">✕ Wyczyść</button>` : ""}
                </div>
              </div>
              <div class="field" style="margin-bottom:8px">
                <label>Wskazówka kolejności (np. „Od najstarszego do najnowszego”)</label>
                <input class="input" data-ed-bingo-cell="orderHint" value="${esc(cell.orderHint || "")}" placeholder="np. Od najstarszego do najnowszego..." />
              </div>
              <div>
                ${(() => {
                  const oArr = Array.isArray(cell.orderItems) ? cell.orderItems : [];
                  if (!oArr.length) {
                    return `<p class="muted" style="font-size:0.8rem;margin:0">Brak bloczków — kliknij <strong>+ Dodaj bloczek</strong>, jeśli to ma być pytanie z układaniem kolejności (gra sama je potasuje!).</p>`;
                  }
                  return oArr
                    .map(
                      (val, oIdx) => `
                      <div class="ed-abcd-opt-row">
                        <span class="ed-abcd-opt-badge" style="background:rgba(56,189,248,0.22);color:#7dd3fc">#${oIdx + 1}</span>
                        <input class="input" style="flex:1" data-ed-bingo-order="${oIdx}" value="${esc(val || "")}" placeholder="Bloczek #${oIdx + 1} (poprawna pozycja)..." />
                        <button class="btn btn-xs btn-danger" data-ed-bingo-del-order="${oIdx}" title="Usuń bloczek">✕</button>
                      </div>`
                    )
                    .join("");
                })()}
              </div>
            </div>
            ${
              sr <= 2
                ? `<div class="ed-section" style="background:rgba(16,185,129,0.08);margin-top:8px">
                    <div class="ed-grid-2" style="align-items:center">
                      <div class="field">
                        <label>✅/❌ Prawda / Fałsz (dostępne tylko dla pytań prostych 5–15 pkt)</label>
                        <select class="select" data-ed-bingo-cell="tfAnswer">
                          <option value="" ${!cell.tfAnswer ? "selected" : ""}>Wyłączone (zwykłe otwarte)</option>
                          <option value="true" ${cell.tfAnswer === "true" ? "selected" : ""}>✅ PRAWDA</option>
                          <option value="false" ${cell.tfAnswer === "false" ? "selected" : ""}>❌ FAŁSZ</option>
                        </select>
                      </div>
                      <div class="muted" style="font-size:0.78rem">💡 Koło 50/50 automatycznie chroni przed zmarnowaniem na P/F.</div>
                    </div>
                  </div>`
                : ""
            }
            <div class="ed-section" style="background:rgba(244,114,182,0.08);margin-top:8px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
                <h4 style="margin:0;color:#f9a8d4">🔗 Połącz w pary (wpisz poprawne pary — prawa kolumna sama się potasuje!)</h4>
                <div style="display:flex;gap:6px">
                  <button class="btn btn-xs btn-primary" data-ed-bingo-add-pair="1">+ Dodaj parę</button>
                  ${Array.isArray(cell.matchPairs) && cell.matchPairs.length ? `<button class="btn btn-xs btn-ghost" data-ed-bingo-clear-pairs="1">✕ Wyczyść</button>` : ""}
                </div>
              </div>
              <div>
                ${(() => {
                  const pArr = Array.isArray(cell.matchPairs) ? cell.matchPairs : [];
                  if (!pArr.length) return `<p class="muted" style="font-size:0.8rem;margin:0">Brak par — kliknij <strong>+ Dodaj parę</strong>, aby ustawić pytanie typu Połącz w pary.</p>`;
                  return pArr
                    .map(
                      (p, pIdx) => `
                      <div class="ed-abcd-opt-row">
                        <span class="ed-abcd-opt-badge" style="background:rgba(244,114,182,0.22);color:#f9a8d4">${pIdx + 1}</span>
                        <input class="input" style="flex:1" data-ed-bingo-pair-l="${pIdx}" value="${esc(p?.left || "")}" placeholder="Lewa strona..." />
                        <span class="muted">⇄</span>
                        <input class="input" style="flex:1" data-ed-bingo-pair-r="${pIdx}" value="${esc(p?.right || "")}" placeholder="Prawa strona..." />
                        <button class="btn btn-xs btn-danger" data-ed-bingo-del-pair="${pIdx}">✕</button>
                      </div>`
                    )
                    .join("");
                })()}
              </div>
            </div>
            <div class="ed-section" style="background:rgba(251,191,36,0.08);margin-top:8px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
                <h4 style="margin:0;color:#fde68a">🎯 Strzał najbliżej prawdy (1 drużyna — tolerancja na osi liczbowej)</h4>
                <button class="btn btn-xs ${hasEstimateQuestion(cell) ? "btn-danger" : "btn-primary"}" data-ed-bingo-toggle-est="1">${hasEstimateQuestion(cell) ? "✕ Wyłącz strzał" : "+ Włącz strzał w cel"}</button>
              </div>
              ${
                hasEstimateQuestion(cell)
                  ? `<div class="ed-grid-4">
                      <div class="field"><label>Dokładny cel</label><input class="input" type="number" data-ed-bingo-est="target" value="${cell.estimate.target ?? 100}" /></div>
                      <div class="field"><label>Margines (±)</label><input class="input" type="number" data-ed-bingo-est="tolerance" min="1" value="${cell.estimate.tolerance ?? 15}" /></div>
                      <div class="field"><label>Jednostka</label><input class="input" data-ed-bingo-est="unit" value="${esc(cell.estimate.unit || "")}" placeholder="np. min, km, s" /></div>
                      <div class="field"><label>Skala (min / max)</label><div style="display:flex;gap:4px"><input class="input" type="number" data-ed-bingo-est="min" value="${cell.estimate.min ?? 0}" /><input class="input" type="number" data-ed-bingo-est="max" value="${cell.estimate.max ?? 200}" /></div></div>
                    </div>`
                  : `<p class="muted" style="font-size:0.8rem;margin:0">Wyłączone — włącz dla pytań liczbowych z oszacowaniem i osią wyników.</p>`
              }
            </div>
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
      const penPct = Math.round(getFourCluesWrongPenaltyRatio() * 100);
      const ptsLadder = state.config.fourClues.pointsByRevealed || [40, 30, 20, 10];
      const penLadder = ptsLadder.map((p) => getFourCluesWrongPenalty(p, 1));
      body.innerHTML = `
        <div class="ed-section">
          <h3>⚙️ Balans „4 Materiały”</h3>
          <div class="ed-grid-3">
            <div class="field">
              <label>Czas na podpowiedź (sek.)</label>
              <input class="input" type="number" id="ed-clues-timer-sec" min="5" max="120" step="1" value="${getFourCluesTimerDuration()}" />
            </div>
            <div class="field">
              <label>Kara za błędną odpowiedź (% stawki)</label>
              <input class="input" type="number" id="ed-clues-penalty-pct" min="0" max="100" step="5" value="${penPct}" />
            </div>
            <div class="field">
              <label>Aktualna drabinka (1→4 materiały)</label>
              <div class="muted" style="font-size:0.82rem;padding:8px 2px">
                Trafienie: <strong>+${ptsLadder.join(" / +")}</strong> PKT &nbsp;•&nbsp; Błąd: <strong>-${penLadder.join(" / -")}</strong> PKT
              </div>
            </div>
          </div>
        </div>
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
      ensureAuctionWalletRuntime();
      const a = state.config.auction;
      const curRatio = Number(a.chipsToPtsRate ?? 1);
      body.innerHTML = `
        <div class="ed-section">
          <h3>⚙️ Ustawienia Licytacji &amp; Portfela Żetonów</h3>
          <div class="ed-grid-4">
            <div class="field"><label>Timer młotka (s)</label><input class="input" type="number" id="ed-auction-timer" value="${a.timerSeconds}" /></div>
            <div class="field"><label>Min. podbicie (🪙)</label><input class="input" type="number" id="ed-auction-minbid" value="${a.minBid}" /></div>
            <div class="field"><label>Startowe żetony (🪙)</label><input class="input" type="number" id="ed-auction-start-chips" min="0" step="10" value="${a.startingChips ?? 200}" /></div>
            <div class="field">
              <label>Przelicznik na PKT</label>
              <select class="input" id="ed-auction-ratio">
                <option value="1" ${curRatio === 1 ? "selected" : ""}>1 🪙 = 1 PKT (100%)</option>
                <option value="0.5" ${curRatio === 0.5 ? "selected" : ""}>2 🪙 = 1 PKT (50%)</option>
                <option value="0.25" ${curRatio === 0.25 ? "selected" : ""}>4 🪙 = 1 PKT (25%)</option>
              </select>
            </div>
          </div>
          <div class="ed-grid-3" style="margin-top:8px">
            <div class="field"><label>🏦 Pożyczka Bankowa (🪙)</label><input class="input" type="number" id="ed-auction-loan-amt" min="10" step="10" value="${a.loanAmount ?? 100}" /></div>
            <div class="field"><label>Prowizja Banku (%)</label><input class="input" type="number" id="ed-auction-loan-fee" min="0" max="100" step="5" value="${a.loanFeePct ?? 15}" /></div>
            <div class="field"><label>Limit pożyczek / drużynę</label><input class="input" type="number" id="ed-auction-max-loans" min="0" max="10" value="${a.maxLoansPerTeam ?? 2}" /></div>
          </div>
          <p class="muted" style="font-size:0.78rem;margin-top:6px">💡 Drużyny licytują osobnymi żetonami (nie da się przypadkiem zejść na minus głównym wynikiem; ryzyko minusa ma tylko koło ⚡2×). Portfel minus pożyczki automatycznie przelicza się na PKT po kliknięciu „Rozlicz” lub na 🏆 Finale!</p>
        </div>
        <div class="ed-section">
          <h3><span>🔨 Kategorie (${a.categories.length})</span><button class="btn btn-sm btn-primary" id="ed-add-auction-cat">+ Kategoria</button></h3>
          ${a.categories
            .map(
              (cat, idx) => {
                const isExp = editorExpandedAuctionIdx === idx;
                const opts = Array.isArray(cat.options) ? cat.options : [];
                const optCount = Math.max(4, opts.length);
                const activeOptsCount = opts.filter((x) => String(x || "").trim()).length;
                return `
            <div style="margin-bottom:8px">
              <div class="ed-item-row">
                <input class="input" style="width:50px;text-align:center" data-auction-field="${idx}:icon" value="${esc(cat.icon || "🎯")}" />
                <input class="input" style="width:155px" data-auction-field="${idx}:name" value="${esc(cat.name)}" />
                <input class="input" style="flex:1.5;min-width:190px" data-auction-field="${idx}:question" value="${esc(cat.question)}" />
                <input class="input" style="flex:1;min-width:130px" data-auction-field="${idx}:answer" value="${esc(cat.answer)}" />
                <button class="btn btn-xs ${activeOptsCount >= 2 ? "btn-accent" : "btn-secondary"}" data-ed-auction-toggle-opts="${idx}" title="Opcje wyboru A/B/C/D+">🔤${activeOptsCount ? `(${activeOptsCount})` : ""}</button>
                <button class="btn btn-xs btn-danger" data-ed-del-auction="${idx}">✕</button>
              </div>
              ${
                isExp
                  ? `<div class="ed-section" style="background:rgba(139,92,246,0.08);margin-top:6px;padding:10px">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
                        <strong style="font-size:0.84rem;color:#c4b5fd">🔤 Opcje wyboru dla „${esc(cat.name)}”</strong>
                        <button class="btn btn-xs btn-primary" data-ed-auction-add-opt="${idx}">+ Dodaj opcję</button>
                      </div>
                      ${Array.from({ length: optCount }, (_, oIdx) => {
                        const lt = getOptionLetter(oIdx);
                        return `
                          <div class="ed-abcd-opt-row">
                            <span class="ed-abcd-opt-badge">${lt}</span>
                            <input class="input" style="flex:1" data-ed-auction-opt="${idx}:${oIdx}" value="${esc(opts[oIdx] || "")}" placeholder="Opcja ${lt}..." />
                            ${optCount > 2 ? `<button class="btn btn-xs btn-danger" data-ed-auction-del-opt="${idx}:${oIdx}">✕</button>` : ""}
                          </div>`;
                      }).join("")}
                      <div class="ed-grid-2" style="align-items:center;margin-top:6px">
                        <div class="field">
                          <label>Poprawna litera</label>
                          <select class="select" data-auction-field="${idx}:correctOption">
                            <option value="" ${!cat.correctOption ? "selected" : ""}>Brak</option>
                            ${Array.from({ length: optCount }, (_, oIdx) => {
                              const lt = getOptionLetter(oIdx);
                              return `<option value="${lt}" ${cat.correctOption === lt ? "selected" : ""}>${lt}</option>`;
                            }).join("")}
                          </select>
                        </div>
                        <div class="muted" style="font-size:0.78rem;margin-top:8px">💡 Opcje są od razu widoczne przy pytaniu!</div>
                      </div>
                    </div>`
                  : ""
              }
            </div>`;
              }
            )
            .join("")}
        </div>
      `;
    } else if (editorTab === "numbers") {
      const ng = state.config.numbersGame;
      body.innerHTML = `
        <div class="ed-section">
          <h3><span>🎲 Ustawienia i Kafelki Numerków (${ng.tiles.length})</span><button class="btn btn-sm btn-primary" id="ed-add-num-tile">+ Numer</button></h3>
          <div class="ed-grid-2">
            <div class="field"><label>Tytuł gry</label><input class="input" data-bind="numbersGame.title" value="${esc(ng.title)}" /></div>
            <div class="field"><label>Ile kart wybiera każda drużyna przed targowaniem</label><input class="input" type="number" id="input-num-picks-limit" min="1" max="12" value="${ng.picksPerTeam || 4}" /></div>
          </div>
          ${ng.tiles
            .map(
              (t, idx) => `
            <div class="ed-item-row">
              <strong style="width:28px">#${idx + 1}</strong>
              <input class="input" style="width:50px;text-align:center" data-num-field="${idx}:icon" value="${esc(t.icon || "🎁")}" />
              <select class="select" style="width:155px" data-num-field="${idx}:type">
                <option value="pct_gain" ${t.type === "pct_gain" ? "selected" : ""}>📈 Procent (+%)</option>
                <option value="pct_loss" ${t.type === "pct_loss" ? "selected" : ""}>📉 Procent (-%)</option>
                <option value="pct_steal" ${t.type === "pct_steal" ? "selected" : ""}>🥷 Kradzież %</option>
                <option value="pct_gift" ${t.type === "pct_gift" ? "selected" : ""}>🎁 Prezent +%</option>
                <option value="pct_extra" ${t.type === "pct_extra" ? "selected" : ""}>🎲 Extra +%</option>
                <option value="double" ${t.type === "double" ? "selected" : ""}>⚡ Podwojenie (x2)</option>
                <option value="halve" ${t.type === "halve" ? "selected" : ""}>✂️ Cięcie -50%</option>
                <option value="swap" ${t.type === "swap" ? "selected" : ""}>🔄 Zamiana</option>
                <option value="equalize" ${t.type === "equalize" ? "selected" : ""}>⚖️ Wyrównanie</option>
                <option value="points" ${t.type === "points" ? "selected" : ""}>💰 Punkty (+)</option>
                <option value="trap" ${t.type === "trap" ? "selected" : ""}>💣 Pułapka (-)</option>
                <option value="steal" ${t.type === "steal" ? "selected" : ""}>🦝 Kradzież (pkt)</option>
                <option value="gift" ${t.type === "gift" ? "selected" : ""}>🎁 Prezent (pkt)</option>
                <option value="impostor" ${t.type === "impostor" ? "selected" : ""}>ඞ IMPOSTOR</option>
                <option value="extra" ${t.type === "extra" ? "selected" : ""}>🎲 Extra (pkt)</option>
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
    cancelAuctionRoulette();
    if (viewName !== "auction") stopAuctionTimer();
    if (!fromSync && viewName !== "clues") {
      state.runtime.cluesFirstLockUntil = 0;
      lastCluesLockWholeSec = 0;
    }
    if (!fromSync && window.TurniejNet?.isHost() && viewName !== "numbers" && state.runtime.captainNumbersAction) {
      cancelCaptainNumbersAction({ refund: true, reason: "phase", silent: true });
    }
    const viewChanged = viewName !== lastActiveViewName;
    lastActiveViewName = viewName;
    state.runtime.view = viewName;
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${viewName}`));
    $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
    if (viewChanged) {
      const activeViewEl = $(`#view-${viewName}`);
      if (activeViewEl) {
        activeViewEl.classList.remove("view-stage-enter");
        void activeViewEl.offsetWidth;
        activeViewEl.classList.add("view-stage-enter");
      }
    }
    if (!fromSync) {
      autoResetTimerIfIdle();
      saveState();
    }
    renderPlayersDocks();

    if (viewName === "lobby") renderLobby();
    if (viewName === "bingo") renderBingo();
    if (viewName === "clues") renderFourClues();
    if (viewName === "auction") renderAuction();
    if (viewName === "numbers") renderNumbersGame();
  }

  function resetMatchProgress() {
    if (!confirm("Zresetować punkty, koła i stan plansz?")) return;
    stopAuctionTimer();
    cancelAuctionRoulette();
    cancelToolsTimers();
    if (bingoBonusHighlightTimer) {
      clearTimeout(bingoBonusHighlightTimer);
      bingoBonusHighlightTimer = null;
    }
    state.config.teams.forEach((t, tIdx) => {
      t.score = 0;
      const byMode = ensureTeamLifelinesByMode(t, tIdx);
      Object.values(byMode).forEach((arr) =>
        arr.forEach((l) => {
          l.used = false;
          l.charges = 1;
        })
      );
    });
    const currentView = state.runtime.view;
    state.runtime = buildFreshRuntime(state.config);
    state.runtime.view = currentView;
    for (let i = 0; i < 2; i++) {
      if (scoreRollRafs[i]) {
        cancelAnimationFrame(scoreRollRafs[i]);
        scoreRollRafs[i] = null;
      }
      displayedTeamScores[i] = Number(state.config.teams[i]?.score || 0);
    }
    lastAnimatedBidPulseId = 0;
    lastAnimatedLifelinePulseId = 0;
    activeControlTeamIdx = 0;
    auctionTimeLeft = state.config.auction.timerSeconds || 10;
    localBoardPeek = false;
    lastCluesLockWholeSec = 0;
    hostLocalPeek.bingo = false;
    hostLocalPeek.clues = false;
    hostLocalPeek.auction = false;
    numbersActionMode = null;
    numbersTradeFirstId = null;
    numbersTradeTopup = { fromIdx: 0, amount: 0 };
    window.TurniejNet?.hostClearSecretPeek();
    window.TurniejNet?.hostClearSecretClues();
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

  let spotlightCloseTimer = null;
  let spotlightSwitchTimer = null;
  let lastSpotlightKey = "";

  function getSpotlightKey(sp) {
    if (!sp || typeof sp !== "object") return "";
    return `${sp.kind || ""}:${sp.teamIdx ?? ""}:${sp.playerIdx ?? ""}:${sp.clueIdx ?? ""}`;
  }

  function triggerSpotlightSwitchAnim(box) {
    if (!box) return;
    if (spotlightSwitchTimer) {
      clearTimeout(spotlightSwitchTimer);
      spotlightSwitchTimer = null;
    }
    box.classList.remove("is-switching");
    void box.offsetWidth;
    box.classList.add("is-switching");
    spotlightSwitchTimer = setTimeout(() => {
      box.classList.remove("is-switching");
      spotlightSwitchTimer = null;
    }, 300);
  }

  function syncSpotlightBoardPeekUI() {
    const modal = $("#spotlight-modal");
    const bar = $("#spotlight-peek-bar");
    const hasSp = Boolean(state?.runtime?.spotlight);
    if (!hasSp) {
      localBoardPeek = false;
      if (modal) modal.classList.remove("is-board-peek");
      if (bar) {
        bar.classList.add("hidden");
        bar.innerHTML = "";
      }
      return;
    }
    const peeking = Boolean(state.runtime.spotlightBoardPeek || localBoardPeek);
    if (modal) modal.classList.toggle("is-board-peek", peeking);
    if (!bar) return;
    if (!peeking) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }
    const isHost = Boolean(window.TurniejNet?.isHost());
    const hostBroadcastPeek = Boolean(state.runtime.spotlightBoardPeek);
    let ctxLabel = "Podgląd planszy — okno w toku";
    if (state.runtime.bingoStealOffer) {
      ctxLabel = "Podgląd planszy — kradzież pola w toku";
    } else if (state.runtime.bingoActiveKey) {
      ctxLabel = "Podgląd planszy — pytanie Bingo w toku";
    } else if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") {
      ctxLabel = "Podgląd planszy — pytanie Licytacji w toku";
    } else if (state.runtime.view === "clues") {
      ctxLabel = "Podgląd planszy — 4 Materiały w toku";
    }
    const btnHtml = isHost
      ? `<button type="button" class="btn btn-sm btn-gold" data-toggle-board-peek="1">🔎 Wróć do pytania (B)</button>`
      : !hostBroadcastPeek
      ? `<button type="button" class="btn btn-sm btn-gold" data-toggle-board-peek="1">🔎 Wróć do pytania</button>`
      : `<span class="muted" style="font-size:0.82rem">Gospodarz pokazuje planszę</span>`;
    bar.innerHTML = `
      <span class="peek-pulse-dot" aria-hidden="true"></span>
      <span class="peek-bar-label">🗺️ ${esc(ctxLabel)}</span>
      ${btnHtml}
    `;
    bar.classList.remove("hidden");
  }

  function toggleSpotlightBoardPeek() {
    if (!state?.runtime?.spotlight) return;
    if (window.TurniejNet?.isHost()) {
      state.runtime.spotlightBoardPeek = !Boolean(state.runtime.spotlightBoardPeek);
      localBoardPeek = false;
      SoundFX.click();
      saveState();
      syncSpotlightBoardPeekUI();
    } else {
      if (state.runtime.spotlightBoardPeek) {
        toast("🗺️ Gospodarz pokazuje teraz planszę wszystkim!", "#fbbf24");
        return;
      }
      localBoardPeek = !localBoardPeek;
      SoundFX.click();
      syncSpotlightBoardPeekUI();
    }
  }

  async function renderSpotlight() {
    const seq = ++spotlightRenderSeq;
    const sp = state.runtime.spotlight;
    const modal = $("#spotlight-modal");
    const box = $("#spotlight-content");
    if (!sp) {
      stopAllActiveMedia(modal);
      localBoardPeek = false;
      syncSpotlightBoardPeekUI();
      lastSpotlightKey = "";
      if (spotlightSwitchTimer) {
        clearTimeout(spotlightSwitchTimer);
        spotlightSwitchTimer = null;
      }
      box.classList.remove("is-switching");
      modal.classList.remove("just-opened");
      if (modal.classList.contains("hidden")) {
        modal.classList.remove("is-closing");
        box.innerHTML = "";
        return;
      }
      if (!modal.classList.contains("is-closing")) {
        modal.classList.add("is-closing");
        if (spotlightCloseTimer) clearTimeout(spotlightCloseTimer);
        spotlightCloseTimer = setTimeout(() => {
          spotlightCloseTimer = null;
          if (!state.runtime.spotlight) {
            modal.classList.add("hidden");
            modal.classList.remove("is-closing");
            box.innerHTML = "";
          }
        }, 220);
      }
      return;
    }

    if (spotlightCloseTimer) {
      clearTimeout(spotlightCloseTimer);
      spotlightCloseTimer = null;
    }
    const wasHiddenOrClosing = modal.classList.contains("hidden") || modal.classList.contains("is-closing");
    modal.classList.remove("is-closing", "hidden");

    const nextKey = getSpotlightKey(sp);
    const didSwitchTarget = !wasHiddenOrClosing && Boolean(lastSpotlightKey) && lastSpotlightKey !== nextKey;
    lastSpotlightKey = nextKey;

    if (wasHiddenOrClosing) {
      modal.classList.remove("just-opened");
      void modal.offsetWidth;
      modal.classList.add("just-opened");
      setTimeout(() => modal.classList.remove("just-opened"), 280);
    }
    const isHostViewer = Boolean(window.TurniejNet?.isHost());
    const peekBtnHtml = `<button type="button" class="btn btn-xs btn-secondary spotlight-peek-btn" data-toggle-board-peek="1" title="${esc(
      isHostViewer
        ? "Pokaż planszę wszystkim bez zamykania pytania (B)"
        : "Podejrzyj planszę lokalnie bez zamykania pytania"
    )}">${isHostViewer ? "🗺️ Plansza (B)" : "🗺️ Plansza"}</button>`;

    if (sp.kind === "host") {
      const host = state.config.meta.host || { name: "Gospodarz", icon: "🎙️", avatar: "" };
      const isHostRole = window.TurniejNet?.isHost();
      const camOn = isHostRole && window.TurniejNet?.isCamEnabled();
      const micOn = isHostRole && window.TurniejNet?.isMicEnabled();
      const hostSpeaking = Boolean(window.TurniejNet?.getSpeakingSlots?.()?.host);
      let fallbackHtml = `<span class="avatar-fallback-txt">${esc(host.icon || "🎙️")}</span>`;
      if (host.avatar) {
        const res = await resolveMediaUrl(host.avatar);
        if (res) fallbackHtml = `<img class="avatar-fallback-img" src="${esc(res)}" alt="${esc(host.name)}" />`;
      }
      if (seq !== spotlightRenderSeq) return;
      box.innerHTML = `
        <div class="spotlight-solo-stage">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center">
            <div class="section-pill" style="margin-bottom:0">🎙️ GOSPODARZ NA ŻYWO</div>
            ${peekBtnHtml}
          </div>
          <div class="spotlight-cam-wrap is-host-solo ${hostSpeaking ? "is-speaking" : ""}" style="--tc:#fbbf24" data-voice-slot="host">
            ${fallbackHtml}
            <video class="cam-video hidden ${hostSpeaking ? "is-speaking" : ""}" data-cam-slot="host" autoplay playsinline muted></video>
            <span class="speaking-mic-pill" style="font-size:1rem;padding:4px 10px">🎙️ MÓWI</span>
          </div>
          <div class="spotlight-title" style="--tc:#fbbf24">${esc(host.name || "Gospodarz")}</div>
          ${
            isHostRole
              ? `<div class="spotlight-solo-controls host-only">
                  <button class="btn btn-sm ${camOn ? "btn-success" : "btn-secondary"}" data-host-media="cam">📷 ${camOn ? "Kamera WŁ." : "Kamera"}</button>
                  <button class="btn btn-sm ${micOn ? "btn-success" : "btn-secondary"}" data-host-media="mic" title="${esc(getMicButtonTooltip("Mikrofon"))}">🎙️ ${micOn ? "Mikrofon WŁ." : "Mikrofon"}</button>
                  <button class="btn btn-sm ${camOn && micOn ? "btn-success" : "btn-primary"}" data-host-media="av">🎥+🎙️</button>
                </div>`
              : ""
          }
        </div>
      `;
      if (didSwitchTarget) triggerSpotlightSwitchAnim(box);
      syncSpotlightBoardPeekUI();
      window.TurniejNet?.attachStreamsToDOM();
    } else if (sp.kind === "player") {
      const team = state.config.teams[sp.teamIdx];
      const p = team?.players[sp.playerIdx];
      if (!team || !p) return;
      const slotKey = `p-${sp.teamIdx}-${sp.playerIdx}`;
      const pSpeaking = Boolean(window.TurniejNet?.getSpeakingSlots?.()?.[slotKey]);
      let fallbackHtml = `<span class="avatar-fallback-txt">${esc((p.name || "?").slice(0, 2).toUpperCase())}</span>`;
      if (p.avatar) {
        const res = await resolveMediaUrl(p.avatar);
        if (res) fallbackHtml = `<img class="avatar-fallback-img" src="${esc(res)}" alt="${esc(p.name)}" />`;
      }
      if (seq !== spotlightRenderSeq) return;
      box.innerHTML = `
        <div class="spotlight-solo-stage">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center">
            <div class="section-pill" style="margin-bottom:0;border-color:${esc(team.color)};color:${esc(team.color)}">${esc(team.icon)} ${esc(team.name)}</div>
            ${peekBtnHtml}
          </div>
          <div class="spotlight-cam-wrap ${pSpeaking ? "is-speaking" : ""}" style="--tc:${esc(team.color)}" data-voice-slot="${esc(slotKey)}">
            ${fallbackHtml}
            <video class="cam-video hidden ${pSpeaking ? "is-speaking" : ""}" data-cam-slot="${esc(slotKey)}" autoplay playsinline muted></video>
            <span class="speaking-mic-pill" style="font-size:1rem;padding:4px 10px">🎙️ MÓWI</span>
          </div>
          <div class="spotlight-title" style="--tc:${esc(team.color)}">${esc(p.name)}</div>
        </div>
      `;
      if (didSwitchTarget) triggerSpotlightSwitchAnim(box);
      syncSpotlightBoardPeekUI();
      window.TurniejNet?.attachStreamsToDOM();
    } else if (sp.kind === "clue") {
      const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex];
      const clue = round?.clues[sp.clueIdx];
      if (!clue) return;
      const resolved = await resolveMediaUrl(clue.mediaUrl || "");
      if (seq !== spotlightRenderSeq) return;
      let mediaHtml = "";
      if (clue.type === "image" && resolved) mediaHtml = `<div class="spotlight-clue-media"><img src="${esc(resolved)}" alt="" /></div>`;
      else if (clue.type === "video" && resolved) mediaHtml = `<div class="spotlight-clue-media"><video controls autoplay src="${esc(resolved)}"></video></div>`;
      else if (clue.type === "audio" && resolved) mediaHtml = `<div style="font-size:1rem;font-weight:900;letter-spacing:0.1em;color:#cbd5e1">MATERIAŁ AUDIO #${sp.clueIdx + 1}</div><audio style="width:min(560px,80vw)" controls autoplay src="${esc(resolved)}"></audio>`;
      else if (clue.type === "youtube" && resolved) mediaHtml = `<div class="spotlight-clue-media"><iframe src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;

      box.innerHTML = `
        <div class="spotlight-solo-stage">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:center">
            <div class="section-pill" style="margin-bottom:0">Materiał #${sp.clueIdx + 1}</div>
            ${peekBtnHtml}
          </div>
          ${mediaHtml}
          ${clue.content ? `<div class="spotlight-clue-text">${esc(clue.content)}</div>` : ""}
        </div>
      `;
      if (didSwitchTarget) triggerSpotlightSwitchAnim(box);
      syncSpotlightBoardPeekUI();
    } else if (sp.kind === "team") {
      // ZUNIFIKOWANE OKNO STUDIO: Wyróżniony Gospodarz NA GÓRZE (w zoomie 1 drużyny) + Aktywne Pytanie + Steal Banner!
      const isBoth = sp.teamIdx === "both";
      const teamIndices = isBoth ? [0, 1] : [Number(sp.teamIdx)];
      const accentColor = isBoth ? "#fbbf24" : state.config.teams[teamIndices[0]]?.color || "#00e5ff";
      const isHost = window.TurniejNet?.isHost();
      const llMode = state.runtime.bingoActiveKey ? "bingo" : getActiveLifelineMode();

      const host = state.config.meta.host || { name: "Gospodarz", icon: "🎙️", avatar: "" };
      const hostCamHtml = await renderCamAvatar({
        slotKey: "host",
        name: host.name,
        avatarUrl: host.avatar,
        fallbackIcon: host.icon || "🎙️",
        color: "#fbbf24",
        sizeClass: isBoth ? "spotlight-equal-cam" : "spotlight-hero-host-cam"
      });
      const hostPanelHtml = `
        <div class="spotlight-host-panel ${isBoth ? "" : "is-hero-top"}">
          <div class="host-studio-label">🎙️ PROWADZĄCY</div>
          ${hostCamHtml}
          <div class="spotlight-host-name">${esc(host.name || "Gospodarz")}</div>
        </div>
      `;

      // Wykryj aktualny punkt zainteresowania (Pytanie Bingo / Licytacja / 4 Materiały / Numerki)
      let activeQBadge = "";
      let activeQText = "";
      let activeAText = "";
      let activeMediaHtml = "";
      let activeAbcdHtml = "";
      let activeAbcdCount = 0;
      let activeCluesStripHtml = "";
      let showAns = false;
      let showHostPeek = false;
      let isBingoQ = false;
      let bingoBasePts = 5;

      if (state.runtime.bingoActiveKey) {
        isBingoQ = true;
        activeBingoCellKey = state.runtime.bingoActiveKey;
        const [r, c] = state.runtime.bingoActiveKey.split("-").map(Number);
        const cell = state.config.bingo.cells[state.runtime.bingoActiveKey] || {};
        const hiddenMod = state.runtime.bingoHiddenModifiers?.[state.runtime.bingoActiveKey];
        const hasHiddenDouble = Boolean(hiddenMod && !hiddenMod.triggered && hiddenMod.type === "double");
        const rawPts = cell.isFree ? 20 : Number(state.config.bingo.pointTiers[r] ?? 5);
        bingoBasePts = hasHiddenDouble ? rawPts * 2 : rawPts;
        activeQBadge = `🎯 BINGO • ${state.config.bingo.categories[c] || ""} • ${cell.isFree ? "FREE" : hasHiddenDouble ? `${rawPts} ×2 = ${bingoBasePts} PKT` : bingoBasePts + " PKT"}`;
        activeQText = cell.question || "Brak treści pytania.";
        activeAText = cell.answer || "Brak odpowiedzi.";
        showAns = Boolean(state.runtime.bingoAnswerShown);
        showHostPeek = Boolean(isHost && hostLocalPeek.bingo);
        activeAbcdHtml = `${buildLuckGameHtml(cell)}${buildTrueFalseHtml(cell, showAns)}${buildOrderBlocksHtml(cell, showAns)}${buildMatchPairsHtml(cell, showAns)}${buildEstimateHtml(cell, showAns)}${buildAbcdGridHtml(cell, showAns)}`;
        activeAbcdCount = hasVisibleAbcd(cell) ? getItemOptionsList(cell).length : 0;

        if (cell.mediaType && cell.mediaType !== "none" && cell.mediaUrl) {
          const resolved = await resolveMediaUrl(cell.mediaUrl);
          if (resolved) {
            if (cell.mediaType === "image") activeMediaHtml = `<div class="bm-media-container"><img class="clue-media-img" style="max-height:220px" src="${esc(resolved)}" alt="Materiał" data-zoom-media="image" data-zoom-src="${esc(resolved)}" /></div>`;
            else if (cell.mediaType === "video") activeMediaHtml = `<div class="bm-media-container"><video class="clue-media-video" style="max-height:220px" controls src="${esc(resolved)}"></video></div>`;
            else if (cell.mediaType === "audio") activeMediaHtml = `<div class="bm-media-container"><audio class="clue-media-audio" controls src="${esc(resolved)}"></audio></div>`;
            else if (cell.mediaType === "youtube") activeMediaHtml = `<div class="bm-media-container"><iframe class="clue-media-iframe" style="max-height:220px" src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
          }
        }
      } else if (state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId) {
        const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId);
        if (cat) {
          activeQBadge = `🔨 LICYTACJA • ${cat.icon || ""} ${cat.name} (${state.runtime.auctionBid} 🪙)`;
          activeQText = cat.question || "";
          activeAText = cat.answer || "";
          showAns = Boolean(state.runtime.auctionAnswerShown);
          showHostPeek = Boolean(isHost && hostLocalPeek.auction);
          activeAbcdHtml = `${buildTrueFalseHtml(cat, showAns)}${buildOrderBlocksHtml(cat, showAns)}${buildMatchPairsHtml(cat, showAns)}${buildEstimateHtml(cat, showAns)}${buildAbcdGridHtml(cat, showAns)}`;
          activeAbcdCount = hasVisibleAbcd(cat) ? getItemOptionsList(cat).length : 0;
        }
      } else if (state.runtime.view === "clues") {
        const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex];
        if (round) {
          const cleanTitle = stripClueEmojis(round.title) || `Runda ${state.runtime.cluesRoundIndex + 1}`;
          activeQBadge = `4 MATERIAŁY • ${cleanTitle}`;
          activeQText = `Odkryte materiały w tej rundzie`;
          activeAText = round.answer || "";
          showAns = Boolean(state.runtime.cluesAnswerShown);
          showHostPeek = Boolean(isHost && hostLocalPeek.clues);

          // Pokaż wszystkie publicznie odkryte kafle + tajne Ekstra Materiały widoczne dla tego widza!
          const revealed = state.runtime.cluesRevealed || [];
          const mySecretClues = !isHost ? (window.TurniejNet?.getSecretCluesForMe() || []) : [];
          const hostSecretClues = isHost ? (window.TurniejNet?.getHostSecretClues() || { 0: [], 1: [] }) : { 0: [], 1: [] };

          const visibleCards = await Promise.all(
            (round.clues || []).slice(0, 4).map(async (rawClue, cIdx) => {
              const isPublicOpen = Boolean(revealed[cIdx]);
              const mySec = mySecretClues.find((x) => x.clueIdx === cIdx);
              const hostSecTeams = [0, 1].filter((ti) => (hostSecretClues[ti] || []).some((x) => x.clueIdx === cIdx));
              const isSecretForMe = Boolean(!isPublicOpen && mySec);
              const isHostSecret = Boolean(!isPublicOpen && isHost && hostSecTeams.length > 0);
              if (!isPublicOpen && !isSecretForMe && !isHostSecret) return "";

              const clue = isSecretForMe && mySec?.clue ? mySec.clue : rawClue;
              const neutralLabel = `#${cIdx + 1}`;
              const resolved = await resolveMediaUrl(clue.mediaUrl || "");
              let bodyHtml = "";
              if (clue.type === "image" && resolved) {
                bodyHtml = `
                  <img src="${esc(resolved)}" alt="Materiał ${neutralLabel}" data-zoom-media="image" data-zoom-src="${esc(resolved)}" data-zoom-title="Materiał ${neutralLabel}" title="Kliknij zdjęcie, aby powiększyć na pełny ekran!" />
                  ${clue.content ? `<small class="muted">${esc(clue.content)}</small>` : ""}
                `;
              } else if (clue.type === "video" && resolved) {
                bodyHtml = `<video controls src="${esc(resolved)}"></video>${clue.content ? `<small class="muted">${esc(clue.content)}</small>` : ""}`;
              } else if (clue.type === "audio" && resolved) {
                bodyHtml = `
                  <div class="sp-clue-audio-stage">
                    <span style="font-size:0.78rem;font-weight:900;color:#ddd6fe;letter-spacing:0.06em">MATERIAŁ AUDIO ${neutralLabel}</span>
                    <audio controls src="${esc(resolved)}"></audio>
                    ${clue.content ? `<small class="muted">${esc(clue.content)}</small>` : ""}
                  </div>
                `;
              } else if (clue.type === "youtube" && resolved) {
                bodyHtml = `<iframe src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
              } else {
                bodyHtml = `<div>${esc(clue.content || `Materiał ${neutralLabel}`)}</div>`;
              }
              const tagHtml = isSecretForMe
                ? `<span class="clue-secret-badge">🔍 TYLKO DLA WAS</span>`
                : isHostSecret
                ? `<span class="clue-secret-badge">🔍 ${hostSecTeams.map((ti) => state.config.teams[ti].icon).join("")}</span>`
                : "";
              const zoomControls = `
                <div style="display:flex;align-items:center;gap:4px">
                  ${tagHtml}
                  ${clue.type === "image" && resolved ? `<button type="button" class="btn btn-xs btn-secondary" data-zoom-media="image" data-zoom-src="${esc(resolved)}" data-zoom-title="Materiał ${neutralLabel}" title="Powiększ zdjęcie na cały ekran">🔍</button>` : ""}
                  ${isHost && isPublicOpen ? `<button type="button" class="btn btn-xs btn-secondary host-only" data-spotlight-clue="${cIdx}" title="Pokaż tylko ten materiał wszystkim na pełny ekran">⛶</button>` : ""}
                </div>
              `;
              return `
                <div class="sp-clue-mini ${isSecretForMe || isHostSecret ? "is-secret" : ""}">
                  <div class="sp-clue-mini-head">
                    <span>${neutralLabel}</span>
                    ${zoomControls}
                  </div>
                  <div class="sp-clue-mini-body">${bodyHtml}</div>
                </div>
              `;
            })
          );
          const filtered = visibleCards.filter(Boolean);
          if (filtered.length) {
            activeCluesStripHtml = `<div class="spotlight-clues-strip count-${filtered.length}">${filtered.join("")}</div>`;
          } else {
            activeQText = `Brak jeszcze odkrytych materiałów — zgłaszający odpowiada w ciemno!`;
          }
        }
      } else if (state.runtime.view === "numbers") {
        activeQBadge = `🎲 NUMERKI — ${state.runtime.numbersPhase === "trade" ? "STÓŁ TARGOWANIA" : "WYBIERANIE"}`;
        activeQText = `Negocjacje i wymiany drużyn!`;
      }

      const renderOneTeamCol = async (tIdx) => {
        const team = state.config.teams[tIdx];
        if (!team) return "";
        const has2x = hasTeamDouble(tIdx);
        const hasShield = hasTeamShield(tIdx);
        const streak = getTeamStreak(tIdx);
        const streakMult = getStreakMultiplierForCount(streak);
        const isActiveCtrl = isHost && activeControlTeamIdx === tIdx;
        const isPlayerTurnHighlight =
          !isHost &&
          isBingoQ &&
          state.runtime.bingoStealOffer?.phase !== "offer" &&
          (state.runtime.bingoStealOffer?.phase === "answering"
            ? Number(state.runtime.bingoStealOffer.rivalTeamIdx) === tIdx
            : Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0) === tIdx);
        const membersHtml = (
          await Promise.all(
            team.players.slice(0, 2).map(async (p, pIdx) => {
              const slotKey = `p-${tIdx}-${pIdx}`;
              const isAway = isHost ? Boolean(window.TurniejNet?.getSlotFocusAway(slotKey)) : false;
              return `
                <div class="spotlight-member-card" style="--tc:${esc(team.color)}">
                  ${await renderCamAvatar({
                    slotKey,
                    name: p.name,
                    avatarUrl: p.avatar,
                    color: team.color,
                    sizeClass: "spotlight-equal-cam"
                  })}
                  <div style="font-weight:900;font-size:1.1rem">${esc(p.name)}</div>
                  <div class="muted" style="font-size:0.75rem">${esc(p.role || "Zawodnik")}</div>
                  <span class="host-away-badge host-only ${isAway ? "" : "hidden"}" data-away-badge="${slotKey}">👀 Poza oknem</span>
                </div>
              `;
            })
          )
        ).join("");

        const modeLL = getTeamLifelines(team, llMode);
        const lifelinesHtml = modeLL
          .map((l, lIdx) => {
            const sug = getSuggestionMeta("lifeline", l.id);
            const timing = getLifelineTiming(l);
            const access = getLifelineAccessState(tIdx, llMode, l, { asHost: isHost });
            const recNow = Boolean(!l.used && access.allowed);
            const canPlayerClick = Boolean(!isHost && access.allowed);
            const lockForPlayer = !isHost && !canPlayerClick;
            const lockCls = !l.used ? access.lockCls : "";
            const justAct = isLifelineJustActivated(tIdx, llMode, lIdx);
            const tip = access.tip || l.desc || l.name;
            const rightTagHtml = sug.matches.length
              ? `<span class="lifeline-suggest-tag" style="background:${esc(team.color)};color:${tIdx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>`
              : access.badgeHtml
              ? access.badgeHtml
              : getLifelineTimingTag(l, llMode);
            return `
              <button class="lifeline-pill ll-${timing} ${recNow ? "is-recommended-now" : ""} ${l.used ? "used" : ""} ${canPlayerClick ? "is-player-usable" : ""} ${lockCls} ${justAct ? "just-activated" : ""} ${sug.cls}" data-toggle-lifeline="${tIdx}:${llMode}:${lIdx}" ${lockForPlayer ? "disabled" : ""} title="${esc(tip)}">
                <span>${esc(l.icon || "⭐")}</span>
                <span>${esc(l.name)}</span>
                ${getLifelineCharges(l) > 1 ? `<span class="ll-charge-badge">×${getLifelineCharges(l)}</span>` : ""}
                ${rightTagHtml}
              </button>
            `;
          })
          .join("");

        return `
          <div class="spotlight-team-col ${isBoth ? "" : "is-bottom-team"} ${isActiveCtrl || isPlayerTurnHighlight ? "is-active-control-team" : ""}" style="--tc:${esc(team.color)}" ${isHost ? `data-select-active-team="${tIdx}"` : ""}>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center">
              ${team.image ? `<img class="dock-team-logo" style="width:34px;height:34px" src="${esc(team.image)}" alt="" />` : `<span style="font-size:1.5rem">${esc(team.icon || "⭐")}</span>`}
              <strong style="font-size:1.38rem;color:${esc(team.color)}">${esc(team.name)} — ${team.score} PKT</strong>
              ${isActiveCtrl ? `<span class="active-ctrl-tag host-only">🎯 AKTYWNA</span>` : isPlayerTurnHighlight ? `<span class="active-ctrl-tag">🎯 TURA</span>` : ""}
              ${
                isHost || streak >= 1
                  ? `<span class="status-icon-pill status-pill-streak ${streak >= 2 ? "hot" : ""} ${streak === 0 ? "is-zero" : ""} ${isHost ? "is-host-clickable" : ""}" ${
                      isHost ? `data-edit-streak="${tIdx}" title="Kliknij, aby edytować serię drużyny"` : ""
                    }>🔥 ${streak >= 1 ? `${streak}${streakMult > 1 ? ` • ×${streakMult}` : ""}` : "0"}</span>`
                  : ""
              }
              ${has2x ? `<span class="active-2x-pill">⚡ 2×</span>` : ""}
              ${hasShield ? `<span class="active-shield-pill">🛡️</span>` : ""}
            </div>
            <div class="spotlight-team-players">${membersHtml || '<p class="muted">Brak graczy</p>'}</div>
            <div class="spotlight-lifelines-row">${lifelinesHtml}</div>
          </div>
        `;
      };

      let broadcastHtml = "";
      if (isBoth) {
        const [col0, col1] = await Promise.all([renderOneTeamCol(0), renderOneTeamCol(1)]);
        broadcastHtml = `<div class="spotlight-broadcast-row mode-both">${col0}${hostPanelHtml}${col1}</div>`;
      } else {
        const col = await renderOneTeamCol(teamIndices[0]);
        broadcastHtml = `<div class="spotlight-broadcast-row mode-single">${hostPanelHtml}${col}</div>`;
      }

      // Baner Oferty / Próby Kradzieży (Rebound Steal!) — widoczny dla wszystkich!
      const stealOffer = isBingoQ ? state.runtime.bingoStealOffer : null;
      let stealBannerHtml = "";
      if (stealOffer) {
        const origT = state.config.teams[stealOffer.origTeamIdx] || state.config.teams[0];
        const rivalT = state.config.teams[stealOffer.rivalTeamIdx] || state.config.teams[1];
        const rLeft = getTeamStealsLeft(stealOffer.rivalTeamIdx);
        const maxS = getMaxStealsPerTeam();
        if (stealOffer.phase === "offer") {
          stealBannerHtml = `
            <div class="steal-offer-banner" style="--tc:${esc(rivalT.color)}">
              <div class="steal-offer-info">
                <span class="steal-offer-miss">❌ ${esc(origT.icon)} ${esc(origT.name)} nie trafiło${stealOffer.fromTimeout ? " (⏱️ czas minął)" : ""}!</span>
                <strong class="steal-offer-ask">🦊 ${esc(rivalT.icon)} ${esc(rivalT.name)} — KRADZIECIE TO POLE ZA ${stealOffer.basePts} PKT? <small>(Bez ryzyka minusa! Zostało: ${rLeft}/${maxS})</small></strong>
              </div>
              ${
                isHost
                  ? `<div class="steal-offer-actions host-only">
                      <button class="btn btn-sm btn-warning" data-steal-decision="accept">🦊 KRADNĄ! (Enter / U)</button>
                      <button class="btn btn-sm btn-ghost" data-steal-decision="decline">⏭️ PAS / Odpuszczają (Bksp / X)</button>
                    </div>`
                  : `<span class="steal-offer-wait">⏳ Decyzja drużyny ${esc(rivalT.name)}...</span>`
              }
            </div>
          `;
        } else if (stealOffer.phase === "answering") {
          stealBannerHtml = `
            <div class="steal-offer-banner is-answering" style="--tc:${esc(rivalT.color)}">
              <div class="steal-offer-info">
                <strong class="steal-offer-ask">🦊 PRÓBA KRADZIEŻY: ${esc(rivalT.icon)} ${esc(rivalT.name)} odpowiada!</strong>
                <span class="muted" style="font-size:0.8rem">Trafienie = przejęcie pola + pkt • Błąd = 0 kary (traci tylko ${esc(origT.name)})</span>
              </div>
            </div>
          `;
        }
      }

      // Ultra-cienki pasek sterowania skrótami Hosta
      const isAuctionQ = !isBingoQ && state.runtime.view === "auction" && state.runtime.auctionStage === "question" && Boolean(state.runtime.auctionActiveCatId);
      const isCluesQ = !isBingoQ && !isAuctionQ && state.runtime.view === "clues";
      const actIdx = stealOffer?.phase === "answering"
        ? stealOffer.rivalTeamIdx
        : isAuctionQ && state.runtime.auctionLeaderIdx !== null
        ? state.runtime.auctionLeaderIdx
        : activeControlTeamIdx;
      const actTeam = state.config.teams[actIdx] || state.config.teams[0];
      const actMult = getTeamMultiplier(actIdx);
      const nextStreakMult = getStreakMultiplierForCount(getTeamStreak(actIdx) + 1);
      const actPts = Math.round(bingoBasePts * actMult * nextStreakMult);
      const auctionWinPts = isAuctionQ ? Math.round(Number(state.runtime.auctionBid || 0) * actMult * nextStreakMult) : 0;
      const auctionLossPts = isAuctionQ ? Math.round(Number(state.runtime.auctionBid || 0) * actMult) : 0;
      const cluesRevCount = Math.max(1, (state.runtime.cluesRevealed || []).filter(Boolean).length);
      const cluesBasePts = (state.config.fourClues.pointsByRevealed || [40, 30, 20, 10])[Math.max(0, Math.min(3, cluesRevCount - 1))] ?? 10;
      const cluesWinPts = Math.round(cluesBasePts * actMult * nextStreakMult);
      const cluesLossPts = getFourCluesWrongPenalty(cluesBasePts, actMult);
      const act2x = actMult === 2 ? " ⚡2×" : "";
      const hintBadge = state.runtime.activeHintUsed
        ? `<span class="spotlight-hint-pill">💡 ${esc(state.runtime.activeHintUsed.label)}</span>`
        : "";

      const hostDockHtml = isHost
        ? `
          <div class="spotlight-micro-bar host-only">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <button class="micro-active-pill" style="--tc:${esc(actTeam.color)}" data-toggle-active-team="1" title="Przełącz aktywną drużynę (Tab lub Z)">
                <span>${esc(actTeam.icon)} ${esc(actTeam.name)}${act2x}</span>
                <kbd>Tab</kbd>
              </button>
              ${
                isBingoQ && !stealOffer
                  ? `<button class="steal-toggle-chip ${state.runtime.bingoStealMode ? "active" : ""}" data-toggle-steal="1" title="Przełącz tryb Kradzieży / Przejęcia pola (U)">🔥 Steal (U)</button>`
                  : ""
              }
            </div>
            <div class="hotkey-inline-hint">
              ${
                stealOffer?.phase === "offer"
                  ? `<span><kbd>Enter</kbd>/<kbd>U</kbd> 🦊 Kradną</span><span><kbd>Bksp</kbd>/<kbd>X</kbd> ⏭️ Pas</span>`
                  : stealOffer?.phase === "answering"
                  ? `<span><kbd>Enter</kbd> 🦊 Zaliczone (+${actPts})</span><span><kbd>Bksp</kbd> Nieudana (0 kary!)</span>`
                  : isBingoQ
                  ? `<span><kbd>Enter</kbd> +${actPts}</span><span><kbd>Bksp</kbd> Błąd / Steal</span><span><kbd>X</kbd> Nikt</span>`
                  : isAuctionQ
                  ? `<span><kbd>Enter</kbd> +${auctionWinPts} 🪙</span><span><kbd>Bksp</kbd> -${auctionLossPts} 🪙</span>`
                  : isCluesQ
                  ? `<span><kbd>Enter</kbd> +${cluesWinPts}</span><span><kbd>Bksp</kbd> -${cluesLossPts}</span>`
                  : ""
              }
              ${activeAbcdCount > 0 ? `<span><kbd>1</kbd>–<kbd>${Math.min(9, activeAbcdCount)}</kbd> Opcje</span>` : ""}
              ${activeAText ? `<span><kbd>K</kbd> Podgląd</span>` : ""}
              <span><kbd>B</kbd> Plansza</span>
              <span><kbd>T</kbd> Losuj</span>
              <span><kbd>H</kbd> Skróty</span>
            </div>
          </div>
        `
        : "";

      const activeMod = isBingoQ && state.runtime.bingoActiveModifier ? state.runtime.bingoActiveModifier : null;
      const activeModMeta = activeMod ? getHiddenModifierMeta(activeMod.type) : null;
      const hiddenModBannerHtml = activeModMeta
        ? `<div class="hidden-mod-banner mod-${esc(activeMod.type)}">
            <span class="hidden-mod-banner-ico">${activeModMeta.icon}</span>
            <div class="hidden-mod-banner-body">
              <strong>${esc(activeModMeta.title)}</strong>
              <span>${esc(activeModMeta.reward)}</span>
            </div>
            <span class="hidden-mod-short-pill">${esc(activeModMeta.short)}</span>
          </div>`
        : "";

      if (seq !== spotlightRenderSeq) return;
      const estSnap = captureFocusedEstimateInput();
      box.innerHTML = `
        <div class="spotlight-team-stage ${activeAbcdHtml ? "has-abcd" : ""} ${activeCluesStripHtml ? "has-clues" : ""} ${!activeQText && !activeCluesStripHtml ? "is-pure-zoom" : ""}" style="--tc:${esc(accentColor)}">
          ${
            activeQText || activeCluesStripHtml
              ? `<div class="spotlight-question-banner ${activeMod ? `has-hidden-mod mod-${esc(activeMod.type)}` : ""}" style="--tc:${esc(accentColor)}">
                  <div class="spotlight-q-head">
                    <span class="section-pill" style="margin-bottom:0">${esc(activeQBadge)}</span>
                    ${isBingoQ && (state.runtime.bingoStealMode || stealOffer) ? `<span class="steal-badge">🦊 KRADZIEŻ</span>` : ""}
                    ${hintBadge}
                    ${peekBtnHtml}
                  </div>
                  ${hiddenModBannerHtml}
                  <div class="qtimer-mount" id="spotlight-qtimer">${buildQTimerHtml()}</div>
                  ${stealBannerHtml}
                  ${activeQText && !activeCluesStripHtml ? `<div class="big-question-text">${esc(activeQText)}</div>` : ""}
                  ${activeCluesStripHtml}
                  ${activeAbcdHtml}
                  ${activeMediaHtml}
                  ${showHostPeek && activeAText ? `<div class="host-peek-answer-box host-only" id="sp-peek-box"><span class="peek-tag">🔒 TYLKO HOST</span><div class="answer-formatted-wrap">${formatAnswerDisplayHtml(activeAText)}</div></div>` : ""}
                  ${showAns && activeAText ? `<div class="answer-reveal-box" id="sp-answer-box"><div class="answer-formatted-wrap">${formatAnswerDisplayHtml(activeAText)}</div></div>` : ""}
                </div>`
              : `<div style="display:flex;justify-content:center;margin-bottom:4px">${peekBtnHtml}</div>`
          }
          ${broadcastHtml}
          ${hostDockHtml}
        </div>
      `;
      if (estSnap && estSnap.inSpotlight) restoreFocusedEstimateInput(estSnap);
      if (didSwitchTarget) triggerSpotlightSwitchAnim(box);
      syncSpotlightBoardPeekUI();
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
    renderPodiumModal(false);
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
      isBuzzerAllowed: () => state.runtime.view === "clues" && !state.runtime.cluesAnswerShown && getCluesBuzzerLockRemainingMs() <= 0,
      isSuggestionAllowed: (teamIdx, kind) => {
        if (teamIdx !== 0 && teamIdx !== 1) return false;
        const view = state.runtime.view;
        const ctrlIdx = Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0);
        if (kind === "bingo" || (view === "bingo" && kind !== "lifeline")) {
          if (state.runtime.bingoStealOffer?.phase === "offer") return false;
          if (state.runtime.bingoStealOffer?.phase === "answering") {
            return Number(state.runtime.bingoStealOffer.rivalTeamIdx) === teamIdx;
          }
          return ctrlIdx === teamIdx;
        }
        if (kind === "numbers" || view === "numbers") {
          return ctrlIdx === teamIdx;
        }
        return true;
      },
      onToast: (m, c) => toast(m, c),
      onRemoteToast: (m, c) => toast(m, c),
      onVoiceActivity: (slotKey, speaking, _level) => {
        if (!slotKey) return;
        const safeKey = String(slotKey).replace(/"/g, '\\"');
        const isSp = Boolean(speaking);
        $$(`[data-voice-slot="${safeKey}"], [data-cam-slot="${safeKey}"]`).forEach((el) => {
          el.classList.toggle("is-speaking", isSp);
          const frame = el.closest(".cam-avatar-frame, .spotlight-cam-wrap, .cam-box");
          if (frame) frame.classList.toggle("is-speaking", isSp);
        });
      },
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
        // Auto-anuluj niedokończony wybór karty w Numerkach, jeśli Kapitan tej drużyny się rozłączył / stracił Kapitana!
        let cancelledNumAct = false;
        const cna = state.runtime.captainNumbersAction;
        if (window.TurniejNet?.isHost() && cna && cna.hadConnectedCaptain) {
          const stillHasCap = peers.some((p) => p.teamIdx === Number(cna.teamIdx) && p.isCaptain);
          if (!stillHasCap) {
            cancelledNumAct = cancelCaptainNumbersAction({ refund: true, reason: "disconnect" });
          }
        }
        saveState(!cancelledNumAct);
        renderPlayersDocks();
        renderLobby();
        if (cancelledNumAct && state.runtime.view === "numbers") renderNumbersGame();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        if (state.runtime.podiumOpen) renderPodiumModal(false);
      },
      onTeamImageUpdate: (teamIdx, dataUrl) => {
        const team = state.config.teams[teamIdx];
        if (!team) return;
        team.image = dataUrl;
        saveState();
        renderScoreboardBar();
        renderPlayersDocks();
        renderLobby();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        if (state.runtime.podiumOpen) renderPodiumModal(false);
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
      onFocusStatusUpdate: () => {
        if (!window.TurniejNet?.isHost()) return;
        $$("[data-away-badge]").forEach((el) => {
          const slot = el.dataset.awayBadge;
          const isAway = Boolean(window.TurniejNet?.getSlotFocusAway(slot));
          el.classList.toggle("hidden", !isAway);
        });
      },
      onSecretPeekUpdate: () => {
        renderSecretPeekBanner();
        if (state.runtime.view === "numbers") renderNumbersGame();
        if (state.runtime.view === "clues") {
          renderFourClues();
          if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        }
      },
      onSuggestionUpdate: () => {
        applySuggestionsToDOM();
      },
      onCaptainAuctionAction: (teamIdx, playerName, payload) => {
        handleCaptainAuctionAction(teamIdx, playerName, payload);
      },
      onCaptainAnswerInput: (teamIdx, playerName, payload) => {
        handleCaptainAnswerInput(teamIdx, playerName, payload);
      },
      onCaptainNumbersPick: (teamIdx, playerName, tileId) => {
        executeCaptainNumbersPick(teamIdx, playerName, tileId);
      },
      onPlayerUseLifeline: (teamIdx, playerName, mode, lIdx) => {
        executeLifelineToggle(teamIdx, mode, lIdx, { fromPlayer: true, actorName: playerName });
      },
      onRemoteSplash: ({ teamIdx, delta, reason }) => showScoreSplash(teamIdx, delta, reason, false),
      onRemoteAnswerSplash: (payload) => showAnswerRevealSplash({ ...payload, broadcast: false }),
      onRemoteFx: ({ count, colors, fxType }) => confetti.burst(count, colors, fxType, false),
      onStateSync: (pubState) => {
        const prevScores = [state?.config?.teams?.[0]?.score ?? 0, state?.config?.teams?.[1]?.score ?? 0];
        const prevOwners = { ...(state?.runtime?.bingoOwners || {}) };
        const prevClues = [...(state?.runtime?.cluesRevealed || [])];
        const prevNumRev = { ...(state?.runtime?.numbersRevealed || {}) };
        const wasPodiumOpen = Boolean(state?.runtime?.podiumOpen);

        state = pubState;
        ensureActiveBoostArrays(state.runtime);
        if (!Array.isArray(state.runtime.numbersExtraPickQueue)) state.runtime.numbersExtraPickQueue = [];
        if (!state.runtime.auctionBidPulseId) lastAnimatedBidPulseId = 0;
        if (!state.runtime.lastLifelinePulse) lastAnimatedLifelinePulseId = 0;
        activeBingoCellKey = state.runtime.bingoActiveKey || null;
        if (state.runtime.activeControlTeamIdx === 0 || state.runtime.activeControlTeamIdx === 1) {
          activeControlTeamIdx = state.runtime.activeControlTeamIdx;
        }
        const nextQSig = getActiveQuestionSignature();
        if (nextQSig !== lastRenderedQuestionKey) {
          lastRenderedQuestionKey = nextQSig;
          orderSelectedIdx = null;
          orderDragIdx = null;
          pairSelectedLeft = null;
          lastLocalEstimateInputAt = 0;
          localBoardPeek = false;
        } else {
          if (orderSelectedIdx !== null && (!Array.isArray(state.runtime.orderBlocks) || !state.runtime.orderBlocks[orderSelectedIdx] || state.runtime.orderBlocks[orderSelectedIdx].locked)) {
            orderSelectedIdx = null;
          }
          if (pairSelectedLeft !== null && Array.isArray(state.runtime.pairLockedLefts) && state.runtime.pairLockedLefts.includes(pairSelectedLeft)) {
            pairSelectedLeft = null;
          }
        }
        if (!state.runtime.spotlight) localBoardPeek = false;
        if (Number(state.runtime?.cluesFirstLockRemainingMs || 0) > 0) {
          state.runtime.cluesFirstLockUntil = Date.now() + Number(state.runtime.cluesFirstLockRemainingMs);
        } else if (!state.runtime?.cluesFirstLockUntil || Number(state.runtime.cluesFirstLockUntil) <= Date.now()) {
          state.runtime.cluesFirstLockUntil = 0;
        }
        lastCluesLockWholeSec = getCluesBuzzerLockRemainingSec();
        const remQ = getQTimerRemainingSec();
        if (remQ > 0.5 || !state.runtime.qTimer?.running) qTimerExpiredNotified = false;
        lastQTimerWholeSec = Math.ceil(remQ);
        const remA = getAuctionTimerRemainingSec();
        if (remA > 0.5 || !state.runtime.auctionTimer?.running) auctionTimerExpiredNotified = false;
        lastAuctionTimerWholeSec = Math.ceil(remA);

        // Wykryj nowo odsłonięte elementy, żeby u graczy też zagrały animacje!
        Object.keys(state.runtime.bingoOwners || {}).forEach((k) => {
          if (state.runtime.bingoOwners[k] !== prevOwners[k]) lastClaimedBingoKey = k;
        });
        (state.runtime.cluesRevealed || []).forEach((v, i) => {
          if (v && !prevClues[i]) lastUnblurredClueIdx = i;
        });
        Object.keys(state.runtime.numbersRevealed || {}).forEach((id) => {
          if (state.runtime.numbersRevealed[id] && !prevNumRev[id]) lastRevealedNumTileId = Number(id);
        });

        applyThemeColors();
        applyFocusMode();
        renderHeader();
        renderScoreboardBar();
        switchView(state.runtime.view || "lobby", true);
        renderSpotlight();
        renderPodiumModal(Boolean(state.runtime.podiumOpen && !wasPodiumOpen));
        syncToolsFromState();
        renderAllQTimers();
        syncAuctionTimerDOM();
        syncPlayerFocusNow();

        // Sypanie się punktów u graczy przy zmianie wyniku!
        for (let i = 0; i < 2; i++) {
          const cur = Number(state.config.teams[i]?.score ?? 0);
          const diff = cur - prevScores[i];
          if (diff !== 0) spawnScoreShower(i, diff);
        }
      }
    });
  }

  // -------------------- EKRAN WEJŚCIOWY (CZYSTY WYBÓR DRUŻYNY + PROBE + AUTORYZACJA HOSTA) --------------------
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
      micBtn.title = getMicButtonTooltip("Mikrofon");
    }
    if (avBtn) {
      avBtn.classList.toggle("btn-success", camOn && micOn);
      avBtn.classList.toggle("btn-primary", !(camOn && micOn));
    }
  }

  function executeLifelineToggle(tIdx, mode, lIdx, { fromPlayer = false, actorName = null } = {}) {
    if (!window.TurniejNet?.isHost()) return false;
    const team = state.config.teams[tIdx];
    const resolvedMode = mode || getActiveLifelineMode();
    const ll = team ? getTeamLifelines(team, resolvedMode)[lIdx] : null;
    if (!ll) return false;

    const prevCharges = getLifelineCharges(ll);
    const notifyReject = (msg) => {
      SoundFX.wrong();
      if (fromPlayer) announceTeam(tIdx, msg, "#fbbf24", "wrong");
      else toast(msg, "#fbbf24");
    };
    if (fromPlayer) {
      // Gracz (wyłącznie Kapitan!) może aktywować TYLKO w swojej turze / fazie / timingu PRZED-W TRAKCIE i NIGDY nie może odklikać zużytego koła!
      const access = getLifelineAccessState(tIdx, resolvedMode, ll, { viewerTeamIdx: tIdx, viewerIsCaptain: true });
      if (!access.allowed) {
        if (access.reason === "turn-locked" || access.reason === "phase-locked") {
          notifyReject(access.tip);
        }
        return false;
      }
      if (isDoubleLifeline(ll) && getTeamMultiplier(tIdx) === 2) {
        notifyReject(`⚡ ${team.name}: Mnożnik 2× jest już aktywny!`);
        return false;
      }
      if (isShieldLifeline(ll) && hasTeamShield(tIdx)) {
        notifyReject(`🛡️ ${team.name}: Tarcza jest już aktywna!`);
        return false;
      }
    } else if (!ll.used) {
      // Host również respektuje zasady PRZED / W TRAKCIE oraz fazy Targu przy aktywacji koła!
      const hostAccess = getLifelineAccessState(tIdx, resolvedMode, ll, { asHost: true });
      if (!hostAccess.allowed) {
        notifyReject(hostAccess.tip);
        return false;
      }
      if (isDoubleLifeline(ll) && getTeamMultiplier(tIdx) === 2) {
        notifyReject(`⚡ ${team.name}: Mnożnik 2× jest już aktywny!`);
        return false;
      }
      if (isShieldLifeline(ll) && hasTeamShield(tIdx)) {
        notifyReject(`🛡️ ${team.name}: Tarcza jest już aktywna!`);
        return false;
      }
    }

    let wasActivated = false;
    if (ll.used) {
      if (fromPlayer) return false;
      if (!confirm(`Przywrócić zużyte koło ratunkowe „${ll.name}” dla ${team.name}?`)) return false;
      ll.used = false;
      ll.charges = 1;
      wasActivated = false;
    } else if (prevCharges > 1) {
      ll.charges = prevCharges - 1;
      ll.used = false;
      wasActivated = true;
    } else {
      ll.charges = 0;
      ll.used = true;
      wasActivated = true;
    }

    const whoLabel = actorName ? `${actorName} (${team.icon} ${team.name})` : `${team.icon} ${team.name}`;
    let announcedPublic = false;
    const refundLifelineCharge = () => {
      ll.used = false;
      ll.charges = Math.max(1, prevCharges);
      wasActivated = false;
    };

    // 1. ⚡ Punkty x2 — automatyczne podwojenie najbliższych punktów (niezależnie per drużyna!)
    if (isDoubleLifeline(ll)) {
      if (wasActivated) {
        setTeamDouble(tIdx, true);
        announceAll(`⚡ ${whoLabel}: Mnożnik 2× PKT AKTYWNY!`, "#fbbf24", "lifeline");
        announcedPublic = true;
      } else {
        setTeamDouble(tIdx, false);
      }
    }

    // 2. 🛡️ Druga Szansa / Bezpieczny Zakład — automatyczna Tarcza chroniąca przed ujemnymi punktami (per drużyna!)
    if (isShieldLifeline(ll)) {
      if (wasActivated) {
        setTeamShield(tIdx, true);
        announceAll(`🛡️ ${whoLabel}: TARCZA AKTYWNA (brak minusa przy błędzie)!`, "#38bdf8", "lifeline");
        announcedPublic = true;
      } else {
        setTeamShield(tIdx, false);
      }
    }

    // 3. ⏱️ +15s Czasu — automatycznie dodaje 15 sekund (z ochroną przed użyciem poza pytaniem lub przez rywala w Licytacji!)
    if (isExtraTimeLifeline(ll) && wasActivated) {
      if (!isQuestionActive()) {
        refundLifelineCharge();
        notifyReject("⏱️ +15s Czasu można użyć tylko podczas aktywnego pytania — koło NIE zostało zużyte!");
      } else if (
        fromPlayer &&
        state.runtime.view === "auction" &&
        state.runtime.auctionStage === "question" &&
        state.runtime.auctionLeaderIdx !== null &&
        state.runtime.auctionLeaderIdx !== tIdx
      ) {
        refundLifelineCharge();
        notifyReject("⏱️ +15s może dodać tylko drużyna odpowiadająca na wylicytowane pytanie — koło NIE zostało zużyte!");
      } else {
        addQuestionTimerSeconds(15, true);
        announceAll(`⏱️ ${whoLabel} dodał +15s czasu!`, "#38bdf8", "lifeline");
        announcedPublic = true;
      }
    }

    // 4. 💡 Podpowiedź 50/50 — inteligentna obsługa ABCD, Bloczki, Pary, Strzał w cel + ochrona przed zmarnowaniem na P/F, Kradzieży i otwartych!
    if (isHintLifeline(ll)) {
      const activeItem = state.runtime.bingoActiveKey
        ? state.config.bingo.cells[state.runtime.bingoActiveKey]
        : state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId
        ? state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId)
        : null;
      if (wasActivated) {
        const validOpts = getItemOptionsList(activeItem);
        const validOrder = getItemOrderList(activeItem);
        const validPairs = getItemMatchPairs(activeItem);
        const isAlreadyCheckedOrRevealed = Boolean(
          (state.runtime.bingoActiveKey && state.runtime.bingoAnswerShown) ||
          (!state.runtime.bingoActiveKey && state.runtime.view === "auction" && state.runtime.auctionAnswerShown) ||
          state.runtime.orderCheckResult ||
          state.runtime.pairCheckResult ||
          state.runtime.estimateChecked ||
          (activeItem && hasLuckGame(activeItem) && state.runtime.luckState?.resolved)
        );
        if (state.runtime.bingoStealOffer?.phase === "offer") {
          refundLifelineCharge();
          notifyReject("💡 Najpierw zdecydujcie o Kradzieży — 50/50 NIE zostało zużyte!");
        } else if (isAlreadyCheckedOrRevealed) {
          refundLifelineCharge();
          notifyReject("💡 Pytanie zostało już sprawdzone lub odsłonięte — 50/50 NIE zostało zużyte!");
        } else if (fromPlayer && state.runtime.bingoStealOffer?.phase === "answering" && state.runtime.bingoStealOffer.rivalTeamIdx !== tIdx) {
          refundLifelineCharge();
          notifyReject("💡 Podczas próby Kradzieży 50/50 może użyć tylko drużyna kradnąca — koło NIE zostało zużyte!");
        } else if (
          fromPlayer &&
          state.runtime.view === "auction" &&
          state.runtime.auctionStage === "question" &&
          state.runtime.auctionLeaderIdx !== null &&
          state.runtime.auctionLeaderIdx !== tIdx
        ) {
          refundLifelineCharge();
          notifyReject("💡 50/50 może użyć tylko drużyna odpowiadająca na wylicytowane pytanie — koło NIE zostało zużyte!");
        } else if (activeItem && hasTrueFalse(activeItem)) {
          refundLifelineCharge();
          notifyReject("💡 50/50 nie działa na Prawda/Fałsz (są tylko 2 opcje) — koło NIE zostało zużyte!");
        } else if (activeItem && hasLuckGame(activeItem)) {
          const ls = state.runtime.luckState;
          if (ls && !ls.resolved && (ls.kind === "chests3" || ls.kind === "vaults4") && Array.isArray(ls.items)) {
            const trapIdx = ls.items.findIndex((it) => !it.eliminated && (it.win === false || Number(it.pts || 0) < 0));
            if (trapIdx >= 0) {
              state.runtime.activeHintUsed = { teamIdx: tIdx, label: `${whoLabel}: ${ll.name}` };
              ls.items[trapIdx].eliminated = true;
              const elimAct = `${ls.kind === "vaults4" ? "vault" : "chest"}:${trapIdx}`;
              if (ls.pendingAct === elimAct) ls.pendingAct = null;
              announceAll(`💡 ${whoLabel}: wyeliminowano pułapkę (#${trapIdx + 1})!`, "#fbbf24", "lifeline");
              announcedPublic = true;
            } else {
              refundLifelineCharge();
              notifyReject("💡 Nie ma już pułapek do wykreślenia — koło NIE zostało zużyte!");
            }
          } else {
            refundLifelineCharge();
            notifyReject("💡 50/50 nie działa w tej mini-grze Szczęścia — koło NIE zostało zużyte!");
          }
        } else if (activeItem && validOrder.length >= 2 && Array.isArray(state.runtime.orderBlocks) && state.runtime.orderBlocks.length === validOrder.length) {
          const unlockedOrderCount = state.runtime.orderBlocks.filter((b) => !b.locked).length;
          if (unlockedOrderCount <= 1) {
            refundLifelineCharge();
            notifyReject("💡 Kolejność jest już prawie całkowicie odsłonięta — 50/50 NIE zostało zużyte!");
          } else {
            state.runtime.activeHintUsed = { teamIdx: tIdx, label: `${whoLabel}: ${ll.name}` };
            const n = validOrder.length;
            const alreadyLockedIdx = new Set(state.runtime.orderBlocks.map((b, i) => (b.locked ? i : -1)).filter((i) => i >= 0));
            const lockCount = Math.max(1, Math.floor(n / 2));
            const candidateOrder = [0, n - 1, ...Array.from({ length: Math.max(0, n - 2) }, (_, k) => k + 1)];
            const newlyPicked = [];
            for (const idx of candidateOrder) {
              if (!alreadyLockedIdx.has(idx) && newlyPicked.length < lockCount && alreadyLockedIdx.size + newlyPicked.length < n - 1) {
                newlyPicked.push(idx);
              }
            }
            const lockedSet = new Set([...alreadyLockedIdx, ...newlyPicked]);
            const lockedTexts = new Set([...lockedSet].map((ti) => validOrder[ti]));
            const remainingBlocks = state.runtime.orderBlocks.filter((b) => !lockedTexts.has(b.text)).map((b) => ({ text: b.text, locked: false }));
            const nextBlocks = new Array(n);
            let rCursor = 0;
            for (let i = 0; i < n; i++) {
              if (lockedSet.has(i)) {
                nextBlocks[i] = { text: validOrder[i], locked: true };
              } else {
                nextBlocks[i] = remainingBlocks[rCursor++] || { text: validOrder[i], locked: false };
              }
            }
            state.runtime.orderBlocks = nextBlocks;
            state.runtime.orderCheckResult = null;
            orderSelectedIdx = null;
            announceAll(`💡 ${whoLabel}: ustawiono i zablokowano ${newlyPicked.length} bloczki!`, "#fbbf24", "lifeline");
            announcedPublic = true;
          }
        } else if (activeItem && validPairs.length >= 2 && Array.isArray(state.runtime.pairRightOrder) && state.runtime.pairRightOrder.length === validPairs.length) {
          const n = validPairs.length;
          const lockCount = Math.max(1, Math.floor(n / 2));
          const alreadyLocked = new Set(state.runtime.pairLockedLefts || []);
          const unlocked = Array.from({ length: n }, (_, i) => i).filter((i) => !alreadyLocked.has(i));
          const toLock = unlocked.slice(0, Math.min(lockCount, Math.max(0, unlocked.length - 1)));
          if (toLock.length === 0) {
            refundLifelineCharge();
            notifyReject("💡 Pary są już podpowiedziane — 50/50 NIE zostało zużyte!");
          } else {
            state.runtime.activeHintUsed = { teamIdx: tIdx, label: `${whoLabel}: ${ll.name}` };
            const links = { ...(state.runtime.pairLinks || {}) };
            toLock.forEach((pIdx) => {
              const targetR = state.runtime.pairRightOrder.indexOf(validPairs[pIdx].right);
              if (targetR >= 0) {
                Object.keys(links).forEach((k) => {
                  if (Number(links[k]) === targetR && Number(k) !== pIdx) delete links[k];
                });
                links[pIdx] = targetR;
                alreadyLocked.add(pIdx);
              }
            });
            state.runtime.pairLinks = links;
            state.runtime.pairLockedLefts = [...alreadyLocked];
            state.runtime.pairCheckResult = null;
            pairSelectedLeft = null;
            announceAll(`💡 ${whoLabel}: połączono i zablokowano ${toLock.length} pewne pary!`, "#fbbf24", "lifeline");
            announcedPublic = true;
          }
        } else if (activeItem && hasEstimateQuestion(activeItem)) {
          if (state.runtime.estimateHintUsed) {
            refundLifelineCharge();
            notifyReject("💡 50/50 zostało już użyte w tym pytaniu — koło NIE zostało zużyte!");
          } else {
            state.runtime.activeHintUsed = { teamIdx: tIdx, label: `${whoLabel}: ${ll.name}` };
            state.runtime.estimateHintUsed = true;
            const est = activeItem.estimate;
            const target = Number(est.target);
            const baseTol = Math.abs(Number(est.tolerance || 10));
            const spread = Math.max(baseTol * 2, Math.round(Math.abs(target) * 0.18));
            const offset = Math.round((Math.random() * 0.5 + 0.25) * spread);
            const low = Math.round(target - offset);
            const high = Math.round(low + spread * 1.45);
            state.runtime.estimateHintRange = [low, high];
            announceAll(`💡 ${whoLabel}: margines błędu ×2 (±${baseTol * 2}) + zakres (${low}–${high})!`, "#fbbf24", "lifeline");
            announcedPublic = true;
          }
        } else if (activeItem && validOpts.length >= 2) {
          const cor = String(activeItem.correctOption || "").toUpperCase();
          const alreadyElim = new Set(state.runtime.abcdEliminated || []);
          const remaining = validOpts.filter((o) => !alreadyElim.has(o.letter));
          const wrongs = remaining.filter((o) => !cor || o.letter !== cor).map((o) => o.letter);
          if (wrongs.length === 0) {
            refundLifelineCharge();
            notifyReject("💡 Brak błędnych opcji do wykreślenia — 50/50 NIE zostało zużyte!");
          } else {
            state.runtime.activeHintUsed = { teamIdx: tIdx, label: `${whoLabel}: ${ll.name}` };
            for (let i = wrongs.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [wrongs[i], wrongs[j]] = [wrongs[j], wrongs[i]];
            }
            const toElimCount = Math.max(1, Math.min(wrongs.length, Math.floor(remaining.length / 2)));
            const newlyElim = wrongs.slice(0, toElimCount);
            state.runtime.abcdEliminated = [...alreadyElim, ...newlyElim];
            if (state.runtime.abcdEliminated.includes(state.runtime.abcdSelected)) {
              state.runtime.abcdSelected = null;
            }
            announceAll(`💡 ${whoLabel}: wykreślono połowę błędnych opcji (${newlyElim.length})!`, "#fbbf24", "lifeline");
            announcedPublic = true;
          }
        } else {
          refundLifelineCharge();
          notifyReject("💡 50/50 nie działa na pytaniach otwartych bez opcji — koło NIE zostało zużyte!");
        }
      } else {
        if (state.runtime.activeHintUsed?.teamIdx === tIdx) state.runtime.activeHintUsed = null;
        state.runtime.abcdEliminated = [];
        if (Array.isArray(state.runtime.orderBlocks)) {
          state.runtime.orderBlocks = state.runtime.orderBlocks.map((b) => ({ ...b, locked: false }));
        }
        state.runtime.pairLockedLefts = [];
        state.runtime.estimateHintUsed = false;
        state.runtime.estimateHintRange = null;
      }
    }

    // 5. 🔄 Zmiana Pytania (Bingo) — podmienia pytanie W MIEJSCU z puli bingo.backupQuestions (bez odkrywania innych pól planszy!)
    if (isSwapQuestionLifeline(ll) && wasActivated) {
      if (!state.runtime.bingoActiveKey) {
        refundLifelineCharge();
        notifyReject("🔄 Zmiana Pytania wymaga otwartego pola Bingo — koło NIE zostało zużyte!");
      } else if (state.runtime.bingoStealOffer) {
        refundLifelineCharge();
        notifyReject("🔄 Nie można zmienić pytania podczas Kradzieży — koło NIE zostało zużyte!");
      } else {
        const swapped = swapBingoQuestionInPlace(state.runtime.bingoActiveKey, tIdx, whoLabel);
        if (swapped.ok) {
          announcedPublic = true;
        } else {
          refundLifelineCharge();
          notifyReject(swapped.reason || "🔄 Brak pytań zapasowych — koło NIE zostało zużyte!");
        }
      }
    }

    // 6. 🔍 Ekstra Materiał (4 Materiały) — odsłania następny materiał TAJNIE TYLKO drużynie, która go użyła!
    if (isExtraClueLifeline(ll)) {
      const hostClues = window.TurniejNet?.getHostSecretClues() || { 0: [], 1: [] };
      if (wasActivated) {
        if (state.runtime.view !== "clues") {
          refundLifelineCharge();
          notifyReject("🔍 Ekstra Materiał działa tylko w trybie „4 Materiały” — koło NIE zostało zużyte!");
        } else if (state.runtime.cluesAnswerShown) {
          refundLifelineCharge();
          notifyReject("🔍 Ta runda została już rozstrzygnięta — Ekstra Materiał NIE został zużyty!");
        } else {
          const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex];
          const alreadyForTeam = new Set((hostClues[tIdx] || []).map((x) => x.clueIdx));
          const nextHiddenIdx = [0, 1, 2, 3].find((i) => !state.runtime.cluesRevealed[i] && !alreadyForTeam.has(i));
          if (round && nextHiddenIdx !== undefined) {
            lastUnblurredClueIdx = nextHiddenIdx;
            window.TurniejNet?.hostAddSecretClue(tIdx, nextHiddenIdx, round.clues[nextHiddenIdx]);
            announceAll(`🔍 ${whoLabel} odsłonił tajny Ekstra Materiał (#${nextHiddenIdx + 1})!`, team.color, "lifeline");
            announcedPublic = true;
          } else {
            refundLifelineCharge();
            notifyReject("🔍 Wszystkie materiały w tej rundzie są już odsłonięte — koło NIE zostało zużyte!");
          }
        }
      } else {
        const teamList = hostClues[tIdx] || [];
        if (teamList.length) {
          const lastItem = teamList[teamList.length - 1];
          window.TurniejNet?.hostRemoveSecretClue(tIdx, lastItem.clueIdx);
          toast(`🙈 Cofnięto tajny materiał #${lastItem.clueIdx + 1} dla ${team.name}!`, "#94a3b8");
        }
      }
    }

    // 7. 👁️ Tajny Podgląd (Numerki — wyłącznie Stół Targowania, Kapitan SAM klika kartę!)
    if (isSecretPeekLifeline(ll) && wasActivated) {
      const hostPeeksForTeam = (window.TurniejNet?.getHostSecretPeeks() || { 0: [], 1: [] })[tIdx] || [];
      const hasPeekableTradeTile = state.config.numbersGame.tiles.some(
        (t) =>
          !state.runtime.numbersRevealed[t.id] &&
          (state.runtime.numbersClaims[t.id] === 0 || state.runtime.numbersClaims[t.id] === 1) &&
          !hostPeeksForTeam.some((x) => x.tileId === t.id)
      );
      if (state.runtime.view !== "numbers" || state.runtime.numbersPhase !== "trade") {
        refundLifelineCharge();
        notifyReject("👁️ Tajny Podgląd działa wyłącznie na Stole Targowania (faza 2) — koło NIE zostało zużyte!");
      } else if (state.runtime.captainNumbersAction) {
        refundLifelineCharge();
        notifyReject("⏳ Trwa już wybór karty z innego koła — poczekaj chwilę! Koło NIE zostało zużyte.");
      } else if (!hasPeekableTradeTile) {
        refundLifelineCharge();
        notifyReject("👁️ Brak niepodejrzanych zakrytych kart na Stole Targowania — koło NIE zostało zużyte!");
      } else {
        const hasOnlineCap = Boolean(window.TurniejNet?.getConnectedPeers?.().some((p) => p.teamIdx === tIdx && p.isCaptain));
        numbersActionMode = null;
        state.runtime.captainNumbersAction = {
          kind: "secret-peek",
          teamIdx: tIdx,
          firstTileId: null,
          lIdx,
          hadConnectedCaptain: Boolean(fromPlayer || hasOnlineCap)
        };
        announceAll(`👁️ ${whoLabel} aktywował Tajny Podgląd — Kapitan wybiera kartę na stole!`, team.color, "lifeline");
        announcedPublic = true;
      }
    }

    // 8. 🔒 Blokada Karty (Numerki — wyłącznie Stół Targowania, Kapitan SAM klika swoją kartę!)
    if (isLockCardLifeline(ll) && wasActivated) {
      const lockedSet = new Set(state.runtime.numbersLockedTileIds || []);
      const hasOwnUnlockable = state.config.numbersGame.tiles.some(
        (t) => !state.runtime.numbersRevealed[t.id] && state.runtime.numbersClaims[t.id] === tIdx && !lockedSet.has(t.id)
      );
      if (state.runtime.view !== "numbers" || state.runtime.numbersPhase !== "trade") {
        refundLifelineCharge();
        notifyReject("🔒 Blokada Karty działa wyłącznie na Stole Targowania (faza 2) — koło NIE zostało zużyte!");
      } else if (state.runtime.captainNumbersAction) {
        refundLifelineCharge();
        notifyReject("⏳ Trwa już wybór karty z innego koła — poczekaj chwilę! Koło NIE zostało zużyte.");
      } else if (!hasOwnUnlockable) {
        refundLifelineCharge();
        notifyReject(`🔒 ${team.name} nie ma zakrytej, niezablokowanej własnej karty — koło NIE zostało zużyte!`);
      } else {
        const hasOnlineCap = Boolean(window.TurniejNet?.getConnectedPeers?.().some((p) => p.teamIdx === tIdx && p.isCaptain));
        numbersActionMode = null;
        state.runtime.captainNumbersAction = {
          kind: "lock",
          teamIdx: tIdx,
          firstTileId: null,
          lIdx,
          hadConnectedCaptain: Boolean(fromPlayer || hasOnlineCap)
        };
        announceAll(`🔒 ${whoLabel} aktywował Blokadę Karty — Kapitan wybiera swoją kartę!`, "#fbbf24", "lifeline");
        announcedPublic = true;
      }
    }

    // 9. 🔄 Wymuszona Wymiana (Numerki — wyłącznie Stół Targowania, Kapitan SAM wybiera swoją i kartę rywali!)
    if (isForceSwapLifeline(ll) && wasActivated) {
      const lockedSet = new Set(state.runtime.numbersLockedTileIds || []);
      const hasOwnSwappable = state.config.numbersGame.tiles.some(
        (t) => !state.runtime.numbersRevealed[t.id] && state.runtime.numbersClaims[t.id] === tIdx && !lockedSet.has(t.id)
      );
      const hasRivalSwappable = state.config.numbersGame.tiles.some(
        (t) => !state.runtime.numbersRevealed[t.id] && state.runtime.numbersClaims[t.id] === 1 - tIdx && !lockedSet.has(t.id)
      );
      if (state.runtime.view !== "numbers" || state.runtime.numbersPhase !== "trade") {
        refundLifelineCharge();
        notifyReject("🔄 Wymuszona Wymiana działa wyłącznie na Stole Targowania (faza 2) — koło NIE zostało zużyte!");
      } else if (state.runtime.captainNumbersAction) {
        refundLifelineCharge();
        notifyReject("⏳ Trwa już wybór karty z innego koła — poczekaj chwilę! Koło NIE zostało zużyte.");
      } else if (!hasOwnSwappable || !hasRivalSwappable) {
        refundLifelineCharge();
        notifyReject("🔄 Obie drużyny muszą mieć co najmniej 1 zakrytą, niezablokowaną kartę — koło NIE zostało zużyte!");
      } else {
        const hasOnlineCap = Boolean(window.TurniejNet?.getConnectedPeers?.().some((p) => p.teamIdx === tIdx && p.isCaptain));
        numbersActionMode = null;
        state.runtime.captainNumbersAction = {
          kind: "force-swap",
          teamIdx: tIdx,
          firstTileId: null,
          lIdx,
          hadConnectedCaptain: Boolean(fromPlayer || hasOnlineCap)
        };
        announceAll(`🔄 ${whoLabel} aktywował Wymuszoną Wymianę — Kapitan wybiera swoją kartę i kartę rywali!`, "#fbbf24", "lifeline");
        announcedPublic = true;
      }
    }

    if (wasActivated) {
      if (!announcedPublic) {
        announceAll(`${ll.icon || "⭐"} ${whoLabel} aktywował koło: ${ll.name}!`, team.color, "lifeline");
      }
      state.runtime.lastLifelinePulse = {
        id: Number(state.runtime.lastLifelinePulse?.id || 0) + 1,
        teamIdx: tIdx,
        mode: resolvedMode,
        lIdx
      };
    }

    saveState();
    renderScoreboardBar();
    renderPlayersDocks();
    renderLobby();
    if (state.runtime.view === "clues") renderFourClues();
    if (state.runtime.view === "auction") renderAuction();
    if (state.runtime.view === "numbers") renderNumbersGame();
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (wasActivated) {
      SoundFX.lifeline();
      confetti.burst(55, [team.color, "#fbbf24"]);
    } else SoundFX.click();
    return wasActivated;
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

  async function attemptHostLogin() {
    const inp = $("#gate-host-password");
    const val = (inp?.value || "").trim();
    const enteredHash = await hashHostSecret(val);
    if (enteredHash !== HOST_PASS_HASH) {
      $("#gate-host-error").classList.remove("hidden");
      SoundFX.wrong();
      return;
    }
    sessionStorage.setItem(HOST_AUTH_SESSION_KEY, HOST_PASS_HASH);
    if (inp) {
      inp.value = "";
      inp.blur();
    }
    blurActiveFocus(true);
    $("#gate-host-error").classList.add("hidden");
    $("#entry-gate").classList.add("hidden");
    window.TurniejNet?.unlockHostRole();
    state = loadState();
    activeControlTeamIdx = Number(state.runtime?.activeControlTeamIdx || 0);
    auctionTimeLeft = state.config.auction.timerSeconds || 10;
    localBoardPeek = false;
    renderAll();
    switchView(state.runtime.view || "lobby", true);
    SoundFX.correct();
    toast("🔓 Odblokowano Panel Gospodarza!", "#10b981");
  }

  // -------------------- GLOBALNY DELEGAT KLIKNIĘĆ --------------------
  document.addEventListener("click", async (e) => {
    const drawer = $("#host-menu-drawer");
    if (drawer && !drawer.classList.contains("hidden") && !e.target.closest(".host-menu-wrap")) {
      drawer.classList.add("hidden");
    }

    const target = e.target.closest(
      "button, [data-bingo-cell], [data-clue-reveal], [data-auction-pick-cat], [data-num-tile], [data-toggle-lifeline], [data-zoom-media], [data-goto], [data-score-custom], [data-select-active-team], [data-abcd-pick], [data-order-slot], [data-direct-edit-avatar], [data-direct-edit-logo], [data-edit-steals], [data-score-nudge], [data-edit-wallet], [data-edit-streak], [data-wallet-nudge], [data-streak-nudge], [data-streak-set], [data-toggle-board-peek]"
    );
    if (!target) return;
    // Zawsze zdejmuj fokus z klikniętych przycisków, żeby skróty (Enter/Tab/Spacja) działały OD RAZU!
    setTimeout(() => blurActiveFocus(false), 0);

    // Bezpośrednie kliknięcie w Avatar lub Logo Drużyny -> wybór pliku + Kadrowanie!
    if (target.dataset.directEditAvatar) {
      pendingDirectCropRequest = { kind: "avatar", target: target.dataset.directEditAvatar };
      const inp = $("#direct-image-crop-input");
      if (inp) {
        inp.value = "";
        inp.click();
      }
      return;
    }
    if (target.dataset.directEditLogo !== undefined) {
      pendingDirectCropRequest = { kind: "logo", teamIdx: Number(target.dataset.directEditLogo) };
      const inp = $("#direct-image-crop-input");
      if (inp) {
        inp.value = "";
        inp.click();
      }
      return;
    }

    // Ręczna moderacja ilości Kradzieży (Steal) drużyny przez Hosta
    if (target.dataset.editSteals !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const tIdx = Number(target.dataset.editSteals);
      const team = state.config.teams[tIdx];
      const cur = getTeamStealsLeft(tIdx);
      const raw = prompt(`Ustaw liczbę dostępnych Kradzieży (Steal) dla ${team.name} (maks. ${getMaxStealsPerTeam()}):`, String(cur));
      if (raw !== null && raw.trim() !== "" && !isNaN(Number(raw))) {
        state.runtime.teamStealsLeft[tIdx] = Math.max(0, Math.round(Number(raw)));
        saveState();
        renderScoreboardBar();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        toast(`🦊 Kradzieże ${team.name}: ${state.runtime.teamStealsLeft[tIdx]}/${getMaxStealsPerTeam()}`, team.color);
      }
      return;
    }

    // Modal ręcznej moderacji punktów
    if (target.dataset.scoreNudge) {
      const inp = $("#score-edit-input");
      if (!inp) return;
      if (target.dataset.scoreNudge === "zero") inp.value = "0";
      else inp.value = String(Number(inp.value || 0) + Number(target.dataset.scoreNudge));
      inp.focus();
      return;
    }
    if (target.id === "btn-score-edit-save") {
      saveScoreEditModal();
      return;
    }

    // Podgląd planszy bez zamykania pytania w Spotlight
    if (target.dataset.toggleBoardPeek) {
      toggleSpotlightBoardPeek();
      return;
    }

    // Modal edycji Portfela Licytacji (Host)
    if (target.dataset.editWallet !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      openWalletEditModal(Number(target.dataset.editWallet));
      return;
    }
    if (target.dataset.walletNudge) {
      const inp = $("#wallet-edit-chips");
      if (!inp) return;
      if (target.dataset.walletNudge === "zero") inp.value = "0";
      else inp.value = String(Math.round(Number(inp.value || 0) + Number(target.dataset.walletNudge)));
      inp.focus();
      return;
    }
    if (target.id === "btn-wallet-edit-save") {
      saveWalletEditModal();
      return;
    }
    if (target.id === "btn-wallet-edit-cancel" || target.id === "btn-close-wallet-edit") {
      closeWalletEditModal();
      return;
    }

    // Modal edycji Serii (Streak) drużyny (Host)
    if (target.dataset.editStreak !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      openStreakEditModal(Number(target.dataset.editStreak));
      return;
    }
    if (target.dataset.streakNudge) {
      const inp = $("#streak-edit-val");
      if (!inp) return;
      const next = Math.max(0, Math.min(20, Math.round(Number(inp.value || 0) + Number(target.dataset.streakNudge))));
      inp.value = String(next);
      inp.focus();
      return;
    }
    if (target.dataset.streakSet !== undefined) {
      const inp = $("#streak-edit-val");
      if (!inp) return;
      const next = Math.max(0, Math.min(20, Math.round(Number(target.dataset.streakSet || 0))));
      inp.value = String(next);
      inp.focus();
      return;
    }
    if (target.id === "btn-streak-edit-save") {
      saveStreakEditModal();
      return;
    }
    if (target.id === "btn-streak-edit-cancel" || target.id === "btn-close-streak-edit") {
      closeStreakEditModal();
      return;
    }

    // Zamknięcie Wielkiego Finału dla WSZYSTKICH!
    if (target.id === "btn-close-podium" || target.id === "btn-close-podium-footer") {
      closePodiumModal();
      return;
    }

    // Przyciski Kadrowania Zdjęć
    if (target.id === "btn-crop-cancel" || target.id === "btn-crop-cancel-2") {
      closeImageCropper(true);
      return;
    }
    if (target.id === "btn-crop-fit") {
      applyCropPreset("fit");
      return;
    }
    if (target.id === "btn-crop-fill") {
      applyCropPreset("fill");
      return;
    }
    if (target.id === "btn-crop-center" && cropSession) {
      cropSession.offX = 0;
      cropSession.offY = 0;
      drawCropPreview();
      return;
    }
    if (target.id === "btn-crop-apply") {
      finalizeImageCrop();
      return;
    }

    // Wybór odpowiedzi A / B / C / D (Host: 1. klik = zaznacz, 2. klik = AUTO-SPRAWDŹ! Aktywny Kapitan: tylko zaznacza, Host zatwierdza!)
    if (target.dataset.abcdPick) {
      const lt = target.dataset.abcdPick;
      if ((state.runtime.abcdEliminated || []).includes(lt)) return;
      if (!window.TurniejNet?.isHost()) {
        if (canLocalCaptainControlQuestion()) {
          SoundFX.click();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "abcd", letter: lt });
        }
        return;
      }
      if (state.runtime.bingoStealOffer?.phase === "offer") return;
      const activeItem = getActiveInteractiveQuestionItem();
      const cor = String(activeItem?.correctOption || "").toUpperCase();
      if (state.runtime.abcdSelected === lt && cor) {
        // Drugie kliknięcie tej samej zaznaczonej opcji = automatyczne sprawdzenie i rozstrzygnięcie!
        const isCorrect = lt.toUpperCase() === cor;
        resolveActiveTeamOutcome(isCorrect, false);
        return;
      }
      state.runtime.abcdSelected = state.runtime.abcdSelected === lt ? null : lt;
      SoundFX.click();
      saveState();
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      if (state.runtime.view === "auction") renderAuction();
      return;
    }

    if (target.dataset.toggleActiveTeam) {
      if (!window.TurniejNet?.isHost()) return;
      switchActiveControlTeam();
      return;
    }

    if (target.dataset.selectActiveTeam !== undefined && !target.dataset.scoreCustom) {
      if (!window.TurniejNet?.isHost()) return;
      const idx = Number(target.dataset.selectActiveTeam);
      if (idx !== activeControlTeamIdx) switchActiveControlTeam(idx);
      return;
    }

    if (target.id === "btn-toggle-host-menu") {
      drawer?.classList.toggle("hidden");
      SoundFX.click();
      return;
    }

    if (target.dataset.setQtimerDefault) {
      if (!window.TurniejNet?.isHost()) return;
      const sec = Number(target.dataset.setQtimerDefault);
      state.config.meta.answerTimerSeconds = sec;
      resetQuestionTimer(sec, false);
      const numEl = $("#ed-qtimer-sec");
      if (numEl) numEl.value = sec;
      if (!$("#editor-modal").classList.contains("hidden")) renderEditor();
      toast(`⏱️ Domyślny czas odpowiedzi: ${sec}s`, "#00e5ff");
      return;
    }

    if (target.dataset.qtimerAct) {
      if (!window.TurniejNet?.isHost()) return;
      const act = target.dataset.qtimerAct;
      if (act === "toggle") {
        toggleQuestionTimer();
        SoundFX.click();
      } else if (act === "add15") {
        addQuestionTimerSeconds(15);
      } else if (act === "reset") {
        resetQuestionTimer(null, false);
        SoundFX.click();
      }
      return;
    }

    if (target.id === "btn-tools-dock-side") {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      ts.dockLeft = !ts.dockLeft;
      $("#tools-modal")?.classList.toggle("dock-left-side", Boolean(ts.dockLeft));
      SoundFX.click();
      saveState();
      return;
    }

    // Zamknij drawer po kliknięciu opcji wewnątrz Menu Hosta
    if (drawer && !drawer.classList.contains("hidden") && target.closest("#host-menu-drawer") && !target.dataset.setQtimerDefault) {
      drawer.classList.add("hidden");
    }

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
    if (target.dataset.modMute) {
      window.TurniejNet?.toggleHostModeration(target.dataset.modMute, "mute");
      return;
    }
    if (target.dataset.modCam) {
      window.TurniejNet?.toggleHostModeration(target.dataset.modCam, "cam");
      return;
    }
    if (target.dataset.dockBuzzer !== undefined) {
      const lockSec = getCluesBuzzerLockRemainingSec();
      if (lockSec > 0) {
        SoundFX.wrong();
        toast(`🔒 Buzzer odblokuje się za ${lockSec}s!`, "#fbbf24");
        return;
      }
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
      const raw = target.dataset.spotlightTeam;
      const tVal = raw === "both" ? "both" : Number(raw);
      if (tVal === 0 || tVal === 1) {
        activeControlTeamIdx = tVal;
        state.runtime.activeControlTeamIdx = tVal;
      }
      state.runtime.spotlight = { kind: "team", teamIdx: tVal };
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
      SoundFX.spotlight();
      saveState();
      renderScoreboardBar();
      renderPlayersDocks();
      renderSpotlight();
      return;
    }
    if (target.dataset.secretPeek) {
      if (!window.TurniejNet?.isHost()) return;
      const [tIdxStr, tileIdStr] = target.dataset.secretPeek.split(":");
      const tIdx = Number(tIdxStr);
      const tileId = Number(tileIdStr);
      const tile = state.config.numbersGame.tiles.find((t) => t.id === tileId);
      const visualNum = state.runtime.numbersOrder.indexOf(tileId) + 1;
      const curPeeks = (window.TurniejNet.getHostSecretPeeks() || { 0: [], 1: [] })[tIdx] || [];
      if (curPeeks.some((x) => x.tileId === tileId)) {
        window.TurniejNet.hostRemoveSecretPeekTile(tIdx, tileId);
        SoundFX.click();
        toast(`🙈 Cofnięto tajny podgląd karty #${visualNum} dla ${state.config.teams[tIdx].name}!`, "#94a3b8");
      } else if (tile) {
        window.TurniejNet.hostSecretPeekTile(tIdx, tileId, visualNum, tile);
        toast(`🕵️ Pokazano kartę #${visualNum} tajnie TYLKO dla ${state.config.teams[tIdx].name}!`, state.config.teams[tIdx].color);
        if (ensureCaptainNumbersActionViable()) {
          saveState();
          renderNumbersGame();
          renderPlayersDocks();
          if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        }
      }
      return;
    }
    if (target.dataset.unlockNumTile !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const tileId = Number(target.dataset.unlockNumTile);
      if (Array.isArray(state.runtime.numbersLockedTileIds)) {
        state.runtime.numbersLockedTileIds = state.runtime.numbersLockedTileIds.filter((id) => id !== tileId);
      }
      const visNum = state.runtime.numbersOrder.indexOf(tileId) + 1;
      SoundFX.click();
      toast(`🔓 Odblokowano kartę #${visNum}!`, "#10b981");
      saveState();
      renderNumbersGame();
      return;
    }
    if (target.dataset.removeSecretClue) {
      if (!window.TurniejNet?.isHost()) return;
      const [tIdxStr, cIdxStr] = target.dataset.removeSecretClue.split(":");
      window.TurniejNet.hostRemoveSecretClue(Number(tIdxStr), Number(cIdxStr));
      SoundFX.click();
      toast(`🙈 Cofnięto tajny materiał #${Number(cIdxStr) + 1} dla ${state.config.teams[Number(tIdxStr)].name}!`, "#94a3b8");
      return;
    }
    if (target.id === "btn-clear-secret-peek") {
      window.TurniejNet?.hostClearSecretPeek();
      return;
    }
    if (target.id === "btn-cancel-num-action") {
      numbersActionMode = null;
      SoundFX.click();
      renderNumbersGame();
      return;
    }
    if (target.id === "btn-cancel-captain-num-action") {
      if (!window.TurniejNet?.isHost()) return;
      if (cancelCaptainNumbersAction({ refund: true, reason: "host" })) {
        SoundFX.click();
        saveState();
        renderNumbersGame();
        renderPlayersDocks();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      }
      return;
    }
    if (target.id === "btn-extra-pick-goto-board") {
      if (!window.TurniejNet?.isHost()) return;
      if (state.runtime.captainNumbersAction) {
        cancelCaptainNumbersAction({ refund: true, reason: "phase" });
      }
      state.runtime.numbersPhase = "reveal";
      numbersTradeFirstId = null;
      SoundFX.click();
      saveState();
      renderNumbersGame();
      renderPlayersDocks();
      return;
    }
    if (target.id === "btn-cancel-extra-pick") {
      if (!window.TurniejNet?.isHost()) return;
      if (Array.isArray(state.runtime.numbersExtraPickQueue) && state.runtime.numbersExtraPickQueue.length > 0) {
        state.runtime.numbersExtraPickQueue.shift();
      }
      if (!state.runtime.numbersExtraPickQueue?.length) {
        state.runtime.numbersExtraPickReturnToTrade = false;
      }
      SoundFX.click();
      saveState();
      renderNumbersGame();
      return;
    }
    if (target.id === "btn-extra-pick-return-trade") {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.numbersExtraPickReturnToTrade = false;
      state.runtime.numbersPhase = "trade";
      numbersTradeFirstId = null;
      SoundFX.click();
      saveState();
      renderNumbersGame();
      renderPlayersDocks();
      return;
    }
    // Akceptacja / Odrzucenie oferty Kradzieży (Steal Offer) z banera w Spotlight!
    if (target.dataset.stealDecision === "accept") {
      acceptBingoStealOffer();
      return;
    }
    if (target.dataset.stealDecision === "decline") {
      declineBingoStealOffer();
      return;
    }

    if (target.dataset.toggleSteal) {
      if (!window.TurniejNet?.isHost() || !state.runtime.bingoActiveKey) return;
      if (state.runtime.bingoStealOffer?.phase === "offer") {
        acceptBingoStealOffer();
        return;
      }
      if (!state.runtime.bingoStealMode && getTeamStealsLeft(activeControlTeamIdx) <= 0) {
        SoundFX.wrong();
        toast(`⚠️ ${state.config.teams[activeControlTeamIdx].name} ma już 0/${getMaxStealsPerTeam()} Kradzieży!`, "#ef4444");
        return;
      }
      state.runtime.bingoStealMode = !state.runtime.bingoStealMode;
      SoundFX.click();
      saveState();
      renderScoreboardBar();
      renderSpotlight();
      toast(state.runtime.bingoStealMode ? "🔥 Tryb PRZEJĘCIA (Steal) AKTYWNY!" : "Tryb Przejęcia wyłączony", "#f97316");
      return;
    }
    if (target.dataset.tradeReveal !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const tileId = Number(target.dataset.tradeReveal);
      if (state.runtime.numbersRevealed[tileId]) return;
      const tile = state.config.numbersGame.tiles.find((t) => t.id === tileId);
      if (!tile) return;
      state.runtime.numbersRevealed[tileId] = true;
      if (numbersTradeFirstId === tileId) numbersTradeFirstId = null;
      if (state.runtime.captainNumbersAction?.firstTileId === tileId) {
        state.runtime.captainNumbersAction.firstTileId = null;
      }
      if (Array.isArray(state.runtime.numbersLockedTileIds)) {
        state.runtime.numbersLockedTileIds = state.runtime.numbersLockedTileIds.filter((id) => id !== tileId);
      }
      lastRevealedNumTileId = tileId;
      SoundFX.flip();
      const ownerIdx = state.runtime.numbersClaims[tileId];
      if (ownerIdx === 0 || ownerIdx === 1) applyNumberTileEffect(tile, ownerIdx);
      window.TurniejNet?.hostRemoveSecretPeekTile(0, tileId);
      window.TurniejNet?.hostRemoveSecretPeekTile(1, tileId);
      const cancelledCapAct = ensureCaptainNumbersActionViable();
      saveState();
      renderNumbersGame();
      if (cancelledCapAct) {
        renderPlayersDocks();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      }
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
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
      SoundFX.spotlight();
      saveState();
      renderSpotlight();
      return;
    }
    if (target.dataset.spotlightPlayer) {
      if (!window.TurniejNet?.isHost()) return;
      const [teamIdx, playerIdx] = target.dataset.spotlightPlayer.split(":").map(Number);
      state.runtime.spotlight = { kind: "player", teamIdx, playerIdx };
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
      SoundFX.flip();
      saveState();
      renderSpotlight();
      return;
    }
    if (target.dataset.spotlightClue !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      state.runtime.spotlight = { kind: "clue", clueIdx: Number(target.dataset.spotlightClue) };
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
      SoundFX.flip();
      saveState();
      renderSpotlight();
      return;
    }
    if (target.id === "btn-close-spotlight") {
      closeSpotlightWindow();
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

    // Kamerka / Mikrofon / Razem (Host i Gracz — w tym wewnątrz Zoomu Gospodarza)
    if (target.id === "btn-host-cam" || target.id === "btn-net-cam" || target.id === "btn-player-cam" || target.dataset.hostMedia === "cam") {
      await window.TurniejNet?.toggleCamera();
      if (state.runtime.spotlight?.kind === "host") renderSpotlight();
      return;
    }
    if (target.id === "btn-host-mic" || target.id === "btn-net-mic" || target.id === "btn-player-mic" || target.dataset.hostMedia === "mic") {
      await window.TurniejNet?.toggleMic();
      if (state.runtime.spotlight?.kind === "host") renderSpotlight();
      return;
    }
    if (target.id === "btn-host-av" || target.id === "btn-net-av" || target.id === "btn-player-av" || target.dataset.hostMedia === "av") {
      await window.TurniejNet?.toggleCameraAndMic();
      if (state.runtime.spotlight?.kind === "host") renderSpotlight();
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

    // Koła ratunkowe per tryb gry — WYŁĄCZNIE Kapitan aktywuje w swojej turze (BEZ możliwości cofnięcia!)
    if (target.dataset.toggleLifeline) {
      const parts = target.dataset.toggleLifeline.split(":");
      const tIdx = Number(parts[0]);
      const mode = parts.length === 3 ? parts[1] : getActiveLifelineMode();
      const lIdx = Number(parts.length === 3 ? parts[2] : parts[1]);
      const team = state.config.teams[tIdx];
      const ll = team ? getTeamLifelines(team, mode)[lIdx] : null;
      if (!ll) return;
      if (window.TurniejNet?.isHost()) {
        executeLifelineToggle(tIdx, mode, lIdx, { fromPlayer: false });
      } else {
        const access = getLifelineAccessState(tIdx, mode, ll);
        if (!access.allowed) {
          if (access.reason !== "not-my-team" && access.reason !== "used" && access.tip) {
            SoundFX.wrong();
            toast(access.tip, "#fbbf24");
          }
          return;
        }
        window.TurniejNet.sendPlayerUseLifeline(mode, lIdx);
      }
      return;
    }

    // Ręczna moderacja punktów (Host only)
    if (target.dataset.scoreCustom !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      openScoreEditModal(Number(target.dataset.scoreCustom));
      return;
    }

    // BINGO: Host otwiera pytanie, Kapitan AKTYWNEJ drużyny (Tab) wysyła sugestię pola!
    if (target.dataset.bingoCell) {
      const key = target.dataset.bingoCell;
      if (!window.TurniejNet?.isHost()) {
        if (window.TurniejNet?.isCaptain()) {
          const myTeamIdx = Number(window.TurniejNet.getMySlot()?.teamIdx ?? -1);
          const ctrlIdx = Number(state.runtime.activeControlTeamIdx ?? activeControlTeamIdx ?? 0);
          if (myTeamIdx !== ctrlIdx) {
            SoundFX.wrong();
            toast("⏳ Tura drugiej drużyny — poczekaj na swoją kolej (Tab)!", "#fbbf24");
            return;
          }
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

    // 4 MATERIAŁY (TYLKO Host odsłania — każda odsłona automatycznie uruchamia/resetuje licznik 15s + 5s blokady buzzera na #1!)
    if (target.dataset.clueReveal !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const idx = Number(target.dataset.clueReveal);
      state.runtime.cluesRevealed[idx] = true;
      lastUnblurredClueIdx = idx;
      const openCount = (state.runtime.cluesRevealed || []).filter(Boolean).length;
      if (idx === 0 && openCount === 1 && state.runtime.cluesRevealed[0]) {
        state.runtime.cluesFirstLockUntil = Date.now() + 5000;
      } else {
        state.runtime.cluesFirstLockUntil = 0;
      }
      lastCluesLockWholeSec = getCluesBuzzerLockRemainingSec();
      SoundFX.clueUnblur();
      if (!state.runtime.cluesAnswerShown && state.config.meta.answerTimerAutoStart !== false) {
        const dur = getFourCluesTimerDuration();
        state.runtime.qTimer = { duration: dur, remaining: dur, running: true, endAt: Date.now() + dur * 1000 };
        qTimerExpiredNotified = false;
        lastQTimerWholeSec = dur;
      }
      saveState();
      renderFourClues();
      renderPlayersDocks();
      return;
    }
    if (target.dataset.clueHide !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      stopAllActiveMedia($("#view-clues"));
      const hideIdx = Number(target.dataset.clueHide);
      state.runtime.cluesRevealed[hideIdx] = false;
      if (hideIdx === 0 || !state.runtime.cluesRevealed[0]) {
        state.runtime.cluesFirstLockUntil = 0;
        lastCluesLockWholeSec = 0;
      }
      autoResetTimerIfIdle();
      SoundFX.click();
      saveState();
      renderFourClues();
      renderPlayersDocks();
      return;
    }

    // Lightbox
    if (target.dataset.zoomMedia) {
      openMediaLightbox(target.dataset.zoomMedia, target.dataset.zoomSrc, target.dataset.zoomTitle || "Podgląd");
      return;
    }

    // LICYTACJA — PORTFEL ŻETONÓW + POŻYCZKA BANKOWA + STEROWANIE KAPITANÓW + REAL-TIME ESCROW
    if (target.dataset.auctionLoan !== undefined) {
      const idx = Number(target.dataset.auctionLoan);
      if (window.TurniejNet?.isHost()) {
        takeAuctionBankLoan(idx);
      } else if (window.TurniejNet?.isCaptain() && Number(window.TurniejNet.getMySlot()?.teamIdx) === idx) {
        window.TurniejNet.sendCaptainAuctionAction({ kind: "loan" });
      }
      return;
    }
    if (target.dataset.auctionPass !== undefined) {
      const idx = Number(target.dataset.auctionPass);
      if (window.TurniejNet?.isHost()) {
        toggleAuctionPass(idx);
      } else if (window.TurniejNet?.isCaptain() && Number(window.TurniejNet.getMySlot()?.teamIdx) === idx) {
        window.TurniejNet.sendCaptainAuctionAction({ kind: "pass" });
      }
      return;
    }
    if (target.id === "btn-auction-settle") {
      if (!window.TurniejNet?.isHost()) return;
      if (settleAuctionToMatchScore(false)) {
        toast("🪙 Rozliczono Portfele Licytacji na punkty turniejowe!", "#fbbf24");
      }
      return;
    }
    if (target.id === "btn-auction-unsettle") {
      if (!window.TurniejNet?.isHost()) return;
      unsettleAuctionFromMatchScore(false);
      return;
    }
    if (target.dataset.placeBid) {
      const [idxStr, action, amtStr] = target.dataset.placeBid.split(":");
      const idx = Number(idxStr);
      const val = action === "custom" ? Number($(`#custom-bid-input-${idx}`)?.value || 0) : Number(amtStr || 0);
      if (window.TurniejNet?.isHost()) {
        executeAuctionBid(idx, action, val, null);
      } else if (window.TurniejNet?.isCaptain() && Number(window.TurniejNet.getMySlot()?.teamIdx) === idx) {
        if (state.runtime.auctionLeaderIdx === idx) return;
        const maxBudget = getTeamAuctionMax(idx);
        const curBid = Number(state.runtime.auctionBid || 0);
        const minStep = Math.max(1, Number(state.config.auction.minBid || 5));
        let previewBid = curBid;
        if (action === "add") previewBid += val;
        else if (action === "allin") previewBid = maxBudget;
        else if (action === "custom") previewBid = Math.round(val);
        if (!Number.isFinite(previewBid) || previewBid <= curBid) {
          SoundFX.wrong();
          return toast("Oferta musi być wyższa!", "#ef4444");
        }
        if (action !== "allin" && previewBid - curBid < minStep) {
          SoundFX.wrong();
          return toast(`Minimalne podbicie to +${minStep} 🪙 (min. ${curBid + minStep} 🪙)!`, "#ef4444");
        }
        if (previewBid > maxBudget) {
          SoundFX.wrong();
          return toast(`Maksymalny portfel to ${maxBudget} 🪙!`, "#ef4444");
        }
        window.TurniejNet.sendCaptainAuctionAction({ kind: "bid", mode: action, amount: val });
      }
      return;
    }

    if (target.dataset.auctionPickCat) {
      if (!window.TurniejNet?.isHost()) return;
      const catId = target.dataset.auctionPickCat;
      window.TurniejNet?.clearSuggestions();
      selectAuctionCategory(catId);
      return;
    }

    if (target.dataset.auctionResolve) {
      if (!window.TurniejNet?.isHost()) return;
      const action = target.dataset.auctionResolve;
      if (action === "back-bid") {
        state.runtime.auctionStage = "bidding";
        state.runtime.auctionPassed = [false, false];
        if (state.runtime.spotlight) {
          state.runtime.spotlight = null;
          state.runtime.spotlightBoardPeek = false;
          localBoardPeek = false;
          renderSpotlight();
        }
        resetAuctionTimer();
        autoResetTimerIfIdle();
        saveState();
        renderAuction();
        renderPlayersDocks();
        return;
      }
      resolveAuctionQuestion(action === "correct");
      return;
    }

    // NUMERKI
    if (target.dataset.tradeTopupDir !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      numbersTradeTopup.fromIdx = Number(target.dataset.tradeTopupDir) === 1 ? 1 : 0;
      SoundFX.click();
      renderNumbersTradeTopupBar(state.runtime.numbersPhase === "trade");
      return;
    }
    if (target.dataset.tradeTopupVal !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      numbersTradeTopup.amount = Math.max(0, Number(target.dataset.tradeTopupVal || 0));
      SoundFX.click();
      renderNumbersTradeTopupBar(state.runtime.numbersPhase === "trade");
      return;
    }
    if (target.id === "btn-trade-topup-now") {
      if (!window.TurniejNet?.isHost()) return;
      const fromIdx = numbersTradeTopup.fromIdx === 1 ? 1 : 0;
      const toIdx = fromIdx === 0 ? 1 : 0;
      const paid = applyNumbersTradeTopup(false);
      if (paid > 0) {
        SoundFX.bid();
        toast(`💵 Dopłata: ${state.config.teams[fromIdx].name} ➔ ${state.config.teams[toIdx].name} (+${paid} PKT)!`, "#fbbf24");
        renderNumbersTradeTopupBar(state.runtime.numbersPhase === "trade");
      }
      return;
    }
    if (target.dataset.numPhase) {
      if (!window.TurniejNet?.isHost()) return;
      const nextPhase = target.dataset.numPhase;
      if (nextPhase !== "trade" && state.runtime.captainNumbersAction) {
        cancelCaptainNumbersAction({ refund: true, reason: "phase" });
      }
      state.runtime.numbersPhase = nextPhase;
      if (nextPhase === "trade") {
        state.runtime.numbersExtraPickReturnToTrade = false;
      }
      numbersTradeFirstId = null;
      numbersTradeTopup.amount = 0;
      SoundFX.click();
      saveState();
      renderNumbersGame();
      renderPlayersDocks();
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      return;
    }
    if (target.dataset.turn !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const nextT = Number(target.dataset.turn) === 1 ? 1 : 0;
      state.runtime.numbersTurnIdx = nextT;
      activeControlTeamIdx = nextT;
      state.runtime.activeControlTeamIdx = nextT;
      SoundFX.click();
      saveState();
      renderScoreboardBar();
      renderPlayersDocks();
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
      if (toolCoinTimeout) {
        clearTimeout(toolCoinTimeout);
        toolCoinTimeout = null;
      }
      const ts = getToolsState();
      const side = Math.random() < 0.5 ? "orzel" : "reszka";
      const resLabel = side === "orzel" ? "🦅 ORZEŁ" : "👑 RESZKA";
      ts.coinSide = side;
      ts.coinFlipId = (ts.coinFlipId || 0) + 1;
      ts.coinText = "Leć moneto...";
      SoundFX.coin();
      renderToolsModal();
      saveState();
      toolCoinTimeout = setTimeout(() => {
        toolCoinTimeout = null;
        ts.coinText = resLabel;
        const el = $("#tool-coin-text");
        if (el) el.textContent = resLabel;
        SoundFX.correct();
        confetti.burst(40, side === "orzel" ? ["#fbbf24", "#fde68a"] : ["#38bdf8", "#a5f3fc"]);
        saveState();
      }, 1320);
      return;
    }
    if (target.dataset.rollDie) {
      if (!window.TurniejNet?.isHost()) return;
      if (toolDiceInterval) {
        clearInterval(toolDiceInterval);
        toolDiceInterval = null;
      }
      const ts = getToolsState();
      const sides = Number(target.dataset.rollDie);
      const box = $("#tool-dice-result");
      if (box) {
        box.classList.remove("rolling");
        void box.offsetWidth;
        box.classList.add("rolling");
      }
      SoundFX.shuffle();
      let ticks = 8;
      toolDiceInterval = setInterval(() => {
        const v = String(Math.floor(Math.random() * sides) + 1);
        ts.diceText = v;
        if ($("#tool-dice-result")) $("#tool-dice-result").textContent = v;
        ticks--;
        if (ticks <= 0) {
          clearInterval(toolDiceInterval);
          toolDiceInterval = null;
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
      if (toolNumInterval) {
        clearInterval(toolNumInterval);
        toolNumInterval = null;
      }
      const ts = getToolsState();
      const rawMin = Number($("#tool-num-min")?.value);
      const rawMax = Number($("#tool-num-max")?.value);
      const min = Number.isFinite(rawMin) ? rawMin : 1;
      const max = Number.isFinite(rawMax) ? rawMax : 100;
      const lo = Math.min(min, max);
      const hi = Math.max(min, max);
      SoundFX.shuffle();
      let ticks = 10;
      toolNumInterval = setInterval(() => {
        const v = String(Math.floor(Math.random() * (hi - lo + 1)) + lo);
        ts.numText = v;
        if ($("#tool-rand-num")) $("#tool-rand-num").textContent = v;
        ticks--;
        if (ticks <= 0) {
          clearInterval(toolNumInterval);
          toolNumInterval = null;
          SoundFX.correct();
          saveState();
        }
      }, 55);
      return;
    }
    if (target.id === "btn-wheel-preset-teams") {
      toolWheelItems = state.config.teams.map((t) => `${t.icon} ${t.name}`);
      $("#tool-wheel-textarea").value = toolWheelItems.join("\n");
      getToolsState().wheelItems = [...toolWheelItems];
      drawFortuneWheel($("#tool-wheel-canvas"), toolWheelItems, wheelCurrentAngle);
      return;
    }
    if (target.id === "btn-wheel-preset-players") {
      toolWheelItems = state.config.teams.flatMap((t) => t.players.map((p) => `${t.icon} ${p.name}`));
      if (!toolWheelItems.length) toolWheelItems = ["Gracz 1", "Gracz 2"];
      $("#tool-wheel-textarea").value = toolWheelItems.join("\n");
      getToolsState().wheelItems = [...toolWheelItems];
      drawFortuneWheel($("#tool-wheel-canvas"), toolWheelItems, wheelCurrentAngle);
      return;
    }
    if (target.id === "btn-wheel-preset-kpn") {
      toolWheelItems = ["🪨 Kamień", "📄 Papier", "✂️ Nożyce"];
      $("#tool-wheel-textarea").value = toolWheelItems.join("\n");
      getToolsState().wheelItems = [...toolWheelItems];
      drawFortuneWheel($("#tool-wheel-canvas"), toolWheelItems, wheelCurrentAngle);
      return;
    }
    if (target.id === "btn-tool-spin-wheel") {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      const lines = $("#tool-wheel-textarea").value.split("\n").map((s) => s.trim()).filter(Boolean);
      if (!lines.length) return;
      toolWheelItems = lines;
      ts.wheelItems = [...lines];
      const winIdx = Math.floor(Math.random() * lines.length);
      const slice = (Math.PI * 2) / lines.length;
      const sliceCenter = winIdx * slice + slice * (0.25 + Math.random() * 0.5);
      const fullSpins = (5 + Math.floor(Math.random() * 3)) * Math.PI * 2;
      const baseCur = wheelCurrentAngle - (wheelCurrentAngle % (Math.PI * 2));
      const targetAngle = baseCur + fullSpins + (-Math.PI / 2 - sliceCenter);

      ts.wheelAngle = targetAngle;
      ts.wheelSpinId = (ts.wheelSpinId || 0) + 1;
      lastRenderedWheelSpinId = ts.wheelSpinId;
      ts.wheelText = "🎡 Kręcę kołem...";
      if ($("#tool-wheel-result")) $("#tool-wheel-result").textContent = ts.wheelText;
      saveState();

      animateFortuneWheel(targetAngle, lines, () => {
        const win = `🎯 ${lines[winIdx]}`;
        ts.wheelText = win;
        if ($("#tool-wheel-result")) $("#tool-wheel-result").textContent = win;
        SoundFX.jackpot();
        confetti.burst(75);
        saveState();
      });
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
      ts.cardFlipId = (ts.cardFlipId || 0) + 1;
      ts.cardLabel = `${rank} ${suit.name}`;
      renderToolsModal();
      const cv = $("#tool-card-visual");
      if (cv) {
        cv.classList.remove("flipping");
        void cv.offsetWidth;
        cv.classList.add("flipping");
      }
      SoundFX.flip();
      saveState();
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
    // INTERAKTYWNE MINI-GRY SZCZĘŚCIA (Kapitan zaznacza sejf/skrzynię/opcję, Host zatwierdza i otwiera!)
    if (target.dataset.luckConfirm) {
      if (!window.TurniejNet?.isHost()) return;
      const act = state.runtime.luckState?.pendingAct;
      if (act) playLuckGameAction(act);
      return;
    }
    if (target.dataset.luckAct) {
      const act = target.dataset.luckAct;
      if (!window.TurniejNet?.isHost()) {
        if (canLocalCaptainControlQuestion()) {
          SoundFX.click();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "luck-pick", act });
        }
        return;
      }
      playLuckGameAction(act);
      return;
    }
    if (target.dataset.autoFinishBingo) {
      if (!window.TurniejNet?.isHost()) return;
      resolveActiveTeamOutcome(target.dataset.autoFinishBingo === "win", false);
      return;
    }

    // PRAWDA / FAŁSZ (Host: 1. klik = zaznacz, 2. klik = AUTO-SPRAWDŹ! Aktywny Kapitan: tylko zaznacza, Host zatwierdza!)
    if (target.dataset.tfPick) {
      const val = target.dataset.tfPick;
      if (!window.TurniejNet?.isHost()) {
        if (canLocalCaptainControlQuestion()) {
          SoundFX.click();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "tf", value: val });
        }
        return;
      }
      if (state.runtime.bingoStealOffer?.phase === "offer") return;
      const activeItem = getActiveInteractiveQuestionItem();
      const cor = String(activeItem?.tfAnswer || "").toLowerCase();
      if (state.runtime.tfSelected === val && (cor === "true" || cor === "false")) {
        resolveActiveTeamOutcome(val === cor, false);
        return;
      }
      state.runtime.tfSelected = state.runtime.tfSelected === val ? null : val;
      SoundFX.click();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }
    if (target.dataset.pairLeft !== undefined) {
      const isHost = Boolean(window.TurniejNet?.isHost());
      const isCapCtrl = !isHost && canLocalCaptainControlQuestion() && !state.runtime.pairCheckResult;
      if (!isHost && !isCapCtrl) return;
      const lIdx = Number(target.dataset.pairLeft);
      const lockedSet = new Set(state.runtime.pairLockedLefts || []);
      if (lockedSet.has(lIdx)) {
        SoundFX.wrong();
        return toast("🔒 Ta para jest zablokowana podpowiedzią 50/50!", "#fbbf24");
      }
      if (state.runtime.pairLinks && state.runtime.pairLinks[lIdx] !== undefined && pairSelectedLeft === null) {
        if (isHost) {
          delete state.runtime.pairLinks[lIdx];
          state.runtime.pairCheckResult = null;
          SoundFX.click();
          saveState();
          rerenderActiveQuestionViews();
        } else {
          SoundFX.click();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "pair-unlink", leftIdx: lIdx });
        }
        return;
      }
      pairSelectedLeft = pairSelectedLeft === lIdx ? null : lIdx;
      SoundFX.click();
      rerenderActiveQuestionViews();
      return;
    }
    if (target.dataset.pairRight !== undefined) {
      const isHost = Boolean(window.TurniejNet?.isHost());
      const isCapCtrl = !isHost && canLocalCaptainControlQuestion() && !state.runtime.pairCheckResult;
      if (!isHost && !isCapCtrl) return;
      const rIdx = Number(target.dataset.pairRight);
      const links = state.runtime.pairLinks || {};
      const lockedSet = new Set(state.runtime.pairLockedLefts || []);
      const existingLeft = Object.keys(links).find((k) => Number(links[k]) === rIdx);
      if (existingLeft !== undefined && lockedSet.has(Number(existingLeft))) {
        SoundFX.wrong();
        return toast("🔒 Ta para jest zablokowana podpowiedzią 50/50!", "#fbbf24");
      }
      if (pairSelectedLeft !== null) {
        const lIdx = pairSelectedLeft;
        pairSelectedLeft = null;
        if (isHost) {
          if (existingLeft !== undefined) delete links[existingLeft];
          links[lIdx] = rIdx;
          state.runtime.pairLinks = links;
          state.runtime.pairCheckResult = null;
          SoundFX.swap();
          saveState();
          rerenderActiveQuestionViews();
        } else {
          SoundFX.swap();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "pair-link", leftIdx: lIdx, rightIdx: rIdx });
        }
      } else if (existingLeft !== undefined) {
        if (isHost) {
          delete links[existingLeft];
          state.runtime.pairLinks = links;
          state.runtime.pairCheckResult = null;
          SoundFX.click();
          saveState();
          rerenderActiveQuestionViews();
        } else {
          SoundFX.click();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "pair-unlink", leftIdx: Number(existingLeft) });
        }
      } else {
        toast("💡 Najpierw kliknij element w LEWEJ kolumnie!", "#38bdf8");
      }
      return;
    }
    if (target.id === "btn-pairs-check" || target.dataset.pairsCheck) {
      const activeItem = getActiveInteractiveQuestionItem();
      if (!window.TurniejNet?.isHost() || !activeItem) return;
      if (state.runtime.bingoStealOffer?.phase === "offer") return;
      const isBingo = Boolean(state.runtime.bingoActiveKey);
      const pairs = getItemMatchPairs(activeItem);
      const rightOrder = Array.isArray(state.runtime.pairRightOrder) ? state.runtime.pairRightOrder : [];
      const links = state.runtime.pairLinks || {};
      let okCount = 0;
      pairs.forEach((p, lIdx) => {
        const rIdx = links[lIdx];
        if (rIdx !== undefined && rIdx !== null && rightOrder[rIdx] === p.right) okCount++;
      });
      const isPerfect = pairs.length >= 2 && okCount === pairs.length;
      if (isBingo && !isPerfect && canRivalStealActiveBingo()) {
        state.runtime.pairCheckResult = null;
        SoundFX.wrong();
        toast(`❌ Błędne połączenie par (${okCount}/${pairs.length}) — szansa na KRADZIEŻ!`, "#f97316");
        resolveBingoForTeam(activeControlTeamIdx, false);
        return;
      }
      pauseQuestionTimer(true);
      evaluateMatchPairs(activeItem, false);
      saveState();
      rerenderActiveQuestionViews();
      return;
    }
    if (target.id === "btn-pairs-clear" || target.dataset.pairsClear) {
      if (!window.TurniejNet?.isHost()) {
        if (canLocalCaptainControlQuestion() && !state.runtime.pairCheckResult) {
          pairSelectedLeft = null;
          SoundFX.click();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "pair-clear" });
        }
        return;
      }
      const lockedSet = new Set(state.runtime.pairLockedLefts || []);
      const nextLinks = {};
      Object.entries(state.runtime.pairLinks || {}).forEach(([k, v]) => {
        if (lockedSet.has(Number(k))) nextLinks[k] = v;
      });
      state.runtime.pairLinks = nextLinks;
      state.runtime.pairCheckResult = null;
      pairSelectedLeft = null;
      SoundFX.click();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }
    if (target.id === "btn-estimate-check" || target.dataset.estimateCheck) {
      const activeItem = getActiveInteractiveQuestionItem();
      if (!window.TurniejNet?.isHost() || !activeItem) return;
      if (state.runtime.bingoStealOffer?.phase === "offer") return;
      const isBingo = Boolean(state.runtime.bingoActiveKey);
      const inp =
        target.closest(".est-puzzle-box")?.querySelector("[data-estimate-input], #input-estimate-guess") ||
        $("#spotlight-modal:not(.hidden) [data-estimate-input]") ||
        $("[data-estimate-input], #input-estimate-guess");
      if (inp) {
        const parsedEst = parseEstimateInputValue(inp.value);
        if (parsedEst.kind === "valid") state.runtime.estimateGuess = parsedEst.value;
        else if (parsedEst.kind === "empty") state.runtime.estimateGuess = null;
      }
      if (hasEstimateQuestion(activeItem)) {
        const est = activeItem.estimate;
        const targetVal = Number(est.target);
        const baseTol = Math.abs(Number(est.tolerance || 10));
        const effTol = state.runtime.estimateHintUsed ? Math.round(baseTol * 2) : baseTol;
        const g = state.runtime.estimateGuess;
        const hasG = g !== null && g !== "" && Number.isFinite(Number(g));
        const isHit = hasG && Math.abs(Number(g) - targetVal) <= effTol;
        if (isBingo && !isHit && canRivalStealActiveBingo()) {
          state.runtime.estimateChecked = false;
          state.runtime.estimateReveal = null;
          SoundFX.wrong();
          toast(`❌ Strzał (${hasG ? g : "brak"}) poza strefą — szansa na KRADZIEŻ!`, "#f97316");
          resolveBingoForTeam(activeControlTeamIdx, false);
          return;
        }
      }
      pauseQuestionTimer(true);
      evaluateEstimate(activeItem, false);
      saveState();
      rerenderActiveQuestionViews();
      return;
    }

    if (target.dataset.edBingoAddPair) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (!Array.isArray(cell.matchPairs)) cell.matchPairs = [];
      if (cell.matchPairs.length >= 6) return toast("Maksymalnie 6 par!", "#fbbf24");
      if (cell.matchPairs.length === 0) cell.matchPairs.push({ left: "", right: "" }, { left: "", right: "" }, { left: "", right: "" }, { left: "", right: "" });
      else cell.matchPairs.push({ left: "", right: "" });
      saveState();
      renderEditor();
      return;
    }
    if (target.dataset.edBingoDelPair !== undefined) {
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (cell && Array.isArray(cell.matchPairs)) {
        cell.matchPairs.splice(Number(target.dataset.edBingoDelPair), 1);
        saveState();
        renderEditor();
      }
      return;
    }
    if (target.dataset.edBingoClearPairs) {
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (cell) {
        cell.matchPairs = [];
        saveState();
        renderEditor();
      }
      return;
    }
    if (target.dataset.edBingoToggleEst) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (hasEstimateQuestion(cell)) delete cell.estimate;
      else cell.estimate = { target: 100, tolerance: 15, unit: "", min: 0, max: 200 };
      saveState();
      renderEditor();
      return;
    }

    // BLOCZKI KOLEJNOŚCIOWE (BINGO + LICYTACJA)
    if (target.id === "btn-order-check" || target.dataset.orderCheck) {
      const activeItem = getActiveInteractiveQuestionItem();
      if (!window.TurniejNet?.isHost() || !activeItem) return;
      if (state.runtime.bingoStealOffer?.phase === "offer") return;
      const isBingo = Boolean(state.runtime.bingoActiveKey);
      const sol = getItemOrderList(activeItem);
      const blks = Array.isArray(state.runtime.orderBlocks) ? state.runtime.orderBlocks : [];
      let okCount = 0;
      blks.forEach((b, i) => {
        if (b.text === sol[i]) okCount++;
      });
      const isPerfect = sol.length >= 2 && blks.length === sol.length && okCount === sol.length;
      if (isBingo && !isPerfect && canRivalStealActiveBingo()) {
        state.runtime.orderCheckResult = null;
        SoundFX.wrong();
        toast(`❌ Błędna kolejność (${okCount}/${sol.length}) — szansa na KRADZIEŻ!`, "#f97316");
        resolveBingoForTeam(activeControlTeamIdx, false);
        return;
      }
      pauseQuestionTimer(true);
      evaluateOrderBlocks(activeItem, false);
      saveState();
      rerenderActiveQuestionViews();
      return;
    }
    if (target.id === "btn-order-reshuffle" || target.dataset.orderReshuffle) {
      const activeItem = getActiveInteractiveQuestionItem();
      if (!activeItem) return;
      if (!window.TurniejNet?.isHost()) {
        if (canLocalCaptainControlQuestion() && !state.runtime.orderCheckResult) {
          orderSelectedIdx = null;
          SoundFX.shuffle();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "order-reshuffle" });
        }
        return;
      }
      reshuffleUnlockedOrderBlocks(activeItem);
      SoundFX.shuffle();
      saveState();
      rerenderActiveQuestionViews();
      return;
    }
    if (target.dataset.orderMove) {
      const [idxStr, dirStr] = target.dataset.orderMove.split(":");
      const idx = Number(idxStr);
      const dir = Number(dirStr);
      if (!window.TurniejNet?.isHost()) {
        if (canLocalCaptainControlQuestion() && !state.runtime.orderCheckResult) {
          orderSelectedIdx = null;
          SoundFX.swap();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "order-move", idx, dir });
        }
        return;
      }
      moveOrderBlock(idx, dir);
      return;
    }
    if (target.dataset.orderSlot !== undefined && !target.closest(".order-move-btns")) {
      const isHost = Boolean(window.TurniejNet?.isHost());
      const isCapCtrl = !isHost && canLocalCaptainControlQuestion() && !state.runtime.orderCheckResult;
      if (!isHost && !isCapCtrl) return;
      const idx = Number(target.dataset.orderSlot);
      const blk = state.runtime.orderBlocks?.[idx];
      if (!blk) return;
      if (blk.locked) {
        SoundFX.wrong();
        return toast("🔒 Ten bloczek jest już ustawiony na właściwym miejscu!", "#fbbf24");
      }
      if (orderSelectedIdx === null) {
        orderSelectedIdx = idx;
        SoundFX.click();
        rerenderActiveQuestionViews();
      } else if (orderSelectedIdx === idx) {
        orderSelectedIdx = null;
        SoundFX.click();
        rerenderActiveQuestionViews();
      } else {
        const fromIdx = orderSelectedIdx;
        orderSelectedIdx = null;
        if (isHost) {
          swapOrderBlocks(fromIdx, idx);
        } else {
          SoundFX.swap();
          window.TurniejNet.sendCaptainAnswerInput({ kind: "order-swap", idxA: fromIdx, idxB: idx });
        }
      }
      return;
    }

    if (target.dataset.edBingoAddOrder) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (!Array.isArray(cell.orderItems)) cell.orderItems = [];
      if (cell.orderItems.length >= 8) return toast("Maksymalnie 8 bloczków!", "#fbbf24");
      if (cell.orderItems.length === 0) cell.orderItems.push("", "", "", "");
      else cell.orderItems.push("");
      saveState();
      renderBingo();
      renderEditor();
      return;
    }
    if (target.dataset.edBingoDelOrder !== undefined) {
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (cell && Array.isArray(cell.orderItems)) {
        cell.orderItems.splice(Number(target.dataset.edBingoDelOrder), 1);
        saveState();
        renderBingo();
        renderEditor();
      }
      return;
    }
    if (target.dataset.edBingoClearOrder) {
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (cell) {
        cell.orderItems = [];
        cell.orderHint = "";
        saveState();
        renderBingo();
        renderEditor();
      }
      return;
    }

    if (target.dataset.edBingoAddOpt) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (!Array.isArray(cell.options) || cell.options.length < 4) {
        const cur = Array.isArray(cell.options) ? cell.options : [];
        cell.options = [cur[0] || "", cur[1] || "", cur[2] || "", cur[3] || ""];
      }
      if (cell.options.length >= 10) return toast("Maksymalnie 10 opcji (A–J)!", "#fbbf24");
      cell.options.push("");
      saveState();
      renderEditor();
      return;
    }
    if (target.dataset.edBingoDelOpt !== undefined) {
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      const delIdx = Number(target.dataset.edBingoDelOpt);
      if (cell && Array.isArray(cell.options) && cell.options.length > 2) {
        cell.options.splice(delIdx, 1);
        const curCor = String(cell.correctOption || "").toUpperCase();
        if (curCor) {
          const corIdx = curCor.charCodeAt(0) - 65;
          if (corIdx === delIdx) cell.correctOption = "";
          else if (corIdx > delIdx) cell.correctOption = getOptionLetter(corIdx - 1);
        }
        saveState();
        renderEditor();
      }
      return;
    }
    if (target.dataset.edAuctionToggleOpts !== undefined) {
      const idx = Number(target.dataset.edAuctionToggleOpts);
      editorExpandedAuctionIdx = editorExpandedAuctionIdx === idx ? -1 : idx;
      renderEditor();
      return;
    }
    if (target.dataset.edAuctionAddOpt !== undefined) {
      const cat = state.config.auction.categories[Number(target.dataset.edAuctionAddOpt)];
      if (cat) {
        if (!Array.isArray(cat.options) || cat.options.length < 4) {
          const cur = Array.isArray(cat.options) ? cat.options : [];
          cat.options = [cur[0] || "", cur[1] || "", cur[2] || "", cur[3] || ""];
        }
        if (cat.options.length >= 10) return toast("Maksymalnie 10 opcji (A–J)!", "#fbbf24");
        cat.options.push("");
        saveState();
        renderEditor();
      }
      return;
    }
    if (target.dataset.edAuctionDelOpt) {
      const [cIdx, oIdx] = target.dataset.edAuctionDelOpt.split(":").map(Number);
      const cat = state.config.auction.categories[cIdx];
      if (cat && Array.isArray(cat.options) && cat.options.length > 2) {
        cat.options.splice(oIdx, 1);
        const curCor = String(cat.correctOption || "").toUpperCase();
        if (curCor) {
          const corIdx = curCor.charCodeAt(0) - 65;
          if (corIdx === oIdx) cat.correctOption = "";
          else if (corIdx > oIdx) cat.correctOption = getOptionLetter(corIdx - 1);
        }
        saveState();
        renderEditor();
      }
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
    if (target.dataset.edLlMode) {
      editorLifelineMode = target.dataset.edLlMode;
      renderEditor();
      return;
    }
    if (target.dataset.edAddLifeline !== undefined) {
      const [tIdxStr, modeStr] = String(target.dataset.edAddLifeline).split(":");
      const team = state.config.teams[Number(tIdxStr)];
      getTeamLifelines(team, modeStr || editorLifelineMode).push({ id: `ll_${Date.now()}`, name: "Nowe Koło", icon: "🌟", desc: "Opis...", used: false });
      saveState();
      renderAll();
      renderEditor();
      return;
    }
    if (target.dataset.edDelLifeline) {
      const parts = target.dataset.edDelLifeline.split(":");
      const tIdx = Number(parts[0]);
      const mode = parts.length === 3 ? parts[1] : editorLifelineMode;
      const lIdx = Number(parts.length === 3 ? parts[2] : parts[1]);
      getTeamLifelines(state.config.teams[tIdx], mode).splice(lIdx, 1);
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
        if (Array.isArray(state.runtime.numbersLockedTileIds)) {
          state.runtime.numbersLockedTileIds = state.runtime.numbersLockedTileIds.filter((id) => id !== removed.id);
        }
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
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "turniej-konfiguracja.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return;
    }
    if (target.id === "btn-export-datajs") {
      const content = `// Wygenerowano z Edytora Turnieju o Grach\nwindow.DEFAULT_TOURNAMENT_DATA = ${JSON.stringify(state.config, null, 2)};\n`;
      const blob = new Blob([content], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "data.js";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return;
    }
    if (target.id === "btn-ed-reset-progress") return resetMatchProgress();
    if (target.id === "btn-ed-factory-reset") return factoryResetToBasic();
  });

  // -------------------- DRAG & DROP DLA BLOCZKÓW KOLEJNOŚCIOWYCH (HOST + AKTYWNY KAPITAN) --------------------
  document.addEventListener("dragstart", (e) => {
    const row = e.target.closest("[data-order-drag]");
    const canDrag = Boolean(window.TurniejNet?.isHost() || (canLocalCaptainControlQuestion() && !state.runtime.orderCheckResult));
    if (!row || !canDrag) return;
    orderDragIdx = Number(row.dataset.orderDrag);
    row.classList.add("is-dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(orderDragIdx));
    }
  });

  document.addEventListener("dragover", (e) => {
    if (orderDragIdx === null) return;
    const row = e.target.closest("[data-order-slot]");
    if (!row) return;
    const toIdx = Number(row.dataset.orderSlot);
    if (state.runtime.orderBlocks?.[toIdx]?.locked) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    $$(".order-block-row.is-drag-over").forEach((el) => {
      if (el !== row) el.classList.remove("is-drag-over");
    });
    row.classList.add("is-drag-over");
  });

  document.addEventListener("dragleave", (e) => {
    const row = e.target.closest("[data-order-slot]");
    if (row && !row.contains(e.relatedTarget)) row.classList.remove("is-drag-over");
  });

  document.addEventListener("drop", (e) => {
    if (orderDragIdx === null) return;
    const row = e.target.closest("[data-order-slot]");
    $$(".order-block-row.is-drag-over, .order-block-row.is-dragging").forEach((el) => {
      el.classList.remove("is-drag-over", "is-dragging");
    });
    const fromIdx = orderDragIdx;
    orderDragIdx = null;
    const isHost = Boolean(window.TurniejNet?.isHost());
    const isCapCtrl = !isHost && canLocalCaptainControlQuestion() && !state.runtime.orderCheckResult;
    if (!row || (!isHost && !isCapCtrl)) return;
    e.preventDefault();
    const toIdx = Number(row.dataset.orderSlot);
    if (fromIdx !== toIdx) {
      if (isHost) {
        swapOrderBlocks(fromIdx, toIdx);
      } else {
        orderSelectedIdx = null;
        SoundFX.swap();
        window.TurniejNet.sendCaptainAnswerInput({ kind: "order-swap", idxA: fromIdx, idxB: toIdx });
      }
    }
  });

  document.addEventListener("dragend", () => {
    orderDragIdx = null;
    $$(".order-block-row.is-drag-over, .order-block-row.is-dragging").forEach((el) => {
      el.classList.remove("is-drag-over", "is-dragging");
    });
  });

  // -------------------- INPUT / CHANGE --------------------
  document.addEventListener("input", (e) => {
    const el = e.target;
    // Inline ustawienia Bingo & Numerki
    if (el.id === "ed-qtimer-sec") {
      const sec = Math.max(5, Math.min(300, Number(el.value || 30)));
      state.config.meta.answerTimerSeconds = sec;
      if (!isQuestionActive()) resetQuestionTimer(sec, false);
      else saveState();
      return;
    }
    if (el.id === "input-bingo-every") {
      state.config.bingo.bonusEveryCells = Math.max(2, Math.min(7, Math.round(Number(el.value || 4))));
      saveState();
      renderBingo();
      return;
    }
    if (el.id === "input-bingo-bonus-pts") {
      state.config.bingo.bingoCellBonus = Math.max(0, Number(el.value || 0));
      saveState();
      renderBingo();
      return;
    }
    if (el.id === "input-estimate-guess" || el.dataset.estimateInput) {
      const rawStr = el.value;
      const res = parseEstimateInputValue(rawStr);
      if (window.TurniejNet?.isHost()) {
        $$("[data-estimate-input], #input-estimate-guess").forEach((other) => {
          if (other !== el) other.value = rawStr;
        });
        if (res.kind === "empty" || res.kind === "valid") {
          state.runtime.estimateGuess = res.value;
          saveState();
        }
      } else if (canLocalCaptainControlQuestion() && !state.runtime.estimateChecked) {
        lastLocalEstimateInputAt = Date.now();
        $$("[data-estimate-input], #input-estimate-guess").forEach((other) => {
          if (other !== el) other.value = rawStr;
        });
        if (res.kind === "empty" || res.kind === "valid") {
          state.runtime.estimateGuess = res.value;
          window.TurniejNet.sendCaptainAnswerInput({ kind: "estimate", value: res.value });
        }
      }
      return;
    }
    if (el.id === "ed-clues-timer-sec") {
      const sec = Math.max(5, Math.min(120, Math.round(Number(el.value || 15))));
      state.config.meta.fourCluesTimerSeconds = sec;
      if (state.runtime.view === "clues" && !isQuestionActive()) resetQuestionTimer(sec, false);
      else saveState();
      return;
    }
    if (el.id === "ed-clues-penalty-pct") {
      state.config.fourClues.wrongPenaltyRatio = Math.max(0, Math.min(100, Number(el.value || 0))) / 100;
      saveState();
      renderFourClues();
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      return;
    }
    if (el.id === "ed-bingo-hidden-mods") {
      state.config.bingo.hiddenModifiersCount = Math.max(0, Math.min(5, Number(el.value || 0)));
      if (Object.keys(state.runtime.bingoOwners || {}).length === 0) {
        state.runtime.bingoHiddenModifiers = generateBingoHiddenModifiers(state.config);
      }
      saveState();
      return;
    }
    if (el.id === "input-trade-topup-amt") {
      numbersTradeTopup.amount = Math.max(0, Math.round(Number(el.value || 0)));
      const btnNow = $("#btn-trade-topup-now");
      if (btnNow) btnNow.disabled = numbersTradeTopup.amount <= 0;
      const fromIdx = numbersTradeTopup.fromIdx === 1 ? 1 : 0;
      const toIdx = fromIdx === 0 ? 1 : 0;
      const fromTeam = state.config.teams[fromIdx];
      const toTeam = state.config.teams[toIdx];
      const hint = $(".trade-topup-hint", $("#numbers-trade-topup-bar"));
      if (hint) {
        hint.classList.toggle("is-armed", numbersTradeTopup.amount > 0);
        hint.innerHTML =
          numbersTradeTopup.amount > 0
            ? `⚡ UZBROJONA DOPŁATA: <strong>${esc(fromTeam.icon)} ${esc(fromTeam.name)} ➔ ${esc(toTeam.icon)} ${esc(toTeam.name)} (+${numbersTradeTopup.amount} PKT)</strong> — naliczy się automatycznie przy następnej zamianie kart albo po kliknięciu „Przelej teraz”.`
            : `💡 Ustaw kwotę dopłaty, jeśli jedna drużyna dorzuca punkty do wymiany kart (albo chce odkupić kartę za punkty).`;
      }
      return;
    }
    if (el.id === "input-num-picks-limit") {
      state.config.numbersGame.picksPerTeam = Math.max(1, Math.min(12, Number(el.value || 4)));
      saveState();
      renderNumbersGame();
      return;
    }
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
      const [tIdxStr, field] = el.dataset.teamField.split(":");
      const tIdx = Number(tIdxStr);
      if (field === "score") {
        const nextVal = Number(el.value || 0);
        const prevVal = Number(state.config.teams[tIdx].score || 0);
        const diff = nextVal - prevVal;
        state.config.teams[tIdx].score = nextVal;
        if (diff !== 0) recordModePoints("other", tIdx, diff);
      } else {
        state.config.teams[tIdx][field] = el.value;
      }
      saveState();
      renderAll();
    } else if (el.dataset.playerField) {
      const [tIdx, pIdx, field] = el.dataset.playerField.split(":");
      state.config.teams[Number(tIdx)].players[Number(pIdx)][field] = el.value;
      saveState();
      renderPlayersDocks();
      renderLobby();
    } else if (el.id === "tool-wheel-textarea") {
      const lines = el.value.split("\n").map((s) => s.trim()).filter(Boolean);
      if (lines.length) {
        toolWheelItems = lines;
        getToolsState().wheelItems = [...lines];
        drawFortuneWheel($("#tool-wheel-canvas"), lines, wheelCurrentAngle);
      }
    } else if (el.dataset.lifelineField) {
      const parts = el.dataset.lifelineField.split(":");
      const tIdx = Number(parts[0]);
      const mode = parts.length === 4 ? parts[1] : editorLifelineMode;
      const lIdx = Number(parts.length === 4 ? parts[2] : parts[1]);
      const field = parts.length === 4 ? parts[3] : parts[2];
      getTeamLifelines(state.config.teams[tIdx], mode)[lIdx][field] = el.value;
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
    } else if (el.id === "ed-bingo-max-steals") {
      const nextMax = Math.max(0, Math.min(20, Number(el.value || 0)));
      state.config.bingo.maxStealsPerTeam = nextMax;
      state.runtime.teamStealsLeft = [nextMax, nextMax];
      saveState();
      renderScoreboardBar();
      renderBingo();
    } else if (el.dataset.edBingoPairL !== undefined || el.dataset.edBingoPairR !== undefined) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "", mediaType: "none", mediaUrl: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (!Array.isArray(cell.matchPairs)) cell.matchPairs = [];
      const isL = el.dataset.edBingoPairL !== undefined;
      const pIdx = Number(isL ? el.dataset.edBingoPairL : el.dataset.edBingoPairR);
      while (cell.matchPairs.length <= pIdx) cell.matchPairs.push({ left: "", right: "" });
      if (isL) cell.matchPairs[pIdx].left = el.value;
      else cell.matchPairs[pIdx].right = el.value;
      saveState();
    } else if (el.dataset.edBingoEst) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "", mediaType: "none", mediaUrl: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      if (!cell.estimate) cell.estimate = { target: 100, tolerance: 15, unit: "", min: 0, max: 200 };
      const field = el.dataset.edBingoEst;
      cell.estimate[field] = field === "unit" ? el.value : Number(el.value || 0);
      saveState();
    } else if (el.dataset.edBingoOrder !== undefined) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "", mediaType: "none", mediaUrl: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      const oIdx = Number(el.dataset.edBingoOrder);
      if (!Array.isArray(cell.orderItems)) cell.orderItems = [];
      while (cell.orderItems.length <= oIdx) cell.orderItems.push("");
      cell.orderItems[oIdx] = el.value;
      saveState();
      renderBingo();
    } else if (el.dataset.edBingoOpt !== undefined) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "", mediaType: "none", mediaUrl: "" };
      const cell = state.config.bingo.cells[editorSelectedBingoKey];
      const oIdx = Number(el.dataset.edBingoOpt);
      if (!Array.isArray(cell.options)) cell.options = ["", "", "", ""];
      while (cell.options.length <= oIdx) cell.options.push("");
      cell.options[oIdx] = el.value;
      saveState();
    } else if (el.dataset.edAuctionOpt) {
      const [cIdx, oIdx] = el.dataset.edAuctionOpt.split(":").map(Number);
      const cat = state.config.auction.categories[cIdx];
      if (cat) {
        if (!Array.isArray(cat.options)) cat.options = ["", "", "", ""];
        while (cat.options.length <= oIdx) cat.options.push("");
        cat.options[oIdx] = el.value;
        saveState();
      }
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
      state.config.auction.timerSeconds = Math.max(5, Number(el.value || 10));
      saveState();
    } else if (el.id === "ed-auction-minbid") {
      state.config.auction.minBid = Math.max(1, Number(el.value || 5));
      saveState();
    } else if (el.id === "ed-auction-start-chips") {
      const oldStart = getAuctionStartingChips();
      const newStart = Math.max(0, Number(el.value || 0));
      state.config.auction.startingChips = newStart;
      ensureAuctionWalletRuntime();
      if (
        !state.runtime.auctionSettled &&
        Object.keys(state.runtime.auctionDone || {}).length === 0 &&
        state.runtime.auctionWallets[0] === oldStart &&
        state.runtime.auctionWallets[1] === oldStart
      ) {
        state.runtime.auctionWallets = [newStart, newStart];
      }
      saveState();
      renderAuction();
    } else if (el.id === "ed-auction-loan-amt") {
      state.config.auction.loanAmount = Math.max(10, Number(el.value || 100));
      saveState();
      renderAuction();
    } else if (el.id === "ed-auction-loan-fee") {
      state.config.auction.loanFeePct = Math.max(0, Math.min(100, Number(el.value || 0)));
      saveState();
      renderAuction();
    } else if (el.id === "ed-auction-max-loans") {
      state.config.auction.maxLoansPerTeam = Math.max(0, Math.min(10, Number(el.value || 0)));
      saveState();
      renderAuction();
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
    if (el.id === "input-estimate-guess" || el.dataset?.estimateInput) {
      flushCaptainEstimateInput(el);
      return;
    }
    if (el.id === "chk-discord-voice-mode") {
      const enabled = Boolean(el.checked);
      await window.TurniejNet?.setDiscordVoiceMode?.(enabled);
      updateNetworkButtonStatus();
      updateGateMediaButtons();
      renderScoreboardBar();
      if (!$("#network-modal").classList.contains("hidden")) renderNetworkModal();
      toast(
        enabled
          ? "🎙️ Tryb Discord WŁĄCZONY — tylko podświetlenie głosu (0 echa)"
          : "🔊 Pełne audio przez stronę WŁĄCZONE",
        enabled ? "#10b981" : "#38bdf8"
      );
      return;
    }
    if (el.id === "chk-auto-zoom") {
      autoZoomEnabled = el.checked;
      toast(autoZoomEnabled ? "🎯 Auto-Zoom WŁĄCZONY!" : "🎯 Auto-Zoom wyłączony", "#00e5ff");
      return;
    }
    if (el.id === "chk-qtimer-autostart") {
      state.config.meta.answerTimerAutoStart = el.checked;
      saveState();
      toast(el.checked ? "⏱️ Auto-start licznika WŁĄCZONY" : "⏱️ Auto-start licznika wyłączony", "#00e5ff");
      return;
    }
    if (el.id === "chk-qtimer-autofail") {
      state.config.meta.answerTimerAutoFail = el.checked;
      saveState();
      toast(el.checked ? "⏱️ Auto-porażka po końcu czasu WŁĄCZONA" : "⏱️ Auto-porażka wyłączona", "#00e5ff");
      return;
    }
    if (el.id === "ed-auction-ratio") {
      state.config.auction.chipsToPtsRate = Math.max(0.1, Number(el.value || 1));
      saveState();
      renderAuction();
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
    if (el.id === "direct-image-crop-input" && el.files?.[0] && pendingDirectCropRequest) {
      const req = pendingDirectCropRequest;
      pendingDirectCropRequest = null;
      try {
        const isLogo = req.kind === "logo";
        const dataUrl = await openImageCropper(el.files[0], {
          title: isLogo ? "✂️ Kadruj Logo Drużyny" : "✂️ Kadruj Avatar",
          aspect: isLogo ? 1 : 4 / 3,
          outW: isLogo ? 256 : 320,
          outH: isLogo ? 256 : 240
        });
        if (!dataUrl) return;

        if (isLogo) {
          if (window.TurniejNet?.isHost()) {
            state.config.teams[req.teamIdx].image = dataUrl;
            saveState();
            renderAll();
            toast("🖼️ Zapisano wykadrowane logo drużyny!", "#10b981");
          } else if (window.TurniejNet?.isCaptain()) {
            window.TurniejNet.sendTeamImage(dataUrl);
            toast("🖼️ Wysłano wykadrowane logo drużyny!", "#10b981");
          }
        } else if (req.target === "self") {
          if (window.TurniejNet?.isCamEnabled()) await window.TurniejNet.toggleCamera();
          window.TurniejNet?.sendMyAvatar(dataUrl);
          toast("🖼️ Zapisano Twój wykadrowany avatar (widoczny dla wszystkich)!", "#10b981");
        } else if (req.target === "host" && window.TurniejNet?.isHost()) {
          if (window.TurniejNet?.isCamEnabled()) await window.TurniejNet.toggleCamera();
          if (!state.config.meta.host) state.config.meta.host = { name: "Gospodarz", icon: "🎙️", avatar: "" };
          state.config.meta.host.avatar = dataUrl;
          saveState();
          renderScoreboardBar();
          if (state.runtime.spotlight) renderSpotlight();
          toast("🖼️ Zapisano avatar Gospodarza!", "#10b981");
        } else if (req.target.startsWith("player:") && window.TurniejNet?.isHost()) {
          const [, tIdxStr, pIdxStr] = req.target.split(":");
          const tIdx = Number(tIdxStr);
          const pIdx = Number(pIdxStr);
          if (state.config.teams[tIdx]?.players[pIdx]) {
            state.config.teams[tIdx].players[pIdx].avatar = dataUrl;
            saveState();
            renderPlayersDocks();
            renderLobby();
            if (state.runtime.spotlight) renderSpotlight();
            if (state.runtime.podiumOpen) renderPodiumModal(false);
            toast("🖼️ Zapisano wykadrowany avatar gracza!", "#10b981");
          }
        }
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.id === "gate-avatar-input" && el.files?.[0]) {
      try {
        const cropped = await openImageCropper(el.files[0], { title: "✂️ Kadruj swój Avatar", aspect: 4 / 3, outW: 320, outH: 240 });
        if (!cropped) return;
        pendingGateAvatar = cropped;
        const prev = $("#gate-avatar-preview");
        if (prev) {
          prev.src = pendingGateAvatar;
          prev.classList.remove("hidden");
        }
        $("#gate-avatar-icon")?.classList.add("hidden");
        toast("🖼️ Wykadrowano Twój avatar!", "#10b981");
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
        const cropped = await openImageCropper(el.files[0], { title: "✂️ Kadruj Logo Drużyny", aspect: 1, outW: 256, outH: 256 });
        if (!cropped) return;
        pendingGateTeamImage = cropped;
        const prev = $("#gate-team-logo-preview");
        if (prev) {
          prev.src = pendingGateTeamImage;
          prev.classList.remove("hidden");
        }
        toast("🖼️ Wykadrowano obraz drużyny!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.dataset.uploadTeamLogo !== undefined && el.files?.[0]) {
      try {
        const tIdx = Number(el.dataset.uploadTeamLogo);
        const cropped = await openImageCropper(el.files[0], { title: "✂️ Kadruj Logo Drużyny", aspect: 1, outW: 256, outH: 256 });
        if (!cropped) return;
        state.config.teams[tIdx].image = cropped;
        saveState();
        renderAll();
        renderEditor();
        toast("🖼️ Zapisano wykadrowany obraz drużyny!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.id === "upload-host-avatar" && el.files?.[0]) {
      try {
        const cropped = await openImageCropper(el.files[0], { title: "✂️ Kadruj Avatar Gospodarza", aspect: 4 / 3, outW: 320, outH: 240 });
        if (!cropped) return;
        if (window.TurniejNet?.isCamEnabled()) await window.TurniejNet.toggleCamera();
        if (!state.config.meta.host) state.config.meta.host = { name: "Gospodarz", icon: "🎙️", avatar: "" };
        state.config.meta.host.avatar = cropped;
        saveState();
        renderScoreboardBar();
        if (state.runtime.spotlight) renderSpotlight();
        toast("🖼️ Zapisano wykadrowany avatar Gospodarza!", "#10b981");
      } catch (err) {
        toast(err.message, "#ef4444");
      }
      return;
    }
    if (el.dataset.uploadAvatar && el.files?.[0]) {
      try {
        const [tIdx, pIdx] = el.dataset.uploadAvatar.split(":").map(Number);
        const cropped = await openImageCropper(el.files[0], { title: "✂️ Kadruj Avatar Gracza", aspect: 4 / 3, outW: 320, outH: 240 });
        if (!cropped) return;
        state.config.teams[tIdx].players[pIdx].avatar = cropped;
        saveState();
        renderPlayersDocks();
        renderLobby();
        if (state.runtime.spotlight) renderSpotlight();
        if (state.runtime.podiumOpen) renderPodiumModal(false);
        toast("🖼️ Zapisano wykadrowany avatar gracza!", "#10b981");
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
        stopAuctionTimer();
        cancelAuctionRoulette();
        cancelToolsTimers();
        if (bingoBonusHighlightTimer) {
          clearTimeout(bingoBonusHighlightTimer);
          bingoBonusHighlightTimer = null;
        }
        const { config: normCfg } = normalizeConfig(imported, false);
        state.config = normCfg;
        state.runtime = buildFreshRuntime(state.config);
        for (let i = 0; i < 2; i++) {
          if (scoreRollRafs[i]) {
            cancelAnimationFrame(scoreRollRafs[i]);
            scoreRollRafs[i] = null;
          }
          displayedTeamScores[i] = Number(state.config.teams[i]?.score || 0);
        }
        lastAnimatedBidPulseId = 0;
        lastAnimatedLifelinePulseId = 0;
        activeControlTeamIdx = 0;
        auctionTimeLeft = state.config.auction.timerSeconds || 10;
        localBoardPeek = false;
        lastCluesLockWholeSec = 0;
        hostLocalPeek.bingo = false;
        hostLocalPeek.clues = false;
        hostLocalPeek.auction = false;
        numbersActionMode = null;
        numbersTradeFirstId = null;
        numbersTradeTopup = { fromIdx: 0, amount: 0 };
        window.TurniejNet?.hostClearSecretPeek();
        window.TurniejNet?.hostClearSecretClues();
        window.TurniejNet?.resetBuzzer();
        window.TurniejNet?.clearSuggestions();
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
  $("#btn-open-tools").addEventListener("click", () => {
    if (getToolsState().open) closeToolsModal();
    else openToolsModal();
  });
  $("#btn-toggle-hud").addEventListener("click", () => {
    state.runtime.docksVisible = !state.runtime.docksVisible;
    saveState(true);
    renderPlayersDocks();
  });
  $("#btn-sound").addEventListener("click", () => {
    const muted = SoundFX.toggleMute();
    $("#btn-sound").textContent = muted ? "🔇 Wyciszone" : "🔊 Dźwięki";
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
    if (!confirm("Wyczyścić planszę Bingo i wylosować nowe ukryte modyfikatory?")) return;
    if (bingoBonusHighlightTimer) {
      clearTimeout(bingoBonusHighlightTimer);
      bingoBonusHighlightTimer = null;
    }
    const maxS = getMaxStealsPerTeam();
    activeBingoCellKey = null;
    state.runtime.bingoActiveKey = null;
    state.runtime.bingoAnswerShown = false;
    state.runtime.bingoStealMode = false;
    state.runtime.bingoStealOffer = null;
    state.runtime.bingoOwners = {};
    state.runtime.bingoAwardedLines = [];
    state.runtime.bingoAwardedRuns = [];
    state.runtime.bingoCellBonusCount = { team1: 0, team2: 0 };
    state.runtime.bingoBonusHighlight = null;
    state.runtime.bingoHiddenModifiers = generateBingoHiddenModifiers(state.config);
    state.runtime.bingoActiveModifier = null;
    state.runtime.usedBackupIds = [];
    state.runtime.teamStealsLeft = [maxS, maxS];
    window.TurniejNet?.clearSuggestions();
    autoResetTimerIfIdle();
    saveState();
    renderScoreboardBar();
    renderBingo();
  });

  // 4 Materiały
  $("#btn-clues-prev").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRoundIndex--;
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesAnswerShown = false;
    state.runtime.cluesFirstLockUntil = 0;
    state.runtime.activeShieldTeams = [false, false];
    lastCluesLockWholeSec = 0;
    hostLocalPeek.clues = false;
    if (state.runtime.spotlight?.kind === "clue") {
      state.runtime.spotlight = null;
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
    }
    window.TurniejNet?.hostClearSecretClues();
    window.TurniejNet?.resetBuzzer();
    autoResetTimerIfIdle();
    SoundFX.click();
    saveState();
    renderScoreboardBar();
    renderFourClues();
    renderPlayersDocks();
    if (state.runtime.spotlight) renderSpotlight();
  });
  $("#btn-clues-next").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRoundIndex++;
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesAnswerShown = false;
    state.runtime.cluesFirstLockUntil = 0;
    state.runtime.activeShieldTeams = [false, false];
    lastCluesLockWholeSec = 0;
    hostLocalPeek.clues = false;
    if (state.runtime.spotlight?.kind === "clue") {
      state.runtime.spotlight = null;
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
    }
    window.TurniejNet?.hostClearSecretClues();
    window.TurniejNet?.resetBuzzer();
    autoResetTimerIfIdle();
    SoundFX.flip();
    saveState();
    renderScoreboardBar();
    renderFourClues();
    renderPlayersDocks();
    if (state.runtime.spotlight) renderSpotlight();
  });
  $("#btn-clues-hide-all").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesAnswerShown = false;
    state.runtime.cluesFirstLockUntil = 0;
    state.runtime.activeShieldTeams = [false, false];
    lastCluesLockWholeSec = 0;
    hostLocalPeek.clues = false;
    if (state.runtime.spotlight?.kind === "clue") {
      state.runtime.spotlight = null;
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
    }
    window.TurniejNet?.hostClearSecretClues();
    autoResetTimerIfIdle();
    SoundFX.click();
    saveState();
    renderScoreboardBar();
    renderFourClues();
    renderPlayersDocks();
    if (state.runtime.spotlight) renderSpotlight();
  });

  // Licytacja
  $("#btn-auction-random").addEventListener("click", runAuctionRoulette);
  $("#btn-auction-reset").addEventListener("click", () => {
    if (!confirm("Odblokować wszystkie kategorie i zresetować portfele żetonów Licytacji?")) return;
    stopAuctionTimer();
    cancelAuctionRoulette();
    if (state.runtime.auctionSettled) unsettleAuctionFromMatchScore(true);
    refundAuctionEscrow(true);
    const startChips = getAuctionStartingChips();
    state.runtime.auctionDone = {};
    state.runtime.auctionStage = "pick";
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionPassed = [false, false];
    state.runtime.auctionActiveCatId = null;
    state.runtime.auctionWallets = [startChips, startChips];
    state.runtime.auctionLoansTaken = [0, 0];
    state.runtime.auctionLoanDebt = [0, 0];
    state.runtime.auctionSettled = false;
    state.runtime.auctionSettlementInfo = null;
    state.runtime.auctionAnswerShown = false;
    hostLocalPeek.auction = false;
    resetAuctionTimer();
    autoResetTimerIfIdle();
    saveState();
    renderScoreboardBar();
    renderPlayersDocks();
    renderLobby();
    renderAuction();
  });
  $("#btn-timer-start").addEventListener("click", startAuctionTimer);
  $("#btn-timer-reset").addEventListener("click", () => {
    resetAuctionTimer();
    if (window.TurniejNet?.isHost()) saveState();
  });
  $("#btn-auction-lock").addEventListener("click", lockAuctionToQuestion);
  $("#btn-auction-clear-bids").addEventListener("click", () => {
    refundAuctionEscrow(false);
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionPassed = [false, false];
    resetAuctionTimer();
    saveState();
    renderScoreboardBar();
    renderLobby();
    renderAuction();
  });
  $("#btn-auction-back-to-pick").addEventListener("click", () => {
    stopAuctionTimer();
    refundAuctionEscrow(false);
    state.runtime.auctionStage = "pick";
    state.runtime.auctionActiveCatId = null;
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionPassed = [false, false];
    autoResetTimerIfIdle();
    saveState();
    renderScoreboardBar();
    renderPlayersDocks();
    renderLobby();
    renderAuction();
  });

  // Numerki
  $("#btn-numbers-peek").addEventListener("click", () => {
    state.runtime.numbersPeek = !state.runtime.numbersPeek;
    saveState(true);
    renderNumbersGame();
  });
  $("#btn-numbers-shuffle").addEventListener("click", animateNumbersShuffle);

  // Skróty klawiszowe — działają NATYCHMIAST bez klikania czegokolwiek!
  document.addEventListener("keydown", (e) => {
    const ae = document.activeElement;
    // Ignoruj skróty TYLKO jeśli fokus jest w WIDOCZNYM polu tekstowym (nigdy w ukrytym inpucie!)
    if (ae && ["INPUT", "TEXTAREA", "SELECT"].includes(ae.tagName) && ae.offsetParent !== null) return;

    // SPACJA dla połączonego gracza = BUZZER (TYLKO w trybie „4 Materiały”!)
    if (e.code === "Space" && window.TurniejNet && !window.TurniejNet.isHost()) {
      if (state.runtime.view === "clues") {
        e.preventDefault();
        const lockSec = getCluesBuzzerLockRemainingSec();
        if (lockSec > 0) {
          SoundFX.wrong();
          toast(`🔒 Buzzer odblokuje się za ${lockSec}s!`, "#fbbf24");
          return;
        }
        window.TurniejNet.pressBuzzer();
      }
      return;
    }

    if (e.key === "Escape") {
      blurActiveFocus(true);
      // Kolejność zamykania zgodna ze stosem z-index: 800 -> 700 -> 600 -> 500 -> 360 -> 240
      if (cropSession) {
        closeImageCropper(true);
        return;
      }
      if (!$("#score-edit-modal").classList.contains("hidden")) {
        $("#score-edit-modal").classList.add("hidden");
        return;
      }
      if ($("#wallet-edit-modal") && !$("#wallet-edit-modal").classList.contains("hidden")) {
        closeWalletEditModal();
        return;
      }
      if ($("#streak-edit-modal") && !$("#streak-edit-modal").classList.contains("hidden")) {
        closeStreakEditModal();
        return;
      }
      if (state.runtime.podiumOpen && window.TurniejNet?.isHost()) {
        closePodiumModal();
        return;
      }
      const openOverlayModals = ["#media-modal", "#hotkeys-modal", "#network-modal", "#editor-modal"]
        .map((sel) => $(sel))
        .filter((m) => m && !m.classList.contains("hidden"));
      if (openOverlayModals.length) {
        openOverlayModals.forEach((m) => {
          stopAllActiveMedia(m);
          m.classList.add("hidden");
        });
        return;
      }
      if (numbersActionMode && window.TurniejNet?.isHost()) {
        numbersActionMode = null;
        renderNumbersGame();
        return;
      }
      if (state.runtime.captainNumbersAction && window.TurniejNet?.isHost()) {
        if (cancelCaptainNumbersAction({ refund: true, reason: "host" })) {
          saveState();
          renderNumbersGame();
          renderPlayersDocks();
          if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        }
        return;
      }
      if (state.runtime.toolsState?.open && window.TurniejNet?.isHost()) {
        closeToolsModal();
        return;
      }
      if (!window.TurniejNet?.isHost() && localBoardPeek && state.runtime.spotlight) {
        localBoardPeek = false;
        SoundFX.click();
        syncSpotlightBoardPeekUI();
        return;
      }
      if (state.runtime.spotlight && state.runtime.spotlightBoardPeek && window.TurniejNet?.isHost()) {
        toggleSpotlightBoardPeek();
        return;
      }
      if (state.runtime.spotlight && window.TurniejNet?.isHost()) {
        closeSpotlightWindow();
        return;
      }
      if (state.runtime.focusMode && window.TurniejNet?.isHost()) {
        state.runtime.focusMode = false;
        saveState();
        applyFocusMode();
        return;
      }
      return;
    }

    if (!window.TurniejNet?.isHost()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const k = e.key.toLowerCase();
    const otherModalOpen =
      !$("#editor-modal").classList.contains("hidden") ||
      !$("#network-modal").classList.contains("hidden") ||
      !$("#score-edit-modal").classList.contains("hidden") ||
      Boolean($("#wallet-edit-modal") && !$("#wallet-edit-modal").classList.contains("hidden")) ||
      Boolean($("#streak-edit-modal") && !$("#streak-edit-modal").classList.contains("hidden")) ||
      !$("#crop-modal").classList.contains("hidden") ||
      !$("#podium-modal").classList.contains("hidden") ||
      !$("#hotkeys-modal").classList.contains("hidden") ||
      !$("#media-modal").classList.contains("hidden");

    // H / ? : Pokaż / ukryj tabelę skrótów (o ile nie jest otwarty inny modal formularza)
    if (k === "h" || e.key === "?") {
      const blockingModal =
        !$("#editor-modal").classList.contains("hidden") ||
        !$("#network-modal").classList.contains("hidden") ||
        !$("#score-edit-modal").classList.contains("hidden") ||
        Boolean($("#wallet-edit-modal") && !$("#wallet-edit-modal").classList.contains("hidden")) ||
        Boolean($("#streak-edit-modal") && !$("#streak-edit-modal").classList.contains("hidden")) ||
        !$("#crop-modal").classList.contains("hidden") ||
        !$("#podium-modal").classList.contains("hidden");
      if (!blockingModal) {
        $("#hotkeys-modal").classList.toggle("hidden");
      }
      return;
    }

    if (otherModalOpen) return;

    // 1–9 podczas otwartego pytania ABCD+ -> zaznacz odpowiedź A–I!
    if (/^[1-9]$/.test(e.key) && state.runtime.bingoStealOffer?.phase !== "offer") {
      const abcdItem = getActiveInteractiveQuestionItem();
      if (abcdItem && hasVisibleAbcd(abcdItem)) {
        const opts = getItemOptionsList(abcdItem);
        const picked = opts[Number(e.key) - 1];
        if (picked && !(state.runtime.abcdEliminated || []).includes(picked.letter)) {
          e.preventDefault();
          state.runtime.abcdSelected = state.runtime.abcdSelected === picked.letter ? null : picked.letter;
          SoundFX.click();
          saveState();
          if (state.runtime.spotlight?.kind === "team") renderSpotlight();
          if (state.runtime.view === "auction") renderAuction();
          return;
        }
      }
    }

    // TAB / Z: Przełącz aktywną drużynę do sterowania!
    if (e.key === "Tab" || k === "z") {
      e.preventDefault();
      blurActiveFocus(true);
      switchActiveControlTeam();
      return;
    }

    // ENTER / + : Inteligentne zatwierdzenie (jeśli zaznaczono ABCD / P-F / Strzał w cel -> sam sprawdza poprawność; w przeciwnym razie ZALICZ!)
    if (e.key === "Enter" || e.key === "+" || e.key === "=") {
      e.preventDefault();
      blurActiveFocus(true);
      if (e.key === "Enter" && (!state.runtime.bingoStealOffer || state.runtime.bingoStealOffer.phase === "answering")) {
        const activeItem = state.runtime.bingoActiveKey
          ? state.config.bingo.cells[state.runtime.bingoActiveKey]
          : state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId
          ? state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId)
          : null;
        if (activeItem) {
          if (hasLuckGame(activeItem) && state.runtime.luckState && !state.runtime.luckState.resolved && state.runtime.luckState.pendingAct) {
            playLuckGameAction(state.runtime.luckState.pendingAct);
            return;
          }
          if (hasTrueFalse(activeItem) && state.runtime.tfSelected) {
            const cor = String(activeItem.tfAnswer || "").toLowerCase();
            if (cor === "true" || cor === "false") {
              resolveActiveTeamOutcome(state.runtime.tfSelected === cor, false);
              return;
            }
          }
          if (hasVisibleAbcd(activeItem) && state.runtime.abcdSelected && activeItem.correctOption) {
            const cor = String(activeItem.correctOption).toUpperCase();
            resolveActiveTeamOutcome(String(state.runtime.abcdSelected).toUpperCase() === cor, false);
            return;
          }
          if (hasEstimateQuestion(activeItem)) {
            if (!state.runtime.estimateChecked) {
              ($("#spotlight-modal:not(.hidden) [data-estimate-check]") || $("[data-estimate-check], #btn-estimate-check"))?.click();
              return;
            }
            if (state.runtime.estimateReveal) {
              resolveActiveTeamOutcome(Boolean(state.runtime.estimateReveal.hit), false);
              return;
            }
          }
          if (hasOrderBlocks(activeItem)) {
            if (!state.runtime.orderCheckResult) {
              ($("#spotlight-modal:not(.hidden) [data-order-check]") || $("[data-order-check], #btn-order-check"))?.click();
              return;
            }
            resolveActiveTeamOutcome(state.runtime.orderCheckResult.score === state.runtime.orderCheckResult.total, false);
            return;
          }
          if (hasMatchPairs(activeItem)) {
            if (!state.runtime.pairCheckResult) {
              ($("#spotlight-modal:not(.hidden) [data-pairs-check]") || $("[data-pairs-check], #btn-pairs-check"))?.click();
              return;
            }
            resolveActiveTeamOutcome(state.runtime.pairCheckResult.score === state.runtime.pairCheckResult.total, false);
            return;
          }
        }
      }
      resolveActiveTeamOutcome(true);
      return;
    }

    // SHIFT + BACKSPACE : Reset wszystkich ustawień i pytań do wersji podstawowej (BASIC)!
    if (e.shiftKey && e.key === "Backspace") {
      e.preventDefault();
      factoryResetToBasic();
      return;
    }

    // BACKSPACE / - : NIE ZALICZ i ODEJMIJ punkty aktywnej drużynie (+ centralny pop odpowiedzi!)
    if (e.key === "Backspace" || e.key === "-") {
      e.preventDefault();
      blurActiveFocus(true);
      resolveActiveTeamOutcome(false);
      return;
    }

    // U : Podczas oferty Kradzieży -> AKCEPTUJ KRADZIEŻ! W przeciwnym razie przełącz Steal w Bingo!
    if (k === "u" && state.runtime.bingoActiveKey) {
      e.preventDefault();
      if (state.runtime.bingoStealOffer?.phase === "offer") {
        acceptBingoStealOffer();
        return;
      }
      if (!state.runtime.bingoStealMode && getTeamStealsLeft(activeControlTeamIdx) <= 0) {
        SoundFX.wrong();
        toast(`⚠️ ${state.config.teams[activeControlTeamIdx].name} ma już 0/${getMaxStealsPerTeam()} Kradzieży!`, "#ef4444");
        return;
      }
      state.runtime.bingoStealMode = !state.runtime.bingoStealMode;
      SoundFX.click();
      saveState();
      renderScoreboardBar();
      renderSpotlight();
      toast(state.runtime.bingoStealMode ? "🔥 Tryb PRZEJĘCIA (Steal) AKTYWNY!" : "Tryb Przejęcia wyłączony", "#f97316");
      return;
    }

    // X : Podczas oferty / próby Kradzieży -> ODRZUĆ / NIEUDANA (z karą dla 1. drużyny)! Poza ofertą -> oznacz pole jako szare i zamknij!
    if (k === "x" && state.runtime.bingoActiveKey) {
      e.preventDefault();
      if (state.runtime.bingoStealOffer?.phase === "offer") {
        declineBingoStealOffer();
        return;
      }
      if (state.runtime.bingoStealOffer?.phase === "answering") {
        resolveBingoStealAnswer(false, false);
        return;
      }
      state.runtime.bingoOwners[state.runtime.bingoActiveKey] = "missed";
      markHiddenModifierTriggered(state.runtime.bingoActiveKey);
      window.TurniejNet?.clearSuggestions();
      SoundFX.click();
      closeBingoModal();
      renderBingo();
      return;
    }

    // K : Prywatny podgląd odpowiedzi Hosta (gracze tego nie widzą!)
    if (k === "k") {
      e.preventDefault();
      if (state.runtime.bingoActiveKey) {
        hostLocalPeek.bingo = !hostLocalPeek.bingo;
        SoundFX.click();
        renderSpotlight();
      } else if (state.runtime.view === "clues") {
        hostLocalPeek.clues = !hostLocalPeek.clues;
        SoundFX.click();
        renderFourClues();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      } else if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") {
        hostLocalPeek.auction = !hostLocalPeek.auction;
        SoundFX.click();
        renderAuction();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      }
      return;
    }

    // S / V / B : Licznik czasu (Start-Pauza / +15s / Reset); B przy otwartym Spotlight = Podgląd Planszy!
    if (k === "s") {
      toggleQuestionTimer();
      SoundFX.click();
      return;
    }
    if (k === "v") {
      addQuestionTimerSeconds(15);
      return;
    }
    if (k === "b" || e.code === "KeyB") {
      if (state.runtime.spotlight) {
        e.preventDefault();
        toggleSpotlightBoardPeek();
        return;
      }
      resetQuestionTimer(null, false);
      SoundFX.click();
      return;
    }

    if (k === "p") {
      toggleHostPreviewMode();
      return;
    }
    if (k === "g") {
      state.runtime.spotlight = state.runtime.spotlight?.kind === "host" ? null : { kind: "host" };
      state.runtime.spotlightBoardPeek = false;
      localBoardPeek = false;
      if (state.runtime.spotlight) SoundFX.spotlight();
      saveState();
      renderSpotlight();
      return;
    }
    if (k === "q" || k === "w" || k === "e") {
      const tVal = k === "q" ? 0 : k === "w" ? 1 : "both";
      const same = state.runtime.spotlight?.kind === "team" && state.runtime.spotlight?.teamIdx === tVal;
      if (same) {
        closeSpotlightWindow();
      } else {
        state.runtime.spotlight = { kind: "team", teamIdx: tVal };
        state.runtime.spotlightBoardPeek = false;
        localBoardPeek = false;
        if (tVal === 0 || tVal === 1) {
          activeControlTeamIdx = tVal;
          state.runtime.activeControlTeamIdx = tVal;
        }
        SoundFX.spotlight();
        saveState();
        renderScoreboardBar();
        renderPlayersDocks();
        renderSpotlight();
      }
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
    if (k === "l") {
      SoundFX.click();
      window.TurniejNet.toggleBuzzerLock();
      const locked = window.TurniejNet.getBuzzerState()?.locked;
      toast(locked ? "🔒 Buzzer ZABLOKOWANY (L)" : "🔓 Buzzer ODBLOKOWANY (L)", locked ? "#ef4444" : "#10b981");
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

  $("#score-edit-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveScoreEditModal();
    }
  });
  ["#wallet-edit-chips", "#wallet-edit-debt", "#wallet-edit-loans"].forEach((sel) => {
    $(sel)?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveWalletEditModal();
      }
    });
  });
  $("#streak-edit-val")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveStreakEditModal();
    }
  });

  // Interaktywne przeciąganie i zoom w Kadrowaniu Avatarów / Logo
  const cropStage = $("#crop-canvas-stage");
  cropStage?.addEventListener("pointerdown", (e) => {
    if (!cropSession) return;
    cropSession.dragging = true;
    cropSession.lastX = e.clientX;
    cropSession.lastY = e.clientY;
    cropStage.setPointerCapture?.(e.pointerId);
  });
  cropStage?.addEventListener("pointermove", (e) => {
    if (!cropSession || !cropSession.dragging) return;
    cropSession.offX += e.clientX - cropSession.lastX;
    cropSession.offY += e.clientY - cropSession.lastY;
    cropSession.lastX = e.clientX;
    cropSession.lastY = e.clientY;
    drawCropPreview();
  });
  const stopCropDrag = () => {
    if (cropSession) cropSession.dragging = false;
  };
  cropStage?.addEventListener("pointerup", stopCropDrag);
  cropStage?.addEventListener("pointercancel", stopCropDrag);
  cropStage?.addEventListener("wheel", (e) => {
    if (!cropSession) return;
    e.preventDefault();
    const slider = $("#crop-zoom-slider");
    if (!slider) return;
    const next = Math.max(50, Math.min(320, Number(slider.value || 100) + (e.deltaY < 0 ? 12 : -12)));
    slider.value = next;
    cropSession.scale = cropSession.baseScale * (next / 100);
    if ($("#crop-zoom-label")) $("#crop-zoom-label").textContent = `${next}%`;
    drawCropPreview();
  }, { passive: false });
  $("#crop-zoom-slider")?.addEventListener("input", (e) => {
    if (!cropSession) return;
    const pct = Number(e.target.value || 100);
    cropSession.scale = cropSession.baseScale * (pct / 100);
    if ($("#crop-zoom-label")) $("#crop-zoom-label").textContent = `${pct}%`;
    drawCropPreview();
  });

  // -------------------- ZABEZPIECZENIE PRZED KOPIOWANIEM DLA GRACZY --------------------
  let lastCopyWarnAt = 0;
  function shouldBlockPlayerCopy(targetEl) {
    if (window.TurniejNet?.isHost() && !hostPreviewMode) return false;
    if (targetEl && ["INPUT", "TEXTAREA", "SELECT"].includes(targetEl.tagName)) return false;
    return true;
  }
  function notifyCopyBlocked() {
    const now = Date.now();
    if (now - lastCopyWarnAt > 1800) {
      lastCopyWarnAt = now;
      toast("🚫 Kopiowanie tekstu jest zablokowane dla graczy!", "#ef4444");
    }
  }
  ["copy", "cut", "contextmenu", "dragstart", "selectstart"].forEach((evtName) => {
    document.addEventListener(evtName, (e) => {
      if (evtName === "dragstart" && e.target?.closest?.("[data-order-drag]") && canLocalCaptainControlQuestion() && !state.runtime.orderCheckResult) {
        return;
      }
      if (!shouldBlockPlayerCopy(e.target)) return;
      e.preventDefault();
      if (evtName === "copy" || evtName === "cut") notifyCopyBlocked();
    });
  });
  document.addEventListener("keydown", (e) => {
    if (!shouldBlockPlayerCopy(e.target)) return;
    const key = (e.key || "").toLowerCase();
    if ((e.ctrlKey || e.metaKey) && ["c", "x", "a", "u", "s"].includes(key)) {
      e.preventDefault();
      if (key === "c" || key === "x") notifyCopyBlocked();
    }
  });

  // -------------------- NATYCHMIASTOWY CICHY WSKAŹNIK „POZA OKNEM” (OD RAZU, TYLKO PRZY ZMIANIE STANU, ZERO MIGANIA!) --------------------
  let lastSentAway = false;
  function syncPlayerFocusNow() {
    if (!window.TurniejNet || window.TurniejNet.isHost() || !window.TurniejNet.isRoomActive()) {
      lastSentAway = false;
      return;
    }
    const awayNow = Boolean(isQuestionActive() && (document.hidden || !document.hasFocus()));
    if (awayNow !== lastSentAway) {
      lastSentAway = awayNow;
      window.TurniejNet.sendFocusAway(awayNow);
    }
  }
  window.addEventListener("blur", syncPlayerFocusNow);
  window.addEventListener("focus", syncPlayerFocusNow);
  document.addEventListener("visibilitychange", syncPlayerFocusNow);
  setInterval(syncPlayerFocusNow, 1000);

  // Kliknięcie na splash odpowiedzi pozwala zamknąć go wcześniej po przeczytaniu
  $("#answer-reveal-splash")?.addEventListener("click", () => {
    if (answerSplashTimeout) clearTimeout(answerSplashTimeout);
    $("#answer-reveal-splash")?.classList.add("hidden");
  });

  // Enter w polu Strzału w cel sprawdza wynik (Host) lub zapisuje strzał (Kapitan), a Enter w polu stawki Licytacji wysyła ofertę!
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (e.target?.id === "input-estimate-guess" || e.target?.dataset?.estimateInput) {
      e.preventDefault();
      e.stopPropagation();
      if (window.TurniejNet?.isHost()) {
        (
          e.target.closest(".est-puzzle-box")?.querySelector("[data-estimate-check], #btn-estimate-check") ||
          $("#spotlight-modal:not(.hidden) [data-estimate-check]") ||
          $("[data-estimate-check], #btn-estimate-check")
        )?.click();
      } else if (canLocalCaptainControlQuestion() && !state.runtime.estimateChecked) {
        const res = parseEstimateInputValue(e.target.value);
        if (res.kind === "empty" || res.kind === "valid") {
          lastLocalEstimateInputAt = Date.now();
          state.runtime.estimateGuess = res.value;
          window.TurniejNet.sendCaptainAnswerInput({ kind: "estimate", value: res.value, flush: true });
          toast("📍 Strzał zapisany — Gospodarz sprawdzi wynik!", "#38bdf8");
        } else {
          SoundFX.wrong();
          toast("⚠️ Wpisz poprawną liczbę!", "#ef4444");
        }
      }
      return;
    }
    if (e.target?.id === "custom-bid-input-0" || e.target?.id === "custom-bid-input-1") {
      e.preventDefault();
      e.stopPropagation();
      const idx = e.target.id.endsWith("-1") ? 1 : 0;
      const btn = $(`[data-place-bid="${idx}:custom:0"]`);
      if (btn && !btn.disabled) btn.click();
    }
  });

  document.addEventListener("focusout", (e) => {
    flushCaptainEstimateInput(e.target);
  });

  // START — Wymagane hasło Gospodarza (SHA-256) lub Dołączenie jako Gracz!
  const urlRoom = new URLSearchParams(window.location.search).get("room");
  const hasHostSession = sessionStorage.getItem(HOST_AUTH_SESSION_KEY) === HOST_PASS_HASH;

  if (urlRoom) {
    // Link zaproszenia zawsze otwiera ekran wejściowy dla Gracza — oczyść stan z domyślnych odpowiedzi!
    state = buildPublicState();
    showEntryGate("player", urlRoom);
  } else if (hasHostSession) {
    $("#entry-gate").classList.add("hidden");
    window.TurniejNet?.unlockHostRole();
    renderAll();
    switchView(state.runtime.view || "lobby", true);
  } else {
    state = buildPublicState();
    showEntryGate("player", "");
  }
})();
