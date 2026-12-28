// Drop Defence v3.0 — Minimal procedural Web Audio SFX (unlocked on first gesture)

let audioCtx = null;
let muted = false;

function ensureCtx() {
  if (muted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function setMuted(val) {
  muted = !!val;
}

export function isMuted() {
  return muted;
}

function playTone(freqStart, freqEnd, duration, type = 'triangle', gainPeak = 0.14) {
  const ctx = ensureCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  blockPlace() {
    playTone(135, 62, 0.13, 'triangle', 0.22);
    playTone(270, 140, 0.07, 'sine', 0.09);
  },
  blockInvalid() {
    playTone(180, 110, 0.12, 'sawtooth', 0.09);
  },
  towerPlace() {
    playTone(330, 520, 0.09, 'triangle', 0.14);
    setTimeout(() => playTone(520, 660, 0.1, 'sine', 0.11), 55);
  },
  shot() {
    playTone(620, 290, 0.055, 'triangle', 0.045);
  },
  kill() {
    playTone(440, 740, 0.09, 'sine', 0.08);
  },
  coreHit() {
    playTone(150, 55, 0.28, 'sawtooth', 0.18);
  },
  waveStart() {
    playTone(220, 330, 0.22, 'triangle', 0.14);
    setTimeout(() => playTone(330, 440, 0.3, 'triangle', 0.13), 130);
  },
  waveClear() {
    playTone(392, 392, 0.12, 'triangle', 0.13);
    setTimeout(() => playTone(523, 523, 0.12, 'triangle', 0.13), 90);
    setTimeout(() => playTone(659, 659, 0.26, 'sine', 0.14), 180);
  },
  rotate() {
    playTone(380, 470, 0.045, 'sine', 0.07);
  },
  upgrade() {
    playTone(440, 587, 0.09, 'triangle', 0.13);
    setTimeout(() => playTone(587, 880, 0.14, 'sine', 0.12), 65);
  },
  sell() {
    playTone(520, 320, 0.09, 'triangle', 0.11);
    setTimeout(() => playTone(660, 780, 0.08, 'sine', 0.09), 50);
  },
  runeSocket() {
    playTone(560, 840, 0.11, 'sine', 0.13);
    setTimeout(() => playTone(840, 1080, 0.14, 'triangle', 0.09), 60);
  },
  rewardPick() {
    playTone(392, 523, 0.1, 'triangle', 0.13);
    setTimeout(() => playTone(523, 659, 0.1, 'triangle', 0.13), 70);
    setTimeout(() => playTone(659, 784, 0.22, 'sine', 0.14), 140);
  },
  mortarBoom() {
    playTone(110, 38, 0.26, 'sawtooth', 0.18);
    playTone(72, 28, 0.3, 'triangle', 0.2);
  },
  bossAlert() {
    playTone(146, 110, 0.26, 'sawtooth', 0.16);
    setTimeout(() => playTone(130, 98, 0.36, 'sawtooth', 0.17), 220);
  },
};
