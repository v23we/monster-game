// main.js — 游戏入口、主循环、相机旋转/缩放、全局快捷键
'use strict';
(function (MG) {
  const CFG = MG.CONFIG;
  let playing = false;
  let paused = false;
  let time = 0;
  let fps = 60;
  let seed = CFG.seed;
  let camVel = 0;
  let midDragX = null;
  let frameNo = 0;
  MG.DEBUG_INF_FIRE = false;
  MG.THEMES = [
    { id: 'day',    label: '晴空白天', bg: '#2d3550', shadow: 'rgba(30, 20, 70, 0.30)' },
    { id: 'sunset', label: '暖橙黄昏', bg: '#3b2438', shadow: 'rgba(48, 14, 42, 0.36)' },
    { id: 'night',  label: '霓虹夜景', bg: '#0c1024', shadow: 'rgba(4, 6, 18, 0.52)' },
    { id: 'snow',   label: '冬日雪景', bg: '#485a73', shadow: 'rgba(38, 54, 88, 0.24)' },
  ];
  MG.visualTheme = 'day';
  MG.setTheme = function (id) {
    const t = MG.THEMES.find((x) => x.id === id) || MG.THEMES[0];
    MG.visualTheme = t.id;
    MG.Render.theme.bg = t.bg;
    MG.Render.theme.shadow = t.shadow;
    if (MG.UI && MG.UI.syncTheme) MG.UI.syncTheme(t);
    return t;
  };
  MG.nextTheme = function () {
    const idx = MG.THEMES.findIndex((x) => x.id === MG.visualTheme);
    const t = MG.setTheme(MG.THEMES[(idx + 1) % MG.THEMES.length].id);
    const m = MG.World && MG.World.monster;
    if (m && playing) MG.Particles.popup(m.x, m.y, 58, `主题 · ${t.label}`, '#8ff6ff', false);
    return t;
  };

  function start() {
    if (playing) return;
    playing = true;
    MG.Audio.unlock();
    MG.UI.showHUD();
    // 开局咆哮登场反馈
    const m = MG.World.monster;
    m.spawnDone = true;
    m.roarT = 0.55;
    MG.Particles.add(MG.PT.RING, m.x, m.y, 0, 0, 0, 0, 0.45, 6, 'rgba(143,246,255,');
    MG.Particles.dustRing(m.x, m.y, 12, 22, 3);
    MG.Cam.addShake(1.8);
    MG.Audio.play('roar');
  }

  function rebuild(newSeed) {
    seed = newSeed;
    MG.World.gen(seed);
    MG.Render.clearCache();
    const m = MG.World.monster;
    m.spawnT = 0; m.spawnDone = false; // 新城市切片绽放登场（skill §3）
    MG.Cam.x = m.x; MG.Cam.y = m.y;
    MG.Particles.popup(m.x, m.y, 60, '新城市已生成!', '#8ff6ff', true);
  }

  function step(dt) {
    const In = MG.Input, W = MG.World, Cam = MG.Cam, m = W.monster;
    time += dt;
    frameNo++;

    // 开始界面支持回车/空格直接开玩
    if (!playing) {
      if (MG.Assets.ready && (In.hit('Enter') || In.hit('Space'))) start();
      Cam.angle = MG.wrap(Cam.angle + dt * 0.16);
      if (W.infinite) W.updateStreaming(Cam, m);
      rebuildDGrid();
      // 飞出的楼房中间层块、地面火环、地裂与连锁裂纹更新与清理
    const pruneList = (arr) => {
      if (!arr || !arr.length) return;
      let w = 0;
      for (let i = 0; i < arr.length; i++) {
        arr[i].update(dt);
        if (!arr[i].gone) arr[w++] = arr[i];
      }
      arr.length = w;
    };
    pruneList(W.slabs);
    pruneList(W.fireZones);
    pruneList(W.fissures);
    for (const c of W.cars) c.update(dt);
      for (let i = 0; i < W.peds.length; i++) if ((i & 1) === (frameNo & 1)) W.peds[i].update(dt * 2);
      m.update(dt, false);
      MG.Particles.update(dt);
      Cam.update(dt, m.x, m.y);
      return;
    }

    // 全局快捷键
    if (In.hit('KeyH')) MG.UI.toggleHelp();
    if (In.hit('Backquote')) MG.UI.toggleDebug();
    if (In.hit('KeyM')) {
      const muted = MG.Audio.toggleMute();
      MG.Particles.popup(m.x, m.y, 58, muted ? '已静音' : '音效开启', '#ffd34d', false);
    }
    if (In.hit('KeyI')) MG.DEBUG_INF_FIRE = !MG.DEBUG_INF_FIRE;
    if (In.hit('KeyT')) MG.nextTheme();
    if (In.hit('KeyN')) { rebuild(((seed * 1664525 + 1013904223) >>> 0) || 1); return; }
    if (In.hit('KeyP') || In.hit('Escape')) { paused = !paused; MG.Audio.setFire(false); }
    if (paused) return;

    // 暴击顿帧（Hitstop）：短暂定格画面增强爆发打击感
    if (MG.hitstop > 0) {
      MG.hitstop = Math.max(0, MG.hitstop - dt);
      Cam.update(dt * 0.18, Cam.x, Cam.y);
      return;
    }

    // 相机旋转：Q / E 平滑缓动 + 鼠标中键拖动
    let rotIn = 0;
    if (In.down('KeyQ')) rotIn -= 1;
    if (In.down('KeyE')) rotIn += 1;
    camVel += (rotIn * 1.9 - camVel) * Math.min(1, dt * 10);
    if (Math.abs(camVel) < 0.002 && rotIn === 0) camVel = 0;
    Cam.angle = MG.wrap(Cam.angle + camVel * dt);

    if (In.mouse.middle) {
      if (midDragX !== null) Cam.angle = MG.wrap(Cam.angle + (In.mouse.x - midDragX) * 0.008);
      midDragX = In.mouse.x;
    } else {
      midDragX = null;
    }
    if (In.wheel !== 0) MG.Render.setZoom(Cam.zoom - Math.sign(In.wheel));

    // 重建动态网格（车辆 + 行人）+ 分块流式加载/卸载
    if (W.infinite) W.updateStreaming(Cam, m);
    rebuildDGrid();

    // 实体更新（仅遍历当前已加载 Chunk，远离视野的行人降频更新以省 CPU）
    m.update(dt, true);
    if (W.infinite) {
      for (const ch of W.chunks.values()) {
        for (let i = 0; i < ch.buildings.length; i++) {
          const b = ch.buildings[i];
          if (b.burning > 0 || b.state === 'collapsing' || b.hitShake > 0 || b.burnTimer > 0 || b.fallingSegs || b.dropBounce > 0) b.update(dt);
        }
        for (let i = 0; i < ch.props.length; i++) {
          const p = ch.props[i];
          if (p.gone) continue;
          if (p.burning > 0 || p.gushing > 0 || p.kind === 'fountain' || (p.kind === 'tree' && Math.abs(p.x - Cam.x) < Cam.W && Math.abs(p.y - Cam.y) < Cam.H * 1.5)) {
            p.update(dt, time);
          }
        }
      }
    } else {
      for (const b of W.buildings) if (b.burning > 0 || b.state === 'collapsing' || b.hitShake > 0 || b.burnTimer > 0 || b.fallingSegs || b.dropBounce > 0) b.update(dt);
      for (const p of W.props) if (!p.gone) {
        if (p.burning > 0 || p.gushing > 0 || p.kind === 'fountain' || (p.kind === 'tree' && Math.abs(p.x - Cam.x) < Cam.W && Math.abs(p.y - Cam.y) < Cam.H * 1.5)) {
          p.update(dt, time);
        }
      }
    }
    // 飞出的楼房中间层块、地面火环、地裂与连锁裂纹更新与清理
    const pruneList = (arr) => {
      if (!arr || !arr.length) return;
      let w = 0;
      for (let i = 0; i < arr.length; i++) {
        arr[i].update(dt);
        if (!arr[i].gone) arr[w++] = arr[i];
      }
      arr.length = w;
    };
    pruneList(W.slabs);
    pruneList(W.fireZones);
    pruneList(W.fissures);
    for (const c of W.cars) c.update(dt);
    const farX = Cam.W * 0.85, farY = Cam.H * 1.1;
    for (let i = 0; i < W.peds.length; i++) {
      const p = W.peds[i];
      if (p.dead) continue;
      if (Math.abs(p.x - Cam.x) < farX && Math.abs(p.y - Cam.y) < farY) p.update(dt);
      else if ((i & 3) === (frameNo & 3)) p.update(dt * 4);
    }
    // 有限地图定期补行人（无限模式由 updateStreaming 泡泡池负责）
    if (!W.infinite && (frameNo & 127) === 0) {
      let alive = 0;
      for (const p of W.peds) if (!p.dead) alive++;
      if (alive < CFG.peds * 0.65) {
        for (let k = 0; k < 6; k++) W.spawnPed(W.rng);
      }
    }

    MG.Particles.update(dt);
    MG.Score.update(dt);

    // 相机跟随怪兽 + 轻微移动前瞻
    const leadX = m.x + m.vx * 0.32 + Math.cos(m.heading) * (m.firing ? 18 : 6);
    const leadY = m.y + m.vy * 0.32 + Math.sin(m.heading) * (m.firing ? 18 : 6);
    Cam.update(dt, leadX, leadY);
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
    MG.UI.init(start);

    // URL 参数支持（便于调试/自动化测试）：?autostart=1&seed=123&zoom=3
    const qs = new URLSearchParams(window.location.search);
    if (qs.has('seed')) seed = parseInt(qs.get('seed'), 10) || seed;
    if (qs.has('zoom')) MG.Render.setZoom(parseInt(qs.get('zoom'), 10) || CFG.zoom);
    if (qs.has('theme')) MG.setTheme(qs.get('theme'));

    MG.Assets.generate((p) => MG.UI.setProgress(p)).then(() => {
      MG.World.gen(seed);
      const m = MG.World.monster;
      MG.Cam.x = m.x; MG.Cam.y = m.y;
      MG.Cam.update(1, m.x, m.y);
      MG.UI.showReady();
      if (qs.get('autostart') === '1') start();

      let last = performance.now();
      const loop = (now) => {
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

  // 暴露调试钩子（仅用于开发者控制台检查）
  MG.start = start;
  MG.rebuild = rebuild;

  window.addEventListener('DOMContentLoaded', boot);
})(window.MG);
