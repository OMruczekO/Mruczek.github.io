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
  function showAnswerRevealSplash({ tag = "📢 POPRAWNA ODPOWIEDŹ", answerText = "", subText = "", color = "#fbbf24", sound = "", broadcast = true }) {
    const wrap = $("#answer-reveal-splash");
    const card = $("#answer-splash-card");
    if (!wrap || !card || !answerText) return;

    $("#answer-splash-tag").textContent = tag;
    $("#answer-splash-text").textContent = answerText;
    const subEl = $("#answer-splash-sub");
    if (subEl) {
      subEl.textContent = subText || "";
      subEl.classList.toggle("hidden", !subText);
    }
    card.style.setProperty("--ans-col", color || "#fbbf24");

    wrap.classList.remove("hidden");
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "";

    if (answerSplashTimeout) clearTimeout(answerSplashTimeout);
    answerSplashTimeout = setTimeout(() => wrap.classList.add("hidden"), 2450);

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
    const maxSteals = Math.max(0, Number(config?.bingo?.maxStealsPerTeam ?? 2));
    return {
      view: "lobby",
      docksVisible: true,
      focusMode: false,
      spotlight: null,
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
      bingoCellBonusCount: { team1: 0, team2: 0 },
      bingoBonusHighlight: null,
      teamStreaks: [0, 0],
      teamStealsLeft: [maxSteals, maxSteals],
      activeDoubleTeamIdx: null,
      activeShieldTeamIdx: null,
      activeHintUsed: null,
      abcdExpanded: false,
      abcdSelected: null,
      abcdEliminated: [],
      bingoActiveKey: null,
      bingoAnswerShown: false,
      bingoStealMode: false,
      bingoStealOffer: null,
      cluesRoundIndex: 0,
      cluesRevealed: [false, false, false, false],
      cluesFreeRevealBonus: 0,
      cluesAnswerShown: false,
      auctionDone: {},
      auctionStage: "pick",
      auctionBid: 0,
      auctionLeaderIdx: null,
      auctionEscrow: { teamIdx: null, amount: 0 },
      auctionActiveCatId: null,
      auctionAnswerShown: false,
      numbersPhase: "draft",
      numbersTurnIdx: 0,
      numbersClaims: {},
      numbersRevealed: {},
      numbersLockedTileIds: [],
      numbersPeek: false,
      numbersOrder: config.numbersGame.tiles.map((t) => t.id)
    };
  }

  function loadState() {
    const defConfig = deepClone(PRIVATE_DEFAULT_DATA);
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
      parsed.config.teams = (parsed.config.teams || defConfig.teams).map((t, i) => {
        const merged = {
          icon: i === 0 ? "⚡" : "🔥",
          ...defConfig.teams[i],
          ...t,
          players: (t.players || defConfig.teams[i].players).slice(0, 2)
        };
        ensureTeamLifelinesByMode(merged, i);
        return merged;
      });
      parsed.config.bingo = { ...defConfig.bingo, ...parsed.config.bingo };
      // Automatyczne uzupełnienie presetów ABCD w istniejących pytaniach Bingo (nawet ze starego localStorage!)
      if (parsed.config.bingo.cells && defConfig.bingo?.cells) {
        Object.keys(defConfig.bingo.cells).forEach((k) => {
          const defCell = defConfig.bingo.cells[k];
          const curCell = parsed.config.bingo.cells[k];
          if (curCell && defCell?.options?.length && (!Array.isArray(curCell.options) || !curCell.options.filter(Boolean).length)) {
            curCell.options = deepClone(defCell.options);
            curCell.correctOption = defCell.correctOption || "";
            if (curCell.hideOptionsUntilHint === undefined) curCell.hideOptionsUntilHint = Boolean(defCell.hideOptionsUntilHint);
          }
        });
      }
      parsed.config.fourClues = { ...defConfig.fourClues, ...parsed.config.fourClues };
      parsed.config.auction = { ...defConfig.auction, ...parsed.config.auction };
      parsed.config.numbersGame = { ...defConfig.numbersGame, ...parsed.config.numbersGame };

      const freshRt = buildFreshRuntime(parsed.config);
      parsed.runtime = { ...freshRt, ...parsed.runtime };
      parsed.runtime.toolsState = { ...freshRt.toolsState, ...(parsed.runtime.toolsState || {}) };
      parsed.runtime.qTimer = { ...freshRt.qTimer, ...(parsed.runtime.qTimer || {}) };
      if (!parsed.runtime.bingoCellBonusCount) parsed.runtime.bingoCellBonusCount = { team1: 0, team2: 0 };
      if (!Array.isArray(parsed.runtime.teamStreaks) || parsed.runtime.teamStreaks.length < 2) {
        parsed.runtime.teamStreaks = [0, 0];
      }
      const defMaxSteals = Math.max(0, Number(parsed.config.bingo?.maxStealsPerTeam ?? 2));
      if (!Array.isArray(parsed.runtime.teamStealsLeft) || parsed.runtime.teamStealsLeft.length < 2) {
        parsed.runtime.teamStealsLeft = [defMaxSteals, defMaxSteals];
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
  let numbersActionMode = null; // { kind: "lock"|"force-swap"|"secret-peek", teamIdx, firstTileId: null }
  let numbersIsShuffling = false;
  let lastClaimedBingoKey = null;
  let lastUnblurredClueIdx = -1;
  let lastRevealedNumTileId = null;
  let justUnfoldedAbcd = false;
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
  let bingoBonusHighlightTimer = null;
  // Prywatny podgląd odpowiedzi — NIGDY nie jest wysyłany do graczy!
  const hostLocalPeek = { bingo: false, clues: false, auction: false };

  function getMaxStealsPerTeam() {
    return Math.max(0, Number(state.config.bingo?.maxStealsPerTeam ?? 2));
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
    if (state.runtime.view === "clues" && Array.isArray(state.runtime.cluesRevealed) && state.runtime.cluesRevealed.some(Boolean)) return true;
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
    const t = state.config.teams[activeControlTeamIdx];
    SoundFX.click();
    saveState();
    renderScoreboardBar();
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (t) toast(`🎯 Aktywna drużyna: ${t.icon} ${t.name} (Enter = +, Bksp = -)`, t.color);
  }

  function consumeTeamShield(teamIdx) {
    if (state.runtime.activeShieldTeamIdx === teamIdx) {
      state.runtime.activeShieldTeamIdx = null;
      return true;
    }
    return false;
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

  function buildAbcdGridHtml(item, showAns = false) {
    if (!hasVisibleAbcd(item)) return "";
    const opts = getItemOptionsList(item);
    const sel = state.runtime.abcdSelected;
    const elim = Array.isArray(state.runtime.abcdEliminated) ? state.runtime.abcdEliminated : [];
    const correct = String(item.correctOption || "").toUpperCase();
    const unfoldCls = justUnfoldedAbcd ? "just-unfolded" : "";
    justUnfoldedAbcd = false;

    return `
      <div class="abcd-grid ${opts.length > 4 ? "many-opts" : ""} ${unfoldCls}">
        ${opts
          .map(({ letter: lt, text }) => {
            const isElim = elim.includes(lt);
            const isSel = sel === lt;
            const isCor = showAns && correct === lt;
            const isWrg = showAns && isSel && correct && correct !== lt;
            const sug = getSuggestionMeta("abcd", lt);
            return `
              <button class="abcd-option ${isSel ? "is-selected" : ""} ${isElim ? "is-eliminated" : ""} ${isCor ? "is-correct" : ""} ${isWrg ? "is-wrong" : ""} ${sug.cls}" data-abcd-pick="${lt}">
                ${sug.badges}
                <span class="abcd-letter">${lt}</span>
                <span>${esc(text)}</span>
              </button>
            `;
          })
          .join("")}
      </div>
    `;
  }

  // -------------------- SERIA POPRAWNYCH ODPOWIEDZI (STREAK MULTIPLIER) --------------------
  function getTeamStreak(teamIdx) {
    return Number(state.runtime.teamStreaks?.[teamIdx] || 0);
  }

  function getStreakMultiplierForCount(streakCount) {
    if (streakCount >= 4) return 2;
    if (streakCount === 3) return 1.5;
    if (streakCount === 2) return 1.25;
    return 1;
  }

  function getStreakMultiplier(teamIdx) {
    return getStreakMultiplierForCount(getTeamStreak(teamIdx));
  }

  function incrementTeamStreak(teamIdx) {
    if (!Array.isArray(state.runtime.teamStreaks)) state.runtime.teamStreaks = [0, 0];
    state.runtime.teamStreaks[teamIdx] = Number(state.runtime.teamStreaks[teamIdx] || 0) + 1;
    const streak = state.runtime.teamStreaks[teamIdx];
    return { streak, mult: getStreakMultiplierForCount(streak) };
  }

  function resetTeamStreak(teamIdx) {
    if (!Array.isArray(state.runtime.teamStreaks)) state.runtime.teamStreaks = [0, 0];
    state.runtime.teamStreaks[teamIdx] = 0;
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
    activeControlTeamIdx = rIdx;
    state.runtime.activeControlTeamIdx = rIdx;
    state.runtime.spotlight = { kind: "team", teamIdx: rIdx };

    // Uruchom świeży licznik czasu dla drużyny kradnącej
    const dur = Number(state.config.meta.answerTimerSeconds || 30);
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
    toast(`🦊 ${rivalTeam.name} KRADNIE POLE! Bez ryzyka minusowych pkt!`, "#f97316");
    saveState();
    renderScoreboardBar();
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

    if (offer.origShielded) {
      SoundFX.lifeline();
      showAnswerRevealSplash({
        tag: `🛡️ TARCZA OBRONIŁA ${origTeam.name.toUpperCase()}!`,
        answerText: ansText || (offer.fromTimeout ? "CZAS MINĄŁ" : "BŁĘDNA ODPOWIEDŹ"),
        subText: `0 PKT (ochrona tarczy i serii)`,
        color: "#38bdf8",
        sound: "lifeline"
      });
    } else {
      resetTeamStreak(offer.origTeamIdx);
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

    // Pierwsza drużyna (która podjęła się pytania i nie trafiła) ZAWSZE ponosi stratę (chyba że chroniła ją Tarcza)
    const origLossText = offer.origShielded ? "0 PKT 🛡️" : `-${offer.origPts} PKT`;
    if (!offer.origShielded) {
      resetTeamStreak(origIdx);
      changeTeamScore(
        origIdx,
        -offer.origPts,
        offer.fromTimeout ? "⏱️ CZAS MINĄŁ" : offer.origMult === 2 ? "BINGO ⚡2× — BŁĄD" : "BINGO — BŁĄD",
        false
      );
    }

    if (isWin) {
      const rMult = getTeamMultiplier(rIdx);
      consumeTeamMultiplier(rIdx);
      const { streak, mult: sMult } = incrementTeamStreak(rIdx);
      const rPts = Math.round(offer.basePts * rMult * sMult);
      const multNote = formatMultSummary(rMult, streak, sMult);
      state.runtime.bingoOwners[key] = rIdx === 0 ? "team1" : "team2";
      lastClaimedBingoKey = key;
      SoundFX.correct();
      confetti.burst(125, [rivalTeam.color, "#f97316", "#fbbf24"]);
      changeTeamScore(rIdx, rPts, `🦊 KRADZIEŻ BINGO!${multNote}`, false);
      showAnswerRevealSplash({
        tag: `🦊 KRADZIEŻ UDANA! — ${rivalTeam.icon} ${rivalTeam.name}`,
        answerText: ansText || "POPRAWNA ODPOWIEDŹ!",
        subText: `+${rPts} PKT${multNote} • ${origTeam.name}: ${origLossText}`,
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
    const basePts = cell.isFree ? 20 : Number(state.config.bingo.pointTiers[r] ?? 5);
    const mult = getTeamMultiplier(tIdx);
    const curOwner = state.runtime.bingoOwners[key];
    const ansText = getBingoCellAnswerText(cell);
    const wasBoardSteal = Boolean(state.runtime.bingoStealMode) || (curOwner && curOwner !== "missed" && curOwner !== teamId);

    consumeTeamMultiplier(tIdx);

    if (isWin) {
      if (wasBoardSteal) consumeTeamSteal(tIdx);
      const { streak, mult: sMult } = incrementTeamStreak(tIdx);
      const pts = Math.round(basePts * mult * sMult);
      const multNote = formatMultSummary(mult, streak, sMult);
      state.runtime.bingoOwners[key] = teamId;
      lastClaimedBingoKey = key;
      SoundFX.correct();
      confetti.burst(wasBoardSteal ? 110 : sMult > 1 ? 95 : 65, [team.color, "#fbbf24"]);
      changeTeamScore(tIdx, pts, wasBoardSteal ? `🔥 PRZEJĘCIE BINGO!${multNote}` : `BINGO${multNote}`, false);
      showAnswerRevealSplash({
        tag: wasBoardSteal ? `🔥 PRZEJĘCIE POLA! — ${team.icon} ${team.name}` : `✅ ${team.icon} ${team.name} — ZALICZONE!`,
        answerText: ansText || "POPRAWNA ODPOWIEDŹ!",
        subText: `+${pts} PKT${multNote}`,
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
    // Jeśli przeciwna drużyna ma dostępne Kradzieże (Steal > 0) -> NIE pokazuj jeszcze odpowiedzi, daj wybór KRADZIEŻY!
    const origPts = Math.round(basePts * mult);
    const origShielded = consumeTeamShield(tIdx);
    const rivalIdx = 1 - tIdx;
    const rivalSteals = getTeamStealsLeft(rivalIdx);

    if (rivalSteals > 0) {
      pauseQuestionTimer(true);
      state.runtime.bingoAnswerShown = false;
      state.runtime.bingoStealOffer = {
        phase: "offer",
        origTeamIdx: tIdx,
        rivalTeamIdx: rivalIdx,
        basePts,
        origPts,
        origMult: mult,
        origShielded,
        fromTimeout
      };
      // Pokaż obie drużyny podczas decyzji o kradzieży (albo po akceptacji przejdzie w zoom kradnącej!)
      state.runtime.spotlight = { kind: "team", teamIdx: "both" };
      SoundFX.wrong();
      toast(`🦊 ${team.name} nie trafiło! Czy ${state.config.teams[rivalIdx].name} KRADNIE pole?`, "#f97316");
      saveState();
      renderScoreboardBar();
      renderSpotlight();
      return;
    }

    // Przeciwnik nie ma już kradzieży — standardowe rozstrzygnięcie od razu!
    if (curOwner !== "team1" && curOwner !== "team2") {
      state.runtime.bingoOwners[key] = "missed";
      lastClaimedBingoKey = key;
    }
    if (origShielded) {
      SoundFX.lifeline();
      showAnswerRevealSplash({
        tag: `🛡️ TARCZA OBRONIŁA ${team.name.toUpperCase()}!`,
        answerText: ansText || (fromTimeout ? "CZAS MINĄŁ" : "BŁĘDNA ODPOWIEDŹ"),
        subText: `0 PKT (ochrona tarczy i serii)`,
        color: "#38bdf8",
        sound: "lifeline"
      });
    } else {
      resetTeamStreak(tIdx);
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
    const tIdx = activeControlTeamIdx;
    const team = state.config.teams[tIdx];

    if (state.runtime.bingoActiveKey) {
      resolveBingoForTeam(tIdx, isWin, fromTimeout);
      return;
    }

    if (state.runtime.view === "clues") {
      const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex] || {};
      const rawCount = (state.runtime.cluesRevealed || []).filter(Boolean).length;
      const effectiveCount = Math.max(1, rawCount - Number(state.runtime.cluesFreeRevealBonus || 0));
      const ptsTable = state.config.fourClues.pointsByRevealed || [40, 30, 20, 10];
      const basePts = ptsTable[Math.max(0, Math.min(3, effectiveCount - 1))] ?? 10;
      const mult = getTeamMultiplier(tIdx);
      consumeTeamMultiplier(tIdx);

      if (isWin) {
        const { streak, mult: sMult } = incrementTeamStreak(tIdx);
        const pts = Math.round(basePts * mult * sMult);
        const multNote = formatMultSummary(mult, streak, sMult);
        state.runtime.cluesAnswerShown = true;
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
        const pts = Math.round(basePts * mult);
        const shielded = consumeTeamShield(tIdx);
        if (shielded) {
          saveState();
          SoundFX.lifeline();
          showAnswerRevealSplash({
            tag: `🛡️ DRUGA SZANSA OBRONIŁA ${team.name.toUpperCase()}!`,
            answerText: fromTimeout ? "Czas minął — brak kary" : "Błędny strzał — brak kary",
            subText: `0 PKT (tarcza zużyta)`,
            color: "#38bdf8",
            sound: "lifeline"
          });
        } else {
          resetTeamStreak(tIdx);
          SoundFX.wrong();
          changeTeamScore(tIdx, -pts, fromTimeout ? "⏱️ CZAS MINĄŁ" : mult === 2 ? "4 MATERIAŁY ⚡2×" : "4 MATERIAŁY", false);
          showAnswerRevealSplash({
            tag: fromTimeout
              ? `⏱️ CZAS MINĄŁ — PORAŻKA ${team.icon} ${team.name}!`
              : `❌ ${team.icon} ${team.name} — PUDŁO!`,
            answerText: state.runtime.cluesAnswerShown ? (round.answer || "Błąd") : (fromTimeout ? "Koniec czasu!" : "Błędna odpowiedź!"),
            subText: `-${pts} PKT${mult === 2 ? " (⚡2×)" : ""}`,
            color: "#ef4444",
            sound: "wrong"
          });
        }
      }
      if (state.runtime.spotlight?.kind === "team") {
        state.runtime.spotlight = null;
        renderSpotlight();
      }
      autoResetTimerIfIdle();
      saveState();
      renderScoreboardBar();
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

  function refundAuctionEscrow(silent = false) {
    const esc = state.runtime.auctionEscrow;
    if (esc && esc.teamIdx !== null && Number(esc.amount || 0) > 0) {
      const tIdx = Number(esc.teamIdx);
      const amt = Number(esc.amount);
      if (state.config.teams[tIdx]) {
        state.config.teams[tIdx].score = Number(state.config.teams[tIdx].score || 0) + amt;
        if (!silent) spawnScoreShower(tIdx, amt);
      }
    }
    state.runtime.auctionEscrow = { teamIdx: null, amount: 0 };
  }

  function resolveAuctionQuestion(isCorrect, fromTimeout = false) {
    if (!window.TurniejNet?.isHost()) return;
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
      const { streak, mult: sMult } = incrementTeamStreak(idx);
      const profit = Math.round(rawBid * mult * sMult);
      const multNote = formatMultSummary(mult, streak, sMult);
      state.runtime.auctionDone[catId] = { winnerIdx: idx, bid: profit, correct: true };
      SoundFX.correct();
      confetti.burst(sMult > 1 ? 115 : 85, [team.color, "#fbbf24"]);
      // Zwróć zablokowaną stawkę (escrow) + dodaj wygraną! Efekt netto względem stanu sprzed licytacji = +profit!
      changeTeamScore(idx, escAmt + profit, `LICYTACJA${multNote}`, false);
      showAnswerRevealSplash({
        tag: `✅ ${team.icon} ${team.name} — WYGRANA LICYTACJA!`,
        answerText: cat.answer || "POPRAWNA ODPOWIEDŹ!",
        subText: `+${profit} PKT${multNote}${escAmt > 0 ? ` (+ zwrot ${escAmt} z puli)` : ""}`,
        color: "#10b981",
        sound: "correct"
      });
    } else {
      const shielded = consumeTeamShield(idx);
      const totalRisk = Math.round(rawBid * mult);
      state.runtime.auctionDone[catId] = { winnerIdx: idx, bid: shielded ? 0 : totalRisk, correct: false };
      if (shielded) {
        SoundFX.lifeline();
        if (escAmt > 0) changeTeamScore(idx, escAmt, "ZWROT STAWKI (TARCZA)", false);
        showAnswerRevealSplash({
          tag: `🛡️ BEZPIECZNY ZAKŁAD OBRONIŁ ${team.name.toUpperCase()}!`,
          answerText: cat.answer || "Błędna odpowiedź",
          subText: `0 PKT (zwrot ${escAmt} PKT z puli)`,
          color: "#38bdf8",
          sound: "lifeline"
        });
      } else {
        resetTeamStreak(idx);
        SoundFX.wrong();
        // Stawka escAmt już zeszła z konta przy licytowaniu! Jeśli było 2× lub brak escrow, dopisz tylko różnicę!
        const extraPenalty = totalRisk - escAmt;
        if (extraPenalty !== 0) {
          changeTeamScore(idx, -extraPenalty, fromTimeout ? "⏱️ CZAS MINĄŁ" : mult === 2 ? "LICYTACJA ⚡2× — BŁĄD" : "LICYTACJA — BŁĄD", false);
        } else {
          spawnScoreShower(idx, -totalRisk);
        }
        showAnswerRevealSplash({
          tag: fromTimeout
            ? `⏱️ CZAS MINĄŁ — PRZEGRANA LICYTACJA ${team.icon} ${team.name}!`
            : `❌ ${team.icon} ${team.name} — PRZEGRANA LICYTACJA`,
          answerText: cat.answer || "Błędna odpowiedź",
          subText: `-${totalRisk} PKT${mult === 2 ? " (⚡2×)" : ""}`,
          color: "#ef4444",
          sound: "wrong"
        });
      }
    }

    state.runtime.spotlight = null;
    state.runtime.auctionStage = "pick";
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionActiveCatId = null;
    state.runtime.auctionAnswerShown = false;
    state.runtime.abcdExpanded = false;
    state.runtime.abcdSelected = null;
    state.runtime.abcdEliminated = [];
    hostLocalPeek.auction = false;
    resetAuctionTimer();
    autoResetTimerIfIdle();
    saveState();
    renderSpotlight();
    renderScoreboardBar();
    renderAuction();
  }

  function factoryResetToBasic() {
    if (!window.TurniejNet?.isHost()) return;
    if (!confirm("Zresetować WSZYSTKIE ustawienia, punkty i pytania do wersji podstawowej (BASIC)?")) return;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("turniej_o_grach_state_v1");
    numbersActionMode = null;
    numbersTradeFirstId = null;
    hostLocalPeek.bingo = false;
    hostLocalPeek.clues = false;
    hostLocalPeek.auction = false;
    state = loadState();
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
    return state.runtime.activeDoubleTeamIdx === teamIdx ? 2 : 1;
  }

  function consumeTeamMultiplier(teamIdx) {
    if (state.runtime.activeDoubleTeamIdx === teamIdx) {
      state.runtime.activeDoubleTeamIdx = null;
    }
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
    const dur = Number(customSec ?? state.config.meta.answerTimerSeconds ?? 30);
    qt.duration = dur;
    qt.remaining = dur;
    qt.running = Boolean(autoStart);
    qt.endAt = autoStart ? Date.now() + dur * 1000 : 0;
    qTimerExpiredNotified = false;
    lastQTimerWholeSec = Math.ceil(dur);
    saveState();
    renderAllQTimers();
  }

  function addQuestionTimerSeconds(delta = 15) {
    if (!window.TurniejNet?.isHost()) return;
    const qt = getQTimer();
    const cur = getQTimerRemainingSec();
    const next = Math.max(0, cur + delta);
    qt.duration = Math.max(qt.duration || 30, Math.ceil(next));
    qt.remaining = next;
    if (qt.running) qt.endAt = Date.now() + next * 1000;
    qTimerExpiredNotified = false;
    SoundFX.lifeline();
    saveState();
    renderAllQTimers();
    toast(`⏱️ Dodano +${delta}s do licznika odpowiedzi!`, "#00e5ff");
  }

  function buildQTimerHtml() {
    const qt = getQTimer();
    const rem = getQTimerRemainingSec();
    const dur = Math.max(1, Number(qt.duration || 30));
    const pct = Math.max(0, Math.min(100, (rem / dur) * 100));
    const whole = Math.ceil(rem);
    const cls = whole <= 5 && rem > 0 ? "is-critical" : whole <= 10 && rem > 0 ? "is-amber" : whole === 0 ? "is-critical" : "";
    const isHost = window.TurniejNet?.isHost();
    return `
      <div class="qtimer-bar ${cls}" data-qtimer-bar="1">
        <span style="font-size:1rem">⏱️</span>
        <span class="qtimer-digits">${whole}s</span>
        <div class="qtimer-track"><div class="qtimer-fill" style="width:${pct.toFixed(1)}%"></div></div>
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
      SoundFX.gavel();
      if (window.TurniejNet?.isHost()) {
        qt.running = false;
        qt.remaining = 0;
        qt.endAt = 0;
        const canAutoFail =
          state.config.meta.answerTimerAutoFail !== false &&
          (Boolean(state.runtime.bingoActiveKey) ||
            (state.runtime.view === "auction" && state.runtime.auctionStage === "question" && Boolean(state.runtime.auctionActiveCatId)) ||
            (state.runtime.view === "clues" && state.runtime.spotlight?.kind === "team"));
        if (canAutoFail) {
          toast("⏱️ CZAS MINĄŁ — automatyczna porażka drużyny!", "#ef4444");
          resolveActiveTeamOutcome(false, true);
        } else {
          toast("⏱️ CZAS NA ODPOWIEDŹ MINĄŁ!", "#ef4444");
          saveState();
          renderAllQTimers();
        }
      } else {
        toast("⏱️ CZAS NA ODPOWIEDŹ MINĄŁ!", "#ef4444");
      }
    }
  }, 150);

  // -------------------- SANITYZACJA STANU DLA GRACZY (BEZ SPOILERÓW!) --------------------
  function buildPublicState() {
    const pub = deepClone(state);
    // Ukryj wszystkie nieodsłonięte odpowiedzi i ukryte opcje ABCD w Bingo
    Object.keys(pub.config.bingo.cells).forEach((k) => {
      const c = pub.config.bingo.cells[k];
      const isActive = k === pub.runtime.bingoActiveKey;
      const isActiveAndRevealed = isActive && pub.runtime.bingoAnswerShown;
      if (!isActiveAndRevealed) {
        c.answer = "";
        c.correctOption = "";
      }
      if (!isActive) {
        c.question = "";
        c.options = [];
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
        answer: isActiveQ && pub.runtime.auctionAnswerShown ? cat.answer : "",
        correctOption: isActiveQ && pub.runtime.auctionAnswerShown ? cat.correctOption || "" : "",
        options: isActiveQ ? cat.options || [] : []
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

  function changeTeamScore(teamIdx, delta, reason = "", showSplash = true) {
    const team = state.config.teams[teamIdx];
    if (!team) return;
    team.score = Number(team.score || 0) + Number(delta || 0);
    saveState();
    renderScoreboardBar(teamIdx);
    spawnScoreShower(teamIdx, delta);
    renderLobby();
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
    if (state.runtime.podiumOpen) renderPodiumModal();
    if (state.runtime.view === "auction" && state.runtime.auctionStage === "bidding") renderAuction();
    if (showSplash && Number(delta) !== 0) showScoreSplash(teamIdx, delta, reason, true);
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
    const editAttrs = editableTarget
      ? `data-direct-edit-avatar="${esc(editableTarget)}" title="Kliknij, aby ustawić i wykadrować avatar"`
      : "";

    return `
      <div class="cam-avatar-frame ${sizeClass} ${editableTarget ? "is-direct-editable" : ""}" style="--tc:${esc(color)}" data-voice-slot="${esc(slotKey)}" ${editAttrs}>
        ${fallbackHtml}
        <video class="cam-video hidden" data-cam-slot="${esc(slotKey)}" autoplay playsinline muted></video>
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

    const camOn = isHost && window.TurniejNet?.isCamEnabled();
    const micOn = isHost && window.TurniejNet?.isMicEnabled();
    const maxSteals = getMaxStealsPerTeam();

    const renderTeam = (team, idx) => {
      const has2x = state.runtime.activeDoubleTeamIdx === idx;
      const hasShield = state.runtime.activeShieldTeamIdx === idx;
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
      const canEditLogo = isHost || (isCap && mySlot?.teamIdx === idx);

      const statusIcons = [];
      if (streak >= 1) {
        const sLabel = streakMult > 1 ? `🔥 Seria ${streak} • ×${streakMult}` : `🔥 Seria ${streak}`;
        statusIcons.push(`<span class="status-icon-pill status-pill-streak ${streak >= 2 ? "hot" : ""}" title="Seria poprawnych odpowiedzi (2=×1.25, 3=×1.5, 4+=×2)">${sLabel}</span>`);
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
        <div class="sb-team ${idx === 1 ? "team-right" : ""} ${isActiveCtrl ? "is-active-control-team" : ""}" style="--tc:${esc(team.color)}" ${isHost ? `data-select-active-team="${idx}"` : ""}>
          <div class="sb-team-ident">
            <div class="sb-icon ${canEditLogo ? "is-direct-editable" : ""}" ${canEditLogo ? `data-direct-edit-logo="${idx}" title="Kliknij, aby ustawić i wykadrować logo drużyny"` : ""}>
              ${renderTeamEmblemHtml(team, "team-logo-img")}
              ${canEditLogo ? `<span class="direct-edit-overlay">✂️</span>` : ""}
            </div>
            <div>
              <div class="sb-name">${esc(team.name)}</div>
              ${isActiveCtrl ? `<div style="margin-top:2px"><span class="active-ctrl-tag host-only">🎯 AKTYWNA (Tab)</span></div>` : ""}
            </div>
          </div>
          <div class="sb-score-wrap">
            <div class="sb-score ${bumpedIdx === idx ? "bump" : ""} ${isHost ? "clickable-score" : ""}" ${isHost ? `data-score-custom="${idx}" title="Kliknij, aby ręcznie ustawić punkty drużyny"` : ""}>${team.score}</div>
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
            <button class="mini-media-btn ${micOn ? "active" : ""}" id="btn-host-mic" title="Mikrofon Gospodarza (M)">🎙️</button>
            <button class="mini-media-btn ${camOn && micOn ? "active" : ""}" id="btn-host-av" title="Kamera + Mikrofon">🎥</button>
            <button class="mini-media-btn" id="btn-spotlight-host" title="Powiększ Gospodarza (G)">⛶</button>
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

      const emptyDockNote = !team.players.length
        ? `<div class="muted" style="text-align:center;font-size:0.78rem;padding:12px 4px">Brak graczy (0/2)</div>`
        : "";

      const llMode = getActiveLifelineMode();
      const llModeLabel = LIFELINE_MODES.find((m) => m.id === llMode)?.label || "🎯 Bingo";
      const modeLifelines = getTeamLifelines(team, llMode);
      const qActiveNow = isQuestionActive();
      const lifelinesHtml = modeLifelines
        .map((l, lIdx) => {
          const sug = getSuggestionMeta("lifeline", l.id);
          const timing = getLifelineTiming(l);
          const recNow = (qActiveNow && timing === "during") || (!qActiveNow && timing === "before");
          return `
          <button class="lifeline-pill ll-${timing} ${recNow ? "is-recommended-now" : ""} ${l.used ? "used" : ""} ${sug.cls}"
            data-toggle-lifeline="${idx}:${llMode}:${lIdx}"
            title="${esc(l.desc || l.name)}">
            <span>${esc(l.icon || "⭐")}</span>
            <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.name)}</span>
            ${sug.matches.length ? `<span class="lifeline-suggest-tag" style="background:${esc(team.color)};color:${idx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>` : getLifelineTimingTag(l, llMode)}
          </button>`;
        })
        .join("");

      // Okrągły 3D Buzzer — TYLKO w trybie „4 Materiały”!
      const showBuzzerInDock = state.runtime.view === "clues";
      let buzzerZoneHtml = "";
      if (showBuzzerInDock) {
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
        buzzerZoneHtml = `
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
        </div>
        ${buzzerZoneHtml}
      `;
    }
    window.TurniejNet?.attachStreamsToDOM();
  }

  async function renderLobby() {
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
      if (autoZoomEnabled && window.TurniejNet?.isHost()) {
        activeControlTeamIdx = first.teamIdx;
        state.runtime.spotlight = { kind: "team", teamIdx: first.teamIdx };
        saveState();
        renderScoreboardBar();
        renderSpotlight();
      }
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
    // 1. Automatyczny bonus za osiągnięcie co N zdobytych pól na planszy (z fizycznym podświetleniem pól!)
    const every = Math.max(1, Number(state.config.bingo.bonusEveryCells || 5));
    const cellBonus = Number(state.config.bingo.bingoCellBonus || 0);
    if (!state.runtime.bingoCellBonusCount) state.runtime.bingoCellBonusCount = { team1: 0, team2: 0 };

    if (cellBonus > 0) {
      for (const teamId of ["team1", "team2"]) {
        const ownedKeys = Object.keys(state.runtime.bingoOwners).filter((k) => state.runtime.bingoOwners[k] === teamId);
        const milestones = Math.floor(ownedKeys.length / every);
        while (milestones > (state.runtime.bingoCellBonusCount[teamId] || 0)) {
          state.runtime.bingoCellBonusCount[teamId] = (state.runtime.bingoCellBonusCount[teamId] || 0) + 1;
          const teamIdx = teamId === "team1" ? 0 : 1;
          const team = state.config.teams[teamIdx];
          const milestoneCount = state.runtime.bingoCellBonusCount[teamId] * every;
          SoundFX.bingo();
          confetti.burst(130, [team.color, "#fbbf24", "#ffffff"]);
          changeTeamScore(teamIdx, cellBonus, `BONUS ZA ${milestoneCount} PÓL BINGO!`, true);
          triggerBingoBonusHighlight(
            ownedKeys,
            teamIdx,
            `🏆 BONUS +${cellBonus} PKT — ${team.icon} ${team.name} ZDOBYŁO ${milestoneCount} PÓL!`,
            cellBonus
          );
        }
      }
    }

    // 2. Bonus za pełną linię BINGO (wiersz / kolumna / przekątna — fizyczne podświetlenie całej linii!)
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
        triggerBingoBonusHighlight(
          item.keys,
          teamIdx,
          `👑 LINIA BINGO! ${bonus > 0 ? `+${bonus} PKT — ` : ""}${team.icon} ${team.name}!`,
          bonus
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

    const t1Count = Object.values(owners).filter((v) => v === "team1").length;
    const t2Count = Object.values(owners).filter((v) => v === "team2").length;
    const missCount = Object.values(owners).filter((v) => v === "missed").length;
    const every = Math.max(1, Number(state.config.bingo.bonusEveryCells || 5));
    const cellBonus = Number(state.config.bingo.bingoCellBonus ?? 25);

    const inEvery = $("#input-bingo-every");
    const inBonus = $("#input-bingo-bonus-pts");
    if (inEvery && document.activeElement !== inEvery) inEvery.value = every;
    if (inBonus && document.activeElement !== inBonus) inBonus.value = cellBonus;

    const next1 = (Math.floor(t1Count / every) + 1) * every;
    const next2 = (Math.floor(t2Count / every) + 1) * every;

    $("#bingo-stats").innerHTML = `
      <span class="bingo-stat-pill" style="border-color:${esc(t0.color)};color:${esc(t0.color)}" title="Następny auto-bonus po ${next1} polach">${esc(t0.icon)} ${t1Count}/${next1}</span>
      <span class="bingo-stat-pill" style="border-color:${esc(t1.color)};color:${esc(t1.color)}" title="Następny auto-bonus po ${next2} polach">${esc(t1.icon)} ${t2Count}/${next2}</span>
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
        const owner = owners[key] || "";
        const ownerClass = owner ? `owner-${owner}` : "";
        const freeClass = cell.isFree ? "is-free" : "";
        const winClass = winningCellSet.has(key) ? "in-bingo-line" : "";
        const sug = getSuggestionMeta("bingo", key);
        const ownerBadge =
          owner === "team1" ? esc(t0.icon || "⚡") : owner === "team2" ? esc(t1.icon || "🔥") : owner === "missed" ? "—" : "";
        const hasMedia = cell.mediaType && cell.mediaType !== "none" && cell.mediaUrl;
        const justClaimedCls = lastClaimedBingoKey === key ? "just-claimed" : "";
        const bonusWaveIdx = bonusKeyIndex.has(key) ? bonusKeyIndex.get(key) : -1;
        const bonusCls = bonusWaveIdx >= 0 ? "bingo-bonus-flash" : "";
        const bonusStyle = bonusWaveIdx >= 0 ? `style="--wave-i:${bonusWaveIdx}"` : "";

        html += `
          <button class="bingo-cell ${ownerClass} ${freeClass} ${winClass} ${justClaimedCls} ${bonusCls} ${sug.cls}" ${bonusStyle} data-bingo-cell="${key}">
            ${sug.badges}
            ${hasMedia ? '<span class="bingo-media-dot">📎</span>' : ""}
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
    activeBingoCellKey = key;
    const currentOwner = state.runtime.bingoOwners[key] || "";
    const isTeamOwned = currentOwner === "team1" || currentOwner === "team2";

    if (!fromSync && window.TurniejNet?.isHost()) {
      state.runtime.bingoActiveKey = key;
      state.runtime.bingoAnswerShown = false;
      state.runtime.bingoStealOffer = null;
      if (isTeamOwned) {
        const stealerIdx = currentOwner === "team1" ? 1 : 0;
        activeControlTeamIdx = stealerIdx;
        state.runtime.activeControlTeamIdx = stealerIdx;
        if (getTeamStealsLeft(stealerIdx) > 0) {
          state.runtime.bingoStealMode = true;
        } else {
          state.runtime.bingoStealMode = false;
          toast(`⚠️ ${state.config.teams[stealerIdx].name} nie ma już dostępnych Kradzieży (0/${getMaxStealsPerTeam()})!`, "#ef4444");
        }
      } else {
        state.runtime.bingoStealMode = false;
      }
      state.runtime.activeHintUsed = null;
      state.runtime.abcdExpanded = false;
      state.runtime.abcdSelected = null;
      state.runtime.abcdEliminated = [];
      hostLocalPeek.bingo = false;
      blurActiveFocus(true);

      const sug = getSuggestionMeta("bingo", key);
      const focusTarget = sug.hasT0 && !sug.hasT1 ? 0 : sug.hasT1 && !sug.hasT0 ? 1 : "both";
      state.runtime.spotlight = { kind: "team", teamIdx: focusTarget };

      if (state.config.meta.answerTimerAutoStart !== false) {
        const dur = Number(state.config.meta.answerTimerSeconds || 30);
        state.runtime.qTimer = { duration: dur, remaining: dur, running: true, endAt: Date.now() + dur * 1000 };
        qTimerExpiredNotified = false;
        lastQTimerWholeSec = dur;
      } else {
        const dur = Number(state.config.meta.answerTimerSeconds || 30);
        state.runtime.qTimer = { duration: dur, remaining: dur, running: false, endAt: 0 };
      }

      SoundFX.bingoOpen();
      saveState();
      renderScoreboardBar();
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
      hostLocalPeek.bingo = false;
      if (state.runtime.spotlight?.kind === "team") {
        state.runtime.spotlight = null;
      }
      autoResetTimerIfIdle();
      saveState();
    }
    if (!skipRenderSpotlight) renderSpotlight();
  }

  function closeSpotlightWindow() {
    if (!window.TurniejNet?.isHost()) return;
    stopAllActiveMedia($("#spotlight-modal"));
    state.runtime.spotlight = null;
    if (state.runtime.bingoActiveKey) {
      activeBingoCellKey = null;
      state.runtime.bingoActiveKey = null;
      state.runtime.bingoAnswerShown = false;
      state.runtime.bingoStealMode = false;
      state.runtime.bingoStealOffer = null;
      state.runtime.activeHintUsed = null;
      hostLocalPeek.bingo = false;
    }
    autoResetTimerIfIdle();
    saveState();
    renderSpotlight();
  }

  function renderBingoModalActions() {
    if (state.runtime.spotlight?.kind === "team") renderSpotlight();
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
    const effectiveCount = Math.max(1, revealedCount - Number(state.runtime.cluesFreeRevealBonus || 0));
    const ptsTable = state.config.fourClues.pointsByRevealed || [40, 30, 20, 10];
    const currentPts = ptsTable[Math.max(0, Math.min(3, effectiveCount - 1))] ?? 10;

    $("#clues-round-indicator").textContent = `${state.runtime.cluesRoundIndex + 1} / ${rounds.length}`;
    $("#clues-round-title").textContent = round.title || `Runda ${state.runtime.cluesRoundIndex + 1}`;
    $("#clues-current-pts").textContent = `${currentPts} PKT`;
    const isHostRole = window.TurniejNet?.isHost();
    $("#clues-answer-text").textContent = state.runtime.cluesAnswerShown ? (round.answer || "Brak odpowiedzi") : "";
    $("#clues-answer-box").classList.toggle("hidden", !state.runtime.cluesAnswerShown);
    if ($("#clues-peek-text")) $("#clues-peek-text").textContent = isHostRole ? (round.answer || "Brak odpowiedzi") : "";
    if ($("#clues-peek-box")) $("#clues-peek-box").classList.toggle("hidden", !(isHostRole && hostLocalPeek.clues));

    const actTeam = state.config.teams[activeControlTeamIdx] || state.config.teams[0];
    const actPts = currentPts * getTeamMultiplier(activeControlTeamIdx);
    const act2x = getTeamMultiplier(activeControlTeamIdx) === 2 ? " ⚡2×" : "";

    $("#clues-award-actions").innerHTML = `
      <div class="hotkey-inline-hint">
        <span style="color:${esc(actTeam.color)};font-weight:900">${esc(actTeam.icon)} ${esc(actTeam.name)}${act2x}</span>
        <span><kbd>Tab</kbd> drużyna</span>
        <span><kbd>Enter</kbd> +${actPts}</span>
        <span><kbd>Bksp</kbd> -${actPts}</span>
        <span><kbd>K</kbd> podgląd</span>
        <span><kbd>A</kbd> odpowiedź</span>
        <span><kbd>R</kbd>/<kbd>L</kbd> buzzer</span>
      </div>
    `;

    const grid = $("#clues-grid");
    const typeIcons = { text: "📝", image: "🖼️", video: "🎬", audio: "🎵", youtube: "▶️" };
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
              <strong>${typeIco} ${esc(label)}</strong>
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
    const score = Number(state.config.teams[teamIdx].score || 0);
    const totalAvailable = score + getTeamAuctionOwnEscrow(teamIdx);
    if (state.config.auction.allowNegativeCredit) {
      return Math.max(totalAvailable, Number(state.config.auction.baseCreditIfZero || 50));
    }
    return Math.max(0, totalAvailable);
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
          toast("🔨 SPRZEDANE! Czas na pytanie!", "#fbbf24");
          lockAuctionToQuestion();
        } else toast("⏱️ Czas minął!", "#ef4444");
      }
    }, 1000);
  }

  function lockAuctionToQuestion() {
    if (state.runtime.auctionLeaderIdx === null || state.runtime.auctionBid <= 0) return;
    stopAuctionTimer();
    SoundFX.gavel();
    state.runtime.auctionStage = "question";
    state.runtime.auctionAnswerShown = false;
    state.runtime.activeHintUsed = null;
    hostLocalPeek.auction = false;
    if (window.TurniejNet?.isHost()) {
      const dur = Number(state.config.meta.answerTimerSeconds || 30);
      const auto = state.config.meta.answerTimerAutoStart !== false;
      state.runtime.qTimer = { duration: dur, remaining: dur, running: auto, endAt: auto ? Date.now() + dur * 1000 : 0 };
      qTimerExpiredNotified = false;
      lastQTimerWholeSec = dur;
    }
    if (autoZoomEnabled && window.TurniejNet?.isHost()) {
      state.runtime.spotlight = { kind: "team", teamIdx: state.runtime.auctionLeaderIdx };
    }
    saveState();
    renderAuction();
    if (autoZoomEnabled && window.TurniejNet?.isHost()) renderSpotlight();
  }

  function renderAuction() {
    const stage = state.runtime.auctionStage || "pick";
    $("#auction-stage-pick").classList.toggle("hidden", stage !== "pick");
    $("#auction-stage-bidding").classList.toggle("hidden", stage !== "bidding");
    $("#auction-stage-question").classList.toggle("hidden", stage !== "question");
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

      $("#btn-auction-lock").disabled = state.runtime.auctionLeaderIdx === null || state.runtime.auctionBid <= 0;

      for (let idx = 0; idx < 2; idx++) {
        const team = state.config.teams[idx];
        const ownEscrow = getTeamAuctionOwnEscrow(idx);
        const maxBudget = getTeamAuctionMax(idx);
        const side = $(`#bid-side-${idx}`);
        side.style.setProperty("--tc", team.color);
        side.classList.toggle("leading", state.runtime.auctionLeaderIdx === idx);

        const minNext = state.runtime.auctionBid + Number(state.config.auction.minBid || 5);
        const canBidMin = maxBudget >= minNext;

        side.innerHTML = `
          <div class="bid-side-head">
            <h3 style="color:${esc(team.color)};font-size:1.25rem">${esc(team.icon)} ${esc(team.name)}</h3>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              ${ownEscrow > 0 ? `<span class="bid-escrow-pill">🔨 W puli: ${ownEscrow}</span>` : ""}
              <span class="bid-available" title="Maksymalna oferta (konto ${team.score} + w puli ${ownEscrow})">💰 Maks: <strong>${maxBudget}</strong></span>
            </div>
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
              : `<div class="muted" style="text-align:center;padding:12px">Na koncie: <strong>${team.score} PKT</strong>${ownEscrow > 0 ? ` • W puli: <strong>${ownEscrow} PKT</strong>` : ""}</div>`
          }
        `;
      }
    } else if (stage === "question") {
      const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId);
      const winnerIdx = state.runtime.auctionLeaderIdx ?? 0;
      const winner = state.config.teams[winnerIdx] || state.config.teams[0];
      const mult = getTeamMultiplier(winnerIdx);
      const stake = state.runtime.auctionBid * mult;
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
      $("#auction-stake-pill").textContent = `${stake} PKT`;

      $("#auction-q-text").textContent = cat.question || "Brak pytania.";
      const abcdMount = $("#auction-abcd-mount");
      if (abcdMount) abcdMount.innerHTML = buildAbcdGridHtml(cat, Boolean(state.runtime.auctionAnswerShown));
      $("#auction-a-text").textContent = state.runtime.auctionAnswerShown ? (cat.answer || "Brak odpowiedzi.") : "";
      $("#auction-answer-box").classList.toggle("hidden", !state.runtime.auctionAnswerShown);
      if ($("#auction-peek-text")) $("#auction-peek-text").textContent = isHost ? (cat.answer || "Brak odpowiedzi.") : "";
      if ($("#auction-peek-box")) $("#auction-peek-box").classList.toggle("hidden", !(isHost && hostLocalPeek.auction));

      $("#auction-resolve-btns").innerHTML = `
        <div class="hotkey-inline-hint">
          <span style="color:${esc(winner.color)};font-weight:900">${esc(winner.icon)} ${esc(winner.name)}</span>
          <span><kbd>Enter</kbd> +${stake}</span>
          <span><kbd>Bksp</kbd> -${stake}</span>
          <span><kbd>K</kbd> podgląd</span>
          <span><kbd>A</kbd> odpowiedź</span>
          <button class="btn btn-xs btn-ghost" data-auction-resolve="back-bid">↩ Licytacja</button>
        </div>
      `;
      renderAllQTimers();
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
    refundAuctionEscrow(true);
    state.runtime.auctionActiveCatId = catId;
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionStage = "bidding";
    state.runtime.auctionAnswerShown = false;
    state.runtime.abcdExpanded = false;
    state.runtime.abcdSelected = null;
    state.runtime.abcdEliminated = [];
    hostLocalPeek.auction = false;
    resetAuctionTimer();
    SoundFX.flip();
    saveState();
    renderScoreboardBar();
    renderAuction();
  }

  // -------------------- GRA 5: NUMERKI (LIMIT NA DRUŻYNĘ -> STÓŁ TARGOWANIA + TRWAŁE TAJNE PODGLĄDY DLA OBU DRUŻYN!) --------------------
  function renderNumbersActionBanner() {
    const ab = $("#numbers-action-banner");
    if (!ab) return;
    if (!numbersActionMode || !window.TurniejNet?.isHost()) {
      ab.classList.add("hidden");
      return;
    }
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

  function renderNumbersGame(flashSwapIds = []) {
    renderNumbersActionBanner();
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

    const tips = {
      draft: `✋ Wybierzcie po ${limit} numerków — teraz wybiera: ${state.config.teams[state.runtime.numbersTurnIdx].icon} ${state.config.teams[state.runtime.numbersTurnIdx].name}`,
      trade:
        numbersTradeFirstId !== null
          ? `🤝 Wybrano #${state.runtime.numbersOrder.indexOf(numbersTradeFirstId) + 1} — kliknij DRUGĄ kartę, aby zamienić właścicieli!`
          : `🤝 Stół Targowania — wymiany, blefy, tajny podgląd dla 1 drużyny i odsłanianie!`,
      reveal: `🔓 Pełna plansza — kliknij dowolną kartę, aby ją odsłonić i naliczyć punkty!`
    };
    $("#numbers-phase-tip").textContent = tips[phase];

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

            return `
              <div class="trade-card-wrap">
                <div class="num-tile ${isRev ? "revealed" : ""} ${isJustRev ? "just-revealed" : ""} ${isLocked ? "is-card-locked" : ""} ${pickPulse} claimed-team${tIdx} ${isTradeSel ? "trade-selected" : ""} ${isFlash ? "swap-flash" : ""}" data-num-tile="${tileId}">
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
                  <div class="num-face num-back type-${esc(tile.type || "points")}">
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
          const pickPulse = numbersActionMode && !isRev ? "pick-target-pulse" : "";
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
                    : `<span class="muted" style="font-size:0.72rem">Wolne</span>`
                }
                ${state.runtime.numbersPeek && isHost ? `<div class="num-peek-hint">🔒 ${esc(tile.icon)} ${esc(tile.label)}</div>` : hostPeekTag ? `<div class="num-peek-hint" style="color:#c4b5fd">${esc(hostPeekTag)}</div>` : ""}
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
    lastRevealedNumTileId = null;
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
          toast(`🔓 Odblokowano kartę #${visNum} (${team.name})!`, "#10b981");
        } else {
          state.runtime.numbersLockedTileIds.push(tileId);
          toast(`🔒 Karta #${visNum} (${team.name}) została ZABLOKOWANA!`, "#fbbf24");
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
        toast(`🔄 Wymuszona wymiana: #${numA} ⇄ #${numB}!`, "#fbbf24");
        saveState();
        renderNumbersGame([idA, idB]);
        return;
      }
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
        } else {
          const next = activeTeam === 0 ? 1 : 0;
          state.runtime.numbersTurnIdx = (next === 0 ? newC0 : newC1) < limit ? next : activeTeam;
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
      lastRevealedNumTileId = tileId;
      SoundFX.flip();
      const ownerIdx = state.runtime.numbersClaims[tileId];
      if (ownerIdx === 0 || ownerIdx === 1) applyNumberTileEffect(tile, ownerIdx);
      else toast(`🔓 Wolne pole: ${tile.icon} ${tile.label}`, "#94a3b8");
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

    modal.classList.remove("hidden");
    window.TurniejNet?.attachStreamsToDOM();

    if (celebrate) {
      SoundFX.jackpot();
      confetti.burst(190, [t0.color, t1.color, "#fbbf24", "#ffffff"]);
    }
  }

  function openPodiumModal() {
    if (!window.TurniejNet?.isHost()) return;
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
                <label class="toggle-chip" style="padding:5px 10px"><input type="checkbox" id="chk-qtimer-autofail" ${state.config.meta.answerTimerAutoFail !== false ? "checked" : ""} /><span>⏱️ Auto-porażka i przejście dalej po 0s</span></label>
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
            <div class="field"><label>Auto-bonus co ile pól</label><input class="input" type="number" id="input-bingo-every" min="1" max="49" value="${state.config.bingo.bonusEveryCells || 5}" /></div>
            <div class="field"><label>Punkty bonusu za pola</label><input class="input" type="number" id="input-bingo-bonus-pts" min="0" max="500" value="${state.config.bingo.bingoCellBonus ?? 25}" /></div>
            <div class="field"><label>Bonus za linię BINGO</label><input class="input" type="number" id="ed-bingo-bonus" value="${state.config.bingo.bingoLineBonus}" /></div>
            <div class="field"><label>🦊 Maks. Kradzieży (Steal)</label><input class="input" type="number" id="ed-bingo-max-steals" min="0" max="20" value="${getMaxStealsPerTeam()}" /></div>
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
                  💡 Opcje wyboru są od razu widoczne przy pytaniu — a koło <strong>Podpowiedź 50/50</strong> wykreśla połowę błędnych (także przy 5, 6, 8+ opcjach).
                </div>
              </div>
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
    state.config.teams.forEach((t, tIdx) => {
      t.score = 0;
      const byMode = ensureTeamLifelinesByMode(t, tIdx);
      Object.values(byMode).forEach((arr) => arr.forEach((l) => (l.used = false)));
    });
    const currentView = state.runtime.view;
    state.runtime = buildFreshRuntime(state.config);
    state.runtime.view = currentView;
    hostLocalPeek.bingo = false;
    hostLocalPeek.clues = false;
    hostLocalPeek.auction = false;
    numbersActionMode = null;
    numbersTradeFirstId = null;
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

  async function renderSpotlight() {
    const sp = state.runtime.spotlight;
    const modal = $("#spotlight-modal");
    const box = $("#spotlight-content");
    if (!sp) {
      stopAllActiveMedia(modal);
      modal.classList.add("hidden");
      modal.classList.remove("just-opened");
      box.innerHTML = "";
      return;
    }

    const wasHidden = modal.classList.contains("hidden");
    modal.classList.remove("hidden");
    if (wasHidden) {
      modal.classList.add("just-opened");
      setTimeout(() => modal.classList.remove("just-opened"), 260);
    }
    if (sp.kind === "host") {
      const host = state.config.meta.host || { name: "Gospodarz", icon: "🎙️", avatar: "" };
      const isHostRole = window.TurniejNet?.isHost();
      const camOn = isHostRole && window.TurniejNet?.isCamEnabled();
      const micOn = isHostRole && window.TurniejNet?.isMicEnabled();
      let fallbackHtml = `<span class="avatar-fallback-txt">${esc(host.icon || "🎙️")}</span>`;
      if (host.avatar) {
        const res = await resolveMediaUrl(host.avatar);
        if (res) fallbackHtml = `<img class="avatar-fallback-img" src="${esc(res)}" alt="${esc(host.name)}" />`;
      }
      box.innerHTML = `
        <div class="spotlight-solo-stage">
          <div class="section-pill">🎙️ GOSPODARZ NA ŻYWO</div>
          <div class="spotlight-cam-wrap is-host-solo" style="--tc:#fbbf24" data-voice-slot="host">
            ${fallbackHtml}
            <video class="cam-video hidden" data-cam-slot="host" autoplay playsinline muted></video>
            <span class="speaking-mic-pill" style="font-size:1rem;padding:4px 10px">🎙️ MÓWI</span>
          </div>
          <div class="spotlight-title" style="--tc:#fbbf24">${esc(host.name || "Gospodarz")}</div>
          ${
            isHostRole
              ? `<div class="spotlight-solo-controls host-only">
                  <button class="btn btn-sm ${camOn ? "btn-success" : "btn-secondary"}" data-host-media="cam">📷 ${camOn ? "Kamera WŁ." : "Kamera"}</button>
                  <button class="btn btn-sm ${micOn ? "btn-success" : "btn-secondary"}" data-host-media="mic">🎙️ ${micOn ? "Mikrofon WŁ." : "Mikrofon"}</button>
                  <button class="btn btn-sm ${camOn && micOn ? "btn-success" : "btn-primary"}" data-host-media="av">🎥+🎙️</button>
                </div>`
              : ""
          }
        </div>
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
        <div class="spotlight-solo-stage">
          <div class="section-pill" style="border-color:${esc(team.color)};color:${esc(team.color)}">${esc(team.icon)} ${esc(team.name)}</div>
          <div class="spotlight-cam-wrap" style="--tc:${esc(team.color)}" data-voice-slot="${esc(slotKey)}">
            ${fallbackHtml}
            <video class="cam-video hidden" data-cam-slot="${esc(slotKey)}" autoplay playsinline muted></video>
            <span class="speaking-mic-pill" style="font-size:1rem;padding:4px 10px">🎙️ MÓWI</span>
          </div>
          <div class="spotlight-title" style="--tc:${esc(team.color)}">${esc(p.name)}</div>
        </div>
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
        <div class="spotlight-solo-stage">
          <div class="section-pill">${esc(clue.label || `Podpowiedź #${sp.clueIdx + 1}`)}</div>
          ${mediaHtml}
          ${clue.content ? `<div class="spotlight-clue-text">${esc(clue.content)}</div>` : ""}
        </div>
      `;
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
        bingoBasePts = cell.isFree ? 20 : Number(state.config.bingo.pointTiers[r] ?? 5);
        activeQBadge = `🎯 BINGO • ${state.config.bingo.categories[c] || ""} • ${cell.isFree ? "FREE" : bingoBasePts + " PKT"}`;
        activeQText = cell.question || "Brak treści pytania.";
        activeAText = cell.answer || "Brak odpowiedzi.";
        showAns = Boolean(state.runtime.bingoAnswerShown);
        showHostPeek = Boolean(isHost && hostLocalPeek.bingo);
        activeAbcdHtml = buildAbcdGridHtml(cell, showAns);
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
          activeQBadge = `🔨 LICYTACJA • ${cat.icon || ""} ${cat.name} (${state.runtime.auctionBid} PKT)`;
          activeQText = cat.question || "";
          activeAText = cat.answer || "";
          showAns = Boolean(state.runtime.auctionAnswerShown);
          showHostPeek = Boolean(isHost && hostLocalPeek.auction);
          activeAbcdHtml = buildAbcdGridHtml(cat, showAns);
          activeAbcdCount = hasVisibleAbcd(cat) ? getItemOptionsList(cat).length : 0;
        }
      } else if (state.runtime.view === "clues") {
        const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex];
        if (round) {
          activeQBadge = `🎬 4 MATERIAŁY • ${round.title || ""}`;
          activeQText = `Odkryte materiały w tej rundzie`;
          activeAText = round.answer || "";
          showAns = Boolean(state.runtime.cluesAnswerShown);
          showHostPeek = Boolean(isHost && hostLocalPeek.clues);

          // Pokaż wszystkie publicznie odkryte kafle + tajne Ekstra Materiały widoczne dla tego widza!
          const revealed = state.runtime.cluesRevealed || [];
          const mySecretClues = !isHost ? (window.TurniejNet?.getSecretCluesForMe() || []) : [];
          const hostSecretClues = isHost ? (window.TurniejNet?.getHostSecretClues() || { 0: [], 1: [] }) : { 0: [], 1: [] };
          const typeIcons = { text: "📝", image: "🖼️", video: "🎬", audio: "🎵", youtube: "▶️" };

          const visibleCards = await Promise.all(
            (round.clues || []).slice(0, 4).map(async (rawClue, cIdx) => {
              const isPublicOpen = Boolean(revealed[cIdx]);
              const mySec = mySecretClues.find((x) => x.clueIdx === cIdx);
              const hostSecTeams = [0, 1].filter((ti) => (hostSecretClues[ti] || []).some((x) => x.clueIdx === cIdx));
              const isSecretForMe = Boolean(!isPublicOpen && mySec);
              const isHostSecret = Boolean(!isPublicOpen && isHost && hostSecTeams.length > 0);
              if (!isPublicOpen && !isSecretForMe && !isHostSecret) return "";

              const clue = isSecretForMe && mySec?.clue ? mySec.clue : rawClue;
              const label = clue.label || `Materiał #${cIdx + 1}`;
              const ico = typeIcons[clue.type] || "📦";
              const resolved = await resolveMediaUrl(clue.mediaUrl || "");
              let bodyHtml = "";
              if (clue.type === "image" && resolved) {
                bodyHtml = `
                  <img src="${esc(resolved)}" alt="${esc(label)}" data-zoom-media="image" data-zoom-src="${esc(resolved)}" data-zoom-title="${esc(label)}" title="Kliknij zdjęcie, aby powiększyć na pełny ekran!" />
                  ${clue.content ? `<small class="muted">${esc(clue.content)}</small>` : ""}
                `;
              } else if (clue.type === "video" && resolved) {
                bodyHtml = `<video controls src="${esc(resolved)}"></video>${clue.content ? `<small class="muted">${esc(clue.content)}</small>` : ""}`;
              } else if (clue.type === "audio" && resolved) {
                bodyHtml = `
                  <div class="sp-clue-audio-stage">
                    <span style="font-size:0.78rem;font-weight:900;color:#ddd6fe;letter-spacing:0.06em">🎧 MATERIAŁ AUDIO</span>
                    <audio controls src="${esc(resolved)}"></audio>
                    ${clue.content ? `<small class="muted">${esc(clue.content)}</small>` : ""}
                  </div>
                `;
              } else if (clue.type === "youtube" && resolved) {
                bodyHtml = `<iframe src="${esc(extractYouTubeEmbed(resolved))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
              } else {
                bodyHtml = `<div>${esc(clue.content || "Materiał")}</div>`;
              }
              const tagHtml = isSecretForMe
                ? `<span class="clue-secret-badge">🔍 TYLKO DLA WAS</span>`
                : isHostSecret
                ? `<span class="clue-secret-badge">🔍 ${hostSecTeams.map((ti) => state.config.teams[ti].icon).join("")}</span>`
                : "";
              const zoomControls = `
                <div style="display:flex;align-items:center;gap:4px">
                  ${tagHtml}
                  ${clue.type === "image" && resolved ? `<button type="button" class="btn btn-xs btn-secondary" data-zoom-media="image" data-zoom-src="${esc(resolved)}" data-zoom-title="${esc(label)}" title="Powiększ zdjęcie na cały ekran">🔍</button>` : ""}
                  ${isHost && isPublicOpen ? `<button type="button" class="btn btn-xs btn-secondary host-only" data-spotlight-clue="${cIdx}" title="Pokaż tylko ten materiał wszystkim na pełny ekran">⛶</button>` : ""}
                </div>
              `;
              return `
                <div class="sp-clue-mini ${isSecretForMe || isHostSecret ? "is-secret" : ""}">
                  <div class="sp-clue-mini-head">
                    <span>${ico} ${esc(label)}</span>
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
        const has2x = state.runtime.activeDoubleTeamIdx === tIdx;
        const hasShield = state.runtime.activeShieldTeamIdx === tIdx;
        const streak = getTeamStreak(tIdx);
        const streakMult = getStreakMultiplierForCount(streak);
        const isActiveCtrl = isHost && activeControlTeamIdx === tIdx;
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
        const qActiveNow = isQuestionActive();
        const lifelinesHtml = modeLL
          .map((l, lIdx) => {
            const sug = getSuggestionMeta("lifeline", l.id);
            const timing = getLifelineTiming(l);
            const recNow = (qActiveNow && timing === "during") || (!qActiveNow && timing === "before");
            return `
              <button class="lifeline-pill ll-${timing} ${recNow ? "is-recommended-now" : ""} ${l.used ? "used" : ""} ${sug.cls}" data-toggle-lifeline="${tIdx}:${llMode}:${lIdx}" title="${esc(l.desc || l.name)}">
                <span>${esc(l.icon || "⭐")}</span>
                <span>${esc(l.name)}</span>
                ${sug.matches.length ? `<span class="lifeline-suggest-tag" style="background:${esc(team.color)};color:${tIdx === 0 ? "#070c16" : "#fff"}">${esc(team.icon)} UŻYJ!</span>` : getLifelineTimingTag(l, llMode)}
              </button>
            `;
          })
          .join("");

        return `
          <div class="spotlight-team-col ${isBoth ? "" : "is-bottom-team"} ${isActiveCtrl ? "is-active-control-team" : ""}" style="--tc:${esc(team.color)}" ${isHost ? `data-select-active-team="${tIdx}"` : ""}>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center">
              ${team.image ? `<img class="dock-team-logo" style="width:34px;height:34px" src="${esc(team.image)}" alt="" />` : `<span style="font-size:1.5rem">${esc(team.icon || "⭐")}</span>`}
              <strong style="font-size:1.38rem;color:${esc(team.color)}">${esc(team.name)} — ${team.score} PKT</strong>
              ${isActiveCtrl ? `<span class="active-ctrl-tag host-only">🎯 AKTYWNA</span>` : ""}
              ${streak >= 1 ? `<span class="status-icon-pill status-pill-streak ${streak >= 2 ? "hot" : ""}">🔥 ${streak}${streakMult > 1 ? ` • ×${streakMult}` : ""}</span>` : ""}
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
      const actIdx = stealOffer?.phase === "answering" ? stealOffer.rivalTeamIdx : activeControlTeamIdx;
      const actTeam = state.config.teams[actIdx] || state.config.teams[0];
      const nextStreakMult = getStreakMultiplierForCount(getTeamStreak(actIdx) + 1);
      const actPts = Math.round(bingoBasePts * getTeamMultiplier(actIdx) * nextStreakMult);
      const actLossPts = stealOffer?.phase === "answering" ? 0 : Math.round(bingoBasePts * getTeamMultiplier(actIdx));
      const act2x = getTeamMultiplier(actIdx) === 2 ? " ⚡2×" : "";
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
                  : ""
              }
              ${activeAbcdHtml ? `<span><kbd>1</kbd>–<kbd>${Math.min(9, activeAbcdCount)}</kbd> Opcje</span>` : ""}
              ${activeAText ? `<span><kbd>K</kbd> Podgląd</span><span><kbd>A</kbd> Odsłoń</span>` : ""}
              <span><kbd>T</kbd> Losuj</span>
              <span><kbd>H</kbd> Skróty</span>
            </div>
          </div>
        `
        : "";

      box.innerHTML = `
        <div class="spotlight-team-stage ${activeAbcdHtml ? "has-abcd" : ""} ${activeCluesStripHtml ? "has-clues" : ""} ${!activeQText && !activeCluesStripHtml ? "is-pure-zoom" : ""}" style="--tc:${esc(accentColor)}">
          ${
            activeQText || activeCluesStripHtml
              ? `<div class="spotlight-question-banner" style="--tc:${esc(accentColor)}">
                  <div class="spotlight-q-head">
                    <span class="section-pill" style="margin-bottom:0">${esc(activeQBadge)}</span>
                    ${isBingoQ && (state.runtime.bingoStealMode || stealOffer) ? `<span class="steal-badge">🦊 KRADZIEŻ</span>` : ""}
                    ${hintBadge}
                  </div>
                  <div class="qtimer-mount" id="spotlight-qtimer">${buildQTimerHtml()}</div>
                  ${stealBannerHtml}
                  ${activeQText && !activeCluesStripHtml ? `<div class="big-question-text">${esc(activeQText)}</div>` : ""}
                  ${activeCluesStripHtml}
                  ${activeAbcdHtml}
                  ${activeMediaHtml}
                  ${showHostPeek && activeAText ? `<div class="host-peek-answer-box host-only" id="sp-peek-box"><span class="peek-tag">🔒 TYLKO HOST</span><strong>${esc(activeAText)}</strong></div>` : ""}
                  ${showAns && activeAText ? `<div class="answer-reveal-box" id="sp-answer-box"><strong>${esc(activeAText)}</strong></div>` : ""}
                </div>`
              : ""
          }
          ${broadcastHtml}
          ${hostDockHtml}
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
        activeBingoCellKey = state.runtime.bingoActiveKey || null;
        if (state.runtime.activeControlTeamIdx === 0 || state.runtime.activeControlTeamIdx === 1) {
          activeControlTeamIdx = state.runtime.activeControlTeamIdx;
        }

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
      "button, [data-bingo-cell], [data-clue-reveal], [data-auction-pick-cat], [data-num-tile], [data-toggle-lifeline], [data-zoom-media], [data-goto], [data-score-custom], [data-select-active-team], [data-abcd-pick], [data-direct-edit-avatar], [data-direct-edit-logo], [data-edit-steals], [data-score-nudge]"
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

    // Wybór odpowiedzi A / B / C / D (Host zaznacza, Kapitan sugeruje!)
    if (target.dataset.abcdPick) {
      const lt = target.dataset.abcdPick;
      if (!window.TurniejNet?.isHost()) {
        if (window.TurniejNet?.isCaptain()) {
          window.TurniejNet.sendCaptainSuggestion("abcd", lt, `Odpowiedź ${lt}`);
        }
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
      if (act === "toggle") toggleQuestionTimer();
      else if (act === "add15") addQuestionTimerSeconds(15);
      else if (act === "reset") resetQuestionTimer(null, false);
      SoundFX.click();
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

    if (target.dataset.spOpenTools) {
      if (!window.TurniejNet?.isHost()) return;
      const ts = getToolsState();
      if (ts.open) closeToolsModal();
      else openToolsModal();
      return;
    }

    if (target.dataset.spAct) {
      if (!window.TurniejNet?.isHost()) return;
      const act = target.dataset.spAct;
      if (act === "peek") {
        if (state.runtime.bingoActiveKey) hostLocalPeek.bingo = !hostLocalPeek.bingo;
        else if (state.runtime.view === "auction") hostLocalPeek.auction = !hostLocalPeek.auction;
        else if (state.runtime.view === "clues") hostLocalPeek.clues = !hostLocalPeek.clues;
        SoundFX.click();
        renderSpotlight();
      } else if (act === "reveal") {
        if (state.runtime.bingoActiveKey) state.runtime.bingoAnswerShown = !state.runtime.bingoAnswerShown;
        else if (state.runtime.view === "auction") state.runtime.auctionAnswerShown = !state.runtime.auctionAnswerShown;
        else if (state.runtime.view === "clues") state.runtime.cluesAnswerShown = !state.runtime.cluesAnswerShown;
        SoundFX.click();
        saveState();
        renderSpotlight();
        if (state.runtime.view === "auction") renderAuction();
        if (state.runtime.view === "clues") renderFourClues();
      }
      return;
    }

    if (target.dataset.spPaint && state.runtime.bingoActiveKey) {
      if (!window.TurniejNet?.isHost()) return;
      const p = target.dataset.spPaint;
      if (p === "none") delete state.runtime.bingoOwners[state.runtime.bingoActiveKey];
      else state.runtime.bingoOwners[state.runtime.bingoActiveKey] = p;
      if (p === "team1" || p === "team2") checkAndCelebrateNewBingo();
      else SoundFX.click();
      closeBingoModal();
      renderBingo();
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
      const raw = target.dataset.spotlightTeam;
      const tVal = raw === "both" ? "both" : Number(raw);
      state.runtime.spotlight = { kind: "team", teamIdx: tVal };
      SoundFX.spotlight();
      saveState();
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
      lastRevealedNumTileId = tileId;
      SoundFX.flip();
      const ownerIdx = state.runtime.numbersClaims[tileId];
      if (ownerIdx === 0 || ownerIdx === 1) applyNumberTileEffect(tile, ownerIdx);
      window.TurniejNet?.hostRemoveSecretPeekTile(0, tileId);
      window.TurniejNet?.hostRemoveSecretPeekTile(1, tileId);
      saveState();
      renderNumbersGame();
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

    // Sugestie Kapitana — czyszczenie przez Hosta
    if (target.id === "btn-clear-suggestions") {
      window.TurniejNet?.clearSuggestions();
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

    // Koła ratunkowe per tryb gry — 100% ZAUTOMATYZOWANE!
    if (target.dataset.toggleLifeline) {
      const parts = target.dataset.toggleLifeline.split(":");
      const tIdx = Number(parts[0]);
      const mode = parts.length === 3 ? parts[1] : getActiveLifelineMode();
      const lIdx = Number(parts.length === 3 ? parts[2] : parts[1]);
      const team = state.config.teams[tIdx];
      const ll = team ? getTeamLifelines(team, mode)[lIdx] : null;
      if (!ll) return;
      if (!window.TurniejNet?.isHost()) {
        if (window.TurniejNet?.isCaptain() && window.TurniejNet.getMySlot().teamIdx === tIdx && !ll.used) {
          window.TurniejNet.sendCaptainSuggestion("lifeline", ll.id, `Koło: ${ll.icon} ${ll.name}`);
        }
        return;
      }
      ll.used = !ll.used;

      // 1. ⚡ Punkty x2 — automatyczne podwojenie najbliższych punktów!
      if (isDoubleLifeline(ll)) {
        if (ll.used) {
          state.runtime.activeDoubleTeamIdx = tIdx;
          toast(`⚡ ${team.name}: Mnożnik 2× PKT AKTYWNY!`, "#fbbf24");
        } else if (state.runtime.activeDoubleTeamIdx === tIdx) {
          state.runtime.activeDoubleTeamIdx = null;
        }
      }

      // 2. 🛡️ Druga Szansa / Bezpieczny Zakład — automatyczna Tarcza chroniąca przed ujemnymi punktami!
      if (isShieldLifeline(ll)) {
        if (ll.used) {
          state.runtime.activeShieldTeamIdx = tIdx;
          toast(`🛡️ ${team.name}: TARCZA AKTYWNA (brak minusa przy błędzie)!`, "#38bdf8");
        } else if (state.runtime.activeShieldTeamIdx === tIdx) {
          state.runtime.activeShieldTeamIdx = null;
        }
      }

      // 3. ⏱️ +15s Czasu — automatycznie dodaje 15 sekund!
      if (isExtraTimeLifeline(ll) && ll.used) {
        addQuestionTimerSeconds(15);
      }

      // 4. 💡 Podpowiedź 50/50 — ZAWSZE wykreśla POŁOWĘ błędnych opcji (działa dla 4, 5, 6, 8+ odpowiedzi!)
      if (isHintLifeline(ll)) {
        const activeItem = state.runtime.bingoActiveKey
          ? state.config.bingo.cells[state.runtime.bingoActiveKey]
          : state.runtime.view === "auction" && state.runtime.auctionActiveCatId
          ? state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId)
          : null;
        if (ll.used) {
          state.runtime.activeHintUsed = { teamIdx: tIdx, label: `${team.icon} ${team.name}: ${ll.name}` };
          const validOpts = getItemOptionsList(activeItem);
          if (activeItem && validOpts.length >= 2) {
            const cor = String(activeItem.correctOption || "").toUpperCase();
            const alreadyElim = new Set(state.runtime.abcdEliminated || []);
            const remaining = validOpts.filter((o) => !alreadyElim.has(o.letter));
            const wrongs = remaining.filter((o) => !cor || o.letter !== cor).map((o) => o.letter);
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
            toast(`💡 50/50 — wykreślono połowę błędnych opcji (${newlyElim.length})!`, "#fbbf24");
          }
        } else {
          if (state.runtime.activeHintUsed?.teamIdx === tIdx) state.runtime.activeHintUsed = null;
          state.runtime.abcdEliminated = [];
        }
      }

      // 5. 🔄 Zmiana Pytania (Bingo) — automatycznie losuje inne wolne pole za te same (lub najbliższe) punkty!
      if (isSwapQuestionLifeline(ll) && ll.used && state.runtime.bingoActiveKey) {
        const curKey = state.runtime.bingoActiveKey;
        const [curR] = curKey.split("-").map(Number);
        const sameRowFree = [];
        const anyFree = [];
        for (let r = 0; r < 7; r++) {
          for (let c = 0; c < 7; c++) {
            const k = `${r}-${c}`;
            if (k !== curKey && !state.runtime.bingoOwners[k]) {
              if (r === curR) sameRowFree.push(k);
              anyFree.push(k);
            }
          }
        }
        const pool = sameRowFree.length ? sameRowFree : anyFree;
        if (pool.length) {
          const nextKey = pool[Math.floor(Math.random() * pool.length)];
          openBingoModal(nextKey);
          toast(`🔄 Wylosowano nowe pytanie Bingo!`, team.color);
        }
      }

      // 6. 🔍 Ekstra Materiał (4 Materiały) — odsłania następny materiał TAJNIE TYLKO drużynie, która go użyła! (odklikanie cofa!)
      if (isExtraClueLifeline(ll) && state.runtime.view === "clues") {
        const hostClues = window.TurniejNet?.getHostSecretClues() || { 0: [], 1: [] };
        if (ll.used) {
          const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex];
          const alreadyForTeam = new Set((hostClues[tIdx] || []).map((x) => x.clueIdx));
          const nextHiddenIdx = [0, 1, 2, 3].find((i) => !state.runtime.cluesRevealed[i] && !alreadyForTeam.has(i));
          if (round && nextHiddenIdx !== undefined) {
            lastUnblurredClueIdx = nextHiddenIdx;
            window.TurniejNet?.hostAddSecretClue(tIdx, nextHiddenIdx, round.clues[nextHiddenIdx]);
            toast(`🔍 Materiał #${nextHiddenIdx + 1} odsłonięty TAJNIE TYLKO dla ${team.name}!`, team.color);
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

      // 7. 👁️ Tajny Podgląd (Numerki) — Host fizycznie wybiera kartę (widoczną na stałe dla tej drużyny!)
      if (isSecretPeekLifeline(ll) && ll.used && state.runtime.view === "numbers") {
        numbersActionMode = { kind: "secret-peek", teamIdx: tIdx, firstTileId: null };
        toast(`👁️ Kliknij kartę na planszy/stole, aby pokazać ją TAJNIE dla ${team.name}!`, team.color);
      }

      // 8. 🔒 Blokada Karty (Numerki) — Host fizycznie wybiera, którą kartę zablokować!
      if (isLockCardLifeline(ll) && ll.used && state.runtime.view === "numbers") {
        numbersActionMode = { kind: "lock", teamIdx: tIdx, firstTileId: null };
        toast(`🔒 Kliknij kartę ${team.name}, którą chcesz ZABLOKOWAĆ!`, "#fbbf24");
      }

      // 9. 🔄 Wymuszona Wymiana (Numerki) — Host fizycznie wybiera 2 karty do zamiany!
      if (isForceSwapLifeline(ll) && ll.used && state.runtime.view === "numbers") {
        numbersActionMode = { kind: "force-swap", teamIdx: tIdx, firstTileId: null };
        toast(`🔄 Kliknij 2 karty, aby wykonać Wymuszoną Wymianę!`, "#fbbf24");
      }

      saveState();
      renderScoreboardBar();
      renderPlayersDocks();
      renderLobby();
      if (state.runtime.view === "clues") renderFourClues();
      if (state.runtime.view === "auction") renderAuction();
      if (state.runtime.view === "numbers") renderNumbersGame();
      if (state.runtime.spotlight?.kind === "team") renderSpotlight();
      if (ll.used) {
        SoundFX.lifeline();
        confetti.burst(55, [team.color, "#fbbf24"]);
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
      openScoreEditModal(Number(target.dataset.scoreCustom));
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
      resolveBingoForTeam(Number(tIdxStr), outcome === "win");
      return;
    }

    // 4 MATERIAŁY (TYLKO Host odsłania — gracze/kapitan nie zaznaczają kafelków!)
    if (target.dataset.clueReveal !== undefined) {
      if (!window.TurniejNet?.isHost()) return;
      const idx = Number(target.dataset.clueReveal);
      const wasNoneOpen = !state.runtime.cluesRevealed.some(Boolean);
      state.runtime.cluesRevealed[idx] = true;
      lastUnblurredClueIdx = idx;
      SoundFX.clueUnblur();
      if (wasNoneOpen && state.config.meta.answerTimerAutoStart !== false) {
        const dur = Number(state.config.meta.answerTimerSeconds || 30);
        state.runtime.qTimer = { duration: dur, remaining: dur, running: true, endAt: Date.now() + dur * 1000 };
        qTimerExpiredNotified = false;
        lastQTimerWholeSec = dur;
      }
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
      const was2x = getTeamMultiplier(tIdx) === 2;
      consumeTeamMultiplier(tIdx);
      if (pts > 0) {
        SoundFX.correct();
        confetti.burst(55, [state.config.teams[tIdx].color, "#fbbf24"]);
      } else SoundFX.wrong();
      changeTeamScore(tIdx, pts, was2x ? "4 MATERIAŁY ⚡2×" : "4 MATERIAŁY", true);
      renderFourClues();
      return;
    }

    // Lightbox
    if (target.dataset.zoomMedia) {
      openMediaLightbox(target.dataset.zoomMedia, target.dataset.zoomSrc, target.dataset.zoomTitle || "Podgląd");
      return;
    }

    // LICYTACJA — REAL-TIME ESCROW (punkty schodzą z konta od razu, a przebity rywal dostaje zwrot!)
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

      const prevEsc = state.runtime.auctionEscrow || { teamIdx: null, amount: 0 };
      if (prevEsc.teamIdx === idx) {
        const diff = nextBid - Number(prevEsc.amount || 0);
        state.config.teams[idx].score = Number(state.config.teams[idx].score || 0) - diff;
        spawnScoreShower(idx, -diff);
      } else {
        if (prevEsc.teamIdx !== null && Number(prevEsc.amount || 0) > 0 && state.config.teams[prevEsc.teamIdx]) {
          state.config.teams[prevEsc.teamIdx].score = Number(state.config.teams[prevEsc.teamIdx].score || 0) + Number(prevEsc.amount);
          spawnScoreShower(prevEsc.teamIdx, Number(prevEsc.amount));
        }
        state.config.teams[idx].score = Number(state.config.teams[idx].score || 0) - nextBid;
        spawnScoreShower(idx, -nextBid);
      }

      state.runtime.auctionEscrow = { teamIdx: idx, amount: nextBid };
      state.runtime.auctionBid = nextBid;
      state.runtime.auctionLeaderIdx = idx;
      SoundFX.bid();
      resetAuctionTimer();
      saveState();
      renderScoreboardBar(idx);
      renderLobby();
      renderAuction();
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
        resetAuctionTimer();
        autoResetTimerIfIdle();
        saveState();
        renderAuction();
        return;
      }
      resolveAuctionQuestion(action === "correct");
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
      const side = Math.random() < 0.5 ? "orzel" : "reszka";
      const resLabel = side === "orzel" ? "🦅 ORZEŁ" : "👑 RESZKA";
      ts.coinSide = side;
      ts.coinFlipId = (ts.coinFlipId || 0) + 1;
      ts.coinText = "Leć moneto...";
      SoundFX.coin();
      renderToolsModal();
      saveState();
      setTimeout(() => {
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
      if (cell && Array.isArray(cell.options) && cell.options.length > 2) {
        cell.options.splice(Number(target.dataset.edBingoDelOpt), 1);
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
    // Inline ustawienia Bingo & Numerki
    if (el.id === "ed-qtimer-sec") {
      const sec = Math.max(5, Math.min(300, Number(el.value || 30)));
      state.config.meta.answerTimerSeconds = sec;
      if (!isQuestionActive()) resetQuestionTimer(sec, false);
      else saveState();
      return;
    }
    if (el.id === "input-bingo-every") {
      state.config.bingo.bonusEveryCells = Math.max(1, Number(el.value || 5));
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
    if (el.id === "sp-steal-mode") {
      state.runtime.bingoStealMode = el.checked;
      saveState();
      renderSpotlight();
      return;
    }
    if (el.id === "ed-auction-allow-credit") {
      state.config.auction.allowNegativeCredit = el.checked;
      saveState();
      return;
    }
    if (el.matches("[data-ed-bingo-auto-abcd]")) {
      if (!state.config.bingo.cells[editorSelectedBingoKey]) state.config.bingo.cells[editorSelectedBingoKey] = { question: "", answer: "" };
      state.config.bingo.cells[editorSelectedBingoKey].hideOptionsUntilHint = !el.checked;
      saveState();
      return;
    }
    if (el.dataset.edAuctionAutoAbcd !== undefined) {
      const cat = state.config.auction.categories[Number(el.dataset.edAuctionAutoAbcd)];
      if (cat) {
        cat.hideOptionsUntilHint = !el.checked;
        saveState();
      }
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
    if (!confirm("Wyczyścić planszę Bingo?")) return;
    const maxS = getMaxStealsPerTeam();
    state.runtime.bingoOwners = {};
    state.runtime.bingoAwardedLines = [];
    state.runtime.bingoCellBonusCount = { team1: 0, team2: 0 };
    state.runtime.bingoBonusHighlight = null;
    state.runtime.teamStealsLeft = [maxS, maxS];
    saveState();
    renderScoreboardBar();
    renderBingo();
  });

  // 4 Materiały
  $("#btn-clues-prev").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRoundIndex--;
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesFreeRevealBonus = 0;
    state.runtime.cluesAnswerShown = false;
    hostLocalPeek.clues = false;
    window.TurniejNet?.hostClearSecretClues();
    window.TurniejNet?.resetBuzzer();
    autoResetTimerIfIdle();
    SoundFX.click();
    saveState();
    renderFourClues();
  });
  $("#btn-clues-next").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRoundIndex++;
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesFreeRevealBonus = 0;
    state.runtime.cluesAnswerShown = false;
    hostLocalPeek.clues = false;
    window.TurniejNet?.hostClearSecretClues();
    window.TurniejNet?.resetBuzzer();
    autoResetTimerIfIdle();
    SoundFX.flip();
    saveState();
    renderFourClues();
  });
  $("#btn-clues-hide-all").addEventListener("click", () => {
    stopAllActiveMedia($("#view-clues"));
    state.runtime.cluesRevealed = [false, false, false, false];
    state.runtime.cluesFreeRevealBonus = 0;
    state.runtime.cluesAnswerShown = false;
    hostLocalPeek.clues = false;
    window.TurniejNet?.hostClearSecretClues();
    autoResetTimerIfIdle();
    SoundFX.click();
    saveState();
    renderFourClues();
  });

  // Licytacja
  $("#btn-auction-random").addEventListener("click", runAuctionRoulette);
  $("#btn-auction-reset").addEventListener("click", () => {
    if (!confirm("Odblokować wszystkie kategorie licytacji?")) return;
    stopAuctionTimer();
    refundAuctionEscrow(false);
    state.runtime.auctionDone = {};
    state.runtime.auctionStage = "pick";
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
    state.runtime.auctionActiveCatId = null;
    state.runtime.auctionAnswerShown = false;
    hostLocalPeek.auction = false;
    resetAuctionTimer();
    autoResetTimerIfIdle();
    saveState();
    renderScoreboardBar();
    renderLobby();
    renderAuction();
  });
  $("#btn-timer-start").addEventListener("click", startAuctionTimer);
  $("#btn-timer-reset").addEventListener("click", resetAuctionTimer);
  $("#btn-auction-lock").addEventListener("click", lockAuctionToQuestion);
  $("#btn-auction-clear-bids").addEventListener("click", () => {
    refundAuctionEscrow(false);
    state.runtime.auctionBid = 0;
    state.runtime.auctionLeaderIdx = null;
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
    autoResetTimerIfIdle();
    saveState();
    renderScoreboardBar();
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
        window.TurniejNet.pressBuzzer();
      }
      return;
    }

    if (e.key === "Escape") {
      blurActiveFocus(true);
      if (cropSession) {
        closeImageCropper(true);
        return;
      }
      if (!$("#score-edit-modal").classList.contains("hidden")) {
        $("#score-edit-modal").classList.add("hidden");
        return;
      }
      if (state.runtime.podiumOpen && window.TurniejNet?.isHost()) {
        closePodiumModal();
        return;
      }
      if (numbersActionMode && window.TurniejNet?.isHost()) {
        numbersActionMode = null;
        renderNumbersGame();
        return;
      }
      if (state.runtime.toolsState?.open && window.TurniejNet?.isHost()) {
        closeToolsModal();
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
      $$(".modal-backdrop:not(.hidden)").forEach((m) => {
        stopAllActiveMedia(m);
        m.classList.add("hidden");
      });
      return;
    }

    if (!window.TurniejNet?.isHost()) return;

    const k = e.key.toLowerCase();
    const otherModalOpen =
      !$("#editor-modal").classList.contains("hidden") ||
      !$("#network-modal").classList.contains("hidden") ||
      !$("#score-edit-modal").classList.contains("hidden") ||
      !$("#crop-modal").classList.contains("hidden") ||
      !$("#podium-modal").classList.contains("hidden");

    // 1–9 podczas otwartego pytania ABCD+ -> zaznacz odpowiedź A–I!
    if (/^[1-9]$/.test(e.key) && !otherModalOpen) {
      const abcdItem = state.runtime.bingoActiveKey
        ? state.config.bingo.cells[state.runtime.bingoActiveKey]
        : state.runtime.view === "auction" && state.runtime.auctionStage === "question" && state.runtime.auctionActiveCatId
        ? state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId)
        : null;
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
    if ((e.key === "Tab" || k === "z") && !otherModalOpen) {
      e.preventDefault();
      blurActiveFocus(true);
      switchActiveControlTeam();
      return;
    }

    // ENTER / + : ZALICZ i DODAJ punkty aktywnej drużynie (+ centralny pop odpowiedzi!)
    if ((e.key === "Enter" || e.key === "+" || e.key === "=") && !otherModalOpen) {
      e.preventDefault();
      blurActiveFocus(true);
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
    if ((e.key === "Backspace" || e.key === "-") && !otherModalOpen) {
      e.preventDefault();
      blurActiveFocus(true);
      resolveActiveTeamOutcome(false);
      return;
    }

    // U : Podczas oferty Kradzieży -> AKCEPTUJ KRADZIEŻ! W przeciwnym razie przełącz Steal w Bingo!
    if (k === "u" && state.runtime.bingoActiveKey && !otherModalOpen) {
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

    // X : Podczas oferty Kradzieży -> ODRZUĆ (PAS)! Poza ofertą -> oznacz pole jako szare i zamknij!
    if (k === "x" && state.runtime.bingoActiveKey && !otherModalOpen) {
      e.preventDefault();
      if (state.runtime.bingoStealOffer?.phase === "offer") {
        declineBingoStealOffer();
        return;
      }
      state.runtime.bingoOwners[state.runtime.bingoActiveKey] = "missed";
      SoundFX.click();
      closeBingoModal();
      renderBingo();
      return;
    }

    // K : Prywatny podgląd odpowiedzi Hosta (gracze tego nie widzą!)
    if (k === "k" && !otherModalOpen) {
      e.preventDefault();
      if (state.runtime.bingoActiveKey) {
        hostLocalPeek.bingo = !hostLocalPeek.bingo;
        SoundFX.click();
        renderSpotlight();
      } else if (state.runtime.view === "clues") {
        hostLocalPeek.clues = !hostLocalPeek.clues;
        SoundFX.click();
        renderFourClues();
      } else if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") {
        hostLocalPeek.auction = !hostLocalPeek.auction;
        SoundFX.click();
        renderAuction();
      }
      return;
    }

    // S / V / B : Sterowanie licznikiem czasu odpowiedzi (Start-Pauza / +15s / Reset)
    if (k === "s" && !otherModalOpen) {
      toggleQuestionTimer();
      SoundFX.click();
      return;
    }
    if (k === "v" && !otherModalOpen) {
      addQuestionTimerSeconds(15);
      return;
    }
    if (k === "b" && !otherModalOpen) {
      resetQuestionTimer(null, false);
      SoundFX.click();
      return;
    }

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
    if (k === "q" || k === "w" || k === "e") {
      const tVal = k === "q" ? 0 : k === "w" ? 1 : "both";
      const same = state.runtime.spotlight?.kind === "team" && state.runtime.spotlight?.teamIdx === tVal;
      if (same) {
        closeSpotlightWindow();
      } else {
        state.runtime.spotlight = { kind: "team", teamIdx: tVal };
        if (tVal === 0 || tVal === 1) activeControlTeamIdx = tVal;
        SoundFX.spotlight();
        saveState();
        renderScoreboardBar();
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
    if (k === "a" && !otherModalOpen) {
      e.preventDefault();
      if (state.runtime.bingoActiveKey) {
        state.runtime.bingoAnswerShown = !state.runtime.bingoAnswerShown;
        const cell = state.config.bingo.cells[state.runtime.bingoActiveKey] || {};
        SoundFX.click();
        saveState();
        renderSpotlight();
        if (state.runtime.bingoAnswerShown && cell.answer) {
          showAnswerRevealSplash({ tag: "📢 POPRAWNA ODPOWIEDŹ", answerText: cell.answer, color: "#fbbf24" });
        }
      } else if (state.runtime.view === "clues") {
        state.runtime.cluesAnswerShown = !state.runtime.cluesAnswerShown;
        const round = state.config.fourClues.rounds[state.runtime.cluesRoundIndex] || {};
        SoundFX.click();
        saveState();
        renderFourClues();
        if (state.runtime.cluesAnswerShown && round.answer) {
          showAnswerRevealSplash({ tag: "📢 HASŁO 4 MATERIAŁÓW", answerText: round.answer, color: "#fbbf24" });
        }
      } else if (state.runtime.view === "auction" && state.runtime.auctionStage === "question") {
        state.runtime.auctionAnswerShown = !state.runtime.auctionAnswerShown;
        const cat = state.config.auction.categories.find((c) => c.id === state.runtime.auctionActiveCatId) || {};
        SoundFX.click();
        saveState();
        renderAuction();
        if (state.runtime.spotlight?.kind === "team") renderSpotlight();
        if (state.runtime.auctionAnswerShown && cat.answer) {
          showAnswerRevealSplash({ tag: "📢 ODPOWIEDŹ LICYTACJI", answerText: cat.answer, color: "#fbbf24" });
        }
      }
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
