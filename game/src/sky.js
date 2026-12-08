// sky.js — 自动昼夜流转、太阳/月光动态长短阴影、5 类动态天气与时空流星异象系统
'use strict';
(function (MG) {
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);

  // 24 小时关键帧：平滑插值环境光乘色、大气散射、夜景灯光权重与太阳投影向量
  const KEYS = [
    { h: 0.0,  bg: [12, 16, 36],  mul: [68, 84, 146],   ov: [16, 20, 54, 0.24], sc1: [0, 0, 0, 0],          sc2: [0, 0, 0, 0],          night: 1.00, sdx: 0.30,  sdy: 0.26, sa: 0.46 },
    { h: 4.6,  bg: [16, 20, 44],  mul: [78, 94, 156],   ov: [18, 22, 56, 0.20], sc1: [0, 0, 0, 0],          sc2: [0, 0, 0, 0],          night: 0.95, sdx: -0.45, sdy: 0.28, sa: 0.42 },
    { h: 5.9,  bg: [54, 38, 66],  mul: [232, 194, 214], ov: [0, 0, 0, 0],       sc1: [255, 146, 112, 0.20], sc2: [132, 86, 188, 0.14],  night: 0.36, sdx: -0.64, sdy: 0.33, sa: 0.34 },
    { h: 8.2,  bg: [45, 53, 80],  mul: [250, 250, 255], ov: [0, 0, 0, 0],       sc1: [255, 232, 190, 0.05], sc2: [0, 0, 0, 0],          night: 0.00, sdx: -0.30, sdy: 0.27, sa: 0.28 },
    { h: 12.5, bg: [45, 53, 80],  mul: [255, 255, 255], ov: [0, 0, 0, 0],       sc1: [0, 0, 0, 0],          sc2: [0, 0, 0, 0],          night: 0.00, sdx: 0.14,  sdy: 0.23, sa: 0.30 },
    { h: 16.0, bg: [48, 50, 76],  mul: [255, 245, 230], ov: [0, 0, 0, 0],       sc1: [255, 190, 120, 0.06], sc2: [0, 0, 0, 0],          night: 0.00, sdx: 0.38,  sdy: 0.30, sa: 0.32 },
    { h: 18.0, bg: [59, 36, 56],  mul: [255, 198, 152], ov: [0, 0, 0, 0],       sc1: [255, 138, 60, 0.23],  sc2: [134, 46, 132, 0.15],  night: 0.42, sdx: 0.68,  sdy: 0.36, sa: 0.38 },
    { h: 19.8, bg: [16, 20, 42],  mul: [74, 90, 150],   ov: [18, 22, 56, 0.22], sc1: [0, 0, 0, 0],          sc2: [0, 0, 0, 0],          night: 1.00, sdx: 0.36,  sdy: 0.28, sa: 0.46 },
    { h: 24.0, bg: [12, 16, 36],  mul: [68, 84, 146],   ov: [16, 20, 54, 0.24], sc1: [0, 0, 0, 0],          sc2: [0, 0, 0, 0],          night: 1.00, sdx: 0.30,  sdy: 0.26, sa: 0.46 },
  ];

  const TIME_MODES = [
    { id: 'auto',   label: '自动昼夜', hour: null },
    { id: 'day',    label: '锁·晴昼', hour: 12.2 },
    { id: 'sunset', label: '锁·黄昏', hour: 18.0 },
    { id: 'night',  label: '锁·深夜', hour: 23.2 },
    { id: 'dawn',   label: '锁·破晓', hour: 5.9 },
  ];

  const WEATHERS = [
    { id: 'clear',  label: '晴朗',     icon: '☀' },
    { id: 'rain',   label: '骤雨',     icon: '🌧' },
    { id: 'storm',  label: '雷暴',     icon: '⛈' },
    { id: 'snow',   label: '瑞雪',     icon: '❄' },
    { id: 'chrono', label: '时空流星', icon: '☄' },
  ];

  const rgbStr = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  const rgbaStr = (r, g, b, a) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a.toFixed(3)})`;

  const Sky = (MG.Sky = {
    active: false,
    hour: 9.5,            // 09:30 清朗上午开局
    daySpeed: 0.24,       // 100 秒完整走完一轮 24h 昼夜
    timeMode: 'auto',
    weather: 'clear',
    prevWeather: 'clear',
    wBlend: 1,
    weatherTimer: 32,
    thunderCD: 6,
    meteorCD: 3.5,
    meteors: [],          // 屏幕/世界流星轨迹

    // 当前帧计算出的光照参数（供 render.js 与 entities.js 直接读取，零分配）
    nightFactor: 0,
    sunX: 0.28,
    sunY: 0.30,
    bgHex: '#2d3550',
    shadowCss: 'rgba(30, 20, 70, 0.30)',
    mulCss: null,
    ovCss: null,
    sc1Css: null,
    sc2Css: null,

    init(initialOpt) {
      this.active = true;
      this.hour = 9.5;
      this.timeMode = 'auto';
      this.weather = 'clear';
      this.prevWeather = 'clear';
      this.wBlend = 1;
      this.weatherTimer = 30;
      this.meteors.length = 0;
      if (initialOpt) this.applyPreset(initialOpt);
      this._recompute();
    },

    applyPreset(id) {
      if (!id) return;
      if (id === 'auto') { this.timeMode = 'auto'; }
      else if (id === 'day' || id === 'sunset' || id === 'night' || id === 'dawn') {
        const tm = TIME_MODES.find((x) => x.id === id);
        this.timeMode = tm.id;
        this.hour = tm.hour;
      } else if (id === 'snow' || id === 'rain' || id === 'storm' || id === 'chrono' || id === 'clear') {
        this.setWeather(id, false);
        if (id === 'chrono' && this.timeMode === 'auto' && this.hour > 7 && this.hour < 18) this.hour = 22.5;
      }
      this._recompute();
    },

    cycleTimeMode(announce) {
      const idx = TIME_MODES.findIndex((x) => x.id === this.timeMode);
      const next = TIME_MODES[(idx + 1) % TIME_MODES.length];
      this.timeMode = next.id;
      if (next.hour !== null) this.hour = next.hour;
      this._recompute();
      const m = MG.World && MG.World.monster;
      if (announce && m) MG.Particles.popup(m.x, m.y, 58, `昼夜 · ${next.label}`, '#8ff6ff', false);
      return next;
    },

    cycleWeather(announce) {
      const idx = WEATHERS.findIndex((x) => x.id === this.weather);
      const next = WEATHERS[(idx + 1) % WEATHERS.length];
      this.setWeather(next.id, announce);
      this.weatherTimer = 38;
      return next;
    },

    setWeather(id, announce) {
      if (!WEATHERS.some((w) => w.id === id)) return;
      if (id !== this.weather) {
        this.prevWeather = this.weather;
        this.weather = id;
        this.wBlend = 0;
      }
      if (id === 'storm') this.thunderCD = MG.rr(1.6, 4.2);
      if (id === 'chrono') this.meteorCD = MG.rr(1.2, 2.6);
      const info = WEATHERS.find((w) => w.id === this.weather);
      const m = MG.World && MG.World.monster;
      if (announce && m && info) {
        const col = id === 'chrono' ? '#c59bff' : id === 'storm' ? '#8fd8ff' : '#ffe066';
        MG.Particles.popup(m.x, m.y, 62, id === 'chrono' ? '时空异象 · 流星火雨!' : `天气变化 · ${info.label}`, col, id === 'chrono');
      }
    },

    _pickNextWeather() {
      const W = MG.World, m = W && W.monster;
      const bio = (W && W.infinite && m && W.biomeAt) ? W.biomeAt(m.x, m.y) : 'metro';
      const isNight = this.nightFactor > 0.55;
      // 按生态区与昼夜智能加权自动流转天气与时空异象
      const bag = ['clear', 'clear', 'rain', 'snow'];
      if (bio === 'desert') bag.push('clear', 'chrono');
      else if (bio === 'sakura') bag.push('clear', 'rain', 'snow');
      else if (bio === 'industrial') bag.push('rain', 'storm');
      else bag.push('storm');
      if (isNight) bag.push('chrono', 'chrono', 'storm');
      else bag.push('chrono');
      let pick = MG.pick(bag);
      if (pick === this.weather) pick = WEATHERS[(WEATHERS.findIndex((w) => w.id === pick) + 1) % WEATHERS.length].id;
      return pick;
    },

    phaseLabel() {
      const h = this.hour;
      if (h >= 5.0 && h < 7.2) return '破晓';
      if (h >= 7.2 && h < 11.2) return '清晨';
      if (h >= 11.2 && h < 16.4) return '正午';
      if (h >= 16.4 && h < 19.2) return '黄昏';
      return '深夜';
    },

    clockText() {
      const hh = Math.floor(this.hour) % 24;
      const mm = Math.floor((this.hour - Math.floor(this.hour)) * 60);
      return (hh < 10 ? '0' + hh : '' + hh) + ':' + (mm < 10 ? '0' + mm : '' + mm);
    },

    hudTimeText() {
      const modePart = this.timeMode === 'auto' ? '自动' : '锁定';
      return `${this.clockText()} ${this.phaseLabel()}·${modePart} [T]`;
    },

    hudWeatherText() {
      const w = WEATHERS.find((x) => x.id === this.weather) || WEATHERS[0];
      return `${w.icon} ${w.label} [Y]`;
    },

    update(dt, playing) {
      if (!this.active) return;
      if (this.timeMode === 'auto') {
        this.hour = (this.hour + dt * this.daySpeed) % 24;
      }
      if (this.wBlend < 1) this.wBlend = Math.min(1, this.wBlend + dt * 0.45);

      // 自动天气轮换
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = MG.rr(30, 44);
        this.setWeather(this._pickNextWeather(), playing);
      }

      // 雷暴天：自动远景闪电与雷鸣
      if (this.weather === 'storm') {
        this.thunderCD -= dt;
        if (this.thunderCD <= 0) {
          this.thunderCD = MG.rr(5.5, 11.5);
          if (MG.Render) {
            MG.Render.flashColor = '#dff0ff';
            MG.Render.flashAlpha = Math.max(MG.Render.flashAlpha || 0, 0.30);
          }
          if (playing && MG.Audio) MG.Audio.play('thunder', 0.85);
        }
      }

      // 雨天略微加速浇灭残余明火
      if ((this.weather === 'rain' || this.weather === 'storm') && MG.World && MG.World.fireZones) {
        for (let i = 0; i < MG.World.fireZones.length; i++) MG.World.fireZones[i].age += dt * 0.35;
      }

      // 时空异象：天际流星划过 + 偶发小型时空陨石坠落街区助战！
      if (this.weather === 'chrono') {
        if (Math.random() < dt * 3.8 && this.meteors.length < 14) {
          this.meteors.push({
            u: Math.random() * 1.15 - 0.05,
            v: -0.08,
            vu: -MG.rr(0.32, 0.55),
            vv: MG.rr(0.55, 0.88),
            len: MG.rr(14, 28),
            col: Math.random() < 0.55 ? '#7ef9ff' : '#ffd86b',
          });
        }
        if (playing) {
          this.meteorCD -= dt;
          if (this.meteorCD <= 0) {
            this.meteorCD = MG.rr(4.2, 6.8);
            this._dropChronoMeteor();
          }
        }
      }
      // 更新屏幕空间流星
      if (this.meteors.length) {
        let w = 0;
        for (let i = 0; i < this.meteors.length; i++) {
          const mt = this.meteors[i];
          mt.u += mt.vu * dt;
          mt.v += mt.vv * dt;
          if (mt.v < 1.15 && mt.u > -0.25) this.meteors[w++] = mt;
        }
        this.meteors.length = w;
      }

      this._recompute();
    },

    _dropChronoMeteor() {
      const W = MG.World, m = W && W.monster;
      if (!W || !m || !MG.blast) return;
      const a = Math.random() * Math.PI * 2;
      const r = MG.rr(58, 145);
      const tx = m.x + Math.cos(a) * r, ty = m.y + Math.sin(a) * r;
      if (W.isWater && W.isWater(tx, ty)) return;
      MG.blast(tx, ty, 34, 95, 'boom', 85);
      if (W.crater) W.crater(tx, ty, 12);
      MG.Particles.add(MG.PT.RING, tx, ty, 0, 0, 0, 0, 0.44, 5, 'rgba(130,242,255,');
      for (let i = 0; i < 14; i++) {
        const sa = Math.random() * Math.PI * 2, sp = MG.rr(24, 78);
        MG.Particles.add(MG.PT.SPARK, tx, ty, 4, Math.cos(sa) * sp, Math.sin(sa) * sp, MG.rr(28, 76), 0.45, 2, i & 1 ? '#7ef9ff' : '#d6a4ff');
      }
      MG.Particles.popup(tx, ty, 24, '时空陨石!', '#b89eff', false);
      if (MG.addRage) MG.addRage(4);
      if (MG.Cam) MG.Cam.addShake(1.3);
      if (MG.Audio) MG.Audio.play('boom', 0.65);
    },

    _recompute() {
      const h = ((this.hour % 24) + 24) % 24;
      let k0 = KEYS[0], k1 = KEYS[KEYS.length - 1];
      for (let i = 0; i < KEYS.length - 1; i++) {
        if (h >= KEYS[i].h && h <= KEYS[i + 1].h) { k0 = KEYS[i]; k1 = KEYS[i + 1]; break; }
      }
      const span = Math.max(0.001, k1.h - k0.h);
      const t = smooth((h - k0.h) / span);

      let bgR = lerp(k0.bg[0], k1.bg[0], t), bgG = lerp(k0.bg[1], k1.bg[1], t), bgB = lerp(k0.bg[2], k1.bg[2], t);
      let mR = lerp(k0.mul[0], k1.mul[0], t), mG = lerp(k0.mul[1], k1.mul[1], t), mB = lerp(k0.mul[2], k1.mul[2], t);
      let ovR = lerp(k0.ov[0], k1.ov[0], t), ovG = lerp(k0.ov[1], k1.ov[1], t), ovB = lerp(k0.ov[2], k1.ov[2], t), ovA = lerp(k0.ov[3], k1.ov[3], t);
      let s1R = lerp(k0.sc1[0], k1.sc1[0], t), s1G = lerp(k0.sc1[1], k1.sc1[1], t), s1B = lerp(k0.sc1[2], k1.sc1[2], t), s1A = lerp(k0.sc1[3], k1.sc1[3], t);
      let s2R = lerp(k0.sc2[0], k1.sc2[0], t), s2G = lerp(k0.sc2[1], k1.sc2[1], t), s2B = lerp(k0.sc2[2], k1.sc2[2], t), s2A = lerp(k0.sc2[3], k1.sc2[3], t);
      let nf = lerp(k0.night, k1.night, t);
      let sdx = lerp(k0.sdx, k1.sdx, t), sdy = lerp(k0.sdy, k1.sdy, t), sa = lerp(k0.sa, k1.sa, t);

      // 叠加天气色调微调（平滑过渡 wBlend）
      const applyW = (wId, wAmt) => {
        if (wAmt <= 0.01) return;
        if (wId === 'rain' || wId === 'storm') {
          const k = (wId === 'storm' ? 0.28 : 0.16) * wAmt;
          mR = lerp(mR, 152, k); mG = lerp(mG, 172, k); mB = lerp(mB, 210, k);
          sa *= (1 - 0.28 * wAmt);
          nf = Math.max(nf, (wId === 'storm' ? 0.42 : 0.22) * wAmt);
        } else if (wId === 'snow') {
          s1R = lerp(s1R, 202, wAmt); s1G = lerp(s1G, 228, wAmt); s1B = lerp(s1B, 255, wAmt);
          s1A = Math.max(s1A, 0.19 * wAmt);
          s2R = lerp(s2R, 185, wAmt); s2G = lerp(s2G, 215, wAmt); s2B = lerp(s2B, 250, wAmt);
          s2A = Math.max(s2A, 0.12 * wAmt);
        } else if (wId === 'chrono') {
          // 时空异象：紫青极光滤镜 + 激活霓虹与地标辉光
          mR = lerp(mR, 165, 0.22 * wAmt); mG = lerp(mG, 142, 0.22 * wAmt); mB = lerp(mB, 228, 0.22 * wAmt);
          s1R = lerp(s1R, 148, wAmt); s1G = lerp(s1G, 72, wAmt); s1B = lerp(s1B, 245, wAmt);
          s1A = Math.max(s1A, 0.18 * wAmt);
          s2R = lerp(s2R, 56, wAmt); s2G = lerp(s2G, 228, wAmt); s2B = lerp(s2B, 248, wAmt);
          s2A = Math.max(s2A, 0.15 * wAmt);
          nf = Math.max(nf, 0.68 * wAmt);
        }
      };
      if (this.wBlend < 1) applyW(this.prevWeather, 1 - this.wBlend);
      applyW(this.weather, this.wBlend);

      this.nightFactor = nf;
      this.sunX = sdx;
      this.sunY = sdy;
      this.bgHex = rgbStr(bgR, bgG, bgB);
      this.shadowCss = `rgba(22, 18, 56, ${sa.toFixed(3)})`;
      this.mulCss = (mR < 252 || mG < 252 || mB < 252) ? rgbStr(mR, mG, mB) : null;
      this.ovCss = ovA > 0.01 ? rgbaStr(ovR, ovG, ovB, ovA) : null;
      this.sc1Css = s1A > 0.01 ? rgbaStr(s1R, s1G, s1B, s1A) : null;
      this.sc2Css = (s2A > 0.01 || s1A > 0.01) ? rgbaStr(s2R, s2G, s2B, s2A) : null;

      if (MG.Render && MG.Render.theme) {
        MG.Render.theme.bg = this.bgHex;
        MG.Render.theme.shadow = this.shadowCss;
      }
      // 同步旧字段供外部脚本感知大致时段
      MG.visualTheme = nf > 0.62 ? 'night' : (h >= 16.5 && h < 19.5) ? 'sunset' : (this.weather === 'snow' ? 'snow' : 'day');
    },

    drawPostTint(ctx, W, H) {
      if (!this.mulCss && !this.ovCss && !this.sc1Css) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.save();
      if (this.mulCss) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = this.mulCss;
        ctx.fillRect(0, 0, W, H);
      }
      if (this.ovCss) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = this.ovCss;
        ctx.fillRect(0, 0, W, H);
      }
      if (this.sc1Css) {
        ctx.globalCompositeOperation = 'screen';
        const grd = ctx.createLinearGradient(0, 0, W, H);
        grd.addColorStop(0, this.sc1Css);
        grd.addColorStop(1, this.sc2Css || 'rgba(0,0,0,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    },

    drawWeatherOverlay(ctx, W, H, inSakura) {
      const t = performance.now() * 0.001;
      const drawKind = (kind, alpha) => {
        if (alpha <= 0.02) return;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = alpha;
        if (kind === 'rain' || kind === 'storm') {
          const cnt = kind === 'storm' ? 96 : 58;
          const len = kind === 'storm' ? 8 : 5;
          ctx.strokeStyle = kind === 'storm' ? 'rgba(185,224,255,0.72)' : 'rgba(170,214,255,0.58)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let i = 0; i < cnt; i++) {
            const rx = ((i * 79.7 - t * (kind === 'storm' ? 145 : 95)) % W + W) % W;
            const ry = ((i * 47.3 + t * (kind === 'storm' ? 310 : 230)) % H + H) % H;
            ctx.moveTo(Math.round(rx), Math.round(ry));
            ctx.lineTo(Math.round(rx - len * 0.45), Math.round(ry + len));
          }
          ctx.stroke();
          // 地面雨滴像素小水花
          ctx.fillStyle = 'rgba(215,240,255,0.68)';
          const spCnt = kind === 'storm' ? 22 : 12;
          for (let i = 0; i < spCnt; i++) {
            const phase = (t * 5.5 + i * 0.37) % 1;
            if (phase < 0.35) {
              const sx = ((i * 131.9 + Math.floor(t * 5.5 + i * 0.37) * 53) % W + W) % W;
              const sy = ((i * 83.1 + Math.floor(t * 5.5 + i * 0.37) * 29) % H + H) % H;
              ctx.fillRect(Math.round(sx) - 1, Math.round(sy), 3, 1);
            }
          }
        } else if (kind === 'snow') {
          for (let i = 0; i < 76; i++) {
            const sx = ((i * 97.3 - t * (16 + (i % 5) * 4) + Math.sin(t * 1.4 + i) * 14) % W + W) % W;
            const sy = ((i * 53.7 + t * (22 + (i % 4) * 6)) % H + H) % H;
            ctx.fillStyle = (i % 3 === 0) ? '#ffffff' : 'rgba(225,242,255,0.84)';
            const sz = (i % 6 === 0) ? 2 : 1;
            ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
          }
        } else if (kind === 'chrono') {
          // 时空异象：逆重力上浮的紫青时空微粒 + 划破天际的像素流星
          for (let i = 0; i < 38; i++) {
            const sx = ((i * 89.3 + Math.sin(t * 1.6 + i) * 16) % W + W) % W;
            const sy = ((i * 67.1 - t * (18 + (i % 4) * 6)) % H + H) % H;
            ctx.fillStyle = (i & 1) ? '#7ef9ff' : '#d39bff';
            ctx.fillRect(Math.round(sx), Math.round(sy), (i % 5 === 0) ? 2 : 1, (i % 5 === 0) ? 2 : 1);
          }
          for (let i = 0; i < this.meteors.length; i++) {
            const mt = this.meteors[i];
            const mx = mt.u * W, my = mt.v * H;
            const dx = -mt.vu * mt.len, dy = -mt.vv * mt.len;
            ctx.strokeStyle = mt.col;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.lineTo(mx + dx, my + dy);
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(Math.round(mx) - 1, Math.round(my) - 1, 2, 2);
          }
        } else if (kind === 'clear' && inSakura) {
          for (let i = 0; i < 28; i++) {
            const sx = ((i * 113.1 - t * (18 + (i % 4) * 4) + Math.sin(t * 2.1 + i) * 18) % W + W) % W;
            const sy = ((i * 61.9 + t * (14 + (i % 3) * 5)) % H + H) % H;
            ctx.fillStyle = (i & 1) ? '#ff9ec7' : '#ffd6e9';
            ctx.fillRect(Math.round(sx), Math.round(sy), 2, 1);
          }
        }
        ctx.restore();
      };
      if (this.wBlend < 1 && this.prevWeather !== this.weather) drawKind(this.prevWeather, 1 - this.wBlend);
      drawKind(this.weather, this.wBlend);
    },
  });
})(window.MG);
