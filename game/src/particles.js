// particles.js — 粒子（喷火/火苗/烟/尘/碎块/水/冲击环/树叶）、火焰命中检测、得分飘字
'use strict';
(function (MG) {
  const T = (MG.PT = { FIRE: 0, FLAME: 1, SMOKE: 2, DUST: 3, DEBRIS: 4, SPARK: 5, WATER: 6, RING: 7, LEAF: 8, SLASH: 9 });
  const FIRE_DMG = 0.55;
  const tmp = { sx: 0, sy: 0, d: 0 };

  function fireColor(t) {
    if (t < 0.12) return '#fffbe0';
    if (t < 0.3) return '#ffe066';
    if (t < 0.55) return '#ffa62b';
    if (t < 0.8) return '#ff5a1f';
    return '#c4361f';
  }

  const P = (MG.Particles = {
    list: [], popups: [],
    clear() { this.list.length = 0; this.popups.length = 0; },
    add(type, x, y, z, vx, vy, vz, life, size, color) {
      if (this.list.length >= MG.CONFIG.maxParticles) return null;
      const p = { type, x, y, z, vx, vy, vz, life, age: 0, size, color, hit: false, ground: false };
      this.list.push(p);
      return p;
    },
    popup(x, y, z, text, color, big) {
      if (this.popups.length >= 24) this.popups.shift();
      this.popups.push({ x, y, z, text, color: color || '#ffd34d', age: 0, big: !!big });
    },
    // 常用组合
    smoke(x, y, z, n, size) {
      for (let i = 0; i < n; i++) this.add(T.SMOKE, x + MG.rr(-2, 2), y + MG.rr(-2, 2), z, MG.rr(-6, 6), MG.rr(-6, 6), MG.rr(10, 22), MG.rr(1.4, 2.6), size || MG.rr(2, 4));
    },
    dustRing(x, y, n, speed, size) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + MG.rr(-0.2, 0.2), s = speed * MG.rr(0.6, 1.1);
        this.add(T.DUST, x + Math.cos(a) * 4, y + Math.sin(a) * 4, MG.rr(0, 3), Math.cos(a) * s, Math.sin(a) * s, MG.rr(2, 10), MG.rr(0.6, 1.2), size || MG.rr(2, 4));
      }
    },
    debris(x, y, z, n, colors, power) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = MG.rr(10, 50) * (power || 1);
        this.add(T.DEBRIS, x, y, z, Math.cos(a) * s, Math.sin(a) * s, MG.rr(20, 80) * (power || 1), MG.rr(1.2, 2.4), MG.ri(1, 3), MG.pick(colors));
      }
    },
    explosion(x, y, z, size) {
      for (let i = 0; i < 26 * size; i++) {
        const a = Math.random() * Math.PI * 2, s = MG.rr(10, 55) * size;
        this.add(T.FLAME, x, y, z + MG.rr(0, 4), Math.cos(a) * s, Math.sin(a) * s, MG.rr(10, 60), MG.rr(0.35, 0.8), MG.rr(2, 4.5));
      }
      for (let i = 0; i < 12 * size; i++) {
        const a = Math.random() * Math.PI * 2, s = MG.rr(30, 90);
        this.add(T.SPARK, x, y, z + 2, Math.cos(a) * s, Math.sin(a) * s, MG.rr(40, 110), MG.rr(0.4, 0.9), 1, '#fff2a0');
      }
      this.smoke(x, y, z + 4, Math.round(10 * size), 4);
      this.add(T.RING, x, y, 0, 0, 0, 0, 0.4, 2, 'rgba(255,220,150,');
    },

    update(dt) {
      const L = this.list;
      let w = 0;
      for (let i = 0; i < L.length; i++) {
        const p = L[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        switch (p.type) {
          case T.FIRE:
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            if (p.z <= 0 && !p.ground) {
              p.ground = true; p.z = 0; p.vz = 0; p.vx *= 0.35; p.vy *= 0.35;
              if (Math.random() < 0.06) MG.World.scorch(p.x, p.y, MG.rr(3, 7), 0.16);
            }
            if (p.ground) { p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; p.vz = 10; }
            if (!p.hit) fireTest(p);
            break;
          case T.FLAME:
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            p.vx *= 1 - 4 * dt; p.vy *= 1 - 4 * dt; p.vz += 30 * dt;
            break;
          case T.SMOKE:
            p.x += p.vx * dt + 5 * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            p.vx *= 1 - 1.5 * dt; p.vy *= 1 - 1.5 * dt;
            p.size += dt * 3.2;
            break;
          case T.DUST:
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            p.vx *= 1 - 3.5 * dt; p.vy *= 1 - 3.5 * dt; p.vz *= 1 - 2 * dt;
            p.size += dt * 2.5;
            break;
          case T.DEBRIS: case T.SPARK: case T.WATER: case T.LEAF: {
            const g = p.type === T.LEAF ? 40 : p.type === T.WATER ? 160 : 220;
            p.vz -= g * dt;
            if (p.type === T.LEAF) { p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; p.vz = Math.max(p.vz, -12); }
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
            if (p.z <= 0) {
              p.z = 0;
              if (p.type === T.WATER || p.type === T.SPARK) { p.age = p.life; break; }
              if (p.vz < -25) { p.vz = -p.vz * 0.35; p.vx *= 0.6; p.vy *= 0.6; } else { p.vz = 0; p.vx *= 0.8; p.vy *= 0.8; }
            }
            break;
          }
          case T.RING:
            p.size += dt * 140;
            break;
          case T.SLASH:
            break;
        }
        if (p.age < p.life) L[w++] = p;
      }
      L.length = w;
      for (const t of this.popups) { t.age += dt; t.z += dt * 18; }
      while (this.popups.length && this.popups[0].age > 1.1) this.popups.shift();
    },

    draw(ctx) {
      const Cam = MG.Cam, L = this.list;
      // 冲击环：画在地面坐标系
      Cam.groundMatrix(ctx);
      ctx.lineWidth = 3;
      for (const p of L) {
        if (p.type !== T.RING) continue;
        const a = 1 - p.age / p.life;
        ctx.strokeStyle = p.color + (a * 0.8).toFixed(2) + ')';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size, p.size, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // 尘土 / 碎块 / 水 / 树叶
      for (const p of L) {
        if (p.type === T.DUST) {
          Cam.project(p.x, p.y, p.z, tmp);
          const a = (1 - p.age / p.life) * 0.7;
          ctx.fillStyle = `rgba(214,200,176,${a.toFixed(2)})`;
          const s = p.size;
          ctx.fillRect(Math.round(tmp.sx - s / 2), Math.round(tmp.sy - s / 2), Math.round(s), Math.round(s * 0.8));
        } else if (p.type === T.DEBRIS || p.type === T.WATER || p.type === T.LEAF) {
          Cam.project(p.x, p.y, p.z, tmp);
          ctx.fillStyle = p.type === T.WATER ? (p.age % 0.2 < 0.1 ? '#8fd8ff' : '#e0f6ff') : p.color;
          ctx.fillRect(Math.round(tmp.sx), Math.round(tmp.sy), p.size, p.size);
        }
      }
      // 火焰类
      for (const p of L) {
        if (p.type !== T.FIRE && p.type !== T.FLAME && p.type !== T.SPARK) continue;
        Cam.project(p.x, p.y, p.z, tmp);
        const t = p.age / p.life;
        if (p.type === T.SPARK) { ctx.fillStyle = p.color; ctx.fillRect(Math.round(tmp.sx), Math.round(tmp.sy), 1, 1); continue; }
        const s = Math.max(1, Math.round(p.size * (p.type === T.FIRE ? 0.7 + t * 1.5 : 1.2 - t * 0.8)));
        ctx.fillStyle = fireColor(p.type === T.FIRE ? t : t * 0.8 + 0.15);
        ctx.fillRect(Math.round(tmp.sx - s / 2), Math.round(tmp.sy - s / 2), s, s);
      }
      // 烟
      for (const p of L) {
        if (p.type !== T.SMOKE) continue;
        Cam.project(p.x, p.y, p.z, tmp);
        const t = p.age / p.life, a = Math.min(1, t * 6) * (1 - t) * 0.55;
        const g = Math.round(70 + t * 50);
        ctx.fillStyle = `rgba(${g},${g - 6},${g + 18},${a.toFixed(2)})`;
        const s = Math.round(p.size);
        ctx.fillRect(Math.round(tmp.sx - s / 2), Math.round(tmp.sy - s / 2), s, s);
      }
      // 挥爪挠击三道亮色弧形爪痕（vx=朝向, vy=方向+1/-1/0双爪X字, vz=半径）
      for (const p of L) {
        if (p.type !== T.SLASH) continue;
        const t = p.age / p.life;
        const alpha = Math.pow(1 - t, 1.3);
        const head = p.vx, dir = p.vy, rad = p.vz || 26;
        const drawClawArc = (dSign, zOff, col) => {
          const span = 1.65;
          const aStart = head - dSign * span * 0.55;
          const aEnd = head + dSign * span * 0.55;
          const prog = Math.min(1, t * 2.8);
          const tailP = Math.max(0, t * 1.4 - 0.25);
          for (let cl = -1; cl <= 1; cl++) {
            const cz = p.z + zOff + cl * 5.2;
            const cr = rad + (cl === 0 ? 2 : -1);
            ctx.beginPath();
            const segs = 10;
            for (let si = 0; si <= segs; si++) {
              const u = tailP + (prog - tailP) * (si / segs);
              const ang = aStart + (aEnd - aStart) * u;
              const wx = p.x + Math.cos(ang) * cr;
              const wy = p.y + Math.sin(ang) * cr;
              const wz = cz - u * 4 + (cl === 0 ? 1 : 0);
              Cam.project(wx, wy, wz, tmp);
              if (si === 0) ctx.moveTo(tmp.sx, tmp.sy);
              else ctx.lineTo(tmp.sx, tmp.sy);
            }
            ctx.lineCap = 'round';
            ctx.strokeStyle = col;
            ctx.globalAlpha = alpha * (cl === 0 ? 0.95 : 0.72);
            ctx.lineWidth = cl === 0 ? 3.2 : 2.0;
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.globalAlpha = alpha * (cl === 0 ? 0.9 : 0.6);
            ctx.lineWidth = cl === 0 ? 1.4 : 0.9;
            ctx.stroke();
          }
        };
        if (dir === 0) {
          drawClawArc(1, 2, p.color || '#ffd34d');
          drawClawArc(-1, -2, p.color || '#ff9f43');
        } else {
          drawClawArc(dir, 0, p.color || '#ffe885');
        }
      }
      ctx.globalAlpha = 1;
      // 飘字
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      for (const t of this.popups) {
        Cam.project(t.x, t.y, t.z, tmp);
        if (tmp.sx < -48 || tmp.sx > Cam.W + 48 || tmp.sy < -24 || tmp.sy > Cam.H + 24) continue;
        ctx.font = t.big ? 'bold 12px "Microsoft YaHei", sans-serif' : 'bold 8px "Microsoft YaHei", sans-serif';
        ctx.globalAlpha = Math.min(1, (1.1 - t.age) * 3);
        ctx.lineWidth = 3; ctx.strokeStyle = '#1a1030';
        ctx.strokeText(t.text, Math.round(tmp.sx), Math.round(tmp.sy));
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, Math.round(tmp.sx), Math.round(tmp.sy));
      }
      ctx.globalAlpha = 1;
    },
  });

  // 喷火粒子命中：楼（含高度）、道具、车、行人
  function fireTest(p) {
    const W = MG.World;
    const near = W.grid.query(p.x - 2, p.y - 2, p.x + 2, p.y + 2);
    for (const o of near) {
      if (o.box) {
        if (o.state !== 'ok') continue;
        if (Math.abs(p.x - o.x) <= o.hx + 1 && Math.abs(p.y - o.y) <= o.hy + 1 && p.z <= o.hgt) {
          const l = Math.hypot(p.vx, p.vy) || 1;
          o.damage(FIRE_DMG, p.vx / l, p.vy / l, 'fire');
          o.ignite(0.025);
          hitStop(p);
          return;
        }
      } else if (!o.gone && Math.hypot(p.x - o.x, p.y - o.y) < o.rad + 1.5 && p.z < o.hgt) {
        o.hit('fire', p.vx, p.vy);
        if (o.kind !== 'fountain') { hitStop(p); return; }
      }
    }
    if (p.z > 14) return;
    const dyn = W.dgrid.query(p.x - 6, p.y - 6, p.x + 6, p.y + 6);
    for (const o of dyn) {
      if (o.isCar) {
        if (!o.gone && Math.hypot(p.x - o.x, p.y - o.y) < o.rad + 1 && p.z < o.hgt + o.z) { o.ignite(); hitStop(p); return; }
      } else if (!o.dead && o.onFire <= 0 && Math.hypot(p.x - o.x, p.y - o.y) < 4.5) { o.ignite(0, p.x, p.y); }
    }
  }
  function hitStop(p) {
    p.hit = true; p.vx *= 0.15; p.vy *= 0.15; p.vz = 14; p.age = Math.max(p.age, p.life * 0.45);
  }
})(window.MG);
