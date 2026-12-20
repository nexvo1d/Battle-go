import Phaser from 'phaser';
import { COMBAT, TILE } from '../config';
import { audio } from '../core/audio';
import type { Theme } from '../levels/types';
import type { Guard } from '../sim/guard';
import type { Player } from '../sim/player';
import type { SimEvent, World } from '../sim/world';
import {
  brazierFrames, characterFrames, doorTexture, dot, FEET_X, FEET_Y, FRAME_H, FRAME_W, gateTexture, itemFrames, LOOKS,
  looseFrames, paintBackground, paintFar, paintForeground, plateFrames, radial, slicerFrames, spikesFrames, torchFrames, type Light,
} from './art';

/** How many world pixels of height the camera shows (about 13 tiles: three floors). */
export const VIEW_H = 13 * TILE;

const DARKNESS: Record<Theme, number> = { dungeon: 0.5, palace: 0.36, tower: 0.42, gate: 0.32 };

export interface SceneHost {
  world: World | null;
  shakeOn: boolean;
  /** called once per frame before drawing */
  frame(dt: number): void;
  onEvents(events: SimEvent[]): void;
}

type Spr = Phaser.GameObjects.Sprite;
type Img = Phaser.GameObjects.Image;

export class GameScene extends Phaser.Scene {
  host!: SceneHost;
  private built: World | null = null;
  private layer!: Phaser.GameObjects.Container;
  private hero!: Spr;
  private guardSprites = new Map<Guard, { s: Spr; pips: Phaser.GameObjects.Graphics; glint: Img }>();
  private objs: { update: (t: number) => void }[] = [];
  private glowSpots: Light[] = [];
  private dark!: Phaser.GameObjects.RenderTexture;
  private lightImg!: Img;
  private far!: Phaser.GameObjects.TileSprite;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private chips!: Phaser.GameObjects.Particles.ParticleEmitter;
  private walkDist = 0;
  private lastX = 0;
  private theme: Theme = 'dungeon';
  private frameNames = new Map<string, string[]>();
  private debrisSprites: Img[] = [];
  private rubbleSprites: Img[] = [];

  constructor() { super('game'); }

  create() {
    this.host = this.registry.get('host') as SceneHost;
    this.makeStaticTextures();
    this.dust = this.add.particles(0, 0, 'dust', { lifespan: 450, speed: { min: 10, max: 40 }, angle: { min: 200, max: 340 }, gravityY: -15, alpha: { start: 0.7, end: 0 }, scale: { start: 1, end: 0.5 }, emitting: false }).setDepth(8);
    this.sparks = this.add.particles(0, 0, 'spark', { lifespan: 260, speed: { min: 60, max: 140 }, gravityY: 300, alpha: { start: 1, end: 0 }, emitting: false, blendMode: 'ADD' }).setDepth(8);
    this.chips = this.add.particles(0, 0, 'chip', { lifespan: 700, speed: { min: 20, max: 80 }, angle: { min: 200, max: 340 }, gravityY: 600, alpha: { start: 1, end: 0.3 }, emitting: false }).setDepth(8);
    this.lightImg = this.make.image({ key: 'light', add: false });
    this.scale.on('resize', () => this.layout());
    this.layout();
  }

  private addSheet(key: string, c: HTMLCanvasElement, fw: number, fh: number, names?: string[]) {
    const tex = this.textures.addCanvas(key, c)!;
    const cols = Math.floor(c.width / fw), rows = Math.floor(c.height / fh);
    const list: string[] = [];
    for (let i = 0; i < cols * rows; i++) {
      const name = names ? names[i] : String(i);
      if (name === undefined) break;
      tex.add(name, 0, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh);
      list.push(name);
    }
    this.frameNames.set(key, list);
  }

  private makeStaticTextures() {
    if (this.textures.exists('hero')) return;
    for (const [key, look, armed] of [['hero', LOOKS.hero, false], ['heroS', LOOKS.hero, true], ['g_normal', LOOKS.normal, true], ['g_fast', LOOKS.fast, true], ['g_boss', LOOKS.boss, true]] as const) {
      const { c, names } = characterFrames(look, armed);
      this.addSheet(key, c, FRAME_W, FRAME_H, names);
    }
    this.addSheet('spikes', spikesFrames(), 16, 16);
    this.addSheet('plate', plateFrames(), 16, 4);
    this.addSheet('items', itemFrames(), 16, 16, ['potion', 'flask', 'key', 'sword', 'rubble']);
    this.addSheet('brazier', brazierFrames(), 16, 24);
    this.addSheet('torch', torchFrames(), 8, 12);
    this.textures.addCanvas('glow', radial(64, 'rgba(255,170,80,0.55)', 'rgba(255,120,40,0)'));
    this.textures.addCanvas('glowBlue', radial(64, 'rgba(150,180,255,0.35)', 'rgba(120,150,255,0)'));
    this.textures.addCanvas('light', radial(128, 'rgba(0,0,0,1)', 'rgba(0,0,0,0)'));
    this.textures.addCanvas('dust', dot(2, '#b8b0a0'));
    this.textures.addCanvas('spark', dot(2, '#ffe08a'));
    this.textures.addCanvas('chip', dot(2, '#8a8478'));
    this.textures.addCanvas('glint', radial(16, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'));
  }

  private tex(key: string, make: () => HTMLCanvasElement, fw?: number, fh?: number) {
    if (!this.textures.exists(key)) {
      if (fw) this.addSheet(key, make(), fw, fh!);
      else this.textures.addCanvas(key, make());
    }
    return key;
  }

  /** Fit the camera to the screen: always show about three floors. */
  layout() {
    const cam = this.cameras.main;
    const h = this.scale.height, w = this.scale.width;
    let zoom = h / VIEW_H;
    if (w / zoom < 300) zoom = w / 300; // very narrow: keep enough width visible
    cam.setZoom(zoom);
    if (this.dark) {
      this.dark.setSize(Math.ceil(w / zoom) + 4, Math.ceil(h / zoom) + 4);
    }
    if (this.far) this.far.setSize(Math.ceil(w / zoom) + 8, Math.ceil(h / zoom) + 8);
  }

  // ---------------------------------------------------------------- level build
  private build(w: World) {
    // clear the previous level
    this.layer?.destroy(true);
    this.guardSprites.clear();
    this.objs = [];
    this.debrisSprites = []; this.rubbleSprites = [];
    this.dark?.destroy(); this.far?.destroy();
    for (const k of ['fg', 'bg']) if (this.textures.exists(k)) this.textures.remove(k);

    const L = w.lvl;
    this.theme = w.def.theme;
    this.layer = this.add.container(0, 0);
    const cam = this.cameras.main;
    cam.setBounds(0, 0, L.w * TILE, L.h * TILE);
    cam.setBackgroundColor('#05040a');

    this.far = this.add.tileSprite(0, 0, 10, 10, this.tex('far_' + this.theme, () => paintFar(this.theme))).setOrigin(0).setScrollFactor(0).setDepth(-10);
    const bg = paintBackground(L, this.theme);
    this.textures.addCanvas('bg', bg.c);
    this.textures.addCanvas('fg', paintForeground(L, this.theme));
    this.layer.add(this.add.image(0, 0, 'bg').setOrigin(0).setDepth(0));
    this.glowSpots = bg.lights;

    // torches with a soft warm glow (no harsh flicker)
    for (const t of bg.torches) {
      const s = this.add.sprite(t.x, t.y, 'torch', '0').setDepth(2);
      const g = this.add.image(t.x, t.y - 2, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(8.5).setScale(1.5);
      const seed = t.x * 0.37;
      this.layer.add([s, g]);
      this.objs.push({ update: (time) => {
        s.setFrame(String(Math.floor(time * 8 + seed) % 4));
        g.setAlpha(0.75 + 0.12 * Math.sin(time * 5 + seed) + 0.06 * Math.sin(time * 13 + seed * 2));
      } });
    }
    for (const l of bg.lights) if (l.kind === 'window') this.layer.add(this.add.image(l.x, l.y, 'glowBlue').setBlendMode(Phaser.BlendModes.ADD).setDepth(8.4).setScale(1.2));
    for (const l of bg.lights) if (l.kind === 'exit') {
      const g = this.add.image(l.x, l.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(8.5).setScale(2.4);
      this.layer.add(g);
      this.objs.push({ update: (time) => g.setAlpha(0.8 + 0.15 * Math.sin(time * 2)) });
    }

    // checkpoints: braziers
    for (const c of w.checkpoints) {
      const s = this.add.sprite(c.cx * TILE + 8, (c.cy + 1) * TILE, 'brazier', '0').setOrigin(0.5, 1).setDepth(3);
      const g = this.add.image(s.x, s.y - 18, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(8.5).setVisible(false);
      this.layer.add([s, g]);
      this.objs.push({ update: (time) => {
        s.setFrame(c.lit ? String(1 + (Math.floor(time * 9) % 3)) : '0');
        g.setVisible(c.lit).setAlpha(0.8 + 0.1 * Math.sin(time * 6));
      } });
    }
    // pressure plates
    for (const p of w.plates) {
      const s = this.add.sprite(p.cx * TILE, p.floorY - 4, 'plate', '0').setOrigin(0).setDepth(3);
      this.layer.add(s);
      this.objs.push({ update: () => s.setFrame(p.down ? '1' : '0') });
    }
    // gates and doors slide up into the ceiling
    for (const gate of w.gates) {
      const rows = gate.rows;
      const s = this.add.image(gate.cx * TILE, gate.top * TILE, this.tex('gate' + rows, () => gateTexture(rows))).setOrigin(0).setDepth(6.5);
      this.layer.add(s);
      const H = rows * TILE;
      this.objs.push({ update: () => {
        const o = gate.open;
        s.setCrop(0, o * H, 16, Math.max(0.01, (1 - o) * H));
        s.y = gate.top * TILE - o * H;
      } });
    }
    for (const d of w.doors) {
      const rows = d.bottom - d.top + 1;
      const s = this.add.image(d.cx * TILE, d.top * TILE, this.tex('door' + rows, () => doorTexture(rows))).setOrigin(0).setDepth(6.5);
      this.layer.add(s);
      const H = rows * TILE;
      this.objs.push({ update: () => {
        s.setCrop(0, d.open * H, 16, Math.max(0.01, (1 - d.open) * H));
        s.y = d.top * TILE - d.open * H;
      } });
    }
    // spikes
    for (const sp of w.spikes) {
      const s = this.add.sprite(sp.cx * TILE, sp.cy * TILE + 2, 'spikes', '0').setOrigin(0).setDepth(3);
      this.layer.add(s);
      this.objs.push({ update: () => s.setFrame(String(sp.phase)) });
    }
    // slicers (drawn over the hero)
    for (const sl of w.slicers) {
      const rows = sl.bottom - sl.top + 1;
      const key = this.tex('slicer' + rows, () => slicerFrames(rows), 16, rows * TILE);
      const s = this.add.sprite(sl.cx * TILE, sl.top * TILE, key, '0').setOrigin(0).setDepth(7);
      this.layer.add(s);
      this.objs.push({ update: () => s.setFrame(String(sl.phase)) });
    }
    // items bob gently
    for (const it of w.items) {
      const s = this.add.image(it.cx * TILE + 8, (it.cy + 1) * TILE - 8, 'items', it.kind).setDepth(3);
      const g = it.kind === 'sword' || it.kind === 'flask' ? this.add.image(s.x, s.y, 'glint').setBlendMode(Phaser.BlendModes.ADD).setDepth(8.5).setScale(2).setAlpha(0.5) : null;
      this.layer.add(s); if (g) this.layer.add(g);
      const base = s.y, seed = it.cx;
      this.objs.push({ update: (time) => {
        s.setVisible(!it.taken);
        s.y = Math.round(base - 1 + Math.sin(time * 2.5 + seed) * 1.5);
        g?.setVisible(!it.taken).setAlpha(0.35 + 0.2 * Math.sin(time * 3));
      } });
    }
    // crumbling floors
    const lk = this.tex('loose_' + this.theme, () => looseFrames(this.theme), 16, 16);
    for (const l of w.loose) {
      const s = this.add.sprite(l.cx * TILE, l.cy * TILE, lk, '0').setOrigin(0).setDepth(6);
      this.layer.add(s);
      this.objs.push({ update: () => {
        s.setVisible(l.state !== 'gone');
        s.setFrame(l.state === 'shake' ? '1' : '0');
        const j = l.state === 'shake' ? Math.round(Math.sin(l.t * 70)) : 0;
        s.x = l.cx * TILE + j * 0.5; s.y = l.cy * TILE + (l.state === 'shake' ? Math.abs(j) * 0.5 : 0);
      } });
    }

    this.layer.add(this.add.image(0, 0, 'fg').setOrigin(0).setDepth(5.5));

    // guards and hero
    for (const g of w.guards) {
      const s = this.add.sprite(g.x, g.y, 'g_' + g.kind, 'idle0').setOrigin(FEET_X / FRAME_W, FEET_Y / FRAME_H).setDepth(4);
      if (g.kind === 'boss') s.setScale(1.12);
      const pips = this.add.graphics().setDepth(9);
      const glint = this.add.image(0, 0, 'glint').setBlendMode(Phaser.BlendModes.ADD).setDepth(9).setVisible(false);
      this.layer.add([s, pips, glint]);
      this.guardSprites.set(g, { s, pips, glint });
    }
    this.hero = this.add.sprite(w.player.x, w.player.y, 'hero', 'idle0').setOrigin(FEET_X / FRAME_W, FEET_Y / FRAME_H).setDepth(5);
    this.layer.add(this.hero);
    this.layer.sort('depth');

    // darkness with holes of light
    this.dark = this.add.renderTexture(0, 0, 10, 10).setOrigin(0).setScrollFactor(0).setDepth(9.5);
    this.layout();
    cam.startFollow(this.hero, true, 0.14, 0.14, 0, 18);
    cam.setDeadzone(24, 20);
    cam.centerOn(w.player.x, w.player.y - 18);
    this.built = w;
  }

  private lastNow = 0;

  update() {
    const host = this.host;
    // real elapsed time (Phaser's own delta is smoothed, which would slow the game down on weak devices)
    const now = performance.now();
    const dt = this.lastNow ? (now - this.lastNow) / 1000 : 0;
    this.lastNow = now;
    host.frame(dt);
    const w = host.world;
    if (!w) return;
    if (w !== this.built) this.build(w);
    this.handle(w.drain());
    this.draw(w);
  }

  // ---------------------------------------------------------------- events
  private handle(events: SimEvent[]) {
    if (!events.length) return;
    const cam = this.cameras.main;
    const midX = cam.midPoint.x, half = cam.worldView.width / 2 || 200;
    for (const e of events) {
      if (e.type === 'sfx') audio.play(e.name, e.x === undefined ? 0 : Math.max(-1, Math.min(1, (e.x - midX) / half)) * 0.7);
      else if (e.type === 'fx') {
        if (e.name === 'dust') this.dust.explode(6, e.x, e.y - 1);
        else if (e.name === 'spark') this.sparks.explode(10, e.x, e.y);
        else this.chips.explode(10, e.x, e.y);
      } else if (e.type === 'shake') { if (this.host.shakeOn) cam.shake(110 + e.amount * 20, 0.0016 * e.amount); }
      else if (e.type === 'blocked') this.dust.explode(3, e.x, e.y);
    }
    this.host.onEvents(events);
  }

  // ---------------------------------------------------------------- per frame
  private draw(w: World) {
    const time = this.time.now / 1000;
    for (const o of this.objs) o.update(time);
    this.drawHero(w.player);
    for (const [g, v] of this.guardSprites) this.drawGuard(g, v, w);
    // falling slabs and rubble
    while (this.debrisSprites.length < w.debris.length) { const s = this.add.image(0, 0, this.tex('loose_' + this.theme, () => looseFrames(this.theme), 16, 16), '1').setOrigin(0.5, 1).setDepth(6); this.layer.add(s); this.debrisSprites.push(s); }
    this.debrisSprites.forEach((s, i) => { const d = w.debris[i]; s.setVisible(!!d); if (d) s.setPosition(Math.round(d.x), Math.round(d.y)); });
    while (this.rubbleSprites.length < w.rubble.length) { const s = this.add.image(0, 0, 'items', 'rubble').setOrigin(0.5, 1).setDepth(3); this.layer.add(s); this.rubbleSprites.push(s); }
    this.rubbleSprites.forEach((s, i) => { const r = w.rubble[i]; s.setVisible(!!r); if (r) s.setPosition(Math.round(r.x), Math.round(r.y)); });

    // parallax far wall
    const cam = this.cameras.main;
    this.far.tilePositionX = cam.scrollX * 0.3;
    this.far.tilePositionY = cam.scrollY * 0.3;
    this.drawLight(w);
  }

  private drawLight(w: World) {
    const cam = this.cameras.main;
    const view = cam.worldView;
    const rt = this.dark;
    rt.clear();
    rt.fill(0x05030c, DARKNESS[this.theme]);
    const erase = (x: number, y: number, r: number, a: number) => {
      if (x + r < view.x || x - r > view.right || y + r < view.y || y - r > view.bottom) return;
      this.lightImg.setScale((r * 2) / 128).setAlpha(a);
      rt.erase(this.lightImg, x - view.x, y - view.y);
    };
    for (const l of this.glowSpots) erase(l.x, l.y, l.r, l.kind === 'window' ? 0.6 : 0.95);
    for (const c of w.checkpoints) if (c.lit) erase(c.cx * TILE + 8, c.cy * TILE, 60, 0.9);
    erase(w.player.x, w.player.y - 14, 56, 0.85);
  }

  private drawHero(p: Player) {
    const s = this.hero;
    const key = p.hasSword ? 'heroS' : 'hero';
    if (s.texture.key !== key) s.setTexture(key, 'idle0');
    this.walkDist += Math.abs(p.x - this.lastX);
    this.lastX = p.x;
    let f = 'idle0';
    const t = this.time.now / 1000;
    switch (p.state) {
      case 'idle': f = p.landT > 0 ? 'crouch' : Math.floor(t / 0.7) % 2 ? 'idle1' : 'idle0'; break;
      case 'walk': f = `walk${Math.floor(this.walkDist / 3.6) % 8}`; break;
      case 'run': f = `run${Math.floor(this.walkDist / 5.5) % 8}`; break;
      case 'crouch': f = Math.abs(p.vx) > 2 ? `crawl${Math.floor(this.walkDist / 3) % 4}` : 'crouch'; break;
      case 'jump': f = p.jumpKind === 'up' ? 'jumpUp' : 'jump'; break;
      case 'fall': f = p.jumpKind === 'up' ? 'jumpUp' : p.jumpKind === 'run' && p.vy < 160 ? 'jump' : 'fall'; break;
      case 'hang': f = Math.floor(t / 0.9) % 2 ? 'hang1' : 'hang0'; break;
      case 'climb': {
        const dur = p.climbDown ? 0.4 : 0.52;
        const k = Math.min(0.999, p.st / dur);
        const idx = p.climbDown ? 3 - Math.min(3, Math.floor(k * 4)) : Math.min(3, Math.floor(k * 4));
        f = `climb${idx}`;
        break;
      }
      case 'combat':
        f = p.stagger > 0 ? 'hurt' : p.atkPhase === 'windup' ? 'windup' : p.atkPhase === 'active' ? 'strike' : p.blockT > 0 ? 'block'
          : Math.abs(p.vx) > 3 ? `walk${Math.floor(this.walkDist / 3.6) % 8}` : Math.floor(t / 0.5) % 2 ? 'stance1' : 'stance0';
        if (f.startsWith('walk') && p.hasSword) f = Math.floor(this.walkDist / 4) % 2 ? 'stance1' : 'stance0';
        break;
      case 'hurt': f = 'hurt'; break;
      case 'dead': f = 'dead'; break;
    }
    s.setFrame(f);
    s.setFlipX(p.face < 0);
    s.setPosition(Math.round(p.x), Math.round(p.y));
    // gentle, steady transparency while protected after a hit (no strobing)
    s.setAlpha(p.invuln > 0 && !p.dead ? 0.6 : 1);
  }

  private drawGuard(g: Guard, v: { s: Spr; pips: Phaser.GameObjects.Graphics; glint: Img }, w: World) {
    const { s, pips, glint } = v;
    let f = 'stance0';
    if (g.dead) f = 'dead';
    else if (g.state === 'hurt' || g.stagger > 0) f = 'hurt';
    else if (g.atkPhase === 'windup') f = 'windup';
    else if (g.atkPhase === 'active') f = 'strike';
    else if (g.blockT > 0) f = 'block';
    else if (!g.alert) f = 'idle0';
    else if (Math.abs(g.vx) > 3) f = Math.floor(g.x / 4) % 2 ? 'stance1' : 'stance0';
    s.setFrame(f);
    s.setFlipX(g.face < 0);
    s.setPosition(Math.round(g.x), Math.round(g.y));
    if (g.dead) s.setAlpha(Math.max(0.25, 1 - Math.max(0, g.deadT - 1.5) * 0.5));
    // the telegraph: a glint on the raised blade, growing until the strike
    const wind = g.atkPhase === 'windup';
    glint.setVisible(wind);
    if (wind) {
      const k = Math.min(1, g.atkT / g.k.windup);
      glint.setPosition(g.x - g.face * 9, g.y - 36).setScale(0.6 + k * 0.9).setAlpha(0.5 + k * 0.5);
    }
    // health pips over a guard you are fighting
    pips.clear();
    if (!g.dead && g.alert && Math.abs(g.x - w.player.x) < COMBAT.engageRange + 40) {
      const n = g.k.hp, x0 = g.x - n * 2.5, y = g.y - 36 - (g.kind === 'boss' ? 5 : 0);
      for (let i = 0; i < n; i++) {
        pips.fillStyle(0x000000, 0.6).fillRect(x0 + i * 5 - 0.5, y - 0.5, 4, 3);
        pips.fillStyle(i < g.hp ? 0xe8463a : 0x4a2a2a, 1).fillRect(x0 + i * 5, y, 3, 2);
      }
    }
  }
}
