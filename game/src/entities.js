// entities.js — 计分连击、范围爆炸、楼房(完好→受损→倒塌→瓦砾)、道具、车辆交通、行人人群
'use strict';
(function (MG) {
  const CFG = MG.CONFIG;
  const PT = MG.PT;

  // 太阳投影方向（世界坐标，与 voxel.js 左上来光一致：阴影投向右下）
  const SUN_X = 0.28, SUN_Y = 0.34;

  // 绘制轴对齐矩形沿太阳向量拉伸的精确 3D 地面投影（支持昼夜东西向太阳动态扫影！）
  function boxShadow(ctx, x, y, hx, hy, h) {
    if (h <= 0.5) return;
    const sx = (MG.Sky && MG.Sky.active) ? MG.Sky.sunX : SUN_X;
    const sy = (MG.Sky && MG.Sky.active) ? MG.Sky.sunY : SUN_Y;
    const dx = h * sx, dy = h * sy;
    const x0 = x - hx, x1 = x + hx, y0 = y - hy, y1 = y + hy;
    if (dx >= 0) {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(x1 + dx, y0 + dy);
      ctx.lineTo(x1 + dx, y1 + dy);
      ctx.lineTo(x0 + dx, y1 + dy);
      ctx.lineTo(x0, y1);
    } else {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + dx, y1 + dy);
      ctx.lineTo(x0 + dx, y1 + dy);
      ctx.lineTo(x0 + dx, y0 + dy);
    }
    ctx.closePath();
  }

  // 绘制旋转矩形阴影（用于车辆）
  function rotRectShadow(ctx, x, y, hw, hd, heading, offX, offY) {
    const fx = Math.cos(heading), fy = Math.sin(heading);
    const rx = -fy, ry = fx;
    const cx = x + offX, cy = y + offY;
    ctx.moveTo(cx - rx * hw - fx * hd, cy - ry * hw - fy * hd);
    ctx.lineTo(cx + rx * hw - fx * hd, cy + ry * hw - fy * hd);
    ctx.lineTo(cx + rx * hw + fx * hd, cy + ry * hw + fy * hd);
    ctx.lineTo(cx - rx * hw + fx * hd, cy - ry * hw + fy * hd);
    ctx.closePath();
  }

  function circleShadow(ctx, x, y, r) {
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  // ================= 计分、暴走倍率与排行榜 =================
  const CHAIN_RE = /多米诺|连环|飞层|飞击|传染|连锁|连招/;
  const Score = (MG.Score = {
    value: 0, best: 0, combo: 0, maxCombo: 0, comboTimer: 0, mult: 1,
    overdriveScore: 0, scoreLocked: false,
    counts: { bld: 0, blk: 0, car: 0, ped: 0, prop: 0, landmark: 0, chain: 0 },
    _dirtyBest: false, _saveCD: 0,
    init() {
      try { this.best = parseInt(localStorage.getItem('mg_best') || '0', 10) || 0; } catch (_) {}
      if (!this._boundUnload) {
        this._boundUnload = true;
        window.addEventListener('beforeunload', () => this.flushBest());
        document.addEventListener('visibilitychange', () => { if (document.hidden) this.flushBest(); });
      }
    },
    flushBest() {
      if (!this._dirtyBest) return;
      this._dirtyBest = false;
      try { localStorage.setItem('mg_best', String(this.best)); } catch (_) {}
    },
    reset() {
      this.flushBest();
      this.value = 0; this.combo = 0; this.maxCombo = 0; this.comboTimer = 0; this.mult = 1;
      this.overdriveScore = 0; this.scoreLocked = false;
      this.counts = { bld: 0, blk: 0, car: 0, ped: 0, prop: 0, landmark: 0, chain: 0 };
    },
    effectiveMult() {
      const odMul = (MG.overdriveActive && MG.OVERDRIVE && MG.OVERDRIVE.enabled) ? (MG.OVERDRIVE.scoreMultiplier || 2) : 1;
      return this.mult * odMul;
    },
    countsLocked() { return this.scoreLocked || !!MG.Campaign?.isFreezingMainTimer(); },
    add(base, kind, x, y, z, label, isChain) {
      if (this.countsLocked()) return 0;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.comboTimer = 3.2;
      this.mult = Math.min(5, 1 + Math.floor(this.combo / 5) * 0.5);
      if (this.combo >= 5 && this.combo % 5 === 0 && MG.Audio) {
        MG.Audio.play('comboUp', 0.9, Math.min(20, this.combo * 0.5));
      }
      const odMul = (MG.overdriveActive && MG.OVERDRIVE && MG.OVERDRIVE.enabled) ? (MG.OVERDRIVE.scoreMultiplier || 2) : 1;
      const pts = Math.round(base * this.mult * odMul);
      this.value += pts;
      if (odMul > 1) this.overdriveScore += pts;
      if (this.value > this.best) {
        this.best = this.value;
        this._dirtyBest = true;
      }
      if (kind && this.counts[kind] !== undefined) this.counts[kind]++;
      if (isChain || (label && CHAIN_RE.test(label))) this.counts.chain++;
      if (x !== undefined) {
        const big = base >= 200 || odMul > 1 && base >= 120;
        const txt = label ? `${label} +${pts}` : `+${pts}`;
        const col = odMul > 1 && big ? '#ffcf5c' : big ? '#ffe066' : kind === 'fire' ? '#ff8c3b' : kind === 'car' ? '#ff9f43' : kind === 'ped' ? '#8ff6ff' : '#ffffff';
        MG.Particles.popup(x, y, z || 14, txt, col, big);
      }
      return pts;
    },
    _lbKey(mode) {
      if (mode === 'daily') {
        const info = MG.getDailyInfo ? MG.getDailyInfo() : { dateStr: 'today' };
        return 'mg_lb_daily_' + info.dateStr;
      }
      return 'mg_lb_overdrive';
    },
    getLeaderboard(mode) {
      try {
        const raw = localStorage.getItem(this._lbKey(mode));
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (_) { return []; }
    },
    recordRun(mode, seed) {
      this.flushBest();
      const key = this._lbKey(mode);
      const list = this.getLeaderboard(mode);
      const prevTop = list.length ? list[0].score : 0;
      const now = new Date();
      const pad2 = (n) => String(n).padStart(2, '0');
      const timeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
      const entry = {
        id: Date.now(),
        score: this.value,
        maxCombo: this.maxCombo,
        bld: this.counts.bld,
        car: this.counts.car,
        landmark: this.counts.landmark,
        chain: this.counts.chain,
        odScore: this.overdriveScore,
        seed: seed >>> 0,
        time: timeStr,
      };
      list.push(entry);
      list.sort((a, b) => b.score - a.score);
      if (list.length > 8) list.length = 8;
      try { localStorage.setItem(key, JSON.stringify(list)); } catch (_) {}
      const rank = list.findIndex((x) => x.id === entry.id) + 1;
      return { rank, list, isNewBest: this.value > prevTop, bestScore: list[0].score };
    },
    update(dt) {
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) { this.combo = 0; this.mult = 1; }
      }
      if (this._dirtyBest) {
        this._saveCD -= dt;
        if (this._saveCD <= 0) { this._saveCD = 1.5; this.flushBest(); }
      }
    },
    pct() {
      const W = MG.World;
      return W.totalValue > 0 ? Math.min(100, (W.destroyedValue / W.totalValue) * 100) : 0;
    },
  });

  // ================= 顿帧与闪光（暴击 / 大招反馈；暴走期缩短并节流连续顿帧保流畅节奏） =================
  MG.hitstop = 0;
  let lastHitstopAt = 0;
  MG.triggerHitstop = function (dur, flashColor, flashAlpha) {
    const now = performance.now();
    const od = !!MG.overdriveActive;
    if (od && now - lastHitstopAt < 210) {
      if (flashColor && MG.Render) {
        MG.Render.flashColor = flashColor;
        MG.Render.flashAlpha = Math.max(MG.Render.flashAlpha || 0, (flashAlpha || 0.2) * 0.7);
      }
      return;
    }
    lastHitstopAt = now;
    const effDur = od ? Math.min(0.022, (dur || 0.045) * 0.5) : (dur || 0.045);
    MG.hitstop = Math.max(MG.hitstop || 0, effDur);
    if (flashColor && MG.Render) {
      MG.Render.flashColor = flashColor;
      MG.Render.flashAlpha = Math.max(MG.Render.flashAlpha || 0, flashAlpha || 0.22);
    }
  };

  // 点到线段 (ax,ay)-(bx,by) 最近点距离
  function distPointSeg(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const len2 = abx * abx + aby * aby;
    const t = len2 > 1e-4 ? MG.clamp(((px - ax) * abx + (py - ay) * aby) / len2, 0, 1) : 0;
    return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
  }

  // ================= 统一范围冲击（爆炸 / 跺脚 / 甩尾） =================
  MG.blast = function (x, y, radius, dmg, kind, push) {
    const W = MG.World, r2 = radius * radius;
    let hits = 0;
    const stat = W.grid.query(x - radius, y - radius, x + radius, y + radius);
    for (const o of stat) {
      if (o.box) {
        if (o.state !== 'ok') continue;
        const d2 = MG.distToBox2(x, y, o.x, o.y, o.hx, o.hy);
        if (d2 > r2) continue;
        hits++;
        const fall = 1 - Math.sqrt(d2) / (radius * 1.2);
        const dx = o.x - x, dy = o.y - y, l = Math.hypot(dx, dy) || 1;
        o.damage(dmg * fall, dx / l, dy / l, kind);
        if (kind === 'boom' && fall > 0.35) o.ignite(0.55);
      } else if (!o.gone) {
        const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy);
        if (d <= radius + o.rad) {
          hits++;
          const l = d || 1;
          o.hit(kind, (dx / l) * (push || 50), (dy / l) * (push || 50));
        }
      }
    }
    const dyn = W.dgrid.query(x - radius, y - radius, x + radius, y + radius);
    for (const o of dyn) {
      const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy);
      if (d > radius + (o.rad || 2)) continue;
      const l = d || 1, fall = Math.max(0.35, 1 - d / (radius + 6));
      if (o.isCar) {
        if (o.gone) continue;
        hits++;
        // 跺脚正脚底的车直接压扁，外圈冲击波才震飞；甩尾击飞的车辆会顺带引燃！
        if (kind === 'stomp' && d < 24 && o.state !== 'flat' && o.state !== 'wreck') o.flatten();
        else if (o.state !== 'flat') o.launch((dx / l) * (push || 70) * fall, (dy / l) * (push || 70) * fall, MG.rr(45, 85) * fall, kind === 'boom' || kind === 'tail');
        else if (kind === 'boom' || kind === 'tail') o.ignite();
      } else if (!o.dead) {
        hits++;
        if ((kind === 'boom' && d > radius * 0.48) || (kind === 'tail' && d > radius * 0.36)) o.ignite(0, x, y);
        else o.kill(kind);
      }
    }
    return hits;
  };

  // ================= 甩尾地面火环（碰人/车燃烧！） =================
  MG.GroundFireRing = class {
    constructor(x, y, rIn, rOut, life) {
      this.x = x; this.y = y; this.rIn = rIn || 13; this.rOut = rOut || 44;
      this.life = life || 5.2; this.age = 0; this.tickCD = 0; this.gone = false;
      this.pts = [];
      const W = MG.World;
      const cnt = 18;
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2 + MG.rr(-0.08, 0.08);
        const r = MG.rr(this.rIn + 4, this.rOut - 3);
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (W.isWater && W.isWater(px, py)) continue;
        this.pts.push({ x: px, y: py, a, r, ph: Math.random() * 6.28 });
        if (i % 2 === 0 && W.scorch) W.scorch(px, py, 8, 0.24);
      }
    }
    update(dt) {
      this.age += dt;
      if (this.age >= this.life || !this.pts.length) { this.gone = true; return; }
      const fade = Math.min(1, (this.life - this.age) * 1.1);
      // 沿火环持续喷出跳动像素火苗与黑烟
      if (Math.random() < dt * 44 * fade) {
        const pt = MG.pick(this.pts);
        MG.Particles.add(PT.FLAME, pt.x + MG.rr(-4, 4), pt.y + MG.rr(-4, 4), 1.5, MG.rr(-5, 5), MG.rr(-5, 5), MG.rr(14, 30), MG.rr(0.28, 0.55), MG.rr(2.2, 4.0));
        if (Math.random() < 0.28) {
          MG.Particles.add(PT.SMOKE, pt.x, pt.y, 4, MG.rr(-3, 3), MG.rr(-3, 3), MG.rr(12, 22), MG.rr(0.9, 1.5), MG.rr(2.2, 3.6));
        }
      }
      // 每 0.08s 灼烧碰到的行人、车辆、树木与建筑
      this.tickCD -= dt;
      if (this.tickCD > 0) return;
      this.tickCD = 0.08;
      const W = MG.World, rOut = this.rOut + 4, rIn = Math.max(0, this.rIn - 4);
      const dyn = W.dgrid.query(this.x - rOut, this.y - rOut, this.x + rOut, this.y + rOut);
      for (const o of dyn) {
        const d = Math.hypot(o.x - this.x, o.y - this.y);
        if (d < rIn || d > rOut) continue;
        if (o.isCar) {
          if (!o.gone && o.state !== 'wreck' && o.state !== 'pitfall' && o.state !== 'burn') o.ignite();
        } else if (!o.dead && !o.fallingPit && o.onFire <= 0) {
          o.ignite(0, this.x, this.y);
        }
      }
      if (this.age < 1.2) {
        const stat = W.grid.query(this.x - rOut, this.y - rOut, this.x + rOut, this.y + rOut);
        for (const o of stat) {
          if (o.box) {
            if (o.state === 'ok' && MG.distToBox2(this.x, this.y, o.x, o.y, o.hx, o.hy) <= rOut * rOut) o.ignite(0.14);
          } else if (!o.gone && o.kind === 'tree' && !o.burnt && Math.hypot(o.x - this.x, o.y - this.y) <= rOut) {
            o.hit('fire', 0, 0);
          }
        }
      }
    }
    drawGround(ctx) {
      const fade = Math.min(1, (this.life - this.age) * 1.15);
      if (fade <= 0) return;
      const t = this.age * 9;
      ctx.save();
      for (let i = 0; i < this.pts.length; i++) {
        const pt = this.pts[i];
        const flick = 0.72 + 0.28 * Math.sin(t + pt.ph);
        const r = 6.5 * flick * (0.6 + 0.4 * fade);
        ctx.fillStyle = `rgba(255,86,26,${(0.48 * fade * flick).toFixed(2)})`;
        ctx.fillRect(Math.round(pt.x - r), Math.round(pt.y - r * 0.8), Math.round(r * 2), Math.round(r * 1.6));
        ctx.fillStyle = `rgba(255,222,92,${(0.62 * fade * flick).toFixed(2)})`;
        ctx.fillRect(Math.round(pt.x - r * 0.45), Math.round(pt.y - r * 0.45), Math.max(2, Math.round(r * 0.9)), Math.max(2, Math.round(r * 0.9)));
      }
      ctx.restore();
    }
  };
  MG.spawnGroundFireRing = function (x, y, rIn, rOut, life) {
    const W = MG.World;
    if (!W.fireZones) W.fireZones = [];
    if (W.fireZones.length >= 12) W.fireZones.shift();
    const ring = new MG.GroundFireRing(x, y, rIn, rOut, life);
    if (ring.pts.length) W.fireZones.push(ring);
    return ring;
  };

  // ================= 跺脚像素方块地裂深坑（纯体素方格阶梯边缘，车人会掉进去！） =================
  MG.Fissure = class {
    constructor(x, y, rad) {
      this.x = Math.round(x); this.y = Math.round(y);
      this.rad = rad || 16;
      this.age = 0; this.life = 28; this.gone = false;

      // 在 2px 像素块网格上生成严格正交阶梯状的体素裂坑（无矢量圆弧/斜线，与都市像素块风格一致）
      const G = 2, N = 36, half = N >> 1; // 72×72 世界像素
      this.G = G; this.N = N; this.half = half;
      const grid = new Uint8Array(N * N); // 0=无 1=碎边 2=阶梯裂纹 3=内壁断层 4=深渊黑洞
      this.grid = grid;
      const at = (gx, gy) => (gx >= 0 && gx < N && gy >= 0 && gy < N) ? grid[gy * N + gx] : 0;
      const set = (gx, gy, v) => { if (gx >= 0 && gx < N && gy >= 0 && gy < N) grid[gy * N + gx] = v; };

      const seed = ((this.x * 73856093) ^ (this.y * 19349663) ^ Math.floor(Math.random() * 1e6)) >>> 0;
      const rng = new MG.RNG(seed);
      const rCell = Math.max(4, Math.round(this.rad / G));

      // 1) 主方坑 + 4~5 处错位矩形崩块（形成纯 90° 像素方块缺口）
      const stampRect = (cx, cy, hw, hh) => {
        for (let gy = cy - hh; gy <= cy + hh; gy++) {
          for (let gx = cx - hw; gx <= cx + hw; gx++) set(gx, gy, 4);
        }
      };
      stampRect(half, half, Math.max(2, rCell - 2), Math.max(2, rCell - 2));
      const bites = rng.int(4, 6);
      for (let i = 0; i < bites; i++) {
        const bx = half + rng.int(-rCell + 2, rCell - 2);
        const by = half + rng.int(-rCell + 2, rCell - 2);
        const bw = rng.int(2, Math.max(3, Math.floor(rCell * 0.62)));
        const bh = rng.int(2, Math.max(3, Math.floor(rCell * 0.62)));
        stampRect(bx, by, bw, bh);
      }

      // 2) 上/左内壁断层（2 格厚立体体素路面切面）
      for (let gy = 1; gy < N - 1; gy++) {
        for (let gx = 1; gx < N - 1; gx++) {
          if (at(gx, gy) !== 4) continue;
          if (at(gx, gy - 1) === 0 || at(gx - 1, gy) === 0 || (at(gx, gy - 2) === 0 && rng.chance(0.55))) {
            set(gx, gy, 3);
          }
        }
      }

      // 3) 4~6 条纯正交像素阶梯裂纹（仅水平/竖直折线，绝不画斜向矢量线）
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const arms = rng.int(4, 6);
      for (let i = 0; i < arms; i++) {
        const d0 = dirs[i % 4];
        const perp = [d0[1], d0[0]];
        let cx = half + d0[0] * (rCell - 1) + perp[0] * rng.int(-2, 2);
        let cy = half + d0[1] * (rCell - 1) + perp[1] * rng.int(-2, 2);
        const steps = rng.int(5, 9);
        for (let s = 0; s < steps; s++) {
          if (at(cx, cy) === 0) set(cx, cy, 2);
          if (rng.chance(0.32)) {
            const side = rng.chance(0.5) ? 1 : -1;
            cx += perp[0] * side; cy += perp[1] * side;
            if (at(cx, cy) === 0) set(cx, cy, 2);
          }
          cx += d0[0]; cy += d0[1];
        }
      }

      // 4) 紧贴坑口与裂纹的浅灰崩裂像素碎边块
      for (let gy = 1; gy < N - 1; gy++) {
        for (let gx = 1; gx < N - 1; gx++) {
          if (at(gx, gy) !== 0) continue;
          const adjPit = at(gx + 1, gy) >= 3 || at(gx - 1, gy) >= 3 || at(gx, gy + 1) >= 3 || at(gx, gy - 1) >= 3;
          const adjCrack = at(gx + 1, gy) === 2 || at(gx - 1, gy) === 2 || at(gx, gy + 1) === 2 || at(gx, gy - 1) === 2;
          if (adjPit && rng.chance(0.76)) set(gx, gy, 1);
          else if (adjCrack && rng.chance(0.28)) set(gx, gy, 1);
        }
      }

      // 5) 烘焙成 72×72 锐利像素方框贴图
      const cv = document.createElement('canvas');
      cv.width = cv.height = N * G;
      const g = cv.getContext('2d');
      for (let gy = 0; gy < N; gy++) {
        for (let gx = 0; gx < N; gx++) {
          const v = at(gx, gy);
          if (!v) continue;
          const px = gx * G, py = gy * G;
          const h = MG.hash(gx, gy, 11, seed);
          if (v === 1) {
            // 崩裂混凝土像素方边
            g.fillStyle = h < 0.35 ? '#a9a2b8' : h < 0.72 ? '#878199' : '#6f6980';
            g.fillRect(px, py, G, G);
          } else if (v === 2) {
            // 正交阶梯裂纹（黑芯 + 像素浅边）
            g.fillStyle = '#181324';
            g.fillRect(px, py, G, G);
            if (h < 0.45) { g.fillStyle = '#332c44'; g.fillRect(px, py, 1, 1); }
          } else if (v === 3) {
            // 路面断层立体方壁
            const topEdge = at(gx, gy - 1) <= 2;
            g.fillStyle = topEdge ? (h < 0.5 ? '#4c455e' : '#3d374f') : (h < 0.5 ? '#2b253a' : '#211c2e');
            g.fillRect(px, py, G, G);
            if (topEdge) { g.fillStyle = '#655e7a'; g.fillRect(px, py, G, 1); }
          } else if (v === 4) {
            // 深邃像素方格深渊
            g.fillStyle = h < 0.25 ? '#151024' : '#0b0814';
            g.fillRect(px, py, G, G);
          }
        }
      }
      // 坑外少量散落的 2×2 碎混凝土像素块
      for (let k = 0; k < 10; k++) {
        const rx = half + rng.int(-rCell - 3, rCell + 3);
        const ry = half + rng.int(-rCell - 3, rCell + 3);
        if (at(rx, ry) === 0 && Math.hypot(rx - half, ry - half) <= rCell + 4) {
          g.fillStyle = rng.chance(0.5) ? '#9a93aa' : '#6f6980';
          g.fillRect(rx * G, ry * G, G, G);
        }
      }
      this.canvas = cv;
    }
    contains(px, py, pad) {
      const lx = px - this.x, ly = py - this.y;
      const gx = Math.floor(lx / this.G) + this.half;
      const gy = Math.floor(ly / this.G) + this.half;
      const r = Math.max(0, Math.round((pad || 0) / this.G));
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = gx + dx, ny = gy + dy;
          if (nx >= 0 && nx < this.N && ny >= 0 && ny < this.N && this.grid[ny * this.N + nx] >= 3) return true;
        }
      }
      return false;
    }
    update(dt) {
      this.age += dt;
      if (this.age >= this.life) { this.gone = true; return; }
      if (this.age < 0.08) return;
      const W = MG.World, qr = this.rad * 1.4 + 6;
      const dyn = W.dgrid.query(this.x - qr, this.y - qr, this.x + qr, this.y + qr);
      for (const o of dyn) {
        if (o.isCar) {
          if (o.gone || o.state === 'fly' || o.state === 'pitfall' || o.state === 'wreck') continue;
          if (this.contains(o.x, o.y, 2)) o.fallIntoFissure(this);
        } else if (!o.dead && !o.fallingPit) {
          if (this.contains(o.x, o.y, 1)) o.fallIntoFissure(this);
        }
      }
    }
    drawGround(ctx) {
      const open = Math.min(1, this.age / 0.14);
      const fade = this.life - this.age < 2.2 ? Math.max(0, (this.life - this.age) / 2.2) : 1;
      if (fade <= 0) return;
      const hs = (this.N * this.G) >> 1;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = fade;
      if (open < 0.99) {
        ctx.translate(this.x, this.y);
        ctx.scale(open, open);
        ctx.drawImage(this.canvas, -hs, -hs);
      } else {
        ctx.drawImage(this.canvas, this.x - hs, this.y - hs);
      }
      ctx.restore();
    }
  };

  MG.spawnFissure = function (x, y, rad) {
    const W = MG.World;
    if (!W.fissures) W.fissures = [];
    if (W.fissures.length >= 24) W.fissures.shift();
    const f = new MG.Fissure(x, y, rad);
    W.fissures.push(f);
    MG.Particles.dustRing(x, y, 12, 26, 3.6);
    MG.scareNearby(x, y, 160);
    return f;
  };
  MG.spawnStompFissure = function (x, y) {
    const main = MG.spawnFissure(x, y, 16);
    MG.Audio.play('fissure', 1.0);
    return main;
  };

  // ================= 飞出的楼房中间层块 / 甩尾击飞整段上部楼体 =================
  MG.FlyingSlab = class {
    constructor(srcBld, st, z0, z1, x, y, z, vx, vy, vz, rot, opts) {
      this.isSlab = true;
      this.srcBld = srcBld;
      this.st = st; this.z0 = z0; this.z1 = z1;
      this.bigUpper = !!(opts && opts.bigUpper);
      this.zList = (opts && opts.zList) || null;
      this.x = x; this.y = y; this.z = z;
      this.vx = vx; this.vy = vy; this.vz = vz;
      this.rot = rot || 0;
      this.vrot = MG.rr(this.bigUpper ? 2.4 : 3.2, this.bigUpper ? 4.8 : 6.4) * (Math.random() < 0.5 ? 1 : -1);
      this.pitch = 0;
      this.vpitch = MG.rr(this.bigUpper ? 2.8 : 3.5, this.bigUpper ? 5.2 : 6.5) * (Math.random() < 0.5 ? 1 : -1);
      this.hgt = this.zList ? this.zList.length : Math.max(2, z1 - z0 + 1);
      this.rad = Math.hypot(st.w, st.d) * 0.5 + 2;
      this.hitR = Math.min(st.w, st.d) * (this.bigUpper ? 0.46 : 0.36);
      this.debrisCols = srcBld.debrisCols;
      this.hitSet = new Set([srcBld]);
      this.gone = false;
      this.bounces = 0;
    }
    update(dt) {
      if (this.gone) return;
      const W = MG.World;
      this.vz -= 215 * dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.z += this.vz * dt;
      this.rot += this.vrot * dt;
      this.pitch += this.vpitch * dt;
      if (Math.random() < dt * 26) {
        MG.Particles.add(PT.DUST, this.x + MG.rr(-6, 6), this.y + MG.rr(-6, 6), Math.max(1, this.z + 3), -this.vx * 0.12, -this.vy * 0.12, MG.rr(2, 10), 0.45, MG.rr(2.5, 4.5));
      }
      if (Math.random() < dt * 14) {
        MG.Particles.debris(this.x, this.y, Math.max(2, this.z + 4), 1, this.debrisCols, 0.45);
      }
      // 飞层撞击其他完好楼房：造成重击并加分！
      const q = this.hitR + 8;
      const near = W.grid.query(this.x - q, this.y - q, this.x + q, this.y + q);
      for (const o of near) {
        if (o.box) {
          if (o.state !== 'ok' || this.hitSet.has(o)) continue;
          if (Math.abs(this.x - o.x) < o.hx + this.hitR && Math.abs(this.y - o.y) < o.hy + this.hitR && this.z <= o.hgt + 6) {
            this.hitSet.add(o);
            const l = Math.hypot(this.vx, this.vy) || 1;
            const dmg = this.bigUpper ? Math.round(78 + this.hgt * 2.4) : Math.round(42 + this.hgt * 2.8);
            o.damage(dmg, this.vx / l, this.vy / l, 'slab');
            Score.add(this.bigUpper ? 120 : 65, null, o.x, o.y, Math.min(52, this.z + 14), this.bigUpper ? '断楼飞击!' : '飞层命中!');
            if (MG.addRage) MG.addRage(this.bigUpper ? 8 : 5);
            MG.Particles.debris(this.x, this.y, Math.max(4, this.z + 4), this.bigUpper ? 18 : 10, this.debrisCols, this.bigUpper ? 1.05 : 0.85);
            MG.Cam.addShake(this.bigUpper ? 2.4 : 1.4);
            MG.Audio.play(this.bigUpper ? 'domino' : 'crack', 1.0);
            this.vx *= 0.35; this.vy *= 0.35; this.vz = Math.max(10, this.vz * 0.4);
          }
        } else if (!o.gone && this.z < o.hgt + 4 && Math.hypot(this.x - o.x, this.y - o.y) < this.hitR + o.rad) {
          o.hit('boom', this.vx * 0.6, this.vy * 0.6);
        }
      }
      // 低空砸到车辆与行人
      if (this.z < 16) {
        const dyn = W.dgrid.query(this.x - q, this.y - q, this.x + q, this.y + q);
        for (const o of dyn) {
          if (Math.hypot(this.x - o.x, this.y - o.y) > this.hitR + (o.rad || 2)) continue;
          if (o.isCar && !o.gone && o.state !== 'flat' && o.state !== 'wreck') o.flatten();
          else if (!o.isCar && !o.dead) o.kill('stomp');
        }
      }
      if (this.z <= 0) {
        this.z = 0;
        if (this.bounces === 0 && Math.abs(this.vz) > 48) {
          this.bounces = 1;
          this.vz = -this.vz * 0.28; this.vx *= 0.42; this.vy *= 0.42; this.vrot *= 0.5; this.vpitch *= 0.4;
          MG.Particles.dustRing(this.x, this.y, 10, 26, 3.5);
          MG.Particles.debris(this.x, this.y, 4, 8, this.debrisCols, 0.7);
          MG.Audio.play('crack', 0.85);
        } else {
          this.shatter();
        }
      }
    }
    shatter() {
      if (this.gone) return;
      this.gone = true;
      MG.Particles.dustRing(this.x, this.y, 14, 30, 4.2);
      MG.Particles.debris(this.x, this.y, 4, 16, this.debrisCols, 0.9);
      MG.World.scorch(this.x, this.y, Math.max(8, this.hitR * 1.15), 0.24);
      MG.Audio.play('crack', 0.9);
    }
    shadow(ctx) {
      const off = 2 + this.z * 0.28;
      rotRectShadow(ctx, this.x, this.y, this.st.w * 0.46, this.st.d * 0.46, this.rot, off, off + 1);
    }
    draw(ctx) {
      const psi = this.rot - MG.Cam.angle;
      const tAng = Math.sin(this.pitch) * (this.bigUpper ? 0.78 : 0.65);
      if (Math.abs(tAng) > 0.04) {
        const sgn = tAng >= 0 ? 1 : -1;
        const lx = Math.cos(this.rot) * sgn, ly = Math.sin(this.rot) * sgn;
        MG.drawStackTilted(ctx, this.st, this._sx, this._sy - this.z, psi, lx, ly, Math.abs(tAng), 0, this.z0, this.z1, this.zList, 1);
      } else if (this.zList) {
        MG.drawStackTilted(ctx, this.st, this._sx, this._sy - this.z, psi, 1, 0, 0, 0, this.z0, this.z1, this.zList, 1);
      } else {
        MG.drawStackRange(ctx, this.st, this.z0, this.z1, this._sx, this._sy - this.z, psi, 0, null);
      }
    }
  };

  // ================= 楼房 =================
  const BLD_DEBRIS_BASE = ['#bdb8ad', '#8f8a80', '#5b5670', '#d8d1c2'];
  MG.Building = class {
    constructor(tpl, x, y, rot) {
      this.tpl = tpl; this.x = x; this.y = y; this.z = 0;
      this.rot = (rot || 0) & 3;
      this.hx = ((this.rot & 1) ? tpl.d : tpl.w) / 2;
      this.hy = ((this.rot & 1) ? tpl.w : tpl.d) / 2;
      this.rad = Math.hypot(this.hx, this.hy) + 2;
      this.hgt = tpl.intact.count;
      this.box = true;
      this.value = tpl.value;
      // 生命值随高度和占地缩放（加油站易引爆，地标耐打但不拖节奏）
      if (tpl.explosive) this.maxHp = 52;
      else if (tpl.landmark) this.maxHp = Math.min(280, Math.round(tpl.h * 2.2 + tpl.w * 1.3));
      else this.maxHp = Math.round(Math.max(45, tpl.h * 2.8 + tpl.w * 1.4));
      this.hp = this.maxHp;
      this.state = 'ok'; // ok | collapsing | rubble
      this.damaged = false;
      this.burning = 0;  // 0..1 燃烧强度
      this.burnTimer = 0;
      this.spreadTimer = MG.rr(1.2, 2.6);
      this.hitShake = 0;
      this.hitFlash = 0;
      this.colT = 0; this.colDur = Math.max(0.8, Math.min(1.6, tpl.h / 48));
      this.leanX = 0; this.leanY = 0;
      // 积木式中间层抽离状态 & 跨格倾倒多米诺状态
      this.segments = null;
      this.fallingSegs = false;
      this.dropBounce = 0;
      this.slabsPopped = 0;
      this.nextSlabHp = (tpl.h >= 24 && !tpl.explosive) ? this.maxHp * 0.68 : -1;
      this.tipOver = false;
      this.tipTheta = 0;
      this.tipBaseH = tpl.intact.count;
      this.chainDepth = 0;
      this.debrisCols = [MG.css(tpl.wall), MG.css(MG.tone(tpl.wall, -0.25)), ...BLD_DEBRIS_BASE];
      this.fireSpots = [];
      for (let i = 0; i < 4; i++) {
        this.fireSpots.push({
          ox: MG.rr(-this.hx * 0.7, this.hx * 0.7),
          oy: MG.rr(-this.hy * 0.7, this.hy * 0.7),
          oz: MG.rr(tpl.h * 0.35, tpl.h * 0.95),
        });
      }
    }
    // 积木式抽层：把受击高度附近的一段中间楼层打飞，上半截悬停片刻后砸落！
    popMiddleSlab(dx, dy) {
      if (MG.Campaign?.isGuarding(this)) return false;
      const st = this.damaged ? this.tpl.damaged : this.tpl.intact;
      if (!this.segments) {
        this.segments = [{ z0: 0, z1: st.count - 1, curZ: 0, targetZ: 0, vz: 0, hoverT: 0 }];
      }
      // 找一段足够高的切片区间（至少 16 层）
      let bestIdx = -1, bestLen = 15;
      for (let i = 0; i < this.segments.length; i++) {
        const len = this.segments[i].z1 - this.segments[i].z0 + 1;
        if (len > bestLen) { bestLen = len; bestIdx = i; }
      }
      if (bestIdx < 0) return false;
      const seg = this.segments[bestIdx];
      const len = seg.z1 - seg.z0 + 1;
      const thick = Math.min(13, Math.max(7, Math.round(len * 0.27)));
      const minC0 = seg.z0 + 3, maxC0 = seg.z1 - thick - 4;
      if (maxC0 < minC0) return false;
      const cut0 = MG.clamp(seg.z0 + Math.round(len * 0.28), minC0, maxC0);
      const cut1 = cut0 + thick - 1;

      // 计算飞出方向
      let fx = dx || this.leanX || 0, fy = dy || this.leanY || 0;
      const fl = Math.hypot(fx, fy);
      if (fl < 0.1) { const a = Math.random() * Math.PI * 2; fx = Math.cos(a); fy = Math.sin(a); }
      else { fx /= fl; fy /= fl; }

      const W = MG.World;
      if (!W.slabs) W.slabs = [];
      if (W.slabs.length >= 24) { const old = W.slabs.shift(); if (old) old.gone = true; }
      const slabZ = seg.curZ + (cut0 - seg.z0);
      const spd = MG.rr(86, 122);
      W.slabs.push(new MG.FlyingSlab(
        this, st, cut0, cut1,
        this.x + fx * Math.max(4, Math.min(this.hx, this.hy) * 0.4),
        this.y + fy * Math.max(4, Math.min(this.hx, this.hy) * 0.4),
        slabZ, fx * spd, fy * spd, MG.rr(42, 66), this.rot * Math.PI * 0.5
      ));

      const low = { z0: seg.z0, z1: cut0 - 1, curZ: seg.curZ, targetZ: seg.targetZ, vz: seg.vz, hoverT: seg.hoverT };
      const up = {
        z0: cut1 + 1, z1: seg.z1,
        curZ: seg.curZ + (cut1 + 1 - seg.z0),
        targetZ: seg.targetZ + (cut0 - seg.z0),
        vz: 0, hoverT: 0.085, // 经典卡通悬停 0.085s 再砸落！
      };
      this.segments.splice(bestIdx, 1, low, up);
      for (let i = bestIdx + 2; i < this.segments.length; i++) {
        this.segments[i].targetZ -= thick;
        this.segments[i].hoverT = Math.max(this.segments[i].hoverT, 0.085);
      }
      this.fallingSegs = true;
      let total = 0;
      for (const s of this.segments) total += s.z1 - s.z0 + 1;
      this.hgt = Math.max(8, total);
      MG.Particles.debris(this.x, this.y, slabZ + thick * 0.5, 10, this.debrisCols, 0.85);
      MG.Particles.dustRing(this.x, this.y, 10, 20 + this.hx * 0.4, 3.2);
      MG.Audio.play('slab', 0.9);
      MG.Particles.popup(this.x, this.y, slabZ + 12, '抽层!', '#ffd966', false);
      return true;
    }
    damage(amount, dx, dy, kind, opts) {
      if (this.state !== 'ok' || amount <= 0 || MG.Campaign?.isGuarding(this)) return;
      const isCrit = !!(opts && opts.crit);
      const chainDepth = (opts && opts.chainDepth) || 0;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      if (dx || dy) {
        const l = Math.hypot(dx, dy) || 1;
        this.leanX = isCrit ? dx / l : this.leanX * 0.45 + (dx / l) * 0.55;
        this.leanY = isCrit ? dy / l : this.leanY * 0.45 + (dy / l) * 0.55;
      }
      // 暴击直接结算整栋倒塌 + 48ms 顿帧 + 金白闪光！
      if (isCrit) {
        this.hp = 0;
        MG.triggerHitstop(0.048, '#fff4b8', 0.24);
        MG.Audio.play('crit');
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          MG.Particles.add(PT.SPARK, this.x, this.y, Math.min(34, this.hgt * 0.55), Math.cos(a) * MG.rr(45, 110), Math.sin(a) * MG.rr(45, 110), MG.rr(20, 75), 0.45, 2, i & 1 ? '#fffbe0' : '#ffd34d');
        }
        MG.Particles.popup(this.x, this.y, Math.min(68, this.hgt * 0.78) + 8, '暴击!!', '#fff27a', true);
        if (MG.addRage) MG.addRage(10);
        this.collapse({ dirX: dx, dirY: dy, crit: true, chainDepth });
        return;
      }
      this.hp -= amount;
      this.hitShake = Math.min(2.2, this.hitShake + (kind === 'fire' ? 0.14 : 1.05));
      if (kind !== 'fire') this.hitFlash = 0.08;
      if (!this.damaged && this.hp <= this.maxHp * 0.62) {
        this.damaged = true;
        MG.Particles.debris(this.x, this.y, this.hgt * 0.7, 10, this.debrisCols, 0.7);
        MG.Particles.smoke(this.x, this.y, this.hgt * 0.6, 4, 3);
        MG.Audio.play('crack');
      } else if (kind !== 'fire' && Math.random() < 0.6) {
        MG.Particles.debris(this.x + (dx ? -dx * this.hx : 0), this.y + (dy ? -dy * this.hy : 0), MG.rr(6, Math.min(36, this.hgt)), 4, this.debrisCols, 0.55);
      }
      // 物理重击跨过血量档位 → 触发积木中间层飞出！（甩尾命中高楼也能直接抽飞中上层）
      const phys = kind === 'punch' || kind === 'tail' || kind === 'stomp' || kind === 'ram' || kind === 'slab';
      if (phys && this.hp > 0 && this.slabsPopped < 2 && ((this.nextSlabHp > 0 && this.hp <= this.nextSlabHp) || (kind === 'tail' && this.hgt >= 24 && !this.tpl.explosive))) {
        this.popMiddleSlab(dx, dy);
        this.slabsPopped++;
        this.nextSlabHp = this.slabsPopped === 1 ? this.maxHp * 0.34 : -1;
      }
      if (this.hp <= 0) this.collapse({ dirX: dx, dirY: dy, chainDepth, cause: kind });
    }
    ignite(chance) {
      if (this.state !== 'ok' || MG.Campaign?.isGuarding(this)) return;
      if (Math.random() < (chance ?? 0.3)) {
        this.burning = Math.min(1, this.burning + 0.35);
        this.burnTimer = Math.max(this.burnTimer, 8);
      }
    }
    collapse(opts) {
      if (this.state !== 'ok' || MG.Campaign?.isGuarding(this)) return;
      this.state = 'collapsing';
      this.damaged = true;
      this.colT = 0;
      const cause = (opts && opts.cause) || '';
      const isCrit = !!(opts && opts.crit);
      this.chainDepth = (opts && opts.chainDepth) || 0;
      if (opts && (opts.dirX || opts.dirY)) {
        const dl = Math.hypot(opts.dirX, opts.dirY) || 1;
        this.leanX = opts.dirX / dl; this.leanY = opts.dirY / dl;
      } else {
        const l = Math.hypot(this.leanX, this.leanY);
        if (l < 0.1) { const a = Math.random() * Math.PI * 2; this.leanX = Math.cos(a); this.leanY = Math.sin(a); }
        else { this.leanX /= l; this.leanY /= l; }
      }
      const st = this.tpl.damaged;
      // 收集当前建筑所有剩余切片索引（兼容积木抽层后）
      const allZ = [];
      if (this.segments) {
        for (let i = 0; i < this.segments.length; i++) {
          const seg = this.segments[i];
          for (let z = seg.z0; z <= seg.z1; z++) allZ.push(z);
        }
      } else {
        for (let z = 0; z < st.count; z++) allZ.push(z);
      }
      this.tipBaseH = Math.max(10, allZ.length);
      const baseH = Math.max(5, Math.min(14, Math.round(this.tipBaseH * 0.17)));
      this.baseH = baseH;
      this.stumpZList = null;
      this.tipZList = null;
      this.stumpOnly = false;
      this.tipOver = false;
      this.tipTheta = 0;
      this.tipImpacted = false;
      this.tipCrush = 1;
      const canSplit = !this.tpl.explosive && !this.tpl.noTip && allZ.length >= 22;

      if (cause === 'tail' && canSplit) {
        // 尾巴转圈击飞：底部 baseH 留存原地，底部以上的整段楼层直接旋飞出去砸伤邻楼！
        const upperZ = allZ.slice(baseH);
        this.stumpZList = allZ.slice(0, baseH);
        this.stumpOnly = true;
        const W = MG.World;
        if (!W.slabs) W.slabs = [];
        if (W.slabs.length >= 24) { const old = W.slabs.shift(); if (old) old.gone = true; }
        const spd = MG.rr(98, 134);
        W.slabs.push(new MG.FlyingSlab(
          this, st, upperZ[0], upperZ[upperZ.length - 1],
          this.x + this.leanX * Math.max(6, Math.min(this.hx, this.hy) * 0.45),
          this.y + this.leanY * Math.max(6, Math.min(this.hx, this.hy) * 0.45),
          baseH, this.leanX * spd, this.leanY * spd, MG.rr(56, 84), this.rot * Math.PI * 0.5,
          { bigUpper: true, zList: upperZ }
        ));
        MG.Particles.popup(this.x, this.y, baseH + 18, '扫飞楼体!', '#ffd34d', true);
        MG.Particles.dustRing(this.x, this.y, 16, 30, 4.2);
        MG.Audio.play('slab', 1.0);
        this.colDur = 0.52;
      } else if (canSplit && (isCrit || this.chainDepth >= 1 || Math.random() < 0.62)) {
        // 62% 几率（及暴击/多米诺）：底部 baseH 牢牢扎根地面，仅底部以上部分断裂并 3D 刚体倾倒！
        this.tipOver = true;
        this.stumpZList = allZ.slice(0, baseH);
        this.tipZList = allZ.slice(baseH);
        const narrowBase = this.tpl.kind === 'tvTower' || this.tpl.kind === 'cylTower' || this.tpl.kind === 'eiffel' || this.tpl.kind === 'liberty' || this.tpl.kind === 'pisa';
        this.tipHingeR = (Math.abs(this.hx * this.leanX) + Math.abs(this.hy * this.leanY)) * (narrowBase ? 0.48 : 0.65);
        this.colDur = MG.clamp(0.72 + this.tipZList.length * 0.0085, 0.82, 1.48);
      } else {
        // 38% 几率（及金字塔/歌剧院/低矮建筑）：经典从上往下逐层坍塌！
        this.tipOver = false;
        this.tipZList = allZ;
        this.colDur = Math.max(0.62, Math.min(1.3, this.tipBaseH / 34));
      }

      MG.World.destroyedValue += this.value;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      // 累计夷平街区判定（同一街区全部楼房倒塌时 +1，重载废墟不重复计数）
      if (this.block && !this.block.cleared && this.block.bldTotal > 0) {
        this.block.bldAlive = Math.max(0, this.block.bldAlive - 1);
        if (this.block.bldAlive === 0) {
          this.block.cleared = true;
          if (!Score.countsLocked()) Score.counts.blk++;
          Score.add(200, null, this.block.cx, this.block.cy, 46, '街区夷平!');
          if (MG.addRage) MG.addRage(12);
        }
      }
      if (this.tpl.explosive) {
        // 加油站 / 油罐连锁大爆炸！
        MG.Particles.explosion(this.x, this.y, 6, 1.85);
        MG.Particles.explosion(this.x - this.hx * 0.48, this.y - this.hy * 0.25, 4, 1.3);
        MG.Particles.explosion(this.x + this.hx * 0.48, this.y + this.hy * 0.25, 4, 1.3);
        MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.56, 8, 'rgba(255,140,60,');
        MG.Particles.dustRing(this.x, this.y, 26, 46, 5.5);
        MG.Particles.debris(this.x, this.y, 12, 30, ['#ff5a1f', '#ffd34d', '#2a2430', ...this.debrisCols], 1.25);
        MG.World.crater(this.x, this.y, 22);
        MG.Cam.addShake(5.4);
        MG.Audio.play('boom', 1.0);
        Score.add(this.tpl.pts || 450, 'bld', this.x, this.y, 28, this.tpl.label || '加油站大爆炸!');
        if (MG.addRage) MG.addRage(14);
        MG.blast(this.x, this.y, 70, 195, 'boom', 120);
        MG.scareNearby(this.x, this.y, 260);
      } else if (this.tpl.landmark) {
        if (!Score.countsLocked()) Score.counts.landmark++;
        const pts = this.tpl.pts || (this.tpl.kind === 'tvTower' ? 1600 : 1500);
        Score.add(pts, 'bld', this.x, this.y, Math.min(62, this.tpl.h * 0.6), this.tpl.label || '地标倒塌!');
        if (MG.addRage) MG.addRage(26);
        MG.Cam.addShake(4.8);
        MG.Audio.play('collapse', 1.0);
        MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.5, 10, 'rgba(255,224,130,');
        MG.Particles.dustRing(this.x, this.y, 26, 32 + this.hx * 0.75, 5.2);
        MG.Particles.debris(this.x, this.y, this.tpl.h * 0.55, 30, this.debrisCols, 1.0);
        MG.scareNearby(this.x, this.y, 250);
      } else {
        const pts = this.tpl.h >= 70 ? 800 : this.tpl.h >= 38 ? 300 : 120;
        Score.add(pts, 'bld', this.x, this.y, Math.min(55, this.tpl.h * 0.65), this.tpl.h >= 70 ? '摩天楼倒塌!' : null);
        if (MG.addRage) MG.addRage(this.tpl.h >= 70 ? 12 : this.tpl.h >= 38 ? 7 : 4);
        MG.Cam.addShake(Math.min(3.8, 1.0 + this.tpl.h / 34));
        MG.Audio.play('collapse', Math.min(1, 0.45 + this.tpl.h / 100));
        MG.Particles.dustRing(this.x, this.y, Math.min(20, 10 + Math.round(this.hx * 0.45)), 22 + this.hx * 0.65, 4.2);
        MG.Particles.debris(this.x, this.y, this.hgt * 0.5, Math.min(22, 8 + Math.round(this.hgt / 5)), this.debrisCols, 0.85);
        MG.scareNearby(this.x, this.y, 210);
      }
      // 多米诺连锁倒塌额外高额加分！
      if (this.chainDepth >= 1) {
        const bonus = 160 * this.chainDepth;
        Score.add(bonus, null, this.x, this.y, Math.min(68, this.tipBaseH * 0.65) + 14, `多米诺 ×${this.chainDepth + 1}!`);
        if (MG.addRage) MG.addRage(8);
        MG.Audio.play('domino', 0.95);
      }
    }
    // 倾倒落地结算：跨格延长瓦砾带 + 压扁沿途车人 + 砸中其他楼房形成多米诺 Combo！
    _finishTipImpact() {
      const W = MG.World;
      const reach = Math.min(130, Math.max(26, (this.tipHingeR || 0) + this.tipBaseH * 0.84));
      const tx = this.x + this.leanX * reach;
      const ty = this.y + this.leanY * reach;
      const halfW = Math.max(this.hx, this.hy) * 0.72;
      const steps = Math.max(3, Math.min(6, Math.round(reach / 20)));
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const px = this.x + this.leanX * reach * u;
        const py = this.y + this.leanY * reach * u;
        MG.Particles.dustRing(px, py, 9, 24 + halfW * 0.45, 4.5);
        MG.Particles.debris(px, py, 5, 6, this.debrisCols, 0.9);
        if (i === steps) W.crater(px, py, Math.min(18, Math.max(10, halfW * 0.65)));
        else W.scorch(px, py, Math.max(10, halfW * 0.75), 0.25);
      }
      MG.Particles.add(PT.RING, tx, ty, 0, 0, 0, 0, 0.42, 6, 'rgba(235,215,175,');
      MG.Cam.addShake(MG.clamp(1.6 + this.tipBaseH / 30, 1.6, 4.6));
      MG.Audio.play('domino', Math.min(1, 0.55 + this.tipBaseH / 100));

      const x0 = Math.min(this.x, tx) - halfW - 18, x1 = Math.max(this.x, tx) + halfW + 18;
      const y0 = Math.min(this.y, ty) - halfW - 18, y1 = Math.max(this.y, ty) + halfW + 18;
      const stat = W.grid.query(x0, y0, x1, y1);
      const nextDepth = this.chainDepth + 1;
      const damp = this.chainDepth >= 5 ? 0.45 : 1.0;
      const slamDmg = Math.round((86 + this.tipBaseH * 2.25) * damp);
      for (const o of stat) {
        if (o === this) continue;
        if (o.box) {
          if (o.state !== 'ok') continue;
          const d = distPointSeg(o.x, o.y, this.x, this.y, tx, ty);
          const hitDist = halfW + Math.max(o.hx, o.hy) * 0.78;
          if (d <= hitDist) {
            // 只允许倒塌方向前方的邻楼被砸中
            const dot = (o.x - this.x) * this.leanX + (o.y - this.y) * this.leanY;
            if (dot > 2) {
              o.damage(slamDmg, this.leanX, this.leanY, 'domino', { chainDepth: Math.min(6, nextDepth) });
              if (this.burning > 0.2) o.ignite(0.5);
            }
          }
        } else if (!o.gone) {
          if (distPointSeg(o.x, o.y, this.x, this.y, tx, ty) <= halfW + o.rad + 2) {
            o.hit('boom', this.leanX * 70, this.leanY * 70);
          }
        }
      }
      const dyn = W.dgrid.query(x0, y0, x1, y1);
      for (const o of dyn) {
        if (distPointSeg(o.x, o.y, this.x, this.y, tx, ty) > halfW + (o.rad || 2)) continue;
        if (o.isCar && !o.gone && o.state !== 'flat' && o.state !== 'wreck') o.flatten();
        else if (!o.isCar && !o.dead) o.kill('stomp');
      }
      MG.scareNearby(tx, ty, 200);
    }
    update(dt) {
      if (this.hitShake > 0) this.hitShake = Math.max(0, this.hitShake - dt * 6);
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
      if (this.dropBounce > 0) this.dropBounce = Math.max(0, this.dropBounce - dt * 5.5);

      // 积木式上半截楼层悬停 → 重力砸落弹跳
      if (this.state === 'ok' && this.fallingSegs && this.segments) {
        let anyMoving = false;
        let landed = false;
        for (let i = 0; i < this.segments.length; i++) {
          const seg = this.segments[i];
          if (seg.curZ <= seg.targetZ + 0.01) { seg.curZ = seg.targetZ; seg.vz = 0; continue; }
          anyMoving = true;
          if (seg.hoverT > 0) { seg.hoverT = Math.max(0, seg.hoverT - dt); continue; }
          seg.vz -= 420 * dt;
          seg.curZ += seg.vz * dt;
          if (seg.curZ <= seg.targetZ) {
            seg.curZ = seg.targetZ;
            seg.vz = 0;
            landed = true;
          }
        }
        if (landed) {
          this.dropBounce = 1.0;
          this.hitShake = Math.max(this.hitShake, 0.9);
          MG.Particles.dustRing(this.x, this.y, 12, 20 + this.hx * 0.5, 3.6);
          MG.Audio.play('step', 0.85);
          MG.Cam.addShake(0.45);
        }
        this.fallingSegs = anyMoving || this.dropBounce > 0;
      }

      if (this.state === 'ok' && this.burning > 0) {
        this.burnTimer -= dt;
        this.damage((7 + 8 * this.burning) * dt, 0, 0, 'fire');
        // 燃烧火苗与烟柱
        if (Math.random() < dt * (7 + 9 * this.burning)) {
          const sp = MG.pick(this.fireSpots);
          MG.Particles.add(PT.FLAME, this.x + sp.ox, this.y + sp.oy, Math.min(this.hgt, sp.oz), MG.rr(-4, 4), MG.rr(-4, 4), MG.rr(8, 20), MG.rr(0.35, 0.65), MG.rr(2, 3.8));
          if (Math.random() < 0.45) {
            MG.Particles.add(PT.SMOKE, this.x + sp.ox, this.y + sp.oy, Math.min(this.hgt, sp.oz) + 3, MG.rr(-3, 3), MG.rr(-3, 3), MG.rr(12, 22), MG.rr(1.5, 2.5), MG.rr(2.5, 4.5));
          }
        }
        // 火势蔓延到相邻楼房/树木
        this.spreadTimer -= dt;
        if (this.spreadTimer <= 0) {
          this.spreadTimer = MG.rr(1.8, 3.2);
          const pad = 16;
          const near = MG.World.grid.query(this.x - this.hx - pad, this.y - this.hy - pad, this.x + this.hx + pad, this.y + this.hy + pad);
          for (const o of near) {
            if (o === this) continue;
            if (o.box && o.state === 'ok' && o.burning < 0.3) o.ignite(0.28);
            else if (!o.box && !o.gone && o.kind === 'tree') o.hit('fire', 0, 0);
          }
        }
        if (this.burnTimer <= 0) this.burning = Math.max(0, this.burning - dt * 0.2);
      } else if (this.state === 'collapsing') {
        this.colT += dt;
        const p = Math.min(1, this.colT / this.colDur);
        if (this.tipOver) {
          const impP = 0.84;
          const upH = this.tipZList ? this.tipZList.length : this.tipBaseH;
          if (p < impP) {
            const u = p / impP;
            const ease = u * u * (0.26 + 0.74 * u);
            this.tipTheta = ease * (Math.PI * 0.5);
            this.tipCrush = 1;
            this.hgt = Math.max(this.baseH || 6, Math.round((this.baseH || 0) + upH * Math.cos(this.tipTheta)));
            if (Math.random() < dt * 20) {
              // 断裂截面 (z = baseH) 喷出尘土与碎石，底部基座稳稳扎根
              const ox = (Math.random() - 0.5) * this.hx * 1.4, oy = (Math.random() - 0.5) * this.hy * 1.4;
              MG.Particles.add(PT.DUST, this.x + ox, this.y + oy, Math.max(2, (this.baseH || 4) + MG.rr(-2, 3)), -this.leanX * MG.rr(8, 22) + MG.rr(-8, 8), -this.leanY * MG.rr(8, 22) + MG.rr(-8, 8), MG.rr(6, 18), 0.75, MG.rr(3, 5.5));
            }
          } else {
            this.tipTheta = Math.PI * 0.5;
            if (!this.tipImpacted) {
              this.tipImpacted = true;
              this._finishTipImpact();
            }
            const v = (p - impP) / (1 - impP);
            this.tipCrush = Math.max(0.18, 1 - v * 0.82);
            this.hgt = Math.max(4, Math.round((this.baseH || 6) * (1 - v * 0.5)));
          }
        } else {
          // 从上往下坍塌 / 残留底座坍缩：顶层随进度向下压碎并冒浓烟尘土
          const srcH = this.stumpOnly ? (this.stumpZList ? this.stumpZList.length : 8) : this.tipBaseH;
          this.hgt = Math.max(4, Math.round(srcH * (1 - p * p)));
          if (Math.random() < dt * 26) {
            const a = Math.random() * Math.PI * 2;
            MG.Particles.add(PT.DUST, this.x + Math.cos(a) * this.hx * 0.85, this.y + Math.sin(a) * this.hy * 0.85, Math.max(3, this.hgt * 0.85), Math.cos(a) * MG.rr(10, 28), Math.sin(a) * MG.rr(10, 28), MG.rr(4, 14), MG.rr(0.55, 1.1), MG.rr(3, 5.5));
          }
        }
        if (Math.random() < dt * 12) {
          MG.Particles.debris(this.x + MG.rr(-this.hx, this.hx), this.y + MG.rr(-this.hy, this.hy), this.hgt * 0.7, 1, this.debrisCols, 0.65);
        }
        if (this.burning > 0 && Math.random() < dt * 10) {
          MG.Particles.add(PT.FLAME, this.x + MG.rr(-this.hx * 0.6, this.hx * 0.6), this.y + MG.rr(-this.hy * 0.6, this.hy * 0.6), this.hgt * 0.55, MG.rr(-8, 8), MG.rr(-8, 8), MG.rr(10, 26), MG.rr(0.3, 0.55), MG.rr(2, 4));
        }
        if (p >= 1) {
          if (this.tipOver && !this.tipImpacted) {
            this.tipImpacted = true;
            this._finishTipImpact();
          }
          this.state = 'rubble'; // 保持 this.box = true
          this.tipOver = false;
          this.stumpOnly = false;
          this.stumpZList = null;
          this.tipZList = null;
          this.tipCrush = 1;
          this.segments = null;
          this.fallingSegs = false;
          this.hgt = this.tpl.rubble.count;
          MG.World.rubbleStain(this);
          if (this.burning > 0) MG.World.scorch(this.x, this.y, Math.max(this.hx, this.hy) * 1.25, 0.42);
          MG.Particles.dustRing(this.x, this.y, 12, 24, 4);
          MG.Particles.smoke(this.x, this.y, 4, 6, 4);
          this.burning = this.burning > 0 ? 0.35 : 0;
          this.burnTimer = this.burning > 0 ? 9 : 0;
        }
      } else if (this.state === 'rubble' && this.burnTimer > 0) {
        // 瓦砾余烟
        this.burnTimer -= dt;
        if (Math.random() < dt * 2.5) {
          MG.Particles.add(PT.SMOKE, this.x + MG.rr(-this.hx * 0.6, this.hx * 0.6), this.y + MG.rr(-this.hy * 0.6, this.hy * 0.6), 4, 0, 0, MG.rr(8, 16), MG.rr(1.2, 2.2), MG.rr(2, 3.5));
        }
      }
    }
    shadow(ctx) {
      if (this.state === 'rubble') { boxShadow(ctx, this.x, this.y, this.hx, this.hy, 3); return; }
      if (this.state === 'collapsing' && this.tipOver) {
        const sinT = Math.sin(this.tipTheta), cosT = Math.cos(this.tipTheta);
        const hr = this.tipHingeR || 0;
        const reach = hr * (1 - cosT) + this.tipBaseH * sinT * 0.5;
        const hw = Math.max(this.hx, this.hy) * 0.78;
        const hl = this.tipBaseH * sinT * 0.5 + hw * 0.5;
        rotRectShadow(ctx, this.x + this.leanX * reach, this.y + this.leanY * reach, hw, hl, Math.atan2(this.leanY, this.leanX), 1, 2);
        return;
      }
      boxShadow(ctx, this.x, this.y, this.hx, this.hy, this.hgt * 0.85);
    }
    draw(ctx) {
      const ang = this.rot * Math.PI * 0.5 - MG.Cam.angle;
      if (this.state === 'rubble') {
        MG.Render.drawStatic(ctx, this.tpl.rubble, this._sx, this._sy, ang);
        return;
      }
      const st = this.damaged ? this.tpl.damaged : this.tpl.intact;
      if (this.state === 'ok' && !this.segments && this.hitShake <= 0.05 && this.dropBounce <= 0.01) {
        MG.Render.drawStatic(ctx, st, this._sx, this._sy, ang);
        return;
      }
      const jx = this.hitShake > 0.05 ? (Math.random() * 2 - 1) * this.hitShake : 0;
      const jy = this.hitShake > 0.05 ? (Math.random() * 2 - 1) * this.hitShake * 0.5 : 0;
      if (this.state === 'ok') {
        if (this.segments) {
          // 积木分段绘制（带上半截砸落弹压感）
          const spMul = 1 - Math.sin(this.dropBounce * Math.PI) * 0.08;
          for (let i = 0; i < this.segments.length; i++) {
            const seg = this.segments[i];
            MG.drawStackRange(ctx, st, seg.z0, seg.z1, this._sx + jx, this._sy + jy, ang, seg.curZ * spMul, null, undefined, CFG.spacing * spMul);
          }
        } else {
          MG.drawStack(ctx, st, this._sx + jx, this._sy + jy, ang, 0, null);
        }
        return;
      }
      // 倒塌中：底部留存 + 上部 3D 刚体断裂倾倒 / 甩尾残留底座坍缩 / 从上往下坍塌
      const p = Math.min(1, this.colT / this.colDur);
      if (this.tipOver) {
        const snapAmp = p < 0.14 ? (1 - p / 0.14) * 1.1 : (p >= 0.84 ? (1 - (p - 0.84) / 0.16) * 1.5 : 0);
        const shx = snapAmp > 0 ? Math.sin(this.colT * 68) * snapAmp : 0;
        const shy = snapAmp > 0 ? Math.cos(this.colT * 55) * snapAmp * 0.5 : 0;
        const baseList = this.stumpZList;
        const stumpH = baseList ? baseList.length : 0;
        // 砸地阶段底部残桩略微下沉融入瓦砾；未砸地前始终稳稳扎根地面！
        const stumpKeep = p > 0.84 ? Math.max(3, Math.round(stumpH * (1 - ((p - 0.84) / 0.16) * 0.45))) : stumpH;
        const pyCam = -this.leanX * MG.Cam.s + this.leanY * MG.Cam.c;
        const drawStump = () => {
          if (!baseList || stumpKeep <= 0) return;
          MG.drawStackRange(ctx, st, baseList[0], baseList[stumpKeep - 1], this._sx + shx * 0.5, this._sy + shy * 0.5, ang, 0, null);
        };
        const drawUpper = () => {
          // 倾倒上半截锚定在断裂高度 baseH，砸地阶段平滑落回地面
          const anchorZ = p > 0.84 ? stumpH * (1 - (p - 0.84) / 0.16) : stumpH * Math.cos(this.tipTheta * 0.65);
          MG.drawStackTilted(ctx, st, this._sx + shx, this._sy + shy - anchorZ * CFG.spacing, ang, this.leanX, this.leanY, this.tipTheta, this.tipHingeR, 0, st.count - 1, this.tipZList, this.tipCrush);
        };
        // 若上半截朝背向相机倾倒且角度较大，先画上半截再画前置基座，遮挡严丝合缝！
        if (pyCam < -0.15 && this.tipTheta > 0.55) { drawUpper(); drawStump(); }
        else { drawStump(); drawUpper(); }
        return;
      }
      const ease = p * p;
      const shx = Math.sin(this.colT * 52) * (1 - p * 0.35) * 1.3;
      const shy = Math.cos(this.colT * 43) * (1 - p * 0.35) * 0.55;
      if (this.stumpOnly && this.stumpZList && this.stumpZList.length) {
        const keep = Math.max(2, Math.round(this.stumpZList.length * (1 - ease * 0.72)));
        MG.drawStackRange(ctx, st, this.stumpZList[0], this.stumpZList[keep - 1], this._sx + shx, this._sy + shy, ang, 0, null);
        return;
      }
      // 经典从上往下倒塌（像之前一样整栋下沉坍缩，保留屋顶下坠观感 + 底部滚滚尘烟）
      const sink = ease * (st.count - 3);
      MG.drawStack(ctx, st, this._sx + shx, this._sy + shy, ang, sink, null);
    }
  };

  // ================= 道具（树 / 路灯 / 消防栓 / 喷泉） =================
  MG.Prop = class {
    constructor(kind, x, y, extra) {
      this.kind = kind; this.x = x; this.y = y; this.z = 0;
      this.extra = extra || 0;
      this.gone = false;
      this.burnt = false;
      this.burning = 0;
      this.gushing = 0; // 消防栓喷水计时
      this.phase = Math.random() * Math.PI * 2;
      if (kind === 'tree') {
        this.tpl = MG.Assets.trees[this.extra % MG.Assets.trees.length];
        this.rad = 5; this.hgt = 20; this.value = 10; this.hp = 14;
      } else if (kind === 'lamp') {
        this.tpl = MG.Assets.lamp;
        this.rad = 2; this.hgt = 17; this.value = 6; this.hp = 8;
      } else if (kind === 'hydrant') {
        this.tpl = MG.Assets.hydrant;
        this.rad = 2; this.hgt = 6; this.value = 8; this.hp = 6;
      } else {
        this.tpl = MG.Assets.fountain;
        this.rad = 10; this.hgt = 9; this.value = 35; this.hp = 45;
      }
      this.rot = kind === 'lamp' ? (Math.floor(Math.random() * 4) * Math.PI) / 2 : Math.random() * Math.PI * 2;
    }
    hit(type, vx, vy) {
      if (this.gone) return;
      if (type === 'fire') {
        if (this.kind === 'tree' && !this.burnt) {
          this.burning = Math.max(this.burning, 2.2);
          this.hp -= 1.2;
          if (this.hp <= 0) this.burnOut();
        } else if (this.kind === 'lamp' || this.kind === 'hydrant') {
          this.hp -= 0.5;
          if (this.hp <= 0) this.destroy(vx, vy);
        }
        return;
      }
      if (this.kind === 'fountain') {
        this.hp -= type === 'boom' ? 35 : 18;
        MG.Particles.add(PT.WATER, this.x, this.y, 6, MG.rr(-20, 20), MG.rr(-20, 20), MG.rr(30, 55), 0.6, 2);
        if (this.hp <= 0) this.destroy(vx, vy);
        return;
      }
      this.destroy(vx, vy);
    }
    burnOut() {
      if (this.burnt) return;
      this.burnt = true; this.burning = 0.8;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      MG.World.destroyedValue += this.value;
      Score.add(15, 'prop', this.x, this.y, 12);
      MG.World.scorch(this.x, this.y, 7, 0.28);
      MG.Particles.smoke(this.x, this.y, 10, 4, 3);
    }
    destroy(vx, vy) {
      if (this.gone) return;
      this.gone = true;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      if (!this.burnt) {
        MG.World.destroyedValue += this.value;
        Score.add(this.kind === 'fountain' ? 80 : 15, 'prop', this.x, this.y, 10);
      }
      if (this.kind === 'tree') {
        const isSakura = (this.extra % MG.Assets.trees.length) === 4 || (this.extra % MG.Assets.trees.length) === 5;
        const leafCols = isSakura ? ['#ff9ec7', '#ffcae0', '#f278ae'] : ['#4fbf4f', '#7be06b', '#3a9a3f'];
        for (let i = 0; i < 10; i++) {
          MG.Particles.add(PT.LEAF, this.x + MG.rr(-4, 4), this.y + MG.rr(-4, 4), MG.rr(8, 16), MG.rr(-25, 25) + (vx || 0) * 0.2, MG.rr(-25, 25) + (vy || 0) * 0.2, MG.rr(12, 32), MG.rr(0.9, 1.8), MG.ri(1, 2), this.burnt ? '#2a2226' : MG.pick(leafCols));
        }
        MG.Particles.debris(this.x, this.y, 6, 4, ['#8a5a3b', '#6b4226'], 0.5);
      } else if (this.kind === 'hydrant') {
        this.gone = false; // 保留为喷水点
        this.gushing = 9;
        this.value = 0;
        MG.Audio.play('pop');
        MG.Particles.debris(this.x, this.y, 4, 4, ['#e8343f', '#ffd34d'], 0.6);
      } else if (this.kind === 'lamp') {
        MG.Particles.debris(this.x, this.y, 10, 5, ['#555b73', '#fff2a0'], 0.6);
        MG.Audio.play('pop');
      } else {
        MG.Particles.debris(this.x, this.y, 5, 14, ['#d8d4e4', '#b8b4c8', '#8fd8ff'], 0.8);
        for (let i = 0; i < 18; i++) MG.Particles.add(PT.WATER, this.x, this.y, 4, MG.rr(-36, 36), MG.rr(-36, 36), MG.rr(30, 75), 0.8, 2);
        MG.World.scorch(this.x, this.y, 11, 0.16);
        MG.Audio.play('crack');
      }
    }
    update(dt, time) {
      if (this.gone) return;
      if (this.burning > 0) {
        this.burning -= dt;
        if (!this.burnt) {
          this.hp -= dt * 6;
          if (this.hp <= 0) this.burnOut();
        }
        if (Math.random() < dt * 8) {
          MG.Particles.add(PT.FLAME, this.x + MG.rr(-3, 3), this.y + MG.rr(-3, 3), MG.rr(8, 16), MG.rr(-3, 3), MG.rr(-3, 3), MG.rr(8, 16), 0.4, MG.rr(1.5, 2.8));
        }
        if (Math.random() < dt * 4) {
          MG.Particles.add(PT.SMOKE, this.x, this.y, 14, 0, 0, 14, 1.5, 2.5);
        }
      }
      if (this.gushing > 0) {
        this.gushing -= dt;
        if (Math.random() < dt * 42) {
          MG.Particles.add(PT.WATER, this.x, this.y, 2, MG.rr(-14, 14), MG.rr(-14, 14), MG.rr(52, 82), 0.75, MG.ri(1, 2));
        }
        if (this.gushing <= 0) this.gone = true;
      }
      if (this.kind === 'fountain' && Math.random() < dt * 10) {
        const a = Math.random() * Math.PI * 2;
        MG.Particles.add(PT.WATER, this.x, this.y, 8, Math.cos(a) * MG.rr(4, 10), Math.sin(a) * MG.rr(4, 10), MG.rr(18, 28), 0.45, 1);
      }
      this._t = time;
    }
    shadow(ctx) {
      if (this.gushing > 0) return;
      if (this.kind === 'fountain') { circleShadow(ctx, this.x + 2, this.y + 2, 10.5); return; }
      if (this.kind === 'tree') { circleShadow(ctx, this.x + 3.5, this.y + 4, this.burnt ? 2.5 : 5.5); return; }
      if (this.kind === 'lamp') {
        ctx.moveTo(this.x - 1, this.y);
        ctx.lineTo(this.x + 1, this.y);
        ctx.lineTo(this.x + 1 + 15 * SUN_X, this.y + 15 * SUN_Y);
        ctx.lineTo(this.x - 1 + 15 * SUN_X, this.y + 15 * SUN_Y);
        ctx.closePath();
        return;
      }
      circleShadow(ctx, this.x + 1, this.y + 1.5, 2);
    }
    draw(ctx) {
      if (this.gushing > 0) return; // 已被撞断，只剩喷水
      const psi = this.rot - MG.Cam.angle;
      if (this.kind === 'tree') {
        const st = this.burnt ? this.tpl.burnt : this.tpl.strip;
        if (this.burnt) { MG.Render.drawStatic(ctx, st, this._sx, this._sy, -MG.Cam.angle); return; }
        // 树冠微风摇曳：z=0 固定，顶部按 (z/(count-1))² 偏移（skill §3）
        const sw = Math.sin((this._t || 0) * 1.9 + this.phase) * 0.9;
        if (Math.abs(sw) < 0.25) { MG.Render.drawStatic(ctx, st, this._sx, this._sy, -MG.Cam.angle); return; }
        const inv = 1 / (st.count - 1);
        MG.drawStack(ctx, st, this._sx, this._sy, -MG.Cam.angle, 0, (z, o) => {
          const t = z * inv; o.x = sw * t * t; o.y = 0;
        });
        return;
      }
      MG.Render.drawStatic(ctx, this.tpl.strip, this._sx, this._sy, this.kind === 'fountain' ? -MG.Cam.angle : psi);
    }
  };

  // ================= 车辆与交通 =================
  const LANE_OFF = 7; // 默认右侧通行偏移
  function pickLaneOff(rw, kind) {
    if (!rw) return LANE_OFF;
    if (rw >= 40) return (kind === 'bus' || kind === 'truck') ? 13.5 : (Math.random() < 0.5 ? 10 : 16);
    return Math.max(5, Math.min(10, rw * 0.24));
  }
  MG.Car = class {
    constructor(tpl, vertical, roadCenter, along, dir, laneOff, parked) {
      this.tpl = tpl; this.isCar = true;
      this.vertical = vertical; this.rc = roadCenter; this.dir = dir;
      this.laneOff = laneOff || LANE_OFF;
      this.parked = !!parked;
      this.wasParked = this.parked;
      this.speed = tpl.kind === 'tanker' ? 23 : tpl.kind === 'bus' ? 24 : tpl.kind === 'truck' ? 27 : tpl.kind === 'police' ? 40 : MG.rr(30, 38);
      this.curSpeed = this.parked ? 0 : this.speed;
      this.rad = tpl.radius; this.hgt = tpl.h;
      this.z = 0; this.vx = 0; this.vy = 0; this.vz = 0;
      this.pitch = 0; this.vpitch = 0; this.vturn = 0;
      this.state = 'drive'; // drive | panic | fly | burn | flat | wreck
      this.gone = false;
      this.counted = false;
      this.burnT = 0; this.wreckT = 0;
      this.lastCross = -1;
      if (vertical) {
        this.x = roadCenter - dir * this.laneOff; this.y = along;
        this.heading = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        this.x = along; this.y = roadCenter + dir * this.laneOff;
        this.heading = dir > 0 ? 0 : Math.PI;
      }
      this.turn = this.heading - Math.PI / 2;
    }
    flatten() {
      if (this.gone || this.state === 'flat' || this.state === 'wreck') return;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      // 移动油罐车被踩压直接触发高爆！
      if (this.tpl.kind === 'tanker') { this.explode(); return; }
      this.state = 'flat';
      this.parked = false;
      this.curSpeed = 0;
      this.vx = this.vy = this.vz = 0;
      this.z = 0; this.pitch = 0;
      this.hgt = 2;
      this.wreckT = 22;
      const big = this.tpl.kind === 'bus' || this.tpl.kind === 'truck';
      for (let i = 0; i < (big ? 9 : 6); i++) {
        const a = Math.random() * Math.PI * 2;
        MG.Particles.add(PT.SPARK, this.x, this.y, 2, Math.cos(a) * MG.rr(18, 46), Math.sin(a) * MG.rr(18, 46), MG.rr(16, 40), 0.35, 1, i & 1 ? '#ffe066' : '#d8dce8');
      }
      MG.Particles.dustRing(this.x, this.y, 6, 14, 2.2);
      MG.World.scorch(this.x, this.y, big ? 8 : 5, 0.16);
      MG.Audio.play('crush', big ? 1.0 : 0.8);
      if (!this.counted) {
        this.counted = true;
        Score.add(big ? 95 : 40, 'car', this.x, this.y, 8, '压扁!');
        if (MG.addRage) MG.addRage(big ? 4 : 2);
      }
    }
    ignite() {
      if (this.state === 'wreck' || this.state === 'pitfall' || this.gone) return;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      const isTanker = this.tpl.kind === 'tanker';
      if (this.state === 'flat') {
        if (this.burnT <= 0) this.burnT = isTanker ? 0.35 : MG.rr(0.7, 1.2);
        return;
      }
      if (this.state !== 'fly' && this.state !== 'burn') {
        this.state = 'burn'; this.burnT = isTanker ? 0.42 : MG.rr(1.3, 2.2);
      } else if (this.burnT <= 0) {
        this.burnT = isTanker ? 0.35 : MG.rr(0.9, 1.6);
      }
    }
    fallIntoFissure(pit) {
      if (this.gone || this.state === 'pitfall' || this.state === 'fly' || this.state === 'wreck') return;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      this.state = 'pitfall';
      this.parked = false;
      this.pit = pit;
      this.pitT = 0;
      this.pitDur = 0.72;
      this.curSpeed = 0;
      this.vx = this.vy = this.vz = 0;
      const dx = pit.x - this.x, dy = pit.y - this.y, l = Math.hypot(dx, dy);
      this.pitLx = l > 1 ? dx / l : Math.cos(this.heading);
      this.pitLy = l > 1 ? dy / l : Math.sin(this.heading);
      MG.Particles.dustRing(this.x, this.y, 7, 16, 2.6);
      MG.Audio.play('crush', 0.85);
    }
    launch(vx, vy, vz, immediateBurn) {
      if (this.gone || this.state === 'flat') return;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      if (this.state === 'wreck') { this.vx += vx * 0.5; this.vy += vy * 0.5; this.vz = Math.max(this.vz, vz * 0.5); return; }
      this.parked = false;
      this.state = 'fly';
      this.vx = vx; this.vy = vy; this.vz = Math.max(30, vz);
      this.vturn = MG.rr(-10, 10);
      this.vpitch = MG.rr(7, 13) * (Math.random() < 0.5 ? 1 : -1);
      if (immediateBurn || this.burnT <= 0) this.burnT = immediateBurn ? MG.rr(0.25, 0.65) : MG.rr(1.0, 1.9);
      MG.Audio.play('kick');
    }
    explode() {
      if (this.state === 'wreck' || this.gone) return;
      if (this._ck && MG.World.markDirty) MG.World.markDirty(this._ck);
      this.state = 'wreck';
      this.wreckT = 18;
      this.burnT = 0;
      const isTanker = this.tpl.kind === 'tanker';
      const big = isTanker || this.tpl.kind === 'bus' || this.tpl.kind === 'truck';
      const size = isTanker ? 1.9 : big ? 1.45 : 1.0;
      MG.Particles.explosion(this.x, this.y, this.z + 2, size);
      if (isTanker) {
        MG.Particles.explosion(this.x + MG.rr(-10, 10), this.y + MG.rr(-10, 10), this.z + 4, 1.35);
        MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.52, 6, 'rgba(255,140,60,');
      }
      MG.Particles.debris(this.x, this.y, this.z + 4, isTanker ? 24 : big ? 14 : 8, ['#2a2430', '#ff9a3d', '#ffd34d', '#555b73'], isTanker ? 1.25 : 1.0);
      MG.World.crater(this.x, this.y, isTanker ? 19 : big ? 13 : 9);
      MG.Cam.addShake(isTanker ? 4.8 : big ? 3.2 : 1.9);
      MG.Audio.play('boom', big ? 1.0 : 0.72);
      const kindArg = this.counted ? null : 'car';
      this.counted = true;
      Score.add(isTanker ? 260 : big ? 120 : 50, kindArg, this.x, this.y, this.z + 14, isTanker ? '油罐大爆炸!' : big ? '大爆炸!' : null);
      if (MG.addRage) MG.addRage(isTanker ? 12 : big ? 5 : 3);
      // 连锁爆炸伤害附近楼房、车辆、行人
      MG.blast(this.x, this.y, isTanker ? 58 : big ? 36 : 26, isTanker ? 155 : big ? 85 : 50, 'boom', isTanker ? 110 : big ? 80 : 60);
      MG.scareNearby(this.x, this.y, isTanker ? 145 : 100);
    }
    update(dt) {
      if (this.gone) return;
      const W = MG.World, cell = CFG.cell, road = CFG.road, S = W.size;
      const m = W.monster;

      if (this.state === 'drive' || this.state === 'panic') {
        // 停放车辆原地待命，直到被撞飞/点燃/引爆
        if (this.parked) return;
        let target = this.speed;
        const dmx = this.x - m.x, dmy = this.y - m.y, dm = Math.hypot(dmx, dmy);
        // 怪兽靠近（135px 内）：急刹、疯狂倒车掉头或猛踩油门逃离！
        if (dm < 135) {
          const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
          const away = dmx * fx + dmy * fy > 0;
          if (away) { target = this.speed * 1.8; this.state = 'panic'; }
          else { target = 0; if (dm < 88 && Math.random() < dt * 3.8) { this.dir = -this.dir; this.heading = MG.wrap(this.heading + Math.PI); this.lastCross = -1; } }
        } else {
          this.state = 'drive';
        }
        // 简单跟车距离
        if (target > 0) {
          const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
          const ahead = W.dgrid.query(this.x + fx * 16 - 10, this.y + fy * 16 - 10, this.x + fx * 16 + 10, this.y + fy * 16 + 10);
          for (const o of ahead) {
            if (o === this || !o.isCar || o.gone) continue;
            const ox = o.x - this.x, oy = o.y - this.y;
            const fwd = ox * fx + oy * fy, lat = Math.abs(-ox * fy + oy * fx);
            if (fwd > 0 && fwd < this.rad + o.rad + 5 && lat < 7) { target = Math.min(target, o.state === 'drive' ? o.curSpeed * 0.8 : 0); break; }
          }
        }
        this.curSpeed += (target - this.curSpeed) * Math.min(1, dt * 6);
        // 对齐车道中心线（兼容宽主干道与普通街道）
        if (this.vertical) {
          const tx = this.rc - this.dir * this.laneOff;
          this.x += (tx - this.x) * Math.min(1, dt * 8);
          this.y += this.dir * this.curSpeed * dt;
        } else {
          const ty = this.rc + this.dir * this.laneOff;
          this.y += (ty - this.y) * Math.min(1, dt * 8);
          this.x += this.dir * this.curSpeed * dt;
        }
        // 有限地图边界掉头（无限分块模式不限制边界）
        if (!W.infinite) {
          if (this.x < 8) { this.x = 8; this.dir = 1; this.lastCross = -1; }
          else if (this.x > S - 8) { this.x = S - 8; this.dir = -1; this.lastCross = -1; }
          if (this.y < 8) { this.y = 8; this.dir = 1; this.lastCross = -1; }
          else if (this.y > S - 8) { this.y = S - 8; this.dir = -1; this.lastCross = -1; }
        }

        // 路口转向：优先走非均匀路网图（支持 T 字口/断头路自动转弯或掉头）
        if (W.roads) {
          const nd = W.roads.nearestNode(this.x, this.y);
          const tol = Math.max(9, Math.min(18, (this.laneOff || 7) + 4));
          if (Math.abs(this.x - nd.cx) < tol && Math.abs(this.y - nd.cy) < tol && nd.cid !== this.lastCross) {
            this.lastCross = nd.cid;
            const dirs = W.roads.openDirs(nd.ci, nd.cj);
            if (dirs.length) {
              const straight = dirs.find((d) => d.vertical === this.vertical && d.dir === this.dir);
              const turns = dirs.filter((d) => d.vertical !== this.vertical);
              const rev = dirs.find((d) => d.vertical === this.vertical && d.dir === -this.dir);
              let pick = null;
              if (straight && turns.length) pick = Math.random() < 0.58 ? straight : MG.pick(turns);
              else if (turns.length) pick = MG.pick(turns);
              else if (straight) pick = straight;
              else pick = rev || dirs[0];
              if (pick) {
                const changed = pick.vertical !== this.vertical || pick.dir !== this.dir;
                this.vertical = pick.vertical;
                this.dir = pick.dir;
                this.rc = pick.rc;
                if (changed) this.laneOff = pickLaneOff(pick.rw, this.tpl.kind);
              }
            }
          }
        } else {
          const ci = Math.floor(this.x / cell), cj = Math.floor(this.y / cell);
          const cx = ci * cell + road / 2, cy = cj * cell + road / 2;
          const cid = cj * (W.N + 1) + ci;
          if (Math.abs(this.x - cx) < 9 && Math.abs(this.y - cy) < 9 && cid !== this.lastCross) {
            this.lastCross = cid;
            if (Math.random() < 0.42) {
              this.vertical = !this.vertical;
              this.rc = this.vertical ? cx : cy;
              const opts = [];
              if (this.vertical) { if (cj > 0) opts.push(-1); if (cj < W.N) opts.push(1); }
              else { if (ci > 0) opts.push(-1); if (ci < W.N) opts.push(1); }
              this.dir = MG.pick(opts);
            }
          }
        }
        const wantH = this.vertical ? (this.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (this.dir > 0 ? 0 : Math.PI);
        this.heading = MG.wrap(this.heading + MG.wrap(wantH - this.heading) * Math.min(1, dt * 10));
        this.turn = this.heading - Math.PI / 2;
      } else if (this.state === 'burn') {
        this.curSpeed *= Math.max(0, 1 - dt * 3.5);
        this.x += Math.cos(this.heading) * this.curSpeed * dt;
        this.y += Math.sin(this.heading) * this.curSpeed * dt;
        this.burnT -= dt;
        if (Math.random() < dt * 18) MG.Particles.add(PT.FLAME, this.x + MG.rr(-3, 3), this.y + MG.rr(-3, 3), 5, MG.rr(-4, 4), MG.rr(-4, 4), MG.rr(10, 22), 0.35, MG.rr(1.5, 3));
        if (Math.random() < dt * 10) MG.Particles.add(PT.SMOKE, this.x, this.y, 7, 0, 0, 16, 1.3, 2.5);
        if (this.burnT <= 0) this.explode();
      } else if (this.state === 'fly') {
        this.vz -= 210 * dt;
        this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
        this.heading += this.vturn * dt;
        this.turn = this.heading - Math.PI / 2;
        this.pitch += this.vpitch * dt;
        // 飞车撞楼：给楼造成伤害并反弹引爆
        const near = W.grid.query(this.x - 6, this.y - 6, this.x + 6, this.y + 6);
        for (const o of near) {
          if (o.box && o.state === 'ok' && Math.abs(this.x - o.x) < o.hx + 4 && Math.abs(this.y - o.y) < o.hy + 4 && this.z < o.tpl.h) {
            o.damage(26, Math.sign(this.vx), Math.sign(this.vy), 'car');
            this.explode();
            return;
          }
        }
        if (this.z <= 0) {
          this.z = 0;
          if (Math.abs(this.vz) > 28) {
            this.vz = -this.vz * 0.38; this.vx *= 0.6; this.vy *= 0.6; this.vturn *= 0.6; this.vpitch *= 0.5;
            MG.Particles.dustRing(this.x, this.y, 5, 14, 2.5);
          } else {
            this.vz = 0; this.vx *= 0.7; this.vy *= 0.7; this.pitch = 0;
            this.state = 'burn';
            this.burnT = Math.min(this.burnT, 0.55);
          }
        }
        if (this.burnT > 0) {
          this.burnT -= dt;
          if (Math.random() < dt * 16) MG.Particles.add(PT.FLAME, this.x, this.y, this.z + 3, 0, 0, 10, 0.3, 2.2);
          if (this.burnT <= 0) this.explode();
        }
      } else if (this.state === 'flat') {
        if (this.burnT > 0) {
          this.burnT -= dt;
          if (Math.random() < dt * 16) MG.Particles.add(PT.FLAME, this.x + MG.rr(-3, 3), this.y + MG.rr(-3, 3), 2, 0, 0, MG.rr(8, 18), 0.3, 2);
          if (this.burnT <= 0) { this.explode(); return; }
        }
        this.wreckT -= dt;
        if (this.wreckT <= 0) {
          this.gone = true;
          if (!this.wasParked) {
            let active = 0;
            for (const c of W.cars) if (!c.gone && !c.wasParked) active++;
            if (active < CFG.cars + 6) W.spawnCar(W.rng);
          }
        }
      } else if (this.state === 'pitfall') {
        this.pitT += dt;
        const p = Math.min(1, this.pitT / this.pitDur);
        if (this.pit) {
          this.x += (this.pit.x - this.x) * Math.min(1, dt * 4.5);
          this.y += (this.pit.y - this.y) * Math.min(1, dt * 4.5);
        }
        if (Math.random() < dt * 16) MG.Particles.add(PT.DUST, this.x + MG.rr(-4, 4), this.y + MG.rr(-4, 4), 1, MG.rr(-10, 10), MG.rr(-10, 10), MG.rr(8, 20), 0.45, 2.4);
        // 油罐车掉进裂缝半途触发地底火山喷发式油爆！
        if (this.tpl.kind === 'tanker' && p >= 0.48) {
          this.state = 'burn';
          MG.Particles.popup(this.x, this.y, 26, '地裂油爆!', '#ff8833', true);
          this.explode();
          return;
        }
        if (p >= 1) {
          this.pit = null;
          this.pitT = 0;
          this.gone = true;
          if (!this.counted) {
            this.counted = true;
            Score.add(90, 'car', this.x, this.y, 14, '坠入裂缝!');
            if (MG.addRage) MG.addRage(3.5);
          }
          MG.Particles.dustRing(this.x, this.y, 8, 18, 2.8);
          if (!this.wasParked) {
            let active = 0;
            for (const c of W.cars) if (!c.gone && !c.wasParked) active++;
            if (active < CFG.cars + 6) W.spawnCar(W.rng);
          }
        }
      } else if (this.state === 'wreck') {
        if (this.z > 0 || Math.abs(this.vz) > 1) {
          this.vz -= 210 * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.z = Math.max(0, this.z + this.vz * dt);
          if (this.z === 0) { this.vz = 0; this.vx *= 0.4; this.vy *= 0.4; }
        }
        this.wreckT -= dt;
        if (this.wreckT > 10 && Math.random() < dt * 3) MG.Particles.add(PT.SMOKE, this.x, this.y, 4, 0, 0, 12, 1.2, 2.5);
        if (this.wreckT <= 0) {
          this.gone = true;
          // 沙盒保持车流活力：仅对行驶车辆补车（停车场静态车不重复生成）
          if (!this.wasParked) {
            let active = 0;
            for (const c of W.cars) if (!c.gone && !c.wasParked) active++;
            if (active < CFG.cars + 6) W.spawnCar(W.rng);
          }
        }
      }
      if (!W.infinite) {
        this.x = MG.clamp(this.x, 6, S - 6);
        this.y = MG.clamp(this.y, 6, S - 6);
      }
    }
    shadow(ctx) {
      if (this.state === 'pitfall') return;
      if (this.state === 'flat') {
        rotRectShadow(ctx, this.x, this.y, (this.tpl.w + 2) * 0.5, (this.tpl.d + 2) * 0.5, this.heading, 0.7, 1.0);
        return;
      }
      const off = 2 + this.z * 0.3;
      rotRectShadow(ctx, this.x, this.y, this.tpl.w * 0.5, this.tpl.d * 0.5, this.heading, off, off + 1);
    }
    draw(ctx) {
      const st = this.state === 'flat' ? (this.tpl.flat || this.tpl.wreck) : this.state === 'wreck' ? this.tpl.wreck : this.tpl.strip;
      const psi = this.turn - MG.Cam.angle;
      if (this.state === 'pitfall') {
        const p = Math.min(1, this.pitT / this.pitDur);
        const sinkY = p * p * 18;
        const tilt = Math.min(1.25, p * 1.45);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        // 裁剪在裂缝口以下，呈现车头扎进漆黑裂缝的立体下坠感！
        ctx.beginPath();
        ctx.rect(0, 0, MG.Cam.W, Math.round(this._sy + 3));
        ctx.clip();
        MG.drawStackTilted(ctx, st, this._sx, this._sy + sinkY, psi, this.pitLx || 1, this.pitLy || 0, tilt, 0, 0, st.count - 1, null, 1);
        ctx.restore();
        return;
      }
      if (this.state === 'fly' && Math.abs(this.pitch) > 0.05) {
        // 翻飞时沿车身前后轴(-sin(psi), Q*cos(psi))做 per-slice 3D 俯仰倾斜（skill §3）
        const sp = Math.sin(this.pitch) * 0.9;
        const cz = (st.count - 1) * 0.5;
        const dx = -Math.sin(psi), dy = Math.cos(psi) * CFG.squash;
        MG.drawStack(ctx, st, this._sx, this._sy - this.z, psi, 0, (z, o) => {
          const k = (z - cz) * sp; o.x = dx * k; o.y = dy * k;
        });
      } else {
        MG.drawStack(ctx, st, this._sx, this._sy - this.z, psi, 0, null);
      }
    }
  };

  // ================= 行人人群 =================
  MG.Ped = class {
    constructor(frames, block, pos) {
      this.frames = frames; this.block = block; this.pos = pos;
      this.dir = Math.random() < 0.5 ? 1 : -1;
      this.speed = MG.rr(8, 12);
      this.rad = 2; this.hgt = 9; this.z = 0;
      this.dead = false;
      this.panic = 0; // >0 恐慌逃跑
      this.alert = 0; // 头顶 "!"
      this.onFire = 0; // >0 着火惊恐乱跑（可传染其他人/树/楼！）
      this.fireGen = 0;
      this.spreadCD = 0;
      this.panicSpreadCD = MG.rr(0.05, 0.25);
      this.panicIcon = Math.random() < 0.35 ? 1 : 0; // 0='!', 1='!!'
      this.fallingPit = null;
      this.fallT = 0;
      this.turnCD = 0;
      this.fx = 0; this.fy = 0;
      this.anim = Math.random() * 10;
      this.heading = 0; this.turn = 0;
      this._placeOnSidewalk();
    }
    _placeOnSidewalk() {
      const b = this.block;
      const bw = Math.max(12, (b.w || 96) - 6), bh = Math.max(12, (b.h || 96) - 6);
      const perim = (bw + bh) * 2;
      const p = ((this.pos % perim) + perim) % perim;
      let nx, ny, nh;
      if (p < bw) { nx = b.x + 3 + p; ny = b.y + 3; nh = this.dir > 0 ? 0 : Math.PI; }
      else if (p < bw + bh) { nx = b.x + 3 + bw; ny = b.y + 3 + (p - bw); nh = this.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
      else if (p < bw * 2 + bh) { nx = b.x + 3 + bw - (p - bw - bh); ny = b.y + 3 + bh; nh = this.dir > 0 ? Math.PI : 0; }
      else { nx = b.x + 3; ny = b.y + 3 + bh - (p - bw * 2 - bh); nh = this.dir > 0 ? -Math.PI / 2 : Math.PI / 2; }
      if (this.x !== undefined && MG.World.isWater && MG.World.isWater(nx, ny)) {
        this.dir = -this.dir;
        this.heading = MG.wrap(nh + Math.PI);
        this.turn = this.heading - Math.PI / 2;
        return;
      }
      this.x = nx; this.y = ny; this.heading = nh;
      this.turn = this.heading - Math.PI / 2;
    }
    scare(sx, sy, dur) {
      if (this.dead || this.fallingPit) return;
      const dx = this.x - sx, dy = this.y - sy, l = Math.hypot(dx, dy) || 1;
      const a = Math.atan2(dy / l, dx / l) + MG.rr(-0.62, 0.62);
      this.fx = Math.cos(a); this.fy = Math.sin(a);
      if (this.panic <= 0.25) {
        this.alert = Math.max(this.alert, MG.rr(2.2, 3.6));
        if (Math.random() < 0.06) MG.Audio.play('squeak');
      } else {
        this.alert = Math.max(this.alert, 1.4);
      }
      this.panic = Math.max(this.panic, dur || MG.rr(4.0, 6.8));
      this.turnCD = Math.min(this.turnCD || 0.8, MG.rr(0.45, 1.1));
    }
    fallIntoFissure(pit) {
      if (this.dead || this.fallingPit) return;
      this.fallingPit = pit;
      this.fallT = 0;
      this.panic = 0;
      this.alert = 0.6;
      MG.Audio.play('squeak');
    }
    ignite(gen, sx, sy) {
      if (this.dead || this.onFire > 0) return false;
      this.onFire = MG.rr(3.5, 4.9);
      this.fireGen = gen || 0;
      this.spreadCD = 0.08;
      this.turnCD = MG.rr(0.32, 0.68);
      this.scare(sx ?? this.x, sy ?? this.y, this.onFire + 1.0);
      this.alert = 0.8;
      if (this.fireGen >= 1) {
        const bonus = Math.min(90, 25 + (this.fireGen - 1) * 12);
        Score.add(bonus, 'fire', this.x, this.y, 13, this.fireGen >= 3 ? '连锁引燃!' : '传染!');
        if (MG.addRage) MG.addRage(2.5);
        MG.Audio.play('ignite');
      }
      if (Math.random() < 0.45) MG.Audio.play('squeak');
      return true;
    }
    kill(kind) {
      if (this.dead) return;
      this.dead = true;
      this.onFire = 0;
      this.fallingPit = null;
      this.fallT = 0;
      this.panic = 0;
      this.alert = 0;
      // 卡通化表现："噗"一团小烟 + 彩色小星星，无血腥
      MG.Particles.smoke(this.x, this.y, 3, 2, 2.2);
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2;
        MG.Particles.add(PT.SPARK, this.x, this.y, 4, Math.cos(a) * MG.rr(16, 36), Math.sin(a) * MG.rr(16, 36), MG.rr(24, 52), 0.5, 1, MG.pick(['#ffe066', '#8ff6ff', '#ff7ac8', '#ffffff']));
      }
      Score.add(kind === 'fire' ? 15 : 10, 'ped', this.x, this.y, 10);
      if (MG.addRage) MG.addRage(0.8);
      if (Math.random() < 0.35) MG.Audio.play('squeak');
    }
    update(dt) {
      if (this.abductedBy) return;
      if (this.dead) return;
      const W = MG.World, m = W.monster, S = W.size;
      // 掉进地裂深坑动画：向裂口滑落并挣扎沉没！（裂缝已消失则立刻脱困，死亡时必须清空 fallingPit 防复用幽灵加分！）
      if (this.fallingPit) {
        if (this.fallingPit.gone) {
          this.fallingPit = null;
          this.fallT = 0;
          return;
        }
        this.fallT += dt;
        this.x += (this.fallingPit.x - this.x) * Math.min(1, dt * 6);
        this.y += (this.fallingPit.y - this.y) * Math.min(1, dt * 6);
        this.turn = MG.wrap(this.turn + dt * 14);
        this.anim += dt * 28;
        if (this.fallT >= 0.52) {
          const px = this.x, py = this.y;
          this.dead = true;
          this.onFire = 0;
          this.fallingPit = null;
          this.fallT = 0;
          this.panic = 0;
          this.alert = 0;
          Score.add(30, 'ped', px, py, 12, '掉入裂缝!');
          if (MG.addRage) MG.addRage(1.5);
          MG.Particles.smoke(px, py, 2, 1, 2.0);
        }
        return;
      }
      const dm = Math.hypot(this.x - m.x, this.y - m.y);
      const mActive = m && (m.sprinting || m.firing || m.punchT > 0 || m.tailT > 0 || m.stomping || m.atomicT > 0 || m.roarT > 0);
      const sightR = mActive ? 235 : 175;
      if (dm < sightR && this.onFire <= 0) {
        if (this.panic < 0.8 || dm < 95) this.scare(m.x, m.y, MG.rr(4.0, 6.2));
      }
      if (this.alert > 0) this.alert -= dt;

      // 恐慌人群传染波：奔逃的惊恐市民会吓跑路过的淡定路人！
      if (this.panic > 0.8 || this.onFire > 0) {
        this.panicSpreadCD -= dt;
        if (this.panicSpreadCD <= 0) {
          this.panicSpreadCD = this.onFire > 0 ? 0.16 : 0.28;
          const pr = this.onFire > 0 ? 58 : 34;
          const nearP = W.dgrid.query(this.x - pr, this.y - pr, this.x + pr, this.y + pr);
          for (const o of nearP) {
            if (o === this || o.isCar || o.dead || o.fallingPit || o.panic > 1.2) continue;
            if (Math.hypot(o.x - this.x, o.y - this.y) <= pr) o.scare(m ? m.x : this.x, m ? m.y : this.y, MG.rr(3.2, 5.2));
          }
        }
      }

      // 着火惊恐乱跑 + 传染其他人/树木/建筑！
      if (this.onFire > 0) {
        this.onFire -= dt;
        this.panic = Math.max(this.panic, 0.5);
        this.turnCD -= dt;
        if (this.turnCD <= 0) {
          this.turnCD = MG.rr(0.32, 0.72);
          const a = Math.atan2(this.fy, this.fx) + MG.rr(-1.35, 1.35);
          this.fx = Math.cos(a); this.fy = Math.sin(a);
        }
        if (Math.random() < dt * 18) {
          MG.Particles.add(PT.FLAME, this.x + MG.rr(-1.5, 1.5), this.y + MG.rr(-1.5, 1.5), 8.5, MG.rr(-3, 3), MG.rr(-3, 3), MG.rr(10, 20), 0.28, MG.rr(1.6, 2.8));
        }
        if (Math.random() < dt * 7) {
          MG.Particles.add(PT.SMOKE, this.x, this.y, 10, 0, 0, 12, 0.75, 1.8);
        }
        this.spreadCD -= dt;
        if (this.spreadCD <= 0) {
          this.spreadCD = 0.1;
          const sr = 14;
          const dyn = W.dgrid.query(this.x - sr, this.y - sr, this.x + sr, this.y + sr);
          for (const o of dyn) {
            if (o === this || o.isCar || o.dead || o.onFire > 0) continue;
            if (Math.hypot(o.x - this.x, o.y - this.y) <= sr) o.ignite(this.fireGen + 1, this.x, this.y);
          }
          const stNear = W.grid.query(this.x - 9, this.y - 9, this.x + 9, this.y + 9);
          for (const o of stNear) {
            if (!o.box && !o.gone && o.kind === 'tree' && !o.burnt && Math.hypot(o.x - this.x, o.y - this.y) <= 9) o.hit('fire', 0, 0);
            else if (o.box && o.state === 'ok' && Math.abs(this.x - o.x) < o.hx + 4 && Math.abs(this.y - o.y) < o.hy + 4) o.ignite(0.06);
          }
        }
        if (this.onFire <= 0) { this.kill('fire'); return; }
      }

      if (this.panic > 0 || this.onFire > 0) {
        if (this.onFire <= 0) {
          this.panic -= dt;
          // 恐慌逃跑时偶尔惊慌变向躲避，显得更慌张鲜活！
          this.turnCD -= dt;
          if (this.turnCD <= 0) {
            this.turnCD = MG.rr(0.55, 1.25);
            const awayA = Math.atan2(this.y - m.y, this.x - m.x) + MG.rr(-0.78, 0.78);
            this.fx = Math.cos(awayA); this.fy = Math.sin(awayA);
          }
        }
        const spd = this.speed * (this.onFire > 0 ? 3.45 : 3.15);
        const nx = W.infinite ? (this.x + this.fx * spd * dt) : MG.clamp(this.x + this.fx * spd * dt, 4, S - 4);
        const ny = W.infinite ? (this.y + this.fy * spd * dt) : MG.clamp(this.y + this.fy * spd * dt, 4, S - 4);
        // 避开完好楼房与运河水面（着火碰水会灭火冒蒸汽！）
        const near = W.grid.query(nx - 2, ny - 2, nx + 2, ny + 2);
        const inWat = !!(W.isWater && W.isWater(nx, ny));
        if (inWat && this.onFire > 0) {
          this.onFire = 0;
          MG.Particles.smoke(this.x, this.y, 6, 3, 2.2);
        }
        let blocked = inWat;
        if (!blocked) {
          for (const o of near) if (o.box && o.state === 'ok' && Math.abs(nx - o.x) < o.hx + 1 && Math.abs(ny - o.y) < o.hy + 1) { blocked = true; break; }
        }
        if (blocked) { const a = Math.atan2(this.fy, this.fx) + MG.pick([-1.2, 1.2]); this.fx = Math.cos(a); this.fy = Math.sin(a); }
        else { this.x = nx; this.y = ny; }
        this.heading = Math.atan2(this.fy, this.fx);
        this.turn = this.heading - Math.PI / 2;
        this.anim += dt * (this.onFire > 0 ? 26 : 22);
        // 恐慌结束后回到最近不规则街区人行道
        if (this.panic <= 0 && this.onFire <= 0) {
          const pool = W.nearBlocks ? W.nearBlocks(this.x, this.y) : W.blocks;
          let best = pool[0], bestD = Infinity;
          for (const blk of pool) {
            const hw = (blk.w || 96) * 0.5, hh = (blk.h || 96) * 0.5;
            const d2 = MG.distToBox2(this.x, this.y, blk.x + hw, blk.y + hh, hw, hh);
            if (d2 < bestD) { bestD = d2; best = blk; }
          }
          if (best) {
            this.block = best;
            const bw = Math.max(12, (best.w || 96) - 6), bh = Math.max(12, (best.h || 96) - 6);
            const lx = MG.clamp(this.x - (best.x + 3), 0, bw);
            const ly = MG.clamp(this.y - (best.y + 3), 0, bh);
            const dT = ly, dB = bh - ly, dL = lx, dR = bw - lx;
            const dmMin = Math.min(dT, dB, dL, dR);
            if (dmMin === dT) this.pos = lx;
            else if (dmMin === dR) this.pos = bw + ly;
            else if (dmMin === dB) this.pos = bw + bh + (bw - lx);
            else this.pos = bw * 2 + bh + (bh - ly);
          }
        }
      } else {
        this.pos += this.dir * this.speed * dt;
        this._placeOnSidewalk();
        this.anim += dt * 6;
      }
    }
    shadow(ctx) {
      if (this.fallingPit) return;
      circleShadow(ctx, this.x + 1, this.y + 1, 1.6);
    }
    draw(ctx) {
      if (this.abductedBy) return;
      const f = Math.floor(this.anim) & 1;
      if (this.fallingPit) {
        const p = Math.min(1, this.fallT / 0.52);
        const sinkY = p * p * 15;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(0, 0, MG.Cam.W, Math.round(this._sy + 2));
        ctx.clip();
        MG.drawStack(ctx, this.frames[f], this._sx, this._sy + sinkY, this.turn - MG.Cam.angle, 0, null);
        ctx.restore();
        return;
      }
      const bounce = (this.panic > 0 || this.onFire > 0) ? Math.abs(Math.sin(this.anim * 0.85)) * (this.onFire > 0 ? 2.5 : 2.1) : 0;
      MG.drawStack(ctx, this.frames[f], this._sx, this._sy - bounce, this.turn - MG.Cam.angle, 0, null);
      if (this.onFire > 0) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const fx = Math.round(this._sx), fy = Math.round(this._sy - bounce - 10);
        const flick = (Math.floor(this.anim * 1.4) & 1);
        ctx.fillStyle = '#ff5a1f'; ctx.fillRect(fx - 2, fy - 2, 4, 3);
        ctx.fillStyle = '#ffe066'; ctx.fillRect(fx - 1, fy - 3 - flick, 2, 3);
        ctx.fillStyle = '#fffbe0'; ctx.fillRect(fx, fy - 2, 1, 1);
      } else if (this.alert > 0 || this.panic > 1.2) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const pulse = (Math.floor(this.anim * 0.65) & 1);
        const ax = Math.round(this._sx), ay = Math.round(this._sy - bounce - 13 - pulse);
        const col = (this.panic > 3.2 && pulse) ? '#ff5c5c' : '#ffe066';
        if (this.panicIcon === 1) {
          ctx.fillStyle = '#120e2a'; ctx.fillRect(ax - 2, ay - 4, 5, 6);
          ctx.fillStyle = col;
          ctx.fillRect(ax - 1, ay - 3, 1, 3); ctx.fillRect(ax - 1, ay + 1, 1, 1);
          ctx.fillRect(ax + 1, ay - 3, 1, 3); ctx.fillRect(ax + 1, ay + 1, 1, 1);
        } else {
          ctx.fillStyle = '#120e2a'; ctx.fillRect(ax - 1, ay - 4, 3, 6);
          ctx.fillStyle = col; ctx.fillRect(ax, ay - 3, 1, 3); ctx.fillRect(ax, ay + 1, 1, 1);
        }
      }
    }
  };

  MG.scareNearby = function (x, y, radius) {
    const dyn = MG.World.dgrid.query(x - radius, y - radius, x + radius, y + radius);
    for (const o of dyn) if (!o.isCar && !o.dead && Math.hypot(o.x - x, o.y - y) <= radius) o.scare(x, y, MG.rr(3.5, 6));
  };
})(window.MG);
