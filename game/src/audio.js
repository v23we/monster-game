// audio.js — WebAudio 实时合成卡通音效（零外部音频文件，首次交互解锁）
'use strict';
(function (MG) {
  let ac = null, noiseBuf = null;
  let fireGain = null, fireFilter = null, fireOn = false;
  let muted = false;
  const lastPlay = {};

  function ensure() {
    if (muted) return null;
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx();
      // 1 秒白噪声缓冲，复用于喷火 / 爆炸 / 倒塌 / 甩尾
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // 持续喷火通道
      const src = ac.createBufferSource();
      src.buffer = noiseBuf; src.loop = true;
      fireFilter = ac.createBiquadFilter();
      fireFilter.type = 'bandpass'; fireFilter.frequency.value = 520; fireFilter.Q.value = 0.85;
      fireGain = ac.createGain();
      fireGain.gain.value = 0;
      src.connect(fireFilter); fireFilter.connect(fireGain); fireGain.connect(ac.destination);
      src.start();
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }

  function noise(dur, freq, q, gainVal, type, endFreq) {
    const t = ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(freq, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    f.Q.value = q || 1;
    const g = ac.createGain(); g.gain.setValueAtTime(gainVal, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(ac.destination);
    s.start(t); s.stop(t + dur + 0.02);
  }

  function tone(type, f0, f1, dur, gainVal) {
    const t = ac.currentTime;
    const o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(gainVal, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  MG.Audio = {
    unlock() { try { ensure(); } catch (_) {} },
    toggleMute() {
      muted = !muted;
      if (muted && fireGain && ac) fireGain.gain.setTargetAtTime(0, ac.currentTime, 0.04);
      return muted;
    },
    isMuted() { return muted; },
    setFire(on) {
      if (muted) on = false;
      if (on === fireOn && (!on || !ac)) return;
      fireOn = on;
      if (!ac && !on) return;
      try {
        if (!ensure() || !fireGain) return;
        const t = ac.currentTime;
        fireGain.gain.setTargetAtTime(on ? 0.16 : 0, t, on ? 0.05 : 0.08);
        if (on) fireFilter.frequency.setTargetAtTime(460 + Math.random() * 240, t, 0.07);
      } catch (_) {}
    },
    play(name, vol) {
      if (muted || !ac) return;
      const now = performance.now();
      const minGap = name === 'squeak' ? 110 : name === 'crack' ? 85 : name === 'kick' ? 60 : 40;
      if (now - (lastPlay[name] || 0) < minGap) return;
      lastPlay[name] = now;
      const v = vol ?? 1;
      try {
        if (ac.state === 'suspended') return;
        switch (name) {
          case 'step':
            tone('sine', 95, 36, 0.11, 0.16 * v);
            noise(0.07, 220, 0.7, 0.05 * v, 'lowpass');
            break;
          case 'jump':
            tone('triangle', 110, 220, 0.16, 0.12);
            break;
          case 'stomp':
            tone('sine', 130, 28, 0.36, 0.32);
            noise(0.32, 340, 0.8, 0.24, 'lowpass', 70);
            break;
          case 'whoosh':
            noise(0.28, 900, 1.5, 0.16, 'bandpass', 220);
            tone('triangle', 180, 75, 0.2, 0.1);
            break;
          case 'roar':
            tone('sawtooth', 165, 58, 0.68, 0.16);
            tone('sawtooth', 112, 44, 0.72, 0.14);
            noise(0.62, 650, 1.8, 0.16, 'bandpass', 180);
            break;
          case 'crack':
            noise(0.12, 700, 1.1, 0.12 * v, 'bandpass', 180);
            break;
          case 'collapse':
            tone('sine', 78, 26, 0.65, 0.22 * v);
            noise(0.75, 360, 0.7, 0.22 * v, 'lowpass', 65);
            break;
          case 'boom':
            tone('sine', 120, 28, 0.38, 0.25 * v);
            noise(0.45, 780, 0.7, 0.26 * v, 'lowpass', 80);
            break;
          case 'kick':
            tone('triangle', 210, 70, 0.09, 0.12);
            break;
          case 'pop':
            tone('sine', 420, 160, 0.08, 0.09);
            break;
          case 'squeak': {
            const f = MG.rr(680, 1100);
            tone('sine', f, f * 1.45, 0.08, 0.045);
            break;
          }
          case 'punch':
            tone('triangle', 175, 42, 0.14, 0.24 * v);
            noise(0.11, 520, 0.9, 0.16 * v, 'lowpass', 120);
            break;
          case 'claw':
            noise(0.14, 1850, 1.8, 0.18 * v, 'bandpass', 420);
            tone('sawtooth', 420, 110, 0.11, 0.11 * v);
            break;
          case 'fissure':
            tone('sine', 95, 22, 0.52, 0.34 * v);
            noise(0.46, 520, 1.0, 0.28 * v, 'bandpass', 85);
            break;
          case 'crit':
            tone('sine', 150, 26, 0.34, 0.34);
            tone('sawtooth', 520, 260, 0.18, 0.11);
            tone('triangle', 880, 1180, 0.16, 0.09);
            noise(0.24, 1400, 1.2, 0.22, 'bandpass', 180);
            break;
          case 'crush':
            noise(0.13, 950, 1.4, 0.14 * v, 'bandpass', 180);
            tone('sawtooth', 120, 40, 0.11, 0.12 * v);
            break;
          case 'slab':
            noise(0.18, 820, 1.1, 0.16 * v, 'bandpass', 200);
            tone('triangle', 140, 52, 0.16, 0.16 * v);
            break;
          case 'domino':
            tone('sine', 95, 22, 0.45, 0.3 * v);
            noise(0.42, 460, 0.8, 0.24 * v, 'lowpass', 75);
            break;
          case 'ignite':
            noise(0.12, 1200, 1.6, 0.07, 'bandpass', 480);
            break;
          case 'atomic':
            tone('sawtooth', 90, 240, 0.55, 0.18);
            tone('sine', 180, 52, 0.85, 0.28);
            noise(0.65, 1600, 1.4, 0.2, 'bandpass', 320);
            break;
        }
      } catch (_) {}
    },
  };
})(window.MG);
