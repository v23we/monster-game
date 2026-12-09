// ufo_campaign.js — 大型荒诞长剧情《拯救市长大作战》序章 + 第一章可玩 Demo
// 流程：靠近查看简报，按 E 联系长官，确认接取后接通电台并参加联军战斗。
'use strict';
(function (MG) {
  const PT = MG.PT;
  const WAVE_ROLES = { 1: [
    ['abductor', 'destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer'],
    ['destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer', 'destroyer'],
    ['commander', 'destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer', 'abductor']
  ], 2: [
    ['destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer'],
    ['commander', 'destroyer', 'abductor', 'destroyer', 'abductor', 'destroyer', 'destroyer', 'abductor', 'destroyer']
  ] };

  function isOpenGround(x, y, margin) {
    const W = MG.World;
    if (W.isWater?.(x, y)) return false;
    return !W.grid.query(x - margin, y - margin, x + margin, y + margin).some((o) =>
      o.box && o.state === 'ok' && Math.abs(x - o.x) < o.hx + margin && Math.abs(y - o.y) < o.hy + margin);
  }

  // ================= 友军主战坦克（跟随巨兽、自动防空集火 UFO、免疫巨兽误伤） =================
  class AlliedTank {
    constructor(x, y, heading) {
      this.x = x; this.y = y; this.z = 0;
      this.vz = 0;
      this.heading = heading || 0;
      this.turn = this.heading - Math.PI / 2;
      this.tpl = MG.Assets.tank;
      this.rad = 14;
      this.hgt = 13;
      this.fireCD = MG.rr(0.4, 1.5);
      this.abductedBy = null; // 被某架吸人飞碟牵引吸起求救中！
      this.gone = false;
    }
    update(dt, camp) {
      const m = MG.World.monster;
      if (this.abductedBy) {
        if (this.abductedBy.gone || this.abductedBy.beamBroken) {
          // 获救落地！致敬《合金弹头》俘虏老头送 [R] 大箱子！
          this.abductedBy = null;
          this.vz = -45;
        } else {
          const u = this.abductedBy;
          this.x += (u.x - this.x) * Math.min(1, dt * 4);
          this.y += (u.y - this.y) * Math.min(1, dt * 4);
          this.z = Math.min(u.z - 8, this.z + dt * 9.5);
          this.heading = MG.wrap(this.heading + dt * 3.2);
          this.turn = this.heading - Math.PI / 2;
          return;
        }
      }
      if (this.z > 0 || this.vz !== 0) {
        this.vz -= 220 * dt;
        this.z += this.vz * dt;
        if (this.z <= 0) { this.z = 0; this.vz = 0; }
      }

      // 序章定格/对话期间原地戒备朝向中心
      if (camp.stage !== 'WAVE_BATTLE') {
        const th = Math.atan2(camp.siteY - this.y, camp.siteX - this.x);
        this.heading = th;
        this.turn = this.heading - Math.PI / 2;
        return;
      }

      // 战斗中围绕巨兽或守卫目标推进，自动向飞碟开火。
      let targetUfo = null, bestD = 260;
      for (const u of camp.ufos) {
        if (u.gone) continue;
        const d = Math.hypot(u.x - this.x, u.y - this.y);
        if (d < bestD) { bestD = d; targetUfo = u; }
      }

      const anchor = camp.chapter === 2 ? camp.guardedLandmark : m;
      const dm = anchor ? Math.hypot(anchor.x - this.x, anchor.y - this.y) : 0;
      let moveX = 0, moveY = 0;
      if (anchor && dm > 145) {
        moveX = (anchor.x - this.x) / dm;
        moveY = (anchor.y - this.y) / dm;
      } else if (targetUfo && bestD > 95) {
        moveX = (targetUfo.x - this.x) / bestD;
        moveY = (targetUfo.y - this.y) / bestD;
      } else if (anchor && dm < 34 && dm > 1) {
        moveX = (this.x - anchor.x) / dm;
        moveY = (this.y - anchor.y) / dm;
      }

      // 与其他友军坦克轻度排斥防重叠
      for (const ot of camp.tanks) {
        if (ot === this || ot.abductedBy) continue;
        const dx = this.x - ot.x, dy = this.y - ot.y, d = Math.hypot(dx, dy);
        if (d > 0.1 && d < 26) { moveX += (dx / d) * 0.9; moveY += (dy / d) * 0.9; }
      }

      const ml = Math.hypot(moveX, moveY);
      if (ml > 0.15) {
        const nx = this.x + (moveX / ml) * 28 * dt;
        const ny = this.y + (moveY / ml) * 28 * dt;
        if (isOpenGround(nx, ny, 8)) { this.x = nx; this.y = ny; }
        else if (isOpenGround(nx, this.y, 8)) this.x = nx;
        else if (isOpenGround(this.x, ny, 8)) this.y = ny;
      }

      const aimTarget = targetUfo || m;
      if (aimTarget) {
        const wantH = Math.atan2(aimTarget.y - this.y, aimTarget.x - this.x);
        const diff = MG.wrap(wantH - this.heading);
        this.heading = MG.wrap(this.heading + MG.clamp(diff, -3.5 * dt, 3.5 * dt));
        this.turn = this.heading - Math.PI / 2;
      }

      if (targetUfo && camp.stage === 'WAVE_BATTLE' && this.z <= 1) {
        this.fireCD -= dt;
        if (this.fireCD <= 0) {
          this.fireCD = MG.rr(1.45, 2.25);
          camp.fireTankShell(this, targetUfo);
        }
      }
    }
    shadow(ctx) {
      const rx = 8, ry = 10;
      const sx = this.x + 2 + this.z * 0.25, sy = this.y + 3 + this.z * 0.3;
      ctx.moveTo(sx + rx, sy);
      ctx.ellipse(sx, sy, rx, ry, this.turn, 0, Math.PI * 2);
    }
    draw(ctx) {
      const sy = this._sy - this.z * MG.CONFIG.spacing;
      MG.drawStack(ctx, this.tpl.strip, this._sx, sy, this.turn - MG.Cam.angle, 0, null);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.abductedBy) {
        ctx.fillStyle = '#120e2a'; ctx.fillRect(Math.round(this._sx - 18), Math.round(sy - 20), 36, 9);
        ctx.fillStyle = '#ffe066'; ctx.font = 'bold 8px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('救命啊!!', Math.round(this._sx), Math.round(sy - 13));
      }
    }
  }

  // ================= 剧情 NPC（老长官 / 被定格吸走的市长 / 联军步兵） =================
  class StoryActor {
    constructor(role, x, y, z) {
      this.role = role; // 'general' | 'mayor' | 'soldier'
      this.x = x; this.y = y; this.z = z || 0;
      this.heading = Math.PI * 0.5;
      this.turn = 0;
      this.frame = 0;
      this.anim = Math.random() * 6;
      this.rad = 8;
      this.hgt = role === 'general' ? 13 : role === 'mayor' ? 12 : 10;
      this.bubble = '';
      this.gone = false;
    }
    getStrip() {
      const A = MG.Assets;
      const arr = this.role === 'general' ? A.general : this.role === 'mayor' ? A.mayor : A.soldier;
      return arr[this.frame & 1];
    }
    shadow(ctx) {
      if (this.gone) return;
      const r = 2.4;
      ctx.moveTo(this.x + 1 + r, this.y + 1);
      ctx.arc(this.x + 1, this.y + 1, r, 0, Math.PI * 2);
    }
    draw(ctx) {
      if (this.gone) return;
      const sy = this._sy - this.z * MG.CONFIG.spacing;
      MG.drawStack(ctx, this.getStrip(), this._sx, sy, this.turn - MG.Cam.angle, 0, null);
      if (this.bubble) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.font = 'bold 9px "Microsoft YaHei", sans-serif';
        const tw = Math.ceil(ctx.measureText(this.bubble).width) + 10;
        const bx = Math.round(this._sx - tw * 0.5), by = Math.round(sy - this.hgt - 15);
        ctx.fillStyle = 'rgba(16, 22, 44, 0.92)';
        ctx.fillRect(bx, by, tw, 13);
        ctx.strokeStyle = '#5ceeff';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, 12);
        ctx.fillStyle = '#fffbe6';
        ctx.textAlign = 'center';
        ctx.fillText(this.bubble, Math.round(this._sx), by + 9.5);
        ctx.restore();
      }
    }
  }

  // ================= 外星火星章鱼小兵（致敬 Metal Slug Mars People，一脚踩爆绿粘液） =================
  class MarsAlien {
    constructor(x, y) {
      this.x = x; this.y = y; this.z = 24;
      this.vz = -18;
      this.heading = Math.random() * Math.PI * 2;
      this.turn = this.heading - Math.PI / 2;
      this.anim = Math.random() * 6;
      this.rad = 6;
      this.hgt = 10;
      this.gone = false;
    }
    update(dt, camp) {
      this.anim += dt * 7;
      if (this.z > 0) {
        this.vz -= 90 * dt;
        this.z = Math.max(0, this.z + this.vz * dt);
      }
      if (this.z > 0) return;
      const W = MG.World, m = W.monster;
      if (m && m.z < 10 && Math.hypot(m.x - this.x, m.y - this.y) < m.colR + 4) {
        this.squash('踩扁外星兵!');
        return;
      }
      this.attackCD = (this.attackCD ?? 0.75) - dt;
      if (this.attack) {
        const attack = this.attack, target = attack.target;
        this.heading = Math.atan2(attack.y - this.y, attack.x - this.x);
        this.turn = this.heading - Math.PI / 2;
        attack.time -= dt;
        if (attack.time > 0) return;
        this.attack = null;
        this.attackCD = MG.rr(1.6, 3.6);
        const hit = !target.dead && !target.gone &&
          Math.hypot(target.x - attack.x, target.y - attack.y) <= (attack.laser ? 13 : 16);
        if (attack.laser) MG.Audio.play('ufoLaser', 0.45);
        if (attack.laser) {
          camp.trace(this.x, this.y, 9, attack.x, attack.y, 6, '#ff4e82', 0.22);
        } else {
          const dx = attack.x - this.x, dy = attack.y - this.y;
          const bendX = this.x + dx * 0.6 - dy * 0.3, bendY = this.y + dy * 0.6 + dx * 0.3;
          camp.trace(this.x, this.y, 3, bendX, bendY, 9, '#8861cd', 0.16, 4);
          camp.trace(bendX, bendY, 9, attack.x, attack.y, 6, '#c4a3ff', 0.16, 3);
        }
        if (hit && target.role === 'soldier') {
          target.staggerT = attack.laser ? 2.4 : 1.5;
          target.x += Math.cos(this.heading) * 8;
          target.y += Math.sin(this.heading) * 8;
        } else if (hit) {
          if (attack.laser) target.ignite();
          else target.scare(this.x, this.y, 4);
        }
        return;
      }
      let target = null, best = 112;
      const findTarget = (humans) => {
        for (const human of humans) {
          if (human.isCar || human.dead || human.gone || human.fallingPit || human.abductedBy || human.staggerT > 0) continue;
          const d = Math.hypot(human.x - this.x, human.y - this.y);
          if (d < best) { target = human; best = d; }
        }
      };
      findTarget(camp.soldiers);
      if (!target) findTarget(W.dgrid.query(this.x - best, this.y - best, this.x + best, this.y + best));
      if (target) {
        this.heading = Math.atan2(target.y - this.y, target.x - this.x);
        if (this.attackCD <= 0 && best < 89) {
          const laser = best > 24;
          this.attack = { target, x: target.x, y: target.y, laser, time: laser ? 0.42 : 0.19 };
        } else if (best > 14) {
          const x = this.x + Math.cos(this.heading) * 34 * dt, y = this.y + Math.sin(this.heading) * 34 * dt;
          if (!W.isWater?.(x, y)) { this.x = x; this.y = y; }
        }
      }
      this.turn = this.heading - Math.PI / 2;
    }
    squash(lbl) {
      if (this.gone) return;
      this.gone = true;
      MG.Campaign.stats.aliens++;
      MG.Audio.play('alienPop', 1.0);
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2, sp = MG.rr(16, 56);
        MG.Particles.add(PT.SPARK, this.x, this.y, 4, Math.cos(a) * sp, Math.sin(a) * sp, MG.rr(18, 52), 0.38, 2, (i & 1) ? '#59ff7a' : '#d4ff6e');
      }
      MG.Score.add(65, 'ped', this.x, this.y, 12, lbl || '噗叽!', false);
      if (MG.addRage) MG.addRage(4);
    }
    shadow(ctx) {
      const r = 2.5;
      ctx.moveTo(this.x + 1 + r, this.y + 1);
      ctx.arc(this.x + 1, this.y + 1, r, 0, Math.PI * 2);
    }
    draw(ctx) {
      const f = this.attack ? 1 : (Math.floor(this.anim) & 1);
      const sy = this._sy - this.z * MG.CONFIG.spacing;
      MG.drawStack(ctx, MG.Assets.marsAlien[f], this._sx, sy, this.turn - MG.Cam.angle, 0, null);
    }
  }

  // ================= 合金弹头风 [R] / [F] 补给箱 =================
  class SupplyCrate {
    constructor(x, y, kind) {
      this.x = x; this.y = y; this.z = 22;
      this.vz = 15;
      this.kind = kind || 'rage'; // 'rage' | 'fire'
      this.tpl = MG.Assets.crates[this.kind];
      this.age = 0;
      this.rad = 8;
      this.hgt = 9;
      this.gone = false;
    }
    update(dt) {
      this.age += dt;
      if (this.age > 24) { this.gone = true; return; }
      if (this.z > 0 || this.vz > 0) {
        this.vz -= 160 * dt;
        this.z = Math.max(0, this.z + this.vz * dt);
        if (this.z === 0) this.vz = 0;
      }
      const m = MG.World.monster;
      if (m && Math.hypot(m.x - this.x, m.y - this.y) < m.colR + 9 && m.z < 16) {
        this.gone = true;
        MG.Audio.play('thankYou', 1.0);
        if (this.kind === 'rage') {
          m.rage = m.rageMax || 100;
          MG.Particles.popup(this.x, this.y, 26, 'THANK YOU! [R] 怒气全满!!', '#6ef7ff', true);
        } else {
          m.fire = MG.CONFIG.monster.fireMax;
          if (MG.addRage) MG.addRage(35);
          MG.Particles.popup(this.x, this.y, 26, 'THANK YOU! [F] 烈焰重装!!', '#ffbe3d', true);
        }
        MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, 0.36, 5, 'rgba(110,247,255,');
      }
    }
    shadow(ctx) {
      ctx.moveTo(this.x + 5, this.y + 2);
      ctx.arc(this.x + 1, this.y + 2, 4, 0, Math.PI * 2);
    }
    draw(ctx) {
      const bob = this.z <= 0.1 ? Math.abs(Math.sin(this.age * 5)) * 2 : 0;
      const sy = this._sy - (this.z + bob) * MG.CONFIG.spacing;
      MG.drawStack(ctx, this.tpl.strip, this._sx, sy, this.age * 1.4 - MG.Cam.angle, 0, null);
    }
  }

  // ================= 入侵飞碟（Destroyer 激光拆楼碟 / Abductor 吸人吸坦克碟 / Commander 精英母舰） =================
  class InvaderUFO {
    constructor(role, x, y, waveIdx) {
      this.role = role; // 'abductor' | 'destroyer' | 'commander'
      this.campaignAircraft = true;
      const isCmd = role === 'commander';
      this.tpl = isCmd ? MG.Assets.ufoMother : MG.Assets.ufoScout;
      this.x = x; this.y = y;
      this.baseZ = isCmd ? 30 : role === 'destroyer' ? 29 : 25;
      this.z = 95; // 从云层俯冲降临！
      this.vx = 0; this.vy = 0;
      this.spin = Math.random() * 6.28;
      this.rad = isCmd ? 25 : 15;
      this.hgt = this.tpl.h;
      this.maxShield = isCmd ? 180 : (waveIdx >= 2 && role === 'destroyer' ? 80 : 0);
      this.shield = this.maxShield;
      this.maxHp = isCmd ? 340 : role === 'destroyer' ? 145 : 115;
      this.hp = this.maxHp;
      this.hitFlash = 0;
      this.wobble = 0;
      this.actionT = MG.rr(1.2, 2.8);
      this.laserTarget = null; // 正在用绿色死光切割的城市建筑
      this.laserT = 0;
      this.abductTarget = null; // 正在被牵引光束吸起的行人或友军坦克
      this.beamBroken = false;
      this.alienDropCD = isCmd ? 4.5 : 8.5;
      this.goalX = x; this.goalY = y;
      this.gone = false;
    }
    takeDamage(dmg, kind) {
      if (this.gone || dmg <= 0) return;
      this.hitFlash = 0.12;
      this.wobble = Math.min(1, this.wobble + 0.45);
      // 受重击立即打断吸人牵引光束！
      if (this.abductTarget && (dmg >= 16 || kind === 'roar' || kind === 'stomp' || kind === 'slab')) {
        this.breakAbduction(true);
      }
      if (this.shield > 0) {
        const sDmg = kind === 'slab' ? dmg * 1.8 : kind === 'atomic' ? dmg * 1.4 : dmg;
        this.shield -= sDmg;
        if (this.shield <= 0) {
          const over = -this.shield;
          this.shield = 0;
          this.hp -= over;
          MG.Audio.play('crit', 0.9);
          MG.Particles.add(PT.RING, this.x, this.y, this.z, 0, 0, 0, 0.45, 7, 'rgba(82,255,154,');
          MG.Particles.popup(this.x, this.y, this.z + 18, '护盾击碎!!', '#52ff9a', true);
        }
      } else {
        this.hp -= dmg;
      }
      if (this.hp <= 0) this.destroy(kind);
    }
    breakAbduction(rescuedByPlayer) {
      const t = this.abductTarget;
      if (!t) return;
      this.abductTarget = null;
      this.beamBroken = true;
      if (t.isTank) {
        t.tank.abductedBy = null;
        t.tank.vz = -35;
      } else if (t.ped) {
        t.ped.abductedBy = null;
      }
      if (rescuedByPlayer) {
        MG.Campaign.onRescueHuman(this.x, this.y);
      }
    }
    destroy(kind) {
      if (this.gone) return;
      if (this.abductTarget) this.breakAbduction(kind !== 'tank' && kind !== 'soldier');
      this.gone = true;
      const isCmd = this.role === 'commander';
      MG.Campaign.stats.ufos++;
      MG.Audio.play('boom', isCmd ? 1.2 : 0.95);
      MG.Cam.addShake(isCmd ? 5.2 : 2.6);
      if (MG.triggerHitstop && isCmd) MG.triggerHitstop(0.045, '#52ff9a', 0.25);
      const cnt = isCmd ? 32 : 16;
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2, sp = MG.rr(24, isCmd ? 115 : 75);
        MG.Particles.add(PT.SPARK, this.x, this.y, this.z, Math.cos(a) * sp, Math.sin(a) * sp, MG.rr(16, 75), 0.55, 2, (i & 1) ? '#52ff9a' : '#ffd84d');
      }
      MG.Particles.smoke(this.x, this.y, this.z, isCmd ? 10 : 5, isCmd ? 7 : 4.5);
      MG.Particles.add(PT.RING, this.x, this.y, 0, 0, 0, 0, isCmd ? 0.65 : 0.42, isCmd ? 10 : 6, 'rgba(82,255,154,');
      MG.Score.add(isCmd ? 2400 : 650, 'bld', this.x, this.y, this.z + 12, isCmd ? '外星指挥舰击坠!!' : '击落飞碟!', true);
      if (MG.addRage) MG.addRage(isCmd ? 40 : 18);
      if (kind === 'slab') MG.Campaign.sayOnce('slab_aa', 'general', '好家伙！！拿半截摩天楼当防空导弹抽？！防空营那帮小子都看傻了！');
      else if (kind === 'atomic') MG.Campaign.sayOnce('atomic_aa', 'general', '漂亮！！这一发高能吐息够写进地球联军教科书了！');
    }
    update(dt, camp) {
      this.spin = MG.wrap(this.spin + dt * (this.role === 'commander' ? 2.1 : 3.2));
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
      if (this.wobble > 0) this.wobble = Math.max(0, this.wobble - dt * 2.4);
      const bob = Math.sin(this.spin * 1.3) * 2.2;
      this.z += ((this.baseZ + bob) - this.z) * Math.min(1, dt * 3.5);

      const W = MG.World, m = W.monster;
      // 1) 绑架吸人/吸坦克逻辑
      if (this.abductTarget) {
        const t = this.abductTarget;
        t.timer += dt;
        if (!t.isTank && t.ped) {
          if (t.ped.dead) { this.breakAbduction(false); }
          else {
            t.ped.x += (this.x - t.ped.x) * Math.min(1, dt * 5);
            t.ped.y += (this.y - t.ped.y) * Math.min(1, dt * 5);
            t.z = Math.min(this.z - 4, t.z + dt * 10);
            if (t.z >= this.z - 5) {
              // 市民被吸走消失
              t.ped.dead = true;
              t.ped.abductedBy = null;
              this.abductTarget = null;
              MG.Particles.popup(this.x, this.y, this.z + 10, '市民被吸走!', '#ff7675', false);
            }
          }
        } else if (t.isTank && t.tank) {
          if (t.timer > 6.5) {
            // 友军坦克不致死，挣脱跌落
            t.tank.abductedBy = null;
            this.abductTarget = null;
          }
        }
        return;
      }

      // 2) 激光拆楼逻辑（外星飞碟主动烧毁城市高楼！）
      if (this.laserT > 0 && this.laserTarget) {
        this.laserT -= dt;
        const b = this.laserTarget;
        if (b.state && b.state !== 'ok') {
          this.laserT = 0; this.laserTarget = null;
        } else {
          if (b === camp.guardedLandmark) {
            camp.guardIntegrity = Math.max(0, camp.guardIntegrity - (this.role === 'commander' ? 6.5 : 3.4) * dt);
          } else {
            b.damage((this.role === 'commander' ? 68 : 42) * dt, 0, 1, 'fire');
            b.ignite(0.35);
          }
          if (Math.random() < dt * 18) {
            MG.Particles.add(PT.SPARK, b.x + MG.rr(-6, 6), b.y + MG.rr(-6, 6), b.hgt * 0.7, MG.rr(-24, 24), MG.rr(-24, 24), MG.rr(14, 38), 0.28, 2, '#52ff9a');
          }
        }
        return;
      }

      // 3) 机动巡航与发动袭击
      const dx = this.goalX - this.x, dy = this.goalY - this.y, d = Math.hypot(dx, dy);
      const spd = this.role === 'commander' ? 32 : 46;
      if (d > 8) {
        this.vx += ((dx / d) * spd - this.vx) * Math.min(1, dt * 3.2);
        this.vy += ((dy / d) * spd - this.vy) * Math.min(1, dt * 3.2);
      } else {
        this.vx *= 0.9; this.vy *= 0.9;
      }
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // 空投火星小章鱼兵
      this.alienDropCD -= dt;
      if (this.alienDropCD <= 0 && camp.aliens.length < 10) {
        this.alienDropCD = this.role === 'commander' ? 5.5 : 10.5;
        camp.aliens.push(new MarsAlien(this.x + MG.rr(-8, 8), this.y + MG.rr(-8, 8)));
      }

      this.actionT -= dt;
      if (this.actionT <= 0) {
        this.actionT = MG.rr(3.0, 4.8);
        if (m) {
          const ang = Math.random() * Math.PI * 2;
          const dist = MG.rr(40, 118);
          const center = camp.chapter === 2 ? camp.guardedLandmark : m;
          this.goalX = center.x + Math.cos(ang) * dist;
          this.goalY = center.y + Math.sin(ang) * dist;
        }
        if (this.role === 'abductor' || (this.role === 'commander' && Math.random() < 0.45)) {
          // 优先尝试吸起一辆友军坦克或附近市民制造《合金弹头》救援戏剧感！
          const freeTank = camp.tanks.find((tk) => !tk.abductedBy && Math.hypot(tk.x - this.x, tk.y - this.y) < 75) && Math.random() < 0.42
            ? camp.tanks.find((tk) => !tk.abductedBy && Math.hypot(tk.x - this.x, tk.y - this.y) < 75) : null;
          if (freeTank) {
            this.x = freeTank.x; this.y = freeTank.y;
            freeTank.abductedBy = this;
            this.abductTarget = { isTank: true, tank: freeTank, timer: 0 };
            MG.Audio.play('tractor', 0.9);
            camp.sayOnce('tank_abduct', 'soldier', '长官救命！！飞碟把咱们的坦克吸上天了！大块头快撞断它的绿光！');
          } else {
            const near = W.dgrid.query(this.x - 65, this.y - 65, this.x + 65, this.y + 65);
            const ped = near.find((o) => !o.isCar && !o.dead && !o.fallingPit && !o.abductedBy);
            if (ped) {
              this.x = ped.x; this.y = ped.y;
              ped.abductedBy = this;
              this.abductTarget = { isTank: false, ped, z: 4, timer: 0 };
              MG.Audio.play('tractor', 0.8);
              camp.sayOnce('ped_abduct', 'general', '混账外星人正在用绿光抓走市民！冲过去打断它的牵引光束！');
            }
          }
        }
        if (!this.abductTarget && (this.role === 'destroyer' || this.role === 'commander')) {
          // 寻找附近完好楼房发射绿色死光拆楼！
          const stat = W.grid.query(this.x - 85, this.y - 85, this.x + 85, this.y + 85);
          const guard = camp.guardedLandmark;
          const inRange = guard && Math.hypot(guard.x - this.x, guard.y - this.y) < 145;
          const bld = inRange ? guard : stat.find((o) => o.box && o.state === 'ok');
          if (bld) {
            this.laserTarget = bld;
            this.laserT = 2.4;
            MG.Audio.play('ufoLaser', 0.85);
            camp.sayOnce('ufo_burn_bld', 'general', '看到那道绿激光了吗？！飞碟在拆商业街，比你平时拆得还狠，快敲碎它！');
          }
        }
      }
    }
    shadow(ctx) {
      const r = this.role === 'commander' ? 19 : 11;
      const sx = this.x + 4, sy = this.y + 5;
      ctx.moveTo(sx + r, sy);
      ctx.ellipse(sx, sy, r, r * 0.82, 0, 0, Math.PI * 2);
    }
    draw(ctx) {
      const strip = (this.hp < this.maxHp * 0.48) ? this.tpl.damaged : this.tpl.strip;
      const wobX = this.wobble > 0 ? Math.sin(performance.now() * 0.06) * 3.5 * this.wobble : 0;
      const sx = this._sx + wobX;
      const sy = this._sy - this.z * MG.CONFIG.spacing;
      MG.drawStack(ctx, strip, sx, sy, this.spin - MG.Cam.angle, 0, null);

      // 能量护盾半透明六边像素光环 + 血条
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.shield > 0) {
        const sr = this.role === 'commander' ? 27 : 16;
        ctx.strokeStyle = this.hitFlash > 0 ? '#ffffff' : 'rgba(82, 255, 154, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, sy - this.hgt * 0.45, sr, sr * 0.68, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const bw = this.role === 'commander' ? 36 : 22;
      const bx = Math.round(sx - bw * 0.5), by = Math.round(sy - this.hgt - 8);
      ctx.fillStyle = 'rgba(12, 14, 28, 0.85)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, (this.maxShield > 0 ? 6 : 4));
      ctx.fillStyle = '#ff5e57';
      ctx.fillRect(bx, by, Math.round(bw * Math.max(0, this.hp / this.maxHp)), 2);
      if (this.maxShield > 0 && this.shield > 0) {
        ctx.fillStyle = '#52ff9a';
        ctx.fillRect(bx, by + 2, Math.round(bw * Math.max(0, this.shield / this.maxShield)), 2);
      }
      ctx.restore();
    }
  }

  // ================= 战役总控状态机 =================
  const Campaign = (MG.Campaign = {
    active: false,
    stage: 'OFF',
    stageT: 0,
    siteX: 0,
    siteY: 0,
    radioUnlocked: false,
    wave: 0,
    maxWaves: 3,
    waveDelay: 0,
    motherProp: null,  // 序章悬停吸市长的巨型定格母舰
    mayorActor: null,
    generalActor: null,
    tanks: [],
    soldiers: [],
    ufos: [],
    aliens: [],
    crates: [],
    tracers: [],       // 友军坦克炮火曳光弹 & 注射枪蓝色针剂飞线
    saidFlags: {},
    radioQueue: [],
    curRadio: null,
    stats: { ufos: 0, rescued: 0, aliens: 0 },

    reset() {
      const m = MG.World && MG.World.monster;
      if (this.active) for (const ufo of this.ufos) ufo.breakAbduction(false);
      if (m && this.active) {
        if (this.ownsInputLock()) { m.inputLocked = false; m.storyBow = 0; }
        if (this.combatOverdrive) m.deactivateOverdrive();
      }
      this.active = false;
      this.stage = 'OFF';
      this.stageT = 0;
      this.radioUnlocked = false;
      this.wave = 0;
      this.waveDelay = 0;
      this.chapter = 1;
      this.missionAccepted = false;
      this.cardVisible = false;
      this.interactHeld = false;
      this.combatOverdrive = 0;
      this.guardedLandmark = null;
      this.guardIntegrity = 100;
      this.dialogue = null;
      this.motherProp = null;
      this.mayorActor = null;
      this.generalActor = null;
      this.tanks = [];
      this.soldiers = [];
      this.ufos = [];
      this.aliens = [];
      this.crates = [];
      this.tracers = [];
      this.saidFlags = {};
      this.radioQueue = [];
      this.curRadio = null;
      this.stats = { ufos: 0, rescued: 0, aliens: 0 };
      MG.StoryComms.hide();
    },

    // 在 (0,0) 出生块附近挑选一处宽阔无水十字路口布置“巨型飞碟定格吸市长”奇观
    setupForMode(mode, debugChapter) {
      this.reset();
      if (!['sandbox', 'story', 'overdrive'].includes(mode)) return;
      const W = MG.World, m = W.monster;
      if (!W || !m || !MG.Assets || !MG.Assets.ufoMother) return;

      let sx = m.x + 150, sy = m.y - 40;
      if (W.infinite && W.chunks && W.chunks.has('0,0')) {
        const ch = W.chunks.get('0,0');
        const cands = [];
        for (let j = 0; j < W.CN; j++) {
          for (let i = 0; i < W.CN; i++) {
            const wx = ch.ox + ch.ax.xs[i], wy = ch.oy + ch.ay.ys[j];
            if (W.isWater && W.isWater(wx, wy)) continue;
            const d = Math.hypot(wx - m.x, wy - m.y);
            if (d >= 125 && d <= 260) cands.push({ wx, wy, score: ch.ax.rw[i] + ch.ay.rw[j] - Math.abs(d - 165) * 0.2 });
          }
        }
        cands.sort((a, b) => b.score - a.score);
        if (cands.length) { sx = Math.round(cands[0].wx); sy = Math.round(cands[0].wy); }
      } else {
        sx = Math.round(m.x); sy = Math.round(Math.max(96, m.y - 118));
      }

      this.siteX = sx;
      this.siteY = sy;
      this.active = true;
      this.debugChapter = debugChapter;
      this.stage = 'FROZEN_HOOK';
      this.stageT = 0;

      // 清理事发路口正中央静态车辆避免穿模
      for (const c of W.cars) {
        if (!c.gone && Math.hypot(c.x - sx, c.y - sy) < 38) c.gone = true;
      }

      // 1) 巨型外星母舰悬停在 z=54，底下定格悬浮着穿西装红领带的市长 (z=22)！
      this.motherProp = {
        x: sx, y: sy, z: 54, spin: 0.4, rad: 28, hgt: 20, beamAlpha: 1, gone: false, campaignAircraft: true,
        shadow(ctx) {
          ctx.moveTo(this.x + 4 + 21, this.y + 5);
          ctx.ellipse(this.x + 4, this.y + 5, 21, 17, 0, 0, Math.PI * 2);
        },
        draw(ctx) {
          if (this.gone) return;
          const sy2 = this._sy - this.z * MG.CONFIG.spacing;
          MG.drawStack(ctx, MG.Assets.ufoMother.strip, this._sx, sy2, this.spin - MG.Cam.angle, 0, null);
        },
      };
      this.mayorActor = new StoryActor('mayor', sx, sy, 22);
      this.mayorActor.frame = 0; // 双手高举定格在半空！
      this.mayorActor.bubble = '市长';

      this.generalActor = new StoryActor('general', sx, sy + 28, 0);
      this.generalActor.heading = -Math.PI * 0.5;
      this.generalActor.turn = this.generalActor.heading - Math.PI / 2;

      this.placeAllies();
      let chapter = debugChapter || 1;
      if (!debugChapter && mode !== 'story') {
        try { chapter = Number(localStorage.getItem('mg_ufo_chapter')) || 1; } catch (_) {}
      }
      if (chapter >= 2) this.prepareChapterTwo(false);
      if (chapter >= 3) this.stage = 'POST_VICTORY';

      if (mode === 'story') {
        const dir = Math.atan2(m.y - sy, m.x - sx);
        m.x = Math.round(this.siteX + Math.cos(dir) * 116);
        m.y = Math.round(this.siteY + Math.sin(dir) * 116);
        m.heading = Math.atan2(this.siteY - m.y, this.siteX - m.x);
        m.turn = m.heading - Math.PI / 2;
        MG.Cam.x = (m.x + this.siteX) * 0.5;
        MG.Cam.y = (m.y + this.siteY) * 0.5;
      }
    },

    placeAllies() {
      const { siteX: sx, siteY: sy } = this;
      const positions = [];
      const deploy = (angle, radius, margin, separation) => {
        let best = null, bestCost = Infinity;
        for (const offset of [0, -0.24, 0.24, -0.49, 0.49, -0.78, 0.78]) {
          for (const r of [radius, radius - 14, radius + 14, radius + 30]) {
            const a = angle + offset, x = sx + Math.cos(a) * r, y = sy + Math.sin(a) * r;
            const cost = Math.abs(offset) * radius + Math.abs(radius - r);
            if (cost >= bestCost || !isOpenGround(x, y, margin)) continue;
            if (positions.some((p) => Math.hypot(x - p.x, y - p.y) < Math.max(separation, p.separation))) continue;
            best = { x, y, separation }; bestCost = cost;
          }
        }
        if (!best) best = { x: sx + Math.cos(angle) * radius, y: sy + Math.sin(angle) * radius, separation };
        positions.push(best);
        return best;
      };
      this.tanks = Array.from({ length: 6 }, (_, i) => {
        const a = i * Math.PI / 3 + 0.1;
        const { x, y } = deploy(a, 61, 9, 20);
        return new AlliedTank(x, y, Math.atan2(sy - y, sx - x));
      });
      this.soldiers = [];
      for (let i = 0; i < 20; i++) {
        const a = (i % 10) * Math.PI / 5 + (i < 10 ? 0.24 : 0);
        const radius = i < 10 ? 35 : 84;
        const { x: px, y: py } = deploy(a, radius, 3, 8);
        const sol = new StoryActor('soldier', px, py, 0);
        sol.heading = Math.atan2(sy - py, sx - px);
        sol.turn = sol.heading - Math.PI / 2;
        sol.formationX = px - sx; sol.formationY = py - sy;
        sol.fireCD = MG.rr(0.15, 2);
        this.soldiers.push(sol);
      }
    },

    isFreezingMainTimer() { return this.active && this.missionAccepted; },
    ownsInputLock() {
      return ['ABDUCT_SCENE', 'GENERAL_APPROACH', 'BRIEFING_CHOICE', 'INJECT_SCENE', 'VICTORY'].includes(this.stage);
    },
    hasBriefSite() { return this.stage === 'FROZEN_HOOK' || this.stage === 'CAMP_WAITING'; },
    canShowBrief(m) {
      const G = MG.Game;
      return this.active && this.hasBriefSite() && m && !m.inputLocked &&
        !(G && G.timed && (G.finishing || G.timeLeft <= (MG.OVERDRIVE?.duration ?? 15))) &&
        Math.hypot(m.x - this.siteX, m.y - this.siteY) <= (this.cardVisible ? 113 : 105);
    },
    updateBrief(m) {
      this.cardVisible = !!this.canShowBrief(m);
    },
    hudStageText() {
      if (this.stage !== 'WAVE_BATTLE') return `CH.0${this.chapter} · 联军行动中`;
      return `CH.0${this.chapter} · 波次 ${this.wave}/${this.maxWaves} · 击落 ${this.stats.ufos}/${this.totalUfos}`;
    },
    hudSubText(time) {
      const guard = this.chapter === 2 && this.stage === 'WAVE_BATTLE' ? `防护网 ${Math.ceil(this.guardIntegrity)}% · ` : '';
      return `${guard}主计时 ${time} · 剧情不计分`;
    },
    tryInteract() {
      const m = MG.World.monster;
      if (!this.cardVisible || !this.canShowBrief(m)) return false;
      const frozen = this.stage === 'FROZEN_HOOK';
      this.stage = frozen ? 'ABDUCT_SCENE' : 'GENERAL_APPROACH';
      this.stageT = 0;
      this.updateBrief(m);
      m.inputLocked = true;
      m.vx = m.vy = 0;
      m.heading = Math.atan2(this.siteY - m.y, this.siteX - m.x);
      m.turn = m.heading - Math.PI / 2;
      if (frozen) {
        MG.Audio.play('tractor', 1);
        this.mayorActor.bubble = '救我！剪彩仪式还没剪彩！';
        this.startDialogue([['soldier', '长官，市长开始往上飘了！他刚签的地心引力豁免还有效吗？']], 'hold');
      }
      return true;
    },
    handleInput(In) {
      if (!this.active) return false;
      const useE = this.ownsInputLock() || this.cardVisible || this.interactHeld;
      if (!In.down('KeyE')) this.interactHeld = false;
      if (In.hit('KeyE') && this.tryInteract()) this.interactHeld = true;
      else if (this.stage === 'BRIEFING_CHOICE' && In.hit('Escape')) this.deferMission();
      else if (this.dialogue && (In.hit('KeyE') || In.hit('Space'))) {
        if (this.dialogueAction() === 'choice' && In.hit('KeyE')) this.acceptMission();
        else this.advanceDialogue();
        if (In.hit('KeyE')) this.interactHeld = true;
      }
      return useE;
    },

    makeLine(speaker, text, dur) {
      return { speaker, characters: Array.from(text), shown: 0, elapsed: 0, dur };
    },
    say(speaker, text, dur = 4.4) {
      if (!this.radioUnlocked) return;
      this.radioQueue.push(this.makeLine(speaker, text, Math.max(dur, Array.from(text).length / 25 + 1.7)));
    },
    sayOnce(key, speaker, text, dur) {
      if (this.saidFlags[key]) return;
      this.saidFlags[key] = true;
      this.say(speaker, text, dur);
    },
    startDialogue(lines, ending) {
      this.radioQueue.length = 0;
      this.curRadio = null;
      this.dialogue = { lines, index: 0, ending, line: this.makeLine(...lines[0]) };
      MG.StoryComms.draw(this.dialogue.line, this.portraitTime || 0, null, this.radioUnlocked);
    },
    dialogueAction() {
      const d = this.dialogue;
      if (!d || d.line.shown < d.line.characters.length) return null;
      return d.index === d.lines.length - 1 ? d.ending : 'next';
    },
    advanceDialogue() {
      const d = this.dialogue;
      if (!d) return;
      const action = this.dialogueAction();
      if (!action) {
        d.line.shown = d.line.characters.length;
      } else if (action === 'close') {
        this.continueFreeRoam();
        return;
      } else if (action === 'next') {
        d.line = this.makeLine(...d.lines[++d.index]);
      }
      MG.StoryComms.draw(d.line, this.portraitTime || 0, this.dialogueAction(), this.radioUnlocked);
    },
    typeLine(line, dt) {
      line.elapsed += dt;
      const shown = Math.min(line.characters.length, 1 + Math.floor(line.elapsed * 25));
      if (shown > line.shown) {
        const char = line.characters[shown - 1];
        if (/[\p{L}\p{N}]/u.test(char)) MG.Audio.playVoiceBlip(char.codePointAt(0), line.speaker);
        line.shown = shown;
      }
    },
    stepComms(dt) {
      this.portraitTime = (this.portraitTime || 0) + dt;
      if (this.dialogue) {
        const { line } = this.dialogue;
        this.typeLine(line, dt);
        MG.StoryComms.draw(line, this.portraitTime, this.dialogueAction(), this.radioUnlocked);
        return;
      }
      if (!this.curRadio && this.radioQueue.length) {
        this.curRadio = this.radioQueue.shift();
        MG.Audio.play('radio', 0.62);
      }
      if (!this.curRadio) return;
      const line = this.curRadio;
      this.typeLine(line, dt);
      MG.StoryComms.draw(line, this.portraitTime, null, true);
      if (line.elapsed >= line.dur) {
        this.curRadio = null;
        if (!this.radioQueue.length) MG.StoryComms.hide();
      }
    },
    acceptMission() {
      if (this.stage !== 'BRIEFING_CHOICE' || this.dialogueAction() !== 'choice') return;
      if (MG.Game?.timed && (MG.Game.finishing || MG.Game.timeLeft <= 0)) return;
      this.missionAccepted = true;
      this.dialogue = null;
      this.stageT = 0;
      if (this.chapter === 2) {
        MG.StoryComms.hide();
        this.beginBattle();
      } else {
        this.stage = 'INJECT_SCENE';
        this.injected = false;
        this.startDialogue([['general', '好，把头低一点。研究所说这支针适配所有动物，申请经费的时候他们没写体重上限。']], 'hold');
      }
    },
    deferMission() {
      if (this.stage !== 'BRIEFING_CHOICE') return;
      const m = MG.World.monster;
      if (m) { m.inputLocked = false; m.storyBow = 0; }
      this.dialogue = null;
      MG.StoryComms.hide();
      if (this.generalActor) { this.generalActor.x = this.siteX; this.generalActor.y = this.siteY; }
      this.stage = 'CAMP_WAITING';
      this.stageT = 0;
      this.updateBrief(m);
    },
    beginBattle() {
      const m = MG.World.monster;
      this.dialogue = null;
      this.stage = 'WAVE_BATTLE';
      this.stageT = 0;
      this.waveDelay = 0;
      const waves = WAVE_ROLES[this.chapter];
      this.maxWaves = waves.length;
      this.totalUfos = waves.reduce((sum, wave) => sum + wave.length, 0);
      this.guardIntegrity = 100;
      if (this.chapter === 2) {
        const target = this.guardedLandmark;
        if (target.state === 'ok') {
          target.burning = target.burnTimer = 0;
        } else if (target.state) {
          this.guardedLandmark = { x: this.siteX, y: this.siteY, hgt: 8 };
          this.say('general', '原定地标已经倒了。备用防空信标就在路口，防护网改接到那里，守住同一个位置。');
        }
      }
      this.stats = { ufos: 0, rescued: 0, aliens: 0 };
      m.inputLocked = false;
      m.storyBow = 0;
      if (this.chapter === 1 && MG.Sky?.active) { MG.Sky.hour = 17.6; MG.Sky._recompute(); }
      this.spawnWave(1);
    },

    spawnWave(wIdx) {
      this.wave = wIdx;
      const m = MG.World.monster;
      const center = this.chapter === 2 ? this.guardedLandmark : m;
      const cx = center?.x ?? this.siteX, cy = center?.y ?? this.siteY;
      const roles = WAVE_ROLES[this.chapter][wIdx - 1];
      for (const [i, role] of roles.entries()) {
        const a = i / roles.length * Math.PI * 2 + wIdx * 0.7;
        const radius = 81 + (i % 3) * 28;
        const ufo = new InvaderUFO(role, cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, wIdx);
        ufo.z += (i % 3) * 15;
        this.ufos.push(ufo);
      }
      if (wIdx >= 2 || this.chapter === 2) {
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2 + wIdx;
          this.aliens.push(new MarsAlien(cx + Math.cos(a) * 74, cy + Math.sin(a) * 74));
        }
      }
      if (this.chapter === 1 && wIdx === 2) {
        this.say('general', '第二队带了护盾和单眼突击兵。它们眨一下眼就开火。防空班先破盾，大块头负责把剩下的零件拆开。');
      }
      if (this.chapter === 1 && wIdx === 3) {
        this.say('general', '指挥舰进场。给大块头送一轮超载，电费记在截获的飞碟名下。');
        if (m && MG.OVERDRIVE.enabled !== false) {
          m.activateOverdrive(true);
          this.combatOverdrive = 20;
          MG.Audio.play('overdrive', 0.85);
          MG.Particles.popup(m.x, m.y, 68, '联军超载 · 20 秒', '#52ff9a', true);
        }
      }
    },
    trace(x0, y0, z0, x1, y1, z1, col, life, width = 2.2) {
      this.tracers.push({ x0, y0, z0, x1, y1, z1, col, life, maxLife: life, width });
    },
    fireTankShell(tank, ufo) {
      MG.Audio.play('tankShot', 0.55);
      const sx = tank.x + Math.cos(tank.heading) * 10;
      const sy = tank.y + Math.sin(tank.heading) * 10;
      this.trace(sx, sy, 9, ufo.x, ufo.y, ufo.z, '#ffe066', 0.15);
      MG.Particles.add(PT.SPARK, ufo.x, ufo.y, ufo.z, MG.rr(-20, 20), MG.rr(-20, 20), MG.rr(10, 30), 0.25, 2, '#ffe066');
      ufo.takeDamage(11, 'tank');
    },
    updateSoldier(s, dt) {
      s.anim += dt;
      if (this.stage !== 'WAVE_BATTLE') { s.frame = 0; return; }
      if (s.staggerT > 0) { s.staggerT -= dt; s.frame = 0; return; }
      const m = MG.World.monster;
      const anchor = this.chapter === 2 ? this.guardedLandmark : m;
      const dx = anchor.x + s.formationX - s.x, dy = anchor.y + s.formationY - s.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 12) {
        const next = Math.min(distance, 37 * dt);
        const x = s.x + dx / distance * next, y = s.y + dy / distance * next;
        if (isOpenGround(x, y, 3)) { s.x = x; s.y = y; }
        else if (isOpenGround(x, s.y, 3)) s.x = x;
        else if (isOpenGround(s.x, y, 3)) s.y = y;
        s.frame = Math.floor(s.anim * 10) & 1;
      } else s.frame = 0;
      let target = null, best = 172;
      for (const ufo of this.ufos) {
        if (ufo.gone) continue;
        const d = Math.hypot(ufo.x - s.x, ufo.y - s.y);
        if (d < best) { target = ufo; best = d; }
      }
      s.turn = Math.atan2(target ? target.y - s.y : dy, target ? target.x - s.x : dx) - Math.PI / 2;
      s.fireCD -= dt;
      if (target && s.fireCD <= 0) {
        s.fireCD = MG.rr(1.0, 2.3);
        this.trace(s.x, s.y, 7, target.x, target.y, target.z, '#b5e8ff', 0.09, 1);
        target.takeDamage(1.65, 'soldier');
      }
    },
    isGuarding(building) {
      return this.chapter === 2 && this.missionAccepted && this.guardedLandmark &&
        this.guardedLandmark.x === building.x && this.guardedLandmark.y === building.y;
    },

    onRescueHuman(x, y) {
      this.stats.rescued++;
      const kind = (this.stats.rescued % 2 === 1) ? 'rage' : 'fire';
      this.crates.push(new SupplyCrate(x + MG.rr(-14, 14), y + MG.rr(-14, 14), kind));
      MG.Audio.play('thankYou', 0.9);
      MG.Score.add(220, 'ped', x, y, 22, '救下人类! THANK YOU!', true);
      this.sayOnce('first_rescue', 'soldier', '太帅了大块头！谢谢你救了兄弟们——接着这箱军用高能补给！', 4.0);
    },

    // 喷火自动仰角辅助：若前方瞄准扇区内有悬停 UFO，火焰粒子直接朝飞碟高度喷射！
    aimFireZ(port, dirA, aimDist) {
      if (!this.active || !this.ufos.length) return 4;
      let bestZ = 4, bestScore = 44;
      const tx = port.x + Math.cos(dirA) * (aimDist * 0.75);
      const ty = port.y + Math.sin(dirA) * (aimDist * 0.75);
      for (const u of this.ufos) {
        if (u.gone) continue;
        const d = Math.hypot(u.x - tx, u.y - ty);
        if (d < bestScore) { bestScore = d; bestZ = u.z + 2; }
      }
      return bestZ;
    },

    // 怪兽挥爪 / 甩尾 / 跺脚 / 咆哮对 UFO 与火星兵的命中钩子
    onPlayerAttack(kind, x, y, radius, dmg) {
      if (!this.active || this.stage !== 'WAVE_BATTLE') return false;
      let hit = false;
      for (const a of this.aliens) {
        if (!a.gone && Math.hypot(a.x - x, a.y - y) <= radius + a.rad) {
          a.squash(kind === 'stomp' ? '震碎外星兵!' : '拍扁外星兵!');
          hit = true;
        }
      }
      for (const u of this.ufos) {
        if (u.gone) continue;
        if (Math.hypot(u.x - x, u.y - y) <= radius + u.rad) {
          // 低空飞碟可直接被爪击/甩尾/跺脚气浪打到；咆哮可大范围震断牵引光束
          if (kind === 'roar' || u.z <= 35) {
            u.takeDamage(dmg, kind);
            hit = true;
          }
        }
      }
      // 友军坦克免伤彩蛋反馈
      if (kind === 'stomp' || kind === 'punch') {
        for (const tk of this.tanks) {
          if (!tk.abductedBy && Math.hypot(tk.x - x, tk.y - y) < radius * 0.75) {
            tk.vz = Math.max(tk.vz, 22);
            this.sayOnce('friendly_bump', 'general', '哎哟喂！大块头看着点脚底下，那是咱们自家的坦克连！', 3.6);
          }
        }
      }
      return hit;
    },

    getCameraTarget() {
      if (!this.active) return null;
      const m = MG.World.monster;
      if (!m) return null;
      if (this.stage === 'ABDUCT_SCENE') {
        return { x: MG.lerp(m.x, this.siteX, 0.65), y: MG.lerp(m.y, this.siteY, 0.65) };
      }
      if (this.stage === 'GENERAL_APPROACH' || this.stage === 'BRIEFING_CHOICE' || this.stage === 'INJECT_SCENE') {
        const g = this.generalActor;
        if (g) return { x: (m.x + g.x) * 0.5, y: (m.y + g.y) * 0.5 };
      }
      return null;
    },

    update(dt) {
      if (!this.active || this.stage === 'OFF') return;
      const W = MG.World, m = W && W.monster;
      if (!m) return;
      this.stageT += dt;
      this.stepComms(dt);

      // 更新曳光弹
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        this.tracers[i].life -= dt;
        if (this.tracers[i].life <= 0) this.tracers.splice(i, 1);
      }
      for (const tk of this.tanks) tk.update(dt, this);
      for (const s of this.soldiers) this.updateSoldier(s, dt);
      if (this.generalActor) this.generalActor.anim += dt;

      if (this.hasBriefSite()) {
        this.updateBrief(m);
        if (this.stage === 'FROZEN_HOOK' && this.motherProp) {
          this.motherProp.spin = MG.wrap(this.motherProp.spin + dt * 0.45);
        }
        return;
      }

      // 阶段 2：播放市长被吸进飞碟舱门、巨型母舰升空逃逸动画
      if (this.stage === 'ABDUCT_SCENE') {
        const mp = this.motherProp, my = this.mayorActor;
        if (mp) mp.spin = MG.wrap(mp.spin + dt * 3.8);
        if (this.stageT < 1.35) {
          if (my) {
            my.z = MG.lerp(22, 52, this.stageT / 1.35);
            my.turn += dt * 7;
          }
        } else {
          if (my && !my.gone) {
            my.gone = true;
            MG.Audio.play('pop', 1.2);
            MG.Particles.add(PT.RING, this.siteX, this.siteY, 52, 0, 0, 0, 0.38, 6, 'rgba(82,255,154,');
          }
          if (mp) {
            mp.beamAlpha = Math.max(0, 1 - (this.stageT - 1.35) * 4);
            mp.z += dt * 155;
            if (mp.z > 210) mp.gone = true;
          }
        }
        if (this.stageT >= 2.35) {
          if (mp) mp.gone = true;
          this.stage = 'GENERAL_APPROACH';
          this.stageT = 0;
        }
        return;
      }

      if (this.stage === 'GENERAL_APPROACH') {
        const g = this.generalActor;
        if (g) {
          const targetX = m.x + Math.cos(m.heading) * 24;
          const targetY = m.y + Math.sin(m.heading) * 24;
          g.x += (targetX - g.x) * Math.min(1, dt * 5);
          g.y += (targetY - g.y) * Math.min(1, dt * 5);
          g.heading = Math.atan2(m.y - g.y, m.x - g.x);
          g.turn = g.heading - Math.PI / 2;
        }
        m.storyBow = Math.min(1, (m.storyBow || 0) + dt * 2.2);
        if (this.stageT >= 1) {
          this.stage = 'BRIEFING_CHOICE';
          this.stageT = 0;
          this.startDialogue(MG.StoryComms.briefs[this.chapter].dialogue, 'choice');
        }
        return;
      }
      if (this.stage === 'BRIEFING_CHOICE') return;

      // 阶段 5：老长官掏出脑波注射枪扎针 → 怪兽激灵抬头 → 正式接通联军战术电台！
      if (this.stage === 'INJECT_SCENE') {
        const g = this.generalActor;
        if (g) g.frame = this.stageT > 1.5 && this.stageT < 2.6 ? 1 : 0; // 帧 1 举起蓝色脑波注射枪！
        if (!this.injected && this.stageT >= 2.05) {
          this.injected = true;
          MG.Audio.play('syringe', 1.0);
          const port = m.mouthPose();
          if (g) {
            this.tracers.push({ x0: g.x, y0: g.y, z0: 8, x1: port.x, y1: port.y, z1: 18, col: '#5ceeff', life: 0.28, maxLife: 0.28 });
          }
          // 怪兽挨针浑身一激灵弹起！
          m.storyBow = 0;
          m.vSquashY += 4.6;
          m.vPitch -= 3.2;
          m.hitFlash = 0.16;
          MG.Cam.addShake(1.8);
          MG.Particles.add(PT.RING, m.x, m.y, 28, 0, 0, 0, 0.45, 6, 'rgba(92,238,255,');
          MG.Particles.popup(m.x, m.y, 62, '💉 噗! 📡 联军脑波电台已接通!!', '#5ceeff', true);
          this.radioUnlocked = true;
          this.startDialogue([
            ['general', '好了。钛合金针头弯了半圈。账单我填「正常磨损」，你别在场就行。']
          ], 'hold');
        }
        if (this.stageT >= 4.35) {
          this.beginBattle();
          for (const [speaker, line] of MG.StoryComms.briefs[1].radio) this.say(speaker, line);
        }
        return;
      }

      // 阶段 6：第一章三波 UFO 协同剿灭战！
      if (this.stage === 'WAVE_BATTLE') {
        if (this.combatOverdrive > 0) {
          this.combatOverdrive = Math.max(0, this.combatOverdrive - dt);
          if (!this.combatOverdrive) m.deactivateOverdrive();
        }
        // 1) 飞出楼层块（FlyingSlab）凌空防空重击 UFO 判定！
        if (W.slabs && W.slabs.length) {
          for (const sl of W.slabs) {
            if (sl.gone) continue;
            for (const u of this.ufos) {
              if (u.gone) continue;
              if (Math.hypot(sl.x - u.x, sl.y - u.y) <= u.rad + sl.rad + 6 && sl.z + sl.hgt >= u.z - 14) {
                sl.gone = true;
                u.takeDamage(195, 'slab');
                MG.Particles.popup(u.x, u.y, u.z + 22, '🏢 防空大楼重击!!', '#ffe066', true);
                break;
              }
            }
          }
        }

        // 2) 超级原子吐息扫射 UFO 与外星章鱼兵
        if (m.atomicT > 0 && m.atomicBeam) {
          const b = m.atomicBeam;
          const reach = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) || 240;
          const hitBeam = (px, py, r) => {
            const t = MG.clamp(((px - b.x0) * b.fx + (py - b.y0) * b.fy) / reach, 0, 1);
            return Math.hypot(px - (b.x0 + b.fx * reach * t), py - (b.y0 + b.fy * reach * t)) <= 18 + r;
          };
          for (const u of this.ufos) if (!u.gone && hitBeam(u.x, u.y, u.rad)) u.takeDamage(340 * dt, 'atomic');
          for (const a of this.aliens) if (!a.gone && hitBeam(a.x, a.y, a.rad)) a.squash('激光蒸发!');
        }

        // 3) 火焰粒子烧灼 UFO 与外星章鱼兵
        const P = MG.Particles.list;
        for (let i = 0; i < P.length; i += 2) {
          const p = P[i];
          if (p.type !== PT.FIRE) continue;
          for (const u of this.ufos) {
            if (!u.gone && Math.abs(p.z - u.z) < 16 && Math.hypot(p.x - u.x, p.y - u.y) < u.rad + 4) {
              u.takeDamage(8.5, 'fire');
              p.age = p.life;
              break;
            }
          }
          for (const a of this.aliens) {
            if (!a.gone && p.z < 14 && Math.hypot(p.x - a.x, p.y - a.y) < 9) {
              a.squash('烤章鱼!!');
              p.age = p.life;
              break;
            }
          }
        }

        for (let i = this.ufos.length - 1; i >= 0; i--) {
          this.ufos[i].update(dt, this);
          if (this.ufos[i].gone) this.ufos.splice(i, 1);
        }
        for (let i = this.aliens.length - 1; i >= 0; i--) {
          this.aliens[i].update(dt, this);
          if (this.aliens[i].gone) this.aliens.splice(i, 1);
        }
        for (let i = this.crates.length - 1; i >= 0; i--) {
          this.crates[i].update(dt);
          if (this.crates[i].gone) this.crates.splice(i, 1);
        }

        if (this.chapter === 2 && this.guardIntegrity <= 0) { this.enterVictory(false); return; }

        // 波次推进与全灭通关检测
        if (this.ufos.length === 0) {
          if (this.wave < this.maxWaves) {
            this.waveDelay += dt;
            if (this.waveDelay >= 1.6) {
              this.waveDelay = 0;
              this.spawnWave(this.wave + 1);
            }
          } else {
            this.enterVictory();
          }
        }
        return;
      }

    },

    enterVictory(success = true) {
      const m = MG.World.monster;
      this.stage = 'VICTORY';
      this.stageT = 0;
      this.missionAccepted = true;
      this.success = success;
      this.radioUnlocked = true;
      this.aliens.length = 0;
      this.crates.length = 0;
      for (const u of this.ufos) u.breakAbduction(false);
      this.ufos.length = 0;
      for (const tk of this.tanks) tk.abductedBy = null;
      for (const s of this.soldiers) { s.bubble = ''; s.staggerT = 0; }
      m.inputLocked = true;
      m.vx = m.vy = 0;
      if (this.combatOverdrive) { m.deactivateOverdrive(); this.combatOverdrive = 0; }
      if (success) {
        m.fire = MG.CONFIG.monster.fireMax;
        m.rage = m.rageMax || 100;
        if (!this.debugChapter) {
          try {
            const saved = Number(localStorage.getItem('mg_ufo_chapter')) || 1;
            localStorage.setItem('mg_ufo_chapter', String(Math.max(saved, this.chapter + 1)));
          } catch (_) {}
        }
      }
      const lines = success ? MG.StoryComms.briefs[this.chapter].outro : [
        ['general', '防护网烧断了。工程兵把备用电缆拖过来了。你准备好了就再呼叫我，我们重新守一轮。']
      ];
      this.startDialogue(lines, 'close');
    },
    prepareChapterTwo(moveCamp) {
      const W = MG.World, m = W.monster;
      const nearby = Array.from(W.chunks?.values() || []).flatMap((chunk) => chunk.buildings);
      const usable = (W.infinite ? nearby : W.buildings).filter((b) => b.tpl.landmark &&
        b.state === 'ok' && Math.hypot(b.x - m.x, b.y - m.y) < 650 &&
        (!moveCamp || Math.hypot(b.x - m.x, b.y - m.y) > 150));
      usable.sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y));
      const landmark = usable[0];
      if (landmark) {
        this.siteX = landmark.x;
        this.siteY = landmark.y + landmark.hy + 40;
      }
      this.guardedLandmark = landmark || { x: this.siteX, y: this.siteY, hgt: 8 };
      this.motherProp = this.mayorActor = null;
      this.chapter = 2;
      this.radioUnlocked = true;
      this.stage = 'CAMP_WAITING';
      this.stageT = 0;
      this.saidFlags = {};
      this.generalActor = new StoryActor('general', this.siteX, this.siteY, 0);
      this.placeAllies();
    },
    continueFreeRoam() {
      if (this.stage !== 'VICTORY') return;
      MG.StoryComms.hide();
      this.dialogue = null;
      this.missionAccepted = false;
      const m = MG.World.monster;
      m.inputLocked = false;
      m.storyBow = 0;
      if (this.chapter === 1 && this.success) {
        this.prepareChapterTwo(true);
        MG.Particles.popup(m.x, m.y, 52, '第二章信号已标在小地图', '#8ff6ff', true);
      } else if (!this.success) {
        this.stage = 'CAMP_WAITING';
        this.stageT = 0;
      } else {
        this.stage = 'POST_VICTORY';
      }
    },

    // ---------- 拓扑排序实体注入、地面光圈、空中牵引光束与激光渲染 ----------
    collectEntities(add) {
      if (!this.active || this.stage === 'OFF') return;
      if (this.motherProp && !this.motherProp.gone) add(this.motherProp);
      if (this.mayorActor && !this.mayorActor.gone) add(this.mayorActor);
      if (this.generalActor && !this.generalActor.gone) add(this.generalActor);
      for (const s of this.soldiers) if (!s.gone) add(s);
      for (const t of this.tanks) if (!t.gone) add(t);
      for (const a of this.aliens) if (!a.gone) add(a);
      for (const c of this.crates) if (!c.gone) add(c);
      for (const u of this.ufos) if (!u.gone) add(u);
    },

    drawGroundEffects(ctx) {
      if (!this.active || this.stage === 'OFF') return;
      const t = performance.now() * 0.004;
      ctx.save();
      // 序章定格牵引光斑 / 营地待命脉冲圈
      if (this.stage === 'FROZEN_HOOK' || this.stage === 'ABDUCT_SCENE' || this.stage === 'CAMP_WAITING') {
        const isCamp = this.stage === 'CAMP_WAITING';
        const r = (isCamp ? 24 : 20) + Math.sin(t * 2) * 3;
        ctx.fillStyle = isCamp ? 'rgba(92, 238, 255, 0.16)' : 'rgba(77, 255, 145, 0.24)';
        ctx.beginPath(); ctx.arc(this.siteX, this.siteY, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = isCamp ? 'rgba(92, 238, 255, 0.72)' : 'rgba(82, 255, 154, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(this.siteX, this.siteY, r + 4, 0, Math.PI * 2); ctx.stroke();
      }
      if (this.chapter === 2 && this.stage === 'WAVE_BATTLE') {
        const target = this.guardedLandmark;
        const r = Math.max(target.hx || 12, target.hy || 12) + 12;
        ctx.strokeStyle = this.guardIntegrity > 35 ? '#62efff' : '#ff6e82';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(target.x, target.y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      // 友军坦克脚下绿色 ALLY 战术光环
      if (this.stage === 'WAVE_BATTLE' || this.stage === 'VICTORY' || this.stage === 'POST_VICTORY') {
        ctx.strokeStyle = 'rgba(82, 255, 154, 0.55)';
        ctx.lineWidth = 1.2;
        for (const tk of this.tanks) {
          if (tk.abductedBy) continue;
          ctx.beginPath(); ctx.arc(tk.x, tk.y, 12, 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.restore();
    },

    drawBrief(ctx, now) {
      if (this.cardVisible) MG.StoryComms.drawBrief(ctx, this.chapter, MG.World.monster, now);
    },

    drawAirEffects(ctx) {
      if (!this.active || this.stage === 'OFF') return;
      const Cam = MG.Cam;
      const p0 = { sx: 0, sy: 0 }, p1 = { sx: 0, sy: 0 };
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      // 1) 序章巨型母舰定格吸市长的翡翠牵引光柱
      if ((this.stage === 'FROZEN_HOOK' || this.stage === 'ABDUCT_SCENE') && this.motherProp && !this.motherProp.gone && this.motherProp.beamAlpha > 0.02) {
        Cam.project(this.siteX, this.siteY, this.motherProp.z - 2, p0);
        Cam.project(this.siteX, this.siteY, 0, p1);
        this._drawTractorCone(ctx, p0.sx, p0.sy, p1.sx, p1.sy, 8, 22, this.motherProp.beamAlpha);
      }

      // 2) 战斗飞碟的吸人牵引光柱 & 拆楼切割死光
      for (const u of this.ufos) {
        if (u.gone) continue;
        if (u.abductTarget) {
          Cam.project(u.x, u.y, u.z - 2, p0);
          Cam.project(u.x, u.y, 0, p1);
          this._drawTractorCone(ctx, p0.sx, p0.sy, p1.sx, p1.sy, 5, 15, 0.9);
          // 若吸的是行人，绘制悬空挣扎的小人剪影
          if (!u.abductTarget.isTank && u.abductTarget.ped && !u.abductTarget.ped.dead) {
            const ped = u.abductTarget.ped;
            Cam.project(ped.x, ped.y, u.abductTarget.z, p0);
            MG.drawStack(ctx, ped.frames[0], p0.sx, p0.sy, ped.turn - Cam.angle, 0, null);
          }
        } else if (u.laserT > 0 && u.laserTarget) {
          Cam.project(u.x, u.y, u.z - 2, p0);
          Cam.project(u.laserTarget.x, u.laserTarget.y, u.laserTarget.hgt * 0.65, p1);
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = 'rgba(77, 255, 145, 0.55)';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
          ctx.strokeStyle = '#d6ffe8';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
        }
      }

      // 保持飞碟本体和受击位置清晰，避免只看到从楼后伸出的血条。
      if (this.motherProp && !this.motherProp.gone) this.drawAircraft(ctx, this.motherProp, p0);
      for (const u of this.ufos) if (!u.gone) this.drawAircraft(ctx, u, p0);

      for (const alien of this.aliens) {
        const attack = alien.attack;
        if (!attack || alien.gone) continue;
        Cam.project(alien.x, alien.y, attack.laser ? 9 : 4, p0);
        Cam.project(attack.x, attack.y, 6, p1);
        ctx.strokeStyle = attack.laser ? 'rgba(255, 77, 126, .7)' : 'rgba(185, 140, 255, .7)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
        ctx.setLineDash([]);
      }

      // 友军曳光、外星兵攻击与注射设备。
      for (const tr of this.tracers) {
        Cam.project(tr.x0, tr.y0, tr.z0, p0);
        Cam.project(tr.x1, tr.y1, tr.z1, p1);
        ctx.globalAlpha = MG.clamp(tr.life / tr.maxLife, 0, 1);
        ctx.strokeStyle = tr.col;
        ctx.lineWidth = tr.width || 2.2;
        ctx.beginPath(); ctx.moveTo(p0.sx, p0.sy); ctx.lineTo(p1.sx, p1.sy); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // 4) 屏幕边缘飞碟方向雷达指引（当定格母舰或作战飞碟在视野外时贴边提示）
      const m = MG.World.monster;
      let guideX = null, guideY = null, guideLbl = '';
      if (this.stage === 'FROZEN_HOOK' || this.stage === 'CAMP_WAITING') {
        guideX = this.siteX; guideY = this.siteY;
        guideLbl = this.stage === 'CAMP_WAITING' ? '📡 老长官营地' : '🛸 定格飞碟奇观';
      } else if (this.stage === 'WAVE_BATTLE' && this.ufos.length) {
        guideX = this.ufos[0].x; guideY = this.ufos[0].y;
        guideLbl = '🛸 UFO';
      }
      if (guideX !== null && m) {
        Cam.project(guideX, guideY, 20, p0);
        const pad = 22;
        if (p0.sx < 10 || p0.sx > Cam.W - 10 || p0.sy < 10 || p0.sy > Cam.H - 10) {
          const cx = MG.clamp(p0.sx, pad, Cam.W - pad);
          const cy = MG.clamp(p0.sy, pad + 18, Cam.H - pad - 14);
          const distM = Math.round(Math.hypot(guideX - m.x, guideY - m.y));
          ctx.fillStyle = 'rgba(14, 24, 38, 0.88)';
          ctx.fillRect(cx - 38, cy - 8, 76, 15);
          ctx.strokeStyle = '#52ff9a';
          ctx.lineWidth = 1;
          ctx.strokeRect(cx - 37.5, cy - 7.5, 75, 14);
          ctx.fillStyle = '#a8ffcf';
          ctx.font = 'bold 8px "Microsoft YaHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${guideLbl} ${distM}m`, cx, cy + 2.5);
        }
      }
      ctx.restore();
    },

    drawAircraft(ctx, craft, projection) {
      const cam = MG.Cam;
      cam.project(craft.x, craft.y, 0, projection);
      const sy = projection.sy - craft.z * MG.CONFIG.spacing;
      if (projection.sx < -45 || projection.sx > cam.W + 45 || sy < -30 || sy > cam.H + 45) return;
      craft._sx = projection.sx;
      craft._sy = projection.sy;
      craft.draw(ctx);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },

    _drawTractorCone(ctx, x0, y0, x1, y1, w0, w1, alpha) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.78 + 0.22 * Math.sin(performance.now() * 0.012);
      const grd = ctx.createLinearGradient(x0, y0, x1, y1);
      grd.addColorStop(0, `rgba(92, 255, 168, ${(0.52 * alpha * pulse).toFixed(2)})`);
      grd.addColorStop(1, `rgba(52, 225, 132, ${(0.18 * alpha * pulse).toFixed(2)})`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(x0 - w0, y0);
      ctx.lineTo(x0 + w0, y0);
      ctx.lineTo(x1 + w1, y1);
      ctx.lineTo(x1 - w1, y1);
      ctx.closePath();
      ctx.fill();
      // 向上流动的扫描光环
      ctx.strokeStyle = `rgba(180, 255, 215, ${(0.55 * alpha).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 4; k++) {
        const u = 1 - (((performance.now() * 0.0016) + k * 0.25) % 1);
        const ry = MG.lerp(y0, y1, u);
        const rw = MG.lerp(w0, w1, u);
        ctx.beginPath();
        ctx.ellipse(MG.lerp(x0, x1, u), ry, rw, rw * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    },
  });
})(window.MG);
