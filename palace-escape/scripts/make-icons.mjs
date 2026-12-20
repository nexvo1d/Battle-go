// Draws the app icon as pixel art and writes PNGs (no dependencies). Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const N = 32; // design grid
const pal = { '.': [11, 10, 20], a: [42, 22, 48], b: [122, 46, 42], g: [232, 194, 106], o: [255, 154, 60], y: [255, 214, 122], d: [26, 13, 5], s: [74, 60, 90], w: [243, 234, 214], r: [194, 59, 46], u: [47, 111, 179] };
const art = [
  '................................',
  '................................',
  '...............gg...............',
  '..............gyyg..............',
  '.............gyyyyg.............',
  '............gyyyyyyg............',
  '...........gyyyyyyyyg...........',
  '..........gyyyyyyyyyyg..........',
  '.........gyyyyyyyyyyyyg.........',
  '........gyyyyyyyyyyyyyyg........',
  '........gyyyyyyyyyyyyyyg........',
  '........gyyyyyyddyyyyyyg........',
  '........gyyyyyyddyyyyyyg........',
  '........gyyyyyuwwuyyyyyg........',
  '........gyyyyyuwwuyyyyyg........',
  '........gyyyyyrrrryyyyyg........',
  '........gyyyyywwwwyyyyyg........',
  '........gyyyyywwwwyyyyyg........',
  '........goooooowwooooooog.......',
  '........gooooowwoowoooog........',
  '........gooooowooooooooog.......',
  '........goooooddooddoooog.......',
  '........goooooooooooooog........',
  '........goooooooooooooog........',
  '......ssgoooooooooooooogss......',
  '....sssssgggggggggggggggsssss...',
  '...ssssssssssssssssssssssssssss.',
  '..ssssssssssssssssssssssssssssss',
  '................................',
  '................................',
  '................................',
  '................................',
];
function png(size, pad) {
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const inner = size - pad * 2;
    const gx = Math.floor(((x - pad) / inner) * N), gy = Math.floor(((y - pad) / inner) * N);
    let c = pal['.'];
    if (gx >= 0 && gy >= 0 && gx < N && gy < N) c = pal[art[gy][gx]] || pal['.'];
    // warm glow behind the door
    const dx = (x - size / 2) / size, dy = (y - size * 0.55) / size;
    const glow = Math.max(0, 0.35 - Math.hypot(dx, dy)) * 1.4;
    const i = (y * size + x) * 4;
    const isBg = c === pal['.'];
    px[i] = Math.min(255, c[0] + (isBg ? glow * 200 : 0)); px[i + 1] = Math.min(255, c[1] + (isBg ? glow * 80 : 0)); px[i + 2] = Math.min(255, c[2] + (isBg ? glow * 30 : 0)); px[i + 3] = 255;
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, 0));
writeFileSync('public/icons/icon-512.png', png(512, 0));
writeFileSync('public/icons/icon-180.png', png(180, 0));
writeFileSync('public/icons/maskable-512.png', png(512, 64));
console.log('icons written');
