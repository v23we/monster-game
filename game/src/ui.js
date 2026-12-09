// ui.js — HUD、180s 街机倒计时 & OVERDRIVE 横幅、三模式开始界面、战报结算与双排行榜、小地图、调试面板
'use strict';
(function (MG) {
  const $ = (id) => document.getElementById(id);
  let showDebug = false;
  let mmTimer = 0;
  let pulseTO = null;

  function fmtTime(sec) {
    sec = Math.max(0, sec);
    if (sec <= 25.0) return sec.toFixed(1) + 's';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  const UI = (MG.UI = {
    init(onStartMode) {
      this.onStartMode = onStartMode;
      this.hud = $('hud');
      this.hudLeft = $('hud-left');
      this.screen = $('screen');
      this.loading = $('loading');
      this.modeRow = $('mode-row');
      this.startBtn = $('start');
      this.startDailyBtn = $('start-daily');
      this.startSandboxBtn = $('start-sandbox');
      this.startStoryBtn = $('start-story');
      this.radioTag = $('radio-tag');
      this.dailySub = $('daily-sub');
      this.fireBar = $('fire-bar');
      this.rageBar = $('rage-bar');
      this.skPunch = document.querySelector('#sk-punch i');
      this.skStomp = document.querySelector('#sk-stomp i');
      this.skTail = document.querySelector('#sk-tail i');
      this.skRoar = document.querySelector('#sk-roar i');
      this.skAtomicEl = $('sk-atomic');
      this.skAtomic = document.querySelector('#sk-atomic i');
      this.themeBtn = $('theme-btn');
      this.weatherBtn = $('weather-btn');
      this.biomeTag = $('biome-tag');
      this.timerBox = $('timer-box');
      this.timerStage = $('timer-stage');
      this.timerVal = $('timer-val');
      this.sandboxSwitch = $('sandbox-switch');
      this.odBanner = $('od-banner');

      // 结算与排行榜弹窗节点
      this.resModal = $('result-modal');
      this.resModeBadge = $('res-mode-badge');
      this.resSeedTag = $('res-seed-tag');
      this.resRankBadge = $('res-rank-badge');
      this.resNewBadge = $('res-new-badge');
      this.resScore = $('res-score');
      this.resBest = $('res-best');
      this.resCombo = $('res-combo');
      this.resBld = $('res-bld');
      this.resCar = $('res-car');
      this.resLandmark = $('res-landmark');
      this.resChain = $('res-chain');
      this.resOdScore = $('res-od-score');
      this.tabLbOd = $('tab-lb-od');
      this.tabLbDaily = $('tab-lb-daily');
      this.resLbRows = $('res-lb-rows');
      this.resRetry = $('res-retry');
      this.resDaily = $('res-daily');
      this.resSandbox = $('res-sandbox');
      this._curRunId = 0;
      this._curLbTab = 'overdrive';

      this.lastBiome = null;
      if (this.dailySub && MG.getDailyInfo) {
        const di = MG.getDailyInfo();
        this.dailySub.textContent = `${di.dateStr} · 统一 Seed #${di.seed}`;
      }
      if (this.themeBtn) this.themeBtn.addEventListener('click', () => MG.nextTheme && MG.nextTheme());
      if (this.weatherBtn) this.weatherBtn.addEventListener('click', () => MG.Sky && MG.Sky.cycleWeather(true));
      if (this.skAtomicEl) this.skAtomicEl.addEventListener('click', () => MG.World.monster && MG.World.monster.triggerAtomic(false));
      if (this.sandboxSwitch) this.sandboxSwitch.addEventListener('click', () => onStartMode && onStartMode('overdrive'));

      this.score = $('score');
      this.destroy = $('destroy');
      this.counts = $('counts');
      this.combo = $('combo');
      this.help = $('help');
      this.debug = $('debug');
      this.mm = $('minimap');
      this.mmCtx = this.mm.getContext('2d');

      if (this.startBtn) this.startBtn.addEventListener('click', () => onStartMode('overdrive'));
      if (this.startDailyBtn) this.startDailyBtn.addEventListener('click', () => onStartMode('daily'));
      if (this.startSandboxBtn) this.startSandboxBtn.addEventListener('click', () => onStartMode('sandbox'));

      if (this.startStoryBtn) this.startStoryBtn.addEventListener('click', () => onStartMode('story'));

      if (this.tabLbOd) this.tabLbOd.addEventListener('click', () => this.renderLeaderboard('overdrive'));
      if (this.tabLbDaily) this.tabLbDaily.addEventListener('click', () => this.renderLeaderboard('daily'));
      if (this.resRetry) this.resRetry.addEventListener('click', () => onStartMode((MG.Game && MG.Game.mode) || 'overdrive'));
      if (this.resDaily) this.resDaily.addEventListener('click', () => onStartMode('daily'));
      if (this.resSandbox) this.resSandbox.addEventListener('click', () => onStartMode('sandbox'));

      // 完整键位说明
      this.help.textContent = 'WASD 移动 · Shift 冲撞 · 左键/J 左右挠击 · 右键/K 喷火 · F/L 火焰甩尾 · 空格 跺脚裂地 · R 咆哮 · G/U 原子吐息 · T 昼夜 · Y 天气 · Q/E 旋转 · N 重开/换城';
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
      if (this.modeRow) this.modeRow.classList.remove('hidden');
      else if (this.startBtn) this.startBtn.classList.remove('hidden');
    },
    showHUD() {
      this.screen.classList.add('hidden');
      this.hud.classList.remove('hidden');
      this.hideSettlement();
    },
    pulseTimer() {
      if (!this.timerBox) return;
      this.timerBox.classList.add('pulse');
      if (pulseTO) clearTimeout(pulseTO);
      pulseTO = setTimeout(() => this.timerBox && this.timerBox.classList.remove('pulse'), 160);
    },
    showSettlement(game, seed, res) {
      if (!this.resModal) return;
      const S = MG.Score, c = S.counts;
      const isDaily = game.mode === 'daily';
      this.resModeBadge.textContent = isDaily
        ? `📅 每日挑战 · ${game.dailyDate || (MG.getDailyInfo && MG.getDailyInfo().dateStr) || ''}`
        : `🔥 暴走模式 · ${Math.round(game.totalTime || 180)}s 战报`;
      this.resSeedTag.textContent = `SEED #${seed >>> 0}`;
      this.resRankBadge.textContent = res && res.rank > 0 ? `本榜排名 #${res.rank}` : '未上榜 (Top 8)';
      if (this.resNewBadge) this.resNewBadge.classList.toggle('hidden', !(res && res.isNewBest && S.value > 0));
      this.resScore.textContent = S.value.toLocaleString('en-US');
      const bestVal = (res && res.bestScore) ? Math.max(S.value, res.bestScore) : Math.max(S.value, S.best);
      this.resBest.textContent = bestVal.toLocaleString('en-US');
      this.resCombo.textContent = `${S.maxCombo} 连击`;
      this.resBld.textContent = String(c.bld);
      this.resCar.textContent = String(c.car);
      this.resLandmark.textContent = String(c.landmark || 0);
      this.resChain.textContent = String(c.chain || 0);
      this.resOdScore.textContent = (S.overdriveScore || 0).toLocaleString('en-US');
      if (this.resRetry) {
        this.resRetry.textContent = isDaily ? '📅 再战今日种子 [Enter]' : '🔥 再来一局 [Enter]';
      }
      const list = res && res.list ? res.list : [];
      const cur = res && res.rank > 0 && list[res.rank - 1] ? list[res.rank - 1].id : 0;
      this._curRunId = cur;
      this.renderLeaderboard(isDaily ? 'daily' : 'overdrive');
      this.resModal.classList.remove('hidden');
    },
    hideSettlement() {
      if (this.resModal) this.resModal.classList.add('hidden');
    },
    renderLeaderboard(tabMode) {
      this._curLbTab = tabMode === 'daily' ? 'daily' : 'overdrive';
      if (this.tabLbOd) this.tabLbOd.classList.toggle('active', this._curLbTab === 'overdrive');
      if (this.tabLbDaily) {
        const di = MG.getDailyInfo ? MG.getDailyInfo() : { dateStr: '' };
        this.tabLbDaily.textContent = di.dateStr ? `📅 今日挑战榜 (${di.dateStr})` : '📅 今日统一挑战榜';
        this.tabLbDaily.classList.toggle('active', this._curLbTab === 'daily');
      }
      if (!this.resLbRows) return;
      const list = MG.Score.getLeaderboard(this._curLbTab);
      if (!list.length) {
        this.resLbRows.innerHTML = `<div class="lb-empty">暂无记录 — 立即开局刷新第一条榜单成绩！</div>`;
        return;
      }
      let html = `<div class="lb-row head"><span>排名</span><span>最终总分</span><span>最高连击</span><span>建筑 / 地标</span><span>暴走得分</span><span>时间</span></div>`;
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        const isCur = r.id && r.id === this._curRunId;
        const medal = i === 0 ? '🥇 #1' : i === 1 ? '🥈 #2' : i === 2 ? '🥉 #3' : `#${i + 1}`;
        html += `<div class="lb-row${isCur ? ' current' : ''}">` +
          `<span>${medal}</span>` +
          `<span>${(r.score || 0).toLocaleString('en-US')}</span>` +
          `<span>${r.maxCombo || 0}x</span>` +
          `<span>${r.bld || 0} / ${r.landmark || 0}★</span>` +
          `<span>${(r.odScore || 0).toLocaleString('en-US')}</span>` +
          `<span>${r.time || '--:--'}</span>` +
          `</div>`;
      }
      this.resLbRows.innerHTML = html;
    },
    toggleHelp() { this.help.classList.toggle('hidden'); },
    toggleDebug() {
      showDebug = !showDebug;
      this.debug.classList.toggle('hidden', !showDebug);
    },
    update(dt, fps, seed) {
      const W = MG.World, m = W.monster, S = MG.Score, M = MG.CONFIG.monster, G = MG.Game;
      if (!m) return;
      const od = !!(m.isOverdrive && m.isOverdrive());
      const OD = MG.OVERDRIVE || {};
      const cdMul = od ? (OD.cooldownMultiplier ?? 0.2) : 1;

      if (this.hudLeft) this.hudLeft.classList.toggle('overdrive', od);
      if (this.radioTag) this.radioTag.classList.toggle('hidden', !(MG.Campaign && MG.Campaign.radioUnlocked));
      this.fireBar.classList.toggle('overdrive', od);
      this.fireBar.style.width = (od && OD.infiniteFire !== false ? 100 : (m.fire / M.fireMax) * 100).toFixed(1) + '%';
      if (this.rageBar) {
        const rp = m.atomicT > 0 ? (m.atomicT / m.atomicDur) * 100 : (m.rage / (m.rageMax || 100)) * 100;
        this.rageBar.style.width = rp.toFixed(1) + '%';
        this.rageBar.classList.toggle('ready', m.rage >= (m.rageMax || 100) || m.atomicT > 0);
      }
      if (this.skPunch) this.skPunch.style.height = (Math.min(1, m.punchCD / Math.max(0.05, 0.34 * cdMul)) * 100).toFixed(1) + '%';
      this.skStomp.style.height = (Math.min(1, m.stompCD / Math.max(0.05, M.stompCD * cdMul)) * 100).toFixed(1) + '%';
      this.skTail.style.height = (Math.min(1, m.tailCD / Math.max(0.05, M.tailCD * cdMul)) * 100).toFixed(1) + '%';
      this.skRoar.style.height = (Math.min(1, m.roarCD / Math.max(0.05, M.roarCD * cdMul)) * 100).toFixed(1) + '%';
      if (this.skAtomic) {
        const ready = m.rage >= (m.rageMax || 100);
        this.skAtomic.style.height = m.atomicT > 0 ? '0%' : ((1 - m.rage / (m.rageMax || 100)) * 100).toFixed(1) + '%';
        if (this.skAtomicEl) this.skAtomicEl.classList.toggle('ready', ready || m.atomicT > 0);
      }
      if (MG.Sky && MG.Sky.active) {
        if (this.themeBtn) this.themeBtn.textContent = MG.Sky.hudTimeText();
        if (this.weatherBtn) this.weatherBtn.textContent = MG.Sky.hudWeatherText();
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

      // 顶部中央倒计时、OVERDRIVE 状态与预警横幅
      let bannerShown = false;
      if (G && this.timerBox) {
        const C = MG.Campaign;
        const missionFreezing = !!(C && C.isFreezingMainTimer && C.isFreezingMainTimer());
        if (missionFreezing) {
          if (this.sandboxSwitch) this.sandboxSwitch.classList.add('hidden');
          this.timerBox.className = 'ufo';
          this.timerStage.textContent = C.hudStageText();
          this.timerVal.textContent = C.hudSubText(G.timed ? fmtTime(G.timeLeft) : '∞');
          if (this.odBanner) this.odBanner.className = 'hidden';
        } else if (!G.timed) {
          this.timerBox.className = 'sandbox';
          this.timerStage.textContent = G.mode === 'story' ? '剧情试玩' : '🏙 自由沙盒';
          this.timerVal.textContent = '∞';
          if (this.sandboxSwitch) this.sandboxSwitch.classList.remove('hidden');
          if (this.odBanner) this.odBanner.classList.add('hidden');
        } else {
          if (this.sandboxSwitch) this.sandboxSwitch.classList.add('hidden');
          const last5 = G.timeLeft > 0 && G.timeLeft <= 5.05;
          const warn = G.warnBannerT > 0 && !od;
          this.timerBox.classList.remove('sandbox', 'ufo');
          this.timerBox.classList.toggle('overdrive', od);
          this.timerBox.classList.toggle('last5', last5);
          this.timerBox.classList.toggle('warn', warn);
          if (od) {
            const sm = (OD.scoreMultiplier ?? 2.0).toFixed(1);
            this.timerStage.textContent = `🔥 OVERDRIVE ×${sm} 🔥`;
          } else if (G.mode === 'daily') {
            this.timerStage.textContent = `📅 每日挑战 · ${G.dailyDate || ''}`;
          } else {
            this.timerStage.textContent = G.stageLabel || '阶段 I · 城市预热';
          }
          this.timerVal.textContent = fmtTime(G.timeLeft);

          if (this.odBanner) {
            if (G.finishing) {
              bannerShown = true;
              this.odBanner.className = 'finishing';
              this.odBanner.textContent = '⏱ TIME UP! 压哨连锁结算中…';
            } else if (warn) {
              bannerShown = true;
              this.odBanner.className = '';
              this.odBanner.textContent = '⚡ OVERDRIVE 能量聚集 · 10秒后全面暴走！';
            } else {
              this.odBanner.className = 'hidden';
            }
          }
        }
      }

      this.score.textContent = S.value.toLocaleString('en-US');
      const c = S.counts;
      if (W.infinite) {
        this.destroy.textContent = `已毁 ${c.blk} 街区 · ${c.bld} 栋楼${c.landmark ? ' · ' + c.landmark + ' 地标' : ''}`;
        this.counts.textContent = `车 ${c.car} · 人 ${c.ped} · 连锁 ${c.chain}${S.best > 0 ? '  |  最高 ' + S.best.toLocaleString('en-US') : ''}`;
      } else {
        this.destroy.textContent = `城市破坏 ${S.pct().toFixed(1)}%`;
        this.counts.textContent = `楼 ${c.bld} · 车 ${c.car} · 连锁 ${c.chain}${S.best > 0 ? '  |  最高 ' + S.best.toLocaleString('en-US') : ''}`;
      }

      if (S.combo >= 2 && S.comboTimer > 0) {
        this.combo.classList.toggle('shifted', bannerShown);
        if (od) {
          const odM = OD.scoreMultiplier ?? 2.0;
          this.combo.textContent = `${S.combo} COMBO!  ×${S.mult.toFixed(1)} ×${odM.toFixed(1)} = ×${S.effectiveMult().toFixed(1)}!`;
          this.combo.classList.add('overdrive');
        } else {
          this.combo.textContent = `${S.combo} COMBO!  ×${S.mult.toFixed(1)}`;
          this.combo.classList.remove('overdrive');
        }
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
          `FPS: ${Math.round(fps)}   Zoom: ${MG.Cam.zoom}x (${MG.Cam.W}x${MG.Cam.H})   Mode: ${G ? G.mode : 'n/a'} (${od ? 'OVERDRIVE!' : 'normal'})\n` +
          `Draws: ${MG.Render.draws}   Cache: ${MG.Render.cacheSize()}   Vis: ${MG.Render.items.length}\n` +
          chunkLine +
          `Bld: ${bc.ok}/${bc.total}   Car: ${carsAlive}   Ped: ${pedsAlive}   Ptc: ${MG.Particles.list.length}\n` +
          `CamAng: ${(MG.Cam.angle * 180 / Math.PI).toFixed(1)}°   Seed: ${seed}   Audio: ${MG.Audio.isMuted() ? 'OFF' : 'ON'}\n` +
          (MG.Sky && MG.Sky.active ? `Sky: ${MG.Sky.clockText()} (${MG.Sky.timeMode})   Weather: ${MG.Sky.weather} (${Math.ceil(MG.Sky.weatherTimer)}s)\n` : '') +
          `[I] 无限火焰: ${MG.DEBUG_INF_FIRE ? 'ON' : 'OFF'}   [N] 新城市/重开`;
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

        // 8) 剧情飞碟奇观 / 入侵 UFO / 友军坦克雷达亮绿标识
        const C = MG.Campaign;
        if (C && C.active && C.stage !== 'OFF') {
          const drawBlip = (wx, wy, col, rad, ring) => {
            let rx = (wx - ox) * sc, ry = (wy - oy) * sc;
            if (rx < 4 || rx > sz - 4 || ry < 4 || ry > sz - 4) {
              const dx = wx - m.x, dy = wy - m.y;
              const k = (mid - 5) / Math.max(1, Math.abs(dx), Math.abs(dy));
              rx = mid + dx * k; ry = mid + dy * k;
            }
            ctx.fillStyle = col;
            ctx.beginPath(); ctx.arc(rx, ry, rad, 0, Math.PI * 2); ctx.fill();
            if (ring) { ctx.strokeStyle = '#120e2a'; ctx.lineWidth = 1.2; ctx.stroke(); }
          };
          if (C.stage === 'FROZEN_HOOK' || C.stage === 'CAMP_WAITING') {
            const pulseR = 3.6 + Math.sin(performance.now() * 0.008) * 1.1;
            drawBlip(C.siteX, C.siteY, '#52ff9a', pulseR, true);
          }
          for (const tk of C.tanks) drawBlip(tk.x, tk.y, '#7bed9f', 2, false);
          for (const u of C.ufos) if (!u.gone) drawBlip(u.x, u.y, '#52ff9a', u.role === 'commander' ? 4.2 : 3.2, true);
          if (C.guardedLandmark && C.stage === 'WAVE_BATTLE') {
            drawBlip(C.guardedLandmark.x, C.guardedLandmark.y, '#62efff', 4.5, true);
          }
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
