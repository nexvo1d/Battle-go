import { Grid, T_LOOSE, T_SOLID } from '../sim/grid';
import type { HintId, LegendObj, LevelDef } from './types';

/**
 * Built-in map characters (see README "Editing levels"):
 *  #  stone           (space) or .  air
 *  L  loose floor     ^  spikes          C  slicer blades
 *  @  start           X  exit            !  checkpoint
 *  +  potion          *  life flask      k  key        s  sword
 *  D  locked door     g  guard  f  fast guard  B  final guard
 * Any other character must be defined in the level's legend (the legend can also
 * redefine a built-in letter).
 */
export interface ParsedLevel {
  w: number;
  h: number;
  tiles: Uint8Array;
  spawn: { cx: number; cy: number };
  exits: { cx: number; top: number; bottom: number }[];
  checkpoints: { id: string; cx: number; cy: number }[];
  items: { id: string; kind: 'potion' | 'flask' | 'key' | 'sword'; cx: number; cy: number }[];
  loose: { id: string; cx: number; cy: number }[];
  spikes: { id: string; cx: number; cy: number; offset: number }[];
  slicers: { id: string; cx: number; top: number; bottom: number; offset: number }[];
  gates: { id: string; key: string; cx: number; top: number; bottom: number; open: boolean }[];
  doors: { id: string; cx: number; top: number; bottom: number }[];
  plates: { id: string; cx: number; cy: number; gates: string[]; hold?: number }[];
  guards: { id: string; kind: 'normal' | 'fast' | 'boss'; cx: number; cy: number; face: 1 | -1 }[];
  hints: { id: string; hint: HintId; cx: number; cy: number }[];
}

const ITEM: Record<string, 'potion' | 'flask' | 'key' | 'sword'> = { '+': 'potion', '*': 'flask', k: 'key', s: 'sword' };
const GUARD: Record<string, 'normal' | 'fast' | 'boss'> = { g: 'normal', f: 'fast', B: 'boss' };

export function parseLevel(def: LevelDef): ParsedLevel {
  const h = def.map.length;
  const w = Math.max(...def.map.map((r) => r.length));
  const rows = def.map.map((r) => r.padEnd(w, ' '));
  const at = (cx: number, cy: number) => (cy < 0 || cy >= h || cx < 0 || cx >= w ? '#' : rows[cy][cx]);
  const legend: Record<string, LegendObj> = def.legend ?? {};
  const out: ParsedLevel = {
    w, h, tiles: new Uint8Array(w * h), spawn: { cx: 1, cy: 1 }, exits: [], checkpoints: [], items: [], loose: [],
    spikes: [], slicers: [], gates: [], doors: [], plates: [], guards: [], hints: [],
  };
  let spawnFound = false;
  const isWall = (ch: string) => ch === '#' || ch === 'L';
  /** a column object grows down from (cx,cy) until stone */
  const columnDown = (cx: number, cy: number) => { let b = cy; while (b + 1 < h && !isWall(at(cx, b + 1))) b++; return b; };
  /** an object placed on the floor grows up until stone (max 3 tiles) */
  const columnUp = (cx: number, cy: number) => { let t = cy; while (t - 1 >= 0 && !isWall(at(cx, t - 1)) && cy - t < 2) t--; return t; };

  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const ch = rows[cy][cx];
      const id = `${cx},${cy}`;
      if (ch === '#') { out.tiles[cy * w + cx] = T_SOLID; continue; }
      if (ch === 'L') { out.tiles[cy * w + cx] = T_LOOSE; out.loose.push({ id: 'L' + id, cx, cy }); continue; }
      if (ch === ' ' || ch === '.') continue;
      const obj = legend[ch];
      if (obj) {
        switch (obj.type) {
          case 'plate': out.plates.push({ id: 'p' + id, cx, cy, gates: obj.gates, hold: obj.hold }); break;
          // gates hang from the ceiling: the character marks the top tile
          case 'gate': out.gates.push({ id: 'G' + id, key: obj.id, cx, top: cy, bottom: columnDown(cx, cy), open: !!obj.open }); break;
          case 'hint': out.hints.push({ id: 'h' + id, hint: obj.id, cx, cy }); break;
          case 'spikes': out.spikes.push({ id: 's' + id, cx, cy, offset: obj.offset ?? 0 }); break;
          case 'slicer': out.slicers.push({ id: 'x' + id, cx, top: columnUp(cx, cy), bottom: cy, offset: obj.offset ?? 0 }); break;
          case 'guard': out.guards.push({ id: 'g' + id, kind: obj.kind, cx, cy, face: obj.face ?? -1 }); break;
        }
        continue;
      }
      if (ch === '@') { out.spawn = { cx, cy }; spawnFound = true; continue; }
      if (ch === 'X') { out.exits.push({ cx, top: columnUp(cx, cy), bottom: cy }); continue; }
      if (ch === '!') { out.checkpoints.push({ id: 'c' + id, cx, cy }); continue; }
      if (ITEM[ch]) { out.items.push({ id: 'i' + id, kind: ITEM[ch], cx, cy }); continue; }
      if (GUARD[ch]) { out.guards.push({ id: 'g' + id, kind: GUARD[ch], cx, cy, face: -1 }); continue; }
      if (ch === '^') { out.spikes.push({ id: 's' + id, cx, cy, offset: 0 }); continue; }
      if (ch === 'C') { out.slicers.push({ id: 'x' + id, cx, top: columnUp(cx, cy), bottom: cy, offset: 0 }); continue; }
      if (ch === 'D') { out.doors.push({ id: 'd' + id, cx, top: columnUp(cx, cy), bottom: cy }); continue; }
      throw new Error(`Level "${def.name.en}": unknown map character '${ch}' at column ${cx}, row ${cy}`);
    }
  }
  if (!spawnFound) throw new Error(`Level "${def.name.en}" has no start (@)`);
  if (!out.exits.length) throw new Error(`Level "${def.name.en}" has no exit (X)`);
  for (const p of out.plates)
    for (const k of p.gates)
      if (!out.gates.some((g) => g.key === k)) throw new Error(`Level "${def.name.en}": plate at ${p.cx},${p.cy} opens unknown gate '${k}'`);
  return out;
}

export function makeGrid(p: ParsedLevel): Grid {
  const g = new Grid(p.w, p.h);
  g.t.set(p.tiles);
  return g;
}
