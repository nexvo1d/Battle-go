import { COMBAT, GUARDS, PLAYER, TILE, type GuardKind } from '../config';
import { advanceAttack, type AtkPhase, type Fighter } from './combat';
import { moveBody, type Body } from './grid';
import { approach } from './player';
import type { World } from './world';

export type GState = 'wait' | 'watch' | 'approach' | 'attack' | 'block' | 'hurt' | 'dead';

/**
 * A palace guard. Only notices the hero with a clear line of sight on the same floor,
 * never walks off an edge or through a wall.
 */
export class Guard implements Body, Fighter {
  x: number; y: number; w = 10; h = PLAYER.height; vx = 0; vy = 0; onGround = true;
  face: 1 | -1;
  state: GState = 'wait';
  st = 0;
  hp: number;
  readonly k: GuardKind;
  atkPhase: AtkPhase = 'none'; atkT = 0; struck = false; comboLeft = 0;
  blockT = 0; invuln = 0; stagger = 0; hurtT = 0;
  thinkT = 0.4;
  alert = false; lostT = 0;
  seenSerial = 0;
  deadT = 0;

  constructor(readonly id: string, readonly kind: 'normal' | 'fast' | 'boss', x: number, y: number, face: 1 | -1) {
    this.x = x; this.y = y; this.face = face;
    this.k = GUARDS[kind];
    this.hp = this.k.hp;
  }

  get dead() { return this.state === 'dead'; }

  setState(s: GState) { if (this.state !== s) { this.state = s; this.st = 0; } }

  /** Line of sight to the hero: same floor, no stone or closed gate between. */
  canSee(w: World, maxFront = COMBAT.sightFront, maxBack = COMBAT.sightBack): boolean {
    const p = w.player;
    if (p.dead) return false;
    if (Math.abs(p.y - this.y) > 6) return false;
    const dx = p.x - this.x;
    const ahead = Math.sign(dx) === this.face;
    if (Math.abs(dx) > (ahead || this.alert ? maxFront : maxBack)) return false;
    return w.clearLine(this.x, p.x, this.y - 14);
  }

  hurt(w: World, dir: number) {
    this.hp--;
    this.atkPhase = 'none';
    this.blockT = 0;
    this.alert = true;
    w.emit({ type: 'sfx', name: 'hit' });
    w.emit({ type: 'fx', name: 'spark', x: this.x, y: this.y - 18 });
    if (this.hp <= 0) {
      this.setState('dead');
      this.vx = dir * 40;
      w.emit({ type: 'sfx', name: 'guardDie' });
      w.guardDied(this);
      return;
    }
    this.setState('hurt');
    this.hurtT = 0.38;
    this.invuln = 0.2;
    this.vx = dir * COMBAT.knockback;
  }

  step(w: World, dt: number) {
    this.st += dt;
    this.blockT = Math.max(0, this.blockT - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.stagger = Math.max(0, this.stagger - dt);
    const p = w.player;
    if (this.state === 'dead') {
      this.deadT += dt;
      this.vx = approach(this.vx, 0, 200 * dt);
      this.physics(w, dt);
      return;
    }
    const sees = this.canSee(w);
    if (sees) {
      this.lostT = 0;
      if (!this.alert) {
        this.alert = true;
        this.thinkT = 0.5;
        w.emit({ type: 'sfx', name: 'alert' });
      }
    } else if (this.alert) {
      this.lostT += dt;
      if (this.lostT > 1.4 || p.dead) { this.alert = false; this.setState('watch'); this.atkPhase = 'none'; }
    }

    if (this.state === 'hurt') {
      this.hurtT -= dt;
      this.vx = approach(this.vx, 0, 400 * dt);
      this.physics(w, dt);
      if (this.hurtT <= 0) this.setState('approach');
      return;
    }

    if (!this.alert) {
      // wait ⇄ watch: stand still, now and then look the other way
      this.vx = approach(this.vx, 0, 400 * dt);
      if (this.state !== 'wait' && this.state !== 'watch') this.setState('wait');
      if (this.state === 'wait' && this.st > 2.8) { this.setState('watch'); this.face = -this.face as 1 | -1; }
      else if (this.state === 'watch' && this.st > 1.6) { this.setState('wait'); this.face = -this.face as 1 | -1; }
      this.physics(w, dt);
      return;
    }

    const dx = p.x - this.x;
    const dist = Math.abs(dx);
    if (this.atkPhase === 'none' && dist > 2) this.face = dx > 0 ? 1 : -1;

    // swing in progress
    if (this.atkPhase !== 'none') {
      const entered = advanceAttack(this, dt, this.comboLeft < this.k.combo - 1 ? this.k.windup * 0.6 : this.k.windup, this.k.active, this.k.recover);
      if (entered === 'active') w.emit({ type: 'sfx', name: 'swing' });
      if (entered === 'none' && this.comboLeft > 0 && dist <= COMBAT.reach + 4) {
        this.comboLeft--;
        this.atkPhase = 'windup'; this.atkT = 0; this.struck = false;
      }
      this.setState('attack');
      this.vx = approach(this.vx, 0, 400 * dt);
      this.physics(w, dt);
      return;
    }
    if (this.stagger > 0) { this.vx = approach(this.vx, 0, 400 * dt); this.physics(w, dt); return; }

    // react to the hero winding up a strike: maybe raise the sword
    if (p.atkPhase === 'windup' && p.atkSerial !== this.seenSerial && dist < COMBAT.reach + 14) {
      this.seenSerial = p.atkSerial;
      if (w.rand() < this.k.blockChance) {
        this.blockT = 0.34;
        w.emit({ type: 'sfx', name: 'block' });
      }
    }
    if (this.blockT > 0) {
      this.setState('block');
      this.vx = approach(this.vx, 0, 400 * dt);
      this.physics(w, dt);
      return;
    }

    // footwork
    let want = 0;
    if (!sees) want = 0;
    else if (dist > COMBAT.reach - 3) want = this.face;
    else if (dist < COMBAT.minSeparation + 4) want = -this.face;
    if (want !== 0 && !this.canStep(w, want)) want = 0;
    this.vx = approach(this.vx, want * this.k.speed * (want === this.face ? 1 : 0.7), 500 * dt);
    this.setState('approach');

    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = this.k.think * (0.7 + w.rand() * 0.6);
      if (sees && dist <= COMBAT.reach + 2 && !p.dead && w.rand() < 0.8) {
        this.atkPhase = 'windup'; this.atkT = 0; this.struck = false;
        this.comboLeft = this.k.combo - 1;
        this.setState('attack');
      }
    }
    this.physics(w, dt);
  }

  /** Is there floor ahead and no wall? Guards never walk into pits. */
  canStep(w: World, dir: number): boolean {
    const g = w.grid;
    const front = this.x + dir * (this.w / 2 + 3);
    const row = Math.floor((this.y + 1) / TILE);
    if (!g.solid(Math.floor(front / TILE), row)) return false;
    if (g.boxHits(front - 1, this.y - this.h, front + 1, this.y - 0.5)) return false;
    return true;
  }

  private physics(w: World, dt: number) {
    this.vy = Math.min(600, this.vy + 1400 * dt);
    // guards stop at edges even when knocked back
    if (this.vx !== 0 && this.state !== 'dead' && !this.canStep(w, Math.sign(this.vx))) this.vx = 0;
    moveBody(w.grid, this, dt);
  }
}
