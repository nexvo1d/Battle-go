/**
 * A scripted player for tests: it presses the same buttons a person would,
 * one fixed simulation step at a time, and fails loudly if it gets stuck or dies.
 */
import { COMBAT, SIM_STEP, TILE } from '../src/config';
import { noInput, type Input } from '../src/sim/input';
import { World } from '../src/sim/world';

export class Bot {
  hold: Input = noInput();
  t = 0;
  trace: string[] = [];
  constructor(public w: World) {}

  get p() { return this.w.player; }
  get col() { return Math.floor(this.p.x / TILE); }
  get row() { return Math.round(this.p.y / TILE); }

  where() {
    const p = this.p;
    return `t=${this.t.toFixed(2)} x=${p.x.toFixed(1)} (col ${this.col}) y=${p.y.toFixed(1)} (row ${this.row}) state=${p.state} hp=${p.hp} vx=${p.vx.toFixed(0)} status=${this.w.status}`;
  }

  tick() {
    this.w.step(SIM_STEP, this.hold);
    this.w.drain();
    this.t += SIM_STEP;
    if (this.w.status === 'dead') throw new Error(`Bot died (${this.p.deathCause}) at ${this.where()}\n${this.trace.slice(-12).join('\n')}`);
  }

  log(s: string) { this.trace.push(`${s} @ ${this.where()}`); }

  wait(sec: number) { for (let i = 0; i < sec / SIM_STEP; i++) this.tick(); return this; }

  until(cond: () => boolean, maxSec: number, what: string) {
    let n = 0;
    while (!cond()) {
      this.tick();
      if (++n * SIM_STEP > maxSec) throw new Error(`Bot timed out waiting for: ${what}\n${this.where()}\n${this.trace.slice(-12).join('\n')}`);
    }
    return this;
  }

  release() { this.hold = noInput(); this.tick(); return this; }

  press(k: keyof Input, extra: Partial<Input> = {}) {
    this.hold = { ...noInput(), ...extra, [k]: true };
    this.tick(); this.tick();
    this.hold = { ...noInput(), ...extra };
    this.tick();
    return this;
  }

  settle() {
    this.release();
    return this.until(() => this.w.status === 'complete' || this.p.onGround && Math.abs(this.p.vx) < 1 && ['idle', 'crouch', 'combat'].includes(this.p.state), 3, 'settle');
  }

  /** Walk (or run) to an exact x position. */
  goX(x: number, opts: { careful?: boolean; tol?: number } = {}) {
    this.log(`goX ${x.toFixed(1)}`);
    const tol = opts.tol ?? 1.5;
    for (let tries = 0; tries < 6; tries++) {
      const d = x - this.p.x;
      if (Math.abs(d) <= tol || this.w.status === 'complete') break;
      const dir = Math.sign(d);
      const fine = Math.abs(d) < 24 || opts.careful;
      this.hold = { ...noInput(), right: dir > 0, left: dir < 0, block: !!fine };
      const t0 = this.t;
      this.until(() => {
        const r = (x - this.p.x) * dir;
        const stop = (this.p.vx * this.p.vx) / (2 * 900);
        return this.w.status === 'complete' || r <= stop + 0.5 || (!!fine && Math.abs(this.p.vx) < 0.01 && this.t - t0 > 0.3);
      }, 30, `reach x=${x}`);
      this.settle();
    }
    return this;
  }

  goCol(c: number, opts: { careful?: boolean } = {}) { return this.goX(c * TILE + TILE / 2, opts); }

  /** Walk to the wall/edge face just before column c's left (dir=1) or right (dir=-1) side. */
  toFace(c: number, dir: 1 | -1) {
    const x = dir > 0 ? c * TILE - this.p.w / 2 - 0.5 : (c + 1) * TILE + this.p.w / 2 + 0.5;
    this.goX(x, { careful: true, tol: 1 });
    this.face(dir);
    return this;
  }

  face(dir: 1 | -1) {
    if (this.p.face !== dir) {
      this.hold = { ...noInput(), right: dir > 0, left: dir < 0, block: true };
      this.tick();
      this.settle();
    }
    return this;
  }

  /** Run toward dir and leap at the edge of the floor. Ends standing or hanging (then climbs). */
  runJump(dir: 1 | -1, opts: { climb?: boolean } = {}) {
    this.log(`runJump ${dir}`);
    this.hold = { ...noInput(), right: dir > 0, left: dir < 0 };
    const g = this.w.grid;
    this.until(() => {
      const row = Math.round(this.p.y / TILE);
      const front = this.p.x + dir * (this.p.w / 2);
      const ahead = front + dir * 3;
      return this.p.onGround && !g.solid(Math.floor(ahead / TILE), row);
    }, 20, 'reach edge');
    if (this.p.state !== 'run') throw new Error(`runJump without run-up: ${this.where()}`);
    this.hold = { ...noInput(), right: dir > 0, left: dir < 0, jump: true };
    this.tick(); this.tick();
    this.hold = { ...noInput(), right: dir > 0, left: dir < 0 };
    this.until(() => (this.p.onGround && this.p.state !== 'jump') || this.p.state === 'hang', 4, 'land after run jump');
    this.release();
    if ((this.p.state as string) === 'hang' && opts.climb !== false) this.climb();
    return this.settle();
  }

  /** Short hop forward. */
  hop(dir: 1 | -1) {
    this.log(`hop ${dir}`);
    this.hold = { ...noInput(), right: dir > 0, left: dir < 0, jump: true };
    this.tick(); this.tick();
    this.hold = noInput();
    this.until(() => (this.p.onGround && this.p.state !== 'jump') || this.p.state === 'hang', 4, 'land after hop');
    if (this.p.state === 'hang') this.climb();
    return this.settle();
  }

  /** Jump straight up, catch the ledge above, climb onto it. */
  jumpUp() {
    this.log('jumpUp');
    this.settle();
    this.press('jump');
    this.until(() => this.p.state === 'hang' || (this.p.onGround && this.p.state !== 'jump' && this.t > 0), 3, 'catch ledge');
    if (this.p.state !== 'hang') throw new Error(`jumpUp did not catch a ledge: ${this.where()}`);
    return this.climb();
  }

  climb() {
    this.log('climb');
    this.wait(0.2);
    this.press('jump');
    this.until(() => this.p.state !== 'climb' && this.p.state !== 'hang', 3, 'climb up');
    return this.settle();
  }

  /** At an edge: climb down to hang, then drop. */
  climbDownDrop() {
    this.log('climbDown');
    this.settle();
    this.press('down');
    this.until(() => this.p.state === 'hang', 2, 'hang from edge');
    this.wait(0.2);
    this.press('down');
    this.until(() => this.p.onGround && this.p.state !== 'fall', 3, 'drop');
    return this.settle();
  }

  /** Crawl to column c. */
  crawlTo(c: number) {
    this.log(`crawl ${c}`);
    const x = c * TILE + TILE / 2;
    const dir = Math.sign(x - this.p.x);
    this.hold = { ...noInput(), down: true };
    this.wait(0.2);
    this.hold = { ...noInput(), down: true, right: dir > 0, left: dir < 0 };
    this.until(() => (x - this.p.x) * dir <= 1, 20, `crawl to ${c}`);
    this.hold = { ...noInput(), down: true };
    this.wait(0.1);
    this.release();
    return this.wait(0.3).settle();
  }

  /** Walk off an edge on purpose. */
  dropOff(dir: 1 | -1) {
    this.log(`dropOff ${dir}`);
    this.hold = { ...noInput(), right: dir > 0, left: dir < 0 };
    this.until(() => !this.p.onGround, 5, 'walk off');
    this.hold = noInput();
    this.until(() => this.p.onGround && this.p.state !== 'fall', 4, 'land');
    return this.settle();
  }

  waitFor(cond: () => boolean, maxSec = 10, what = 'condition') {
    this.hold = noInput();
    return this.until(cond, maxSec, what);
  }

  /** Sword fight the nearest guard until it falls: parry its strikes, strike back. */
  fight(maxSec = 40) {
    this.log('fight');
    const start = this.t;
    let blocked = false;
    for (;;) {
      const g = this.w.guards.filter((g) => !g.dead && Math.abs(g.y - this.p.y) < 8).sort((a, b) => Math.abs(a.x - this.p.x) - Math.abs(b.x - this.p.x))[0];
      if (!g || Math.abs(g.x - this.p.x) > 200) break;
      if (this.t - start > maxSec) throw new Error(`fight took too long: ${this.where()} guard hp ${g.hp} x ${g.x.toFixed(1)} y ${g.y} state ${g.state} alert ${g.alert} atk ${g.atkPhase} p.atk ${this.p.atkPhase} stagger ${this.p.stagger.toFixed(2)} hold ${JSON.stringify(this.hold)}`);
      const dist = Math.abs(g.x - this.p.x);
      const dir = Math.sign(g.x - this.p.x) as 1 | -1;
      let inp: Input = noInput();
      if (g.atkPhase === 'windup' && dist < COMBAT.reach + 6) {
        if (!blocked && g.atkT > g.k.windup * 0.35) { inp.block = true; blocked = true; }
      } else blocked = false;
      if (!inp.block && this.p.atkPhase === 'none' && this.p.stagger <= 0) {
        if (dist <= COMBAT.reach - 2 && (g.stagger > 0 || g.state === 'hurt' || g.atkPhase === 'recover' || g.atkPhase === 'none')) inp.attack = true;
        else if (dist > COMBAT.reach - 4) { inp.right = dir > 0; inp.left = dir < 0; }
      }
      // edge-triggered presses: release on alternate steps
      if ((inp.attack && this.hold.attack) || (inp.block && this.hold.block)) inp = noInput();
      this.hold = inp;
      this.tick();
    }
    this.log('fight won');
    return this.settle();
  }
}

export function runLevel(w: World, script: (b: Bot) => void, maxSec = 600) {
  const b = new Bot(w);
  script(b);
  b.until(() => w.status === 'complete', maxSec, 'level complete');
  return b;
}
