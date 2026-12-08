// core.js — 全局命名空间 MG、可调配置、数学/颜色工具、随机数、输入
'use strict';
window.MG = window.MG || {};
(function (MG) {
  MG.CONFIG = {
    squash: 0.75,          // skill：俯视角压扁系数
    spacing: 1,            // skill：每层切片抬高 1 像素
    zoom: 3, zoomMin: 2, zoomMax: 6,
    blocks: 10,            // 城市 10×10 街区
    cell: 128,             // 每格 = 街区 96 + 道路 32
    road: 32,
    sidewalk: 6,
    seed: 20261207,
    cars: 48,
    peds: 280,
    maxParticles: 2800,
    monster: {
      radius: 11, speed: 34, sprint: 66, turnRate: 3.2,
      fireMax: 100, fireDrain: 20, fireRegen: 24,
      stompCD: 3.5, tailCD: 2.2, roarCD: 6,
    },
  };

  // ---------- 数学 ----------
  MG.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  MG.lerp = (a, b, t) => a + (b - a) * t;
  MG.wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  MG.rr = (a, b) => a + (b - a) * Math.random();
  MG.ri = (a, b) => Math.floor(a + (b - a + 1) * Math.random());
  MG.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  // 点到轴对齐矩形的距离平方
  MG.distToBox2 = (px, py, cx, cy, hx, hy) => {
    const dx = Math.max(Math.abs(px - cx) - hx, 0), dy = Math.max(Math.abs(py - cy) - hy, 0);
    return dx * dx + dy * dy;
  };
  // 稳定整数哈希 → [0,1)
  MG.hash = (a, b, c, d) => {
    let h = (a * 374761393 + b * 668265263 + c * 2147483647 + (d || 0) * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  // ---------- 随机数（可复现） ----------
  MG.RNG = class {
    constructor(seed) { this.s = seed >>> 0 || 1; }
    next() {
      let t = (this.s = (this.s + 0x6d2b79f5) | 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return Math.floor(a + (b - a + 1) * this.next()); }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    chance(p) { return this.next() < p; }
  };

  // ---------- 颜色（数字 0xRRGGBB） ----------
  MG.hex = (s) => parseInt(s.slice(1), 16);
  MG.css = (n) => '#' + (n & 0xffffff).toString(16).padStart(6, '0');
  MG.mixN = (a, b, t) => {
    const r = ((a >> 16) & 255) + ((((b >> 16) & 255) - ((a >> 16) & 255)) * t);
    const g = ((a >> 8) & 255) + ((((b >> 8) & 255) - ((a >> 8) & 255)) * t);
    const bl = (a & 255) + (((b & 255) - (a & 255)) * t);
    return ((r & 255) << 16) | ((g & 255) << 8) | (bl & 255);
  };
  // 色相偏移明暗：k>0 偏暖亮，k<0 偏冷暗（skill：3-4 阶 hue-shift）
  const WARM = 0xfff4d6, COOL = 0x261e54;
  MG.tone = (n, k) => (k >= 0 ? MG.mixN(n, WARM, Math.min(k, 1)) : MG.mixN(n, COOL, Math.min(-k, 1)));

  // ---------- 输入 ----------
  const Input = (MG.Input = {
    keys: {}, pressed: {},
    mouse: { x: -1, y: -1, left: false, right: false, middle: false, moved: false },
    wheel: 0,
    init(canvas) {
      window.addEventListener('keydown', (e) => {
        if (!this.keys[e.code]) this.pressed[e.code] = true;
        this.keys[e.code] = true;
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      });
      window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
      window.addEventListener('blur', () => { this.keys = {}; this.mouse.left = this.mouse.right = false; });
      window.addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; });
      canvas.addEventListener('mousedown', (e) => {
        if (e.button === 0) { this.mouse.left = true; this.pressed.Mouse0 = true; }
        if (e.button === 1) { this.mouse.middle = true; e.preventDefault(); }
        if (e.button === 2) { this.mouse.right = true; this.pressed.Mouse2 = true; }
      });
      window.addEventListener('mouseup', (e) => {
        if (e.button === 0) this.mouse.left = false;
        if (e.button === 1) this.mouse.middle = false;
        if (e.button === 2) this.mouse.right = false;
      });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      // 仅在画布上监听滚轮缩放，避免拦截侧边调试面板等 UI 的正常滚动
      canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    },
    down(code) { return !!this.keys[code]; },
    hit(code) { return !!this.pressed[code]; },
    endFrame() { this.pressed = {}; this.wheel = 0; },
  });
})(window.MG);
