// voxel.js — 体素体积 + 导出 sprite-stacking 切片条带（参考 skill scripts/articulate.py 的 VoxelVolume）
// 坐标：x 向右，y 向"前"（切片图向下，skill 约定前方朝 +y），z 向上（切片序号）
'use strict';
(function (MG) {
  // 体素颜色 = 材质(高 8 位) | RGB
  const MAT_SOLID = 1, MAT_EMIT = 2, MAT_GLASS = 3;
  MG.C = (hexOrNum) => ((MAT_SOLID << 24) | (typeof hexOrNum === 'string' ? MG.hex(hexOrNum) : hexOrNum)) >>> 0;
  MG.E = (hexOrNum) => ((MAT_EMIT << 24) | (typeof hexOrNum === 'string' ? MG.hex(hexOrNum) : hexOrNum)) >>> 0;
  MG.G = (hexOrNum) => ((MAT_GLASS << 24) | (typeof hexOrNum === 'string' ? MG.hex(hexOrNum) : hexOrNum)) >>> 0;
  MG.matOf = (v) => v >>> 24;
  MG.rgbOf = (v) => v & 0xffffff;

  class Voxel {
    constructor(w, d, h) {
      this.w = w; this.d = d; this.h = h;
      this.data = new Uint32Array(w * d * h);
    }
    inb(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.d && z < this.h; }
    get(x, y, z) { return this.inb(x, y, z) ? this.data[(z * this.d + y) * this.w + x] : 0; }
    set(x, y, z, c) {
      x = Math.round(x); y = Math.round(y); z = Math.round(z);
      if (this.inb(x, y, z)) this.data[(z * this.d + y) * this.w + x] = c >>> 0;
    }
    clone() { const v = new Voxel(this.w, this.d, this.h); v.data.set(this.data); return v; }
    _put(x, y, z, c) {
      const val = typeof c === 'function' ? c(x, y, z) : c;
      if (val === undefined || val === null || val === false) return;
      this.data[(z * this.d + y) * this.w + x] = val >>> 0;
    }
    // 闭区间整数盒
    box(x0, y0, z0, x1, y1, z1, c) {
      x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0)); z0 = Math.max(0, Math.round(z0));
      x1 = Math.min(this.w - 1, Math.round(x1)); y1 = Math.min(this.d - 1, Math.round(y1)); z1 = Math.min(this.h - 1, Math.round(z1));
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this._put(x, y, z, c);
    }
    // 椭球（中心可为半整数以保持对称）
    ellipsoid(cx, cy, cz, rx, ry, rz, c) {
      const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(this.w - 1, Math.ceil(cx + rx));
      const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(this.d - 1, Math.ceil(cy + ry));
      const z0 = Math.max(0, Math.floor(cz - rz)), z1 = Math.min(this.h - 1, Math.ceil(cz + rz));
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry, dz = (z - cz) / rz;
        if (dx * dx + dy * dy + dz * dz <= 1) this._put(x, y, z, c);
      }
    }
    // 竖直圆柱
    cylinder(cx, cy, z0, z1, r, c) {
      const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(this.w - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.d - 1, Math.ceil(cy + r));
      z0 = Math.max(0, Math.round(z0)); z1 = Math.min(this.h - 1, Math.round(z1));
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy <= r * r) this._put(x, y, z, c);
      }
    }
    carveSphere(cx, cy, cz, r) { this.ellipsoid(cx, cy, cz, r, r, r, 0); }
    // 遍历所有非空体素：fn 返回新值（0=删除）或 undefined（保持）
    map(fn) {
      const { w, d, h, data } = this;
      for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
        const i = (z * d + y) * w + x, v = data[i];
        if (!v) continue;
        const r = fn(v, x, y, z);
        if (r !== undefined) data[i] = r >>> 0;
      }
    }
    // 某 (x,z) 列中最靠前（y 最大）的体素 y，没有返回 -1
    frontY(x, z) { for (let y = this.d - 1; y >= 0; y--) if (this.get(x, y, z)) return y; return -1; }

    /**
     * 导出切片条带：canvas 宽 = w*h（第 z 片在 x=z*w 处），高 = d
     * 着色：顶面偏暖亮、侧面按光照方向（对象空间，左上来光）、靠地面加 AO
     */
    toStrip(opt) {
      opt = opt || {};
      const { w, d, h, data } = this;
      const lx = -0.6, ly = -0.8;
      const top = opt.top ?? 0.2, side = opt.side ?? 0.26, ao = opt.ao ?? 0.18, aoH = opt.aoH ?? 5;
      const cv = document.createElement('canvas');
      cv.width = w * h; cv.height = d;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(w * h, d);
      const px = new Uint32Array(img.data.buffer);
      const stride = w * h;
      const empty = (x, y, z) => !(x >= 0 && y >= 0 && z >= 0 && x < w && y < d && z < h) || !data[(z * d + y) * w + x];
      for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
        const v = data[(z * d + y) * w + x];
        if (!v) continue;
        const mat = v >>> 24;
        let rgb = v & 0xffffff;
        if (mat !== MAT_EMIT) {
          let k = 0;
          const nx = (empty(x - 1, y, z) ? -1 : 0) + (empty(x + 1, y, z) ? 1 : 0);
          const ny = (empty(x, y - 1, z) ? -1 : 0) + (empty(x, y + 1, z) ? 1 : 0);
          if (nx || ny) { const l = Math.hypot(nx, ny); k += side * ((nx * lx + ny * ly) / l); }
          if (empty(x, y, z + 1)) k += top;
          if (z < aoH) k -= ao * (1 - z / aoH);
          if (mat === MAT_GLASS) k *= 0.5;
          rgb = MG.tone(rgb, k);
        }
        px[z * w + x + y * stride] = 0xff000000 | ((rgb & 255) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 255);
      }
      ctx.putImageData(img, 0, 0);
      return { canvas: cv, w, d, count: h };
    }
  }
  MG.Voxel = Voxel;
})(window.MG);
