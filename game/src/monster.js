// monster.js — 怪兽 GORO 控制、弹性动画物理(俯仰/摇摆/扭头/挤压拉伸/眨眼)、碰撞、端口喷火、跺脚、甩尾、咆哮
'use strict';
(function (MG) {
  const CFG = MG.CONFIG;
  const PT = MG.PT;

  // 嘴部端口（相对怪兽中心，匹配 Low-Poly 长方体大嘴前端 48×66×64）
  const MOUTH_FWD = 20.8;
  const MOUTH_Z = 35.8;

  // 实时可调动画参数（调试页滑杆直接绑定此处）
  MG.ANIM_TUNE = {
    pitchAmp: 1.0,    // 前倾/后仰幅度
    rollAmp: 1.0,     // 走路左右摇摆 & 转弯倾斜幅度
    twistAmp: 1.0,    // 头部预判转头 & 躯干扭转幅度
    squashAmp: 1.0,   // 呼吸/起跳/落地挤压拉伸幅度
    gaitSpeed: 1.0,   // 步频倍率
  };

  function smoothstep(a, b, x) {
    const t = MG.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  MG.monsterTwistAt = (z) => smoothstep(13, 42, z);

  // 简易阻尼弹簧步进
  function spring(val, vel, target, k, damp, dt) {
    const a = (target - val) * k - vel * damp;
    vel += a * dt;
    val += vel * dt;
    return [val, vel];
  }

  MG.Monster = class {
    constructor(x, y) {
      this.x = x; this.y = y; this.z = 0;
      this.vx = 0; this.vy = 0; this.vz = 0;
      this.heading = Math.PI * 0.5; // 默认朝向屏幕下方 (+y)
      this.omega = 0;               // 角速度 rad/s（端口速度继承）
      this.turn = this.heading - Math.PI / 2;
      this.rad = 30;
      this.colR = CFG.monster.radius;
      this.hgt = MG.MONSTER_SPEC.h;
      this.fire = CFG.monster.fireMax;
      this.fireDelay = 0;
      this.firing = false;
      this.fireAcc = 0;
      this.rage = 0;
      this.rageMax = 100;
      this.atomicT = 0;
      this.atomicDur = 6.0;
      this.atomicBeam = null;
      this.atomicHitAcc = 0;

      // 技能状态（支持终极暴走前后摇加速、命中确认取消后摇、预输入缓冲自动衔接）
      this.stompCD = 0; this.stomping = false; this.stompWind = 0; this.landT = 0; this.landDur = 0.2;
      this.tailCD = 0; this.tailT = 0; this.tailDur = 0.52; this.tailWind = 0.218; this.tailRec = 0.302;
      this.tailElapsed = 0; this.tailHit = false; this.tailBaseH = 0;
      this.punchT = 0; this.punchDur = 0.22; this.punchWind = 0.07; this.punchRec = 0.15;
      this.punchElapsed = 0; this.punchStep = 0; this.punchKind = 0;
      this.punchHit = false; this.punchComboT = 0; this.punchCD = 0; this.punchForceCrit = false;
      this.roarCD = 0; this.roarT = 0;
      this.ramShakeCD = 0;
      this.hitFlash = 0;
      this.sprinting = false;

      // OVERDRIVE 终极暴走状态、动作取消与输入缓冲
      this.overdrive = false;
      this.inputLocked = false;
      this.canCancel = false;
      this.bufAct = null;
      this.bufT = 0;
      this.lastSkill = null;
      this.skillChainT = 0;
      this.ghostAcc = 0;
      this.storyBow = 0; // 剧情演出：俯身低头倾听老长官讲话 (0..1)

      // 动画相位与眨眼
      this.gaitPhase = 0;   // 0..2π 行走步态连续相位
      this.idleTime = 0;    // 连续待机呼吸时间
      this.walkBlend = 0;   // 0=待机 1=行走
      this.lastStep = -1;
      this.blinkCD = MG.rr(2.4, 4.8);
      this.blinkT = 0;
      this.poseName = 'idle[0]';

      // 60fps 阻尼弹簧二次动画（pitch 前倾/后仰, roll 摇摆/侧倾, twist 上身扭转, squashY 垂直伸缩）
      this.pitch = 0; this.vPitch = 0;
      this.roll = 0; this.vRoll = 0;
      this.twist = 0; this.vTwist = 0;
      this.squashY = 1; this.vSquashY = 0;
      this.tremorX = 0; this.tremorY = 0;
      this.ramRecoil = 0;

      // 登场切片自下而上 bloom（仅重建城市/手动触发时播放）
      this.spawnT = 0.55;
      this.spawnDur = 0.55;
      this.spawnDone = true;
      this._drawn = false;
      this._bx = 0; this._by = 0;
      this.aimX = x; this.aimY = y + 60;
      // 调试页可选：原地锁定动作演示（null | 'idle' | 'walk' | 'sprint' | 'fire' | 'roar' | 'tail' | 'stomp'）
      this.demoAction = null;
    }

    // ---------- OVERDRIVE 激活 / 关闭 / 动作取消与连携判定 ----------
    isOverdrive() {
      return !!(this.overdrive && MG.OVERDRIVE && MG.OVERDRIVE.enabled);
    }
    activateOverdrive(silent) {
      const OD = MG.OVERDRIVE || {};
      this.overdrive = true;
      MG.overdriveActive = true;
      if (OD.resetCooldowns !== false) {
        this.punchCD = 0;
        this.stompCD = 0;
        this.tailCD = 0;
        this.roarCD = 0;
      }
      if (OD.infiniteFire !== false) {
        this.fire = CFG.monster.fireMax;
        this.fireDelay = 0;
      }
      if (!silent) {
        // 短暂非锁定咆哮演出（绝不剥夺玩家移动与出招控制！）
        this.roarT = 0.42;
        this.vSquashY += 2.6;
        this.vPitch -= 2.2;
        MG.Cam.addShake(3.2 * (OD.shakeMul || 1));
        if (MG.Render) {
          MG.Render.chromaT = 0.42;
          MG.Render.flashColor = '#ff7a33';
          MG.Render.flashAlpha = 0.24;
        }
        MG.Audio.play('overdrive', 1.0);
        MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.52, 8, 'rgba(255,115,50,');
        MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.36, 4, 'rgba(255,224,102,');
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2, sp = MG.rr(36, 98);
          MG.Particles.add(PT.SPARK, this.x, this.y, MG.rr(10, 42), Math.cos(a) * sp, Math.sin(a) * sp, MG.rr(22, 72), 0.45, 2, (i & 1) ? '#ffd34d' : '#ff5a2a');
        }
        MG.Particles.popup(this.x, this.y, 66, 'OVERDRIVE!! ×2.0', '#ffcf5c', true);
        MG.scareNearby(this.x, this.y, 320);
      }
    }
    deactivateOverdrive() {
      this.overdrive = false;
      MG.overdriveActive = false;
      this.canCancel = false;
      if (MG.Render && MG.Render.clearGhosts) MG.Render.clearGhosts();
    }
    _canCancelInto(nextAct) {
      const OD = MG.OVERDRIVE || {};
      if (!(this.isOverdrive() ? OD.animationCancel !== false : false)) return false;
      if (!this.canCancel) return false;
      // 关键帧尚未命中时 canCancel 为 false，确保绝不吞掉命中判定！
      if (this.stomping || this.stompWind > 0) return false;
      if (this.punchT > 0 && !this.punchHit) return false;
      if (this.tailT > 0 && !this.tailHit) return false;
      // 同招挥爪仍走自然极短后摇推进下一段，异招（如 挥爪→甩尾 / 甩尾→跺脚 / 跺脚→挥爪 / 跺脚→原子吐息）立即取消剩余后摇！
      if (nextAct === 'punch' && this.punchT > 0) return false;
      return true;
    }
    _cancelRecoveryFor(nextAct) {
      this.punchT = 0;
      this.tailT = 0;
      this.landT = 0;
      this.canCancel = false;
      // 多技能异招连续衔接奖励
      if (this.lastSkill && this.lastSkill !== nextAct && this.skillChainT > 0 && MG.Score) {
        MG.Score.add(80, null, this.x, this.y, 52, '连招衔接!', true);
      }
    }
    _noteSkillStart(act) {
      if (this.lastSkill && this.lastSkill !== act && this.skillChainT > 0 && this.isOverdrive() && MG.Score) {
        // 非取消路径但在紧凑窗口内连续切换不同技能也记入连携
        if (!MG.Score.countsLocked()) MG.Score.counts.chain++;
      }
      this.lastSkill = act;
      this.skillChainT = 1.25;
      this.canCancel = false;
    }
    queueBuffer(act) {
      const OD = MG.OVERDRIVE || {};
      if (OD.inputBuffer === false) return;
      this.bufAct = act;
      this.bufT = OD.bufferWindow || 0.18;
    }

    triggerPunch(forcedStep, forceCrit) {
      if (this.atomicT > 0) return false;
      const busy = this.punchT > 0 || this.stomping || this.stompWind > 0 || this.tailT > 0;
      if (busy) {
        if (this._canCancelInto('punch')) this._cancelRecoveryFor('punch');
        else return false;
      } else if (this.punchCD > 0) {
        return false;
      }
      const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
      const wMul = od ? (OD.windupMultiplier ?? 0.5) : 1;
      const rMul = od ? (OD.recoveryMultiplier ?? 0.25) : 1;
      const cdMul = od ? (OD.cooldownMultiplier ?? 0.2) : 1;
      const step = forcedStep !== undefined ? (forcedStep % 3) : (this.punchComboT > 0 ? this.punchStep : 0);
      this.punchKind = step; // 0=左挠, 1=右挠, 2=双爪重挠(高暴击!)
      this.punchStep = (step + 1) % 3;
      this.punchWind = (step === 2 ? 0.13 : 0.068) * wMul;
      this.punchRec = (step === 2 ? 0.21 : 0.152) * rMul;
      this.punchDur = Math.max(0.05, this.punchWind + this.punchRec);
      this.punchElapsed = 0;
      this.punchT = this.punchDur;
      this.punchCD = (step === 2 ? 0.36 : 0.22) * cdMul;
      this.punchComboT = 1.15;
      this.punchHit = false;
      this.punchForceCrit = !!forceCrit;
      this._noteSkillStart('punch');
      if (MG.Input.mouse.left && MG.Input.mouse.moved && !this.demoAction) {
        const adx = this.aimX - this.x, ady = this.aimY - this.y;
        if (adx * adx + ady * ady > 25) {
          const diff = MG.wrap(Math.atan2(ady, adx) - this.heading);
          const snapLim = od ? 1.55 : 1.05;
          this.heading = MG.wrap(this.heading + MG.clamp(diff, -snapLim, snapLim));
          this.turn = this.heading - Math.PI / 2;
        }
      }
      const lunge = (step === 2 ? 42 : 24) * (od ? 1.22 : 1);
      this.vx += Math.cos(this.heading) * lunge;
      this.vy += Math.sin(this.heading) * lunge;
      if (step === 2) { this.vSquashY += 2.2; this.vPitch -= 1.8; }
      else { this.vTwist += (step === 0 ? -4.2 : 4.2); }
      const slashDir = step === 0 ? 1 : step === 1 ? -1 : 0;
      const slashLife = (step === 2 ? 0.28 : 0.21) * (od ? 0.78 : 1);
      MG.Particles.add(PT.SLASH, this.x + Math.cos(this.heading) * 6, this.y + Math.sin(this.heading) * 6, step === 2 ? 22 : 26, this.heading, slashDir, step === 2 ? 32 : 27, slashLife, 3, od ? '#ff7a33' : (step === 2 ? '#ffd34d' : '#fff0a6'));
      MG.Audio.play('claw', step === 2 ? 1.0 : 0.82);
      return true;
    }
    _doPunchHit() {
      const W = MG.World, isSlam = this.punchKind === 2;
      const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
      const dmgMul = od ? (OD.damageMultiplier ?? 1.5) : 1;
      const shkMul = od ? (OD.shakeMul ?? 1.15) : 1;
      const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
      const rx = Math.sin(this.heading), ry = -Math.cos(this.heading);
      const sideOff = this.punchKind === 0 ? -5 : this.punchKind === 1 ? 5 : 0;
      const hx = this.x + fx * 24 + rx * sideOff;
      const hy = this.y + fy * 24 + ry * sideOff;
      const rad = isSlam ? 35 : 29;
      let hitAny = false;
      const stat = W.grid.query(hx - rad, hy - rad, hx + rad, hy + rad);
      for (const o of stat) {
        if (o.box) {
          if (o.state !== 'ok') continue;
          const d2 = MG.distToBox2(hx, hy, o.x, o.y, o.hx, o.hy);
          if (d2 > rad * rad) continue;
          hitAny = true;
          const baseCrit = isSlam ? 0.62 : 0.14;
          const bonus = (this.sprinting ? 0.18 : 0) + (od ? 0.12 : 0) + (o.burning > 0.2 || o.hp < o.maxHp * 0.45 ? 0.15 : 0);
          const crit = this.punchForceCrit || (!o.tpl.landmark && Math.random() < baseCrit + bonus) || (o.tpl.landmark && isSlam && o.hp < o.maxHp * 0.55 && Math.random() < 0.35);
          const dmg = (isSlam ? 86 : 48) * (this.sprinting ? 1.25 : 1) * dmgMul;
          o.damage(dmg, fx, fy, 'punch', { crit });
        } else if (!o.gone && Math.hypot(o.x - hx, o.y - hy) <= rad + o.rad) {
          hitAny = true;
          o.hit('punch', fx * 110, fy * 110);
        }
      }
      const dyn = W.dgrid.query(hx - rad, hy - rad, hx + rad, hy + rad);
      for (const o of dyn) {
        if (Math.hypot(o.x - hx, o.y - hy) > rad + (o.rad || 2)) continue;
        if (o.isCar) {
          if (o.gone) continue;
          if (o.state === 'flat') continue;
          hitAny = true;
          const pow = (isSlam ? 155 : 122) * (od ? 1.2 : 1);
          o.launch(fx * pow + rx * (this.punchKind === 0 ? 45 : this.punchKind === 1 ? -45 : 0), fy * pow + ry * (this.punchKind === 0 ? 45 : this.punchKind === 1 ? -45 : 0), isSlam ? 88 : 68, isSlam || od);
        } else if (!o.dead) {
          hitAny = true;
          o.kill('punch');
        }
      }
      for (let i = 0; i < (isSlam ? 12 : 7); i++) {
        const a = this.heading + MG.rr(-1.05, 1.05);
        MG.Particles.add(PT.SPARK, hx, hy, isSlam ? 16 : 24, Math.cos(a) * MG.rr(32, 78), Math.sin(a) * MG.rr(32, 78), MG.rr(10, 42), 0.28, isSlam ? 2 : 1, od ? '#ff944d' : (isSlam ? '#ffe066' : '#ffffff'));
      }
      if (isSlam) {
        MG.Particles.dustRing(hx, hy, 14, 34, 3.8);
        MG.Particles.add(PT.RING, hx, hy, 0, 0, 0, 0, 0.28, 5, 'rgba(255,216,110,');
        this.vSquashY -= 3.2; this.vPitch += 2.6;
      } else {
        this.vTwist += (this.punchKind === 0 ? 5.8 : -5.8);
        this.vPitch += 1.2;
      }
      MG.scareNearby(this.x, this.y, isSlam ? 190 : 155);
      if (MG.Campaign && MG.Campaign.onPlayerAttack) {
        if (MG.Campaign.onPlayerAttack('punch', hx, hy, rad + 6, (isSlam ? 95 : 58) * dmgMul, fx, fy)) hitAny = true;
      }
      if (hitAny) {
        this.canCancel = true; // 有效命中确认 → 立即解锁后摇取消窗口！
        MG.Audio.play('punch', isSlam ? 1.0 : 0.78);
        MG.Cam.addShake((isSlam ? 1.6 : 0.65) * shkMul);
        if (MG.addRage) MG.addRage(isSlam ? 3.5 : 1.5);
      }
    }
    triggerAtomic(ignoreFull) {
      if (this.atomicT > 0) return false;
      if (this.stomping || this.stompWind > 0) return false;
      if (!ignoreFull && this.rage < this.rageMax) return false;
      if ((this.punchT > 0 || this.tailT > 0 || this.landT > 0) && this._canCancelInto('atomic')) {
        this._cancelRecoveryFor('atomic');
      }
      this.rage = 0;
      this.atomicT = this.atomicDur;
      this.atomicHitAcc = 0;
      this.punchT = 0; this.tailT = 0; this.landT = 0;
      this._noteSkillStart('atomic');
      this.vPitch -= 2.2; this.vSquashY += 2.6;
      if (MG.triggerHitstop) MG.triggerHitstop(0.055, '#8ff6ff', 0.28);
      MG.Cam.addShake(3.6);
      MG.Audio.play('atomic');
      MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.65, 10, 'rgba(110,245,255,');
      MG.Particles.popup(this.x, this.y, 64, '原子吐息!!', '#8ff6ff', true);
      MG.scareNearby(this.x, this.y, 220);
      return true;
    }
    _updateAtomicBeam(dt, useMouse) {
      const port = this.mouthPose();
      let dirA = this.heading + this.twist * 0.45;
      if (useMouse) {
        const dx = this.aimX - port.x, dy = this.aimY - port.y;
        if (dx * dx + dy * dy > 36) {
          const rel = MG.clamp(MG.wrap(Math.atan2(dy, dx) - this.heading), -0.9, 0.9);
          dirA = this.heading + rel;
        }
      }
      const reach = 240;
      const fx = Math.cos(dirA), fy = Math.sin(dirA);
      const ex = port.x + fx * reach, ey = port.y + fy * reach;
      this.atomicBeam = { x0: port.x, y0: port.y, z0: port.z, x1: ex, y1: ey, fx, fy };

      // 沿光束喷涌电蓝火花、烟雾与地面灼痕
      if (Math.random() < dt * 65) {
        const u = MG.rr(0.08, 1.0);
        const sx = port.x + fx * reach * u, sy = port.y + fy * reach * u;
        const sz = port.z * (1 - u) + 3;
        MG.Particles.add(PT.SPARK, sx + MG.rr(-4, 4), sy + MG.rr(-4, 4), sz, MG.rr(-38, 38), MG.rr(-38, 38), MG.rr(18, 65), 0.35, MG.ri(1, 2), Math.random() < 0.4 ? '#ffffff' : '#7ef2ff');
        if (Math.random() < 0.28) MG.World.scorch(sx, sy, MG.rr(6, 10), 0.24);
      }
      if (Math.random() < dt * 20) {
        MG.Particles.smoke(ex, ey, 6, 1, 4.2);
      }
      // 柔和持续震屏
      MG.Cam.shake = Math.max(MG.Cam.shake, 0.65);

      // 每 0.06s 结算一次穿透扫射伤害（极省性能，秒穿整排摩天楼！）
      this.atomicHitAcc += dt;
      if (this.atomicHitAcc < 0.06) return;
      const stepDt = this.atomicHitAcc;
      this.atomicHitAcc = 0;
      const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
      const dmgMul = od ? (OD.damageMultiplier ?? 1.5) : 1;
      const W = MG.World, bw = od ? 17 : 14;
      const x0 = Math.min(port.x, ex) - 24, x1 = Math.max(port.x, ex) + 24;
      const y0 = Math.min(port.y, ey) - 24, y1 = Math.max(port.y, ey) + 24;
      const hitSeg = (px, py, r) => {
        const t = MG.clamp(((px - port.x) * fx + (py - port.y) * fy) / reach, 0, 1);
        return Math.hypot(px - (port.x + fx * reach * t), py - (port.y + fy * reach * t)) <= bw + r;
      };
      const stat = W.grid.query(x0, y0, x1, y1);
      for (const o of stat) {
        if (o.box) {
          if (o.state !== 'ok') continue;
          if (hitSeg(o.x, o.y, Math.max(o.hx, o.hy) * 0.78)) {
            o.damage(230 * dmgMul * stepDt, fx, fy, 'atomic');
            o.ignite(0.45);
          }
        } else if (!o.gone && hitSeg(o.x, o.y, o.rad)) {
          o.hit('boom', fx * 90, fy * 90);
        }
      }
      const dyn = W.dgrid.query(x0, y0, x1, y1);
      for (const o of dyn) {
        if (!hitSeg(o.x, o.y, o.rad || 2)) continue;
        if (o.isCar && !o.gone && o.state !== 'wreck') {
          if (o.state === 'flat') o.ignite();
          else o.launch(fx * 120 + MG.rr(-25, 25), fy * 120 + MG.rr(-25, 25), MG.rr(55, 90), true);
        } else if (!o.isCar && !o.dead) {
          o.ignite(0, port.x, port.y);
        }
      }
    }
    triggerStomp(ignoreCD) {
      if (this.atomicT > 0) return false;
      if (this.stomping || this.stompWind > 0) return false;
      const busy = this.punchT > 0 || this.tailT > 0 || this.landT > 0;
      if (busy) {
        if (this._canCancelInto('stomp')) this._cancelRecoveryFor('stomp');
        else if (this.tailT > 0) return false;
      }
      if (!ignoreCD && this.stompCD > 0) return false;
      const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
      const wMul = od ? (OD.windupMultiplier ?? 0.5) : 1;
      const rMul = od ? (OD.recoveryMultiplier ?? 0.25) : 1;
      const cdMul = od ? (OD.cooldownMultiplier ?? 0.2) : 1;
      this.punchT = 0;
      this.stompWind = Math.max(0.035, 0.11 * wMul); // 暴走模式前摇减半
      this.landDur = Math.max(0.04, 0.2 * rMul);     // 暴走模式落地后摇缩短 75%
      this.stompCD = CFG.monster.stompCD * cdMul;
      this._noteSkillStart('stomp');
      this.vSquashY -= 3.2;
      return true;
    }
    triggerTail(ignoreCD) {
      if (this.atomicT > 0) return false;
      if (this.stomping || this.stompWind > 0) return false;
      const busy = this.tailT > 0 || this.punchT > 0 || this.landT > 0;
      if (busy) {
        if (this.tailT <= 0 && this._canCancelInto('tail')) this._cancelRecoveryFor('tail');
        else if (this.tailT > 0 || this.punchT > 0) return false;
      }
      if (!ignoreCD && this.tailCD > 0) return false;
      const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
      const wMul = od ? (OD.windupMultiplier ?? 0.5) : 1;
      const rMul = od ? (OD.recoveryMultiplier ?? 0.25) : 1;
      const cdMul = od ? (OD.cooldownMultiplier ?? 0.2) : 1;
      this.tailWind = Math.max(0.06, 0.218 * wMul);
      this.tailRec = Math.max(0.055, 0.302 * rMul);
      this.tailDur = this.tailWind + this.tailRec;
      this.tailElapsed = 0;
      this.tailT = this.tailDur;
      this.tailHit = false;
      this.tailBaseH = this.heading;
      this.tailCD = CFG.monster.tailCD * cdMul;
      this._noteSkillStart('tail');
      MG.Audio.play('whoosh');
      return true;
    }
    triggerRoar(ignoreCD) {
      if (!ignoreCD && this.roarCD > 0) return false;
      const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
      const cdMul = od ? (OD.cooldownMultiplier ?? 0.2) : 1;
      this.roarT = od ? 0.52 : 0.85;
      this.roarCD = CFG.monster.roarCD * cdMul;
      this._noteSkillStart('roar');
      this.vSquashY += 2.2;
      this.vPitch -= 2.4;
      MG.Cam.addShake(2.8 * (od ? (OD.shakeMul ?? 1.15) : 1));
      MG.Audio.play('roar');
      MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.55, 8, od ? 'rgba(255,145,66,' : 'rgba(143,246,255,');
      MG.scareNearby(this.x, this.y, 340);
      const near = MG.World.dgrid.query(this.x - 180, this.y - 180, this.x + 180, this.y + 180);
      for (const o of near) if (o.isCar && o.state === 'drive') { o.curSpeed = 0; o.state = 'panic'; }
      MG.Particles.popup(this.x, this.y, 60, od ? 'OVERDRIVE ROAR!!' : 'ROAR!!', od ? '#ffcf5c' : '#8ff6ff', true);
      if (MG.Campaign && MG.Campaign.onPlayerAttack) {
        MG.Campaign.onPlayerAttack('roar', this.x, this.y, 170, 28, 0, 0);
      }
      return true;
    }
    triggerBlink() { this.blinkT = 0.14; this.blinkCD = MG.rr(2.8, 5.2); }
    triggerBloom() { this.spawnT = 0; this.spawnDone = false; }

    currentStrip() {
      const A = MG.Assets.monster;
      let st;
      if (this.stompWind > 0 || this.landT > 0) { this.poseName = 'stompLand'; st = A.stompLand; }
      else if (this.stomping) { this.poseName = 'stompJump'; st = A.stompJump; }
      else if (this.tailT > 0) {
        if (this.tailElapsed < this.tailWind * 0.55) { this.poseName = 'tailL(蓄力)'; st = A.tailL; }
        else { this.poseName = 'tailR(横扫)'; st = A.tailR; }
      }
      else if (this.punchT > 0) {
        if (this.punchKind === 0) { this.poseName = 'clawL(左挠)'; st = A.punchL; }
        else if (this.punchKind === 1) { this.poseName = 'clawR(右挠)'; st = A.punchR; }
        else { this.poseName = 'clawX(双爪挠)'; st = A.slam; }
      }
      else if (this.atomicT > 0) {
        const ph = ((this.gaitPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const wf = Math.floor((ph / (Math.PI * 2)) * 8) & 7;
        this.poseName = 'atomic(吐息)';
        st = this.walkBlend > 0.25 ? A.open[wf] : A.roar;
      }
      else if (this.roarT > 0 && !this.firing) { this.poseName = 'roar'; st = A.roar; }
      else {
        const ph = ((this.gaitPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const wf = Math.floor((ph / (Math.PI * 2)) * 8) & 7;
        if (this.firing) { this.poseName = `open[${wf}]`; st = A.open[wf]; }
        else if (this.walkBlend > 0.22) { this.poseName = `closed[${wf}]`; st = A.closed[wf]; }
        else if (this.blinkT > 0) { this.poseName = 'blink'; st = A.blink; }
        else {
          const idf = Math.floor((this.idleTime * 2.2) % 4) & 3;
          this.poseName = `idle[${idf}]`; st = A.idle[idf];
        }
      }
      if (MG.MonsterStyle) {
        MG.MonsterStyle.syncStripGeometry(st);
        MG.MonsterStyle.syncStripColors(st);
      }
      return st;
    }

    // 嘴部端口世界位姿（精确包含 pitch / roll / twist / squashY，确保喷火严丝合缝贴合口腔）
    mouthPose() {
      const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
      const rx = Math.sin(this.heading), ry = -Math.cos(this.heading); // 对应本地 +x
      const tw = this.twist * MG.monsterTwistAt(MOUTH_Z);
      const mh = this.heading + tw;
      const mfx = Math.cos(mh), mfy = Math.sin(mh);
      const bob = this.walkBlend > 0.22 ? Math.abs(Math.sin(this.gaitPhase)) * 2.2 : 0.45 + 0.45 * Math.sin(this.idleTime * 2.2 * Math.PI * 0.5);
      const fwd = MOUTH_FWD + (this.firing ? 1.8 : 0);
      const df = (MOUTH_Z - 4) * Math.sin(this.pitch);
      const dl = (MOUTH_Z - 4) * Math.sin(this.roll);
      return {
        x: this.x + mfx * fwd + fx * df + rx * dl,
        y: this.y + mfy * fwd + fy * df + ry * dl,
        z: this.z + (MOUTH_Z + bob) * this.squashY,
        vx: this.vx - mfy * fwd * (this.omega + this.vTwist * 0.85),
        vy: this.vy + mfx * fwd * (this.omega + this.vTwist * 0.85),
        fx: mfx, fy: mfy,
      };
    }

    update(dt, playing) {
      const M = CFG.monster, In = MG.Input, W = MG.World, Cam = MG.Cam, T = MG.ANIM_TUNE;
      this.idleTime += dt;

      // 登场切片绽放
      if (!this.spawnDone) {
        this.spawnT += dt;
        if (this.spawnT >= this.spawnDur) {
          this.spawnDone = true;
          this.vSquashY -= 2.4;
          MG.Particles.dustRing(this.x, this.y, 14, 24, 3.5);
          Cam.addShake(1.6);
        }
      }

      // 自然眨眼
      if (this.blinkT > 0) this.blinkT = Math.max(0, this.blinkT - dt);
      else {
        this.blinkCD -= dt;
        if (this.blinkCD <= 0) this.triggerBlink();
      }

      if (this.stompCD > 0) this.stompCD = Math.max(0, this.stompCD - dt);
      if (this.tailCD > 0) this.tailCD = Math.max(0, this.tailCD - dt);
      if (this.punchCD > 0) this.punchCD = Math.max(0, this.punchCD - dt);
      if (this.punchComboT > 0) this.punchComboT = Math.max(0, this.punchComboT - dt);
      if (this.ramShakeCD > 0) this.ramShakeCD = Math.max(0, this.ramShakeCD - dt);
      if (this.roarCD > 0) this.roarCD = Math.max(0, this.roarCD - dt);
      if (this.roarT > 0) this.roarT = Math.max(0, this.roarT - dt);
      if (this.landT > 0) {
        this.landT = Math.max(0, this.landT - dt);
        if (this.landT <= 0 && !this.punchT && !this.tailT) this.canCancel = false;
      }
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
      if (this.ramRecoil > 0) this.ramRecoil = Math.max(0, this.ramRecoil - dt * 5);
      if (this.skillChainT > 0) {
        this.skillChainT = Math.max(0, this.skillChainT - dt);
        if (this.skillChainT <= 0) this.lastSkill = null;
      }
      if (this.bufT > 0) {
        this.bufT = Math.max(0, this.bufT - dt);
        // 跺脚腾空期间保留空中预输入直到落地帧，确保“跺脚→挥爪 / 跺脚→原子吐息”空中按键落地必触发！
        if ((this.stomping || this.stompWind > 0) && this.bufAct) {
          this.bufT = Math.max(this.bufT, 0.08);
        } else if (this.bufT <= 0) {
          this.bufAct = null;
        }
      }

      // 开始界面待机呼吸
      if (!playing) {
        this.walkBlend += (0 - this.walkBlend) * Math.min(1, dt * 6);
        this.updateSprings(dt, 0, 0, false);
        this.turn = this.heading - Math.PI / 2;
        MG.Audio.setFire(false);
        return;
      }

      const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
      // animationSpeed 默认 2.0 已由 windup(×0.5)/recovery(×0.25) 精确表达（避免双重叠乘）；调试滑条偏离 2.0 时按比例微调动作时间轴
      const animScale = od ? MG.clamp((OD.animationSpeed ?? 2.0) / 2.0, 0.25, 3.0) : 1.0;
      const actDt = dt * animScale;
      const infFire = !!(MG.DEBUG_INF_FIRE || (od && OD.infiniteFire !== false));
      const locked = !!this.inputLocked;

      const prevH = this.heading;
      const up = Cam.upVec(), rt = Cam.rightVec();
      let ix = 0, iy = 0;
      if (!locked) {
        if (In.down('KeyW') || In.down('ArrowUp')) { ix += up.x; iy += up.y; }
        if (In.down('KeyS') || In.down('ArrowDown')) { ix -= up.x; iy -= up.y; }
        if (In.down('KeyD') || In.down('ArrowRight')) { ix += rt.x; iy += rt.y; }
        if (In.down('KeyA') || In.down('ArrowLeft')) { ix -= rt.x; iy -= rt.y; }
      } else {
        this.bufAct = null; this.bufT = 0;
      }
      const il = Math.hypot(ix, iy);
      if (il > 0) { ix /= il; iy /= il; if (this.demoAction) this.demoAction = null; }

      // 调试页原地动作循环演示
      const demo = locked ? null : this.demoAction;
      if (demo === 'stomp' && !this.stomping && this.stompWind <= 0 && this.landT <= 0) this.triggerStomp(true);
      if (demo === 'tail' && this.tailT <= 0) this.triggerTail(true);
      if (demo === 'roar' && this.roarT <= 0) this.triggerRoar(true);
      if (demo === 'punch' && this.punchT <= 0 && this.punchCD <= 0) this.triggerPunch();
      if (demo === 'atomic' && this.atomicT <= 0) this.triggerAtomic(true);

      this.sprinting = !locked && (((In.down('ShiftLeft') || In.down('ShiftRight')) && il > 0 && !this.stomping && this.atomicT <= 0) || demo === 'sprint');
      // 新键位：左键/J = 左右手三连拳，右键/K = 喷火，F/L = 甩尾，G/U = 超级原子吐息
      const hitPunch = !locked && (In.hit('Mouse0') || In.hit('KeyJ'));
      const holdPunch = !locked && (In.mouse.left || In.down('KeyJ')) && this.punchCD <= 0 && this.punchT <= 0;
      const wantPunch = this.atomicT <= 0 && (hitPunch || holdPunch);
      const wantFire = !locked && this.atomicT <= 0 && (((In.mouse.right || In.down('KeyK')) && (infFire || this.fire > 1) && this.tailT <= 0 && this.punchT <= 0) || demo === 'fire');

      // 鼠标世界瞄准点
      if (!locked && In.mouse.moved && In.mouse.x >= 0) {
        const mw = Cam.toWorld(In.mouse.x / Cam.zoom, In.mouse.y / Cam.zoom);
        this.aimX = mw.x; this.aimY = mw.y;
      }

      // 触发技能（若当前处于动作前摇/空中尚未进入可取消帧，自动写入预输入缓冲队列！）
      if (!locked) {
        if (In.hit('KeyG') || In.hit('KeyU')) {
          if (!this.triggerAtomic(false) && this.rage >= this.rageMax) this.queueBuffer('atomic');
        }
        if (wantPunch) {
          if (!this.triggerPunch() && hitPunch) this.queueBuffer('punch');
        }
        if (this.atomicT <= 0 && In.hit('Space')) {
          if (!this.triggerStomp(false)) this.queueBuffer('stomp');
        }
        if (this.atomicT <= 0 && (In.hit('KeyF') || In.hit('KeyL'))) {
          if (!this.triggerTail(false)) this.queueBuffer('tail');
        }
        if (this.atomicT <= 0 && In.hit('KeyR')) {
          if (!this.triggerRoar(false)) this.queueBuffer('roar');
        }
      }

      // 左右手三连挠：分段前摇(×0.5) → 保证不丢帧的命中帧 → 极短后摇(×0.25)
      if (this.punchT > 0) {
        this.punchElapsed += actDt;
        this.punchT = Math.max(0, this.punchDur - this.punchElapsed);
        if (!this.punchHit && this.punchElapsed >= this.punchWind) {
          this.punchHit = true;
          this._doPunchHit();
        }
        if (this.punchT <= 0 && !this.tailT && !this.landT) this.canCancel = false;
      }

      // 跺脚下蹲蓄力结束 → 弹跳升空（暴走模式下腾空节奏更凌厉）
      const airK = od ? 1.55 * Math.sqrt(animScale) : 1.0;
      if (this.stompWind > 0) {
        this.stompWind -= actDt;
        if (this.stompWind <= 0) {
          this.stompWind = 0;
          this.stomping = true;
          this.vz = 122 * (od ? 1.18 : 1.0);
          this.vSquashY += 4.2; // 起跳拉长
          MG.Particles.dustRing(this.x, this.y, 8, 16, 2.5);
          MG.Audio.play('jump');
        }
      }

      // 甩尾动画：非对称前摇拧身爆发 → 保证触发的横扫命中帧 → 极短缓冲后摇
      let aimDiff = 0;
      if (this.tailT > 0) {
        this.tailElapsed += actDt;
        this.tailT = Math.max(0, this.tailDur - this.tailElapsed);
        let spin;
        const backDur = this.tailWind * 0.52;
        if (this.tailElapsed < backDur) {
          const u = this.tailElapsed / Math.max(0.01, backDur);
          spin = -0.52 * Math.sin(u * Math.PI * 0.5); // 反向蓄力
        } else {
          const u = Math.min(1, (this.tailElapsed - backDur) / Math.max(0.02, this.tailDur - backDur));
          const ease = 1 - Math.pow(1 - u, 3);
          spin = -0.52 + (Math.PI * 2 + 0.52) * ease;
        }
        this.heading = MG.wrap(this.tailBaseH + spin);
        if (!this.tailHit && this.tailElapsed >= this.tailWind) {
          this.tailHit = true;
          const dmgMul = od ? (OD.damageMultiplier ?? 1.5) : 1;
          const shkMul = od ? (OD.shakeMul ?? 1.15) : 1;
          let hits = MG.blast(this.x, this.y, od ? 48 : 44, 110 * dmgMul, 'tail', od ? 140 : 122);
          if (MG.Campaign && MG.Campaign.onPlayerAttack) {
            if (MG.Campaign.onPlayerAttack('tail', this.x, this.y, od ? 56 : 50, 115 * dmgMul, 0, 0)) hits++;
          }
          if (hits > 0) this.canCancel = true; // 有效命中确认 → 立即解锁甩尾后摇取消！
          if (MG.spawnGroundFireRing) MG.spawnGroundFireRing(this.x, this.y, 13, od ? 48 : 44, 5.2);
          MG.Particles.dustRing(this.x, this.y, 18, 38, 3.5);
          MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.34, 6, 'rgba(255,135,55,');
          MG.scareNearby(this.x, this.y, 210);
          Cam.addShake(2.4 * shkMul);
        }
        if (this.tailT <= 0 && !this.punchT && !this.landT) this.canCancel = false;
      } else {
        // 转向 + 计算头部提前转向差值 aimDiff（暴走模式转身速度 ×1.5）
        let targetH = null;
        if (!locked && (wantFire && In.mouse.right || this.atomicT > 0) && In.mouse.moved && !demo) {
          const adx = this.aimX - this.x, ady = this.aimY - this.y;
          if (adx * adx + ady * ady > 25) targetH = Math.atan2(ady, adx);
        } else if (il > 0) {
          targetH = Math.atan2(iy, ix);
        }
        const rotMul = od ? (OD.rotationSpeed ?? 1.5) : 1;
        if (targetH !== null) {
          const diff = MG.wrap(targetH - this.heading);
          aimDiff = diff;
          const rate = (wantFire ? M.turnRate * 2.2 : this.sprinting ? M.turnRate * 1.3 : M.turnRate) * rotMul;
          const step = rate * dt;
          this.heading = Math.abs(diff) <= step ? targetH : MG.wrap(this.heading + Math.sign(diff) * step);
        } else if (!locked && In.mouse.moved && !demo && !this.roarT) {
          // 站立待机时头部轻微追踪鼠标（±20°），活灵活现！
          const adx = this.aimX - this.x, ady = this.aimY - this.y;
          if (adx * adx + ady * ady > 160) aimDiff = MG.clamp(MG.wrap(Math.atan2(ady, adx) - this.heading), -0.35, 0.35) * 0.7;
        }
      }

      this.omega = dt > 1e-4 ? MG.wrap(this.heading - prevH) / dt : 0;
      this.turn = this.heading - Math.PI / 2;

      // 水平移动（暴走模式移动速度 ×1.5 + 奔跑喷火不减速，丝滑衔接！）
      const moveMul = od ? (OD.movementSpeed ?? 1.5) : 1;
      const fireSlow = wantFire ? (od ? 0.96 : 0.72) : 1;
      const slowMul = (this.stompWind > 0 || this.landT > 0.08) ? (od ? 0.55 : 0.25) : this.tailT > 0 ? (od ? 0.65 : 0.35) : this.punchT > 0 ? (od ? 0.78 : 0.52) : 1;
      const maxSpd = (this.sprinting ? M.sprint : M.speed) * moveMul * fireSlow * slowMul;
      const tx = ix * maxSpd, ty = iy * maxSpd;
      const accel = (il > 0 ? 9.5 : 12) * (od ? 1.45 : 1);
      this.vx += (tx - this.vx) * Math.min(1, dt * accel);
      this.vy += (ty - this.vy) * Math.min(1, dt * accel);
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // 边界限制（仅有限地图/调试沙盒；无限分块模式自由漫游）
      if (!W.infinite) {
        const pad = 16;
        this.x = MG.clamp(this.x, pad, W.size - pad);
        this.y = MG.clamp(this.y, pad, W.size - pad);
      }

      // 跺脚跳跃重力与重磅落地挤压
      if (this.stomping) {
        this.vz -= 355 * airK * dt;
        this.z += this.vz * airK * dt;
        if (this.z <= 0) {
          this.z = 0; this.vz = 0; this.stomping = false;
          this.landT = this.landDur || 0.2;
          this.canCancel = true; // 跺脚落地命中瞬间 → 立即允许取消落地后摇接挥爪/甩尾/吐息！
          this.squashY = 0.74; this.vSquashY = -0.8; // 重压回弹
          this.vPitch += 2.6;
          const dmgMul = od ? (OD.damageMultiplier ?? 1.5) : 1;
          const shkMul = od ? (OD.shakeMul ?? 1.15) : 1;
          MG.blast(this.x, this.y, od ? 62 : 56, 145 * dmgMul, 'stomp', od ? 132 : 115);
          if (MG.Campaign && MG.Campaign.onPlayerAttack) {
            MG.Campaign.onPlayerAttack('stomp', this.x, this.y, od ? 70 : 62, 130 * dmgMul, 0, 0);
          }
          const inWater = !!(W.isWater && W.isWater(this.x, this.y));
          if (inWater) {
            for (let i = 0; i < 34; i++) {
              const a = (i / 34) * Math.PI * 2 + MG.rr(-0.2, 0.2);
              const sp = MG.rr(18, 62);
              MG.Particles.add(PT.WATER, this.x + Math.cos(a) * 5, this.y + Math.sin(a) * 5, 2, Math.cos(a) * sp, Math.sin(a) * sp, MG.rr(38, 86), MG.rr(0.45, 0.85), MG.ri(2, 3));
            }
            MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.48, 8, 'rgba(140,224,255,');
          } else {
            MG.World.crater(this.x, this.y, od ? 18 : 16);
            if (MG.spawnStompFissure) MG.spawnStompFissure(this.x, this.y);
            MG.Particles.dustRing(this.x, this.y, 26, 52, 5);
            MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.42, 8, od ? 'rgba(255,130,55,' : 'rgba(255,211,77,');
          }
          Cam.addShake(5.5 * shkMul);
          MG.Audio.play('stomp');
          MG.scareNearby(this.x, this.y, 240);
        }
      }

      // 消费预输入缓冲队列（命中确认解锁后摇取消窗口，或上一段动作刚结束的同一帧立即零延迟衔接！）
      if (!locked && this.bufAct && this.bufT > 0) {
        let fired = false;
        if (this.bufAct === 'atomic') fired = this.triggerAtomic(false);
        else if (this.bufAct === 'stomp') fired = this.triggerStomp(false);
        else if (this.bufAct === 'tail') fired = this.triggerTail(false);
        else if (this.bufAct === 'punch') fired = this.triggerPunch();
        else if (this.bufAct === 'roar') fired = this.triggerRoar(false);
        if (fired) {
          this.bufAct = null;
          this.bufT = 0;
        }
      }

      // 步态相位（支持调试页原地 walk / sprint 演示）
      const realSpd = Math.hypot(this.vx, this.vy);
      const animSpd = demo === 'walk' ? M.speed : demo === 'sprint' ? M.sprint : realSpd;
      const isWalking = animSpd > 3.5 && !this.stomping && this.stompWind <= 0 && this.tailT <= 0;
      this.walkBlend += ((isWalking ? 1 : 0) - this.walkBlend) * Math.min(1, dt * 11);
      if (isWalking) {
        this.gaitPhase += dt * (4.6 + animSpd * 0.088) * T.gaitSpeed * (od ? 1.15 * animScale : 1);
        // 双脚落地时刻触发脚步尘土、微震屏与弹簧下沉（每半周 π 一次）
        const stepIdx = Math.floor((this.gaitPhase + Math.PI * 0.5) / Math.PI);
        if (stepIdx !== this.lastStep) {
          this.lastStep = stepIdx;
          const side = (stepIdx & 1) ? 1 : -1;
          const lx = this.x + Math.sin(this.heading) * 7 * side;
          const ly = this.y - Math.cos(this.heading) * 7 * side;
          this.vSquashY -= (this.sprinting || od) ? 1.65 : 0.85;
          if (W.isWater && W.isWater(lx, ly)) {
            const cnt = (this.sprinting || od) ? 12 : 7;
            for (let i = 0; i < cnt; i++) {
              const a = Math.random() * Math.PI * 2;
              const sp = MG.rr(8, this.sprinting ? 28 : 18);
              MG.Particles.add(PT.WATER, lx, ly, 1, Math.cos(a) * sp, Math.sin(a) * sp, MG.rr(22, this.sprinting ? 48 : 34), MG.rr(0.32, 0.58), MG.ri(1, 2));
            }
            MG.Particles.add(PT.RING, lx, ly, 0, 0, 0, 0, 0.28, 3, 'rgba(140,224,255,');
          } else {
            const heavy = this.sprinting || od;
            MG.Particles.dustRing(lx, ly, heavy ? (od ? 8 : 6) : 3, heavy ? (od ? 17 : 14) : 8, heavy ? 3.1 : 2);
          }
          Cam.addShake((this.sprinting ? 0.14 : 0.04) * (od ? (OD.shakeMul ?? 1.15) * 1.35 : 1));
          MG.Audio.play('step', (this.sprinting || od) ? 0.68 : 0.38);
        }
        // 冲刺涉水时持续飞溅细碎水花
        if (this.sprinting && W.isWater && W.isWater(this.x, this.y) && Math.random() < dt * 28) {
          const a = Math.random() * Math.PI * 2;
          MG.Particles.add(PT.WATER, this.x + MG.rr(-6, 6), this.y + MG.rr(-6, 6), 1, Math.cos(a) * MG.rr(10, 24), Math.sin(a) * MG.rr(10, 24), MG.rr(18, 38), 0.36, MG.ri(1, 2));
        }
      }

      // OVERDRIVE 怪兽身体过载能量电火花 + 高速残影采样
      if (od) {
        const pDen = OD.particleDensity ?? 1.0;
        if (pDen > 0 && Math.random() < dt * 26 * pDen) {
          const a = Math.random() * Math.PI * 2, rr = MG.rr(4, 15);
          MG.Particles.add(
            PT.SPARK,
            this.x + Math.cos(a) * rr, this.y + Math.sin(a) * rr, MG.rr(6, 44),
            Math.cos(a) * MG.rr(12, 36), Math.sin(a) * MG.rr(12, 36), MG.rr(24, 58),
            MG.rr(0.22, 0.38), MG.ri(1, 2), Math.random() < 0.45 ? '#ffd859' : '#ff5e2b'
          );
        }
        const fastMove = realSpd > 38 || this.punchT > 0 || this.tailT > 0 || this.stomping;
        if (fastMove && (OD.afterimageStrength ?? 0.65) > 0.02 && MG.Render && MG.Render.pushGhost) {
          this.ghostAcc += dt;
          if (this.ghostAcc >= 0.036) {
            this.ghostAcc = 0;
            MG.Render.pushGhost(this);
          }
        } else {
          this.ghostAcc = 0.02;
        }
      }

      // 身体碰撞
      this.collide(dt, realSpd);

      // 弹簧二次动画更新（pitch / roll / twist / squashY）
      this.updateSprings(dt, animSpd, aimDiff, wantFire);

      // 超级原子吐息光束 / 普通喷火（暴走模式下无限喷火、不耗能量；结算锁定时立即收火）
      if (locked) {
        this.atomicT = 0;
        this.atomicBeam = null;
        this.firing = false;
      } else if (this.atomicT > 0) {
        this.atomicT = Math.max(0, this.atomicT - dt);
        this.firing = true;
        this._updateAtomicBeam(dt, In.mouse.moved && !demo);
        if (this.atomicT <= 0) this.atomicBeam = null;
      } else if (wantFire) {
        this.atomicBeam = null;
        this.firing = true;
        if (infFire) this.fire = M.fireMax;
        else this.fire = Math.max(0, this.fire - M.fireDrain * dt);
        this.fireDelay = 0.7;
        this.emitFire(dt, In.mouse.right && In.mouse.moved && !demo);
      } else {
        this.atomicBeam = null;
        this.firing = false;
        if (infFire) this.fire = M.fireMax;
        else if (this.fireDelay > 0) this.fireDelay -= dt;
        else this.fire = Math.min(M.fireMax, this.fire + M.fireRegen * dt);
      }
      MG.Audio.setFire(this.firing);
    }

    updateSprings(dt, animSpd, aimDiff, firing) {
      const T = MG.ANIM_TUNE;
      const wb = this.walkBlend;
      const ph = this.gaitPhase;
      const spr = this.sprinting ? 1 : 0;

      // 目标前倾/后仰 pitch（弧度，正=前倾，负=后仰）
      let tPitch = Math.sin(this.idleTime * 2.1) * 0.025 * (1 - wb);
      tPitch += wb * (0.09 + spr * 0.14 + Math.cos(ph * 2) * (0.04 + spr * 0.03));
      if (firing) tPitch += 0.07 + Math.sin(this.idleTime * 34) * 0.025;
      if (this.roarT > 0 && !firing) tPitch = -0.22 - Math.sin(this.idleTime * 38) * 0.03;
      if (this.stompWind > 0) tPitch = 0.18;
      else if (this.stomping) tPitch = MG.clamp(-this.vz * 0.0018, -0.18, 0.2);
      else if (this.landT > 0) tPitch = 0.18 * (this.landT / 0.2);
      if (this.punchT > 0) {
        const p = 1 - this.punchT / this.punchDur;
        tPitch += this.punchKind === 2 ? (p < 0.35 ? -0.14 : 0.26) : 0.14;
      }
      tPitch -= this.ramRecoil * 0.14;
      if (this.storyBow > 0.01) {
        tPitch = MG.lerp(tPitch, 0.38, this.storyBow);
      }
      tPitch *= T.pitchAmp;

      // 目标左右摇摆/过弯侧倾 roll（弧度）
      let tRoll = Math.sin(this.idleTime * 1.45) * 0.022 * (1 - wb);
      tRoll += wb * Math.sin(ph) * (0.11 + spr * 0.05);
      tRoll += MG.clamp(-this.omega * 0.055, -0.16, 0.16);
      if (this.tailT > 0) {
        const p = 1 - this.tailT / this.tailDur;
        tRoll = p < 0.22 ? 0.18 : -0.16 * (1 - p);
      }
      tRoll *= T.rollAmp;

      // 目标上身/头部偏航扭转 twist（弧度：转头预判 + 走路肩胯反向扭动）
      let tTwist = MG.clamp(aimDiff * 0.45, -0.34, 0.34);
      tTwist += wb * Math.sin(ph) * (0.09 + spr * 0.05);
      tTwist += (1 - wb) * Math.sin(this.idleTime * 1.1) * 0.04;
      if (this.tailT > 0) {
        const p = 1 - this.tailT / this.tailDur;
        tTwist = p < 0.22 ? -0.32 : 0.28 * Math.sin(p * Math.PI);
      }
      if (this.punchT > 0 && this.punchKind < 2) {
        const p = 1 - this.punchT / this.punchDur;
        const dir = this.punchKind === 0 ? 1 : -1;
        tTwist += dir * (p < 0.28 ? -0.26 : 0.36 * (1 - (p - 0.28) * 0.7));
      }
      tTwist *= T.twistAmp;

      // 目标垂直挤压拉伸 squashY
      let tSq = 1 + (Math.sin(this.idleTime * 2.5) * 0.032) * (1 - wb);
      tSq += wb * Math.abs(Math.sin(ph)) * (0.04 + spr * 0.03);
      if (this.stompWind > 0) tSq = 0.82;
      else if (this.stomping) tSq = 1 + MG.clamp(Math.abs(this.vz) * 0.0012, 0.02, 0.15);
      else if (this.landT > 0) tSq = 1 - 0.18 * (this.landT / 0.2);
      else if (this.roarT > 0 && !firing) tSq = 1.09 + Math.sin(this.idleTime * 36) * 0.02;
      else if (firing) tSq = 0.98 + Math.sin(this.idleTime * 30) * 0.022;
      if (this.storyBow > 0.01) {
        tSq = MG.lerp(tSq, 0.78, this.storyBow);
      }
      tSq = 1 + (tSq - 1) * T.squashAmp;

      [this.pitch, this.vPitch] = spring(this.pitch, this.vPitch, tPitch, 140, 14, dt);
      [this.roll, this.vRoll] = spring(this.roll, this.vRoll, tRoll, 130, 13, dt);
      [this.twist, this.vTwist] = spring(this.twist, this.vTwist, tTwist, 150, 14, dt);
      [this.squashY, this.vSquashY] = spring(this.squashY, this.vSquashY, tSq, 190, 13, dt);
      this.squashY = MG.clamp(this.squashY, 0.68, 1.24);

      // 咆哮/喷火/原子吐息高频微震
      const vib = (this.atomicT > 0 ? 0.95 : 0) + (this.roarT > 0 ? 0.65 : 0) + (firing ? 0.35 : 0);
      this.tremorX = vib > 0 ? (Math.random() * 2 - 1) * vib : 0;
      this.tremorY = vib > 0 ? (Math.random() * 2 - 1) * vib * 0.6 : 0;
    }

    emitFire(dt, useMouse) {
      const port = this.mouthPose();
      let dirA = this.heading + this.twist * 0.5;
      let aimDist = 78;
      if (useMouse) {
        const dx = this.aimX - port.x, dy = this.aimY - port.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          const rel = MG.clamp(MG.wrap(Math.atan2(dy, dx) - this.heading), -0.95, 0.95);
          dirA = this.heading + rel;
          aimDist = MG.clamp(d, 36, 125);
        }
      }
      const od = this.isOverdrive();
      const speed = od ? 172 : 135;
      const flight = MG.clamp(aimDist / speed, 0.26, 0.85);
      const targetZ = (MG.Campaign && MG.Campaign.aimFireZ) ? MG.Campaign.aimFireZ(port, dirA, aimDist) : 4;
      const baseVz = (targetZ - port.z) / flight;
      this.fireAcc += dt * (od ? 185 : 135);
      while (this.fireAcc >= 1) {
        this.fireAcc -= 1;
        const spread = MG.rr(od ? -0.24 : -0.21, od ? 0.24 : 0.21);
        const a = dirA + spread;
        const s = speed * MG.rr(0.84, 1.16);
        const vz = baseVz + MG.rr(-22, 26);
        MG.Particles.add(
          PT.FIRE,
          port.x + MG.rr(-1.4, 1.4), port.y + MG.rr(-1.4, 1.4), port.z + MG.rr(-1.4, 1.4),
          port.vx + Math.cos(a) * s, port.vy + Math.sin(a) * s, vz,
          MG.rr(0.55, 0.92), MG.rr(od ? 2.6 : 2.2, od ? 4.4 : 3.8)
        );
      }
    }

    collide(dt, spd) {
      const W = MG.World, r = this.colR;
      const near = W.grid.query(this.x - r - 4, this.y - r - 4, this.x + r + 4, this.y + r + 4);
      for (const o of near) {
        if (o.box) {
          if (o.state !== 'ok') continue;
          const cx = MG.clamp(this.x, o.x - o.hx, o.x + o.hx);
          const cy = MG.clamp(this.y, o.y - o.hy, o.y + o.hy);
          const dx = this.x - cx, dy = this.y - cy, d2 = dx * dx + dy * dy;
          if (d2 >= r * r) continue;
          let nx = 0, ny = 0, pen = 0;
          if (d2 > 1e-4) { const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; pen = r - d; }
          else {
            const ox = o.hx - Math.abs(this.x - o.x), oy = o.hy - Math.abs(this.y - o.y);
            if (ox < oy) { nx = this.x < o.x ? -1 : 1; pen = ox + r; } else { ny = this.y < o.y ? -1 : 1; pen = oy + r; }
          }
          this.x += nx * pen; this.y += ny * pen;
          const into = Math.max(0, -(this.vx * nx + this.vy * ny));
          const OD = MG.OVERDRIVE || {}, od = this.isOverdrive();
          const dmgMul = od ? (OD.damageMultiplier ?? 1.5) : 1;
          const mult = (this.sprinting ? 3.0 : 1.0) * dmgMul;
          const dmg = (18 + Math.max(into, spd * 0.5) * 1.4) * mult * dt;
          o.damage(dmg, -nx, -ny, 'ram');
          if (this.sprinting && into > 18) {
            // 冲撞 → 甩尾 / 挥爪 连携识别窗口
            this.lastSkill = 'ram';
            this.skillChainT = 0.9;
            this.ramRecoil = Math.min(1, this.ramRecoil + dt * 8);
            this.vSquashY -= dt * 10;
            if (this.ramShakeCD <= 0) {
              this.ramShakeCD = 0.18;
              MG.Cam.addShake(0.11 * (od ? (OD.shakeMul ?? 1.15) : 1));
            }
            if (Math.random() < dt * 9) MG.Audio.play('crack');
          }
        } else if (!o.gone) {
          const dx = o.x - this.x, dy = o.y - this.y, d = Math.hypot(dx, dy);
          if (d < r + o.rad) o.hit('ram', this.vx * 1.5, this.vy * 1.5);
        }
      }
      if (this.z > 10) return;
      const dyn = W.dgrid.query(this.x - r - 8, this.y - r - 8, this.x + r + 8, this.y + r + 8);
      for (const o of dyn) {
        const dx = o.x - this.x, dy = o.y - this.y, d = Math.hypot(dx, dy);
        if (o.isCar) {
          // 走路/冲刺直接踩到车：压扁成铁饼贴地（不踢飞！踢飞留给左右拳/甩尾/爆炸）
          if (!o.gone && o.state !== 'fly' && o.state !== 'flat' && o.state !== 'wreck' && d < r + o.rad * 0.78) {
            o.flatten();
            this.vSquashY -= 0.34;
            MG.Cam.shake = Math.min(MG.Cam.shake + 0.14, Math.max(MG.Cam.shake, 0.32));
          }
        } else if (!o.dead && d < r + 2) {
          o.kill('stomp');
        }
      }
    }

    shadow(ctx) {
      const s = Math.max(0.55, 1 - this.z / 120) * (1 + (1 - this.squashY) * 0.45);
      const rx = 14.5 * s, ry = 16.5 * s;
      const sx = this.x + 4 + this.z * 0.25, sy = this.y + 5 + this.z * 0.3;
      ctx.moveTo(sx + rx, sy);
      ctx.ellipse(sx, sy, rx, ry, this.turn, 0, Math.PI * 2);
    }

    draw(ctx) {
      MG.Render.drawMonster(ctx, this);
    }
  };

  // 全局怒气累加钩子（连击 / 传染火 / 多米诺倒楼 / 油罐 / 地标自动充能）
  MG.addRage = function (amt) {
    const m = MG.World && MG.World.monster;
    if (!m || m.atomicT > 0 || amt <= 0) return;
    const wasReady = m.rage >= m.rageMax;
    m.rage = Math.min(m.rageMax, m.rage + amt);
    if (!wasReady && m.rage >= m.rageMax) {
      MG.Particles.popup(m.x, m.y, 64, '怒气满! 按 G 原子吐息', '#8ff6ff', true);
      MG.Audio.play('pop', 1.2);
    }
  };
})(window.MG);
