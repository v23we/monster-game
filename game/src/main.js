// main.js — 游戏入口、主循环、180s 暴走模式/每日挑战/自由沙盒时间轴、压哨慢动作结算、相机与快捷键
'use strict';
(function (MG) {
  const CFG = MG.CONFIG;
  let playing = false;
  let paused = false;
  let time = 0;
  let fps = 60;
  let seed = CFG.seed;
  let worldSeed = null;
  let camVel = 0;
  let midDragX = null;
  let frameNo = 0;
  MG.DEBUG_INF_FIRE = false;

  // ================= 局内模式与 180s 三阶段时间轴状态 =================
  const Game = (MG.Game = {
    mode: 'overdrive',        // 'overdrive' | 'daily' | 'sandbox'
    timed: true,
    totalTime: 180,
    timeLeft: 180,
    stage: 1,                 // 1=预热(0~60s) 2=激战(60~165s) 3=终极暴走(最后15s)
    stageLabel: '阶段 I · 城市预热',
    warned25: false,
    warnBannerT: 0,
    overdriveTriggered: false,
    lastTickSec: 999,
    finishing: false,         // 0.0s 已锁定输入，处于 <=1.5s 的 0.42x 压哨慢动作物理收尾
    finishWait: 0,
    settled: false,           // 已锁定计分并弹出结算排行榜
    dailyDate: '',
  });

  MG.THEMES = [
    { id: 'day',    label: '晴空白天', bg: '#2d3550', shadow: 'rgba(30, 20, 70, 0.30)' },
    { id: 'sunset', label: '暖橙黄昏', bg: '#3b2438', shadow: 'rgba(48, 14, 42, 0.36)' },
    { id: 'night',  label: '霓虹夜景', bg: '#0c1024', shadow: 'rgba(4, 6, 18, 0.52)' },
    { id: 'snow',   label: '冬日雪景', bg: '#485a73', shadow: 'rgba(38, 54, 88, 0.24)' },
  ];
  MG.visualTheme = 'day';
  MG.setTheme = function (id) {
    if (MG.Sky && MG.Sky.active) {
      MG.Sky.applyPreset(id);
      return { id, label: MG.Sky.phaseLabel() };
    }
    const t = MG.THEMES.find((x) => x.id === id) || MG.THEMES[0];
    MG.visualTheme = t.id;
    MG.Render.theme.bg = t.bg;
    MG.Render.theme.shadow = t.shadow;
    if (MG.UI && MG.UI.syncTheme) MG.UI.syncTheme(t);
    return t;
  };
  MG.nextTheme = function () {
    if (MG.Sky && MG.Sky.active) return MG.Sky.cycleTimeMode(playing);
    const idx = MG.THEMES.findIndex((x) => x.id === MG.visualTheme);
    const t = MG.setTheme(MG.THEMES[(idx + 1) % MG.THEMES.length].id);
    const m = MG.World && MG.World.monster;
    if (m && playing) MG.Particles.popup(m.x, m.y, 58, `主题 · ${t.label}`, '#8ff6ff', false);
    return t;
  };

  function hasPendingDestruction(W) {
    if (W.slabs && W.slabs.length > 0) return true;
    if (W.infinite && W.chunks) {
      for (const ch of W.chunks.values()) {
        for (let i = 0; i < ch.buildings.length; i++) {
          if (ch.buildings[i].state === 'collapsing') return true;
        }
      }
    } else if (W.buildings) {
      for (let i = 0; i < W.buildings.length; i++) {
        if (W.buildings[i].state === 'collapsing') return true;
      }
    }
    return false;
  }

  function completeSettlement() {
    if (Game.settled) return;
    const m = MG.World && MG.World.monster;
    Game.finishing = false;
    Game.settled = true;
    MG.Score.scoreLocked = true;
    if (m) {
      m.inputLocked = true;
      m.deactivateOverdrive();
    }
    MG.Audio.setFire(false);
    const res = MG.Score.recordRun(Game.mode, seed);
    if (MG.UI && MG.UI.showSettlement) MG.UI.showSettlement(Game, seed, res);
  }

  function updateTimeline(realDt) {
    if (!Game.timed || Game.settled || MG.Campaign?.isFreezingMainTimer()) return;
    const W = MG.World, m = W && W.monster;
    const OD = MG.OVERDRIVE || {};
    const odDur = Math.max(1, OD.duration ?? 15);

    if (Game.warnBannerT > 0) Game.warnBannerT = Math.max(0, Game.warnBannerT - realDt);

    if (Game.finishing) {
      Game.finishWait += realDt;
      if (Game.finishWait >= 1.5 || (Game.finishWait >= 0.45 && !hasPendingDestruction(W))) {
        completeSettlement();
      }
      return;
    }

    Game.timeLeft = Math.max(0, Game.timeLeft - realDt);
    const elapsed = Game.totalTime - Game.timeLeft;

    if (Game.timeLeft <= odDur && OD.enabled !== false) {
      Game.stage = 3;
      Game.stageLabel = 'OVERDRIVE · 终极暴走';
    } else if (elapsed >= 60) {
      Game.stage = 2;
      Game.stageLabel = '阶段 II · 全面激战';
    } else {
      Game.stage = 1;
      Game.stageLabel = '阶段 I · 城市预热';
    }

    // 倒计时 25s（暴走前 10s）能量聚集预警，引导玩家提前贴近摩天楼/地标/油库群
    if (!Game.warned25 && OD.enabled !== false && Game.timeLeft <= odDur + 10.0 && Game.timeLeft > odDur + 0.15) {
      Game.warned25 = true;
      Game.warnBannerT = 3.8;
      MG.Audio.play('tick', 0.85, 0);
      if (m) MG.Particles.popup(m.x, m.y, 64, `OVERDRIVE 能量聚集 · 10s!`, '#ffd34d', true);
    }

    // 倒计时 15s 正式进入终极暴走！
    if (!Game.overdriveTriggered && OD.enabled !== false && Game.timeLeft <= odDur && Game.timeLeft > 0) {
      Game.overdriveTriggered = true;
      Game.warned25 = true;
      Game.warnBannerT = 0;
      if (m) m.activateOverdrive(false);
    }

    // 最后 5 秒逐秒心跳脉冲与递增滴答音效
    if (Game.timeLeft > 0 && Game.timeLeft <= 5.0) {
      const sec = Math.ceil(Game.timeLeft);
      if (sec >= 1 && sec <= 5 && sec < Game.lastTickSec) {
        Game.lastTickSec = sec;
        MG.Audio.play('tick', 1.0, (6 - sec) * 1.15);
        if (MG.UI && MG.UI.pulseTimer) MG.UI.pulseTimer(sec);
      }
    }

    // 0.0s 到点：立即锁死玩家输入，进入最长 1.5s 压哨慢动作窗口让倒塌中的高楼/爆炸飞块完成计分！
    if (Game.timeLeft <= 0) {
      Game.timeLeft = 0;
      Game.finishing = true;
      Game.finishWait = 0;
      MG.Campaign?.reset();
      if (m) m.inputLocked = true;
      MG.Audio.setFire(false);
      MG.Audio.play('finish', 1.0);
      MG.Cam.addShake(2.6);
      if (MG.Render) {
        MG.Render.flashColor = '#ffd86b';
        MG.Render.flashAlpha = 0.22;
      }
      if (m) MG.Particles.popup(m.x, m.y, 66, 'TIME UP!! 压哨结算…', '#ffe066', true);
    }
  }

  function startMode(mode, opts) {
    opts = opts || {};
    const targetMode = (mode === 'daily' || mode === 'sandbox' || mode === 'story' || mode === 'overdrive') ? mode : 'overdrive';
    paused = false;
    MG.hitstop = 0;
    if (MG.UI && MG.UI.hideSettlement) MG.UI.hideSettlement();

    let nextSeed = seed;
    if (targetMode === 'daily') {
      const di = MG.getDailyInfo();
      nextSeed = di.seed;
      Game.dailyDate = di.dateStr;
      MG.DEBUG_INF_FIRE = false; // 每日挑战禁用无限火作弊确保同种公平
    } else if (opts.seed !== undefined) {
      nextSeed = (opts.seed >>> 0) || CFG.seed;
      Game.dailyDate = '';
    } else if (playing || Game.settled || worldSeed === null) {
      if (!opts.keepWorld) {
        nextSeed = ((Date.now() ^ (seed * 1664525 + 1013904223)) >>> 0) || CFG.seed;
      }
      Game.dailyDate = '';
    }

    MG.Score.reset();
    if (!opts.keepWorld || worldSeed !== nextSeed) {
      seed = nextSeed;
      MG.World.gen(seed);
      worldSeed = seed;
      MG.Render.clearCache();
    }

    const OD = MG.OVERDRIVE || {};
    const tot = (opts.time && opts.time > 0) ? opts.time : (OD.totalTime || 180);
    const untimed = targetMode === 'sandbox' || targetMode === 'story';
    Game.mode = targetMode;
    Game.timed = !untimed;
    Game.totalTime = tot;
    Game.timeLeft = tot;
    Game.stage = 1;
    Game.stageLabel = targetMode === 'story' ? '剧情战役' : targetMode === 'sandbox' ? '自由沙盒' : '阶段 I · 城市预热';
    Game.warned25 = tot <= (OD.duration ?? 15) + 10;
    Game.warnBannerT = 0;
    Game.overdriveTriggered = false;
    Game.lastTickSec = 999;
    Game.finishing = false;
    Game.finishWait = 0;
    Game.settled = false;

    const m = MG.World.monster;
    m.deactivateOverdrive();
    m.inputLocked = false;
    m.fire = CFG.monster.fireMax;
    m.rage = 0;
    m.atomicT = 0; m.atomicBeam = null;
    m.stompCD = 0; m.tailCD = 0; m.punchCD = 0; m.roarCD = 0;
    m.storyBow = 0;
    m.spawnDone = true;
    m.roarT = targetMode === 'story' ? 0 : 0.55;
    MG.Cam.x = m.x; MG.Cam.y = m.y;

    if (MG.Campaign) MG.Campaign.setupForMode(targetMode);

    playing = true;
    MG.Audio.unlock();
    MG.UI.showHUD();
    if (targetMode === 'story') {
      MG.Particles.popup(m.x, m.y, 62, '前方广场发现巨型飞碟！靠近查看！', '#52ff9a', true);
    } else {
      MG.Particles.add(MG.PT.RING, m.x, m.y, 0, 0, 0, 0, 0.45, 6, 'rgba(143,246,255,');
      MG.Particles.dustRing(m.x, m.y, 12, 22, 3);
      MG.Cam.addShake(1.8);
      MG.Audio.play('roar');
    }
    if (targetMode === 'daily') {
      MG.Particles.popup(m.x, m.y, 64, `每日挑战 · ${Game.dailyDate}`, '#8ff6ff', true);
    }
  }

  function start(mode, opts) {
    if (playing && !Game.settled && !mode) return;
    const firstBootKeep = !playing && !Game.settled && (!mode || mode === 'overdrive') && !(opts && opts.seed !== undefined);
    startMode(mode || Game.mode || 'overdrive', Object.assign({ keepWorld: firstBootKeep }, opts));
  }

  function rebuild(newSeed) {
    if (Game.mode === 'daily' && Game.timed && !Game.settled) {
      const m = MG.World && MG.World.monster;
      if (m) MG.Particles.popup(m.x, m.y, 58, '每日挑战固定种子不可换图', '#ffd34d', false);
      return;
    }
    seed = newSeed;
    MG.World.gen(seed);
    worldSeed = seed;
    MG.Render.clearCache();
    const m = MG.World.monster;
    m.spawnT = 0; m.spawnDone = false; // 新城市切片绽放登场（skill §3）
    MG.Cam.x = m.x; MG.Cam.y = m.y;
    if (MG.Campaign) MG.Campaign.setupForMode(Game.mode);
    MG.Particles.popup(m.x, m.y, 60, '新城市已生成!', '#8ff6ff', true);
  }

  function step(dt) {
    const In = MG.Input, W = MG.World, Cam = MG.Cam, m = W.monster;
    time += dt;
    frameNo++;

    const pruneList = (arr, stepDt) => {
      if (!arr || !arr.length) return;
      let w = 0;
      for (let i = 0; i < arr.length; i++) {
        arr[i].update(stepDt);
        if (!arr[i].gone) arr[w++] = arr[i];
      }
      arr.length = w;
    };

    // 开始界面支持回车/空格直接开玩主推【暴走模式 180s】
    if (!playing) {
      if (MG.Assets.ready && (In.hit('Enter') || In.hit('Space'))) start(Game.mode || 'overdrive');
      Cam.angle = MG.wrap(Cam.angle + dt * 0.16);
      if (W.infinite) W.updateStreaming(Cam, m);
      rebuildDGrid();
      pruneList(W.slabs, dt);
      pruneList(W.fireZones, dt);
      pruneList(W.fissures, dt);
      for (const c of W.cars) c.update(dt);
      for (let i = 0; i < W.peds.length; i++) if ((i & 1) === (frameNo & 1)) W.peds[i].update(dt * 2);
      if (MG.Sky && MG.Sky.active) MG.Sky.update(dt, false);
      m.update(dt, false);
      MG.Particles.update(dt);
      Cam.update(dt, m.x, m.y);
      return;
    }

    // 结算弹窗打开期间：回车快捷再来一局，背景城市保持缓慢余烟氛围
    if (Game.settled) {
      if (In.hit('Enter')) {
        startMode(Game.mode);
        return;
      }
      const ambDt = dt * 0.25;
      Cam.angle = MG.wrap(Cam.angle + dt * 0.08);
      if (W.infinite) W.updateStreaming(Cam, m);
      rebuildDGrid();
      pruneList(W.slabs, ambDt);
      pruneList(W.fireZones, ambDt);
      pruneList(W.fissures, ambDt);
      if (MG.Sky && MG.Sky.active) MG.Sky.update(ambDt, false);
      m.update(ambDt, true);
      MG.Particles.update(ambDt);
      Cam.update(dt * 0.5, m.x, m.y);
      return;
    }

    // 全局快捷键（每日挑战对局中锁定作弊热键 I / N）
    const isDaily = Game.mode === 'daily' && Game.timed;
    if (In.hit('KeyH')) MG.UI.toggleHelp();
    if (In.hit('Backquote') && !isDaily) MG.UI.toggleDebug();
    if (In.hit('KeyM')) {
      const muted = MG.Audio.toggleMute();
      MG.Particles.popup(m.x, m.y, 58, muted ? '已静音' : '音效开启', '#ffd34d', false);
    }
    if (In.hit('KeyI') && !isDaily) MG.DEBUG_INF_FIRE = !MG.DEBUG_INF_FIRE;
    if (In.hit('KeyT')) MG.nextTheme();
    if (In.hit('KeyY') && MG.Sky && MG.Sky.active) MG.Sky.cycleWeather(true);
    if (In.hit('KeyN') && !Game.finishing) {
      if (Game.timed && !isDaily) { startMode(Game.mode); return; }
      rebuild(((seed * 1664525 + 1013904223) >>> 0) || 1);
      return;
    }
    const campaign = MG.Campaign;
    const briefingEscape = !paused && campaign?.stage === 'BRIEFING_CHOICE' && In.hit('Escape');
    if (!Game.finishing && (In.hit('KeyP') || (In.hit('Escape') && !briefingEscape))) {
      paused = !paused;
      MG.Audio.setFire(false);
    }
    if (paused) return;
    const storyUsesE = !Game.finishing && campaign?.handleInput(In);

    // 真实时间倒计时（不受顿帧/压哨慢动作影响！）
    updateTimeline(dt);
    if (Game.settled) return;

    // 压哨慢镜头期间世界按 0.42x 推进，让已触发的连锁倒塌与爆炸飞层优雅落定
    const simDt = Game.finishing ? dt * 0.42 : dt;

    if (MG.Sky && MG.Sky.active) MG.Sky.update(simDt, true);

    // 暴击顿帧（Hitstop）：短暂定格画面增强爆发打击感（压哨结算期不再顿帧）
    if (!Game.finishing && MG.hitstop > 0) {
      MG.hitstop = Math.max(0, MG.hitstop - dt);
      Cam.update(dt * 0.18, Cam.x, Cam.y);
      return;
    }

    // 相机旋转：Q / E 平滑缓动 + 鼠标中键拖动
    let rotIn = 0;
    if (!Game.finishing) {
      if (In.down('KeyQ')) rotIn -= 1;
      if (In.down('KeyE') && !storyUsesE) rotIn += 1;
    }
    camVel += (rotIn * 1.9 - camVel) * Math.min(1, dt * 10);
    if (Math.abs(camVel) < 0.002 && rotIn === 0) camVel = 0;
    Cam.angle = MG.wrap(Cam.angle + camVel * dt);

    if (!Game.finishing && In.mouse.middle) {
      if (midDragX !== null) Cam.angle = MG.wrap(Cam.angle + (In.mouse.x - midDragX) * 0.008);
      midDragX = In.mouse.x;
    } else {
      midDragX = null;
    }
    if (!Game.finishing && In.wheel !== 0) MG.Render.setZoom(Cam.zoom - Math.sign(In.wheel));

    // 重建动态网格（车辆 + 行人）+ 分块流式加载/卸载
    if (W.infinite) W.updateStreaming(Cam, m);
    rebuildDGrid();

    // 实体更新（仅遍历当前已加载 Chunk，远离视野的行人降频更新以省 CPU）
    m.update(simDt, true);
    if (W.infinite) {
      for (const ch of W.chunks.values()) {
        for (let i = 0; i < ch.buildings.length; i++) {
          const b = ch.buildings[i];
          if (b.burning > 0 || b.state === 'collapsing' || b.hitShake > 0 || b.burnTimer > 0 || b.fallingSegs || b.dropBounce > 0) b.update(simDt);
        }
        for (let i = 0; i < ch.props.length; i++) {
          const p = ch.props[i];
          if (p.gone) continue;
          if (p.burning > 0 || p.gushing > 0 || p.kind === 'fountain' || (p.kind === 'tree' && Math.abs(p.x - Cam.x) < Cam.W && Math.abs(p.y - Cam.y) < Cam.H * 1.5)) {
            p.update(simDt, time);
          }
        }
      }
    } else {
      for (const b of W.buildings) if (b.burning > 0 || b.state === 'collapsing' || b.hitShake > 0 || b.burnTimer > 0 || b.fallingSegs || b.dropBounce > 0) b.update(simDt);
      for (const p of W.props) if (!p.gone) {
        if (p.burning > 0 || p.gushing > 0 || p.kind === 'fountain' || (p.kind === 'tree' && Math.abs(p.x - Cam.x) < Cam.W && Math.abs(p.y - Cam.y) < Cam.H * 1.5)) {
          p.update(simDt, time);
        }
      }
    }
    pruneList(W.slabs, simDt);
    pruneList(W.fireZones, simDt);
    pruneList(W.fissures, simDt);
    for (const c of W.cars) c.update(simDt);
    const farX = Cam.W * 0.85, farY = Cam.H * 1.1;
    for (let i = 0; i < W.peds.length; i++) {
      const p = W.peds[i];
      if (p.dead) continue;
      if (Math.abs(p.x - Cam.x) < farX && Math.abs(p.y - Cam.y) < farY) p.update(simDt);
      else if ((i & 3) === (frameNo & 3)) p.update(simDt * 4);
    }
    // 有限地图定期补行人（无限模式由 updateStreaming 泡泡池负责）
    if (!W.infinite && (frameNo & 127) === 0) {
      let alive = 0;
      for (const p of W.peds) if (!p.dead) alive++;
      if (alive < CFG.peds * 0.65) {
        for (let k = 0; k < 6; k++) W.spawnPed(W.rng);
      }
    }

    MG.Particles.update(simDt);
    MG.Score.update(simDt);
    if (MG.Campaign && MG.Campaign.active) MG.Campaign.update(simDt);

    // 相机跟随怪兽（剧情关键演出时平滑兼顾老长官/母舰镜头）
    const leadX = m.x + m.vx * 0.32 + Math.cos(m.heading) * (m.firing ? 18 : 6);
    const leadY = m.y + m.vy * 0.32 + Math.sin(m.heading) * (m.firing ? 18 : 6);
    const storyCam = (MG.Campaign && MG.Campaign.active) ? MG.Campaign.getCameraTarget() : null;
    Cam.update(dt, storyCam ? storyCam.x : leadX, storyCam ? storyCam.y : leadY);
  }

  function rebuildDGrid() {
    const W = MG.World, dg = W.dgrid, m = W.monster;
    if (W.infinite && m) dg.setOrigin(Math.floor(m.x) - 1024, Math.floor(m.y) - 1024);
    dg.clear();
    for (const c of W.cars) if (!c.gone) dg.insert(c, c.x - c.rad, c.y - c.rad, c.x + c.rad, c.y + c.rad);
    for (const p of W.peds) if (!p.dead) dg.insert(p, p.x - 2, p.y - 2, p.x + 2, p.y + 2);
  }

  function boot() {
    const canvas = document.getElementById('game');
    MG.Score.init();
    MG.Input.init(canvas);
    MG.Render.init(canvas);
    if (MG.Sky) MG.Sky.init();
    MG.StoryComms.mount(document.getElementById('hud'));
    MG.UI.init(startMode);

    // URL 参数支持（便于调试/自动化测试）：?autostart=1&mode=overdrive|daily|sandbox&time=16&seed=123&zoom=3&theme=sunset&weather=storm&hour=5.9
    const qs = new URLSearchParams(window.location.search);
    const qMode = qs.get('mode');
    if (qMode === 'daily' || qMode === 'sandbox' || qMode === 'story' || qMode === 'overdrive') Game.mode = qMode;
    if (Game.mode === 'daily') seed = MG.getDailyInfo().seed;
    else if (qs.has('seed')) seed = parseInt(qs.get('seed'), 10) || seed;
    const qTime = qs.has('time') ? parseFloat(qs.get('time')) : 0;
    if (qs.has('zoom')) MG.Render.setZoom(parseInt(qs.get('zoom'), 10) || CFG.zoom);
    if (qs.has('theme')) MG.setTheme(qs.get('theme'));
    if (qs.has('weather') && MG.Sky) MG.Sky.setWeather(qs.get('weather'), false);
    if (qs.has('hour') && MG.Sky) { MG.Sky.hour = parseFloat(qs.get('hour')) || 0; MG.Sky._recompute(); }

    MG.Assets.generate((p) => MG.UI.setProgress(p)).then(() => {
      MG.World.gen(seed);
      worldSeed = seed;
      const m = MG.World.monster;
      MG.Cam.x = m.x; MG.Cam.y = m.y;
      MG.Cam.update(1, m.x, m.y);
      MG.UI.showReady();
      if (qs.get('autostart') === '1') {
        startMode(Game.mode, { keepWorld: true, seed, time: qTime > 0 ? qTime : undefined });
      }

      let last = performance.now();
      // 切后台/长时间不操作时挂起主循环与音效，切回时重置时钟和按键状态防止积压卡死
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          MG.Audio.setFire(false);
          if (MG.Input && MG.Input.keys) {
            for (const k in MG.Input.keys) MG.Input.keys[k] = false;
            MG.Input.mouse.left = false; MG.Input.mouse.right = false; MG.Input.mouse.middle = false;
          }
        } else {
          last = performance.now();
        }
      });
      const loop = (now) => {
        if (document.hidden) {
          last = now;
          requestAnimationFrame(loop);
          return;
        }
        const raw = (now - last) / 1000;
        last = now;
        const dt = Math.min(0.05, Math.max(0.001, raw));
        fps += (1 / Math.max(0.001, raw) - fps) * 0.1;

        step(dt);
        MG.Render.frame();
        if (playing) MG.UI.update(dt, fps, seed);
        if (paused && playing) {
          const ctx = MG.Render.ctx;
          ctx.fillStyle = 'rgba(18,14,42,0.55)';
          ctx.fillRect(0, 0, MG.Cam.W, MG.Cam.H);
          ctx.fillStyle = '#ffd34d';
          ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('已暂停（按 P / ESC 继续）', MG.Cam.W / 2, MG.Cam.H / 2);
        }
        MG.Input.endFrame();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
  }

  // 暴露调试钩子（用于开发者控制台与自动化验证）
  MG.start = start;
  MG.startMode = startMode;
  MG.rebuild = rebuild;
  MG.step = step;
  MG.completeSettlement = completeSettlement;

  window.addEventListener('DOMContentLoaded', boot);
})(window.MG);
