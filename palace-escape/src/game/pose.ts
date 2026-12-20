/**
 * Characters are drawn from a small stick skeleton, pose by pose, then filled in with
 * clothes, shaded and outlined like hand-made pixel art.
 * Angles are in degrees: 0 = pointing down, positive = toward the way the figure faces.
 */
export interface Pose {
  hx?: number; hy?: number; // hip offset
  lean?: number; // torso tilt (0 upright, + forward)
  head?: number; // head tilt
  bl: [number, number]; fl: [number, number]; // back leg, front leg: thigh, shin
  ba: [number, number]; fa: [number, number]; // back arm, front arm: upper, fore
  sw?: number | null; // sword angle in the front hand
  lie?: boolean;
}

export interface Look {
  skin: string; hair: string; headwear: string | null; band: string | null;
  shirt: string; vest: string; pants: string; sash: string; shoes: string; outline: string;
  bulk: number; // 0 normal, 1 heavier build
  beard: boolean;
}

export const HERO: Look = {
  skin: '#e2a877', hair: '#2b1a12', headwear: null, band: '#c23b2e', shirt: '#efe7d2', vest: '#2f6fb3',
  pants: '#e9e1cc', sash: '#c23b2e', shoes: '#6a4326', outline: '#1a1020', bulk: 0, beard: false,
};
export const GUARD_LOOKS: Record<'normal' | 'fast' | 'boss', Look> = {
  normal: { skin: '#c98a5e', hair: '#1d120c', headwear: '#b3362b', band: '#e6c35a', shirt: '#4a3b5e', vest: '#3a2b48', pants: '#6d5c8f', sash: '#e0b23e', shoes: '#2a1d16', outline: '#130b18', bulk: 0, beard: true },
  fast: { skin: '#d49a6a', hair: '#1d120c', headwear: '#2f8c5a', band: '#d8d8d8', shirt: '#2e4644', vest: '#223836', pants: '#5d7f70', sash: '#cfd6d0', shoes: '#22201a', outline: '#0c1412', bulk: 0, beard: false },
  boss: { skin: '#b97c52', hair: '#120a08', headwear: '#1c1824', band: '#e8b93a', shirt: '#6b1f2a', vest: '#42101a', pants: '#2c2632', sash: '#e8b93a', shoes: '#140e10', outline: '#0a0608', bulk: 1, beard: true },
};

const rad = (a: number) => (a * Math.PI) / 180;
const dirOf = (a: number): [number, number] => [Math.sin(rad(a)), Math.cos(rad(a))];

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * k));
  const b = Math.min(255, Math.round((n & 255) * k));
  return `rgb(${r},${g},${b})`;
}

/** stamp a thick pixel line */
function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, t: number, col: string) {
  ctx.fillStyle = col;
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  const h = Math.floor(t / 2);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps), y = Math.round(y0 + ((y1 - y0) * i) / steps);
    ctx.fillRect(x - h, y - h, t, t);
  }
}

function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string) {
  ctx.fillStyle = col;
  for (let y = -Math.ceil(r); y <= Math.ceil(r); y++)
    for (let x = -Math.ceil(r); x <= Math.ceil(r); x++)
      if (x * x + y * y <= r * r + 0.6) ctx.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
}

/**
 * Draw one figure facing right into a W×H cell, feet at (fx, fy).
 */
export function drawFigure(ctx: CanvasRenderingContext2D, ox: number, oy: number, W: number, H: number, fx: number, fy: number, pose: Pose, look: Look, armed: boolean) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const b = look.bulk;
  const legL = 7, torso = 9 + b, upL = 6, foreL = 6;
  const hip: [number, number] = [fx + (pose.hx ?? 0), fy - 14 + (pose.hy ?? 0)];
  const lean = pose.lean ?? 0;
  const neck: [number, number] = [hip[0] + Math.sin(rad(lean)) * torso, hip[1] - Math.cos(rad(lean)) * torso];
  const shoulder: [number, number] = [neck[0] - Math.sin(rad(lean)) * 1, neck[1] + Math.cos(rad(lean)) * 1];

  const limb = (start: [number, number], a1: number, a2: number, l1: number, l2: number) => {
    const d1 = dirOf(a1), d2 = dirOf(a2);
    const j: [number, number] = [start[0] + d1[0] * l1, start[1] + d1[1] * l1];
    const e: [number, number] = [j[0] + d2[0] * l2, j[1] + d2[1] * l2];
    return { j, e };
  };
  const leg = (p: [number, number], back: boolean) => {
    const k = back ? 0.72 : 1;
    const { j, e } = limb(hip, p[0], p[1], legL, legL);
    line(c, hip[0], hip[1], j[0], j[1], 4 + b, shade(look.pants, k));
    line(c, j[0], j[1], e[0], e[1], 3 + b, shade(look.pants, k * 0.92));
    // foot points forward
    line(c, e[0], e[1], e[0] + 2.5, e[1], 2, shade(look.shoes, k));
    return e;
  };
  const arm = (p: [number, number], back: boolean) => {
    const k = back ? 0.72 : 1;
    const { j, e } = limb(shoulder, p[0], p[1], upL, foreL);
    line(c, shoulder[0], shoulder[1], j[0], j[1], 3, shade(look.shirt, k));
    line(c, j[0], j[1], e[0], e[1], 2 + (b ? 1 : 0), shade(look.skin, k));
    disc(c, e[0], e[1], 1.2, shade(look.skin, k * 0.95));
    return e;
  };

  arm(pose.ba, true);
  leg(pose.bl, true);
  // torso: shirt with a vest over it and a sash at the waist
  line(c, hip[0], hip[1], neck[0], neck[1], 6 + b, look.shirt);
  line(c, hip[0] - 0.5, hip[1] - 1, neck[0] - 0.5, neck[1] + 1, 4 + b, look.vest);
  const sashA = [hip[0] + Math.sin(rad(lean)) * 1.5, hip[1] - Math.cos(rad(lean)) * 1.5];
  line(c, sashA[0] - 2.5, sashA[1], sashA[0] + 2.5, sashA[1], 2, look.sash);
  leg(pose.fl, false);
  // head
  const hd = dirOf(180 + lean + (pose.head ?? 0));
  const head: [number, number] = [neck[0] + hd[0] * 3.2, neck[1] + hd[1] * 3.2];
  disc(c, head[0], head[1], 3.2 + b * 0.2, look.skin);
  if (look.headwear) {
    disc(c, head[0] - 0.5, head[1] - 1.8, 3.4 + b * 0.3, look.headwear);
    if (look.band) line(c, head[0] - 3, head[1] - 0.6, head[0] + 3, head[1] - 0.6, 1, look.band);
    c.fillStyle = look.headwear; c.fillRect(Math.round(head[0] - 1), Math.round(head[1] - 6), 2, 2);
  } else {
    c.fillStyle = look.hair;
    c.fillRect(Math.round(head[0] - 3), Math.round(head[1] - 3.5), 6, 2);
    c.fillRect(Math.round(head[0] - 3.5), Math.round(head[1] - 2), 2, 3);
    if (look.band) { c.fillStyle = look.band; c.fillRect(Math.round(head[0] - 3), Math.round(head[1] - 1.5), 6, 1); c.fillRect(Math.round(head[0] - 4.5), Math.round(head[1] - 1), 2, 1); }
  }
  // eye and beard
  c.fillStyle = '#1a1010';
  c.fillRect(Math.round(head[0] + 1.4), Math.round(head[1] - 0.6), 1, 1);
  if (look.beard) { c.fillStyle = look.hair; c.fillRect(Math.round(head[0]), Math.round(head[1] + 1.5), 3, 2); }

  const hand = arm(pose.fa, false);
  if (armed && pose.sw !== undefined && pose.sw !== null) {
    const d = dirOf(pose.sw);
    // hilt, guard and a slightly curved blade (scimitar)
    line(c, hand[0] - d[0] * 2, hand[1] - d[1] * 2, hand[0], hand[1], 2, '#5b3a1e');
    const px = -d[1], py = d[0];
    line(c, hand[0] - px * 2, hand[1] - py * 2, hand[0] + px * 2, hand[1] + py * 2, 1, '#d9b043');
    const L = 12;
    for (let i = 1; i <= L; i++) {
      const bend = (i / L) * (i / L) * 2;
      const x = hand[0] + d[0] * i + px * bend, y = hand[1] + d[1] * i + py * bend;
      c.fillStyle = i > L - 3 ? '#f4f6fb' : '#c9d0dc';
      c.fillRect(Math.round(x), Math.round(y), 1, 1);
      c.fillStyle = '#8d97a8';
      c.fillRect(Math.round(x - px), Math.round(y - py), 1, 1);
    }
  }

  // outline pass: one dark pixel around every filled pixel
  const img = c.getImageData(0, 0, W, H);
  const src = img.data;
  const out = new Uint8ClampedArray(src);
  const oc = parseInt(look.outline.slice(1), 16);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (src[i + 3] > 0) continue;
      const n = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < W && yy < H && src[(yy * W + xx) * 4 + 3] > 0;
      if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) {
        out[i] = (oc >> 16) & 255; out[i + 1] = (oc >> 8) & 255; out[i + 2] = oc & 255; out[i + 3] = 255;
      }
    }
  c.putImageData(new ImageData(out, W, H), 0, 0);
  if (pose.lie) {
    // lay the whole figure on its back
    ctx.save();
    ctx.translate(ox + fx, oy + fy);
    ctx.rotate(-Math.PI / 2);
    ctx.drawImage(cv, -fx - 1, -fy + 4);
    ctx.restore();
  } else ctx.drawImage(cv, ox, oy);
}

// ---------------------------------------------------------------- animation poses

const P = (p: Pose) => p;

export function walkPose(t: number, run: boolean, armed: boolean): Pose {
  const s = Math.sin(t * Math.PI * 2), c = Math.cos(t * Math.PI * 2);
  const amp = run ? 42 : 26;
  const thighF = amp * s, thighB = -amp * s;
  const bendF = Math.max(0, -c) * (run ? 70 : 40), bendB = Math.max(0, c) * (run ? 70 : 40);
  const arm = (run ? 55 : 22) * -s;
  return {
    hy: -Math.abs(s) * (run ? 1.5 : 0.7) + (run ? 0.5 : 0),
    lean: run ? 14 : 4,
    fl: [thighF, thighF - bendF], bl: [thighB, thighB - bendB],
    fa: armed ? [40 - arm * 0.3, 70] : [arm, arm + (run ? 70 : 20)],
    ba: [-arm, -arm + (run ? 70 : 20)],
    sw: armed ? 130 : null,
  };
}

export const POSES = {
  idle: (b: number, armed: boolean) => P({ hy: b * 0.5, lean: 2, bl: [-5, -5], fl: [5, 5], ba: [-8, 6], fa: armed ? [10, 40] : [8, 14], sw: armed ? 160 : null }),
  crouch: (armed: boolean) => P({ hy: 6, lean: 40, bl: [-10, -95], fl: [80, -15], ba: [10, 40], fa: [50, 70], sw: armed ? 120 : null }),
  crawl: (t: number, armed: boolean) => {
    const s = Math.sin(t * Math.PI * 2) * 15;
    return P({ hy: 8, lean: 76, bl: [60 + s, -60 + s], fl: [80 - s, -50 - s], ba: [-10 - s, 0], fa: [15 + s, 25 + s], sw: armed ? 100 : null });
  },
  jump: (armed: boolean) => P({ hy: -1, lean: 8, bl: [-25, -65], fl: [55, -5], ba: [-40, 0], fa: armed ? [120, 150] : [130, 160], sw: armed ? 150 : null }),
  jumpUp: (armed: boolean) => P({ lean: -2, bl: [-5, -20], fl: [10, -10], ba: [170, 175], fa: [165, 175], sw: armed ? 150 : null }),
  fall: (armed: boolean) => P({ lean: -4, bl: [-14, -24], fl: [16, 6], ba: [150, 120], fa: armed ? [140, 110] : [160, 135], sw: armed ? 150 : null }),
  hang: (sway: number) => P({ hx: -1, hy: 0, lean: -4 + sway, bl: [-4 + sway, -6 + sway], fl: [4 + sway, 0 + sway], ba: [176, 176], fa: [172, 178], sw: null }),
  climb: (k: number) => {
    // 0: pulling up from hang, 1: chest over the ledge, 2: knee on the ledge, 3: rising
    const frames: Pose[] = [
      { hy: -2, lean: 4, bl: [-6, -10], fl: [8, 2], ba: [160, 120], fa: [150, 110], sw: null },
      { hy: -6, lean: 45, bl: [-10, -30], fl: [20, -10], ba: [110, 40], fa: [100, 30], sw: null },
      { hy: 4, lean: 35, bl: [-20, -100], fl: [85, -10], ba: [50, 20], fa: [60, 30], sw: null },
      { hy: 1, lean: 14, bl: [-15, -30], fl: [30, 0], ba: [10, 20], fa: [20, 30], sw: null },
    ];
    return frames[k];
  },
  stance: (b: number) => P({ hy: 1.5 + b * 0.4, lean: 6, bl: [-28, -14], fl: [26, 8], ba: [-70, -130], fa: [62, 92], sw: 112 }),
  windup: () => P({ hy: 1.5, lean: -6, bl: [-30, -16], fl: [22, 6], ba: [-50, -100], fa: [168, 205], sw: 215 }),
  strike: () => P({ hy: 2, lean: 18, bl: [-38, -26], fl: [44, 10], ba: [-80, -120], fa: [88, 92], sw: 92 }),
  block: () => P({ hy: 1.5, lean: -2, bl: [-28, -16], fl: [24, 8], ba: [-60, -120], fa: [55, 140], sw: 172 }),
  hurt: (armed: boolean) => P({ hy: 1, lean: -22, head: -15, bl: [-20, -8], fl: [18, 22], ba: [-60, -20], fa: [-40, 10], sw: armed ? 60 : null }),
  dead: () => P({ hy: 0, lean: 0, bl: [-6, -4], fl: [8, 6], ba: [150, 120], fa: [-160, -120], sw: null, lie: true }),
};
