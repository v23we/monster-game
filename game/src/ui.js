// ui.js — HUD、小地图、开始界面、调试面板（无倒计时，无限沙盒反馈）
'use strict';
(function (MG) {
  const $ = (id) => document.getElementById(id);
  let showDebug = false;
  let mmTimer = 0;

  const UI = (MG.UI = {
    init(onStart) {
      this.hud = $('hud');
      this.screen = $('screen');
      this.loading = $('loading');
      this.startBtn = $('start');
      this.fireBar = $('fire-bar');
      this.rageBar = $('rage-bar');
      this.skPunch = document.querySelector('#sk-punch i');
      this.skStomp = document.querySelector('#sk-stomp i');
      this.skTail = document.querySelector('#sk-tail i');
      this.skRoar = document.querySelector('#sk-roar i');
      this.skAtomicEl = $('sk-atomic');
      this.skAtomic = document.querySelector('#sk-atomic i');
      this.themeBtn = $('theme-btn');
      this.biomeTag = $('biome-tag');
      this.lastBiome = null;
      if (this.themeBtn) this.themeBtn.addEventListener('click', () => MG.nextTheme && MG.nextTheme());
      if (this.skAtomicEl) this.skAtomicEl.addEventListener('click', () => MG.World.monster && MG.World.monster.triggerAtomic(false));
      this.score = $('score');
      this.destroy = $('destroy');
      this.counts = $('counts');
      this.combo = $('combo');
      this.help = $('help');
      this.debug = $('debug');
      this.mm = $('minimap');
      this.mmCtx = this.mm.getContext('2d');
      this.startBtn.addEventListener('click', () => onStart());
      // 完整键位说明
      this.help.textContent = 'WASD 移动 · Shift 冲撞 · 左键/J 左右挠击 · 右键/K 喷火 · F/L 火焰甩尾 · 空格 跺脚裂地 · R 咆哮 · G/U 原子吐息 · T 主题 · Q/E 旋转 · N 重建 · ` 调试';
      if (MG.THEMES) this.syncTheme(MG.THEMES.find((x) => x.id === MG.visualTheme) || MG.THEMES[0]);
    },
    syncTheme(t) {
      if (this.themeBtn && t) this.themeBtn.textContent = `主题: ${t.label} [T]`;
    },
    setProgress(p) {
      this.loading.textContent = `正在生成像素素材… ${Math.round(p * 100)}%`;
    },
    showReady() {
      this.loading.classList.add('hidden');
      this.startBtn.classList.remove('hidden');
    },
    showHUD() {
      this.screen.classList.add('hidden');
      this.hud.classList.remove('hidden');
    },
    toggleHelp() { this.help.classList.toggle('hidden'); },
    toggleDebug() {
      showDebug = !showDebug;
      this.debug.classList.toggle('hidden', !showDebug);
    },
    update(dt, fps, seed) {
      const W = MG.World, m = W.monster, S = MG.Score, M = MG.CONFIG.monster;
      if (!m) return;
      this.fireBar.style.width = ((m.fire / M.fireMax) * 100).toFixed(1) + '%';
      if (this.rageBar) {
        const rp = m.atomicT > 0 ? (m.atomicT / m.atomicDur) * 100 : (m.rage / (m.rageMax || 100)) * 100;
        this.rageBar.style.width = rp.toFixed(1) + '%';
        this.rageBar.classList.toggle('ready', m.rage >= (m.rageMax || 100) || m.atomicT > 0);
      }
      if (this.skPunch) this.skPunch.style.height = (Math.min(1, m.punchCD / 0.34) * 100).toFixed(1) + '%';
      this.skStomp.style.height = ((m.stompCD / M.stompCD) * 100).toFixed(1) + '%';
      this.skTail.style.height = ((m.tailCD / M.tailCD) * 100).toFixed(1) + '%';
      this.skRoar.style.height = ((m.roarCD / M.roarCD) * 100).toFixed(1) + '%';
      if (this.skAtomic) {
        const ready = m.rage >= (m.rageMax || 100);
        this.skAtomic.style.height = m.atomicT > 0 ? '0%' : ((1 - m.rage / (m.rageMax || 100)) * 100).toFixed(1) + '%';
        if (this.skAtomicEl) this.skAtomicEl.classList.toggle('ready', ready || m.atomicT > 0);
      }
      if (W.infinite && this.biomeTag) {
        const bio = W.biomeAt(m.x, m.y);
        const lbl = (W.BIOME_LABELS && W.BIOME_LABELS[bio]) || bio;
        this.biomeTag.textContent = lbl;
        if (this.lastBiome && this.lastBiome !== bio) {
          MG.Particles.popup(m.x, m.y, 60, `进入 · ${lbl}区`, '#ffe066', true);
        }
        this.lastBiome = bio;
      }

      this.score.textContent = S.value.toLocaleString('en-US');
      const c = S.counts;
      if (W.infinite) {
        this.destroy.textContent = `已毁 ${c.blk} 街区 · ${c.bld} 栋楼`;
        this.counts.textContent = `车 ${c.car} · 人 ${c.ped} · 物 ${c.prop}${S.best > 0 ? '  |  最高 ' + S.best.toLocaleString('en-US') : ''}`;
      } else {
        this.destroy.textContent = `城市破坏 ${S.pct().toFixed(1)}%`;
        this.counts.textContent = `楼 ${c.bld} · 车 ${c.car} · 人 ${c.ped} · 物 ${c.prop}${S.best > 0 ? '  |  最高 ' + S.best.toLocaleString('en-US') : ''}`;
      }

      if (S.combo >= 2 && S.comboTimer > 0) {
        this.combo.textContent = `${S.combo} COMBO!  ×${S.mult.toFixed(1)}`;
        this.combo.style.opacity = String(Math.min(1, S.comboTimer * 2));
      } else {
        this.combo.style.opacity = '0';
      }

      mmTimer -= dt;
      if (mmTimer <= 0) { mmTimer = 0.08; this.drawMinimap(); }

      if (showDebug) {
        const carsAlive = W.cars.reduce((n, x) => n + (x.gone ? 0 : 1), 0);
        const pedsAlive = W.peds.reduce((n, x) => n + (x.dead ? 0 : 1), 0);
        const bc = W.countLoadedBuildings ? W.countLoadedBuildings() : { ok: W.buildings.reduce((n, x) => n + (x.state === 'ok' ? 1 : 0), 0), total: W.buildings.length };
        const chunkLine = W.infinite
          ? `Chunk: (${Math.floor(m.x / W.CHUNK_SIZE)},${Math.floor(m.y / W.CHUNK_SIZE)})  Loaded: ${W.chunks.size}  Pool: ${W.canvasPool.length}  Delta: ${W.deltas.size}\n`
          : '';
        this.debug.textContent =
          `FPS: ${Math.round(fps)}   Zoom: ${MG.Cam.zoom}x (${MG.Cam.W}x${MG.Cam.H})\n` +
          `Draws: ${MG.Render.draws}   Cache: ${MG.Render.cacheSize()}   Vis: ${MG.Render.items.length}\n` +
          chunkLine +
          `Bld: ${bc.ok}/${bc.total}   Car: ${carsAlive}   Ped: ${pedsAlive}   Ptc: ${MG.Particles.list.length}\n` +
          `CamAng: ${(MG.Cam.angle * 180 / Math.PI).toFixed(1)}°   Seed: ${seed}   Audio: ${MG.Audio.isMuted() ? 'OFF' : 'ON'}\n` +
          `[I] 无限火焰: ${MG.DEBUG_INF_FIRE ? 'ON' : 'OFF'}   [N] 新城市`;
      }
    },
    drawMinimap() {
      const ctx = this.mmCtx, W = MG.World, m = W.monster, sz = this.mm.width;
      ctx.fillStyle = '#363b54';
      ctx.fillRect(0, 0, sz, sz);
      if (!m) return;

      const blockColor = (t, bio) => {
        if (t === 'park' || t === 'bigpark') return bio === 'sakura' ? '#9e7aa0' : '#4e9445';
        if (t === 'plaza') return '#9c927d';
        if (t === 'parking') return '#4a4f66';
        if (t === 'oildepot') return '#5c4a38';
        if (t === 'gas') return '#5a4956';
        if (t === 'landmark' || t === 'stadium' || t === 'tvtower') return '#857da6';
        if (bio === 'desert') return '#9c8a5e';
        if (bio === 'sakura') return '#7c6d80';
        if (bio === 'industrial') return '#4c5163';
        if (bio === 'euro') return '#7d7468';
        if (t === 'cbd') return '#625e7a';
        if (t === 'commercial') return '#6b657d';
        return '#5d6c64';
      };

      if (W.infinite) {
        // 无限城市随动雷达（以怪兽为中心，覆盖周围 1280×1280 世界像素）
        const SPAN = 1280, half = SPAN * 0.5, sc = sz / SPAN, mid = sz * 0.5;
        const ox = m.x - half, oy = m.y - half;
        const edgePOIs = [];

        // 1) 街区底色与池塘
        W.forEachVisibleChunk(ox - 64, oy - 64, ox + SPAN + 64, oy + SPAN + 64, (ch) => {
          for (let i = 0; i < ch.blocks.length; i++) {
            const b = ch.blocks[i];
            ctx.fillStyle = blockColor(b.type, ch.biome);
            ctx.fillRect((b.x - ox) * sc, (b.y - oy) * sc, b.w * sc, b.h * sc);
          }
          if (ch.ponds.length) {
            ctx.fillStyle = '#3b9bd4';
            for (let i = 0; i < ch.ponds.length; i++) {
              const p = ch.ponds[i];
              ctx.beginPath();
              ctx.ellipse((p.x - ox) * sc, (p.y - oy) * sc, Math.max(1.5, p.rx * sc), Math.max(1.5, p.ry * sc), 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        });

        // 2) 连续蜿蜒运河与跨河桥梁
        const CS = W.CHUNK_SIZE;
        const b0 = Math.floor(((W.canalHoriz ? oy : ox) - 80) / CS);
        const b1 = Math.floor(((W.canalHoriz ? oy + SPAN : ox + SPAN) + 80) / CS);
        ctx.strokeStyle = '#3b8bc2';
        ctx.lineWidth = Math.max(2.5, 32 * sc);
        for (let bc = b0; bc <= b1; bc++) {
          const sp = W.getCanalSpec(bc);
          if (!sp) continue;
          ctx.beginPath();
          const t0 = (sp.horiz ? ox : oy) - 24, t1 = t0 + SPAN + 48;
          for (let t = t0; t <= t1; t += 18) {
            const v = W.canalAtSpec(sp, t);
            const px = ((sp.horiz ? t : v) - ox) * sc;
            const py = ((sp.horiz ? v : t) - oy) * sc;
            if (t === t0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.fillStyle = '#b9b2a4';
        W.forEachVisibleChunk(ox - 64, oy - 64, ox + SPAN + 64, oy + SPAN + 64, (ch) => {
          for (let i = 0; i < ch.bridges.length; i++) {
            const br = ch.bridges[i];
            ctx.fillRect((br.x0 - ox) * sc, (br.y0 - oy) * sc, Math.max(1.5, (br.x1 - br.x0) * sc), Math.max(1.5, (br.y1 - br.y0) * sc));
          }
        });

        // 3) 楼房（同步收集雷达边缘外的地标/高爆加油站作方向指示点）
        for (const ch of W.chunks.values()) {
          const inRadar = ch.ox + CS >= ox && ch.ox <= ox + SPAN && ch.oy + CS >= oy && ch.oy <= oy + SPAN;
          for (let i = 0; i < ch.buildings.length; i++) {
            const b = ch.buildings[i];
            const rx = (b.x - ox) * sc, ry = (b.y - oy) * sc;
            if (inRadar && rx > -8 && rx < sz + 8 && ry > -8 && ry < sz + 8) {
              if (b.state === 'rubble') ctx.fillStyle = '#3d3942';
              else if (b.burning > 0) ctx.fillStyle = '#ff6b2b';
              else if (b.tpl.explosive) ctx.fillStyle = '#ff4757';
              else if (b.tpl.landmark) ctx.fillStyle = b.tpl.kind === 'tvTower' ? '#ffe066' : '#70e8ff';
              else ctx.fillStyle = b.tpl.h >= 70 ? '#a8d8ff' : b.tpl.h >= 38 ? '#ffd966' : '#f2c2b6';
              ctx.fillRect((b.x - b.hx - ox) * sc, (b.y - b.hy - oy) * sc, Math.max(1.8, b.hx * 2 * sc), Math.max(1.8, b.hy * 2 * sc));
            } else if (b.state === 'ok' && (b.tpl.landmark || b.tpl.explosive)) {
              const dx = b.x - m.x, dy = b.y - m.y;
              const dist = Math.hypot(dx, dy);
              if (dist < 1350) edgePOIs.push({ dx, dy, landmark: b.tpl.landmark, kind: b.tpl.kind });
            }
          }
        }

        // 4) 车辆（油罐车用醒目橙红点标记）
        for (let i = 0; i < W.cars.length; i++) {
          const c = W.cars[i];
          if (c.gone || c.state === 'wreck' || c.state === 'flat') continue;
          const rx = (c.x - ox) * sc, ry = (c.y - oy) * sc;
          if (rx >= 0 && rx <= sz && ry >= 0 && ry <= sz) {
            const isT = c.tpl.kind === 'tanker';
            ctx.fillStyle = isT ? '#ff5733' : '#ffffff';
            ctx.fillRect(rx - (isT ? 1 : 0.5), ry - (isT ? 1 : 0.5), isT ? 2.5 : 1.5, isT ? 2.5 : 1.5);
          }
        }

        // 5) 视野框指示（相对怪兽偏移 + 按相机角旋转）
        ctx.save();
        ctx.translate(mid + (MG.Cam.x - m.x) * sc, mid + (MG.Cam.y - m.y) * sc);
        ctx.rotate(MG.Cam.angle);
        ctx.strokeStyle = 'rgba(255,211,77,0.75)';
        ctx.lineWidth = 1;
        const vw = MG.Cam.W * sc, vh = (MG.Cam.H / MG.CONFIG.squash) * sc;
        ctx.strokeRect(-vw / 2, -vh / 2, vw, vh);
        ctx.restore();

        // 6) 怪兽箭头（居中）
        ctx.save();
        ctx.translate(mid, mid);
        ctx.rotate(m.heading);
        ctx.fillStyle = '#8ff6ff';
        ctx.strokeStyle = '#120e2a';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3.5, -3.5); ctx.lineTo(-2, 0); ctx.lineTo(-3.5, 3.5); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();

        // 7) 雷达边缘 POI 方向点（指引附近地标与高爆加油站）
        for (const p of edgePOIs) {
          const k = (mid - 4) / Math.max(Math.abs(p.dx), Math.abs(p.dy));
          const ex = mid + p.dx * k, ey = mid + p.dy * k;
          ctx.fillStyle = p.landmark ? (p.kind === 'tvTower' ? '#ffe066' : '#70e8ff') : '#ff4757';
          const r = p.landmark ? 3 : 2;
          ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.fill();
          if (p.landmark) { ctx.strokeStyle = '#120e2a'; ctx.lineWidth = 1; ctx.stroke(); }
        }
        return;
      }

      // 有限地图兜底（兼容独立测试）
      const sc = sz / W.size;
      for (const b of W.blocks) {
        ctx.fillStyle = blockColor(b.type);
        ctx.fillRect(b.x * sc, b.y * sc, (b.w || 96) * sc, (b.h || 96) * sc);
      }
      for (const b of W.buildings) {
        if (b.state === 'rubble') ctx.fillStyle = '#3d3942';
        else if (b.burning > 0) ctx.fillStyle = '#ff6b2b';
        else if (b.tpl.explosive) ctx.fillStyle = '#ff4757';
        else if (b.tpl.landmark) ctx.fillStyle = b.tpl.kind === 'tvTower' ? '#ffe066' : '#70e8ff';
        else ctx.fillStyle = b.tpl.h >= 70 ? '#a8d8ff' : b.tpl.h >= 38 ? '#ffd966' : '#f2c2b6';
        ctx.fillRect((b.x - b.hx) * sc, (b.y - b.hy) * sc, Math.max(1.8, b.hx * 2 * sc), Math.max(1.8, b.hy * 2 * sc));
      }
      ctx.fillStyle = '#ffffff';
      for (const c of W.cars) if (!c.gone && c.state !== 'wreck') ctx.fillRect(c.x * sc - 0.5, c.y * sc - 0.5, 1.5, 1.5);
      ctx.save();
      ctx.translate(m.x * sc, m.y * sc);
      ctx.rotate(m.heading);
      ctx.fillStyle = '#8ff6ff'; ctx.strokeStyle = '#120e2a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3.5, -3.5); ctx.lineTo(-2, 0); ctx.lineTo(-3.5, 3.5); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(MG.Cam.x * sc, MG.Cam.y * sc);
      ctx.rotate(MG.Cam.angle);
      ctx.strokeStyle = 'rgba(255,211,77,0.75)'; ctx.lineWidth = 1;
      const vw = MG.Cam.W * sc, vh = (MG.Cam.H / MG.CONFIG.squash) * sc;
      ctx.strokeRect(-vw / 2, -vh / 2, vw, vh);
      ctx.restore();
    },
  });
})(window.MG);
