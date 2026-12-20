import { TILE } from '../config';
import type { Theme } from '../levels/types';
import type { ParsedLevel } from '../levels/parse';
import { drawFigure, GUARD_LOOKS, HERO, POSES, walkPose, type Look, type Pose } from './pose';

/** All art is painted here, in code, as pixel art. */

export interface Palette {
  stone: string; stoneLight: string; stoneDark: string; mortar: string; top: string; topLight: string;
  back: string; backLight: string; backDark: string; sky: string; sky2: string; accent: string; accent2: string;
}

export const PALETTES: Record<Theme, Palette> = {
  dungeon: { stone: '#6e6a7c', stoneLight: '#8f8a9e', stoneDark: '#45414f', mortar: '#2a2731', top: '#a59c8c', topLight: '#ddd0b2', back: '#1b2036', backLight: '#212742', backDark: '#121527', sky: '#0b0d18', sky2: '#141a30', accent: '#7a5a3a', accent2: '#4a6a8a' },
  palace: { stone: '#a07c58', stoneLight: '#c9a47a', stoneDark: '#6c4f37', mortar: '#4a3526', top: '#d8b98e', topLight: '#f0dcb4', back: '#23233f', backLight: '#2b2c4e', backDark: '#17172d', sky: '#120f24', sky2: '#1d1838', accent: '#3a6aa8', accent2: '#c8a04a' },
  tower: { stone: '#8a7080', stoneLight: '#b095a4', stoneDark: '#5a4656', mortar: '#3a2c38', top: '#c2a8b6', topLight: '#e2cad6', back: '#1d1b3a', backLight: '#252249', backDark: '#131127', sky: '#0c1030', sky2: '#1c2a5a', accent: '#6a8ac8', accent2: '#e0c070' },
  gate: { stone: '#94704e', stoneLight: '#bd9668', stoneDark: '#5e4430', mortar: '#3e2c1e', top: '#d2b07e', topLight: '#f2d8a6', back: '#261d31', backLight: '#2f243d', backDark: '#181220', sky: '#2a1830', sky2: '#6a3a40', accent: '#b8443a', accent2: '#e8b93a' },
};

export function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); }

/** Bricks for one 16×16 tile at tile coords (cx, cy). */
function bricks(ctx: CanvasRenderingContext2D, x: number, y: number, cx: number, cy: number, base: string, light: string, dark: string, mortar: string) {
  px(ctx, x, y, 16, 16, mortar);
  for (let row = 0; row < 2; row++) {
    const off = ((cy * 2 + row) % 2) * 8;
    for (let k = -1; k < 2; k++) {
      const bx = x + k * 16 + off, by = y + row * 8;
      const x0 = Math.max(x, bx + 1), x1 = Math.min(x + 16, bx + 16);
      if (x1 <= x0) continue;
      const v = hash(cx * 3 + k + off, cy * 2 + row, 7);
      const col = v < 0.2 ? dark : v > 0.85 ? light : base;
      px(ctx, x0, by + 1, x1 - x0, 7, col);
      // top-left highlight, bottom shadow on each brick
      px(ctx, x0, by + 1, x1 - x0, 1, mix(col.startsWith('#') ? col : '#888888', '#ffffff', 0.12));
      px(ctx, x0, by + 7, x1 - x0, 1, dark);
      if (hash(cx, cy, row + k * 5) > 0.82) px(ctx, x0 + 3, by + 3, 2, 1, dark); // a chip
    }
  }
}

/** The solid stone you can stand on, with a clear lit edge on top. */
export function paintForeground(L: ParsedLevel, theme: Theme): HTMLCanvasElement {
  const pal = PALETTES[theme];
  const { c, ctx } = canvas(L.w * TILE, L.h * TILE);
  const solid = (x: number, y: number) => x < 0 || y < 0 || x >= L.w || (y < L.h && L.tiles[y * L.w + x] === 1);
  for (let cy = 0; cy < L.h; cy++)
    for (let cx = 0; cx < L.w; cx++) {
      if (L.tiles[cy * L.w + cx] !== 1) continue;
      const x = cx * TILE, y = cy * TILE;
      const deep = solid(cx - 1, cy) && solid(cx + 1, cy) && solid(cx, cy - 1) && solid(cx, cy + 1) && solid(cx - 1, cy - 1) && solid(cx + 1, cy + 1);
      if (deep) {
        // the inside of thick walls: a dark, quiet mass so the walkable stone stands out
        const base = mix(pal.mortar, '#000000', 0.45);
        px(ctx, x, y, 16, 16, base);
        if (hash(cx, cy, 9) > 0.7) px(ctx, x + 2 + Math.floor(hash(cx, cy, 1) * 10), y + 3 + Math.floor(hash(cx, cy, 2) * 10), 3, 1, mix(pal.mortar, '#000000', 0.2));
        continue;
      } else bricks(ctx, x, y, cx, cy, pal.stone, pal.stoneLight, pal.stoneDark, pal.mortar);
      // fade the far side of edge blocks into the dark mass
      const nearAir = (dx: number, dy: number) => !solid(cx + dx, cy + dy);
      if (!nearAir(0, -1) && !nearAir(-1, 0) && !nearAir(1, 0) && !nearAir(0, 1)) { ctx.globalAlpha = 0.45; px(ctx, x, y, 16, 16, '#000'); ctx.globalAlpha = 1; }
      if (!solid(cx, cy - 1)) {
        // walkable top: a lighter slab with a bright lip
        px(ctx, x, y, 16, 4, pal.top);
        px(ctx, x, y, 16, 1, pal.topLight);
        px(ctx, x, y + 4, 16, 1, pal.stoneDark);
        if (!solid(cx - 1, cy)) px(ctx, x, y, 1, 5, pal.topLight);
        if (!solid(cx + 1, cy)) px(ctx, x + 15, y, 1, 5, pal.stoneDark);
      }
      if (!solid(cx, cy + 1) && cy + 1 < L.h) {
        px(ctx, x, y + 14, 16, 2, pal.stoneDark);
        px(ctx, x, y + 15, 16, 1, pal.mortar);
        if (hash(cx, cy, 3) > 0.6) px(ctx, x + 4 + Math.floor(hash(cx, cy, 4) * 8), y + 16 - 1, 2, 2, pal.stoneDark); // drip
      }
      if (!solid(cx - 1, cy)) px(ctx, x, y + 1, 1, 15, mix(pal.stoneLight, pal.stone, 0.5));
      if (!solid(cx + 1, cy)) px(ctx, x + 15, y + 1, 1, 15, pal.stoneDark);
    }
  return c;
}

export interface Light { x: number; y: number; r: number; kind: 'torch' | 'window' | 'exit' }

/** The wall far behind the action: cool, dark and clearly not something to stand on. */
export function paintBackground(L: ParsedLevel, theme: Theme): { c: HTMLCanvasElement; torches: { x: number; y: number }[]; lights: Light[] } {
  const pal = PALETTES[theme];
  const { c, ctx } = canvas(L.w * TILE, L.h * TILE);
  const air = (x: number, y: number) => x >= 0 && y >= 0 && x < L.w && y < L.h && L.tiles[y * L.w + x] !== 1;
  const torches: { x: number; y: number }[] = [];
  const lights: Light[] = [];
  for (let cy = 0; cy < L.h; cy++)
    for (let cx = 0; cx < L.w; cx++) {
      if (!air(cx, cy)) continue;
      const x = cx * TILE, y = cy * TILE;
      bricks(ctx, x, y, cx + 50, cy + 50, pal.back, pal.backLight, pal.back, pal.backDark);
      // a darker band near the floor, light fading toward the ceiling
      if (!air(cx, cy + 1)) { ctx.globalAlpha = 0.35; px(ctx, x, y + 10, 16, 6, '#000'); ctx.globalAlpha = 1; }
      if (!air(cx, cy - 1)) { ctx.globalAlpha = 0.45; px(ctx, x, y, 16, 5, '#000'); ctx.globalAlpha = 1; }
    }
  // decorations along each corridor: find runs of floor-level air tiles with 3 air above
  const isFloorCell = (x: number, y: number) => air(x, y) && !air(x, y + 1) && air(x, y - 1) && air(x, y - 2);
  for (let cy = 0; cy < L.h; cy++) {
    for (let cx = 1; cx < L.w - 1; cx++) {
      if (!isFloorCell(cx, cy)) continue;
      const x = cx * TILE, top = (cy - 2) * TILE;
      const h = hash(cx, cy, 11);
      const roomy = isFloorCell(cx - 1, cy) && isFloorCell(cx + 1, cy) && !air(cx, cy - 3);
      if (cx % 7 === 3 && roomy) {
        torches.push({ x: x + 8, y: top + 12 });
        lights.push({ x: x + 8, y: top + 10, r: 64, kind: 'torch' });
        // iron bracket
        px(ctx, x + 6, top + 15, 4, 2, '#2a2420'); px(ctx, x + 7, top + 13, 2, 3, '#3a322a');
      } else if (cx % 7 === 0 && roomy && isFloorCell(cx + 1, cy) && isFloorCell(cx + 2, cy)) {
        // an arch: window, alcove or barred cell depending on the theme
        archDecor(ctx, x, top, theme, pal, cx, cy, lights);
      } else if (h > 0.8 && roomy) {
        smallDecor(ctx, x, top, theme, pal, cx, cy);
      }
    }
  }
  // the exit: a glowing doorway
  for (const e of L.exits) {
    const x = e.cx * TILE - 8, y = e.top * TILE - 6;
    const hgt = (e.bottom - e.top + 1) * TILE + 6;
    px(ctx, x - 2, y - 2, 36, hgt + 2, pal.accent2);
    px(ctx, x, y, 32, hgt, '#1a0d05');
    const g = ctx.createLinearGradient(0, y, 0, y + hgt);
    g.addColorStop(0, '#ffd27a'); g.addColorStop(1, '#ff9a3c');
    ctx.fillStyle = g; ctx.fillRect(x + 3, y + 6, 26, hgt - 6);
    // pointed arch top
    for (let i = 0; i < 8; i++) { px(ctx, x + 3 + i, y + 6 - i * 0.6, 26 - i * 2, 1, '#ffe2a0'); }
    px(ctx, x + 15, y - 4, 2, 4, pal.accent2);
    lights.push({ x: x + 16, y: y + hgt / 2, r: 90, kind: 'exit' });
  }
  return { c, torches, lights };
}

function archDecor(ctx: CanvasRenderingContext2D, x: number, top: number, theme: Theme, pal: Palette, cx: number, cy: number, lights: Light[]) {
  const w = 48, h = 44;
  const ax = x, ay = top + 2;
  // frame: a rounded arch of radius R
  const R = (w - 8) / 2, mid = ax + w / 2;
  for (let yy = 0; yy < h; yy++) {
    const half = yy < R ? Math.sqrt(R * R - (R - yy) * (R - yy)) : R;
    const left = Math.round(mid - half), right = Math.round(mid + half);
    if (right - left < 2) continue;
    px(ctx, left - 2, ay + yy, right - left + 4, 1, pal.backLight);
    let inner = pal.backDark;
    if (theme === 'tower' || theme === 'gate') inner = yy < h * 0.55 ? pal.sky2 : pal.sky;
    if (theme === 'palace') inner = '#141026';
    px(ctx, left, ay + yy + 1, right - left, 1, inner);
  }
  if (theme === 'tower' || theme === 'gate') {
    // night sky with stars (and a moon now and then)
    for (let i = 0; i < 7; i++) {
      const sx = ax + 8 + Math.floor(hash(cx, i, 2) * 32), sy = ay + 6 + Math.floor(hash(cy, i, 3) * 26);
      px(ctx, sx, sy, 1, 1, i % 3 ? '#cfd8ff' : '#ffffff');
    }
    if (hash(cx, cy, 5) > 0.5) { ctx.fillStyle = '#f4ecc8'; ctx.beginPath(); ctx.arc(ax + 30, ay + 14, 4, 0, Math.PI * 2); ctx.fill(); }
    // window bars
    for (let i = 0; i < 3; i++) px(ctx, ax + 14 + i * 10, ay + 6, 1, h - 10, '#20182a');
    lights.push({ x: ax + 24, y: ay + 20, r: 40, kind: 'window' });
    px(ctx, ax + 2, ay + h - 4, w - 4, 4, pal.backLight);
  } else if (theme === 'palace') {
    // lattice screen with blue tile border
    for (let yy = 8; yy < h - 4; yy += 4) for (let xx = 8; xx < w - 8; xx += 4) px(ctx, ax + xx + ((yy / 4) % 2) * 2, ay + yy, 1, 1, pal.accent);
    px(ctx, ax + 2, ay + h - 4, w - 4, 4, pal.accent);
    for (let i = 0; i < w - 4; i += 4) px(ctx, ax + 2 + i, ay + h - 3, 2, 2, pal.accent2);
  } else {
    // a barred cell in the dungeon wall
    for (let i = 0; i < 5; i++) px(ctx, ax + 8 + i * 8, ay + 4, 2, h - 4, '#3a3a44');
    px(ctx, ax + 6, ay + 16, w - 12, 2, '#3a3a44');
    // straw on the floor
    for (let i = 0; i < 10; i++) px(ctx, ax + 6 + Math.floor(hash(cx, i) * 36), ay + h - 3 + Math.floor(hash(i, cy) * 2), 3, 1, '#7a6a3a');
  }
}

function smallDecor(ctx: CanvasRenderingContext2D, x: number, top: number, theme: Theme, pal: Palette, cx: number, cy: number) {
  if (theme === 'dungeon') {
    // chains with shackles
    for (let i = 0; i < 6; i++) px(ctx, x + 7 + (i % 2), top + i * 3, 2, 2, '#55555f');
    px(ctx, x + 5, top + 18, 6, 3, '#4a4a54');
  } else if (theme === 'palace' || theme === 'gate') {
    // a hanging banner
    const col = hash(cx, cy) > 0.5 ? '#8a2430' : '#2a4a8a';
    px(ctx, x + 2, top + 2, 12, 1, '#c8a04a');
    px(ctx, x + 3, top + 3, 10, 20, col);
    px(ctx, x + 5, top + 8, 6, 6, '#c8a04a');
    px(ctx, x + 7, top + 10, 2, 2, col);
    for (let i = 0; i < 5; i++) px(ctx, x + 3 + i * 2, top + 23, 1, 2, col);
  } else {
    // a small round window
    ctx.fillStyle = pal.backLight; ctx.beginPath(); ctx.arc(x + 8, top + 12, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.sky2; ctx.beginPath(); ctx.arc(x + 8, top + 12, 4, 0, Math.PI * 2); ctx.fill();
    px(ctx, x + 6, top + 10, 1, 1, '#ffffff');
  }
}

/** A far layer for parallax: distant arches/columns, very dim. */
export function paintFar(theme: Theme): HTMLCanvasElement {
  const pal = PALETTES[theme];
  const { c, ctx } = canvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, pal.sky); g.addColorStop(1, pal.backDark);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4; i++) {
    const x = i * 64;
    px(ctx, x + 6, 40, 10, 216, mix(pal.backDark, pal.back, 0.6));
    ctx.fillStyle = mix(pal.backDark, pal.back, 0.4);
    ctx.beginPath(); ctx.arc(x + 40, 60, 26, Math.PI, 0); ctx.fill();
  }
  return c;
}

// ---------------------------------------------------------------- characters
export const FRAME_W = 48, FRAME_H = 44, FEET_X = 24, FEET_Y = 40;

export function characterFrames(look: Look, armed: boolean): { c: HTMLCanvasElement; names: string[] } {
  const list: [string, Pose][] = [];
  list.push(['idle0', POSES.idle(0, armed)], ['idle1', POSES.idle(1, armed)]);
  for (let i = 0; i < 8; i++) list.push([`walk${i}`, walkPose(i / 8, false, armed)]);
  for (let i = 0; i < 8; i++) list.push([`run${i}`, walkPose(i / 8, true, armed)]);
  list.push(['crouch', POSES.crouch(armed)]);
  for (let i = 0; i < 4; i++) list.push([`crawl${i}`, POSES.crawl(i / 4, armed)]);
  list.push(['jump', POSES.jump(armed)], ['jumpUp', POSES.jumpUp(armed)], ['fall', POSES.fall(armed)]);
  list.push(['hang0', POSES.hang(0)], ['hang1', POSES.hang(3)]);
  for (let i = 0; i < 4; i++) list.push([`climb${i}`, POSES.climb(i)]);
  list.push(['stance0', POSES.stance(0)], ['stance1', POSES.stance(1)], ['windup', POSES.windup()], ['strike', POSES.strike()], ['block', POSES.block()]);
  list.push(['hurt', POSES.hurt(armed)], ['dead', POSES.dead()]);
  const cols = 8;
  const { c, ctx } = canvas(cols * FRAME_W, Math.ceil(list.length / cols) * FRAME_H);
  list.forEach(([, pose], i) => drawFigure(ctx, (i % cols) * FRAME_W, Math.floor(i / cols) * FRAME_H, FRAME_W, FRAME_H, FEET_X, FEET_Y, pose, look, armed));
  return { c, names: list.map((l) => l[0]) };
}

export const LOOKS = { hero: HERO, ...GUARD_LOOKS };

// ---------------------------------------------------------------- objects
export function spikesFrames(): HTMLCanvasElement {
  const { c, ctx } = canvas(48, 16);
  for (let f = 0; f < 3; f++) {
    const ox = f * 16;
    px(ctx, ox + 1, 14, 14, 2, '#2a2a30'); // slot in the floor
    const hgt = f === 0 ? 0 : f === 1 ? 3 : 11;
    for (let i = 0; i < 4; i++) {
      const sx = ox + 2 + i * 3.5;
      for (let yy = 0; yy < hgt; yy++) {
        const w = Math.max(1, Math.round(((yy + 1) / Math.max(1, hgt)) * 2));
        px(ctx, Math.round(sx + 1 - w / 2), 14 - hgt + yy, w, 1, yy < 2 ? (f === 1 ? '#ff6a4a' : '#e8ecf4') : '#9aa0b0');
      }
    }
    if (f === 1) { px(ctx, ox + 1, 13, 14, 1, '#ff5a3a'); }
  }
  return c;
}

export function slicerFrames(rows: number): HTMLCanvasElement {
  const h = rows * 16;
  const { c, ctx } = canvas(48, h);
  for (let f = 0; f < 3; f++) {
    const ox = f * 16;
    // housing in ceiling and floor
    px(ctx, ox + 3, 0, 10, 3, '#3a3440'); px(ctx, ox + 3, h - 3, 10, 3, '#3a3440');
    const gap = f === 2 ? 0 : f === 1 ? h * 0.18 : h * 0.42;
    const top = (h - gap) / 2, bot = (h + gap) / 2;
    const blade = f === 1 ? '#ffd0c0' : '#d4dae6';
    // upper jaw
    px(ctx, ox + 6, 3, 4, top - 3, '#8a90a0'); px(ctx, ox + 6, top - 4, 4, 4, blade);
    for (let i = 0; i < 4; i++) px(ctx, ox + 5 + i, top - 1 + (i % 2), 1, 2, blade);
    // lower jaw
    px(ctx, ox + 6, bot, 4, h - 3 - bot, '#8a90a0'); px(ctx, ox + 6, bot, 4, 4, blade);
    for (let i = 0; i < 4; i++) px(ctx, ox + 5 + i, bot - 1 + (i % 2), 1, 2, blade);
    if (f === 1) { px(ctx, ox + 4, top - 2, 1, 1, '#ffffff'); px(ctx, ox + 11, bot + 2, 1, 1, '#ffffff'); }
  }
  return c;
}

export function gateTexture(rows: number): HTMLCanvasElement {
  const h = rows * 16;
  const { c, ctx } = canvas(16, h);
  for (let i = 0; i < 4; i++) px(ctx, 2 + i * 4, 0, 2, h - 2, i % 2 ? '#4a4a58' : '#5d5d6e');
  for (let yy = 6; yy < h - 4; yy += 12) { px(ctx, 1, yy, 14, 2, '#3a3a46'); px(ctx, 1, yy, 14, 1, '#6a6a7a'); }
  for (let i = 0; i < 4; i++) { px(ctx, 2 + i * 4, h - 3, 2, 2, '#8a8a9a'); px(ctx, 2 + i * 4 + 0.5, h - 1, 1, 1, '#aaaabb'); }
  return c;
}

export function doorTexture(rows: number): HTMLCanvasElement {
  const h = rows * 16;
  const { c, ctx } = canvas(16, h);
  px(ctx, 1, 0, 14, h, '#6a4122');
  for (let i = 0; i < 3; i++) px(ctx, 2 + i * 4.5, 0, 1, h, '#4a2a14');
  for (let yy = 6; yy < h; yy += 14) px(ctx, 1, yy, 14, 2, '#3a3a3f');
  // lock plate
  px(ctx, 5, h / 2 - 4, 6, 8, '#c8a04a'); px(ctx, 7, h / 2 - 2, 2, 3, '#2a1a10');
  return c;
}

export function plateFrames(): HTMLCanvasElement {
  const { c, ctx } = canvas(32, 4);
  px(ctx, 1, 1, 14, 3, '#9a8a6a'); px(ctx, 1, 1, 14, 1, '#d8c89a'); px(ctx, 0, 3, 16, 1, '#3a3020');
  px(ctx, 17, 3, 14, 1, '#7a6a4a'); px(ctx, 16, 3, 16, 1, '#3a3020');
  return c;
}

export function looseFrames(theme: Theme): HTMLCanvasElement {
  const pal = PALETTES[theme];
  const { c, ctx } = canvas(32, 16);
  for (let f = 0; f < 2; f++) {
    const ox = f * 16;
    bricks(ctx, ox, 0, 3, 3, pal.stone, pal.stoneLight, pal.stoneDark, pal.mortar);
    px(ctx, ox, 0, 16, 4, pal.top); px(ctx, ox, 0, 16, 1, pal.topLight); px(ctx, ox, 4, 16, 1, pal.stoneDark);
    // cracks
    const crack = '#1a1410';
    [[3, 1], [4, 2], [5, 3], [5, 4], [6, 5], [7, 6], [10, 1], [10, 2], [11, 3], [12, 4], [11, 5]].forEach(([x, y]) => px(ctx, ox + x, y, 1, 1, crack));
    if (f === 1) [[8, 7], [9, 8], [4, 8], [3, 9]].forEach(([x, y]) => px(ctx, ox + x, y, 1, 1, crack));
    px(ctx, ox, 15, 16, 1, pal.mortar);
  }
  return c;
}

export function itemFrames(): HTMLCanvasElement {
  // potion, flask, key, sword, rubble
  const { c, ctx } = canvas(80, 16);
  // potion
  px(ctx, 6, 3, 4, 3, '#d8d0c0'); px(ctx, 5, 2, 6, 1, '#8a6a4a');
  ctx.fillStyle = '#c0283a'; ctx.beginPath(); ctx.arc(8, 10, 4.5, 0, Math.PI * 2); ctx.fill();
  px(ctx, 6, 8, 2, 2, '#ff8a8a');
  // flask
  px(ctx, 16 + 6, 1, 4, 4, '#d8d0c0'); px(ctx, 16 + 5, 0, 6, 1, '#c8a04a');
  ctx.fillStyle = '#2a7ad8'; ctx.beginPath(); ctx.moveTo(16 + 4, 15); ctx.lineTo(16 + 12, 15); ctx.lineTo(16 + 10, 5); ctx.lineTo(16 + 6, 5); ctx.fill();
  px(ctx, 16 + 6, 8, 1, 4, '#9ad0ff'); px(ctx, 16 + 4, 15, 8, 1, '#c8a04a');
  // key
  ctx.strokeStyle = '#e8c04a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(32 + 5, 8, 3, 0, Math.PI * 2); ctx.stroke();
  px(ctx, 32 + 8, 7, 7, 2, '#e8c04a'); px(ctx, 32 + 12, 9, 1, 3, '#e8c04a'); px(ctx, 32 + 14, 9, 1, 2, '#e8c04a');
  // sword on the ground
  px(ctx, 48 + 1, 12, 3, 2, '#5b3a1e'); px(ctx, 48 + 4, 10, 1, 5, '#d9b043');
  for (let i = 0; i < 11; i++) px(ctx, 48 + 5 + i, 12 - Math.floor((i * i) / 40), 1, 2, i > 8 ? '#f4f6fb' : '#c9d0dc');
  // rubble
  [[2, 12, 4, 4], [6, 13, 5, 3], [11, 12, 3, 4], [5, 11, 3, 2]].forEach(([x, y, w, h]) => { px(ctx, 64 + x, y, w, h, '#6a6a78'); px(ctx, 64 + x, y, w, 1, '#9a9aa8'); });
  return c;
}

export function brazierFrames(): HTMLCanvasElement {
  // frame 0 unlit, 1–3 lit with flickering flame
  const { c, ctx } = canvas(64, 24);
  for (let f = 0; f < 4; f++) {
    const ox = f * 16;
    px(ctx, ox + 7, 14, 2, 8, '#5a4a3a'); px(ctx, ox + 4, 22, 8, 2, '#4a3a2a');
    px(ctx, ox + 2, 11, 12, 3, '#8a6a3a'); px(ctx, ox + 3, 14, 10, 1, '#5a4020'); px(ctx, ox + 2, 11, 12, 1, '#c8a050');
    if (f === 0) { px(ctx, ox + 5, 10, 6, 1, '#3a3030'); continue; }
    const sway = [0, 1, -1][f - 1];
    const fl: [number, number, number, number, string][] = [
      [4, 6, 8, 5, '#e85a1a'], [5 + sway, 3, 6, 4, '#ff9a2a'], [6 + sway, 1, 4, 4, '#ffd04a'], [7 + sway, 0, 2, 3, '#fff2a0'],
    ];
    for (const [x, y, w, h, col] of fl) px(ctx, ox + x, y + 4, w, h, col);
  }
  return c;
}

export function torchFrames(): HTMLCanvasElement {
  const { c, ctx } = canvas(32, 12);
  for (let f = 0; f < 4; f++) {
    const ox = f * 8, s = [0, 1, 0, -1][f];
    px(ctx, ox + 3, 8, 2, 4, '#5a3a22');
    px(ctx, ox + 2, 4, 4, 4, '#e8601a');
    px(ctx, ox + 3 + s * 0.5, 2, 2, 4, '#ffb03a');
    px(ctx, ox + 3 + s, 0, 1, 3, '#ffe890');
  }
  return c;
}

export function radial(size: number, inner: string, outer: string): HTMLCanvasElement {
  const { c, ctx } = canvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return c;
}

export function dot(size: number, col: string): HTMLCanvasElement {
  const { c, ctx } = canvas(size, size);
  px(ctx, 0, 0, size, size, col);
  return c;
}
