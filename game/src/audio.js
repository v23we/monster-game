// audio.js — WebAudio 实时合成卡通音效（零外部音频文件，首次交互解锁）
'use strict';
(function (MG) {
  let ac = null, noiseBuf = null;
  let fireGain = null, fireFilter = null, fireOn = false;
  let muted = false;
  const lastPlay = {};
  const activeCount = {};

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
    play(name, vol, pitchBoost) {
      if (muted || !ac) return;
      const now = performance.now();
      const od = !!MG.overdriveActive;
      const minGap = name === 'squeak' ? 110 : name === 'crack' ? 75 : name === 'kick' ? 50 : (od ? 24 : 40);
      if (now - (lastPlay[name] || 0) < minGap) return;
      // 限制同类型音效同时播放数量，防止高速暴走连击时声音浑浊
      const maxConc = (name === 'boom' || name === 'collapse' || name === 'domino') ? 3 : 4;
      if ((activeCount[name] || 0) >= maxConc) return;
      lastPlay[name] = now;
      activeCount[name] = (activeCount[name] || 0) + 1;
      const odVol = (MG.OVERDRIVE && MG.OVERDRIVE.sfxVolume != null) ? MG.OVERDRIVE.sfxVolume : 1;
      const v = (vol ?? 1) * (name === 'overdrive' || od ? odVol : 1);
      const fast = od ? 0.72 : 1; // 暴走期攻击音效缩短并强化瞬态
      let holdMs = 180;
      try {
        if (ac.state === 'suspended') { activeCount[name]--; return; }
        switch (name) {
          case 'step':
            tone('sine', 95, 36, 0.11 * fast, 0.16 * v);
            noise(0.07 * fast, 220, 0.7, 0.05 * v, 'lowpass');
            holdMs = 100;
            break;
          case 'jump':
            tone('triangle', 110, 235, 0.14 * fast, 0.12 * v);
            holdMs = 130;
            break;
          case 'stomp':
            tone('sine', 135, 28, 0.34 * fast, 0.34 * v);
            noise(0.30 * fast, 360, 0.8, 0.25 * v, 'lowpass', 70);
            holdMs = 300;
            break;
          case 'whoosh':
            noise(0.24 * fast, 960, 1.5, 0.16 * v, 'bandpass', 240);
            tone('triangle', 195, 78, 0.18 * fast, 0.1 * v);
            holdMs = 200;
            break;
          case 'roar':
            tone('sawtooth', 165, 58, 0.68, 0.16 * v);
            tone('sawtooth', 112, 44, 0.72, 0.14 * v);
            noise(0.62, 650, 1.8, 0.16 * v, 'bandpass', 180);
            holdMs = 680;
            break;
          case 'overdrive':
            // 暴走激活专属咆哮 + 低频能量过载轰鸣
            tone('sawtooth', 210, 62, 0.78, 0.22 * v);
            tone('sawtooth', 138, 46, 0.82, 0.20 * v);
            tone('sine', 64, 145, 0.45, 0.28 * v);
            noise(0.7, 920, 1.6, 0.22 * v, 'bandpass', 240);
            holdMs = 800;
            break;
          case 'tick': {
            const f0 = 560 + (pitchBoost || 0) * 90;
            tone('triangle', f0, f0 * 0.75, 0.09, 0.18 * v);
            tone('sine', f0 * 2, f0 * 1.5, 0.06, 0.09 * v);
            holdMs = 90;
            break;
          }
          case 'comboUp': {
            const cf = Math.min(1320, 440 + (pitchBoost || 0) * 38);
            tone('triangle', cf, cf * 1.25, 0.08, 0.08 * v);
            holdMs = 80;
            break;
          }
          case 'finish':
            // 结束骤停重击低音余韵
            if (fireGain && ac) fireGain.gain.setTargetAtTime(0, ac.currentTime, 0.02);
            fireOn = false;
            tone('sine', 110, 24, 0.95, 0.34);
            tone('triangle', 220, 55, 0.65, 0.18);
            noise(0.55, 280, 0.8, 0.2, 'lowpass', 48);
            holdMs = 900;
            break;
          case 'crack':
            noise(0.12, 700, 1.1, 0.12 * v, 'bandpass', 180);
            holdMs = 120;
            break;
          case 'collapse':
            tone('sine', 78, 26, 0.65, 0.22 * v);
            noise(0.75, 360, 0.7, 0.22 * v, 'lowpass', 65);
            holdMs = 700;
            break;
          case 'boom':
            tone('sine', 120, 28, 0.38, 0.25 * v);
            noise(0.45, 780, 0.7, 0.26 * v, 'lowpass', 80);
            holdMs = 420;
            break;
          case 'kick':
            tone('triangle', 210, 70, 0.09 * fast, 0.12 * v);
            holdMs = 90;
            break;
          case 'pop':
            tone('sine', 420, 160, 0.08, 0.09 * v);
            holdMs = 80;
            break;
          case 'squeak': {
            const f = MG.rr(680, 1100);
            tone('sine', f, f * 1.45, 0.08, 0.045);
            holdMs = 85;
            break;
          }
          case 'punch':
            tone('triangle', 185, 44, 0.13 * fast, 0.25 * v);
            noise(0.10 * fast, 560, 0.9, 0.17 * v, 'lowpass', 120);
            holdMs = 120;
            break;
          case 'claw':
            noise(0.13 * fast, 1950, 1.8, 0.19 * v, 'bandpass', 440);
            tone('sawtooth', 460, 115, 0.10 * fast, 0.12 * v);
            holdMs = 120;
            break;
          case 'fissure':
            tone('sine', 95, 22, 0.52, 0.34 * v);
            noise(0.46, 520, 1.0, 0.28 * v, 'bandpass', 85);
            holdMs = 500;
            break;
          case 'thunder':
            tone('sine', 68, 22, 0.88, 0.24 * v);
            noise(0.95, 320, 0.75, 0.22 * v, 'lowpass', 58);
            holdMs = 900;
            break;
          case 'crit':
            tone('sine', 150, 26, 0.32 * fast, 0.34 * v);
            tone('sawtooth', 520, 260, 0.16 * fast, 0.11 * v);
            tone('triangle', 880, 1180, 0.14 * fast, 0.09 * v);
            noise(0.22 * fast, 1400, 1.2, 0.22 * v, 'bandpass', 180);
            holdMs = 260;
            break;
          case 'crush':
            noise(0.13, 950, 1.4, 0.14 * v, 'bandpass', 180);
            tone('sawtooth', 120, 40, 0.11, 0.12 * v);
            holdMs = 130;
            break;
          case 'slab':
            noise(0.18, 820, 1.1, 0.16 * v, 'bandpass', 200);
            tone('triangle', 140, 52, 0.16, 0.16 * v);
            holdMs = 180;
            break;
          case 'domino':
            tone('sine', 95, 22, 0.45, 0.3 * v);
            noise(0.42, 460, 0.8, 0.24 * v, 'lowpass', 75);
            holdMs = 450;
            break;
          case 'ignite':
            noise(0.12, 1200, 1.6, 0.07, 'bandpass', 480);
            holdMs = 120;
            break;
          case 'atomic':
            tone('sawtooth', 90, 240, 0.55, 0.18 * v);
            tone('sine', 180, 52, 0.85, 0.28 * v);
            noise(0.65, 1600, 1.4, 0.2 * v, 'bandpass', 320);
            holdMs = 800;
            break;
          case 'mumble': {
            // 扎翻译针前的人类叽里咕噜卡通语调
            const mf = MG.rr(240, 420);
            tone('triangle', mf, mf * MG.rr(0.75, 1.35), 0.09, 0.11 * v);
            tone('sine', mf * 1.5, mf * 1.1, 0.07, 0.06 * v);
            holdMs = 95;
            break;
          }
          case 'syringe':
            // 脑波注射枪“噗呲”扎针 + 怪兽激灵电波接通音
            noise(0.09, 2400, 1.8, 0.18 * v, 'bandpass', 700);
            tone('sine', 280, 960, 0.22, 0.22 * v);
            setTimeout(() => { if (ac && !muted) { tone('triangle', 880, 1320, 0.16, 0.16 * v); } }, 140);
            holdMs = 360;
            break;
          case 'radio':
            // 军用电台“滋啦—滴滴”接通播报音
            noise(0.11, 1850, 2.2, 0.14 * v, 'bandpass', 1100);
            tone('square', 1040, 1040, 0.055, 0.07 * v);
            setTimeout(() => { if (ac && !muted) tone('square', 1320, 1320, 0.065, 0.07 * v); }, 70);
            holdMs = 200;
            break;
          case 'tractor':
            // UFO 牵引光束科幻嗡鸣
            tone('sine', 260, 620, 0.45, 0.16 * v);
            tone('triangle', 525, 310, 0.45, 0.11 * v);
            holdMs = 460;
            break;
          case 'ufoLaser':
            // 外星飞碟切割死光
            tone('sawtooth', 980, 220, 0.24, 0.14 * v);
            noise(0.20, 2200, 1.8, 0.12 * v, 'bandpass', 520);
            holdMs = 240;
            break;
          case 'tankShot':
            // 友军主战坦克开炮
            tone('sine', 155, 42, 0.20, 0.18 * v);
            noise(0.18, 640, 0.9, 0.16 * v, 'lowpass', 110);
            holdMs = 200;
            break;
          case 'thankYou':
            // 致敬合金弹头获救送箱子升调琶音
            tone('triangle', 523, 659, 0.11, 0.15 * v);
            setTimeout(() => { if (ac && !muted) tone('triangle', 784, 1046, 0.18, 0.16 * v); }, 95);
            holdMs = 280;
            break;
          case 'alienPop':
            // 踩扁独眼外星兵“噗叽”粘液爆音
            tone('sine', 580, 170, 0.12, 0.15 * v);
            tone('triangle', 240, 480, 0.09, 0.10 * v);
            holdMs = 130;
            break;
          case 'eyeLaser':
            // 独眼外星兵发射猩红激光束
            tone('sawtooth', 1280, 340, 0.14, 0.10 * v);
            holdMs = 140;
            break;
        }
      } catch (_) {}
      setTimeout(() => { activeCount[name] = Math.max(0, (activeCount[name] || 1) - 1); }, holdMs);
    },

    // ================= 6 款可选 8-Bit 角色逐字说话音效（支持对话中一键实时试听切换！） =================
    voiceIndex: 0,
    voices: [
      { id: 'fc_officer',  label: '1. FC 铁血军官' },
      { id: 'rpg_deep',    label: '2. 复古浑厚大叔' },
      { id: 'chibi_pop',   label: '3. 灵动气泡嘟噜' },
      { id: 'gb_pulse',    label: '4. 掌机清脆脉冲' },
      { id: 'codec_radio', label: '5. 军用无线电报' },
      { id: 'arcade_arp',  label: '6. 街机双音芯片' },
    ],
    _lastVoiceMs: 0,
    setVoice(idx) {
      this.voiceIndex = ((idx % this.voices.length) + this.voices.length) % this.voices.length;
      try { localStorage.setItem('mg_voice_idx', String(this.voiceIndex)); } catch (_) {}
      return this.voices[this.voiceIndex];
    },
    initVoice() {
      try {
        const sv = parseInt(localStorage.getItem('mg_voice_idx') || '0', 10);
        if (Number.isFinite(sv)) this.voiceIndex = MG.clamp(sv, 0, this.voices.length - 1);
      } catch (_) {}
    },
    playVoiceBlip(charCode, speaker) {
      if (muted) return;
      const now = performance.now();
      if (now - this._lastVoiceMs < 42) return;
      if (!ensure() || ac.state === 'suspended') return;
      this._lastVoiceMs = now;
      const h = ((charCode || 65) * 2654435761 >>> 0) % 100 / 100;
      const spkMul = speaker === 'mayor' ? 1.32 : speaker === 'soldier' ? 1.14 : 1.0;
      const vid = this.voices[this.voiceIndex].id;
      try {
        if (vid === 'fc_officer') {
          // 经典红白机方波军官顿挫音
          const f = (148 + h * 68) * spkMul;
          tone('square', f, f * 0.92, 0.046, 0.065);
        } else if (vid === 'rpg_deep') {
          // 传说之下风浑厚温暖低音
          const f = (112 + h * 54) * spkMul;
          tone('sawtooth', f, f * 0.88, 0.055, 0.055);
          tone('triangle', f * 2, f * 1.85, 0.045, 0.05);
        } else if (vid === 'chibi_pop') {
          // 动森/星露谷风上扬元音气泡音
          const f = (280 + h * 170) * spkMul;
          tone('sine', f * 0.82, f * 1.24, 0.052, 0.085);
          tone('triangle', f, f * 1.15, 0.04, 0.05);
        } else if (vid === 'gb_pulse') {
          // GameBoy 清脆高频 8-bit 脉冲字音
          const f = (430 + h * 210) * spkMul;
          tone('square', f, f * 1.08, 0.034, 0.052);
        } else if (vid === 'codec_radio') {
          // 战术对讲机电波码音 + 微噪
          const f = (235 + h * 95) * spkMul;
          tone('square', f, f * 0.96, 0.042, 0.05);
          noise(0.036, 2100, 2.4, 0.04, 'bandpass', 1500);
        } else {
          // 街机双音微琶音芯片声
          const f = (260 + h * 130) * spkMul;
          tone('square', f, f, 0.024, 0.052);
          setTimeout(() => { if (ac && !muted) tone('square', f * 1.26, f * 1.26, 0.026, 0.05); }, 22);
        }
      } catch (_) {}
    },
    previewVoice(idx) {
      this.unlock();
      const v = this.setVoice(idx);
      const sample = [22823, 22359, 22836, 25910, 21040];
      sample.forEach((code, k) => {
        setTimeout(() => {
          this._lastVoiceMs = 0;
          this.playVoiceBlip(code, 'general');
        }, k * 62);
      });
      return v;
    },
  };
})(window.MG);
