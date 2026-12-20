import { TILE } from '../config';

export const T_EMPTY = 0;
export const T_SOLID = 1;
export const T_LOOSE = 2;

/** An axis-aligned box. x = centre, y = feet (bottom edge). */
export interface Body {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  onGround: boolean;
}

/**
 * The level's collision grid. `t` holds the static tiles, `dyn` marks tiles blocked
 * by moving things (closed gates, locked doors).
 */
export class Grid {
  readonly t: Uint8Array;
  readonly dyn: Uint8Array;
  constructor(readonly w: number, readonly h: number) {
    this.t = new Uint8Array(w * h);
    this.dyn = new Uint8Array(w * h);
  }
  tile(cx: number, cy: number): number {
    if (cx < 0 || cx >= this.w || cy < 0) return T_SOLID;
    if (cy >= this.h) return T_EMPTY; // below the map: a bottomless fall
    return this.t[cy * this.w + cx];
  }
  set(cx: number, cy: number, v: number) {
    if (cx >= 0 && cx < this.w && cy >= 0 && cy < this.h) this.t[cy * this.w + cx] = v;
  }
  setDyn(cx: number, cy: number, v: number) {
    if (cx >= 0 && cx < this.w && cy >= 0 && cy < this.h) this.dyn[cy * this.w + cx] = v;
  }
  /** Static stone only (loose floors count). */
  staticSolid(cx: number, cy: number): boolean {
    return this.tile(cx, cy) !== T_EMPTY;
  }
  solid(cx: number, cy: number): boolean {
    if (this.tile(cx, cy) !== T_EMPTY) return true;
    if (cx < 0 || cx >= this.w || cy < 0 || cy >= this.h) return false;
    return this.dyn[cy * this.w + cx] !== 0;
  }
  solidPx(x: number, y: number): boolean {
    return this.solid(Math.floor(x / TILE), Math.floor(y / TILE));
  }
  /** Does a box (left, top, right, bottom in px) touch any solid tile? */
  boxHits(l: number, t: number, r: number, b: number): boolean {
    const c0 = Math.floor(l / TILE), c1 = Math.floor((r - 0.001) / TILE);
    const r0 = Math.floor(t / TILE), r1 = Math.floor((b - 0.001) / TILE);
    for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) if (this.solid(cx, cy)) return true;
    return false;
  }
  bodyHits(b: Body, x = b.x, y = b.y, h = b.h): boolean {
    return this.boxHits(x - b.w / 2, y - h, x + b.w / 2, y);
  }
}

/**
 * Move a body by its velocity for one fixed step, X first then Y, stopping at walls.
 * Steps are tiny (1/120 s) and speeds are capped, so a body moves far less than one tile
 * per step and can never pass through a wall or floor, whatever the frame rate.
 * Returns which sides were hit.
 */
export function moveBody(g: Grid, b: Body, dt: number): { hitX: boolean; hitCeil: boolean; landed: boolean } {
  let hitX = false, hitCeil = false, landed = false;
  const dx = b.vx * dt;
  if (dx !== 0) {
    const nx = b.x + dx;
    if (g.bodyHits(b, nx, b.y)) {
      // slide up to the wall face
      if (dx > 0) {
        const right = nx + b.w / 2;
        b.x = Math.floor(right / TILE) * TILE - b.w / 2 - 0.001;
      } else {
        const left = nx - b.w / 2;
        b.x = (Math.floor(left / TILE) + 1) * TILE + b.w / 2 + 0.001;
      }
      if (g.bodyHits(b)) b.x = nx - dx; // safety: never end inside a wall
      b.vx = 0;
      hitX = true;
    } else b.x = nx;
  }
  const dy = b.vy * dt;
  const wasGround = b.onGround;
  b.onGround = false;
  if (dy > 0) {
    const ny = b.y + dy;
    if (g.bodyHits(b, b.x, ny)) {
      b.y = Math.floor(ny / TILE) * TILE;
      if (g.bodyHits(b)) b.y = ny - dy;
      b.vy = 0;
      b.onGround = true;
      landed = !wasGround;
    } else b.y = ny;
  } else if (dy < 0) {
    const ny = b.y + dy;
    if (g.bodyHits(b, b.x, ny)) {
      const top = ny - b.h;
      b.y = (Math.floor(top / TILE) + 1) * TILE + b.h;
      if (g.bodyHits(b)) b.y = ny - dy;
      b.vy = 0;
      hitCeil = true;
    } else b.y = ny;
  }
  // still standing on something?
  if (!b.onGround && b.vy >= 0 && g.boxHits(b.x - b.w / 2, b.y, b.x + b.w / 2, b.y + 0.5)) {
    b.onGround = true;
    if (!wasGround) landed = true;
  }
  return { hitX, hitCeil, landed };
}
