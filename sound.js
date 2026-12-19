// ============================================================================
// SILNIK DŹWIĘKOWY v2 (Web Audio API — zróżnicowane, niepowtarzalne efekty)
// ============================================================================

window.SoundFX = (() => {
  let ctx = null;
  let muted = false;
  let volume = 0.35;

  function getCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  // Delikatna losowa wariacja wysokości (±4%) żeby dźwięki nie były monotonne
  function jitter(freq, spread = 0.04) {
    return freq * (1 + (Math.random() - 0.5) * 2 * spread);
  }

  function tone(freq, duration, type = "sine", delay = 0, gainMul = 1, endFreq = null) {
    if (muted || volume <= 0) return;
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const safeDur = Math.max(0.02, Number(duration) || 0.05);
    const attack = Math.min(0.015, safeDur * 0.3);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + safeDur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0005, volume * gainMul), now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);
    osc.connect(g);
    g.connect(c.destination);
    osc.onended = () => {
      try { osc.disconnect(); } catch {}
      try { g.disconnect(); } catch {}
    };
    osc.start(now);
    osc.stop(now + safeDur + 0.03);
  }

  const correctVariants = [
    [523.25, 659.25, 783.99, 1046.5],
    [587.33, 739.99, 880.0, 1174.66],
    [440.0, 554.37, 659.25, 880.0]
  ];
  let correctIdx = 0;

  return {
    isMuted: () => muted,
    toggleMute: () => {
      muted = !muted;
      return muted;
    },
    setVolume: (v) => {
      volume = Math.max(0, Math.min(1, v));
    },
    click() {
      tone(jitter(540, 0.07), 0.055, "triangle", 0, 0.45, 420);
    },
    nav() {
      tone(jitter(320), 0.09, "sine", 0, 0.45, 580);
      tone(jitter(640), 0.08, "triangle", 0.04, 0.35);
    },
    flip() {
      tone(jitter(310), 0.08, "sine", 0, 0.45, 640);
      tone(jitter(660), 0.11, "triangle", 0.05, 0.55);
    },
    bingoOpen() {
      tone(392, 0.12, "triangle", 0, 0.65);
      tone(523.25, 0.14, "sine", 0.07, 0.7);
      tone(783.99, 0.22, "triangle", 0.14, 0.65);
    },
    clueUnblur() {
      tone(280, 0.24, "sine", 0, 0.55, 720);
      tone(880, 0.18, "triangle", 0.12, 0.5, 1120);
    },
    correct() {
      const notes = correctVariants[correctIdx % correctVariants.length];
      correctIdx++;
      notes.forEach((n, i) => tone(n, i === 3 ? 0.34 : 0.14, i === 3 ? "sine" : "triangle", i * 0.085, 0.85));
    },
    wrong() {
      tone(jitter(215, 0.05), 0.2, "sawtooth", 0, 0.6, 170);
      tone(jitter(155, 0.05), 0.36, "sawtooth", 0.15, 0.65, 115);
    },
    tick() {
      tone(jitter(880, 0.03), 0.04, "square", 0, 0.3);
    },
    bid() {
      tone(jitter(460, 0.06), 0.08, "triangle", 0, 0.55);
      tone(jitter(690, 0.06), 0.11, "sine", 0.055, 0.6);
    },
    gavel() {
      tone(150, 0.16, "square", 0, 0.85, 95);
      tone(110, 0.28, "triangle", 0.12, 0.88, 70);
      tone(587.33, 0.24, "sine", 0.22, 0.65);
    },
    lifeline() {
      [392, 587.33, 783.99, 1174.66].forEach((n, i) => tone(n, 0.2, "sine", i * 0.075, 0.75));
    },
    spotlight() {
      tone(180, 0.28, "sine", 0, 0.65, 360);
      tone(540, 0.24, "triangle", 0.12, 0.55);
    },
    teamMove() {
      tone(420, 0.09, "sine", 0, 0.55, 680);
      tone(520, 0.12, "triangle", 0.08, 0.55, 760);
    },
    join() {
      tone(523.25, 0.1, "sine", 0, 0.55);
      tone(783.99, 0.16, "triangle", 0.08, 0.6);
    },
    leave() {
      tone(523.25, 0.1, "sine", 0, 0.5);
      tone(349.23, 0.16, "sine", 0.08, 0.5);
    },
    jackpot() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((n, i) => tone(n, 0.22, "triangle", i * 0.07, 0.85));
    },
    trap() {
      tone(310, 0.14, "sawtooth", 0, 0.68, 220);
      tone(215, 0.18, "sawtooth", 0.11, 0.72, 140);
      tone(130, 0.42, "sawtooth", 0.22, 0.82, 75);
    },
    bingo() {
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5].forEach((n, i) => tone(n, 0.24, "triangle", i * 0.085, 0.9));
    },
    shuffle() {
      for (let i = 0; i < 6; i++) tone(jitter(270 + i * 72, 0.05), 0.05, "triangle", i * 0.055, 0.42);
    },
    swap() {
      tone(420, 0.08, "sine", 0, 0.6, 560);
      tone(680, 0.12, "triangle", 0.07, 0.65, 820);
    },
    coin() {
      tone(1250, 0.07, "sine", 0, 0.5, 1600);
      tone(1750, 0.14, "sine", 0.06, 0.6, 2200);
      tone(2200, 0.2, "triangle", 0.12, 0.45);
    },
    buzz() {
      tone(587.33, 0.11, "sawtooth", 0, 0.85, 620);
      tone(880, 0.3, "square", 0.07, 0.78);
    },
    suggest() {
      tone(jitter(700, 0.06), 0.08, "sine", 0, 0.48);
      tone(jitter(1050, 0.06), 0.12, "triangle", 0.07, 0.52);
    }
  };
})();
