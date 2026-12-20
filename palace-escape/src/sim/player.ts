import { COMBAT, PLAYER as P, TILE } from '../config';
import { advanceAttack, type AtkPhase, type Fighter } from './combat';
import { moveBody, T_LOOSE, type Body } from './grid';
import type { Input } from './input';
import type { World } from './world';

export type PState =
  | 'idle' | 'walk' | 'run' | 'crouch' | 'jump' | 'fall' | 'hang' | 'climb' | 'combat' | 'hurt' | 'dead';

export type DeathCause = 'fall' | 'spikes' | 'slicer' | 'sword' | 'debris';

/**
 * The hero. One state at a time; each state only accepts the inputs that make sense
 * in it, so moves can never overlap (no attacking while hanging, no jumping mid-climb...).
 */
export class Player implements Body, Fighter {
  x = 0; y = 0; w = P.width; h = P.height; vx = 0; vy = 0; onGround = true;
  face: 1 | -1 = 1;
  state: PState = 'idle';
  /** time spent in the current state */
  st = 0;
  hp = P.startHp; maxHp = P.startHp; invuln = 0;
  coyote = 0; jumpBuf = 0; holdT = 0; fallStartY = 0;
  jumpKind: 'up' | 'stand' | 'run' | 'drop' = 'drop';
  assistX: number | null = null;
  hang = { cx: 0, row: 0, ledgeTop: 0 };
  climbFrom = { x: 0, y: 0 };
  climbTo = { x: 0, y: 0, crouch: false };
  climbDown = false;
  landT = 0; hurtT = 0; stepT = 0; noGrabT = 0; jumpPrep = false;
  careful = false;
  atkPhase: AtkPhase = 'none'; atkT = 0; struck = false; atkSerial = 0;
  blockT = 0; blockCd = 0; stagger = 0;
  hasSword = false; keys = 0;
  deathCause: DeathCause | null = null;

  get dead() { return this.state === 'dead'; }
  get crouched() { return this.h === P.crouchHeight; }

  setState(s: PState) {
    if (this.state !== s) { this.state = s; this.st = 0; }
  }

  place(x: number, y: number) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.onGround = true; this.h = P.height;
    this.state = 'idle'; this.st = 0; this.fallStartY = y; this.atkPhase = 'none'; this.blockT = 0;
    this.invuln = 0; this.stagger = 0; this.landT = 0; this.jumpBuf = 0; this.coyote = 0; this.deathCause = null;
  }

  damage(w: World, n: number, dir: number, cause: DeathCause) {
    if (this.dead || this.invuln > 0) return false;
    this.hp -= n;
    w.emit({ type: 'sfx', name: 'hurt' });
    w.emit({ type: 'shake', amount: 3 });
    if (this.hp <= 0) { this.die(w, cause); return true; }
    this.invuln = P.invulnTime;
    this.atkPhase = 'none';
    if (this.state === 'hang' || this.state === 'climb') { this.setState('fall'); this.vy = 0; this.fallStartY = this.y; }
    else if (this.onGround) { this.setState('hurt'); this.hurtT = P.hurtStun; this.vx = dir * COMBAT.knockback; }
    return true;
  }

  die(w: World, cause: DeathCause) {
    if (this.dead) return;
    this.hp = 0;
    this.deathCause = cause;
    this.atkPhase = 'none';
    this.h = P.height;
    if (this.state === 'hang' || this.state === 'climb') { this.vy = 0; }
    this.setState('dead');
    w.emit({ type: 'sfx', name: cause === 'spikes' || cause === 'slicer' ? 'slash' : 'die' });
    w.emit({ type: 'shake', amount: 5 });
    w.emit({ type: 'died', cause });
  }

  step(w: World, dt: number, inp: Input, pr: Input) {
    const g = w.grid;
    this.st += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.blockT = Math.max(0, this.blockT - dt);
    this.blockCd = Math.max(0, this.blockCd - dt);
    this.stagger = Math.max(0, this.stagger - dt);
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    this.coyote = Math.max(0, this.coyote - dt);
    this.landT = Math.max(0, this.landT - dt);
    this.noGrabT = Math.max(0, this.noGrabT - dt);
    if (pr.jump) this.jumpBuf = P.jumpBuffer;
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);

    switch (this.state) {
      case 'dead': {
        this.vx *= Math.max(0, 1 - 8 * dt);
        this.vy = Math.min(P.maxFallSpeed, this.vy + P.gravity * dt);
        moveBody(g, this, dt);
        return;
      }
      case 'hang': return this.stepHang(w, inp, pr);
      case 'climb': return this.stepClimb(w);
      case 'hurt': {
        this.hurtT -= dt;
        this.vx = approach(this.vx, 0, P.groundDecel * dt);
        this.physics(w, dt);
        if (this.hurtT <= 0 && this.state === 'hurt') this.setState(this.onGround ? 'idle' : 'fall');
        return;
      }
      case 'jump': case 'fall': return this.stepAir(w, dt, inp, pr, dir);
      case 'combat': return this.stepCombat(w, dt, inp, pr, dir);
      default: return this.stepGround(w, dt, inp, pr, dir);
    }
  }

  // ---------------------------------------------------------------- ground
  private stepGround(w: World, dt: number, inp: Input, pr: Input, dir: number): void {
    const g = w.grid;
    if (this.hasSword && this.state !== 'crouch' && w.engagedGuard() && this.landT <= 0) {
      this.setState('combat');
      return this.stepCombat(w, dt, inp, pr, dir);
    }
    if (this.state === 'crouch') {
      const canStand = !g.bodyHits(this, this.x, this.y, P.height);
      if (!inp.down && canStand && this.landT <= 0) {
        this.h = P.height; this.setState('idle');
      } else {
        if (dir !== 0 && this.landT <= 0) {
          this.face = dir as 1 | -1;
          this.vx = approach(this.vx, dir * P.crawlSpeed, P.groundAccel * dt);
          this.stopAtEdge(w);
        } else this.vx = approach(this.vx, 0, P.groundDecel * dt);
        this.physics(w, dt);
        return;
      }
    }
    if (this.landT > 0) {
      this.vx = approach(this.vx, 0, P.groundDecel * 2 * dt);
      this.physics(w, dt);
      return;
    }
    if (pr.down || (inp.down && this.state === 'idle')) {
      if (Math.abs(this.vx) < 30 && this.tryClimbDown(w)) return;
      this.h = P.crouchHeight;
      this.setState('crouch');
      this.vx *= 0.4;
      w.emit({ type: 'sfx', name: 'step' });
      this.physics(w, dt);
      return;
    }
    if (this.jumpBuf > 0) { this.doJump(w, dir); this.physics(w, dt); return; }
    if (pr.attack && this.hasSword) {
      this.setState('combat');
      this.startAttack(w);
      this.physics(w, dt);
      return;
    }
    this.careful = inp.block;
    if (dir !== 0) {
      if (dir !== this.face) {
        this.face = dir as 1 | -1;
        this.holdT = 0;
        if (Math.abs(this.vx) > P.walkSpeed) this.vx *= 0.3; // skid when turning at speed
      }
      this.holdT += dt;
      const target = this.careful ? P.carefulSpeed : this.holdT >= P.runDelay ? P.runSpeed : P.walkSpeed;
      const accel = Math.abs(this.vx) > target ? P.groundDecel : P.groundAccel;
      this.vx = approach(this.vx, dir * target, accel * dt);
      if (this.careful) this.stopAtEdge(w);
      this.setState(Math.abs(this.vx) > P.walkSpeed + 8 ? 'run' : 'walk');
    } else {
      this.holdT = 0;
      this.vx = approach(this.vx, 0, P.groundDecel * dt);
      if (this.vx === 0) this.setState('idle');
    }
    this.physics(w, dt);
    if (this.onGround && Math.abs(this.vx) > 5) {
      this.stepT -= dt;
      if (this.stepT <= 0) {
        this.stepT = this.state === 'run' ? 0.2 : this.careful ? 0.5 : 0.32;
        w.emit({ type: 'sfx', name: 'step' });
      }
    }
  }

  /** Careful walking and crawling never step off an edge. */
  private stopAtEdge(w: World) {
    const g = w.grid;
    const row = Math.floor((this.y + 1) / TILE);
    const front = this.x + this.face * (this.w / 2 - 3) + this.vx / 120;
    if (!g.solid(Math.floor(front / TILE), row) && Math.sign(this.vx) === this.face) this.vx = 0;
  }

  private doJump(w: World, dir: number) {
    this.jumpBuf = 0; this.coyote = 0; this.assistX = null;
    this.h = P.height;
    if (this.state === 'run' || Math.abs(this.vx) > P.walkSpeed + 15) {
      this.jumpKind = 'run';
      this.vx = this.face * P.runJumpVx; this.vy = -P.runJumpVy;
    } else if (dir !== 0) {
      this.face = dir as 1 | -1;
      this.jumpKind = 'stand';
      this.vx = this.face * P.standJumpVx; this.vy = -P.standJumpVy;
    } else {
      this.jumpKind = 'up';
      this.vx = 0; this.vy = -P.jumpUpVy;
      this.assistX = this.findAssist(w);
      // a ledge is just ahead: first take a small step under it, then spring up
      if (this.assistX !== null) {
        if (Math.abs(this.assistX - this.x) <= 1) this.x = this.assistX;
        else { this.jumpPrep = true; this.vy = 0; }
      }
    }
    this.onGround = false;
    this.fallStartY = this.y;
    this.setState('jump');
    w.emit({ type: 'sfx', name: 'jump' });
  }

  /** When jumping straight up near a wall with a ledge above, drift into position. */
  private findAssist(w: World): number | null {
    const g = w.grid;
    const front = this.x + this.face * this.w / 2;
    const c = Math.floor((front + this.face * P.jumpUpAssist) / TILE);
    const faceX = this.face > 0 ? c * TILE : (c + 1) * TILE;
    const gap = (faceX - front) * this.face;
    if (gap < -1 || gap > P.jumpUpAssist) return null;
    const reachTop = this.y - this.h - (P.jumpUpVy * P.jumpUpVy) / (2 * P.gravity) - P.grabAbove;
    for (let r = Math.floor(reachTop / TILE); r * TILE <= this.y - this.h + P.grabBelow; r++) {
      if (g.staticSolid(c, r) && !g.solid(c, r - 1)) return faceX - this.face * (this.w / 2 + 0.01);
    }
    return null;
  }

  // ---------------------------------------------------------------- air
  private stepAir(w: World, dt: number, inp: Input, pr: Input, dir: number): void {
    if (this.state === 'fall' && this.coyote > 0 && this.jumpBuf > 0) {
      this.doJump(w, dir);
    }
    if (this.jumpPrep && this.assistX !== null) {
      const d = this.assistX - this.x;
      const stepX = Math.sign(d) * Math.min(Math.abs(d), 140 * dt);
      if (!w.grid.bodyHits(this, this.x + stepX, this.y)) this.x += stepX;
      if (Math.abs(d) <= 140 * dt || this.st > 0.2) {
        this.jumpPrep = false; this.vy = -P.jumpUpVy; this.onGround = false; this.fallStartY = this.y;
      }
      return;
    }
    this.vy = Math.min(P.maxFallSpeed, this.vy + P.gravity * dt);
    if (this.jumpKind === 'up' && this.assistX !== null) {
      this.vx = 0;
    } else if (dir !== 0 && dir === -Math.sign(this.vx)) {
      this.vx = approach(this.vx, 0, P.airBrake * dt);
    }
    if (this.vy < 0) this.fallStartY = Math.min(this.fallStartY, this.y);
    else this.fallStartY = Math.min(this.fallStartY, this.y);
    if (this.vy > -P.grabMaxRise && this.noGrabT <= 0) {
      if (this.tryGrab(w, this.face) || (inp.jump && this.tryGrab(w, -this.face as 1 | -1))) return;
    }
    const wasRising = this.vy < 0;
    const res = moveBody(w.grid, this, dt);
    if (res.hitX) this.vx = 0;
    if (res.landed || this.onGround) return this.land(w);
    if (wasRising && this.vy >= 0) this.setState('fall');
    else if (this.vy >= 0 && this.state === 'jump') this.setState('fall');
  }

  private tryGrab(w: World, d: 1 | -1): boolean {
    const g = w.grid;
    const hands = this.y - this.h;
    const front = this.x + d * this.w / 2;
    const c = Math.floor((front + d * P.grabReach) / TILE);
    const faceX = d > 0 ? c * TILE : (c + 1) * TILE;
    const gap = (faceX - front) * d;
    if (gap < -1.5 || gap > P.grabReach) return false;
    for (let r = Math.floor((hands - P.grabBelow) / TILE); r <= Math.floor((hands + P.grabAbove) / TILE) + 1; r++) {
      const top = r * TILE;
      if (hands < top - P.grabAbove || hands > top + P.grabBelow) continue;
      if (!g.staticSolid(c, r) || g.solid(c, r - 1)) continue;
      const hx = faceX - d * (this.w / 2 + 0.01);
      const hy = top + P.hangDepth;
      if (g.boxHits(hx - this.w / 2, top + 1, hx + this.w / 2, hy)) continue;
      this.x = hx; this.y = hy; this.vx = 0; this.vy = 0; this.face = d; this.onGround = false;
      this.hang = { cx: c, row: r, ledgeTop: top };
      this.fallStartY = hy;
      this.setState('hang');
      w.emit({ type: 'sfx', name: 'grab' });
      return true;
    }
    return false;
  }

  private land(w: World) {
    const dist = this.y - this.fallStartY;
    this.vy = 0;
    this.h = P.height;
    this.assistX = null;
    if (dist >= P.lethalFall) {
      w.emit({ type: 'fx', name: 'dust', x: this.x, y: this.y });
      this.die(w, 'fall');
      return;
    }
    if (dist >= P.safeFall) {
      w.emit({ type: 'fx', name: 'dust', x: this.x, y: this.y });
      w.emit({ type: 'sfx', name: 'thud' });
      this.vx = 0;
      const wasInv = this.invuln; this.invuln = 0;
      this.damage(w, 1, 0, 'fall');
      if (!this.dead) { this.invuln = Math.max(wasInv, 0.3); this.h = P.crouchHeight; this.setState('crouch'); this.landT = 0.55; }
      return;
    }
    w.emit({ type: 'sfx', name: dist > 30 ? 'land' : 'step' });
    if (dist > 30) w.emit({ type: 'fx', name: 'dust', x: this.x, y: this.y });
    if (this.jumpKind === 'run' && Math.abs(this.vx) > P.walkSpeed) {
      this.vx = this.face * P.runSpeed * 0.85;
      this.holdT = P.runDelay;
      this.setState('run');
    } else {
      this.vx = 0;
      if (dist > 52) { this.landT = P.landStun; }
      this.setState('idle');
    }
    this.jumpKind = 'drop';
  }

  // ---------------------------------------------------------------- ledges
  private stepHang(w: World, inp: Input, pr: Input) {
    const g = w.grid;
    const { cx, row } = this.hang;
    if (!g.staticSolid(cx, row)) { this.letGo(); return; }
    if (g.tile(cx, row) === T_LOOSE) w.triggerLoose(cx, row);
    if (pr.down || (inp.down && this.st > 0.25)) { this.letGo(); return; }
    if (this.st > 0.12 && (pr.jump || (inp.jump && this.st > 0.3))) this.tryClimb(w);
  }

  private letGo() {
    this.setState('fall');
    this.vy = 0; this.vx = 0;
    this.fallStartY = this.y;
    this.jumpKind = 'drop';
    this.noGrabT = 0.2; // don't catch the same ledge again
  }

  tryClimb(w: World): boolean {
    const g = w.grid;
    const { cx, ledgeTop } = this.hang;
    const d = this.face;
    const faceX = d > 0 ? cx * TILE : (cx + 1) * TILE;
    const tx = faceX + d * (this.w / 2 + 1);
    // the space above the hanging body must be open, and the top of the ledge too
    const pathFree = !g.boxHits(this.x - this.w / 2, ledgeTop - P.crouchHeight, this.x + this.w / 2, ledgeTop);
    const standFree = !g.boxHits(tx - this.w / 2, ledgeTop - P.height, tx + this.w / 2, ledgeTop);
    const crouchFree = !g.boxHits(tx - this.w / 2, ledgeTop - P.crouchHeight, tx + this.w / 2, ledgeTop);
    if (!pathFree || (!standFree && !crouchFree)) {
      if (this.st > 0.3) { w.emit({ type: 'blocked', x: tx, y: ledgeTop }); this.st = 0.12; }
      return false;
    }
    this.climbFrom = { x: this.x, y: this.y };
    this.climbTo = { x: tx, y: ledgeTop, crouch: !standFree };
    this.climbDown = false;
    this.setState('climb');
    w.emit({ type: 'sfx', name: 'climb' });
    return true;
  }

  tryClimbDown(w: World): boolean {
    const g = w.grid;
    if (!this.onGround) return false;
    const row = Math.round(this.y / TILE);
    if (Math.abs(this.y - row * TILE) > 0.5) return false;
    let best: { e: number; d: 1 | -1; dist: number } | null = null;
    for (const e of [Math.floor(this.x / TILE) * TILE, Math.ceil(this.x / TILE) * TILE]) {
      const dist = Math.abs(this.x - e);
      if (dist > P.edgeClimbRange) continue;
      const lc = e / TILE - 1, rc = e / TILE;
      let d: 1 | -1 | 0 = 0;
      if (g.staticSolid(lc, row) && !g.solid(rc, row)) d = 1;
      else if (!g.solid(lc, row) && g.staticSolid(rc, row)) d = -1;
      if (!d) continue;
      const hx = e + d * (this.w / 2 + 0.01);
      const hy = row * TILE + P.hangDepth;
      if (g.boxHits(hx - this.w / 2, row * TILE - P.height, hx + this.w / 2, hy)) continue;
      if (!best || dist < best.dist) best = { e, d, dist };
    }
    if (!best) return false;
    const { e, d } = best;
    this.climbFrom = { x: this.x, y: this.y };
    this.climbTo = { x: e + d * (this.w / 2 + 0.01), y: row * TILE + P.hangDepth, crouch: false };
    this.hang = { cx: d > 0 ? e / TILE - 1 : e / TILE, row, ledgeTop: row * TILE };
    this.face = -d as 1 | -1;
    this.climbDown = true;
    this.vx = 0;
    this.setState('climb');
    w.emit({ type: 'sfx', name: 'climb' });
    return true;
  }

  private stepClimb(w: World) {
    const dur = this.climbDown ? P.climbDownTime : P.climbTime;
    const t = Math.min(1, this.st / dur);
    const f = this.climbFrom, to = this.climbTo;
    if (!this.climbDown) {
      // up first, then over the edge
      const a = Math.min(1, t / 0.6), b = Math.max(0, (t - 0.6) / 0.4);
      this.y = f.y + (to.y - f.y) * ease(a);
      this.x = f.x + (to.x - f.x) * ease(b);
    } else {
      const a = Math.min(1, t / 0.35), b = Math.max(0, (t - 0.35) / 0.65);
      this.x = f.x + (to.x - f.x) * ease(a);
      this.y = f.y + (to.y - f.y) * ease(b);
    }
    if (t >= 1) {
      this.x = to.x; this.y = to.y; this.vx = 0; this.vy = 0;
      if (this.climbDown) {
        this.onGround = false;
        this.fallStartY = this.y;
        this.setState('hang');
      } else {
        this.onGround = true;
        this.fallStartY = this.y;
        if (to.crouch) { this.h = P.crouchHeight; this.setState('crouch'); }
        else { this.h = P.height; this.setState('idle'); }
      }
    }
  }

  // ---------------------------------------------------------------- fighting
  startAttack(w: World) {
    if (this.atkPhase !== 'none' || this.stagger > 0) return;
    this.atkPhase = 'windup'; this.atkT = 0; this.struck = false; this.atkSerial++;
    this.blockT = 0;
    w.emit({ type: 'sfx', name: 'swing' });
  }

  private stepCombat(w: World, dt: number, inp: Input, pr: Input, dir: number): void {
    const target = w.engagedGuard();
    if (target && this.atkPhase === 'none') this.face = target.x > this.x ? 1 : -1;
    advanceAttack(this, dt, COMBAT.playerWindup, COMBAT.playerActive, COMBAT.playerRecover);
    if (!target && this.atkPhase === 'none' && this.st > 0.15) {
      this.setState('idle');
      return this.stepGround(w, dt, inp, pr, dir);
    }
    const busy = this.atkPhase !== 'none' || this.stagger > 0;
    if (!busy) {
      if (pr.attack && this.hasSword) this.startAttack(w);
      else if (pr.block && this.blockCd <= 0 && this.hasSword) {
        this.blockT = COMBAT.parryWindow;
        this.blockCd = COMBAT.parryWindow + COMBAT.blockCooldown;
        w.emit({ type: 'sfx', name: 'block' });
      } else if (this.jumpBuf > 0) {
        this.setState('idle');
        this.doJump(w, dir);
        this.physics(w, dt);
        return;
      }
    }
    const moving = !busy && this.blockT <= 0 && dir !== 0;
    this.vx = approach(this.vx, moving ? dir * P.combatSpeed : 0, P.groundDecel * dt);
    // never shuffle off a ledge mid-fight
    if (moving) this.stopAtEdgeDir(w, dir);
    this.physics(w, dt);
  }

  private stopAtEdgeDir(w: World, dir: number) {
    const row = Math.floor((this.y + 1) / TILE);
    const front = this.x + dir * (this.w / 2 - 3) + this.vx / 120;
    if (!w.grid.solid(Math.floor(front / TILE), row)) this.vx = 0;
  }

  // ---------------------------------------------------------------- shared
  private physics(w: World, dt: number) {
    const wasGround = this.onGround;
    this.vy = Math.min(P.maxFallSpeed, this.vy + P.gravity * dt);
    moveBody(w.grid, this, dt);
    if (wasGround && !this.onGround && this.state !== 'dead') {
      // walked off an edge
      this.coyote = this.state === 'combat' ? 0 : P.coyoteTime;
      this.jumpKind = Math.abs(this.vx) > P.walkSpeed + 15 ? 'run' : 'drop';
      this.fallStartY = this.y;
      this.h = P.height;
      this.atkPhase = 'none';
      if (this.state !== 'hurt') this.setState('fall');
    }
  }
}

export function approach(v: number, target: number, amount: number) {
  if (v < target) return Math.min(target, v + amount);
  if (v > target) return Math.max(target, v - amount);
  return v;
}

function ease(t: number) { return t * t * (3 - 2 * t); }
