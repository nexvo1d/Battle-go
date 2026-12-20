import { COMBAT, PLAYER, TILE } from '../config';
import { makeGrid, parseLevel, type ParsedLevel } from '../levels/parse';
import type { HintId, LevelDef } from '../levels/types';
import { resolveStrike } from './combat';
import { Grid, T_LOOSE } from './grid';
import { Guard } from './guard';
import { noInput, type Input } from './input';
import { Player, type DeathCause } from './player';
import { Debris, Door, Gate, Loose, Plate, Slicer, Spikes } from './traps';

export type SfxName =
  | 'step' | 'jump' | 'land' | 'thud' | 'grab' | 'climb' | 'hurt' | 'die' | 'slash' | 'swing' | 'hit' | 'clang'
  | 'block' | 'alert' | 'guardDie' | 'crumble' | 'crash' | 'click' | 'gate' | 'gateShut' | 'unlock' | 'locked'
  | 'potion' | 'key' | 'sword' | 'checkpoint' | 'spikes' | 'slicer' | 'exit';

export type SimEvent =
  | { type: 'sfx'; name: SfxName; x?: number }
  | { type: 'fx'; name: 'dust' | 'spark' | 'debris'; x: number; y: number }
  | { type: 'shake'; amount: number }
  | { type: 'hint'; id: HintId }
  | { type: 'pickup'; item: string }
  | { type: 'checkpoint'; id: string }
  | { type: 'died'; cause: DeathCause }
  | { type: 'blocked'; x: number; y: number }
  | { type: 'complete' };

/** What survives a death: restored to this when the hero respawns at a checkpoint. */
export interface Persist {
  checkpoint: string | null;
  collected: string[];
  opened: string[];
  deadGuards: string[];
  keys: number;
  hasSword: boolean;
  maxHp: number;
}

export interface Item { id: string; kind: 'potion' | 'flask' | 'key' | 'sword'; cx: number; cy: number; taken: boolean }

export class World {
  readonly lvl: ParsedLevel;
  grid!: Grid;
  player = new Player();
  guards: Guard[] = [];
  loose: Loose[] = [];
  debris: Debris[] = [];
  rubble: { x: number; y: number }[] = [];
  spikes: Spikes[] = [];
  slicers: Slicer[] = [];
  gates: Gate[] = [];
  doors: Door[] = [];
  plates: Plate[] = [];
  items: Item[] = [];
  checkpoints: { id: string; cx: number; cy: number; lit: boolean }[] = [];
  events: SimEvent[] = [];
  /** hints already shown in this level (not reset by death) */
  hintsShown = new Set<string>();
  time = 0;
  status: 'play' | 'dead' | 'complete' = 'play';
  deadT = 0;
  persist: Persist;
  snapshot: Persist;
  private prevInput: Input = noInput();
  private seed: number;
  private trapSoundT = 0;
  private lockedHintT = 0;

  constructor(readonly def: LevelDef, start: Persist, seed = 1234) {
    this.lvl = parseLevel(def);
    this.seed = seed;
    this.snapshot = clonePersist(start);
    this.persist = clonePersist(start);
    this.build();
  }

  rand(): number {
    // mulberry32: deterministic, so tests replay exactly
    let t = (this.seed = (this.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  emit(e: SimEvent) { this.events.push(e); }
  drain(): SimEvent[] { const e = this.events; this.events = []; return e; }

  /** (Re)create everything from the level file plus what was saved at the checkpoint. */
  private build() {
    const L = this.lvl, P = this.persist;
    this.grid = makeGrid(L);
    this.loose = L.loose.map((l) => new Loose(l.id, l.cx, l.cy));
    this.debris = []; this.rubble = [];
    this.spikes = L.spikes.map((s) => new Spikes(s.id, s.cx, s.cy, s.offset));
    this.slicers = L.slicers.map((s) => new Slicer(s.id, s.cx, s.top, s.bottom, s.offset));
    this.gates = L.gates.map((g) => {
      const gate = new Gate(g.id, g.key, g.cx, g.top, g.bottom, g.open || P.opened.includes('gate:' + g.key));
      if (P.opened.includes('gate:' + g.key)) gate.permanent = true;
      gate.applyDyn(this.grid);
      return gate;
    });
    this.doors = L.doors.map((d) => {
      const door = new Door(d.id, d.cx, d.top, d.bottom);
      if (P.opened.includes(d.id)) { door.open = 1; door.opening = true; }
      door.step(this.grid, 0);
      return door;
    });
    this.plates = L.plates.map((p) => new Plate(p.id, p.cx, p.cy, p.gates, p.hold));
    this.items = L.items.map((i) => ({ ...i, taken: P.collected.includes(i.id) }));
    this.guards = L.guards
      .filter((g) => !P.deadGuards.includes(g.id))
      .map((g) => new Guard(g.id, g.kind, g.cx * TILE + TILE / 2, (g.cy + 1) * TILE, g.face));
    this.checkpoints = L.checkpoints.map((c) => ({ ...c, lit: c.id === P.checkpoint }));
    const pl = this.player;
    pl.hasSword = P.hasSword;
    pl.keys = P.keys;
    pl.maxHp = P.maxHp;
    pl.hp = P.maxHp;
    const cp = L.checkpoints.find((c) => c.id === P.checkpoint);
    const at = cp ?? L.spawn;
    pl.place(at.cx * TILE + TILE / 2, (at.cy + 1) * TILE);
    pl.face = 1;
    this.status = 'play';
    this.deadT = 0;
    this.prevInput = noInput();
  }

  /** Back to the last checkpoint after a death. */
  respawn() {
    this.persist = clonePersist(this.snapshot);
    this.build();
  }

  step(dt: number, input: Input) {
    const pr: Input = {
      left: input.left && !this.prevInput.left,
      right: input.right && !this.prevInput.right,
      jump: input.jump && !this.prevInput.jump,
      down: input.down && !this.prevInput.down,
      attack: input.attack && !this.prevInput.attack,
      block: input.block && !this.prevInput.block,
    };
    this.prevInput = { ...input };
    if (this.status === 'complete') return;
    this.time += dt;
    const p = this.player;
    const inp = this.status === 'play' ? input : noInput();

    // traps on a clock
    for (const s of this.spikes) {
      const before = s.phase; s.update(this.time);
      if (s.phase === 2 && before !== 2) this.nearSound('spikes', s.cx);
    }
    for (const s of this.slicers) {
      const before = s.phase; s.update(this.time);
      if (s.phase === 2 && before !== 2) this.nearSound('slicer', s.cx);
    }

    p.step(this, dt, inp, this.status === 'play' ? pr : noInput());
    for (const g of this.guards) g.step(this, dt);
    this.separate();
    this.fight();
    this.stepTraps(dt);
    if (this.status === 'play') this.interact();

    if (p.dead && this.status === 'play') { this.status = 'dead'; this.deadT = 0; }
    if (this.status === 'dead') this.deadT += dt;
    // fell out of the map
    if (p.y > this.lvl.h * TILE + 40 && !p.dead) p.die(this, 'fall');
  }

  private nearSound(name: SfxName, cx: number) {
    if (Math.abs(cx * TILE - this.player.x) < 220 && this.trapSoundT <= this.time) {
      this.trapSoundT = this.time + 0.15;
      this.emit({ type: 'sfx', name, x: cx * TILE });
    }
  }

  private separate() {
    const p = this.player;
    if (p.dead || p.state === 'hang' || p.state === 'climb') return;
    for (const g of this.guards) {
      if (g.dead) continue;
      const dx = p.x - g.x;
      if (Math.abs(dx) >= COMBAT.minSeparation || Math.abs(p.y - g.y) > 12) continue;
      const side = dx === 0 ? -g.face : Math.sign(dx);
      const nx = g.x + side * COMBAT.minSeparation;
      if (!this.grid.bodyHits(p, nx, p.y)) p.x = nx;
      else {
        const gx = p.x - side * COMBAT.minSeparation;
        if (!this.grid.bodyHits(g, gx, g.y)) g.x = gx;
      }
    }
  }

  private fight() {
    const p = this.player;
    for (const g of this.guards) {
      if (g.dead) continue;
      if (!p.dead) {
        const r = resolveStrike(g, p);
        if (r === 'hit') p.damage(this, 1, g.face, 'sword');
        else if (r === 'parried') {
          g.stagger = COMBAT.parryStagger; g.atkPhase = 'none';
          this.emit({ type: 'sfx', name: 'clang' });
          this.emit({ type: 'fx', name: 'spark', x: (p.x + g.x) / 2, y: p.y - 20 });
        }
      }
      const r2 = resolveStrike(p, g);
      if (r2 === 'hit') g.hurt(this, p.face);
      else if (r2 === 'parried') {
        p.stagger = COMBAT.parryStagger * 0.7; p.atkPhase = 'none';
        this.emit({ type: 'sfx', name: 'clang' });
        this.emit({ type: 'fx', name: 'spark', x: (p.x + g.x) / 2, y: p.y - 20 });
      }
    }
  }

  guardDied(g: Guard) {
    // a defeated guard stays defeated, even after a death before the next checkpoint
    if (!this.persist.deadGuards.includes(g.id)) this.persist.deadGuards.push(g.id);
    if (!this.snapshot.deadGuards.includes(g.id)) this.snapshot.deadGuards.push(g.id);
  }

  /** The nearest living guard close enough, on the same floor and in plain view, to fight. */
  engagedGuard(): Guard | null {
    const p = this.player;
    let best: Guard | null = null, bd = Infinity;
    for (const g of this.guards) {
      if (g.dead || Math.abs(g.y - p.y) > 6) continue;
      const d = Math.abs(g.x - p.x);
      if (d < COMBAT.engageRange && d < bd && this.clearLine(p.x, g.x, p.y - 14)) { best = g; bd = d; }
    }
    return best;
  }

  /** No stone or shut gate between two x positions at height y. */
  clearLine(x0: number, x1: number, y: number): boolean {
    const row = Math.floor(y / TILE);
    const a = Math.floor(Math.min(x0, x1) / TILE), b = Math.floor(Math.max(x0, x1) / TILE);
    for (let c = a; c <= b; c++) if (this.grid.solid(c, row)) return false;
    return true;
  }

  triggerLoose(cx: number, cy: number) {
    const l = this.loose.find((l) => l.cx === cx && l.cy === cy);
    if (l && l.trigger()) this.emit({ type: 'sfx', name: 'crumble', x: cx * TILE });
  }

  private bodyInBox(x0: number, y0: number, x1: number, y1: number): boolean {
    const bodies = [this.player, ...this.guards.filter((g) => !g.dead)];
    return bodies.some((b) => b.x + b.w / 2 > x0 && b.x - b.w / 2 < x1 && b.y > y0 && b.y - b.h < y1);
  }

  private stepTraps(dt: number) {
    const g = this.grid, p = this.player;
    // loose floors under the hero's feet (or under a guard)
    for (const b of [p, ...this.guards]) {
      if (!b.onGround) continue;
      const row = Math.round(b.y / TILE);
      for (let c = Math.floor((b.x - b.w / 2) / TILE); c <= Math.floor((b.x + b.w / 2 - 0.01) / TILE); c++)
        if (g.tile(c, row) === T_LOOSE) this.triggerLoose(c, row);
    }
    for (const l of this.loose) {
      if (l.step(g, dt)) {
        this.debris.push(new Debris(l.cx, l.cy));
        this.emit({ type: 'fx', name: 'debris', x: l.cx * TILE + 8, y: l.cy * TILE + 8 });
      }
    }
    for (const d of this.debris) {
      d.step(g, dt);
      if (!d.done && !p.dead && Math.abs(p.x - d.x) < 10 && d.y > p.y - p.h && d.y - 12 < p.y && d.vy > 120) {
        if (p.damage(this, 1, 0, 'debris')) { d.done = true; d.landedAt = null; }
        this.emit({ type: 'fx', name: 'debris', x: d.x, y: d.y });
      }
      if (d.done && d.landedAt) {
        this.rubble.push(d.landedAt);
        this.emit({ type: 'sfx', name: 'crash', x: d.x });
        this.emit({ type: 'fx', name: 'debris', x: d.landedAt.x, y: d.landedAt.y });
        this.emit({ type: 'shake', amount: 2 });
      }
    }
    this.debris = this.debris.filter((d) => !d.done);

    // pressure plates: the hero, a guard or fallen rubble keeps them down
    for (const pl of this.plates) {
      const was = pl.down;
      pl.down = [p, ...this.guards.filter((g) => !g.dead)].some(
        (b) => b.onGround && Math.abs(b.y - pl.floorY) < 1 && b.x + b.w / 2 > pl.x0 && b.x - b.w / 2 < pl.x1,
      ) || this.rubble.some((r) => Math.abs(r.y - pl.floorY) < 1 && r.x > pl.x0 - 2 && r.x < pl.x1 + 2);
      if (pl.down) {
        if (!was) this.emit({ type: 'sfx', name: 'click', x: pl.cx * TILE });
        for (const key of pl.gates) {
          for (const gate of this.gates.filter((gt) => gt.key === key)) {
            if (!was && gate.open < 0.99) this.emit({ type: 'sfx', name: 'gate', x: gate.cx * TILE });
            gate.trigger(pl.hold);
            if (pl.hold === undefined && !this.persist.opened.includes('gate:' + key)) this.persist.opened.push('gate:' + key);
          }
        }
      }
    }
    for (const gate of this.gates) {
      const x0 = gate.cx * TILE, x1 = x0 + TILE;
      const res = gate.step(g, dt, (row) => this.bodyInBox(x0, row * TILE, x1, row * TILE + TILE));
      if (res === 'closing' && gate.open === 0) this.emit({ type: 'sfx', name: 'gateShut', x: x0 });
    }
    for (const d of this.doors) d.step(g, dt);

    if (p.dead || p.state === 'hang' || p.state === 'climb') return;
    // spikes and blades
    for (const s of this.spikes) {
      if (s.deadly && p.x + p.w / 2 > s.x0 && p.x - p.w / 2 < s.x1 && p.y > s.floorY - 10 && p.y <= s.floorY + 0.5) {
        p.die(this, 'spikes');
        return;
      }
    }
    for (const s of this.slicers) {
      if (s.deadly && p.x + p.w / 2 > s.x0 && p.x - p.w / 2 < s.x1 && p.y > s.top * TILE && p.y - p.h < (s.bottom + 1) * TILE) {
        p.die(this, 'slicer');
        return;
      }
    }
  }

  private interact() {
    const p = this.player;
    if (p.dead) return;
    const near = (cx: number, cy: number, rx = 10) => Math.abs(p.x - (cx * TILE + TILE / 2)) < rx && p.y > cy * TILE - 2 && p.y - p.h < (cy + 1) * TILE + 2;
    for (const it of this.items) {
      if (it.taken || !near(it.cx, it.cy)) continue;
      it.taken = true;
      this.persist.collected.push(it.id);
      if (it.kind === 'potion') { p.hp = Math.min(p.maxHp, p.hp + 1); this.emit({ type: 'sfx', name: 'potion' }); }
      if (it.kind === 'flask') {
        p.maxHp = Math.min(PLAYER.maxHpCap, p.maxHp + 1); p.hp = p.maxHp; this.persist.maxHp = p.maxHp;
        this.emit({ type: 'sfx', name: 'potion' });
      }
      if (it.kind === 'key') { p.keys++; this.persist.keys = p.keys; this.emit({ type: 'sfx', name: 'key' }); }
      if (it.kind === 'sword') { p.hasSword = true; this.persist.hasSword = true; this.emit({ type: 'sfx', name: 'sword' }); }
      this.emit({ type: 'pickup', item: it.kind });
    }
    for (const c of this.checkpoints) {
      if (c.lit || !p.onGround || !near(c.cx, c.cy, 12)) continue;
      for (const o of this.checkpoints) o.lit = false;
      c.lit = true;
      this.persist.checkpoint = c.id;
      // healing at a checkpoint keeps retries fair
      p.hp = p.maxHp;
      this.snapshot = clonePersist(this.persist);
      this.emit({ type: 'sfx', name: 'checkpoint' });
      this.emit({ type: 'checkpoint', id: c.id });
    }
    for (const d of this.doors) {
      if (d.opening) continue;
      const faceX = p.face > 0 ? d.cx * TILE : (d.cx + 1) * TILE;
      const front = p.x + p.face * p.w / 2;
      if (Math.abs(front - faceX) < 3 && p.y > d.top * TILE && p.y - p.h < (d.bottom + 1) * TILE) {
        if (p.keys > 0) {
          p.keys--; this.persist.keys = p.keys;
          d.opening = true;
          this.persist.opened.push(d.id);
          this.emit({ type: 'sfx', name: 'unlock', x: d.cx * TILE });
        } else if (this.lockedHintT <= this.time) {
          this.lockedHintT = this.time + 3;
          this.emit({ type: 'sfx', name: 'locked' });
          this.emit({ type: 'hint', id: 'key' });
        }
      }
    }
    for (const h of this.lvl.hints) {
      if (this.hintsShown.has(h.id)) continue;
      if (Math.abs(p.x - (h.cx * TILE + 8)) < 14 && Math.abs(p.y - (h.cy + 1) * TILE) < 40) {
        this.hintsShown.add(h.id);
        this.emit({ type: 'hint', id: h.hint });
      }
    }
    for (const e of this.lvl.exits) {
      if (p.onGround && Math.abs(p.x - (e.cx * TILE + 8)) < 7 && Math.abs(p.y - (e.bottom + 1) * TILE) < 1) {
        this.status = 'complete';
        this.emit({ type: 'sfx', name: 'exit' });
        this.emit({ type: 'complete' });
      }
    }
  }
}

export function clonePersist(p: Persist): Persist {
  return { ...p, collected: [...p.collected], opened: [...p.opened], deadGuards: [...p.deadGuards] };
}

export function freshPersist(carry?: { hasSword: boolean; maxHp: number }): Persist {
  return { checkpoint: null, collected: [], opened: [], deadGuards: [], keys: 0, hasSword: carry?.hasSword ?? false, maxHp: carry?.maxHp ?? PLAYER.startHp };
}
