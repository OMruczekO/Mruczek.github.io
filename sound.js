// ============================================================================
// SILNIK DŹWIĘKOWY (Web Audio API — działa w 100% offline bez zewnętrznych plików)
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
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = "sine", delay = 0, gainMul = 1) {
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, volume * gainMul), now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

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
      tone(520, 0.06, "triangle", 0, 0.5);
    },
    flip() {
      tone(340, 0.08, "sine", 0, 0.5);
      tone(620, 0.12, "triangle", 0.05, 0.6);
    },
    correct() {
      tone(523.25, 0.14, "triangle", 0, 0.8);
      tone(659.25, 0.14, "triangle", 0.09, 0.85);
      tone(783.99, 0.25, "triangle", 0.18, 0.95);
      tone(1046.5, 0.35, "sine", 0.26, 0.8);
    },
    wrong() {
      tone(220, 0.22, "sawtooth", 0, 0.65);
      tone(165, 0.35, "sawtooth", 0.16, 0.7);
    },
    tick() {
      tone(880, 0.045, "square", 0, 0.35);
    },
    bid() {
      tone(440, 0.08, "triangle", 0, 0.6);
      tone(660, 0.1, "triangle", 0.06, 0.65);
    },
    gavel() {
      tone(140, 0.18, "square", 0, 0.9);
      tone(110, 0.28, "triangle", 0.12, 0.9);
      tone(587.33, 0.22, "sine", 0.22, 0.7);
    },
    lifeline() {
      tone(392, 0.1, "sine", 0, 0.7);
      tone(587.33, 0.12, "sine", 0.08, 0.75);
      tone(783.99, 0.18, "sine", 0.16, 0.8);
      tone(1174.66, 0.32, "triangle", 0.24, 0.85);
    },
    jackpot() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((n, idx) => tone(n, 0.22, "triangle", idx * 0.075, 0.85));
    },
    trap() {
      tone(300, 0.15, "sawtooth", 0, 0.7);
      tone(210, 0.18, "sawtooth", 0.12, 0.75);
      tone(120, 0.42, "sawtooth", 0.24, 0.85);
    },
    bingo() {
      const chord = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
      chord.forEach((n, idx) => tone(n, 0.24, "triangle", idx * 0.09, 0.9));
    },
    shuffle() {
      for (let i = 0; i < 6; i++) {
        tone(280 + i * 75, 0.055, "triangle", i * 0.06, 0.45);
      }
    },
    swap() {
      tone(420, 0.08, "sine", 0, 0.65);
      tone(680, 0.12, "triangle", 0.07, 0.7);
    },
    coin() {
      tone(1200, 0.07, "sine", 0, 0.55);
      tone(1650, 0.14, "sine", 0.06, 0.65);
      tone(2100, 0.22, "triangle", 0.12, 0.5);
    },
    buzz() {
      tone(587.33, 0.12, "sawtooth", 0, 0.85);
      tone(880, 0.32, "square", 0.08, 0.8);
    },
    suggest() {
      tone(660, 0.09, "sine", 0, 0.55);
      tone(990, 0.14, "triangle", 0.08, 0.6);
    }
  };
})();
