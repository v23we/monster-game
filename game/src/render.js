// render.js — 相机、sprite-stacking 绘制(含逐片旋转/倾倒/伸缩)、静态角度缓存、主题微阴影、无环拓扑深度排序
'use strict';
(function (MG) {
  const CFG = MG.CONFIG;

  // ================= 相机 =================
  const Cam = (MG.Cam = {
    x: 0, y: 0, angle: 0.35, zoom: CFG.zoom, W: 480, H: 270,
    c: 1, s: 0, gx: 0, gy: 1, shake: 0, shx: 0, shy: 0,
    update(dt, tx, ty) {
      const k = 1 - Math.exp(-dt * 4);
      this.x += (tx - this.x) * k; this.y += (ty - this.y) * k;
      this.c = Math.cos(this.angle); this.s = Math.sin(this.angle);
      this.gx = -this.s; this.gy = this.c; // 深度(屏幕向下)在世界中的方向
      this.shake *= Math.exp(-dt * 7);
      if (this.shake < 0.05) this.shake = 0;
      this.shx = (Math.random() * 2 - 1) * this.shake; this.shy = (Math.random() * 2 - 1) * this.shake;
    },
    addShake(a) { this.shake = Math.min(7, this.shake + a); },
    project(x, y, z, o) {
      const Q = CFG.squash, SP = CFG.spacing;
      const dx = x - this.x, dy = y - this.y;
      const rx = dx * this.c + dy * this.s, ry = -dx * this.s + dy * this.c;
      o.sx = this.W * 0.5 + rx + this.shx; o.sy = this.H * 0.5 + ry * Q - z * SP + this.shy; o.d = ry;
      return o;
    },
    toWorld(mx, my) {
      const Q = CFG.squash;
      const rx = mx - this.W * 0.5 - this.shx, ry = (my - this.H * 0.5 - this.shy) / Q;
      return { x: this.x + rx * this.c - ry * this.s, y: this.y + rx * this.s + ry * this.c };
    },
    upVec() { return { x: this.s, y: -this.c }; },
    rightVec() { return { x: this.c, y: this.s }; },
    groundMatrix(ctx) {
      const Q = CFG.squash, c = this.c, s = this.s;
      ctx.setTransform(c, -s * Q, s, c * Q,
        this.W * 0.5 + this.shx - (c * this.x + s * this.y),
        this.H * 0.5 + this.shy - Q * (-s * this.x + c * this.y));
    },
  });

  // ================= sprite stacking 绘制（skill §3 渲染循环） =================
  // off(z, o) 可设置 o.x, o.y（屏幕偏移）与 o.rot（逐片额外偏航角，用于躯干/头部扭转）
  let nextStripId = 1;
  const OFF = { x: 0, y: 0, rot: 0 };

  MG.validateStrip = function (st) {
    if (st._ok) return;
    if (st.canvas.width % st.count !== 0 || st.canvas.width / st.count !== st.w) {
      throw new Error(`Invalid strip dimensions: width=${st.canvas.width}, count=${st.count}, w=${st.w}`);
    }
    st._id = nextStripId++;
    st._ok = true;
  };

  MG.drawStack = function (ctx, st, sx, sy, psi, sink, off, sqOverride, spOverride) {
    if (!st._ok) MG.validateStrip(st);
    const sq = sqOverride ?? CFG.squash, sp = spOverride ?? CFG.spacing;
    const baseC = Math.cos(psi), baseS = Math.sin(psi);
    const w = st.w, h = st.d, ox = -w * 0.5, oy = -h * 0.5, cv = st.canvas, n = st.count;
    sink = sink || 0;
    for (let z = 0; z < n; z++) {
      const zz = z - sink;
      if (zz < 0) continue;
      let ex = sx, ey = sy - zz * sp, c = baseC, s = baseS;
      if (off) {
        OFF.x = 0; OFF.y = 0; OFF.rot = 0;
        off(z, OFF);
        ex += OFF.x; ey += OFF.y;
        if (OFF.rot) { const ang = psi + OFF.rot; c = Math.cos(ang); s = Math.sin(ang); }
      }
      ctx.setTransform(c, sq * s, -s, sq * c, Math.round(ex), Math.round(ey));
      ctx.drawImage(cv, z * w, 0, w, h, ox, oy, w, h);
    }
    R.draws += n;
  };

  // 仅绘制切片条带的子区间 [z0..z1]（用于积木式抽层、上半截砸落、飞出楼层块 FlyingSlab）
  MG.drawStackRange = function (ctx, st, z0, z1, sx, sy, psi, baseZ, off, sqOverride, spOverride) {
    if (!st._ok) MG.validateStrip(st);
    const lo = Math.max(0, z0 | 0), hi = Math.min(st.count - 1, z1 | 0);
    if (lo > hi) return;
    const sq = sqOverride ?? CFG.squash, sp = spOverride ?? CFG.spacing;
    const baseC = Math.cos(psi), baseS = Math.sin(psi);
    const w = st.w, h = st.d, ox = -w * 0.5, oy = -h * 0.5, cv = st.canvas;
    const bz = baseZ || 0;
    for (let z = lo; z <= hi; z++) {
      const k = z - lo;
      let ex = sx, ey = sy - (bz + k) * sp, c = baseC, s = baseS;
      if (off) {
        OFF.x = 0; OFF.y = 0; OFF.rot = 0;
        off(z, OFF, k);
        ex += OFF.x; ey += OFF.y;
        if (OFF.rot) { const ang = psi + OFF.rot; c = Math.cos(ang); s = Math.sin(ang); }
      }
      ctx.setTransform(c, sq * s, -s, sq * c, Math.round(ex), Math.round(ey));
      ctx.drawImage(cv, z * w, 0, w, h, ox, oy, w, h);
    }
    R.draws += hi - lo + 1;
  };

  // 真 3D 刚体倾倒绘制：绕地面前缘铰链轴刚体旋转 theta（0°→90°），
  // 自动翻转背向相机时的绘制顺序、防止侧视角截面塌缩消失，并用半步超采样彻底消除斜向缝隙与“卡片切片感”。
  MG.drawStackTilted = function (ctx, st, sx, sy, psi, leanX, leanY, theta, hingeR, z0, z1, zList, crushMul) {
    if (!st._ok) MG.validateStrip(st);
    const Q = CFG.squash, SP = CFG.spacing;
    const crush = crushMul == null ? 1 : crushMul;
    const SPc = SP * crush;
    const cCam = Cam.c, sCam = Cam.s;
    const px = leanX * cCam + leanY * sCam;
    const py = -leanX * sCam + leanY * cCam;
    const hx = -py, hy = px, hsy = hy * Q;
    const ct = Math.cos(theta), sinT = Math.sin(theta);

    let psx = ct * px;
    let psy = ct * py * Q + sinT * SPc;
    const kx = sinT * px;
    const ky = sinT * py * Q - ct * SPc;

    // 视图点积 = 切片法线与相机视线点积：负值表示底面朝向相机，需翻转绘制顺序
    const dotView = ct * Q + sinT * py * SPc;
    const rev = dotView < 0;
    const hsLen = Math.hypot(hx, hsy) || 1;
    const minDim = Math.max(8, Math.min(st.w, st.d));
    const minDot = Math.max(0.085, 2.2 / minDim) * hsLen;
    if (Math.abs(dotView) < minDot) {
      const targetDot = (dotView >= 0 ? 1 : -1) * minDot;
      const delta = targetDot - dotView;
      const hs2 = hsLen * hsLen;
      psx += delta * (hsy / hs2);
      psy += delta * (-hx / hs2);
    }

    const c0 = Math.cos(psi), s0 = Math.sin(psi);
    const up = c0 * px + s0 * py, uh = -c0 * py + s0 * px;
    const vp = -s0 * px + c0 * py, vh = s0 * py + c0 * px;
    const ma = up * psx + uh * hx;
    const mb = up * psy + uh * hsy;
    const mc = vp * psx + vh * hx;
    const md = vp * psy + vh * hsy;

    const hr = hingeR || 0;
    const dP = hr * (1 - ct);
    const dZ = hr * sinT * crush;
    const bx = sx + dP * px;
    const by = sy + dP * py * Q - dZ * SP;

    const w = st.w, h = st.d, ox = -w * 0.5, oy = -h * 0.5, cv = st.canvas;
    const lo = Math.max(0, z0 | 0);
    const hi = Math.min(st.count - 1, z1 == null ? st.count - 1 : (z1 | 0));
    const n = zList ? zList.length : (hi - lo + 1);
    if (n <= 0) return;

    const stepLen = Math.hypot(kx, ky);
    const sub = (sinT > 0.05 && stepLen > 0.65) ? 2 : 1;

    if (!rev) {
      for (let i = 0; i < n; i++) {
        const z = zList ? zList[i] : (lo + i);
        const sxz = z * w;
        ctx.setTransform(ma, mb, mc, md, bx + i * kx, by + i * ky);
        ctx.drawImage(cv, sxz, 0, w, h, ox, oy, w, h);
        if (sub === 2) {
          ctx.setTransform(ma, mb, mc, md, bx + (i + 0.5) * kx, by + (i + 0.5) * ky);
          ctx.drawImage(cv, sxz, 0, w, h, ox, oy, w, h);
        }
      }
    } else {
      for (let i = n - 1; i >= 0; i--) {
        const z = zList ? zList[i] : (lo + i);
        const sxz = z * w;
        if (sub === 2) {
          ctx.setTransform(ma, mb, mc, md, bx + (i + 0.5) * kx, by + (i + 0.5) * ky);
          ctx.drawImage(cv, sxz, 0, w, h, ox, oy, w, h);
        }
        ctx.setTransform(ma, mb, mc, md, bx + i * kx, by + i * ky);
        ctx.drawImage(cv, sxz, 0, w, h, ox, oy, w, h);
      }
      // 朝背向相机倾倒时，为外露的建筑底部地基截面叠加暗色混凝土地基阴影，更有实体厚重感
      if (R.outCv && R.outCtx && -dotView > 0.08) {
        const zBase = zList ? zList[0] : lo;
        const oc = R.outCtx;
        if (R.outCv.width < w || R.outCv.height < h) {
          R.outCv.width = Math.max(R.outCv.width, w);
          R.outCv.height = Math.max(R.outCv.height, h);
        }
        oc.setTransform(1, 0, 0, 1, 0, 0);
        oc.globalCompositeOperation = 'source-over';
        oc.clearRect(0, 0, w, h);
        oc.drawImage(cv, zBase * w, 0, w, h, 0, 0, w, h);
        oc.globalCompositeOperation = 'source-in';
        oc.fillStyle = '#2a2636';
        oc.fillRect(0, 0, w, h);
        oc.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.globalAlpha = Math.min(0.55, (-dotView) * 0.65 + 0.12);
        ctx.setTransform(ma, mb, mc, md, bx, by);
        ctx.drawImage(R.outCv, 0, 0, w, h, ox, oy, w, h);
        ctx.restore();
      }
    }
    R.draws += n * sub;
  };

  // ================= 静态堆缓存（skill：Bake static stacks） =================
  const cache = new Map();
  let lastCamAng = NaN, lastSq = NaN, lastSp = NaN, lastToonOut = null;
  let steadyFrames = 0;
  const MAX_CACHE = 220;

  // 在 1x 离屏画布中对已绘制好的 src 整体描 1px 实线外框（skill §3: outline once, never per slice）
  function stampOutline(dst, outCv, outCtx, src, w, h, dx, dy, color) {
    if (outCv.width < w || outCv.height < h) {
      outCv.width = Math.max(outCv.width, w);
      outCv.height = Math.max(outCv.height, h);
    }
    outCtx.setTransform(1, 0, 0, 1, 0, 0);
    outCtx.globalCompositeOperation = 'source-over';
    outCtx.clearRect(0, 0, w, h);
    outCtx.drawImage(src, 0, 0, w, h, 0, 0, w, h);
    outCtx.globalCompositeOperation = 'source-in';
    outCtx.fillStyle = color;
    outCtx.fillRect(0, 0, w, h);
    outCtx.globalCompositeOperation = 'source-over';
    dst.setTransform(1, 0, 0, 1, 0, 0);
    dst.drawImage(outCv, 0, 0, w, h, dx - 1, dy, w, h);
    dst.drawImage(outCv, 0, 0, w, h, dx + 1, dy, w, h);
    dst.drawImage(outCv, 0, 0, w, h, dx, dy - 1, w, h);
    dst.drawImage(outCv, 0, 0, w, h, dx, dy + 1, w, h);
    dst.drawImage(src, 0, 0, w, h, dx, dy, w, h);
  }

  // ================= 渲染器 =================
  const R = (MG.Render = {
    draws: 0, items: [],
    // 可定制主题（主游戏默认暗紫都市；调试页切换为白底微阴影）
    theme: {
      bg: '#2d3550',
      shadow: 'rgba(30, 20, 70, 0.3)',
      softShadow: null,         // 若设置，先画一层偏移柔和扩散微阴影
      showShadow: true,
      outline: '#1a2416',       // 默认方块绿龙深墨绿外轮廓
      showOutline: true,
      toonOutline: '#1e2538',   // 三渲二卡通建筑实线外轮廓
      showToonOutline: true,
      silhouetteAlpha: 0.28,
      onGround: null,           // (ctx) 地面后、阴影前回调
      onOverlay: null,          // (ctx) 粒子后、屏幕空间调试叠加回调
    },
    init(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.monCv = document.createElement('canvas'); this.monCv.width = 160; this.monCv.height = 240;
      this.monCtx = this.monCv.getContext('2d');
      this.outCv = document.createElement('canvas'); this.outCv.width = 160; this.outCv.height = 240;
      this.outCtx = this.outCv.getContext('2d');
      this.fxCv = document.createElement('canvas'); this.fxCv.width = 160; this.fxCv.height = 280;
      this.fxCtx = this.fxCv.getContext('2d');
      // OVERDRIVE 1× 像素残影缓冲池（5 帧环形复用，零 GC）
      this.ghostPool = [];
      this.ghostCursor = 0;
      this._ghostToneIdx = 0;
      this._lastFrameMs = performance.now();
      this.chromaT = 0;
      for (let i = 0; i < 5; i++) {
        const cv = document.createElement('canvas'); cv.width = 160; cv.height = 240;
        this.ghostPool.push({ cv, ctx: cv.getContext('2d'), wx: 0, wy: 0, wz: 0, ox: 80, oy: 194, age: 0, life: 0.22, active: false });
      }
      this.resize();
      window.addEventListener('resize', () => this.resize());
    },
    clearGhosts() {
      if (!this.ghostPool) return;
      for (let i = 0; i < this.ghostPool.length; i++) this.ghostPool[i].active = false;
    },
    pushGhost(m) {
      if (!this.ghostPool || !this.monCv || !m) return;
      const g = this.ghostPool[this.ghostCursor];
      this.ghostCursor = (this.ghostCursor + 1) % this.ghostPool.length;
      const gc = g.ctx, CW = this.monCv.width, CH = this.monCv.height;
      gc.setTransform(1, 0, 0, 1, 0, 0);
      gc.globalCompositeOperation = 'source-over';
      gc.clearRect(0, 0, CW, CH);
      gc.imageSmoothingEnabled = false;
      gc.drawImage(this.monCv, 0, 0);
      gc.globalCompositeOperation = 'source-in';
      this._ghostToneIdx = (this._ghostToneIdx + 1) & 1;
      gc.fillStyle = this._ghostToneIdx ? '#ff5d26' : '#ffbe3d';
      gc.fillRect(0, 0, CW, CH);
      gc.globalCompositeOperation = 'source-over';
      g.wx = m.x; g.wy = m.y; g.wz = m.z || 0;
      g.ox = CW * 0.5; g.oy = CH - 46;
      g.age = 0; g.life = 0.21; g.active = true;
    },
    clearCache() { cache.clear(); steadyFrames = 0; },
    cacheSize() { return cache.size; },
    resize() {
      const z = Cam.zoom;
      Cam.W = Math.ceil(window.innerWidth / z); Cam.H = Math.ceil(window.innerHeight / z);
      this.canvas.width = Cam.W; this.canvas.height = Cam.H;
      this.canvas.style.width = Cam.W * z + 'px'; this.canvas.style.height = Cam.H * z + 'px';
      this.ctx.imageSmoothingEnabled = false;
    },
    setZoom(z) {
      z = MG.clamp(z, CFG.zoomMin, CFG.zoomMax);
      if (z !== Cam.zoom) { Cam.zoom = z; this.resize(); }
    },

    // 实时绘制带 1px 实线外轮廓的切片堆（用于三渲二卡通建筑旋转/震动/倒塌）
    drawOutlinedStack(ctx, st, sx, sy, psi, sink, off, color) {
      if (!st._ok) MG.validateStrip(st);
      const Q = CFG.squash, SP = CFG.spacing;
      const pad = off ? 24 : 4;
      const halfW = Math.ceil((Math.abs(Math.cos(psi)) * st.w + Math.abs(Math.sin(psi)) * st.d) * 0.5) + pad;
      const halfH = Math.ceil((Math.abs(Math.sin(psi)) * st.w + Math.abs(Math.cos(psi)) * st.d) * 0.5 * Q) + pad;
      const topH = Math.ceil(Math.max(1, st.count - (sink || 0)) * SP) + halfH;
      const bw = halfW * 2, bh = topH + halfH;
      if (this.fxCv.width < bw || this.fxCv.height < bh) {
        this.fxCv.width = Math.max(this.fxCv.width, bw);
        this.fxCv.height = Math.max(this.fxCv.height, bh);
      }
      const fc = this.fxCtx;
      fc.setTransform(1, 0, 0, 1, 0, 0);
      fc.clearRect(0, 0, bw, bh);
      fc.imageSmoothingEnabled = false;
      MG.drawStack(fc, st, halfW, topH, psi, sink, off);
      stampOutline(ctx, this.outCv, this.outCtx, this.fxCv, bw, bh, Math.round(sx - halfW), Math.round(sy - topH), color || this.theme.toonOutline);
    },

    drawStatic(ctx, st, sx, sy, psi) {
      if (!st._ok) MG.validateStrip(st);
      const useToon = !!(st.toonOutline && this.theme.showToonOutline);
      if (steadyFrames < 2) {
        if (useToon) this.drawOutlinedStack(ctx, st, sx, sy, psi, 0, null, this.theme.toonOutline);
        else MG.drawStack(ctx, st, sx, sy, psi, 0, null);
        return;
      }
      const key = st._id + ':' + Math.round(MG.wrap(psi) * 200) + (useToon ? ':t' : '');
      let entry = cache.get(key);
      if (!entry) {
        if (cache.size >= MAX_CACHE) {
          if (useToon) this.drawOutlinedStack(ctx, st, sx, sy, psi, 0, null, this.theme.toonOutline);
          else MG.drawStack(ctx, st, sx, sy, psi, 0, null);
          return;
        }
        const Q = CFG.squash, SP = CFG.spacing;
        const pad = useToon ? 3 : 2;
        const halfW = Math.ceil((Math.abs(Math.cos(psi)) * st.w + Math.abs(Math.sin(psi)) * st.d) * 0.5) + pad;
        const halfH = Math.ceil((Math.abs(Math.sin(psi)) * st.w + Math.abs(Math.cos(psi)) * st.d) * 0.5 * Q) + pad;
        const topH = Math.ceil((st.count - 1) * SP) + halfH;
        const bw = halfW * 2, bh = topH + halfH;
        const cv = document.createElement('canvas');
        cv.width = bw; cv.height = bh;
        const bctx = cv.getContext('2d');
        bctx.imageSmoothingEnabled = false;
        if (useToon) {
          if (this.fxCv.width < bw || this.fxCv.height < bh) {
            this.fxCv.width = Math.max(this.fxCv.width, bw);
            this.fxCv.height = Math.max(this.fxCv.height, bh);
          }
          this.fxCtx.setTransform(1, 0, 0, 1, 0, 0);
          this.fxCtx.clearRect(0, 0, bw, bh);
          this.fxCtx.imageSmoothingEnabled = false;
          MG.drawStack(this.fxCtx, st, halfW, topH, psi, 0, null);
          stampOutline(bctx, this.outCv, this.outCtx, this.fxCv, bw, bh, 0, 0, this.theme.toonOutline);
        } else {
          MG.drawStack(bctx, st, halfW, topH, psi, 0, null);
        }
        entry = { cv, ox: halfW, oy: topH };
        cache.set(key, entry);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(entry.cv, Math.round(sx - entry.ox), Math.round(sy - entry.oy));
      this.draws += 1;
    },

    collect() {
      const W = MG.World, items = this.items, tmp = { sx: 0, sy: 0, d: 0 };
      const sp = CFG.spacing;
      items.length = 0;
      const add = (e) => {
        Cam.project(e.x, e.y, 0, tmp);
        const r = e.rad, hg = (e.hgt + (e.z || 0)) * Math.max(1, sp);
        if (tmp.sx + r < -4 || tmp.sx - r > Cam.W + 4 || tmp.sy - hg - r > Cam.H || tmp.sy + r < -4) return;
        e._sx = tmp.sx; e._sy = tmp.sy; e._d = tmp.d;
        if (e.box && e.state !== 'rubble') {
          e._x0 = e.x - e.hx; e._x1 = e.x + e.hx;
          e._y0 = e.y - e.hy; e._y1 = e.y + e.hy;
          if (e.state === 'collapsing' && e.tipOver) {
            const reach = (e.tipBaseH || e.hgt) * Math.sin(e.tipTheta || 0) * 0.45;
            const lx = (e.leanX || 0) * reach, ly = (e.leanY || 0) * reach;
            if (lx > 0) e._x1 += lx; else e._x0 += lx;
            if (ly > 0) e._y1 += ly; else e._y0 += ly;
            e._d = tmp.d + (-lx * Cam.s + ly * Cam.c) * 0.65;
          }
          const sw = Math.abs(Cam.c) * (e._x1 - e._x0) * 0.5 + Math.abs(Cam.s) * (e._y1 - e._y0) * 0.5 + 2;
          e._l = tmp.sx - sw; e._r = tmp.sx + sw;
        } else if (e.isCar) {
          const fc = Math.abs(Math.cos(e.heading)), fs = Math.abs(Math.sin(e.heading));
          const chx = (fs * e.tpl.w + fc * e.tpl.d) * 0.44;
          const chy = (fc * e.tpl.w + fs * e.tpl.d) * 0.44;
          e._x0 = e.x - chx; e._x1 = e.x + chx;
          e._y0 = e.y - chy; e._y1 = e.y + chy;
          e._l = tmp.sx - r; e._r = tmp.sx + r;
        } else {
          const cr = e.colR ? e.colR * 0.85 : Math.max(1, e.rad * 0.45);
          e._x0 = e.x - cr; e._x1 = e.x + cr;
          e._y0 = e.y - cr; e._y1 = e.y + cr;
          e._l = tmp.sx - r; e._r = tmp.sx + r;
        }
        items.push(e);
      };
      if (W.infinite) {
        const vr = Math.hypot(Cam.W * 0.5, (Cam.H / CFG.squash) * 0.5) + 120;
        W.forEachVisibleChunk(Cam.x - vr, Cam.y - vr, Cam.x + vr, Cam.y + vr, (ch) => {
          for (let i = 0; i < ch.buildings.length; i++) add(ch.buildings[i]);
          for (let i = 0; i < ch.props.length; i++) if (!ch.props[i].gone) add(ch.props[i]);
        });
      } else {
        for (const b of W.buildings) add(b);
        for (const p of W.props) if (!p.gone) add(p);
      }
      if (W.slabs) for (let i = 0; i < W.slabs.length; i++) if (!W.slabs[i].gone) add(W.slabs[i]);
      for (const c of W.cars) if (!c.gone) add(c);
      for (const p of W.peds) if (!p.dead) add(p);
      if (MG.Campaign) MG.Campaign.collectEntities(add);
      if (W.monster) add(W.monster);
      topoSort(items);
    },

    frame() {
      const ctx = this.ctx, W = MG.World, th = this.theme;
      const nowMs = performance.now();
      const fdt = MG.clamp((nowMs - (this._lastFrameMs || nowMs)) * 0.001, 0.001, 0.06);
      this._lastFrameMs = nowMs;
      if (this.ghostPool) {
        for (let i = 0; i < this.ghostPool.length; i++) {
          const g = this.ghostPool[i];
          if (g.active) {
            g.age += fdt;
            if (g.age >= g.life) g.active = false;
          }
        }
      }
      this.draws = 0;
      if (Math.abs(Cam.angle - lastCamAng) > 1e-5 || CFG.squash !== lastSq || CFG.spacing !== lastSp || th.showToonOutline !== lastToonOut) {
        if (cache.size) cache.clear();
        steadyFrames = 0;
        lastCamAng = Cam.angle; lastSq = CFG.squash; lastSp = CFG.spacing; lastToonOut = th.showToonOutline;
      } else {
        steadyFrames++;
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = th.bg;
      ctx.fillRect(0, 0, Cam.W, Cam.H);
      if (!W.infinite && !W.ground) return;
      this.collect();

      // 地面（无限分块模式仅绘制视野内 Chunk，按行列有序绘制 + 641×641 1px 边缘覆盖消缝）
      Cam.groundMatrix(ctx);
      if (W.infinite) {
        const vr = Math.hypot(Cam.W * 0.5, (Cam.H / CFG.squash) * 0.5) + 48;
        W.forEachVisibleChunk(Cam.x - vr, Cam.y - vr, Cam.x + vr, Cam.y + vr, (ch) => {
          if (ch.ground) { ctx.drawImage(ch.ground, ch.ox, ch.oy); this.draws++; }
        });
      } else {
        ctx.drawImage(W.ground, 0, 0);
      }
      if (th.onGround) { Cam.groundMatrix(ctx); th.onGround(ctx); }
      // 地面像素方格裂坑、甩尾地面火环与剧情地面战术光环（绘制在地面之上、实体阴影之下）
      if ((W.fissures && W.fissures.length) || (W.fireZones && W.fireZones.length) || (MG.Campaign && MG.Campaign.active)) {
        Cam.groundMatrix(ctx);
        if (W.fissures) for (let i = 0; i < W.fissures.length; i++) W.fissures[i].drawGround(ctx);
        if (W.fireZones) for (let i = 0; i < W.fireZones.length; i++) W.fireZones[i].drawGround(ctx);
        if (MG.Campaign && MG.Campaign.active) MG.Campaign.drawGroundEffects(ctx);
      }

      // 阴影：单路径合并填充不叠暗；白底调试模式额外叠加柔和扩散微阴影
      if (th.showShadow) {
        Cam.groundMatrix(ctx);
        if (th.softShadow) {
          ctx.save();
          ctx.translate(1.8, 2.2);
          ctx.fillStyle = th.softShadow;
          ctx.beginPath();
          for (const e of this.items) e.shadow && e.shadow(ctx);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = th.shadow;
        ctx.beginPath();
        for (const e of this.items) e.shadow && e.shadow(ctx);
        ctx.fill();
      }

      // 物体：无环拓扑排序后整堆绘制
      const m = W.monster;
      if (m) m._drawn = false;
      for (const e of this.items) if (!e.campaignAircraft) e.draw(ctx);

      // 怪兽被高楼遮挡时的半透明剪影
      if (m && m._drawn && th.silhouetteAlpha > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = th.silhouetteAlpha;
        ctx.drawImage(this.monCv, m._bx, m._by);
        ctx.globalAlpha = 1;
      }

      // 天气时空昼夜系统后处理（若 MG.Sky 激活则走平滑 24h 光照+动态天气；否则兼容旧版离散主题）
      const sky = MG.Sky && MG.Sky.active ? MG.Sky : null;
      const mode = MG.visualTheme || 'day';
      if (sky) {
        sky.drawPostTint(ctx, Cam.W, Cam.H);
      } else if (mode === 'sunset') {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = '#ffc99e';
        ctx.fillRect(0, 0, Cam.W, Cam.H);
        ctx.globalCompositeOperation = 'screen';
        const grd = ctx.createLinearGradient(0, 0, Cam.W, Cam.H);
        grd.addColorStop(0, 'rgba(255, 142, 66, 0.22)');
        grd.addColorStop(1, 'rgba(130, 48, 128, 0.14)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, Cam.W, Cam.H);
        ctx.restore();
      } else if (mode === 'night') {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = '#485a94';
        ctx.fillRect(0, 0, Cam.W, Cam.H);
        ctx.fillStyle = 'rgba(22, 26, 62, 0.25)';
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillRect(0, 0, Cam.W, Cam.H);
        ctx.restore();
      } else if (mode === 'snow') {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = 'rgba(198, 224, 255, 0.22)';
        ctx.fillRect(0, 0, Cam.W, Cam.H);
        ctx.restore();
      }

      // 超级原子吐息光束 & UFO 牵引光束/切割死光/防空曳光
      if (m && m.atomicT > 0) this.drawAtomicBeam(ctx, m);
      if (MG.Campaign && MG.Campaign.active) MG.Campaign.drawAirEffects(ctx);

      MG.Particles.draw(ctx);

      // 霓虹夜景自发光辉光（黄昏渐亮→深夜全亮→破晓渐隐）
      const nightAmt = sky ? sky.nightFactor : (mode === 'night' ? 1 : 0);
      if (nightAmt > 0.05) this.drawNightGlows(ctx, nightAmt);

      // 动态天气（雨/雷暴/飘雪/时空流星/樱花花瓣）
      const inSakura = !!(W.infinite && m && W.biomeAt && W.biomeAt(m.x, m.y) === 'sakura');
      if (sky) {
        sky.drawWeatherOverlay(ctx, Cam.W, Cam.H, inSakura);
      } else if (mode === 'snow') {
        this.drawWeather(ctx, 'snow');
      } else if (inSakura && mode !== 'night') {
        this.drawWeather(ctx, 'sakura');
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (th.onOverlay) th.onOverlay(ctx);

      MG.Campaign?.drawBrief(ctx, nowMs);

      // OVERDRIVE 激活瞬间短暂色差冲击（0.42s 轻微像素偏移脉冲）
      if (this.chromaT > 0) {
        const u = MG.clamp(this.chromaT / 0.42, 0, 1);
        this.chromaT = Math.max(0, this.chromaT - fdt);
        const shift = Math.max(1, Math.round(2.5 * u));
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.17 * u;
        ctx.drawImage(this.canvas, -shift, 0);
        ctx.drawImage(this.canvas, shift, 1);
        ctx.restore();
      }

      // OVERDRIVE 屏幕四周边缘能量脉动（不遮挡中央战场，最后 5 秒脉动提速！）
      if (MG.overdriveActive && MG.OVERDRIVE && MG.OVERDRIVE.enabled) {
        this.drawOverdriveEdge(ctx, nowMs);
      }

      if (this.flashAlpha > 0.005) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = this.flashColor || '#fff4b8';
        ctx.globalAlpha = this.flashAlpha;
        ctx.fillRect(0, 0, Cam.W, Cam.H);
        ctx.globalAlpha = 1;
        this.flashAlpha = Math.max(0, this.flashAlpha - 0.08);
      }
    },

    drawOverdriveEdge(ctx, nowMs) {
      const W = Cam.W, H = Cam.H;
      const G = MG.Game;
      const last5 = !!(G && G.timed && G.timeLeft > 0 && G.timeLeft <= 5.05);
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * (last5 ? 0.018 : 0.0085));
      const a0 = (last5 ? 0.24 : 0.15) + pulse * (last5 ? 0.16 : 0.10);
      const band = Math.max(16, Math.round(Math.min(W, H) * 0.085));
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const cEdge = `rgba(255, 68, 24, ${a0.toFixed(3)})`;
      const cZero = 'rgba(255, 68, 24, 0)';
      let grd = ctx.createLinearGradient(0, 0, 0, band);
      grd.addColorStop(0, cEdge); grd.addColorStop(1, cZero);
      ctx.fillStyle = grd; ctx.fillRect(0, 0, W, band);
      grd = ctx.createLinearGradient(0, H, 0, H - band);
      grd.addColorStop(0, cEdge); grd.addColorStop(1, cZero);
      ctx.fillStyle = grd; ctx.fillRect(0, H - band, W, band);
      grd = ctx.createLinearGradient(0, 0, band, 0);
      grd.addColorStop(0, cEdge); grd.addColorStop(1, cZero);
      ctx.fillStyle = grd; ctx.fillRect(0, 0, band, H);
      grd = ctx.createLinearGradient(W, 0, W - band, 0);
      grd.addColorStop(0, cEdge); grd.addColorStop(1, cZero);
      ctx.fillStyle = grd; ctx.fillRect(W - band, 0, band, H);
      // 四角像素街机能量刻度条
      ctx.fillStyle = `rgba(255, 212, 84, ${(0.35 + pulse * 0.35).toFixed(2)})`;
      const cl = 10;
      ctx.fillRect(2, 2, cl, 2); ctx.fillRect(2, 2, 2, cl);
      ctx.fillRect(W - 2 - cl, 2, cl, 2); ctx.fillRect(W - 4, 2, 2, cl);
      ctx.fillRect(2, H - 4, cl, 2); ctx.fillRect(2, H - 2 - cl, 2, cl);
      ctx.fillRect(W - 2 - cl, H - 4, cl, 2); ctx.fillRect(W - 4, H - 2 - cl, 2, cl);
      ctx.restore();
    },

    _glowSpr(col) {
      if (!this._glows) this._glows = {};
      let gcv = this._glows[col];
      if (gcv) return gcv;
      gcv = document.createElement('canvas'); gcv.width = gcv.height = 32;
      const g = gcv.getContext('2d');
      const m = col.match(/([\d.]+)\)$/);
      const a0 = m ? parseFloat(m[1]) : 0.4;
      const setA = (v) => col.replace(/[\d.]+\)$/, v.toFixed(3) + ')');
      const grd = g.createRadialGradient(16, 16, 0.5, 16, 16, 16);
      grd.addColorStop(0, setA(a0));
      grd.addColorStop(0.32, setA(a0 * 0.36));
      grd.addColorStop(0.68, setA(a0 * 0.08));
      grd.addColorStop(1, setA(0));
      g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
      this._glows[col] = gcv;
      return gcv;
    },

    drawNightGlows(ctx, alphaMul) {
      const items = this.items, t = performance.now() * 0.006;
      const gLamp = this._glowSpr('rgba(255,190,78,0.34)');
      const gWarm = this._glowSpr('rgba(255,196,86,0.46)');
      const gFire = this._glowSpr('rgba(255,112,32,0.68)');
      const gCyan = this._glowSpr('rgba(72,232,255,0.44)');
      const gCyanHi = this._glowSpr('rgba(96,245,255,0.72)');
      const gRed = this._glowSpr('rgba(255,62,82,0.52)');
      const gPink = this._glowSpr('rgba(255,95,195,0.38)');
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = MG.clamp(alphaMul == null ? 1 : alphaMul, 0, 1);
      const stamp = (spr, x, y, r) => ctx.drawImage(spr, Math.round(x - r), Math.round(y - r), Math.round(r * 2), Math.round(r * 2));
      for (let i = 0; i < items.length; i++) {
        const e = items[i];
        if (e.kind === 'lamp' && !e.gone) {
          stamp(gLamp, e._sx, e._sy - 13, 11);
          ctx.fillStyle = 'rgba(255,238,168,0.75)';
          ctx.fillRect(Math.round(e._sx) - 1, Math.round(e._sy - 13) - 1, 2, 2);
        } else if (e.box && e.state === 'ok') {
          const bid = (Math.round(e.x) * 7 + Math.round(e.y) * 13) & 255;
          if (e.burning > 0) stamp(gFire, e._sx, e._sy - e.hgt * 0.5, 24 + Math.sin(t + bid) * 3.5);
          if (e.tpl.landmark) {
            const k = e.tpl.kind;
            if (k === 'liberty') stamp(gWarm, e._sx + 6, e._sy - 92, 18 + Math.sin(t * 1.6) * 2.5);
            else if (k === 'bigben') stamp(gWarm, e._sx, e._sy - 66, 20);
            else if (k === 'eiffel') { stamp(gWarm, e._sx, e._sy - 32, 20); stamp(gWarm, e._sx, e._sy - 102, 15); }
            else if (k === 'tvTower') { stamp(gCyan, e._sx, e._sy - 64, 24); stamp(gRed, e._sx, e._sy - 112, 13); }
            else if (k === 'pagoda') stamp(gWarm, e._sx, e._sy - 40, 20);
            else if (k === 'opera') stamp(gWarm, e._sx, e._sy - 18, 22);
            else if (k === 'pyramid') stamp(gWarm, e._sx, e._sy - 52, 18);
            else if (k === 'stadium') stamp(gCyan, e._sx, e._sy - 26, 28);
            else if (k === 'pisa') stamp(gWarm, e._sx, e._sy - 44, 18);
          } else if (e.tpl.explosive) {
            stamp(e.tpl.kind === 'oilTank' ? gRed : gWarm, e._sx, e._sy - 11, 16);
          } else if (e.tpl.h >= 72 && (bid % 3 === 0)) {
            stamp((bid & 1) ? gCyan : gPink, e._sx, e._sy - e.hgt * 0.58, 17);
          }
        } else if (e.isCar && !e.gone && e.state !== 'wreck' && e.state !== 'flat') {
          if (e.tpl.kind === 'police') stamp(((Math.floor(t * 2.4) + Math.round(e.x)) & 1) ? gRed : gCyan, e._sx, e._sy - 6, 12);
          else if (e.tpl.kind === 'tanker') stamp(gRed, e._sx, e._sy - 8, 12);
          else if (!e.parked) {
            const psi = e.turn - Cam.angle;
            const hx = e._sx - Math.sin(psi) * 7, hy = e._sy + Math.cos(psi) * CFG.squash * 7 - 2;
            stamp(gLamp, hx, hy, 7);
          }
        } else if (!e.isCar && !e.box && e.onFire > 0) {
          stamp(gFire, e._sx, e._sy - 8, 10);
        }
      }
      // 甩尾地面火环夜景微光
      const FZ = MG.World.fireZones;
      if (FZ && FZ.length) {
        const ft = { sx: 0, sy: 0, d: 0 };
        for (let i = 0; i < FZ.length; i++) {
          const z = FZ[i];
          const fade = Math.min(1, (z.life - z.age) * 1.2);
          if (fade <= 0) continue;
          for (let k = 0; k < z.pts.length; k += 3) {
            Cam.project(z.pts[k].x, z.pts[k].y, 2, ft);
            stamp(gFire, ft.sx, ft.sy, 16 * fade);
          }
        }
      }
      // 火焰粒子微光（抽样保 60fps）
      const P = MG.Particles.list, tmp = { sx: 0, sy: 0, d: 0 };
      for (let i = 0; i < P.length; i += 4) {
        const p = P[i];
        if (p.type !== MG.PT.FIRE && p.type !== MG.PT.FLAME) continue;
        Cam.project(p.x, p.y, p.z, tmp);
        stamp(gFire, tmp.sx, tmp.sy, 9 + p.size * 1.2);
      }
      const m = MG.World.monster;
      if (m && m.atomicT > 0) {
        const port = m.mouthPose();
        Cam.project(port.x, port.y, port.z, tmp);
        stamp(gCyanHi, tmp.sx, tmp.sy, 32);
      }
      ctx.restore();
    },

    drawWeather(ctx, kind) {
      const t = performance.now() * 0.001, W = Cam.W, H = Cam.H;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (kind === 'snow') {
        for (let i = 0; i < 72; i++) {
          const sx = ((i * 97.3 - t * (16 + (i % 5) * 4) + Math.sin(t * 1.4 + i) * 14) % W + W) % W;
          const sy = ((i * 53.7 + t * (22 + (i % 4) * 6)) % H + H) % H;
          ctx.fillStyle = (i % 3 === 0) ? '#ffffff' : 'rgba(225,242,255,0.82)';
          const sz = (i % 6 === 0) ? 2 : 1;
          ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
        }
      } else {
        for (let i = 0; i < 28; i++) {
          const sx = ((i * 113.1 - t * (18 + (i % 4) * 4) + Math.sin(t * 2.1 + i) * 18) % W + W) % W;
          const sy = ((i * 61.9 + t * (14 + (i % 3) * 5)) % H + H) % H;
          ctx.fillStyle = (i & 1) ? '#ff9ec7' : '#ffd6e9';
          ctx.fillRect(Math.round(sx), Math.round(sy), 2, 1);
        }
      }
    },

    drawAtomicBeam(ctx, m) {
      const b = m.atomicBeam;
      if (!b) return;
      const p0 = Cam.project(b.x0, b.y0, b.z0, {});
      const p1 = Cam.project(b.x1, b.y1, 4, {});
      const t = performance.now() * 0.03;
      const pulse = 1 + Math.sin(t) * 0.18;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.lineCap = 'round';
      ctx.globalCompositeOperation = 'lighter';
      // 外层电蓝辉光
      ctx.strokeStyle = 'rgba(38, 165, 255, 0.52)';
      ctx.lineWidth = Math.round(18 * pulse);
      ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
      // 中层青蓝能量束
      ctx.strokeStyle = 'rgba(130, 245, 255, 0.86)';
      ctx.lineWidth = Math.round(10 * pulse);
      ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
      // 炽白核心
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.round(4.5 * pulse);
      ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
      // 沿光束跃动的像素能量环
      for (let k = 1; k <= 6; k++) {
        const u = ((k / 6 + t * 0.045) % 1);
        const rx = p0.sx + (p1.sx - p0.sx) * u;
        const ry = p0.sy + (p1.sy - p0.sy) * u;
        ctx.strokeStyle = 'rgba(200, 252, 255, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(rx, ry, 5 + Math.sin(t + k) * 2.5, 0, Math.PI * 2); ctx.stroke();
      }
      // 口腔起爆光球 & 末端灼烧爆闪
      const gCyan = this._glowSpr('rgba(135,248,255,0.95)');
      ctx.drawImage(gCyan, Math.round(p0.sx - 18 * pulse), Math.round(p0.sy - 18 * pulse), Math.round(36 * pulse), Math.round(36 * pulse));
      ctx.drawImage(gCyan, Math.round(p1.sx - 24 * pulse), Math.round(p1.sy - 24 * pulse), Math.round(48 * pulse), Math.round(48 * pulse));
      ctx.restore();
    },

    // 怪兽：1x 离屏缓冲 + 3D pitch/roll/twist/squashY 二次动画 + 整体 1px 外轮廓 + OVERDRIVE 背刺发光与像素残影
    drawMonster(ctx, m) {
      const mc = this.monCtx, oc = this.outCtx, th = this.theme;
      const CW = this.monCv.width, CH = this.monCv.height, OX = CW * 0.5, OY = CH - 46;
      const od = !!(m.isOverdrive && m.isOverdrive());
      const OD = MG.OVERDRIVE || {};
      const spineGlow = od ? (OD.spineGlow ?? 1.0) : 0;
      if (MG.MonsterStyle && MG.MonsterStyle.setOverdriveGlow) {
        const pulse = spineGlow > 0.02 ? spineGlow * (0.82 + 0.28 * Math.sin(performance.now() * 0.015)) : 0;
        MG.MonsterStyle.setOverdriveGlow(pulse);
      }
      const st = m.currentStrip();
      const Q = CFG.squash, SP = CFG.spacing * (m.squashY || 1);
      const psi = m.turn - Cam.angle;
      mc.setTransform(1, 0, 0, 1, 0, 0);
      mc.clearRect(0, 0, CW, CH);
      mc.imageSmoothingEnabled = false;

      if (!m.spawnDone) {
        // 登场切片自下而上 bloom，frontier 延伸至 count + blendWidth 避免顶层跳变（skill §3）
        const n = st.count, blend = 12;
        const t = MG.clamp(m.spawnT / m.spawnDur, 0, 1);
        const frontier = t * (n + blend);
        const c = Math.cos(psi), s = Math.sin(psi);
        const w = st.w, h = st.d, ox = -w * 0.5, oy = -h * 0.5;
        let acc = 0;
        for (let z = 0; z < n; z++) {
          const u = MG.clamp((frontier - z) / blend, 0, 1);
          if (u <= 0) break;
          const ease = 1 - (1 - u) * (1 - u);
          mc.setTransform(c, Q * s, -s, Q * c, OX, Math.round(OY - acc));
          mc.drawImage(st.canvas, z * w, 0, w, h, ox, oy, w, h);
          acc += ease * CFG.spacing;
        }
        this.draws += n;
      } else {
        // 前向(本地+y)与侧向(本地+x)在屏幕空间的基向量
        const spPitch = Math.sin(m.pitch || 0);
        const spRoll = Math.sin(m.roll || 0);
        const fSx = -Math.sin(psi), fSy = Math.cos(psi) * Q;
        const rSx = Math.cos(psi), rSy = Math.sin(psi) * Q;
        const tw = m.twist || 0;
        const twFn = MG.monsterTwistAt;
        const hasDef = Math.abs(spPitch) > 0.002 || Math.abs(spRoll) > 0.002 || Math.abs(tw) > 0.002;
        MG.drawStack(mc, st, OX, OY, psi, 0, hasDef ? (z, o) => {
          const arm = Math.max(0, z - 4); // 脚掌 z<=4 钉在地面防滑步
          const df = arm * spPitch;
          const dl = arm * spRoll;
          o.x = fSx * df + rSx * dl;
          o.y = fSy * df + rSy * dl;
          o.rot = tw * twFn(z);
        } : null, Q, SP);
      }

      // 先在怪兽本体后方绘制世界空间 1× 体素像素残影（由老到新叠绘）
      const ghostStr = od ? (OD.afterimageStrength ?? 0.65) : 0;
      if (ghostStr > 0.02 && this.ghostPool) {
        const gt = { sx: 0, sy: 0, d: 0 };
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        for (let k = 0; k < this.ghostPool.length; k++) {
          const idx = (this.ghostCursor + k) % this.ghostPool.length;
          const g = this.ghostPool[idx];
          if (!g.active) continue;
          const fade = 1 - g.age / g.life;
          if (fade <= 0.02) continue;
          Cam.project(g.wx, g.wy, 0, gt);
          const gx = Math.round(gt.sx - g.ox);
          const gy = Math.round(gt.sy - g.oy - g.wz * CFG.spacing);
          ctx.globalAlpha = MG.clamp(fade * 0.56 * ghostStr, 0, 0.85);
          ctx.drawImage(g.cv, gx, gy);
        }
        ctx.restore();
      }

      const x = Math.round(m._sx - OX + (m.tremorX || 0));
      const y = Math.round(m._sy - OY - m.z * CFG.spacing + (m.tremorY || 0));
      // OVERDRIVE 背刺高温能量光晕（置于本体后层，衬托赤金发光背棘）
      if (spineGlow > 0.08) {
        const gHot = this._glowSpr('rgba(255,102,32,0.52)');
        const r = Math.round((26 + Math.sin(performance.now() * 0.015) * 4) * Math.min(1.4, spineGlow));
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = MG.clamp(0.55 * spineGlow, 0, 0.85);
        ctx.drawImage(gHot, Math.round(m._sx - r), Math.round(m._sy - 28 - m.z * CFG.spacing - r), r * 2, r * 2);
        ctx.restore();
      }

      if (th.showOutline) {
        const odOut = (Math.floor(performance.now() * 0.014) & 1) ? '#e84a1c' : '#59140c';
        const outCol = m.hitFlash > 0 ? '#ffffff' : (m.atomicT > 0 ? '#6ef7ff' : (od && spineGlow > 0.1 ? odOut : th.outline));
        stampOutline(ctx, this.outCv, oc, this.monCv, CW, CH, x, y, outCol);
      } else {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(this.monCv, x, y);
      }
      m._bx = x; m._by = y; m._drawn = true;
    },
  });

  // ================= 精确无环拓扑深度排序（2D 轴对齐棱柱正交可见性 DAG） =================
  const sortedOut = [];
  function isBehind(a, b, gx, gy) {
    if (a._r <= b._l || b._r <= a._l) return false;
    const sepXFront = (gx > 0 && b._x0 >= a._x1 - 0.5) || (gx < 0 && b._x1 <= a._x0 + 0.5);
    const sepXBack  = (gx > 0 && a._x0 >= b._x1 - 0.5) || (gx < 0 && a._x1 <= b._x0 + 0.5);
    const sepYFront = (gy > 0 && b._y0 >= a._y1 - 0.5) || (gy < 0 && b._y1 <= a._y0 + 0.5);
    const sepYBack  = (gy > 0 && a._y0 >= b._y1 - 0.5) || (gy < 0 && a._y1 <= b._y0 + 0.5);
    if ((sepXFront && sepYBack) || (sepXBack && sepYFront)) return false;
    if (sepXFront || sepYFront) return true;
    if (sepXBack || sepYBack) return false;
    return a._d < b._d;
  }
  function topoSort(items) {
    items.sort((a, b) => {
      const ra = a.state === 'rubble' ? 0 : 1;
      const rb = b.state === 'rubble' ? 0 : 1;
      return ra !== rb ? ra - rb : a._d - b._d;
    });
    const n = items.length, gx = Cam.gx, gy = Cam.gy;
    const state = new Uint8Array(n);
    const boxes = [];
    for (let i = 0; i < n; i++) if (items[i].box && items[i].state !== 'rubble') boxes.push(i);
    const nb = boxes.length;
    sortedOut.length = 0;

    function visit(i) {
      if (state[i] === 2 || state[i] === 1) return;
      state[i] = 1;
      const e = items[i];
      if (e.state !== 'rubble') {
        if (e.box) {
          for (let j = 0; j < n; j++) {
            if (j === i || state[j] !== 0 || items[j].state === 'rubble') continue;
            if (isBehind(items[j], e, gx, gy)) visit(j);
          }
        } else {
          for (let k = 0; k < nb; k++) {
            const j = boxes[k];
            if (state[j] !== 0) continue;
            if (isBehind(items[j], e, gx, gy)) visit(j);
          }
        }
      }
      state[i] = 2;
      sortedOut.push(e);
    }

    for (let i = 0; i < n; i++) if (state[i] === 0) visit(i);
    for (let i = 0; i < n; i++) items[i] = sortedOut[i];
  }
})(window.MG);
