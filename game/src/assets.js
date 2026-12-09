// assets.js — 程序化卡通像素素材：怪兽多帧、楼房(完好/损坏/瓦砾)、车辆(完好/残骸)、行人、树、路灯、消防栓、喷泉
// 全部用体素建模后导出 sprite-stacking 切片条带（skill：front 朝 +y，统一 w/h/count，对称中心）
'use strict';
(function (MG) {
  const { C, E, G } = MG;
  const H = MG.hex;

  const PAL = (MG.PAL = {
    walls: ['#ff8a80', '#7ee0b8', '#79b8ff', '#ffd966', '#b9a0ff', '#ffb48a', '#f2e6cf', '#4cc9c0', '#ff9fd0', '#a8e06c'],
    roof: '#9aa0b8', roofDark: '#727891',
    glass: '#33508f', glassHi: '#8fd8ff', lit: '#ffe27a',
    concrete: '#bdb8ad', concreteDark: '#8f8a80',
    houseRoofs: ['#e2504c', '#3f7fd9', '#8a5a3b', '#2fa38a', '#c2457a'],
    carColors: ['#ff4d5e', '#3d8bff', '#3fcf6b', '#f5f5f0', '#ff9a3d', '#ff7ac8', '#8e6cff', '#2f3446'],
    shirts: ['#ff4d5e', '#3d8bff', '#ffd34d', '#3fcf6b', '#ff7ac8', '#ffffff', '#8e6cff', '#ff9a3d'],
    pants: ['#2f3a66', '#3b3b44', '#7a5236', '#1f5c8f'],
    skins: ['#ffd6b0', '#e8b088', '#a8704a'],
    hairs: ['#2b1d14', '#6b4226', '#f1c75b', '#1c1c24', '#c4442e'],
  });

  const dark = (hex, k) => MG.tone(H(hex), -k);
  const light = (hex, k) => MG.tone(H(hex), k);

  // ================= 默认怪兽：Low-Poly 方块绿龙 GORO（多帧关节化 + 实时换色/换眼） =================
  // 尺寸 48×66×64（全偶数，对称枢轴 23.5, 32.5；预留充足 X/Y/Z 余量防甩尾/抬手/咆哮/大眼裁切）
  const MON = { w: 48, d: 66, h: 64, ox: 23.5, oy: 32.5 };
  MG.MONSTER_SPEC = MON;

  const PART = {
    EMPTY: 0, BODY: 1, SNOUT: 2, LIMB: 3, BELLY: 4, BELLY_STRIPE: 5,
    SCALE: 6, SCALE_BASE: 7, EYE: 8, PUPIL: 9, SPEC: 10, CLAW: 11,
    MOUTH: 12, TONGUE: 13, GLOW_FIRE: 14, GLOW_ROAR: 15, SPOT: 16,
  };
  const COLOR_DEFS = [
    { key: 'body',      label: '身体主色', def: '#62c429' },
    { key: 'snout',     label: '方块嘴巴', def: '#74d633' },
    { key: 'scale',     label: '背部鳞片', def: '#e82e2e' },
    { key: 'scaleBase', label: '鳞片底座', def: '#a81924' },
    { key: 'belly',     label: '肚皮颜色', def: '#ffe059' },
    { key: 'limb',      label: '脚掌四肢', def: '#3b8f24' },
    { key: 'eye',       label: '眼睛底色', def: '#ffe84d' },
    { key: 'pupil',     label: '瞳孔鼻眉', def: '#291a10' },
    { key: 'claw',      label: '爪子牙齿', def: '#fff8e2' },
    { key: 'mouth',     label: '口腔颜色', def: '#cc294b' },
    { key: 'glowFire',  label: '吐息喉光', def: '#ffae2b' },
    { key: 'outline',   label: '外轮廓线', def: '#1a2416' },
  ];
  const PRESETS = [
    { name: '绿红', c: { body: '#62c429', snout: '#74d633', scale: '#e82e2e', scaleBase: '#a81924', belly: '#ffe059', limb: '#3b8f24', eye: '#ffe84d', pupil: '#291a10', claw: '#fff8e2', mouth: '#cc294b', glowFire: '#ffae2b', outline: '#1a2416' } },
    { name: '森林', c: { body: '#3da35d', snout: '#4eb86e', scale: '#d93b2b', scaleBase: '#8c221b', belly: '#f2dfa0', limb: '#276e42', eye: '#ffffff', pupil: '#19221d', claw: '#f5f0df', mouth: '#b52f46', glowFire: '#ff962e', outline: '#14261c' } },
    { name: '薄荷', c: { body: '#36c9a0', snout: '#52deb4', scale: '#ff4769', scaleBase: '#bd2244', belly: '#fff199', limb: '#1f8f79', eye: '#ffffff', pupil: '#1c2433', claw: '#ffffff', mouth: '#d43562', glowFire: '#ffcb47', outline: '#13292b' } },
    { name: '熔岩', c: { body: '#434654', snout: '#525666', scale: '#ff4d1f', scaleBase: '#a6210c', belly: '#ff9e33', limb: '#2b2d38', eye: '#ffe34d', pupil: '#140f12', claw: '#e8dfd1', mouth: '#ff5e1f', glowFire: '#fff078', outline: '#121218' } },
    { name: '暖橙', c: { body: '#f08c2b', snout: '#ff9f40', scale: '#2b8a82', scaleBase: '#1b5c57', belly: '#fff0a6', limb: '#bd5e19', eye: '#ffffff', pupil: '#241811', claw: '#fff9eb', mouth: '#cc294b', glowFire: '#ffe052', outline: '#241811' } },
  ];
  const COLORS = {};
  for (const d of COLOR_DEFS) COLORS[d.key] = d.def;

  // 默认眼睛参数（用户确认：眼睛 1.25 / 瞳孔 0.95）
  const EYE_DEF = { style: 'cute', eyeSize: 1.25, pupilSize: 0.95, sparkle: true, rim: true };
  const EYE_CFG = Object.assign({}, EYE_DEF);

  const LOWPOLY_STRIPS = [];
  const SHADE_STEPS = [-0.36, -0.25, -0.15, -0.06, 0.0, 0.09, 0.18, 0.27, 0.36];
  const EMIT_SHADE = 15;
  const PART_LUT = new Uint32Array(20 * 16);
  let paletteVersion = 1, geomVersion = 1, bgDirtyCursor = 0, odGlowStep = 0;

  const packABGR = (rgb) => (0xff000000 | ((rgb & 255) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 255)) >>> 0;
  function lerpRGB(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
  }

  function rebuildColorLUT() {
    const base = new Uint32Array(20);
    base[PART.BODY]         = H(COLORS.body);
    base[PART.SNOUT]        = H(COLORS.snout);
    base[PART.LIMB]         = H(COLORS.limb);
    base[PART.BELLY]        = H(COLORS.belly);
    base[PART.BELLY_STRIPE] = MG.tone(H(COLORS.belly), -0.18);
    base[PART.SCALE]        = H(COLORS.scale);
    base[PART.SCALE_BASE]   = H(COLORS.scaleBase);
    base[PART.EYE]          = H(COLORS.eye);
    base[PART.PUPIL]        = H(COLORS.pupil);
    base[PART.SPEC]         = 0xffffff;
    base[PART.CLAW]         = H(COLORS.claw);
    base[PART.MOUTH]        = H(COLORS.mouth);
    base[PART.TONGUE]       = MG.tone(H(COLORS.mouth), 0.34);
    base[PART.GLOW_FIRE]    = H(COLORS.glowFire);
    base[PART.GLOW_ROAR]    = MG.tone(H(COLORS.scale), 0.42);
    base[PART.SPOT]         = MG.tone(H(COLORS.body), -0.13);

    const g = odGlowStep > 0 ? odGlowStep / 5 : 0;
    if (g > 0) {
      const t1 = Math.min(1, g);
      const hotScale = g > 1 ? lerpRGB(0xff6e1f, 0xffe86e, Math.min(1, g - 1)) : 0xff6e1f;
      base[PART.SCALE]      = lerpRGB(base[PART.SCALE], hotScale, t1);
      base[PART.SCALE_BASE] = lerpRGB(base[PART.SCALE_BASE], 0xff3b1a, Math.min(1, g * 0.85));
      base[PART.EYE]        = lerpRGB(base[PART.EYE], 0xfff6a8, Math.min(1, g * 0.9));
      base[PART.PUPIL]      = lerpRGB(base[PART.PUPIL], 0xb81d0e, Math.min(0.72, g * 0.52));
      base[PART.GLOW_FIRE]  = 0xffec80;
      base[PART.GLOW_ROAR]  = 0xff9f38;
    }

    for (let pid = 1; pid <= 16; pid++) {
      const rgb = base[pid];
      for (let s = 0; s < SHADE_STEPS.length; s++) {
        let k = SHADE_STEPS[s];
        if (pid === PART.EYE || pid === PART.CLAW) k *= 0.4;
        else if (pid === PART.PUPIL) k *= 0.2;
        else if (pid === PART.SCALE) k = (k > 0 ? k * 1.15 : k * 0.85) + (g > 0 ? 0.16 * Math.min(1.2, g) : 0);
        else if (pid === PART.SCALE_BASE && g > 0) k += 0.1 * Math.min(1, g);
        PART_LUT[pid * 16 + s] = packABGR(MG.tone(rgb, k));
      }
      PART_LUT[pid * 16 + EMIT_SHADE] = packABGR(rgb);
    }
    if (MG.Render && MG.Render.theme) MG.Render.theme.outline = COLORS.outline;
    paletteVersion++;
  }
  function setOverdriveGlow(glow) {
    const step = glow > 0.02 ? MG.clamp(Math.round(glow * 5), 1, 8) : 0;
    if (step !== odGlowStep) {
      odGlowStep = step;
      rebuildColorLUT();
    }
  }

  function syncStripColors(st) {
    if (!st || st._ver === paletteVersion || !st._idx) return;
    const px = st._px, idx = st._idx, ps = st._ps;
    for (let i = 0; i < idx.length; i++) px[idx[i]] = PART_LUT[ps[i]];
    st._ctx.putImageData(st._img, 0, 0);
    st._ver = paletteVersion;
  }

  class PartVoxel {
    constructor(w, d, h) {
      this.w = w; this.d = d; this.h = h;
      this.data = new Uint8Array(w * d * h);
    }
    inb(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.d && z < this.h; }
    get(x, y, z) { return this.inb(x, y, z) ? this.data[(z * this.d + y) * this.w + x] : 0; }
    set(x, y, z, pid) {
      x = Math.round(x); y = Math.round(y); z = Math.round(z);
      if (this.inb(x, y, z)) this.data[(z * this.d + y) * this.w + x] = pid;
    }
    box(x0, y0, z0, x1, y1, z1, pid) {
      x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); z0 = Math.max(0, Math.round(z0));
      x1 = Math.min(this.w - 1, Math.round(x1)); y1 = Math.min(this.d - 1, Math.round(y1)); z1 = Math.min(this.h - 1, Math.round(z1));
      const fn = typeof pid === 'function';
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const val = fn ? pid(x, y, z) : pid;
        if (val !== undefined && val !== null) this.data[(z * this.d + y) * this.w + x] = val;
      }
    }
    chamferBox(x0, y0, z0, x1, y1, z1, cXY, cZ, pid) {
      x0 = Math.round(x0); y0 = Math.round(y0); z0 = Math.round(z0);
      x1 = Math.round(x1); y1 = Math.round(y1); z1 = Math.round(z1);
      const fn = typeof pid === 'function';
      for (let z = Math.max(0, z0); z <= Math.min(this.h - 1, z1); z++) {
        const dz = Math.min(z - z0, z1 - z);
        for (let y = Math.max(0, y0); y <= Math.min(this.d - 1, y1); y++) {
          const dy = Math.min(y - y0, y1 - y);
          for (let x = Math.max(0, x0); x <= Math.min(this.w - 1, x1); x++) {
            const dx = Math.min(x - x0, x1 - x);
            if (cXY > 0 && dx + dy < cXY) continue;
            if (cZ > 0 && (dx + dz < cZ || dy + dz < cZ)) continue;
            const val = fn ? pid(x, y, z) : pid;
            if (val !== undefined && val !== null) this.data[(z * this.d + y) * this.w + x] = val;
          }
        }
      }
    }
    toIndexedStrip(reuse) {
      const { w, d, h, data } = this;
      const stride = w * h;
      let cv, ctx, img, px;
      if (reuse) {
        cv = reuse.canvas; ctx = reuse._ctx; img = reuse._img; px = reuse._px;
        const oldIdx = reuse._idx;
        for (let i = 0; i < oldIdx.length; i++) px[oldIdx[i]] = 0;
      } else {
        cv = document.createElement('canvas'); cv.width = stride; cv.height = d;
        ctx = cv.getContext('2d'); img = ctx.createImageData(stride, d);
        px = new Uint32Array(img.data.buffer);
      }
      const empty = (x, y, z) => !(x >= 0 && y >= 0 && z >= 0 && x < w && y < d && z < h) || !data[(z * d + y) * w + x];
      let cnt = 0;
      for (let i = 0; i < data.length; i++) if (data[i]) cnt++;
      const idxArr = new Uint32Array(cnt), psArr = new Uint8Array(cnt);
      let k = 0;
      const lx = -0.72, ly = -0.58;
      for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
        const pid = data[(z * d + y) * w + x];
        if (!pid) continue;
        const pIndex = z * w + x + y * stride;
        let sIdx;
        if (pid === PART.SPEC || pid === PART.GLOW_FIRE || pid === PART.GLOW_ROAR) {
          sIdx = EMIT_SHADE;
        } else {
          const eL = empty(x - 1, y, z), eR = empty(x + 1, y, z);
          const eB = empty(x, y - 1, z), eF = empty(x, y + 1, z);
          const eU = empty(x, y, z + 1), eD = empty(x, y, z - 1);
          const nx = (eL ? -1 : 0) + (eR ? 1 : 0), ny = (eB ? -1 : 0) + (eF ? 1 : 0);
          let shade = 0;
          if (nx || ny) shade += 0.28 * ((nx * lx + ny * ly) / Math.hypot(nx, ny));
          if (eU) { shade += 0.21; if (eL || eF || eB) shade += 0.08; }
          if (eD && z > 0) shade -= 0.17;
          if (z < 3) shade -= 0.1 * (1 - z / 3);
          let best = 4, bestDiff = 9;
          for (let i = 0; i < SHADE_STEPS.length; i++) {
            const df = Math.abs(shade - SHADE_STEPS[i]);
            if (df < bestDiff) { bestDiff = df; best = i; }
          }
          sIdx = best;
        }
        const ps = (pid << 4) | sIdx;
        idxArr[k] = pIndex; psArr[k] = ps; px[pIndex] = PART_LUT[ps];
        k++;
      }
      ctx.putImageData(img, 0, 0);
      if (reuse) {
        reuse._idx = idxArr; reuse._ps = psArr; reuse._ver = paletteVersion; reuse._gver = geomVersion;
        return reuse;
      }
      const st = { canvas: cv, w, d, count: h, _ctx: ctx, _img: img, _px: px, _idx: idxArr, _ps: psArr, _ver: paletteVersion, _gver: geomVersion };
      LOWPOLY_STRIPS.push(st);
      return st;
    }
  }

  const SHARED_VOX = new PartVoxel(MON.w, MON.d, MON.h);

  function drawRedPlate(v, cx, cy, cz, depth, height, thick, isBackFace) {
    const hw = (thick - 1) * 0.5;
    if (isBackFace) {
      for (let dz = 0; dz < height; dz++) {
        const t = Math.abs(dz - (height - 1) * 0.45) / (height * 0.55);
        const reach = Math.max(1, Math.round(depth * (1 - t * 0.55)));
        const y0 = Math.round(cy - reach), y1 = Math.round(cy);
        v.box(cx - hw, y0, cz + dz, cx + hw, y1, cz + dz, (x, y) => (y >= y1 - 1 ? PART.SCALE_BASE : PART.SCALE));
      }
    } else {
      for (let dz = 0; dz < height; dz++) {
        const inset = Math.floor(dz * 0.65);
        const len = Math.max(1, depth - inset * 2);
        const y0 = Math.round(cy - len * 0.5), y1 = y0 + len - 1;
        v.box(cx - hw, y0, cz + dz, cx + hw, y1, cz + dz, dz === 0 ? PART.SCALE_BASE : PART.SCALE);
      }
    }
  }

  function drawBlockyEyes(v, hx, hy, hz, blink, angry) {
    const style = EYE_CFG.style, es = EYE_CFG.eyeSize, ps = EYE_CFG.pupilSize;
    const sparkle = EYE_CFG.sparkle, rim = EYE_CFG.rim, isSq = style === 'square';
    for (const s of [-1, 1]) {
      const localEs = style === 'goofy' ? es * (s < 0 ? 0.96 : 1.08) : es;
      const rx = Math.max(2.0, 2.75 * localEs), ry = Math.max(2.0, 2.9 * localEs), rz = Math.max(2.4, 3.4 * localEs);
      const ex = hx + s * (5.5 + (localEs - 1) * 1.15);
      const ey = hy + 6.9 + (localEs - 1) * 0.45;
      const ez = 47.7 + hz + (localEs - 1) * 1.55;
      const x0 = Math.round(ex - rx), x1 = Math.round(ex + rx);
      const y0 = Math.round(ey - ry), y1 = Math.round(ey + ry);
      const z0 = Math.round(ez - rz), z1 = Math.min(MON.h - 2, Math.round(ez + rz));
      const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
      const hxw = Math.max(1, (x1 - x0) * 0.5), hyw = Math.max(1, (y1 - y0) * 0.5), hzw = Math.max(1, (z1 - z0) * 0.5);
      const cXY = isSq ? 0 : 1, cZ = isSq ? 0 : 1;

      if (blink) {
        v.chamferBox(x0, y0, z0, x1, y1, z1, cXY, cZ, (x, y, z) => {
          const isFront = y === y1, isOut = (s < 0 && x === x0) || (s > 0 && x === x1);
          if ((isFront || (isOut && y >= Math.round(cy - 1))) && z === Math.round(cz - 0.4)) return PART.PUPIL;
          return PART.BODY;
        });
        continue;
      }

      const isSurface = (x, y) => {
        const onOut = s < 0 ? (x === x0) : (x === x1);
        const onFront = y === y1;
        const onDiag = cXY > 0 && (y === y1 - 1) && (s < 0 ? x === x0 + 1 : x === x1 - 1);
        return onFront || onOut || onDiag;
      };

      v.chamferBox(x0, y0, z0, x1, y1, z1, cXY, cZ, (x, y, z) => {
        const onTop = z === z1, onBot = z === z0, onFront = y === y1;
        const onIn = s < 0 ? (x === x1) : (x === x0);
        if (!isSurface(x, y)) {
          if (rim && onTop && y >= cy && (s < 0 ? x <= cx + 1 : x >= cx - 1) && style !== 'happy') return PART.PUPIL;
          return PART.BODY;
        }
        const nx = (x - cx) / hxw, ny = (y - cy) / hyw, nz = (z - cz) / hzw;
        const ang = Math.atan2(s * nx, ny);
        if (ang <= -0.85 || ang >= 1.92) return PART.BODY;

        if (style === 'happy') {
          const arch = 0.25 - Math.abs(ang - 0.62) * 0.55;
          const thick = Math.max(0.16, 0.26 + (ps - 1) * 0.1);
          return (ang > -0.45 && ang < 1.68 && Math.abs(nz - arch) <= thick) ? PART.PUPIL : PART.BODY;
        }
        if (style === 'fierce') {
          const lidZ = 0.34 + (ang - 0.45) * 0.22 - angry * 0.14;
          if (nz > lidZ) return nz < lidZ + 0.24 ? PART.PUPIL : PART.BODY;
        }
        if (rim) {
          const edgeZ = onTop || onBot || (cZ > 0 && Math.min(z - z0, z1 - z) === 0);
          const edgeRear = y === y0 || (y === y0 + 1 && !onFront && cXY > 0 && ang > 1.55);
          if (edgeZ || edgeRear || (onFront && onIn)) return PART.PUPIL;
        }
        if (style === 'chibi') {
          const du = (ang - 0.62) / (1.48 * ps), dv = (nz + 0.02) / (1.15 * ps);
          if (du * du + dv * dv > 1) return PART.EYE;
          if (sparkle) {
            if (Math.hypot((ang - 0.42) / 0.34, (nz - 0.34) / 0.32) <= 1) return PART.SPEC;
            if (localEs >= 0.95 && Math.hypot((ang - 0.98) / 0.16, (nz + 0.30) / 0.18) <= 1) return PART.SPEC;
          }
          return PART.PUPIL;
        }
        if (style === 'square') {
          const radU = 0.56 * ps, radV = 0.56 * ps;
          if (Math.max(Math.abs(ang - 0.52) / radU, Math.abs(nz + 0.02) / radV) <= 1) {
            if (sparkle && ang > 0.52 - radU * 0.85 && ang < 0.52 - radU * 0.15 && nz > 0.18 && nz < 0.18 + radV * 0.72) return PART.SPEC;
            return PART.PUPIL;
          }
          return PART.EYE;
        }
        if (style === 'goofy') {
          const a0 = s < 0 ? 0.20 : 0.92, z0p = s < 0 ? 0.24 : -0.22, rs = (s < 0 ? 0.68 : 0.94) * ps;
          if (Math.hypot((ang - a0) / (0.48 * rs), (nz - z0p) / (0.48 * rs)) <= 1) {
            if (sparkle && Math.hypot((ang - (a0 - 0.12)) / 0.18, (nz - (z0p + 0.16)) / 0.20) <= 1) return PART.SPEC;
            return PART.PUPIL;
          }
          return PART.EYE;
        }
        if (style === 'fierce') {
          const du = Math.abs(ang - 0.58) / (0.26 * ps), dv = Math.abs(nz + 0.06) / (0.78 * Math.min(1.25, 0.65 + ps * 0.35));
          if (du * du * 1.15 + dv * dv * 0.65 <= 1) {
            if (sparkle && Math.hypot((ang - 0.48) / 0.15, (nz - 0.14) / 0.16) <= 1) return PART.SPEC;
            return PART.PUPIL;
          }
          return PART.EYE;
        }
        // 默认 'cute'：萌系大瞳（3D 环绕正面+外侧面，成簇水汪汪高光）
        const a0 = 0.54, radU = 0.80 * ps, radV = 0.72 * ps;
        if (Math.hypot((ang - a0) / radU, (nz + 0.03) / radV) <= 1) {
          if (sparkle) {
            const bigSp = localEs * ps >= 1.1;
            if (Math.hypot((ang - (a0 - 0.10)) / (bigSp ? 0.30 : 0.22), (nz - 0.30) / (bigSp ? 0.28 : 0.22)) <= 1) return PART.SPEC;
            if (localEs * ps >= 1.25 && Math.hypot((ang - (a0 + 0.38)) / 0.14, (nz + 0.28) / 0.16) <= 1) return PART.SPEC;
          }
          return PART.PUPIL;
        }
        return PART.EYE;
      });

      if (sparkle && (style === 'cute' || style === 'chibi') && localEs < 1.0) {
        const spZ = Math.min(z1 - 1, Math.round(cz + hzw * 0.30)), spXOut = s < 0 ? x0 : x1;
        if (v.get(spXOut, Math.max(y0, y1 - 1), spZ) === PART.PUPIL) v.set(spXOut, Math.max(y0, y1 - 1), spZ, PART.SPEC);
      }
      if (angry > 0.2 && style !== 'happy') {
        const bw = Math.max(3, Math.round(hxw * 1.9));
        for (let k = 0; k <= bw; k++) {
          const t = k / bw, mx = Math.round(cx + s * ((t - 0.5) * hxw * 2));
          const mz = Math.min(MON.h - 1, Math.round(z1 + (t - 0.42) * 2.2 * angry));
          v.set(mx, y1, mz, PART.PUPIL);
          if (localEs >= 1.1) v.set(mx, Math.max(y0, y1 - 1), mz, PART.PUPIL);
        }
      }
    }
  }

  function monsterPose(p, reuseStrip) {
    const { ox, oy } = MON;
    const v = SHARED_VOX;
    v.data.fill(0);
    const ph = p.phase || 0, stride = p.stride || 0, liftMax = p.legLift || 0, spread = p.legSpread || 0;
    const crouch = p.crouch || 0, bob = (p.bob || 0) - crouch;
    const tx = p.torsoX || 0, ty = p.torsoY || 0, breath = p.breath || 0;
    const armSw = p.armSwing || 0, armRaise = p.armRaise || 0, armFlare = p.armFlare || 0;
    const hx = ox + tx * 0.65 + (p.headX || 0), hy = oy + ty - 1.5 + (p.headY || 0), hz = bob + (p.headZ || 0);
    const jaw = p.jaw || 0, glow = p.glow || 0, blink = !!p.blink, angry = p.angry || 0;
    const tAmp = p.tailAmp ?? 3.2, tBias = p.tailBias || 0, tLen = p.tailLen || 1, tLift = p.tailLift || 0, tPh = p.tailPhase ?? ph;

    // 1. 阶梯方块尾巴（S 型行波 + 尾尖微翘）
    const tailPt = (t) => {
      const wave = Math.sin(tPh - t * 2.4) * tAmp * (0.18 + 0.95 * t * t) + tBias * t * t;
      const bounce = Math.cos(tPh * 2 - t * 1.8) * (stride > 0 ? 1.1 : 0.4) * t;
      const upturn = t > 0.6 ? (t - 0.6) * 11 : 0;
      return {
        x: ox + tx * (1 - t * 0.72) + wave,
        y: oy + ty - 7.5 - t * 20.5 * tLen,
        z: Math.max(3, 13.5 + bob * (1 - t * 0.7) - t * 7.5 + upturn + tLift * t + bounce),
      };
    };
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, pt = tailPt(t);
      const hw = Math.max(1.5, 5.8 - t * 4.2), hh = Math.max(1.5, 5.2 - t * 3.6);
      v.chamferBox(pt.x - hw, pt.y - 2, pt.z - hh, pt.x + hw, pt.y + 2.2, pt.z + hh, hw > 3 ? 1 : 0, 0, PART.BODY);
    }

    // 2. 结实方块双腿 + 平底脚掌 + 奶油色脚爪
    for (const s of [-1, 1]) {
      const lp = ph + (s < 0 ? 0 : Math.PI);
      const ly = p.tuck ? 2.5 : Math.sin(lp) * 5.2 * stride;
      const lift = p.tuck ? liftMax : Math.max(0, Math.cos(lp)) * liftMax;
      const lx = ox + s * (6.2 + spread) + tx * 0.35, footZ = Math.round(lift);
      v.box(lx - 3.3, oy + ty - 3.8 + ly * 0.5, footZ + 3, lx + 3.3, oy + ty + 3.4 + ly * 0.5, 13 - crouch * 0.5 + lift * 0.55, PART.BODY);
      const fy0 = oy + ty - 3.6 + ly, fy1 = oy + ty + 6.2 + ly;
      v.box(lx - 3.6, fy0, footZ, lx + 3.6, fy1, footZ + 3, PART.LIMB);
      for (const dx of [-2.4, 0, 2.4]) v.box(lx + dx - 0.4, fy1, footZ, lx + dx + 0.5, fy1 + 0.4, footZ + 1, PART.CLAW);
    }

    // 3. 躯干（阶梯倒角长方体 + 亮黄横纹肚皮板）
    const bx = ox + tx, by = oy + ty;
    const zBot = Math.round(11 + bob), zTop = Math.round(35 + bob - crouch * 0.2), zMid = Math.round((zBot + zTop) * 0.52);
    const br = breath * 0.7;
    v.chamferBox(bx - 9.5 - br, by - 7.8 - br * 0.5, zBot, bx + 9.5 + br, by + 7.5 + br, zMid, 1, 0, (x, y, z) => {
      if (y >= Math.round(by + 6.5 + br) && Math.abs(x - bx) <= 6.2) return ((z - zBot) % 4 === 0 && z > zBot) ? PART.BELLY_STRIPE : PART.BELLY;
      if (y < by - 6.8 && ((x + z) & 7) === 0 && Math.abs(x - bx) > 3) return PART.SPOT;
      return PART.BODY;
    });
    v.chamferBox(bx - 8.5 - br * 0.7, by - 7.2, zMid + 1, bx + 8.5 + br * 0.7, by + 6.8 + br * 0.8, zTop, 1, 0, (x, y, z) => {
      if (y >= Math.round(by + 5.8 + br * 0.8) && Math.abs(x - bx) <= 5.6) return ((z - zBot) % 4 === 0) ? PART.BELLY_STRIPE : PART.BELLY;
      return PART.BODY;
    });

    // 4. 方块手臂（反向摆动 + 抬举/张开 + 左右挥爪挠击 / 双爪交叉猛挠）
    const pL = p.punchL || 0, pR = p.punchR || 0;
    for (const s of [-1, 1]) {
      const ext = s < 0 ? pL : pR;
      const pull = s < 0 ? pR : pL;
      if (ext > 0.05) {
        if (p.isSlam) {
          // 双爪向下前方交叉猛挠：双臂高抬前扑、利爪大幅张开下划
          const sx = bx + s * 8.6, sy = by + 6.8, sz = 25.5 + bob;
          v.box(sx - 2.3, sy - 2.6, sz - 2.8, sx + 2.3, sy + 4.4, sz + 3.0, PART.BODY);
          const fx = bx + s * 4.4, fy = by + 16.5, fz = 19.5 + bob;
          v.chamferBox(fx - 3.6, fy - 3.8, fz - 3.0, fx + 3.6, fy + 4.0, fz + 3.0, 1, 0, PART.LIMB);
          // 3 根夸张尖长白爪斜向下挠出
          for (const dx of [-2.4, 0, 2.4]) {
            v.box(fx + dx - 0.5, fy + 3.6, fz - 3.6, fx + dx + 0.6, fy + 5.6, fz + 0.8, PART.CLAW);
            v.box(fx + dx - 0.4, fy + 5.4, fz - 4.4, fx + dx + 0.5, fy + 6.6, fz - 1.6, PART.CLAW);
          }
        } else {
          // 单手宽弧横挠：肩部前探、小臂横扫过胸前、五指张开露出长条利爪！
          const sx = bx + s * 9.6, sy = by + 5.6, sz = 25.8 + bob + 1.2;
          v.box(sx - 2.4, sy - 2.6, sz - 2.8, sx + 2.4, sy + 5.0, sz + 3.0, PART.BODY);
          // 横扫前臂（从外侧 s*8.5 斜横扫向中线偏对侧 -s*2.2）
          const fx = bx - s * 1.4, fy = by + 15.8, fz = 23.8 + bob + 1.4;
          v.box(Math.min(sx, fx) - 1.8, by + 9.4, fz - 2.5, Math.max(sx, fx) + 1.8, fy + 2.8, fz + 2.6, PART.BODY);
          v.chamferBox(fx - 3.4, fy - 3.4, fz - 3.0, fx + 3.4, fy + 3.8, fz + 3.0, 1, 0, PART.LIMB);
          // 3 根竖排张开的亮白利爪向横扫方向 (-s) 与前方斜刮！
          for (const dz of [-2.2, 0, 2.2]) {
            v.box(fx - s * 3.4 - 0.8, fy + 1.8, fz + dz - 0.5, fx - s * 3.4 + 0.8, fy + 5.8, fz + dz + 0.6, PART.CLAW);
            v.box(fx - s * 5.2 - 0.6, fy + 3.8, fz + dz - 0.4, fx - s * 5.2 + 0.6, fy + 6.6, fz + dz + 0.5, PART.CLAW);
          }
        }
      } else {
        const sw = s * armSw - pull * 1.35;
        const sx = bx + s * (10.3 + armFlare * 0.65 + pull * 1.4), sy = by + 2.2 + sw * 3.6, sz = 25.5 + bob + armRaise * 0.55 + Math.abs(sw) * 0.9;
        v.box(sx - 2, sy - 2.2, sz - 3.2, sx + 2, sy + 2.2, sz + 3.2, PART.BODY);
        const fx = bx + s * (9.8 + armFlare + pull * 1.6), fy = by + 6.0 + sw * 4.8 - armRaise * 0.2, fz = 21.0 + bob + armRaise * 1.05 + sw * 1.5;
        v.box(fx - 2.1, fy - 2.4, fz - 2.0, fx + 2.1, fy + 2.6, fz + 2.2, PART.LIMB);
        for (const dx of [-1.5, 0, 1.5]) v.box(fx + dx, fy + 2.6, fz - 1.5 + (armRaise > 3 ? 1.5 : 0), fx + dx, fy + 3.1, fz - 0.5 + (armRaise > 3 ? 1.5 : 0), PART.CLAW);
      }
    }

    // 5. 方块头颅 + 突出直角长方体大嘴 + 铰链式下颚
    const hZ0 = Math.round(35 + hz), hZ1 = Math.round(48.5 + hz);
    v.chamferBox(hx - 8.5, hy - 5.5, hZ0, hx + 8.5, hy + 8.5, hZ1, 1, 0, PART.BODY);
    v.box(hx - 7.5, hy - 4.5, hZ1 + 1, hx + 7.5, hy + 7.5, hZ1 + 1, PART.BODY);
    const snX = 6.8, snY0 = Math.round(hy + 7.5), snY1 = Math.round(hy + 22.0);
    const snZ0 = Math.round(37.6 + hz + jaw * 0.45), snZ1 = Math.round(44.2 + hz + jaw * 0.45);
    v.box(hx - snX, snY0, snZ0, hx + snX, snY1, snZ1, PART.SNOUT);
    v.box(hx - snX + 1, snY0, snZ1 + 1, hx + snX - 1, snY1 - 2, snZ1 + 1, PART.SNOUT);
    for (const s of [-1, 1]) { const nx = Math.round(hx + s * 3.0); v.box(nx - 0.4, snY1, snZ1 - 2.4, nx + 0.6, snY1, snZ1 - 1.4, PART.PUPIL); }

    const jawDrop = jaw * 4.2, jwX = 6.1, jwY0 = Math.round(hy + 6.5), jwY1 = Math.round(hy + 21.4 - jaw * 0.8);
    if (jaw <= 0.15) {
      v.box(hx - jwX, jwY0, snZ0 - 4, hx + jwX, jwY1, snZ0 - 1, (x, y, z) => (z === snZ0 - 4 ? PART.LIMB : PART.SNOUT));
      v.box(hx - snX, snY0 + 1, snZ0, hx + snX, snY1, snZ0, (x, y) => (y === snY1 || Math.abs(x - hx) >= snX - 0.6 ? PART.PUPIL : PART.SNOUT));
      v.set(hx - snX, snY0, snZ0 + 1, PART.PUPIL); v.set(hx + snX, snY0, snZ0 + 1, PART.PUPIL);
      for (const s of [-1, 1]) v.set(hx + s * 3.8, snY1, snZ0, PART.CLAW);
    } else {
      for (let y = jwY0; y <= jwY1; y++) {
        const t = (y - jwY0) / Math.max(1, jwY1 - jwY0);
        const lz = Math.round(snZ0 - 2.2 - jawDrop * (0.25 + 0.85 * t));
        v.box(hx - jwX, y, lz - 2, hx + jwX, y, lz, (x, yy, z) => (z === lz - 2 ? PART.BELLY : z === lz && Math.abs(x - hx) < jwX - 1.2 ? PART.TONGUE : PART.SNOUT));
      }
      const mZ0 = Math.round(snZ0 - 1.5 - jawDrop * 0.65), mZ1 = snZ0 - 1;
      v.box(hx - jwX + 1, jwY0, mZ0, hx + jwX - 1, snY0 + 6, mZ1, (x, y, z) => {
        if (glow && Math.abs(x - hx) <= 3 && y >= snY0 + 1 && z >= mZ0 + 1) return glow === 2 ? PART.GLOW_ROAR : PART.GLOW_FIRE;
        return PART.MOUTH;
      });
      for (let x = Math.round(hx - snX + 1); x <= Math.round(hx + snX - 1); x += 2) v.box(x, snY1, snZ0 - 1, x, snY1, snZ0 - 1, PART.CLAW);
      for (let y = snY0 + 3; y <= snY1 - 2; y += 3) { v.set(hx - snX + 0.4, y, snZ0 - 1, PART.CLAW); v.set(hx + snX - 0.4, y, snZ0 - 1, PART.CLAW); }
      const frontLz = Math.round(snZ0 - 2.2 - jawDrop * 1.05);
      for (const s of [-1, 1]) v.set(hx + s * 3.5, jwY1, frontLz + 1, PART.CLAW);
    }

    // 6. 3D 环绕大眼睛（支持 6 种变体 & 实时大小调节）
    drawBlockyEyes(v, hx, hy, hz, blink, angry);

    // 7. 背后的红色厚实阶梯方块鳞片（头后 → 脊背 → 尾尖）
    drawRedPlate(v, hx, hy - 5.2, 43.0 + hz, 6.2, 6, 4, true);
    drawRedPlate(v, bx * 0.5 + hx * 0.5, by - 7.0, 35.0 + bob, 7.2, 6, 4, true);
    drawRedPlate(v, bx, by - 7.4, 26.8 + bob, 7.8, 6, 4, true);
    drawRedPlate(v, bx, by - 7.8, 18.8 + bob, 7.2, 6, 4, true);
    drawRedPlate(v, bx, by - 7.8, 11.8 + bob, 5.6, 5, 4, true);
    for (const [tt, dep, ht, th] of [[0.22, 5, 6, 4], [0.46, 5, 5, 3], [0.68, 4, 4, 3], [0.88, 3, 3, 2]]) {
      const pt = tailPt(tt);
      drawRedPlate(v, pt.x, pt.y, pt.z + Math.max(1.5, 5.2 - tt * 3.6), dep, ht, th, false);
    }

    const st = v.toIndexedStrip(reuseStrip);
    st._pose = p;
    return st;
  }

  function syncStripGeometry(st) {
    if (!st || !st._pose || st._gver === geomVersion) return;
    monsterPose(st._pose, st);
  }
  function markEyeDirty() {
    geomVersion++; bgDirtyCursor = 0;
    if (MG.World && MG.World.monster) syncStripGeometry(MG.World.monster.currentStrip());
  }
  function drainOneDirtyStrip() {
    for (let k = 0; k < LOWPOLY_STRIPS.length; k++) {
      const idx = (bgDirtyCursor + k) % LOWPOLY_STRIPS.length;
      const st = LOWPOLY_STRIPS[idx];
      if (st._gver !== geomVersion) { syncStripGeometry(st); bgDirtyCursor = (idx + 1) % LOWPOLY_STRIPS.length; return; }
    }
  }
  rebuildColorLUT();

  MG.MonsterStyle = {
    COLORS, COLOR_DEFS, PRESETS, EYE_DEF, EYE_CFG, STRIPS: LOWPOLY_STRIPS,
    rebuildColorLUT, setOverdriveGlow, syncStripColors, syncStripGeometry, markEyeDirty, drainOneDirtyStrip,
  };

  // ================= 楼房 =================
  function windowLit(x, y, z, seed) { return MG.hash(x, y, z, seed) < 0.22; }
  function onEdge(x, y, w, d) { return x === 0 || y === 0 || x === w - 1 || y === d - 1; }
  function faceT(x, y, w, d) { return x === 0 || x === w - 1 ? { t: y, len: d } : { t: x, len: w }; }

  function roofProps(v, rng, x0, y0, x1, y1, z, big) {
    const n = big ? rng.int(2, 4) : rng.int(0, 2);
    for (let i = 0; i < n; i++) { // 空调机组
      const ax = rng.int(x0 + 1, Math.max(x0 + 1, x1 - 4)), ay = rng.int(y0 + 1, Math.max(y0 + 1, y1 - 4));
      v.box(ax, ay, z, ax + 2, ay + 2, z + 1, (x, y, zz) => C(zz === z + 1 && x === ax + 1 && y === ay + 1 ? '#5b6075' : '#c9cfdd'));
    }
    if (rng.chance(big ? 0.5 : 0.35)) { // 水塔：2px 粗的支腿
      const cx = rng.int(x0 + 4, Math.max(x0 + 4, x1 - 4)), cy = rng.int(y0 + 4, Math.max(y0 + 4, y1 - 4));
      for (const [dx, dy] of [[-2, -2], [1, -2], [-2, 1], [1, 1]]) v.box(cx + dx, cy + dy, z, cx + dx, cy + dy, z + 2, C('#7a5236'));
      v.cylinder(cx - 0.5, cy - 0.5, z + 3, z + 6, 3, (x, y, zz) => C(zz === z + 6 ? '#a3683f' : zz % 2 ? '#c98a55' : '#b67745'));
    }
  }

  // 优化办公楼：放宽层高至 7px、2px 竖柱防闪烁、整扇亮灯、宽幅柔和反光（无 1px 杂点）
  function office(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 10);
    const wall = H(rng.pick(PAL.walls)), trim = MG.tone(wall, -0.2), trimD = MG.tone(wall, -0.32), base = MG.tone(wall, -0.36);
    const gl = H('#39639c'), glD = H('#284978'), glHi = H('#9ad8f8');
    const seed = rng.int(1, 1e6);
    const cw = w >= 40 ? 3 : 2;
    const baysX = towerBays(w, cw), baysY = towerBays(d, cw);
    const floorH = w >= 40 ? 8 : 7, lobbyH = 6;
    v.box(0, 0, 0, w - 1, d - 1, h - 1, (x, y, z) => {
      const onX = x === 0 || x === w - 1, onY = y === 0 || y === d - 1;
      const edge = onX || onY;
      if (z === h - 1 && !edge) return C(PAL.roof);
      if (!edge) return C(wall);
      const t = onX ? y : x, len = onX ? d : w;
      const faceId = x === 0 ? 0 : x === w - 1 ? 1 : y === 0 ? 2 : 3;
      if (t < cw || t >= len - cw) return C(z === h - 1 ? trim : (onX && onY ? trim : wall));
      if (z === h - 1) return C(trim);
      if (z === h - 2) return C(trimD);
      if (z < lobbyH) {
        if (z === lobbyH - 1) return C(trimD);
        if (faceId === 3 && Math.abs(t - (w - 1) * 0.5) < (w >= 40 ? 5 : 3) && z >= 1 && z < lobbyH - 1) return G('#2a4269');
        const bays = onX ? baysY : baysX;
        for (const [bx, bw] of bays) if (z >= 1 && z < lobbyH - 1 && t >= bx && t < bx + bw) return G(z === lobbyH - 2 ? '#bfeaff' : '#74bce6');
        return C(base);
      }
      const rz = z - lobbyH, fl = Math.floor(rz / floorH), fz = rz % floorH;
      if (fz === 0) return C(trim);
      if (z >= h - 3) return C(wall);
      if (fz >= 2 && fz <= floorH - 2) {
        const bays = onX ? baysY : baysX;
        for (let bi = 0; bi < bays.length; bi++) {
          const [bx, bw] = bays[bi];
          if (t < bx || t >= bx + bw) continue;
          if (MG.hash(faceId * 19 + bi, fl, 5, seed) < 0.16) return E(fz === floorH - 2 ? '#fff4b5' : PAL.lit);
          const diag = ((t + Math.floor(z * 0.6) + faceId * 7) % 28 + 28) % 28;
          if (diag <= 1) return G(glHi);
          return G(fz === 2 ? glD : gl);
        }
      }
      return C(wall);
    });
    v.box(0, 0, h, w - 1, d - 1, h, (x, y) => (onEdge(x, y, w, d) ? C(trim) : undefined));
    roofProps(v, rng, 2, 2, w - 3, d - 3, h, w > 28);
    if (h > 48) {
      const mx = Math.floor(w / 2), my = Math.floor(d / 2);
      v.box(mx - 1, my - 1, h, mx, my, h + 7, C('#687089'));
      v.box(mx - 1, my - 1, h + 8, mx, my, h + 8, E('#ff3b3b'));
    }
    return { v, wall, top: h };
  }

  function residential(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 9);
    const wall = H(rng.pick(PAL.walls)), trim = MG.tone(wall, -0.2), frame = 0xffffff;
    const seed = rng.int(1, 1e6);
    v.box(0, 0, 0, w - 1, d - 1, h - 1, (x, y, z) => {
      if (z === h - 1 && !onEdge(x, y, w, d)) return C(PAL.roofDark);
      if (!onEdge(x, y, w, d)) return C(wall);
      const { t, len } = faceT(x, y, w, d), fz = z % 6, tm = t % 5;
      if (z < 2) return C(trim);
      if (y === d - 1 && Math.abs(t - (w - 1) / 2) < 1.5 && z < 5) return C('#7a5236');
      if (t <= 0 || t >= len - 1) return C(wall);
      if ((tm === 2 || tm === 3) && (fz === 2 || fz === 3) && z > 4) {
        if (windowLit(t, x + y, z, seed)) return E(PAL.lit);
        return G(fz === 3 ? PAL.glassHi : PAL.glass);
      }
      if ((tm === 2 || tm === 3) && fz === 1 && z > 4) return C(frame);
      if (fz === 0 && z > 4) return C(trim);
      return C(wall);
    });
    v.box(0, 0, h, w - 1, d - 1, h, (x, y) => (onEdge(x, y, w, d) ? C(trim) : undefined));
    roofProps(v, rng, 2, 2, w - 3, d - 3, h, false);
    return { v, wall, top: h };
  }

  function house(rng, w, d, h) {
    const roofH = Math.floor(w / 2) - 1;
    const v = new MG.Voxel(w, d, h + roofH + 3);
    const wall = H(rng.pick(['#f2e6cf', '#ffd966', '#ffb48a', '#7ee0b8', '#79b8ff', '#ff9fd0'])), trim = MG.tone(wall, -0.2);
    const roofC = H(rng.pick(PAL.houseRoofs));
    v.box(0, 0, 0, w - 1, d - 1, h - 1, (x, y, z) => {
      if (!onEdge(x, y, w, d)) return C(wall);
      const { t, len } = faceT(x, y, w, d);
      if (z < 1) return C(trim);
      if (y === d - 1 && Math.abs(t - (w - 1) / 2) < 1.5 && z < 5) return C('#8a5a3b');
      if ((t % 6 === 2 || t % 6 === 3) && (z === 3 || z === 4 || z === 8 || z === 9) && t > 0 && t < len - 1) return G(z % 5 === 4 ? PAL.glassHi : PAL.glass);
      return C(wall);
    });
    for (let k = 0; k < roofH; k++) { // 人字形屋顶，山墙用墙色
      v.box(k, 0, h + k, w - 1 - k, d - 1, h + k, (x, y) => {
        if (y === 0 || y === d - 1) return C(x === k || x === w - 1 - k ? roofC : wall);
        return C((x === k || x === w - 1 - k) ? MG.tone(roofC, -0.05 * (k % 2)) : roofC);
      });
    }
    const chx = Math.floor(w * 0.68), chy = Math.floor(d * 0.3);
    v.box(chx, chy, h, chx + 1, chy + 1, h + roofH + 1, C('#a8483a'));
    return { v, wall, top: h + roofH };
  }

  function shop(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 9);
    const wall = H(rng.pick(PAL.walls)), trim = MG.tone(wall, -0.22);
    const aw1 = H(rng.pick(['#ff4d5e', '#3d8bff', '#3fcf6b', '#ff9a3d', '#8e6cff'])), aw2 = 0xffffff;
    const fd = d - 3; // 前方留 3px 放遮阳棚
    v.box(0, 0, 0, w - 1, fd - 1, h - 1, (x, y, z) => {
      if (z === h - 1 && !(x === 0 || y === 0 || x === w - 1 || y === fd - 1)) return C(PAL.roof);
      const edge = x === 0 || y === 0 || x === w - 1 || y === fd - 1;
      if (!edge) return C(wall);
      if (y === fd - 1 && x > 0 && x < w - 1) {
        if (z >= 1 && z <= 5) return x % 6 === 0 ? C(trim) : G(z === 5 ? '#d8f4ff' : '#8fd0f0');
        if (z === 0) return C(trim);
      }
      if (z >= h - 2) return C(trim);
      return C(wall);
    });
    // 条纹遮阳棚：沿整面墙（体素直接建模，不受四视图雕刻限制）
    for (let k = 0; k < 3; k++) v.box(0, fd + k, 7 - k, w - 1, fd + k, 7 - k, (x) => C(x % 4 < 2 ? aw1 : aw2));
    // 屋顶招牌（立柱 2px）
    const sx0 = 2, sx1 = w - 3, sy = Math.floor(fd / 2);
    v.box(sx0 + 1, sy, h, sx0 + 2, sy + 1, h + 1, C('#5b6075'));
    v.box(sx1 - 2, sy, h, sx1 - 1, sy + 1, h + 1, C('#5b6075'));
    const signC = H(rng.pick(['#ff4d5e', '#ffd34d', '#3fcf6b', '#ff7ac8', '#3d8bff']));
    v.box(sx0, sy, h + 2, sx1, sy + 1, h + 6, (x, y, z) => ((z === h + 4 && x % 3 !== 0 && x > sx0 + 1 && x < sx1 - 1) ? E('#ffffff') : C(z === h + 2 || z === h + 6 ? MG.tone(signC, -0.25) : signC)));
    return { v, wall, top: h };
  }

  // ================= 摩天大楼（沿用原版无黑线体素像素风，降低窗户密度并优化幕墙/反光/大堂/屋顶细节） =================
  const TOWER_PALS = [
    { glass: '#3b78b8', frame: '#eef1f8', roof: '#a5adc4' }, // 经典钴蓝 × 奶油白框
    { glass: '#2f9499', frame: '#ff968a', roof: '#9ea6bd' }, // 翡翠青 × 珊瑚粉框
    { glass: '#356da3', frame: '#ffda6e', roof: '#a2a9bf' }, // 湖蓝 × 暖阳黄框
    { glass: '#5c54a8', frame: '#ddd4ff', roof: '#9b9cb8' }, // 蓝紫 × 薰衣草框
    { glass: '#378f7c', frame: '#d4f5e8', roof: '#98ada8' }, // 碧青 × 薄荷白框
  ];
  let towerIdx = 0;

  // 对称排布较宽的幕墙窗格（竖柱 2px 宽，符合 skill 细部件 ≥2px 防旋转闪烁规则）
  function towerBays(len, cornerW) {
    const inner = len - cornerW * 2;
    const count = len >= 50 ? 4 : len >= 36 ? 3 : len >= 22 ? 2 : 1;
    const pillar = 2;
    const bw = Math.floor((inner - pillar * (count - 1)) / count);
    if (bw < 3) return [[cornerW, Math.max(2, inner)]];
    const used = bw * count + pillar * (count - 1);
    const start = Math.floor((len - used) * 0.5);
    const out = [];
    for (let i = 0; i < count; i++) out.push([start + i * (bw + pillar), bw]);
    return out;
  }

  function tower(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 14);
    const pal = TOWER_PALS[towerIdx++ % TOWER_PALS.length];
    const tint = H(pal.glass), tintDeep = MG.tone(tint, -0.18), tintTop = MG.tone(tint, 0.14);
    const hi = MG.tone(tint, 0.56), hiSoft = MG.tone(tint, 0.34);
    const frameC = H(pal.frame), frameMid = MG.tone(frameC, -0.12), frameDark = MG.tone(frameC, -0.26);
    const baseC = MG.tone(frameC, -0.32), roofC = H(pal.roof), roofEdge = MG.tone(roofC, -0.15);
    const litC = H('#ffe47d'), litTop = H('#fff4b8');
    const seed = rng.int(1, 1e6);
    const isLarge = w >= 48;

    const in1 = isLarge ? 5 : 3;
    const in2 = isLarge ? 10 : 6;
    const zA = Math.floor(h * 0.46), zB = Math.floor(h * 0.78);
    const tiers = [[0, zA, 0], [zA, zB, in1], [zB, h, in2]];
    const floorH = isLarge ? 8 : 7;   // 原版为 4，放宽至 7–8px，清爽不密集
    const lobbyH = isLarge ? 8 : 7;

    for (let ti = 0; ti < tiers.length; ti++) {
      const [z0, z1, inset] = tiers[ti];
      const x0 = inset, y0 = inset, x1 = w - 1 - inset, y1 = d - 1 - inset;
      const ww = x1 - x0 + 1, dd = y1 - y0 + 1;
      const cw = ww >= 40 ? 3 : 2; // 稳重外角柱（2–3px）
      const baysX = towerBays(ww, cw), baysY = towerBays(dd, cw);
      const bodyStart = ti === 0 ? lobbyH : z0 + 1;

      v.box(x0, y0, z0, x1, y1, z1 - 1, (x, y, z) => {
        const lx = x - x0, ly = y - y0;
        const onX = lx === 0 || lx === ww - 1, onY = ly === 0 || ly === dd - 1;
        const edge = onX || onY;
        if (z === z1 - 1) {
          if (edge) return C(frameC);
          if (lx === 1 || lx === ww - 2 || ly === 1 || ly === dd - 2) return C(roofEdge);
          return C(roofC);
        }
        if (!edge) return C(tint);

        const faceId = lx === 0 ? 0 : lx === ww - 1 ? 1 : ly === 0 ? 2 : 3;
        const t = onX ? ly : lx, len = onX ? dd : ww;
        // 粗壮外角柱
        if (t < cw || t >= len - cw) {
          if (z === z1 - 2) return C(frameC);
          return C((lx === 0 || lx === ww - 1) && (ly === 0 || ly === dd - 1) ? frameC : frameMid);
        }
        // 每段顶层檐口横梁（2px，带下沿阴影层次）
        if (z === z1 - 2) return C(frameC);
        if (z === z1 - 3) return C(frameDark);
        if (ti > 0 && z === z0) return C(frameDark);

        // 一楼挑高大堂
        if (ti === 0 && z < lobbyH) {
          if (z === lobbyH - 1) return C(frameC);
          if (z === lobbyH - 2) return C(frameDark);
          if (z === 0) return C(baseC);
          if (faceId === 3) {
            const dw = isLarge ? 14 : 8, dl = Math.floor((ww - dw) * 0.5);
            if (t >= dl && t < dl + dw && z <= lobbyH - 3) {
              if (t === Math.floor(ww * 0.5) || t === Math.floor(ww * 0.5) - 1) return C(frameMid);
              return G(z === lobbyH - 3 ? hi : '#a8e4ff');
            }
          }
          const bays = onX ? baysY : baysX;
          for (const [bx, bw] of bays) {
            if (t >= bx && t < bx + bw && z >= 1 && z <= lobbyH - 3) {
              return G(z >= lobbyH - 4 ? hiSoft : '#7bc7eb');
            }
          }
          return C(baseC);
        }

        // 标准楼层：2px 简洁楼板横梁 + 5–6px 宽敞通透幕墙玻璃
        const rz = z - bodyStart;
        const fl = Math.floor(rz / floorH), fz = rz % floorH;
        const winH = floorH - 2;
        if (fz === 0) return C(frameC);
        if (fz === floorH - 1) return C(frameDark);
        // 顶部不足半层时留实墙避免截断碎窗
        if (z >= z1 - 4) return C(frameMid);

        const bays = onX ? baysY : baysX;
        for (let bi = 0; bi < bays.length; bi++) {
          const [bx, bw] = bays[bi];
          if (t < bx || t >= bx + bw) continue;
          // 整扇窗统一亮灯（干净成块，无 1px 碎点）
          if (MG.hash(faceId * 17 + bi, fl + ti * 11, 3, seed) < 0.14) {
            return E(fz >= winH ? litTop : litC);
          }
          // 贯通整栋楼的宽幅柔和斜向天空反光带（取代原版高频细条纹）
          const diag = ((t + Math.floor(z * 0.65) + faceId * 11) % 34 + 34) % 34;
          if (diag >= 0 && diag <= 2) return G(hi);
          if (diag === 3 || diag === 7) return G(hiSoft);
          // 窗内上下柔和双阶渐变
          if (fz >= winH) return G(tintTop);
          if (fz === 1) return G(tintDeep);
          return G(tint);
        }
        return C(frameMid);
      });
    }

    // 屋顶女儿墙（1px 立体收边）
    const topX0 = in2, topX1 = w - 1 - in2, topY0 = in2, topY1 = d - 1 - in2;
    v.box(topX0, topY0, h, topX1, topY1, h, (x, y) => ((x === topX0 || x === topX1 || y === topY0 || y === topY1) ? C(frameC) : undefined));

    // 正面大堂雨棚（简洁 2px 挑檐）
    const awW = isLarge ? 18 : 10, aw0 = Math.floor((w - awW) * 0.5);
    v.box(aw0, d - 1, lobbyH - 2, aw0 + awW - 1, d - 1, lobbyH - 1, C(frameC));

    // 屋顶优化细节：大塔楼交替配停机坪 / 退台机房+阶梯尖塔，全部 ≥2px 粗
    const cx = Math.floor(w * 0.5), cy = Math.floor(d * 0.5);
    const crownW = w - in2 * 2;
    if (isLarge && (towerIdx & 1) === 1) {
      const hr = Math.floor(crownW * 0.30);
      for (let y = cy - hr; y <= cy + hr; y++) for (let x = cx - hr; x <= cx + hr; x++) {
        const dd = Math.hypot(x - (cx - 0.5), y - (cy - 0.5));
        if (dd <= hr && dd >= hr - 1.5) v.set(x, y, h - 1, C('#e8edf7'));
        else if (dd < hr - 1.5) v.set(x, y, h - 1, C('#6c758c'));
      }
      v.box(cx - 4, cy - 4, h - 1, cx - 3, cy + 3, h - 1, E('#ffe066'));
      v.box(cx + 2, cy - 4, h - 1, cx + 3, cy + 3, h - 1, E('#ffe066'));
      v.box(cx - 3, cy - 1, h - 1, cx + 2, cy, h - 1, E('#ffe066'));
      // 角落两盏航空警示信标（2×2 粗）
      v.box(topX0 + 2, topY0 + 2, h, topX0 + 3, topY0 + 3, h + 4, (x, y, z) => (z === h + 4 ? E('#ff4242') : C('#d4d9e6')));
      roofProps(v, rng, topX0 + 2, topY1 - 6, topX1 - 2, topY1 - 2, h, false);
      return { v, wall: frameC, top: h + 5 };
    }
    // 阶梯机房盒 + 粗壮天线尖塔
    const pw = Math.max(8, Math.floor(crownW * 0.42)), p0 = Math.floor((w - pw) * 0.5), p1 = p0 + pw - 1;
    v.box(p0, p0, h, p1, p1, h + 3, (x, y, z) => {
      const edge = x === p0 || x === p1 || y === p0 || y === p1;
      if (z === h + 3) return C(edge ? frameC : roofC);
      if (edge && z === h + 1 && ((x + y) % 3 !== 0)) return G(tint);
      return C(frameMid);
    });
    v.box(cx - 2, cy - 2, h + 4, cx + 1, cy + 1, h + 5, C(frameC));
    v.box(cx - 1, cy - 1, h + 6, cx, cy, h + 11, C('#d8dceb'));
    v.box(cx - 1, cy - 1, h + 12, cx, cy, h + 13, E('#ff3b3b'));
    if (isLarge) roofProps(v, rng, topX0 + 2, topY0 + 2, topX1 - 2, p0 - 2, h, false);
    return { v, wall: frameC, top: h + 13 };
  }

  // ================= 新增多样化市中心建筑（同为无黑线柔和体素风） =================
  // 双子塔：宽裙楼 + 左右双塔 + 中段发光空中连廊
  function twinTower(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 14);
    const pal = TOWER_PALS[towerIdx++ % TOWER_PALS.length];
    const tint = H(pal.glass), tintD = MG.tone(tint, -0.18), hi = MG.tone(tint, 0.52);
    const frame = H(pal.frame), frameM = MG.tone(frame, -0.12), frameD = MG.tone(frame, -0.26);
    const roofC = H(pal.roof), seed = rng.int(1, 1e6);
    const podH = 14, gap = 8, tw = Math.floor((w - gap - 4) * 0.5);
    // 裙楼
    v.box(0, 0, 0, w - 1, d - 1, podH - 1, (x, y, z) => {
      const edge = x === 0 || x === w - 1 || y === 0 || y === d - 1;
      if (z === podH - 1) return C(edge ? frame : roofC);
      if (!edge) return C(frameM);
      if (z === podH - 2 || z === 0) return C(frameD);
      if (z >= 2 && z <= podH - 4 && ((x + y) % 8 >= 2)) return G(z >= podH - 5 ? hi : '#7bc7eb');
      return C(frameM);
    });
    // 左右两座对称塔楼
    const spans = [[2, 2 + tw - 1], [w - 2 - tw, w - 3]];
    const ty0 = 4, ty1 = d - 5, td = ty1 - ty0 + 1;
    const bx = towerBays(tw, 2), by = towerBays(td, 2);
    for (let si = 0; si < 2; si++) {
      const [x0, x1] = spans[si];
      const th = si === 0 ? h : h - 4; // 轻微高低差更灵动
      v.box(x0, ty0, podH, x1, ty1, th - 1, (x, y, z) => {
        const lx = x - x0, ly = y - ty0, onX = lx === 0 || lx === tw - 1, onY = ly === 0 || ly === td - 1;
        if (z === th - 1) return C(onX || onY ? frame : roofC);
        if (!onX && !onY) return C(tint);
        const t = onX ? ly : lx, len = onX ? td : tw;
        if (t < 2 || t >= len - 2 || z === th - 2) return C(frame);
        const rz = z - podH, fl = Math.floor(rz / 7), fz = rz % 7;
        if (fz === 0) return C(frame);
        if (fz === 6) return C(frameD);
        const bays = onX ? by : bx;
        for (let bi = 0; bi < bays.length; bi++) {
          const [b0, bw] = bays[bi];
          if (t < b0 || t >= b0 + bw) continue;
          if (MG.hash(si * 31 + bi, fl, onX ? 1 : 2, seed) < 0.16) return E('#ffe47d');
          const dg = (t + Math.floor(z * 0.6)) % 28;
          return G(dg <= 2 ? hi : fz === 1 ? tintD : tint);
        }
        return C(frameM);
      });
      const mx = Math.floor((x0 + x1) * 0.5), my = Math.floor((ty0 + ty1) * 0.5);
      v.box(mx - 1, my - 1, th, mx, my, th + 10, C('#dce0ee'));
      v.box(mx - 1, my - 1, th + 11, mx, my, th + 12, E('#ff3b3b'));
    }
    // 发光空中连廊（下方通透见天光！）
    const bz0 = Math.floor(h * 0.56), bz1 = bz0 + 6;
    const by0 = Math.floor(d * 0.5) - 4, by1 = Math.floor(d * 0.5) + 3;
    v.box(spans[0][1] + 1, by0, bz0, spans[1][0] - 1, by1, bz1, (x, y, z) => {
      if (z === bz0 || z === bz1) return C(frame);
      if (y === by0 || y === by1) return (z >= bz0 + 2 && z <= bz1 - 2) ? E('#c8f4ff') : C(frameM);
      return C(tint);
    });
    return { v, wall: frame, top: h + 12 };
  }

  // L 形现代大厦（高低双翼 + 转角空中花园露台）
  function lBuilding(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 8);
    const wall = H(rng.pick(['#f2e9dc', '#d4f0e4', '#d8e8ff', '#ffd9c2', '#e8dcff', '#ffe8a8']));
    const trim = MG.tone(wall, -0.18), trimD = MG.tone(wall, -0.3), gl = H('#3d75a8'), glHi = H('#a6e3ff');
    const roofC = H('#9ea6bd'), seed = rng.int(1, 1e6);
    const wing = (x0, y0, x1, y1, zTop, tag) => {
      const ww = x1 - x0 + 1, dd = y1 - y0 + 1;
      const bx = towerBays(ww, 2), by = towerBays(dd, 2);
      v.box(x0, y0, 0, x1, y1, zTop - 1, (x, y, z) => {
        const lx = x - x0, ly = y - y0, onX = lx === 0 || lx === ww - 1, onY = ly === 0 || ly === dd - 1;
        if (z === zTop - 1) return C(onX || onY ? trim : roofC);
        if (!onX && !onY) return C(wall);
        const t = onX ? ly : lx, len = onX ? dd : ww;
        if (t < 2 || t >= len - 2) return C(wall);
        if (z < 6) return z === 5 ? C(trimD) : z >= 1 && (t % 7 >= 2) ? G('#8ad0f0') : C(trimD);
        const fz = (z - 6) % 7, fl = Math.floor((z - 6) / 7);
        if (fz === 0) return C(trim);
        if (fz >= 2 && fz <= 5 && z < zTop - 2) {
          const bays = onX ? by : bx;
          for (let bi = 0; bi < bays.length; bi++) {
            const [b0, bw] = bays[bi];
            if (t < b0 || t >= b0 + bw) continue;
            if (MG.hash(tag * 23 + bi, fl, onX ? 1 : 2, seed) < 0.17) return E('#ffe47d');
            return G((t + z) % 24 <= 1 ? glHi : gl);
          }
        }
        return C(wall);
      });
      v.box(x0, y0, zTop, x1, y1, zTop, (x, y) => ((x === x0 || x === x1 || y === y0 || y === y1) ? C(trim) : undefined));
    };
    const cutX = Math.floor(w * 0.48), cutY = Math.floor(d * 0.46), hLow = Math.floor(h * 0.62);
    wing(0, 0, w - 1, cutY, h, 1);          // 后排高主楼
    wing(0, cutY - 1, cutX, d - 1, hLow, 2); // 左侧矮副翼
    // 副翼屋顶绿化小露台 + 迷你树丛
    v.box(3, cutY + 2, hLow - 1, cutX - 3, d - 4, hLow - 1, C('#64bf56'));
    v.ellipsoid(Math.floor(cutX * 0.5), Math.floor((cutY + d) * 0.5), hLow + 2, 3.2, 3.2, 2.5, C('#4eb857'));
    // 内角地面小庭院矮坛 + 树
    v.box(cutX + 2, cutY + 2, 0, w - 3, d - 3, 1, (x, y, z) => C(z === 1 && x > cutX + 3 && x < w - 4 && y > cutY + 3 && y < d - 4 ? '#72cc5e' : '#c9c5d4'));
    const tx = Math.floor((cutX + w) * 0.5), ty = Math.floor((cutY + d) * 0.5);
    v.box(tx, ty, 2, tx + 1, ty + 1, 5, C('#8a5a3b'));
    v.ellipsoid(tx + 0.5, ty + 0.5, 8, 4, 4, 3.4, C('#59cf69'));
    roofProps(v, rng, 3, 3, w - 4, cutY - 3, h, false);
    return { v, wall, top: h + 6 };
  }

  // 圆柱玻璃大厦（真圆截面 + 环形带状玻璃幕墙 + 观景圆冠）
  function cylTower(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 14);
    const pal = TOWER_PALS[towerIdx++ % TOWER_PALS.length];
    const tint = H(pal.glass), tintD = MG.tone(tint, -0.18), hi = MG.tone(tint, 0.55);
    const frame = H(pal.frame), frameD = MG.tone(frame, -0.24), roofC = H(pal.roof);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5, r0 = Math.min(w, d) * 0.47;
    const zMid = Math.floor(h * 0.72), seed = rng.int(1, 1e6);
    const drum = (z0, z1, r) => {
      for (let z = z0; z < z1; z++) {
        const fz = z % 7, fl = Math.floor(z / 7);
        for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
          const dd = Math.hypot(x - cx, y - cy);
          if (dd > r) continue;
          const rim = dd > r - 1.3;
          if (z === z1 - 1) { v.set(x, y, z, C(rim ? frame : roofC)); continue; }
          if (!rim) { v.set(x, y, z, C(tint)); continue; }
          if (z < 6) { v.set(x, y, z, z === 5 ? C(frame) : z === 0 ? C(frameD) : G('#9adcf8')); continue; }
          if (fz === 0 || z === z1 - 2) { v.set(x, y, z, C(frame)); continue; }
          if (fz === 6) { v.set(x, y, z, C(frameD)); continue; }
          const ang = Math.atan2(y - cy, x - cx);
          const seg = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12);
          const frac = (((ang + Math.PI) / (Math.PI * 2)) * 12) - seg;
          if (frac < 0.14) { v.set(x, y, z, C(frame)); continue; }
          if (MG.hash(seg, fl, z0, seed) < 0.15) { v.set(x, y, z, E('#ffe680')); continue; }
          const sheen = Math.abs(Math.sin(ang + 0.9 + z * 0.025));
          v.set(x, y, z, G(sheen > 0.92 ? hi : fz === 1 ? tintD : tint));
        }
      }
    };
    drum(0, zMid, r0);
    drum(zMid, h, r0 * 0.72);
    // 顶部圆环装饰 + 尖塔
    v.cylinder(cx, cy, h, h + 1, r0 * 0.45, C(frame));
    v.box(Math.floor(cx), Math.floor(cy), h + 2, Math.floor(cx) + 1, Math.floor(cy) + 1, h + 11, C('#dce0ee'));
    v.box(Math.floor(cx), Math.floor(cy), h + 12, Math.floor(cx) + 1, Math.floor(cy) + 1, h + 13, E('#ff3b3b'));
    return { v, wall: frame, top: h + 13 };
  }

  // 百货商场（宽扁体量 + 大橱窗 + 屋顶拱形采光天窗 + 醒目霓虹招牌）
  function mall(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 12);
    const wall = H(rng.pick(['#f5efe4', '#ffe0c4', '#dceeff', '#f7dce8']));
    const acc = H(rng.pick(['#ff5964', '#3898ff', '#ff9f1c', '#2ec4b6', '#8d6bff']));
    const trim = MG.tone(wall, -0.22), roofC = H('#c4cad9');
    v.box(0, 0, 0, w - 1, d - 4, h - 1, (x, y, z) => {
      const fd = d - 3, edge = x === 0 || x === w - 1 || y === 0 || y === fd - 1;
      if (z === h - 1) return C(edge ? acc : roofC);
      if (!edge) return C(wall);
      if (z === h - 2 || z === h - 3) return C(acc);
      if (z === Math.floor(h * 0.5)) return C(trim);
      if (z >= 2 && z <= h - 5 && ((x + y) % 10 >= 2)) {
        const isFront = y === fd - 1;
        if (isFront && Math.abs(x - w * 0.5) < 7 && z < 10) return E('#ffe89e'); // 温暖主入口
        return G((x + z) % 18 <= 1 ? '#d8f6ff' : '#5aa6d6');
      }
      return C(wall);
    });
    // 正面宽幅彩色雨棚
    const fd = d - 3;
    for (let k = 0; k < 3; k++) v.box(4, fd + k, 10 - k, w - 5, fd + k, 10 - k, (x) => C(x % 6 < 3 ? acc : 0xffffff));
    // 屋顶采光玻璃天窗（3 层拱起）
    const sx0 = 8, sx1 = w - 9, sy0 = 6, sy1 = fd - 7;
    for (let k = 0; k < 3; k++) {
      v.box(sx0 + k, sy0 + k * 2, h + k, sx1 - k, sy1 - k * 2, h + k, (x) => (x % 6 === 0 ? C('#eef2fa') : G(k === 2 ? '#c2eeff' : '#6ec2eb')));
    }
    // 屋顶醒目彩色发光招牌（立柱 ≥2px）
    const bx0 = Math.floor(w * 0.22), bx1 = Math.floor(w * 0.78), by = fd - 3;
    v.box(bx0 + 2, by, h, bx0 + 3, by + 1, h + 2, C('#5e657d'));
    v.box(bx1 - 3, by, h, bx1 - 2, by + 1, h + 2, C('#5e657d'));
    v.box(bx0, by, h + 3, bx1, by + 1, h + 10, (x, y, z) => {
      if (z === h + 3 || z === h + 10 || x === bx0 || x === bx1) return C(MG.tone(acc, -0.25));
      if ((z === h + 6 || z === h + 7) && x > bx0 + 2 && x < bx1 - 2 && ((x - bx0) % 4 !== 0)) return E('#fff8c4');
      return C(acc);
    });
    return { v, wall, top: h + 10 };
  }

  // 加油站（高爆刷分建筑！彩色顶棚 + 四根粗柱 + 油泵 + 便利店 + 红色储油罐）
  function gasStation(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 4);
    const brand = H(rng.pick(['#f03e3e', '#ff7b00', '#1c9e8c']));
    const hi = H('#ffe052'), cream = H('#f5f3eb'), dark = H('#4a5066');
    // 后侧迷你便利店
    v.box(1, 1, 0, w - 2, 9, 10, (x, y, z) => {
      const edge = x === 1 || x === w - 2 || y === 1 || y === 9;
      if (z === 10) return C(edge ? brand : '#d4d8e4');
      if (!edge) return C(cream);
      if (z === 8 || z === 9) return C(brand);
      if (y === 9 && z >= 2 && z <= 6 && x > 4 && x < w - 5 && x % 7 !== 0) return E('#dff6ff');
      return C(cream);
    });
    // 两侧醒目危险红黄条纹储油罐（视觉提示：可大爆炸！）
    v.cylinder(5, 5, 11, 15, 3.2, (x, y, z) => (z === 13 ? E(hi) : C('#e63946')));
    v.cylinder(12, 5, 11, 15, 3.2, (x, y, z) => (z === 13 ? E(hi) : C('#e63946')));
    // 4 根 2×2 顶棚立柱（下方完全镂空见光）
    const py0 = 13, py1 = d - 4;
    for (const px of [5, w - 7]) for (const py of [py0, py1]) v.box(px, py, 0, px + 1, py + 1, 9, C('#eef1f7'));
    // 2 组彩色油泵岛
    for (const px of [Math.floor(w * 0.34), Math.floor(w * 0.66)]) {
      const my = Math.floor((py0 + py1) * 0.5);
      v.box(px - 2, my - 2, 0, px + 1, my + 2, 0, C('#9ea4b8'));
      v.box(px - 1, my - 1, 1, px, my + 1, 4, (x, y, z) => (z === 3 ? E('#fff2a0') : C(brand)));
    }
    // 醒目宽大加油站顶棚 + 发光灯带
    v.box(1, 11, 10, w - 2, d - 2, 13, (x, y, z) => {
      const edge = x === 1 || x === w - 2 || y === 11 || y === d - 2;
      if (z === 13) return C(edge ? brand : '#eef1f8');
      if (z === 10 && !edge && ((x + y) % 8 === 0)) return E('#fffbe0');
      if (edge && z === 11) return E(hi);
      return C(brand);
    });
    // 角落标志杆
    v.box(w - 5, d - 3, 0, w - 4, d - 2, h + 2, (x, y, z) => (z >= h ? E(hi) : C(dark)));
    return { v, wall: brand, top: h + 2, explosive: true, label: '加油站大爆炸!' };
  }

  // 穹顶体育馆（超大地标！椭圆看台 + 竖向肋柱 + 发光 LED 环 + 柔和圆顶）
  function stadium(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h + 4);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5, rx = w * 0.48, ry = d * 0.48;
    const shell = H('#edf0f7'), shellD = H('#c4cbe0'), acc = H('#3d9df2'), domeC = H('#b8e2fa'), domeRib = H('#f7f9fc');
    const bowlH = Math.floor(h * 0.52);
    for (let z = 0; z < bowlH; z++) {
      const flare = 0.88 + 0.12 * (z / bowlH);
      for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
        const nx = (x - cx) / (rx * flare), ny = (y - cy) / (ry * flare);
        const rr = Math.hypot(nx, ny);
        if (rr > 1) continue;
        if (z < bowlH - 2 && rr < 0.72) continue;
        if (rr > 0.93) {
          const ang = Math.atan2(ny, nx);
          const rib = Math.abs(Math.sin(ang * 12)) > 0.92;
          if (z === bowlH - 1 || z === bowlH - 2) v.set(x, y, z, C(acc));
          else if (z === bowlH - 4) v.set(x, y, z, E('#ffe47d')); // 发光环带
          else if (rib) v.set(x, y, z, C(shell));
          else if (z >= 4 && z <= bowlH - 6 && z % 5 >= 1) v.set(x, y, z, G('#4d88c4'));
          else v.set(x, y, z, C(shellD));
        } else {
          v.set(x, y, z, C('#8c96b0'));
        }
      }
    }
    // 柔和肋骨穹顶（中间留圆形采光天窗，符合 Cauchy-Schwarz 扁圆比例）
    const domeH = h - bowlH;
    for (let dz = 0; dz <= domeH; dz++) {
      const t = dz / domeH;
      const rrMax = Math.sqrt(Math.max(0, 1 - t * t * 0.92));
      for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
        const nx = (x - cx) / (rx * 0.96), ny = (y - cy) / (ry * 0.96);
        const rr = Math.hypot(nx, ny);
        if (rr > rrMax) continue;
        const ang = Math.atan2(ny, nx);
        if (t > 0.88) { v.set(x, y, bowlH + dz, E('#fff8cc')); continue; }
        const isRib = Math.abs(Math.sin(ang * 8)) > 0.93 || Math.abs(rr - rrMax) < 0.08;
        v.set(x, y, bowlH + dz, isRib ? C(domeRib) : G(dz % 3 === 0 ? '#a2d7f5' : domeC));
      }
    }
    return { v, wall: shell, top: h, landmark: true, label: '体育馆倒塌!' };
  }

  // 观光电视塔（超高地标！四脚拱座 + 细长主干 + 发光圆形观景球舱 + 红白发射塔尖）
  function tvTower(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const red = H('#f25252'), white = H('#f4f6fc'), gray = H('#b8c0d4'), podG = H('#66c7f4');
    // 圆形底座广场裙楼
    v.cylinder(cx, cy, 0, 7, 17, (x, y, z) => {
      const dd = Math.hypot(x - cx, y - cy);
      if (z === 7) return C(dd > 15 ? red : '#d8deeb');
      if (dd > 15.5 && z >= 2 && z <= 5) return G('#8fd8ff');
      return C(white);
    });
    // 四条粗壮斜撑塔腿（z = 8..34，中间通透见光！）
    for (let z = 8; z <= 34; z++) {
      const t = (z - 8) / 26;
      const off = 11 * (1 - t * 0.68);
      const r = 3.2 - t * 0.9;
      const col = C(Math.floor(z / 5) % 2 === 0 ? red : white);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        v.box(cx + sx * off - r, cy + sy * off - r, z, cx + sx * off + r, cy + sy * off + r, z, col);
      }
      if (z === 20) v.cylinder(cx, cy, z, z + 2, 10, C(white));
    }
    // 主塔筒（z = 34..h-22）
    const podZ = Math.floor(h * 0.56);
    for (let z = 34; z < h - 22; z++) {
      const r = z < podZ ? 4.4 : 3.2;
      v.cylinder(cx, cy, z, z, r, C(Math.floor(z / 6) % 2 === 0 ? red : white));
    }
    // 主观景飞碟舱（发光环形全景窗！）
    for (let dz = -6; dz <= 6; dz++) {
      const t = dz / 6;
      const r = 14.5 * Math.sqrt(Math.max(0.18, 1 - t * t * 0.78));
      v.cylinder(cx, cy, podZ + dz, podZ + dz, r, (x, y) => {
        const dd = Math.hypot(x - cx, y - cy);
        if (Math.abs(dz) <= 2 && dd > r - 1.5) return (Math.floor(Math.atan2(y - cy, x - cx) * 6) & 1) ? E('#fff0a0') : G(podG);
        if (Math.abs(dz) === 3 && dd > r - 1.5) return C(red);
        return C(white);
      });
    }
    // 上层小观景舱
    const upZ = podZ + 18;
    v.cylinder(cx, cy, upZ - 3, upZ + 3, 8.5, (x, y, z) => {
      const dd = Math.hypot(x - cx, y - cy);
      if (Math.abs(z - upZ) <= 1 && dd > 7) return E('#b8f2ff');
      return C(z === upZ + 3 ? red : white);
    });
    // 红白广播尖针（2×2 粗不闪烁）
    v.box(Math.floor(cx), Math.floor(cy), h - 22, Math.floor(cx) + 1, Math.floor(cy) + 1, h - 3, (x, y, z) => C(Math.floor(z / 4) % 2 === 0 ? red : gray));
    v.box(Math.floor(cx) - 1, Math.floor(cy) - 1, h - 3, Math.floor(cx) + 2, Math.floor(cy) + 2, h - 1, E('#ff3b3b'));
    return { v, wall: red, top: h, landmark: true, pts: 1600, label: '电视塔倒塌!' };
  }

  // ================= 世界著名地标 & 风情大区建筑（全员无黑线柔和体素风） =================

  // 1. 埃菲尔铁塔（巴黎：四脚弧形铁艺拱座 + 两层发光观景台 + 细长镂空塔身 + 暖金灯塔尖）
  function eiffel(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const iron = H('#917c66'), ironD = H('#6e5c4a'), ironL = H('#b59f86'), baseS = H('#d9d0be');
    // 四角石砌基墩
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      v.box(cx + sx * 16 - 5, cy + sy * 16 - 5, 0, cx + sx * 16 + 5, cy + sy * 16 + 5, 4, C(baseS));
    }
    // 底层四条弧形斜腿 + 经典半圆拱门 (z = 4..32)
    for (let z = 4; z <= 32; z++) {
      const t = (z - 4) / 28;
      const off = 16 * Math.pow(1 - t * 0.44, 1.25);
      const r = 4.3 - t * 1.1;
      const col = (z % 5 === 0) ? C(ironL) : (z % 2 === 0 ? C(iron) : C(ironD));
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        v.box(cx + sx * off - r, cy + sy * off - r, z, cx + sx * off + r, cy + sy * off + r, z, col);
      }
      // 四面半圆拱券装饰 (z = 16..27)
      if (z >= 16 && z <= 27) {
        const at = (z - 16) / 11;
        const span = Math.round(off * (0.95 - Math.sqrt(Math.max(0, 1 - (1 - at) * (1 - at))) * 0.65));
        for (const s of [-1, 1]) {
          if (at > 0.72) {
            v.box(cx - off, cy + s * (off - 1) - 1, z, cx + off, cy + s * (off - 1) + 1, z, C(ironL));
            v.box(cx + s * (off - 1) - 1, cy - off, z, cx + s * (off - 1) + 1, cy + off, z, C(ironL));
          } else {
            for (const end of [-1, 1]) {
              v.box(cx + end * (off - span), cy + s * (off - 1) - 1, z, cx + end * off, cy + s * (off - 1) + 1, z, C(ironL));
              v.box(cx + s * (off - 1) - 1, cy + end * (off - span), z, cx + s * (off - 1) + 1, cy + end * off, z, C(ironL));
            }
          }
        }
      }
    }
    // 第一层观景平台 (z = 30..34, 中空!)
    for (let z = 30; z <= 34; z++) {
      v.box(cx - 14, cy - 14, z, cx + 14, cy + 14, z, (x, y) => {
        const ax = Math.abs(x - cx), ay = Math.abs(y - cy);
        if (ax < 6.5 && ay < 6.5) return 0;
        const rim = ax > 12.5 || ay > 12.5;
        if (rim && z === 32 && ((Math.round(x + y)) % 4 === 0)) return E('#ffe999');
        return C(rim ? ironL : ironD);
      });
    }
    // 中段四腿收拢 (z = 35..61)
    for (let z = 35; z <= 61; z++) {
      const t = (z - 35) / 26;
      const off = 9.2 * (1 - t * 0.45);
      const r = 3.0 - t * 0.7;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        v.box(cx + sx * off - r, cy + sy * off - r, z, cx + sx * off + r, cy + sy * off + r, z, C(z % 4 === 0 ? ironL : iron));
      }
      if (z % 8 === 0) {
        v.box(cx - off, cy - off, z, cx + off, cy + off, z, (x, y) => (Math.abs(x - cx) > off - 1.5 || Math.abs(y - cy) > off - 1.5) ? C(ironD) : undefined);
      }
    }
    // 第二层观景平台 (z = 60..64)
    v.box(cx - 9, cy - 9, 60, cx + 9, cy + 9, 64, (x, y, z) => {
      const rim = Math.abs(x - cx) > 7.5 || Math.abs(y - cy) > 7.5;
      if (rim && z === 62 && (Math.round(x + y) & 1)) return E('#ffe999');
      return C(rim ? ironL : iron);
    });
    // 上段纤细收尖塔身 (z = 65..98)
    for (let z = 65; z <= 98; z++) {
      const t = (z - 65) / 33;
      const hw = Math.max(2.0, 5.2 - t * 3.1);
      v.box(cx - hw, cy - hw, z, cx + hw, cy + hw, z, (x, y) => {
        if (z % 7 === 0 && (Math.abs(x - cx) > hw - 1 || Math.abs(y - cy) > hw - 1)) return E('#ffe699');
        return C((z % 3 === 0) ? ironL : iron);
      });
    }
    // 顶层发光观景灯笼 + 2×2 广播尖针
    v.cylinder(cx, cy, 98, 104, 4.2, (x, y, z) => (z >= 100 && z <= 102 && Math.hypot(x - cx, y - cy) > 3.0) ? E('#fff4b8') : C(ironL));
    v.box(Math.floor(cx), Math.floor(cy), 105, Math.floor(cx) + 1, Math.floor(cy) + 1, h - 3, C(ironL));
    v.box(Math.floor(cx) - 1, Math.floor(cy) - 1, h - 3, Math.floor(cx) + 2, Math.floor(cy) + 2, h - 1, E('#ffdf66'));
    return { v, wall: iron, top: h, landmark: true, pts: 2000, label: '埃菲尔铁塔倒塌!' };
  }

  // 2. 自由女神像（纽约：星形石堡基座 + 古典高台 + 薄荷铜绿长袍 + 七芒星冠 + 发光黄金火炬）
  function liberty(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const stone = H('#d9ccb4'), stoneD = H('#b8aa92'), stoneL = H('#ebe1cc');
    const cop = H('#5fd1b5'), copD = H('#43a990'), copL = H('#8ae8d0');
    // 八芒星形石堡底座 (z = 0..8)
    for (let z = 0; z <= 8; z++) {
      const rBase = 17 - z * 0.25;
      for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
        const dx = x - cx, dy = y - cy, rr = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const starR = rBase * (0.76 + 0.24 * Math.abs(Math.cos(ang * 4)));
        if (rr <= starR) v.set(x, y, z, C(z === 8 ? stoneL : rr > starR - 1.5 ? stoneD : stone));
      }
    }
    // 古典多层花岗岩基座 (z = 9..33)
    v.box(cx - 10, cy - 10, 9, cx + 10, cy + 10, 14, C(stoneD));
    v.box(cx - 8, cy - 8, 15, cx + 8, cy + 8, 29, (x, y, z) => {
      const edge = Math.abs(x - cx) > 7 || Math.abs(y - cy) > 7;
      if (edge && z >= 20 && z <= 25 && (Math.abs(x - cx) < 2 || Math.abs(y - cy) < 2)) return C('#6d655a');
      return C(edge && z % 4 === 0 ? stoneL : stone);
    });
    v.box(cx - 9.5, cy - 9.5, 30, cx + 9.5, cy + 9.5, 33, C(stoneL));
    // 铜绿长袍裙身 (z = 34..66, 竖向褶皱)
    for (let z = 34; z <= 66; z++) {
      const t = (z - 34) / 32;
      const rx = 6.6 - t * 1.4 + (t > 0.72 ? (t - 0.72) * 3.2 : 0);
      const ry = 6.2 - t * 1.6;
      v.cylinder(cx, cy, z, z, Math.max(rx, ry), (x, y) => {
        const nx = (x - cx) / rx, ny = (y - cy) / ry;
        if (nx * nx + ny * ny > 1) return 0;
        const fold = Math.sin(Math.atan2(ny, nx) * 7 + t * 2.2);
        return C(fold > 0.45 ? copL : fold < -0.45 ? copD : cop);
      });
    }
    // 左手怀抱《独立宣言》书板 (x < cx, y > cy)
    v.box(cx - 8.5, cy + 0.5, 53, cx - 3.5, cy + 6.0, 62, (x, y, z) => C(x <= cx - 7.5 || y >= cy + 5.0 ? copL : copD));
    v.box(cx - 8.0, cy + 5.8, 55, cx - 4.2, cy + 6.4, 60, E('#fff0b8'));
    // 头部与七芒放射王冠 (z = 67..79)
    v.ellipsoid(cx, cy + 0.4, 71, 4.1, 4.3, 4.5, (x, y, z) => (z === 71 && y > cy + 3.5 && Math.abs(Math.abs(x - cx) - 1.5) < 0.7) ? C(copD) : C(cop));
    v.cylinder(cx, cy, 74, 76, 4.7, C(copL));
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.42;
      for (let r = 4; r <= 9; r++) {
        const sx = cx + Math.sin(a) * r, sy = cy + 1.5, sz = 75.5 + Math.cos(a) * (r - 2.5);
        v.box(sx - 0.6, sy - 0.8, sz - 0.6, sx + 0.6, sy + 0.8, sz + 0.6, C(r > 7 ? copL : cop));
      }
    }
    // 右臂高举黄金火炬 (x > cx, z = 62..97)
    for (let z = 62; z <= 84; z++) {
      const t = (z - 62) / 22;
      const ax = cx + 6.2 + t * 2.4, ay = cy + 1.2 + t * 1.6;
      v.box(ax - 1.7, ay - 1.7, z, ax + 1.7, ay + 1.7, z, C(t > 0.7 ? copL : cop));
    }
    const tx = cx + 8.6, ty = cy + 2.8;
    v.cylinder(tx, ty, 84, 87, 3.2, C('#f2c14e'));
    v.cylinder(tx, ty, 88, 89, 4.0, C('#ffd966'));
    v.ellipsoid(tx, ty, 92.5, 2.8, 2.8, 4.5, (x, y, z) => z > 94 ? E('#fffbe0') : z > 91 ? E('#ffe066') : E('#ff8822'));
    return { v, wall: cop, top: h, landmark: true, pts: 1900, label: '自由女神像倒塌!' };
  }

  // 3. 大本钟（伦敦：暖砂岩哥特方塔 + 四面发光巨型钟盘 + 蓝灰尖顶 + 金色顶灯）
  function bigben(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const sand = H('#e2c693'), sandD = H('#c2a26d'), sandL = H('#f2dcaf'), gold = H('#f2c14e');
    const roof = H('#3c566b'), roofL = H('#567c94');
    // 底座裙房 (z = 0..11)
    v.box(cx - 14, cy - 14, 0, cx + 14, cy + 14, 9, (x, y, z) => {
      const edge = Math.abs(x - cx) > 12.5 || Math.abs(y - cy) > 12.5;
      if (edge && z >= 2 && z <= 6 && (Math.round(x + y) % 5 === 0)) return G('#7bc8f2');
      return C(z === 9 ? sandL : sandD);
    });
    // 哥特竖棱主塔身 (z = 10..56)
    v.box(cx - 10, cy - 10, 10, cx + 10, cy + 10, 56, (x, y, z) => {
      const ax = Math.abs(x - cx), ay = Math.abs(y - cy);
      if (ax > 8.5 && ay > 8.5) return C(sandL); // 四角石柱
      if (ax > 8.8 || ay > 8.8) {
        if (z % 11 === 0) return C(gold);
        const along = Math.round(ax > ay ? y - cy : x - cx);
        if (Math.abs(along) % 4 === 2 && z % 11 >= 3 && z % 11 <= 8) return G('#506a8a');
        return C(Math.abs(along) % 2 === 0 ? sand : sandD);
      }
      return C(sand);
    });
    // 巨型钟楼箱体 + 四面发光时钟 (z = 57..75)
    v.box(cx - 11.5, cy - 11.5, 57, cx + 11.5, cy + 11.5, 75, (x, y, z) => {
      const ax = Math.abs(x - cx), ay = Math.abs(y - cy);
      const dz = z - 66;
      if (z === 57 || z === 58 || z === 74 || z === 75) return C(gold);
      if (ax > 9.8 && ay > 9.8) return C(sandL);
      if (ax > 10.4 || ay > 10.4) {
        const u = ax > ay ? (y - cy) : (x - cx);
        const rr = Math.hypot(u, dz);
        if (rr <= 6.2) {
          // 深色指针（指向 10:10）与 12/3/6/9 刻度
          if (rr < 1.1) return C('#1e1d26');
          if (dz > 0 && Math.abs(u + dz * 0.9) < 0.85 && rr < 4.0) return C('#1e1d26');
          if (dz > 0 && Math.abs(u - dz * 0.65) < 0.75 && rr < 5.4) return C('#1e1d26');
          if (rr > 5.2 && (Math.abs(u) < 0.9 || Math.abs(dz) < 0.9)) return C('#3b2f24');
          return E('#fff8db');
        }
        if (rr <= 7.4) return C(gold);
        return C(sandD);
      }
      return C(sand);
    });
    // 阶梯蓝灰哥特尖顶 (z = 76..97)
    for (let z = 76; z <= 97; z++) {
      const t = (z - 76) / 21;
      const hw = Math.max(2.0, 10.5 * Math.pow(1 - t, 0.9));
      v.box(cx - hw, cy - hw, z, cx + hw, cy + hw, z, (x, y) => {
        const corner = Math.abs(x - cx) > hw - 1.2 && Math.abs(y - cy) > hw - 1.2;
        if (z === 86) return C(gold);
        return C(corner ? roofL : roof);
      });
    }
    // 顶部金色灯笼 (z = 98..103)
    v.box(cx - 2, cy - 2, 98, cx + 2, cy + 2, 101, E('#ffe87a'));
    v.box(Math.floor(cx), Math.floor(cy), 102, Math.floor(cx) + 1, Math.floor(cy) + 1, h - 1, C(gold));
    return { v, wall: sand, top: h, landmark: true, pts: 1850, label: '大本钟倒塌!' };
  }

  // 4. 埃及金字塔（开罗：暖沙金阶梯大金字塔 + 入口神庙门廊 + 闪耀黄金塔尖，noTip 原地壮观崩塌）
  function pyramid(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const sand = H('#e6be6c'), sandD = H('#cca14e'), sandL = H('#f5d790'), gold = H('#ffd94a');
    for (let z = 0; z < h; z++) {
      const stepZ = Math.floor(z / 2) * 2; // 2 层一阶增强复古像素立体感
      const t = stepZ / (h - 1);
      const hw = Math.max(1.5, (w * 0.46) * (1 - t));
      const hd = Math.max(1.5, (d * 0.46) * (1 - t));
      const isCap = z >= h - 9;
      v.box(cx - hw, cy - hd, z, cx + hw, cy + hd, z, (x, y) => {
        if (isCap) return (z >= h - 3) ? E('#fff6b8') : C(gold);
        const edge = Math.abs(x - cx) > hw - 1.4 || Math.abs(y - cy) > hd - 1.4;
        const brick = MG.hash(x >> 2, y >> 2, z >> 1, 71);
        if (edge && z % 6 === 0) return C(sandD);
        return C(brick < 0.25 ? sandD : brick > 0.78 ? sandL : sand);
      });
    }
    // 正面 (+y) 神庙入口门廊与双小方尖碑
    v.box(cx - 7, d - 8, 0, cx + 7, d - 2, 10, (x, y, z) => {
      if (Math.abs(x - cx) <= 2.5 && z <= 6 && y >= d - 5) return C('#2b2019');
      return C(z === 10 ? sandL : sandD);
    });
    for (const sx of [-1, 1]) {
      v.box(cx + sx * 12 - 1, d - 5, 0, cx + sx * 12 + 1, d - 3, 14, C(sandL));
      v.box(cx + sx * 12 - 1, d - 5, 15, cx + sx * 12 + 1, d - 3, 16, E('#ffe680'));
    }
    return { v, wall: sand, top: h, landmark: true, noTip: true, pts: 2100, label: '金字塔崩塌!' };
  }

  // 5. 比萨斜塔（意大利：天生 11° 倾斜！奶油大理石六层拱廊圆塔 + 顶层钟室）
  function pisa(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cy = (d - 1) * 0.5;
    const baseX = w * 0.34; // 偏左起步向右倾斜，确保全程不出画幅
    const marb = H('#f2ece1'), marbD = H('#cfc7b8'), marbL = H('#faf7f0'), archD = H('#5e5852');
    // 圆形底座
    v.cylinder(baseX, cy, 0, 10, 11.2, (x, y, z) => {
      const ang = Math.atan2(y - cy, x - baseX);
      const dd = Math.hypot(x - baseX, y - cy);
      if (dd > 9.6 && z >= 2 && z <= 7 && Math.abs(Math.sin(ang * 7)) > 0.6) return C(archD);
      return C(z === 10 ? marbL : marb);
    });
    // 6 层标志性倾斜柱廊 (z = 11..68)
    for (let z = 11; z <= 68; z++) {
      const lean = (z - 6) * 0.19; // ~11° 歪斜！
      const tx = baseX + lean;
      const lz = (z - 11) % 9;
      const isRing = lz === 0 || lz === 8;
      const r = isRing ? 10.6 : 9.8;
      v.cylinder(tx, cy, z, z, r, (x, y) => {
        const dd = Math.hypot(x - tx, y - cy);
        if (isRing) return C(dd > 9.4 ? marbL : marbD);
        if (dd > 8.1) {
          const ang = Math.atan2(y - cy, x - tx);
          const colP = Math.abs(Math.sin(ang * 8));
          if (lz >= 2 && lz <= 6 && colP > 0.45) return dd > 9.0 ? 0 : C(archD); // 镂空拱券！
          return C(marbL);
        }
        return C(marb);
      });
    }
    // 顶层收窄钟室 (z = 69..81)
    for (let z = 69; z < h; z++) {
      const tx = baseX + (z - 6) * 0.19;
      const r = z === 69 || z === h - 2 ? 7.6 : 6.8;
      v.cylinder(tx, cy, z, z, r, (x, y) => {
        const dd = Math.hypot(x - tx, y - cy);
        if (z === h - 1) return dd > 5.6 ? C(marbL) : 0;
        if (z >= 72 && z <= 77 && dd > 5.0) {
          const ang = Math.atan2(y - cy, x - tx);
          if (Math.abs(Math.sin(ang * 4)) > 0.55) return dd < 5.9 ? E('#ffe499') : 0;
        }
        return C(marbL);
      });
    }
    return { v, wall: marb, top: h, landmark: true, pts: 1750, label: '比萨斜塔倒塌!' };
  }

  // 6. 悉尼歌剧院（澳洲：砂岩滨水基台 + 两簇重迭白色风帆贝壳拱顶 + 暖金玻璃幕墙）
  function opera(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const pod = H('#d9cbb6'), podD = H('#b8aa96'), shell = H('#f4f7fc'), shellS = H('#d5deec');
    // 宽阔砂岩基台 + 前方大台阶
    v.box(3, 5, 0, w - 4, d - 6, 7, (x, y, z) => {
      if (z === 7) return C((x + y) % 6 === 0 ? podD : '#e8dfd0');
      if (y >= d - 8 && z > (d - 6 - y) * 2) return 0;
      return C(pod);
    });
    // 绘制单个尖拱风帆贝壳（沿 dir = ±1 方向翘起）
    const addShell = (sx, sy, halfW, len, maxH, dir) => {
      for (let dz = 0; dz < maxH; dz++) {
        const t = dz / (maxH - 1);
        const curW = Math.max(1.2, halfW * (1 - Math.pow(t, 1.35)));
        const peakX = sx + dir * t * len * 0.58;
        const backX = sx - dir * (1 - t * 0.85) * len * 0.45;
        const x0 = Math.min(backX, peakX), x1 = Math.max(backX, peakX);
        const z = 8 + dz;
        for (let y = Math.floor(sy - curW); y <= Math.ceil(sy + curW); y++) {
          const ny = Math.abs(y - sy) / Math.max(1, curW);
          if (ny > 1) continue;
          const archBack = (1 - Math.sqrt(Math.max(0, 1 - ny * ny))) * len * 0.25;
          for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
            const frontDist = dir > 0 ? (x1 - x) : (x - x0);
            const isMouth = frontDist < 2.2 && t < 0.72 && ny < 0.82;
            if (isMouth) {
              v.set(x, y, z, (dz % 3 === 1) ? E('#ffe699') : G('#6dc2eb'));
            } else if (dir > 0 ? (x >= x0 + archBack) : (x <= x1 - archBack)) {
              const isRib = (dz % 5 === 0) || ny > 0.86 || frontDist < 3.0;
              v.set(x, y, z, C(isRib ? shell : shellS));
            }
          }
        }
      }
    };
    // 左簇主音乐厅（3 片重迭白帆）
    addShell(17, d * 0.42, 11, 20, 22, -1);
    addShell(24, d * 0.42, 12.5, 22, 29, 1);
    addShell(32, d * 0.44, 10, 17, 20, 1);
    // 右簇歌剧厅（3 片重迭白帆）
    addShell(47, d * 0.56, 9.5, 17, 19, -1);
    addShell(53, d * 0.56, 11, 19, 25, 1);
    addShell(60, d * 0.58, 8.5, 14, 16, 1);
    return { v, wall: shell, top: h, landmark: true, noTip: true, pts: 1950, label: '悉尼歌剧院倒塌!' };
  }

  // 7. 五重塔（樱花和风区地标：朱红木构 + 发光障子窗 + 五层飞檐青瓦 + 黄金相轮尖顶）
  function pagoda(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const red = H('#d9483b'), cream = H('#f4efe4'), roof = H('#37445c'), roofL = H('#506180'), gold = H('#f2c84b');
    v.box(cx - 14, cy - 14, 0, cx + 14, cy + 14, 4, C('#a8a39b'));
    let z = 5;
    for (let fl = 0; fl < 5; fl++) {
      const bodyR = 10.5 - fl * 1.15;
      const eaveR = 16.5 - fl * 1.5;
      const flH = 9;
      // 塔身（朱红立柱 + 暖白墙 + 发光障子纸窗）
      v.box(cx - bodyR, cy - bodyR, z, cx + bodyR, cy + bodyR, z + flH - 1, (x, y, zz) => {
        const ax = Math.abs(x - cx), ay = Math.abs(y - cy);
        if (ax > bodyR - 1.5 && ay > bodyR - 1.5) return C(red);
        if (ax > bodyR - 1 || ay > bodyR - 1) {
          if (zz >= z + 2 && zz <= z + 6 && (Math.abs(x - cx) < 2.2 || Math.abs(y - cy) < 2.2)) return E('#ffe8a3');
          return C(zz === z || zz === z + flH - 1 ? red : cream);
        }
        return C(cream);
      });
      // 飞檐青瓦屋顶 (5 层收拢 + 四角微翘)
      for (let rz = 0; rz < 5; rz++) {
        const rr = eaveR - rz * ((eaveR - bodyR + 0.5) / 4);
        v.box(cx - rr, cy - rr, z + flH + rz, cx + rr, cy + rr, z + flH + rz, (x, y) => {
          const ax = Math.abs(x - cx), ay = Math.abs(y - cy);
          const ridge = Math.abs(ax - ay) < 1.3;
          return C(ridge || rz === 0 ? roofL : roof);
        });
      }
      // 四角起翘檐角
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        v.box(cx + sx * (eaveR - 1) - 1, cy + sy * (eaveR - 1) - 1, z + flH + 1, cx + sx * (eaveR + 0.5), cy + sy * (eaveR + 0.5), z + flH + 2, C(roofL));
      }
      z += flH + 5;
    }
    // 黄金相轮宝顶
    v.box(Math.floor(cx), Math.floor(cy), z, Math.floor(cx) + 1, Math.floor(cy) + 1, h - 1, (x, y, zz) => (zz % 3 === 0 ? E('#fff099') : C(gold)));
    v.cylinder(cx, cy, z, z + 2, 3.2, C(gold));
    return { v, wall: red, top: h, landmark: true, pts: 1850, label: '五重塔倒塌!' };
  }

  // 8. 工业巨型储油罐（工业油库区超高爆目标！银白圆罐 + 红黄警示环 + 管道 + 红色警示灯）
  function oilTank(rng, w, d, h) {
    const v = new MG.Voxel(w, d, h);
    const cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const body = H('#e2e7f0'), bodyD = H('#b8c1d1'), red = H('#f24848'), yel = H('#ffd34d');
    v.box(2, 2, 0, w - 3, d - 3, 1, C('#686e7d'));
    v.cylinder(cx, cy, 2, h - 4, w * 0.42, (x, y, z) => {
      const dd = Math.hypot(x - cx, y - cy);
      if (dd > w * 0.42 - 1.2) {
        if (z === 10 || z === 11) return C(red);
        if (z === 9 || z === 12) return C(yel);
        const ang = Math.atan2(y - cy, x - cx);
        if (Math.abs(Math.sin(ang * 6)) > 0.96) return C(bodyD);
      }
      return C(z === h - 4 ? '#f2f5fa' : body);
    });
    v.cylinder(cx, cy, h - 3, h - 2, w * 0.3, C(bodyD));
    // 顶阀管道与红色警示灯
    v.box(cx - 8, cy - 1, h - 2, cx + 8, cy + 1, h - 1, C('#4a5060'));
    v.box(Math.floor(cx), Math.floor(cy), h - 1, Math.floor(cx) + 1, Math.floor(cy) + 1, h - 1, E('#ff3b3b'));
    return { v, wall: red, top: h, explosive: true, pts: 380, label: '油罐连环大爆炸!' };
  }

  // 损坏版：表面随机炸洞 + 焦黑 + 窗户破碎
  function damageVolume(src, rng, top) {
    const v = src.clone();
    const { w, d } = v;
    const holes = Math.round((w * d * top) / 2200) + 4;
    const scorch = [];
    for (let i = 0; i < holes; i++) {
      const face = rng.int(0, 4), z = top * (0.25 + 0.75 * Math.sqrt(rng.next()));
      let x = rng.range(0, w - 1), y = rng.range(0, d - 1);
      if (face === 0) x = 0; else if (face === 1) x = w - 1; else if (face === 2) y = 0; else if (face === 3) y = d - 1;
      const r = rng.range(2, 2 + Math.min(w, d) * 0.12);
      v.carveSphere(x, y, z, r);
      scorch.push([x, y, z, r + 2.2]);
    }
    const cx = rng.chance(0.5) ? 0 : w - 1, cy = rng.chance(0.5) ? 0 : d - 1; // 屋顶缺角
    v.carveSphere(cx, cy, top, Math.min(w, d) * 0.38);
    scorch.push([cx, cy, top, Math.min(w, d) * 0.38 + 2.5]);
    v.map((val, x, y, z) => {
      const mat = MG.matOf(val);
      if ((mat === 2 || mat === 3) && MG.hash(x, y, z, 99) < 0.6) return C('#1e1c2a');
      return undefined;
    });
    // 焦痕：只遍历每个洞周围的包围盒
    for (const [sx, sy, sz, sr] of scorch) {
      for (let z = Math.max(0, Math.floor(sz - sr)); z <= Math.min(v.h - 1, Math.ceil(sz + sr)); z++)
        for (let y = Math.max(0, Math.floor(sy - sr)); y <= Math.min(d - 1, Math.ceil(sy + sr)); y++)
          for (let x = Math.max(0, Math.floor(sx - sr)); x <= Math.min(w - 1, Math.ceil(sx + sr)); x++) {
            const val = v.get(x, y, z);
            if (!val) continue;
            const dd = Math.hypot(x - sx, y - sy, z - sz);
            if (dd < sr) v.set(x, y, z, C(MG.mixN(MG.rgbOf(val), 0x221a22, 0.5 * (1 - dd / sr) + 0.15)));
          }
    }
    return v;
  }

  function rubbleStrip(w, d, wall, rng) {
    const hr = Math.max(4, Math.min(11, Math.round(Math.min(w, d) * 0.28)));
    const v = new MG.Voxel(w, d, hr);
    const cols = [wall, MG.tone(wall, -0.25), H(PAL.concrete), H(PAL.concreteDark), 0x5b5670, H(PAL.concrete)];
    const seed = rng.int(1, 1e6);
    for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
      const nx = (x - (w - 1) / 2) / (w / 2), ny = (y - (d - 1) / 2) / (d / 2);
      const n = MG.hash(x >> 1, y >> 1, 0, seed);
      const top = Math.round(hr * (1 - (nx * nx + ny * ny) * 0.5) * (0.55 + 0.5 * n));
      for (let z = 0; z < top; z++) {
        const c = cols[Math.floor(MG.hash(x >> 1, y >> 1, z >> 1, seed + 1) * cols.length)];
        v.set(x, y, z, C(c));
      }
      if (MG.hash(x, y, 3, seed) < 0.01 && top > 2) v.set(x, y, top, C('#e04040')); // 碎砖
    }
    return v.toStrip({ top: 0.22, side: 0.3, ao: 0.2, aoH: 3 });
  }

  function buildTemplate(kind, rng, w, d, h) {
    const gen = { office, residential, house, shop, tower, twinTower, lBuilding, cylTower, mall, gasStation, stadium, tvTower, eiffel, liberty, bigben, pyramid, pisa, opera, pagoda, oilTank }[kind];
    const res = gen(rng, w, d, h);
    const { v, wall, top } = res;
    const shading = { top: 0.16, side: 0.24, ao: 0.16, aoH: 6 };
    return {
      kind, w, d, h: top,
      intact: v.toStrip(shading),
      damaged: damageVolume(v, rng, top).toStrip(shading),
      rubble: rubbleStrip(w, d, wall, rng),
      wall,
      explosive: !!res.explosive,
      landmark: !!res.landmark,
      noTip: !!res.noTip,
      pts: res.pts || null,
      label: res.label || null,
      value: res.landmark ? Math.round(w * d * top / 40) : Math.round(w * d * top / 60),
    };
  }

  // ================= 车辆 =================
  function car(kind, color) {
    let w, d, h;
    // 尺寸全部取偶数：drawImage 以 -w/2 为对称中心，偶数尺寸在 0°/90° 时不会落在半像素上
    if (kind === 'bus' || kind === 'tanker') { w = 10; d = 26; h = 10; } else if (kind === 'truck') { w = 10; d = 20; h = 10; } else { w = 8; d = 16; h = 8; }
    const v = new MG.Voxel(w, d, h);
    const body = H(color), bodyD = MG.tone(body, -0.25);
    const glass = (z) => G(z % 2 ? '#a7e3ff' : '#3a5a96');
    if (kind === 'tanker') {
      // 移动高爆油罐车（亮银圆柱油罐 + 醒目红黄警示带 + 红色驾驶室 + 顶警示灯！）
      v.box(0, 0, 1, w - 1, d - 1, 2, C('#3a4052'));
      for (let z = 3; z <= 9; z++) {
        const dz = (z - 6) / 3.2;
        const hw = Math.max(2, Math.round(4.6 * Math.sqrt(Math.max(0.15, 1 - dz * dz))));
        for (let y = 1; y <= 17; y++) {
          const stripe = (y >= 4 && y <= 5) || (y >= 13 && y <= 14);
          const midBand = y >= 8 && y <= 10;
          const col = stripe ? C('#ffd34d') : midBand ? C('#f24848') : C(z >= 8 ? '#f4f7fc' : '#d2dae6');
          v.box(4.5 - hw, y, z, 4.5 + hw, y, z, col);
        }
      }
      v.box(4, 6, 9, 5, 12, 9, E('#ff4040'));
      v.box(0, 18, 3, w - 1, d - 1, 7, (x, y, z) => {
        if (z >= 5 && (y === d - 1 || x === 0 || x === w - 1) && y > 20) return glass(z);
        return C(z === 7 ? '#ff7070' : '#f24848');
      });
      v.box(3, 21, 8, 6, 22, 8, E('#ffd34d'));
    } else if (kind === 'bus' || kind === 'truck') {
      const cab0 = kind === 'truck' ? 13 : 0;
      v.box(0, 0, 1, w - 1, d - 1, kind === 'truck' ? 2 : 3, C(bodyD));
      if (kind === 'bus') {
        v.box(0, 0, 3, w - 1, d - 1, 8, (x, y, z) => {
          const edge = x === 0 || x === w - 1 || y === 0 || y === d - 1;
          if (z === 8) return C(edge ? bodyD : '#f0f0f0');
          if (edge && z >= 5 && z <= 7) return y % 4 === 0 && y !== d - 1 ? C(body) : glass(z);
          return C(body);
        });
        v.box(2, d - 1, 7, w - 3, d - 1, 7, E('#ffe27a'));
      } else {
        v.box(0, 0, 3, w - 1, 12, 9, (x, y, z) => C(z === 9 ? '#e8e8e8' : (z === 5 || z === 6) && (x === 0 || x === w - 1) ? body : '#f5f5f0'));
        v.box(0, cab0, 3, w - 1, d - 1, 7, (x, y, z) => {
          if (z >= 5 && (y === d - 1 || x === 0 || x === w - 1) && y > cab0 + 1) return glass(z);
          return C(z === 7 ? MG.tone(body, 0.15) : body);
        });
      }
    } else {
      v.box(0, 0, 1, w - 1, d - 1, 3, (x, y, z) => C(z === 3 ? MG.tone(body, 0.12) : body));
      v.box(1, 4, 4, w - 2, 11, 5, (x, y, z) => {
        const edge = x === 1 || x === w - 2 || y === 4 || y === 11;
        if (z === 5 && !edge) return C(kind === 'police' ? '#ffffff' : body);
        return edge ? glass(z) : C(body);
      });
      if (kind === 'police') {
        v.box(0, 5, 1, w - 1, 9, 2, (x, y, z) => (x === 0 || x === w - 1 ? C('#1f2a44') : undefined));
        v.box(2, 7, 6, 3, 7, 6, E('#ff3b3b')); v.box(4, 7, 6, 5, 7, 6, E('#3b7bff'));
      }
      if (kind === 'taxi') { v.box(3, 7, 6, 4, 8, 6, E('#fff2a0')); v.box(0, 6, 2, w - 1, 8, 2, (x) => (x === 0 || x === w - 1 ? C('#222') : undefined)); }
    }
    // 车轮 + 车灯
    const wy = (kind === 'bus' || kind === 'tanker') ? [3, 4, 20, 21] : kind === 'truck' ? [2, 3, 15, 16] : [2, 3, 12, 13];
    for (const y of wy) for (const x of [0, w - 1]) v.box(x, y, 0, x, y, 1, C('#23232d'));
    v.set(1, d - 1, 2, E('#fff7b0')); v.set(w - 2, d - 1, 2, E('#fff7b0'));
    v.set(1, 0, 2, E('#ff3b3b')); v.set(w - 2, 0, 2, E('#ff3b3b'));
    const shading = { top: 0.2, side: 0.28, ao: 0.1, aoH: 2 };
    const wreck = v.clone();
    wreck.map((val, x, y, z) => {
      const mat = MG.matOf(val);
      if (mat === 3 && MG.hash(x, y, z, 5) < 0.7) return 0;
      return C(MG.mixN(MG.rgbOf(val), 0x2a2430, mat === 2 ? 0.9 : 0.72));
    });
    // 压扁铁饼版（偶数尺寸外扩 2px、仅 2 层高，被怪兽踩扁贴在地面！）
    const fw = w + 2, fd = d + 2;
    const flat = new MG.Voxel(fw, fd, 2);
    const bodyF = MG.tone(body, -0.18), glassF = H('#2e4366');
    for (let y = 0; y < fd; y++) for (let x = 0; x < fw; x++) {
      const corner = (x === 0 || x === fw - 1) && (y === 0 || y === fd - 1);
      if (corner) continue;
      const edge = x === 0 || x === fw - 1 || y === 0 || y === fd - 1;
      const isWheel = (x === 0 || x === fw - 1) && wy.some((wyi) => Math.abs(y - (wyi + 1)) <= 1);
      flat.set(x, y, 0, C(isWheel ? '#1f1f29' : edge ? bodyD : bodyF));
      if (!edge) {
        const isGlass = (y >= 4 && y <= fd - 5 && (x === 1 || x === fw - 2 || y === 4 || y === fd - 5));
        const crack = MG.hash(x, y, 7, fw * 13) < 0.14;
        const footprint = Math.abs(y - fd * 0.5) < 2.2 && Math.abs(x - fw * 0.5) < fw * 0.36;
        flat.set(x, y, 1, C(crack ? '#332d3a' : footprint ? MG.tone(body, -0.34) : isGlass ? glassF : body));
      }
    }
    return { kind, w, d, h, strip: v.toStrip(shading), wreck: wreck.toStrip(shading), flat: flat.toStrip({ top: 0.18, side: 0.25, ao: 0, aoH: 1 }), radius: Math.max(w, d) / 2 };
  }

  // ================= 行人（4×4×9，两帧） =================
  function person(shirt, pants, skin, hair) {
    const frames = [];
    for (let f = 0; f < 2; f++) {
      const v = new MG.Voxel(4, 4, 9);
      const lA = f ? 0 : 2, lB = f ? 2 : 0; // 前后迈腿
      v.box(1, 1, 0, 1, 1, 2, C(pants)); v.box(2, 1, 0, 2, 1, 2, C(pants));
      v.set(1, lA === 2 ? 2 : 1, 0, C('#222')); v.set(2, lB === 2 ? 2 : 1, 0, C('#222'));
      v.box(1, 1, 3, 2, 2, 5, C(shirt));
      v.set(0, f ? 2 : 1, 4, C(skin)); v.set(3, f ? 1 : 2, 4, C(skin));
      v.set(0, 1, 5, C(shirt)); v.set(3, 1, 5, C(shirt));
      v.box(1, 1, 6, 2, 2, 7, C(skin));
      v.box(1, 1, 8, 2, 2, 8, C(hair)); v.box(1, 1, 7, 2, 1, 7, C(hair));
      frames.push(v.toStrip({ top: 0.15, side: 0.2, ao: 0, aoH: 1 }));
    }
    return frames;
  }

  // ================= 道具 =================
  function tree(variant) {
    const v = new MG.Voxel(12, 12, 20);
    if (variant === 6) {
      // 沙漠绿洲棕榈树（微弯细干 + 放射羽状绿叶）
      for (let z = 0; z <= 13; z++) {
        const bend = Math.sin(z * 0.22) * 1.1;
        v.box(5 + bend, 5, z, 6 + bend, 6, z, C(z % 3 === 0 ? '#7d5636' : '#9c6e46'));
      }
      const tx = 5.8, ty = 5.5;
      for (let a = 0; a < 6; a++) {
        const ang = (a / 6) * Math.PI * 2 + 0.2;
        for (let r = 1; r <= 5; r++) {
          const px = tx + Math.cos(ang) * r, py = ty + Math.sin(ang) * r;
          const pz = 15 + (r <= 2 ? r * 0.9 : 2.2 - (r - 2) * 1.2);
          v.box(px - 0.8, py - 0.8, pz - 0.5, px + 0.8, py + 0.8, pz + 0.6, C(r > 3 ? '#47a846' : '#6ed15a'));
        }
      }
      v.box(tx - 1, ty - 1, 13, tx + 1, ty + 1, 14, C('#6e482b'));
    } else if (variant === 4 || variant === 5) {
      // 樱花和风区：粉嫩樱花树
      v.box(5, 5, 0, 6, 6, 8, C('#6e4842'));
      const pinks = variant === 4 ? ['#ff9ec7', '#e872a6', '#ffd2e6'] : ['#ffb3d6', '#ef84b4', '#fff0f6'];
      const petal = (x, y, z) => C(MG.hash(x, y, z, 5) < 0.24 ? pinks[1] : MG.hash(x, y, z, 6) < 0.16 ? pinks[2] : pinks[0]);
      v.ellipsoid(5.5, 5.5, 12.2, 5.6, 5.6, 4.8, petal);
      v.ellipsoid(3.8, 4.4, 14.8, 3.6, 3.6, 3.3, petal);
      v.ellipsoid(7.4, 6.8, 11.4, 3.7, 3.7, 3.1, petal);
    } else {
      v.box(5, 5, 0, 6, 6, 8, C('#8a5a3b'));
      const greens = [['#4fbf4f', '#3a9a3f', '#7be06b'], ['#5fcf7a', '#3e9e5e', '#9cf08f'], ['#8acb3f', '#5f9a2c', '#c4ef6b']][variant % 3];
      const leaf = (x, y, z) => C(MG.hash(x, y, z, 3) < 0.25 ? greens[1] : MG.hash(x, y, z, 4) < 0.12 ? greens[2] : greens[0]);
      if (variant === 3) { // 松树
        for (let k = 0; k < 4; k++) v.cylinder(5.5, 5.5, 5 + k * 3, 7 + k * 3, 5.2 - k * 1.2, leaf);
        v.box(5, 5, 17, 6, 6, 18, leaf);
      } else {
        v.ellipsoid(5.5, 5.5, 12, 5.5, 5.5, 5, leaf);
        v.ellipsoid(4, 4.5, 14.5, 3.4, 3.4, 3.4, leaf);
        v.ellipsoid(7.2, 6.8, 11, 3.6, 3.6, 3.2, leaf);
      }
    }
    const strip = v.toStrip({ top: 0.24, side: 0.28, ao: 0.1, aoH: 3 });
    const burnt = new MG.Voxel(12, 12, 20);
    burnt.box(5, 5, 0, 6, 6, 9, C('#2a2226'));
    burnt.box(3, 5, 7, 4, 5, 7, C('#2a2226')); burnt.box(7, 6, 9, 8, 6, 9, C('#2a2226'));
    v.map((val, x, y, z) => { if (z > 6 && MG.hash(x, y, z, 8) < 0.12) burnt.set(x, y, z, C('#3b3438')); });
    return { strip, burnt: burnt.toStrip({ top: 0.15, side: 0.2, ao: 0, aoH: 1 }), radius: 5, h: 20 };
  }
  function lamp() {
    const v = new MG.Voxel(6, 6, 17);
    v.box(2, 2, 0, 3, 3, 0, C('#3b3f52'));
    v.box(2, 2, 1, 3, 3, 15, C('#555b73'));
    v.box(2, 3, 15, 3, 5, 15, C('#555b73'));
    v.box(2, 4, 14, 3, 5, 14, E('#fff2a0'));
    return { strip: v.toStrip({ top: 0.2, side: 0.3, ao: 0, aoH: 1 }), radius: 2, h: 17 };
  }
  function hydrant() {
    const v = new MG.Voxel(4, 4, 6);
    v.box(1, 1, 0, 2, 2, 4, C('#e8343f'));
    v.set(0, 1, 2, C('#e8343f')); v.set(3, 2, 2, C('#e8343f'));
    v.box(1, 1, 5, 2, 2, 5, C('#ffd34d'));
    return { strip: v.toStrip({ top: 0.25, side: 0.3, ao: 0, aoH: 1 }), radius: 2, h: 6 };
  }
  function fountain() {
    const v = new MG.Voxel(22, 22, 9);
    v.cylinder(10.5, 10.5, 0, 2, 10.5, (x, y, z) => {
      const r = Math.hypot(x - 10.5, y - 10.5);
      if (r > 9) return C(z === 2 ? '#e8e4f0' : '#b8b4c8');
      return z === 0 ? C('#3d8bff') : z === 1 ? E('#7cc8ff') : undefined;
    });
    v.cylinder(10.5, 10.5, 0, 6, 1.6, C('#d8d4e4'));
    v.cylinder(10.5, 10.5, 6, 6, 3.6, C('#d8d4e4'));
    v.cylinder(10.5, 10.5, 7, 8, 1.6, E('#a8e0ff'));
    return { strip: v.toStrip({ top: 0.2, side: 0.3, ao: 0.05, aoH: 1 }), radius: 10, h: 9 };
  }

  // ================= 荒诞剧情战役专属体素资产（UFO / SV-001 坦克 / 白胡子老长官 / 市长 / 士兵 / 火星章鱼兵 / [R][F] 补给箱） =================
  function buildUfo(w, h, isMother) {
    const d = w, cx = (w - 1) * 0.5, cy = (d - 1) * 0.5;
    const R = w * 0.47;
    const v = new MG.Voxel(w, d, h);
    const midZ = Math.floor(h * 0.44);
    for (let z = 0; z < h; z++) {
      for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
        const dx = x - cx, dy = y - cy;
        const r = Math.hypot(dx, dy);
        // 顶部透明玻璃穹顶座舱（内嵌小火星驾驶员剪影）
        if (z > midZ + 2) {
          const uz = (z - (midZ + 2)) / Math.max(1, h - 1 - (midZ + 2));
          const domeR = R * 0.44 * Math.sqrt(Math.max(0, 1 - uz * uz * 0.92));
          if (r <= domeR) {
            if (isMother && r < 3.2 && uz < 0.62) v.set(x, y, z, E('#6aff8c'));
            else v.set(x, y, z, r > domeR - 1.3 ? G('#9cf4ff') : G('#48bce8'));
          }
          continue;
        }
        // 飞碟圆盘主体（双锥弧形金属碟身 + 赤道荧光绿舷窗灯环 + 底舱牵引光束核心）
        const dz = (z - midZ) / Math.max(1, midZ);
        let prof;
        if (Math.abs(z - midZ) <= 1) prof = R;
        else if (z < midZ) prof = R * Math.sqrt(Math.max(0, 1 - dz * dz * 0.88));
        else prof = R * (1 - (z - midZ) * 0.19);
        if (r > prof) continue;
        if (z <= 1 && r < R * 0.28) {
          v.set(x, y, z, E(r < R * 0.16 ? '#c8ffe0' : '#3dff8b'));
        } else if (z === midZ && r > prof - 2.1) {
          const ang = Math.atan2(dy, dx);
          const seg = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * (isMother ? 16 : 10));
          v.set(x, y, z, (seg & 1) ? E('#4dff91') : C('#394057'));
        } else if (z === midZ + 2 && Math.abs(r - R * 0.46) < 1.3) {
          v.set(x, y, z, E('#a278ff'));
        } else {
          const ring = Math.abs(r - R * 0.68) < 1.2;
          v.set(x, y, z, C(ring ? '#59617d' : (z > midZ ? '#8e99b8' : '#68718f')));
        }
      }
    }
    const shading = { top: 0.22, side: 0.28, ao: 0.08, aoH: 2 };
    const dmg = v.clone();
    dmg.map((val, x, y, z) => {
      const mat = MG.matOf(val);
      if (MG.hash(x, y, z, 31) < 0.08 && z >= midZ) return 0;
      if (mat === 2) return E(MG.hash(x, y, z, 17) < 0.45 ? '#ff5533' : '#4dff91');
      return C(MG.mixN(MG.rgbOf(val), 0x26202b, 0.42));
    });
    return { w, d, h, strip: v.toStrip(shading), damaged: dmg.toStrip(shading), radius: w * 0.46 };
  }

  function buildTank() {
    // 合金弹头 SV-001 风呆萌短胖主战坦克（16×22×13，前方朝 +y）
    const w = 16, d = 22, h = 13;
    const v = new MG.Voxel(w, d, h);
    // 左右厚实履带与负重轮
    for (const [x0, x1] of [[0, 3], [12, 15]]) {
      v.box(x0, 2, 0, x1, 18, 4, (x, y, z) => {
        if ((z === 0 || z === 4) && (y === 2 || y === 18)) return undefined;
        const wheel = z >= 1 && z <= 3 && (x === 0 || x === 15) && (y % 4 === 0);
        return C(wheel ? '#697080' : (y + z) % 2 === 0 ? '#262932' : '#353946');
      });
    }
    // 橄榄绿装甲车体
    v.box(3, 3, 2, 12, 17, 6, (x, y, z) => {
      if (z === 6 && y >= 15) return E(x <= 5 || x >= 10 ? '#fff3a1' : '#587840');
      return C(z === 6 ? '#6b8f4e' : '#4f6d39');
    });
    // 圆润炮塔 + 金色联军星徽 + 舱盖
    v.box(4, 5, 7, 11, 13, 10, (x, y, z) => {
      if ((x === 4 || x === 11) && (y === 5 || y === 13)) return undefined;
      if (z >= 8 && z <= 9 && (x === 4 || x === 11) && y >= 8 && y <= 10) return E('#ffd84d');
      return C(z === 10 ? '#789e58' : '#587840');
    });
    v.box(6, 7, 11, 9, 10, 11, C('#425c30'));
    // 粗短主炮管与制退器（指向 +y）
    v.box(7, 14, 8, 8, 20, 9, C('#445e32'));
    v.box(6, 20, 8, 9, 21, 9, C('#2f4022'));
    const shading = { top: 0.22, side: 0.3, ao: 0.1, aoH: 2 };
    const wreck = v.clone();
    wreck.map((val) => C(MG.mixN(MG.rgbOf(val), 0x262129, 0.72)));
    return { kind: 'tank', w, d, h, strip: v.toStrip(shading), wreck: wreck.toStrip(shading), radius: 11 };
  }

  function buildMayor() {
    // 西装红领带市长（6×6×12，帧0=半空被吸挣扎定格，帧1=站立挥手）
    const frames = [];
    for (let f = 0; f < 2; f++) {
      const v = new MG.Voxel(6, 6, 12);
      const flail = f === 0;
      v.box(2, 2, 0, 2, 2 + (flail ? 1 : 0), 3, C('#1d2742'));
      v.box(3, 2, 0, 3, 2 - (flail ? 1 : 0), 3, C('#1d2742'));
      v.box(2, 2, 4, 3, 3, 7, C('#283f73')); // 深蓝西装
      v.set(2, 3, 6, C('#ffffff')); v.set(3, 3, 6, C('#ffffff'));
      v.set(3, 3, 5, E('#ff3b3b')); v.set(3, 3, 4, E('#ff3b3b')); // 醒目红领带
      v.set(2, 3, 7, E('#ffd34d')); // 市长金徽章
      if (flail) {
        // 双手高举在半空定格扑腾
        v.box(1, 2, 6, 1, 2, 9, C('#283f73')); v.set(1, 2, 10, C('#ffcfb3'));
        v.box(4, 3, 6, 4, 3, 9, C('#283f73')); v.set(4, 3, 10, C('#ffcfb3'));
      } else {
        v.box(1, 2, 4, 1, 2, 6, C('#283f73'));
        v.box(4, 3, 6, 4, 3, 8, C('#283f73'));
      }
      v.box(2, 2, 8, 3, 3, 10, C('#ffcfb3'));
      v.box(2, 2, 11, 3, 3, 11, C('#4a3b32'));
      frames.push(v.toStrip({ top: 0.16, side: 0.22, ao: 0, aoH: 1 }));
    }
    return frames;
  }

  function buildGeneral() {
    // 德高望重的白胡子老长官（6×6×13，军大衣披风 + 白胡子 + 金徽大檐军帽，帧1=举蓝色脑波注射枪）
    const frames = [];
    for (let f = 0; f < 2; f++) {
      const v = new MG.Voxel(6, 6, 13);
      v.box(2, 2, 0, 2, 2, 3, C('#26242b'));
      v.box(3, 2, 0, 3, 2, 3, C('#26242b'));
      v.box(1, 1, 2, 4, 1, 7, C('#364728')); // 披风后摆
      v.box(2, 2, 4, 3, 3, 7, C('#4e6638')); // 将军礼服
      v.set(1, 2, 7, E('#ffd34d')); v.set(4, 2, 7, E('#ffd34d')); // 金肩章
      v.set(2, 3, 6, E('#ff4757')); v.set(3, 3, 6, E('#ffd34d')); // 勋章
      v.box(1, 2, 4, 1, 2, 6, C('#4e6638'));
      if (f === 1) {
        // 右手前伸举起发光脑波注射枪（朝 +y）
        v.box(4, 3, 6, 4, 4, 7, C('#4e6638'));
        v.box(4, 4, 7, 4, 5, 7, E('#5ceeff'));
      } else {
        v.box(4, 2, 4, 4, 2, 6, C('#4e6638'));
      }
      v.box(2, 2, 8, 3, 3, 10, C('#f2c2a2'));
      v.box(2, 3, 8, 3, 4, 9, C('#f5f7fc')); // 浓密白胡子！
      v.box(1, 1, 11, 4, 4, 11, C('#3a4f2a')); // 大檐帽檐
      v.box(2, 2, 12, 3, 3, 12, C('#4e6638'));
      v.set(2, 3, 12, E('#ffd34d')); v.set(3, 3, 12, E('#ffd34d'));
      frames.push(v.toStrip({ top: 0.16, side: 0.22, ao: 0, aoH: 1 }));
    }
    return frames;
  }

  function buildSoldier() {
    // 联军钢盔步兵（4×4×10，两帧）
    const frames = [];
    for (let f = 0; f < 2; f++) {
      const v = new MG.Voxel(4, 4, 10);
      v.set(1, f ? 2 : 1, 0, C('#24242c')); v.set(2, f ? 1 : 2, 0, C('#24242c'));
      v.box(1, 1, 1, 2, 1, 2, C('#3f542e'));
      v.box(1, 1, 3, 2, 2, 5, C('#536e3d'));
      v.box(3, 2, 4, 3, 3, 5, C('#2b303c')); // 小步枪/火箭筒
      v.box(1, 1, 6, 2, 2, 7, C('#f2c19e'));
      v.box(1, 1, 8, 2, 2, 9, C('#455e32')); // 钢盔
      frames.push(v.toStrip({ top: 0.16, side: 0.22, ao: 0, aoH: 1 }));
    }
    return frames;
  }

  function buildMarsAlien() {
    // 单眼触手外星生物（8×8×12，巨型发光独眼可射激光 + 4 条粗壮挥舞触手可抽打人类，两帧动态）
    const frames = [];
    for (let f = 0; f < 2; f++) {
      const v = new MG.Voxel(8, 8, 12);
      // 底部四条蠕动/抽打触手（帧 1 向前方 +y 大幅挥击抽人！）
      const tips = f === 0
        ? [[1, 1], [6, 1], [1, 6], [6, 6]]
        : [[2, 0], [5, 0], [0, 7], [7, 7]];
      for (const [tx, ty] of tips) {
        v.box(tx, ty, 0, tx, ty, 1, C('#7e3ff2')); // 触手紫吸盘尖
        const mx = Math.round((tx + 3.5) * 0.5), my = Math.round((ty + 3.5) * 0.5);
        v.box(mx, my, 1, mx, my, 3, C('#2fae56'));
      }
      if (f === 1) {
        // 前伸攻击触手鞭
        v.box(2, 6, 2, 2, 7, 3, C('#9b5de5'));
        v.box(5, 6, 2, 5, 7, 3, C('#9b5de5'));
      }
      // 躯干与球状大头
      v.box(2, 2, 2, 5, 5, 4, C('#2b9e4e'));
      v.ellipsoid(3.5, 3.5, 7.6, 3.2, 3.1, 3.4, (x, y, z) => {
        const spot = MG.hash(x, y, z, 19) < 0.16;
        return C(spot ? '#6c3bb8' : '#43d96b');
      });
      // 头顶单根外星生物角天线
      v.set(3, 3, 11, C('#2b9e4e')); v.set(4, 3, 11, E('#ff3b6b'));
      // 正面（+y）标志性巨型发光单眼（白黄巩膜环 + 猩红激光瞳孔）
      v.box(2, 6, 6, 5, 6, 9, C('#fff6b3'));
      v.box(3, 6, 7, 4, 7, 8, E(f === 1 ? '#ff1e56' : '#ff477e'));
      v.set(3, 7, 8, E('#ffffff')); // 独眼高光点
      frames.push(v.toStrip({ top: 0.2, side: 0.25, ao: 0.05, aoH: 1 }));
    }
    return frames;
  }

  function buildSupplyCrate(kind) {
    // 合金弹头风 [R] 满怒气 / [F] 狂暴火焰 补给箱（10×10×9）
    const v = new MG.Voxel(10, 10, 9);
    const glow = kind === 'rage' ? '#66f7ff' : '#ff9f38';
    v.box(0, 0, 0, 9, 9, 8, (x, y, z) => {
      const edge = (x === 0 || x === 9 ? 1 : 0) + (y === 0 || y === 9 ? 1 : 0) + (z === 0 || z === 8 ? 1 : 0);
      if (edge >= 2) return C('#6e451b');
      if (z === 8) {
        // 顶面像素字母 R / F
        const lx = x - 3, ly = 6 - y;
        if (lx >= 0 && lx <= 3 && ly >= 0 && ly <= 4) {
          const onF = lx === 0 || ly === 4 || (ly === 2 && lx <= 2);
          const onR = onF || (lx === 3 && (ly === 3 || ly <= 1)) || (lx === 2 && ly === 1);
          if (kind === 'rage' ? onR : onF) return E(glow);
        }
        return C('#252a3d');
      }
      if ((x === 0 || x === 9 || y === 0 || y === 9) && z === 4) return E(glow);
      return C((x + y + z) % 3 === 0 ? '#b87a35' : '#cf8c40');
    });
    return { kind, w: 10, d: 10, h: 9, strip: v.toStrip({ top: 0.2, side: 0.26, ao: 0.06, aoH: 1 }), radius: 6 };
  }

  // ================= 总生成 =================
  MG.Assets = {
    ready: false,
    generate(onProgress) {
      const rng = new MG.RNG(4242);
      const A = this;
      const steps = [];
      LOWPOLY_STRIPS.length = 0;
      towerIdx = 0;
      rebuildColorLUT();
      // 怪兽多帧分步生成（Low-Poly 方块绿龙，所有帧同尺寸 48×66×64、同枢轴，skill §3）
      A.monster = { closed: [], open: [], idle: [], blink: null, stompJump: null, stompLand: null, roar: null, tailL: null, tailR: null, punchL: null, punchR: null, slam: null };
      const walkParams = (i, open) => {
        const ph = (i / 8) * Math.PI * 2;
        return {
          phase: ph, stride: 1, legLift: 4.4,
          bob: Math.abs(Math.sin(ph)) * 2.2,
          torsoX: Math.sin(ph) * 1.2,
          torsoY: open ? 0.8 : 0.4,
          armSwing: Math.sin(ph) * (open ? 0.65 : 1.0),
          armFlare: open ? 1.8 : 0.3,
          armRaise: open ? 1.5 : 0,
          headX: -Math.sin(ph - 0.5) * 0.6,
          headY: (open ? 1.8 : 0.4) + Math.cos(ph * 2 - 0.7) * 0.5,
          headZ: Math.abs(Math.sin(ph - 0.4)) * 0.9,
          jaw: open ? 1.15 : 0, glow: open ? 1 : 0, angry: open ? 0.85 : 0,
          tailAmp: 5.2, tailPhase: ph,
        };
      };
      for (let i = 0; i < 8; i++) steps.push(() => A.monster.closed.push(monsterPose(walkParams(i, false))));
      for (let i = 0; i < 8; i++) steps.push(() => A.monster.open.push(monsterPose(walkParams(i, true))));
      for (let i = 0; i < 4; i++) steps.push(() => {
        const ph = (i / 4) * Math.PI * 2;
        const br = 0.5 + 0.5 * Math.sin(ph);
        A.monster.idle.push(monsterPose({
          phase: ph, stride: 0, legLift: 0, bob: br * 0.9, breath: br,
          armSwing: Math.sin(ph) * 0.16, armRaise: br * 1.0, armFlare: br * 0.5,
          headZ: br * 0.7, headY: br * 0.35, tailAmp: 3.4, tailPhase: ph,
        }));
      });
      steps.push(() => {
        A.monster.blink = monsterPose({ phase: 0, bob: 0.4, breath: 0.4, blink: true, tailAmp: 2.8 });
        A.monster.stompJump = monsterPose({
          tuck: true, legLift: 5.4, legSpread: 1.4, bob: 2.0,
          armRaise: 7.5, armFlare: 3.2, headZ: 1.5, jaw: 1.1, angry: 0.9,
          tailAmp: 0, tailLift: -4.2,
        });
        A.monster.stompLand = monsterPose({
          crouch: 3.6, legSpread: 2.2, breath: 0.8,
          armRaise: -2.0, armFlare: 3.6, headY: 1.8, headZ: -1.6, jaw: 0.85, angry: 1.0,
          tailAmp: 0, tailLift: 4.5,
        });
      });
      steps.push(() => {
        A.monster.roar = monsterPose({
          legSpread: 1.3, bob: 1.5, breath: 1.1,
          armRaise: 4.8, armFlare: 4.2, headY: -2.4, headZ: 2.4,
          jaw: 1.45, glow: 2, angry: 1.0, tailAmp: 0, tailLift: 2.5,
        });
        A.monster.tailL = monsterPose({
          legSpread: 1.5, crouch: 1.2, torsoX: -1.4,
          armSwing: 0.9, armFlare: 3.0, armRaise: 1.2, headX: -1.4, headY: 0.8,
          jaw: 0.65, angry: 0.8, tailAmp: 0, tailBias: 10.5, tailLen: 1.12, tailLift: 2.0,
        });
        A.monster.tailR = monsterPose({
          legSpread: 1.5, crouch: 1.2, torsoX: 1.4,
          armSwing: -0.9, armFlare: 3.0, armRaise: 1.2, headX: 1.4, headY: 0.8,
          jaw: 0.65, angry: 0.8, tailAmp: 0, tailBias: -10.5, tailLen: 1.12, tailLift: 2.0,
        });
      });
      steps.push(() => {
        A.monster.punchL = monsterPose({
          legSpread: 1.6, crouch: 1.1, torsoX: 1.8, torsoY: 2.0,
          headX: 1.0, headY: 1.4, punchL: 1.0,
          jaw: 0.72, angry: 1.0, tailAmp: 0, tailBias: 6.5, tailLift: 1.5,
        });
        A.monster.punchR = monsterPose({
          legSpread: 1.6, crouch: 1.1, torsoX: -1.8, torsoY: 2.0,
          headX: -1.0, headY: 1.4, punchR: 1.0,
          jaw: 0.72, angry: 1.0, tailAmp: 0, tailBias: -6.5, tailLift: 1.5,
        });
        A.monster.slam = monsterPose({
          legSpread: 2.2, crouch: 2.8, torsoY: 2.8,
          headY: 2.4, headZ: -1.4, punchL: 1.0, punchR: 1.0, isSlam: true,
          jaw: 1.2, glow: 1, angry: 1.0, tailAmp: 0, tailLift: 4.2,
        });
      });
      A.buildings = { small: [], medium: [], large: [], gas: [], mall: [], oil: [], landmark: [] };
      const smallSpecs = [['house', 20, 18, 9], ['house', 22, 20, 10], ['house', 18, 18, 9], ['house', 20, 22, 10],
        ['shop', 22, 22, 13], ['shop', 24, 20, 12], ['shop', 20, 22, 14],
        ['residential', 22, 22, 24], ['residential', 20, 20, 30], ['residential', 24, 22, 20], ['residential', 22, 24, 36],
        ['office', 22, 22, 28], ['office', 24, 24, 34]];
      const mediumSpecs = [['office', 32, 32, 44], ['office', 34, 30, 56], ['office', 30, 34, 38], ['office', 34, 34, 64],
        ['residential', 32, 30, 40], ['residential', 30, 32, 50], ['tower', 34, 34, 72], ['tower', 32, 32, 60], ['shop', 34, 30, 16],
        ['cylTower', 36, 36, 74], ['lBuilding', 42, 40, 52], ['lBuilding', 40, 42, 58]];
      const largeSpecs = [['tower', 58, 58, 94], ['tower', 54, 54, 84], ['office', 60, 56, 70], ['tower', 60, 60, 100],
        ['twinTower', 56, 34, 86], ['twinTower', 52, 36, 80], ['cylTower', 42, 42, 84]];
      const mallSpecs = [['mall', 54, 36, 24], ['mall', 48, 34, 22]];
      const gasSpecs = [['gasStation', 36, 28, 15], ['gasStation', 36, 28, 15]];
      const oilSpecs = [['oilTank', 34, 34, 22], ['oilTank', 30, 30, 20]];
      const landmarkSpecs = [
        ['stadium', 74, 60, 34], ['tvTower', 42, 42, 114],
        ['eiffel', 48, 48, 116], ['liberty', 44, 44, 98],
        ['bigben', 38, 38, 104], ['pyramid', 76, 76, 56],
        ['pisa', 44, 44, 82], ['opera', 72, 52, 38],
        ['pagoda', 42, 42, 88],
      ];
      for (const s of smallSpecs) steps.push(() => A.buildings.small.push(buildTemplate(s[0], rng, s[1], s[2], s[3])));
      for (const s of mediumSpecs) steps.push(() => A.buildings.medium.push(buildTemplate(s[0], rng, s[1], s[2], s[3])));
      for (const s of largeSpecs) steps.push(() => A.buildings.large.push(buildTemplate(s[0], rng, s[1], s[2], s[3])));
      for (const s of mallSpecs) steps.push(() => A.buildings.mall.push(buildTemplate(s[0], rng, s[1], s[2], s[3])));
      for (const s of gasSpecs) steps.push(() => A.buildings.gas.push(buildTemplate(s[0], rng, s[1], s[2], s[3])));
      for (const s of oilSpecs) steps.push(() => A.buildings.oil.push(buildTemplate(s[0], rng, s[1], s[2], s[3])));
      for (const s of landmarkSpecs) steps.push(() => A.buildings.landmark.push(buildTemplate(s[0], rng, s[1], s[2], s[3])));
      steps.push(() => {
        A.cars = [];
        for (const c of PAL.carColors) A.cars.push(car('sedan', c));
        A.cars.push(car('taxi', '#ffcc33'), car('taxi', '#ffcc33'), car('police', '#f5f5f5'));
        A.cars.push(car('bus', '#ff9a3d'), car('bus', '#3fcf6b'), car('truck', '#3d8bff'), car('truck', '#ff4d5e'));
        A.cars.push(car('tanker', '#f24848')); // 索引 15：高爆移动油罐车！
        A.tanker = A.cars[A.cars.length - 1];
      });
      steps.push(() => {
        A.peds = [];
        for (let i = 0; i < 12; i++) A.peds.push(person(H(PAL.shirts[i % PAL.shirts.length]), H(PAL.pants[i % 4]), H(PAL.skins[i % 3]), H(PAL.hairs[i % 5])));
        A.trees = [0, 1, 2, 3, 4, 5, 6].map(tree); // 0..3 常规/松树, 4..5 樱花, 6 沙漠棕榈
        A.lamp = lamp(); A.hydrant = hydrant(); A.fountain = fountain();
      });
      steps.push(() => {
        A.ufoMother = buildUfo(48, 20, true);
        A.ufoScout = buildUfo(26, 13, false);
        A.tank = buildTank();
        A.mayor = buildMayor();
        A.general = buildGeneral();
        A.soldier = buildSoldier();
        A.marsAlien = buildMarsAlien();
        A.crates = { rage: buildSupplyCrate('rage'), fire: buildSupplyCrate('fire') };
      });
      // 分帧执行，显示进度
      return new Promise((resolve) => {
        let i = 0;
        const tick = () => {
          const t0 = performance.now();
          while (i < steps.length && performance.now() - t0 < 30) steps[i++]();
          if (onProgress) onProgress(i / steps.length);
          if (i < steps.length) setTimeout(tick, 0); else { A.ready = true; resolve(); }
        };
        tick();
      });
    },
  };
})(window.MG);
