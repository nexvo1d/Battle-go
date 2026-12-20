import { TILE, TRAPS } from '../config';
import { Grid, T_EMPTY, T_LOOSE } from './grid';

/** A floor slab that shakes when stood on, then drops. */
export class Loose {
  state: 'still' | 'shake' | 'gone' = 'still';
  t = 0;
  constructor(readonly id: string, readonly cx: number, readonly cy: number) {}
  trigger() {
    if (this.state === 'still') { this.state = 'shake'; this.t = 0; return true; }
    return false;
  }
  /** returns true on the step it drops */
  step(g: Grid, dt: number): boolean {
    if (this.state !== 'shake') return false;
    this.t += dt;
    if (this.t >= TRAPS.looseShake) {
      this.state = 'gone';
      g.set(this.cx, this.cy, T_EMPTY);
      return true;
    }
    return false;
  }
  reset(g: Grid) { this.state = 'still'; this.t = 0; g.set(this.cx, this.cy, T_LOOSE); }
}

/** A falling slab. Breaks into rubble when it lands. */
export class Debris {
  x: number; y: number; vy = 0; done = false; landedAt: { x: number; y: number } | null = null;
  constructor(cx: number, cy: number) { this.x = cx * TILE + TILE / 2; this.y = cy * TILE + TILE; }
  step(g: Grid, dt: number) {
    this.vy = Math.min(600, this.vy + TRAPS.debrisGravity * dt);
    const ny = this.y + this.vy * dt;
    const cx = Math.floor(this.x / TILE);
    if (g.staticSolid(cx, Math.floor(ny / TILE))) {
      this.y = Math.floor(ny / TILE) * TILE;
      this.done = true;
      this.landedAt = { x: this.x, y: this.y };
    } else this.y = ny;
    if (this.y > g.h * TILE + 64) this.done = true;
  }
}

function cycle(t: number, a: number, b: number, c: number): 0 | 1 | 2 {
  const p = ((t % (a + b + c)) + (a + b + c)) % (a + b + c);
  return p < a ? 0 : p < a + b ? 1 : 2;
}

/** Floor spikes: down → warning (tips show) → up (deadly) → down. */
export class Spikes {
  phase: 0 | 1 | 2 = 0;
  constructor(readonly id: string, readonly cx: number, readonly cy: number, readonly offset = 0) {}
  update(time: number) { this.phase = cycle(time + this.offset, TRAPS.spikeDown, TRAPS.spikeWarn, TRAPS.spikeUp); }
  get deadly() { return this.phase === 2; }
  /** x-range on the floor that is deadly */
  get x0() { return this.cx * TILE + 2; }
  get x1() { return this.cx * TILE + TILE - 2; }
  get floorY() { return (this.cy + 1) * TILE; }
}

/** Slicing blades across a corridor: open → warning glint → shut (deadly). */
export class Slicer {
  phase: 0 | 1 | 2 = 0;
  constructor(readonly id: string, readonly cx: number, readonly top: number, readonly bottom: number, readonly offset = 0) {}
  update(time: number) { this.phase = cycle(time + this.offset, TRAPS.slicerOpen, TRAPS.slicerWarn, TRAPS.slicerShut); }
  get deadly() { return this.phase === 2; }
  get x0() { return this.cx * TILE + 4; }
  get x1() { return this.cx * TILE + TILE - 4; }
}

/** An iron gate that hangs from the ceiling and rises when opened. */
export class Gate {
  /** 0 = shut, 1 = fully raised */
  open: number;
  target: number;
  holdLeft = 0;
  permanent = false;
  constructor(readonly id: string, readonly key: string, readonly cx: number, readonly top: number, readonly bottom: number, startOpen = false) {
    this.open = startOpen ? 1 : 0;
    this.target = this.open;
  }
  get rows() { return this.bottom - this.top + 1; }
  /** bottom edge of the bars in px */
  get edgeY() { return this.top * TILE + (1 - this.open) * this.rows * TILE; }
  trigger(hold: number | undefined) {
    if (hold === undefined) { this.permanent = true; this.target = 1; }
    else { this.target = 1; this.holdLeft = Math.max(this.holdLeft, hold); }
  }
  /**
   * occupied(row) tells whether a body is in that tile row of the gate column;
   * a closing gate waits instead of crushing anyone.
   */
  step(g: Grid, dt: number, occupied: (row: number) => boolean): 'opening' | 'closing' | null {
    let moving: 'opening' | 'closing' | null = null;
    if (!this.permanent && this.target === 1 && this.open >= 1) {
      this.holdLeft -= dt;
      if (this.holdLeft <= 0) this.target = 0;
    }
    if (this.open < this.target) {
      this.open = Math.min(1, this.open + TRAPS.gateOpenSpeed * dt);
      moving = 'opening';
    } else if (this.open > this.target) {
      const next = Math.max(0, this.open - TRAPS.gateCloseSpeed * dt);
      const edge = this.top * TILE + (1 - next) * this.rows * TILE;
      const row = Math.floor((edge - 2) / TILE);
      if (!occupied(row)) { this.open = next; moving = 'closing'; }
    }
    this.applyDyn(g);
    return moving;
  }
  applyDyn(g: Grid) {
    const edge = this.edgeY;
    for (let r = this.top; r <= this.bottom; r++) g.setDyn(this.cx, r, r * TILE < edge - 3 ? 1 : 0);
  }
}

/** A locked wooden door: needs a key, then rises for good. */
export class Door {
  open = 0;
  opening = false;
  constructor(readonly id: string, readonly cx: number, readonly top: number, readonly bottom: number) {}
  step(g: Grid, dt: number) {
    if (this.opening && this.open < 1) this.open = Math.min(1, this.open + TRAPS.doorOpenSpeed * dt);
    const edge = this.top * TILE + (1 - this.open) * (this.bottom - this.top + 1) * TILE;
    for (let r = this.top; r <= this.bottom; r++) g.setDyn(this.cx, r, r * TILE < edge - 3 ? 1 : 0);
  }
}

/** A floor plate. Standing on it opens its gates. */
export class Plate {
  down = false;
  constructor(readonly id: string, readonly cx: number, readonly cy: number, readonly gates: string[], readonly hold: number | undefined) {}
  get x0() { return this.cx * TILE + 1; }
  get x1() { return this.cx * TILE + TILE - 1; }
  get floorY() { return (this.cy + 1) * TILE; }
}
