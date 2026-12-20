import { describe, expect, it } from 'vitest';
import { COMBAT, MAX_FRAME_TIME, PLAYER, SIM_STEP, TILE } from '../src/config';
import { LEVELS } from '../src/levels';
import { parseLevel } from '../src/levels/parse';
import type { LevelDef } from '../src/levels/types';
import { noInput, type Input } from '../src/sim/input';
import { freshPersist, World } from '../src/sim/world';

const lvl = (map: string[], legend: LevelDef['legend'] = {}): LevelDef => ({ name: { ar: 't', en: 't' }, subtitle: { ar: '', en: '' }, theme: 'dungeon', map, legend });
const steps = (w: World, sec: number, inp: Partial<Input> = {}) => { for (let i = 0; i < Math.round(sec / SIM_STEP); i++) w.step(SIM_STEP, { ...noInput(), ...inp }); };
const tap = (w: World, k: keyof Input, extra: Partial<Input> = {}) => { steps(w, 2 * SIM_STEP, { ...extra, [k]: true }); steps(w, SIM_STEP, extra); };

/** Same frame loop the game uses: frames of any length are cut into fixed steps, leftovers carried over. */
const accs = new WeakMap<World, number>();
function frame(w: World, dt: number, inp: Partial<Input> = {}) {
  let acc = (accs.get(w) ?? 0) + Math.min(dt, MAX_FRAME_TIME);
  while (acc >= SIM_STEP) { w.step(SIM_STEP, { ...noInput(), ...inp }); acc -= SIM_STEP; }
  accs.set(w, acc);
}

const ROOM = lvl([
  '##############################',
  '#                            #',
  '#                            #',
  '#                            #',
  '#######   ##########   #######',
  '#                            #',
  '#                            #',
  '#  @                       X #',
  '##############################',
]);

describe('movement and collisions', () => {
  it('never falls through the floor or walls, even at a very low frame rate', () => {
    const w = new World(ROOM, freshPersist());
    // a long fall at 4 frames per second, then running into a wall
    w.player.place(8 * TILE + 8, 3 * TILE); // in the hole of the upper floor
    w.player.onGround = false; w.player.state = 'fall';
    for (let i = 0; i < 12; i++) frame(w, 0.25);
    expect(w.player.y).toBe(8 * TILE);
    expect(w.grid.bodyHits(w.player)).toBe(false);
    for (let i = 0; i < 40; i++) frame(w, 0.25, { left: true });
    expect(w.player.x - w.player.w / 2).toBeGreaterThanOrEqual(TILE - 0.01);
    expect(w.grid.bodyHits(w.player)).toBe(false);
  });

  it('gives the same result at 30 fps and 144 fps (frame-rate independent)', () => {
    const run = (fps: number) => {
      const w = new World(ROOM, freshPersist());
      for (let i = 0; i < fps * 1.5; i++) frame(w, 1 / fps, { right: true });
      return w.player.x;
    };
    expect(Math.abs(run(30) - run(144))).toBeLessThan(PLAYER.runSpeed * SIM_STEP * 6);
  });

  it('walks, then breaks into a run while the direction is held', () => {
    const w = new World(ROOM, freshPersist());
    steps(w, 0.2, { right: true });
    expect(w.player.state).toBe('walk');
    steps(w, 0.4, { right: true });
    expect(w.player.state).toBe('run');
  });

  it('careful steps stop at the edge of a pit', () => {
    const w = new World(lvl(['#########', '#       #', '#       #', '#@      #', '####  ###', '#     X #', '#########']), freshPersist());
    steps(w, 3, { right: true, block: true });
    expect(w.player.onGround).toBe(true);
    expect(w.player.state).not.toBe('fall');
    expect(w.player.x).toBeLessThan(4 * TILE + 5);
  });

  it('jumps up, catches the ledge above, and climbs onto it', () => {
    const w = new World(ROOM, freshPersist());
    // the hole above is at columns 7-9; stand at its right side facing the ledge (column 10)
    w.player.place(10 * TILE - 5.5, 8 * TILE); w.player.face = 1;
    tap(w, 'jump');
    steps(w, 0.6);
    expect(w.player.state).toBe('hang');
    tap(w, 'jump');
    steps(w, 0.8);
    expect(w.player.state).toBe('idle');
    expect(w.player.y).toBe(4 * TILE);
  });

  it('drifts into place when jumping up a little away from the ledge', () => {
    const w = new World(ROOM, freshPersist());
    w.player.place(10 * TILE - 14, 8 * TILE); w.player.face = 1;
    tap(w, 'jump');
    steps(w, 0.6);
    expect(w.player.state).toBe('hang');
  });

  it('cannot climb onto a ledge with no room above it, and never ends inside a wall', () => {
    const w = new World(ROOM, freshPersist());
    w.player.place(10 * TILE - 5.5, 8 * TILE); w.player.face = 1;
    tap(w, 'jump');
    steps(w, 0.6);
    expect(w.player.state).toBe('hang');
    // something now fills the space on top of the ledge (as a shut gate would)
    w.grid.setDyn(10, 3, 1); w.grid.setDyn(10, 2, 1);
    w.grid.setDyn(11, 3, 1); w.grid.setDyn(11, 2, 1);
    tap(w, 'jump');
    steps(w, 1);
    expect(w.player.state).toBe('hang');
    // with one tile of room, the climb ends crouched
    w.grid.setDyn(10, 3, 0); w.grid.setDyn(11, 3, 0);
    tap(w, 'jump');
    steps(w, 1);
    expect(w.player.state).toBe('crouch');
    expect(w.grid.bodyHits(w.player)).toBe(false);
  });

  it('can still jump just after walking off an edge (coyote time)', () => {
    const w = new World(lvl(['##########', '#        #', '#        #', '#@       #', '####   ###', '#       X#', '##########']), freshPersist());
    steps(w, 0.7, { right: true });
    let t = 0;
    while (w.player.onGround && t < 3) { steps(w, SIM_STEP, { right: true }); t += SIM_STEP; }
    expect(w.player.state).toBe('fall');
    steps(w, 0.05, { right: true });
    tap(w, 'jump', { right: true });
    expect(w.player.state).toBe('jump');
  });

  it('remembers a jump pressed just before landing (jump buffer)', () => {
    const w = new World(ROOM, freshPersist());
    w.player.place(8 * TILE + 8, 8 * TILE - 6); w.player.onGround = false; w.player.state = 'fall'; w.player.vy = 100;
    tap(w, 'jump'); // pressed while still in the air
    steps(w, 0.06);
    expect(['jump', 'fall']).toContain(w.player.state);
    expect(w.player.vy).toBeLessThan(0);
  });

  it('short falls are safe, two floors hurt, three floors kill', () => {
    // drop = distance in px from the feet to the floor below
    const drop = (px: number) => {
      const rows = px / TILE;
      const map = ['#####', '#@  #', '#   #'];
      for (let i = 0; i < rows; i++) map.push('#   #');
      map.push('#  X#', '#####');
      const w = new World(lvl(map), freshPersist());
      w.player.place(1.5 * TILE, 3 * TILE); w.player.onGround = false; w.player.state = 'fall';
      steps(w, 2);
      return w.player;
    };
    expect(drop(64).hp).toBe(3); // 1 floor
    const hurt = drop(128); // 2 floors
    expect(hurt.hp).toBe(2);
    expect(hurt.dead).toBe(false);
    expect(drop(192).dead).toBe(true); // 3 floors
  });

  it('crouches into a low passage and cannot stand up inside it', () => {
    const w = new World(lvl(['##########', '#        #', '#   #### #', '#@      X#', '##########']), freshPersist());
    steps(w, 0.1, { down: true });
    expect(w.player.state).toBe('crouch');
    steps(w, 4, { down: true, right: true });
    expect(w.player.x).toBeGreaterThan(6 * TILE);
    steps(w, 0.3); // let go of down while under the low ceiling
    expect(w.player.state).toBe('crouch');
    expect(w.grid.bodyHits(w.player)).toBe(false);
  });

  it('hangs from an edge with down, and lets go with down', () => {
    const w = new World(lvl(['#######', '#     #', '#     #', '#@    #', '###   #', '#     #', '#     #', '#     #', '#  X  #', '#######']), freshPersist());
    w.player.place(3 * TILE + 3, 4 * TILE); w.player.face = 1;
    tap(w, 'down');
    steps(w, 0.6);
    expect(w.player.state).toBe('hang');
    tap(w, 'down');
    steps(w, 1.5);
    expect(w.player.onGround).toBe(true);
    expect(w.player.hp).toBe(3);
  });
});

describe('traps', () => {
  it('a loose floor shakes, then drops, and is restored after a death', () => {
    const w = new World(lvl(['#########', '#       #', '#       #', '#@      #', '###L#####', '#       #', '#  X    #', '#########']), freshPersist());
    w.player.place(3.5 * TILE, 4 * TILE);
    steps(w, 0.2);
    expect(w.loose[0].state).toBe('shake');
    steps(w, 1);
    expect(w.loose[0].state).toBe('gone');
    expect(w.player.y).toBeGreaterThan(4 * TILE);
    w.player.die(w, 'fall'); steps(w, 0.1);
    w.respawn();
    expect(w.loose[0].state).toBe('still');
    expect(w.grid.solid(3, 4)).toBe(true);
  });

  it('spikes kill only while raised, and warn first', () => {
    const w = new World(lvl(['#######', '#     #', '#     #', '#@ ^ X#', '#######']), freshPersist());
    const sp = w.spikes[0];
    const seen: number[] = [];
    for (let i = 0; i < 400; i++) { w.step(SIM_STEP, noInput()); if (seen[seen.length - 1] !== sp.phase) seen.push(sp.phase); }
    expect(seen.slice(0, 4)).toEqual([0, 1, 2, 0]);
    // stand on them while down: safe
    while (sp.phase !== 0) w.step(SIM_STEP, noInput());
    w.player.place(3.5 * TILE, 4 * TILE);
    steps(w, 0.5);
    expect(w.player.dead).toBe(false);
    steps(w, 2.5);
    expect(w.player.dead).toBe(true);
    expect(w.player.deathCause).toBe('spikes');
  });

  it('a pressure plate opens its gate; a gate blocks until open', () => {
    const w = new World(lvl(['##########', '#      A #', '#        #', '#@  p   X#', '##########'], { p: { type: 'plate', gates: ['A'] }, A: { type: 'gate', id: 'A' } }), freshPersist());
    // walk into the shut gate: blocked
    w.player.place(6 * TILE, 4 * TILE);
    steps(w, 1, { right: true });
    expect(w.player.x).toBeLessThan(7 * TILE);
    // step on the plate
    w.player.place(4.5 * TILE, 4 * TILE);
    steps(w, 0.2);
    expect(w.plates[0].down).toBe(true);
    steps(w, 1);
    expect(w.gates[0].open).toBe(1);
    steps(w, 3, { right: true });
    expect(w.status).toBe('complete');
    expect(w.persist.opened).toContain('gate:A');
  });

  it('a timed gate closes again, but never on top of the hero', () => {
    const w = new World(lvl(['##########', '#      A #', '#        #', '#@  p   X#', '##########'], { p: { type: 'plate', gates: ['A'], hold: 1 }, A: { type: 'gate', id: 'A' } }), freshPersist());
    w.player.place(4.5 * TILE, 4 * TILE);
    steps(w, 0.8);
    w.player.place(7.5 * TILE, 4 * TILE); // stand right under the gate
    steps(w, 6);
    expect(w.grid.bodyHits(w.player)).toBe(false);
    w.player.place(2 * TILE, 4 * TILE);
    steps(w, 4);
    expect(w.gates[0].open).toBe(0);
  });

  it('a locked door needs a key, then opens for good', () => {
    const w = new World(lvl(['##########', '#        #', '#        #', '#@ k  DX #', '##########']), freshPersist());
    w.player.place(5 * TILE, 4 * TILE);
    steps(w, 1, { right: true });
    expect(w.doors[0].opening).toBe(false);
    w.player.place(3.5 * TILE, 4 * TILE);
    steps(w, 0.1);
    expect(w.player.keys).toBe(1);
    steps(w, 4, { right: true });
    expect(w.doors[0].opening).toBe(true);
    expect(w.status).toBe('complete');
  });

  it('respawns at the last checkpoint with what was collected before it, and full health', () => {
    const w = new World(lvl(['############', '#          #', '#          #', '#@ k ! +  X#', '############']), freshPersist());
    w.player.hp = 1;
    steps(w, 1.2, { right: true });
    expect(w.persist.checkpoint).not.toBeNull();
    expect(w.player.hp).toBe(3);
    w.player.die(w, 'sword');
    steps(w, 0.1);
    w.respawn();
    expect(w.player.keys).toBe(1);
    expect(w.player.x).toBeCloseTo(5.5 * TILE);
    expect(w.status).toBe('play');
  });
});

describe('sword fighting', () => {
  const arena = () => {
    const w = new World(lvl(['############', '#          #', '#          #', '#@    g   X#', '############']), freshPersist({ hasSword: true, maxHp: 3 }));
    return w;
  };

  it('a strike has a windup, hits once in reach, and the guard is protected right after', () => {
    const w = arena();
    const g = w.guards[0];
    w.player.place(g.x - 20, g.y); w.player.face = 1;
    g.alert = true; g.thinkT = 99; // keep the guard passive for this test
    g.k.blockChance; // (normal guard)
    const rand = w.rand; w.rand = () => 0.99; // never block
    tap(w, 'attack');
    expect(w.player.atkPhase).toBe('windup');
    expect(g.hp).toBe(3);
    steps(w, COMBAT.playerWindup + 0.05);
    expect(g.hp).toBe(2);
    steps(w, 0.1);
    expect(g.hp).toBe(2); // one swing, one hit
    w.rand = rand;
  });

  it('cannot mash: a new strike is ignored until the last one recovers', () => {
    const w = arena();
    w.player.place(100, 4 * TILE); w.player.face = 1;
    w.guards.length = 0;
    tap(w, 'attack');
    const serial = w.player.atkSerial;
    tap(w, 'attack'); tap(w, 'attack');
    expect(w.player.atkSerial).toBe(serial);
  });

  it('parrying in time stops the blow and staggers the guard', () => {
    const w = arena();
    const g = w.guards[0];
    w.player.place(g.x - 20, g.y); w.player.face = 1;
    g.alert = true; g.face = -1;
    g.atkPhase = 'windup'; g.atkT = 0; g.struck = false; g.comboLeft = 0;
    steps(w, g.k.windup - 0.1);
    tap(w, 'block');
    steps(w, 0.3);
    expect(w.player.hp).toBe(3);
    expect(g.stagger).toBeGreaterThan(0);
  });

  it('a hit costs one heart, then the hero is briefly protected', () => {
    const w = arena();
    const g = w.guards[0];
    w.player.place(g.x - 20, g.y);
    w.player.damage(w, 1, 1, 'sword');
    expect(w.player.hp).toBe(2);
    w.player.damage(w, 1, 1, 'sword');
    expect(w.player.hp).toBe(2);
    steps(w, PLAYER.invulnTime + 0.1);
    w.player.damage(w, 1, 1, 'sword');
    expect(w.player.hp).toBe(1);
  });

  it('guards do not see through walls, and never walk off an edge', () => {
    const w = new World(lvl(['##############', '#            #', '#     #      #', '#@    #   g X#', '##############']), freshPersist({ hasSword: true, maxHp: 3 }));
    const g = w.guards[0];
    g.face = -1;
    w.player.place(4 * TILE, 4 * TILE);
    steps(w, 1);
    expect(g.alert).toBe(false);
    const w2 = new World(lvl(['############', '#          #', '#          #', '#@    #g  X#', '#### #######', '#          #', '############']), freshPersist({ hasSword: true, maxHp: 3 }));
    const g2 = w2.guards[0];
    w2.player.place(2 * TILE, 4 * TILE);
    const x0 = g2.x;
    steps(w2, 4);
    expect(Math.abs(g2.x - x0)).toBeLessThan(TILE);
  });

  it('a defeated guard stays defeated after the hero dies', () => {
    const w = arena();
    const g = w.guards[0];
    g.hp = 1; g.hurt(w, 1);
    w.player.die(w, 'fall'); steps(w, 0.1);
    w.respawn();
    expect(w.guards.length).toBe(0);
  });
});

describe('level files', () => {
  LEVELS.forEach((def, i) => {
    it(`level ${i + 1} is well formed`, () => {
      const L = parseLevel(def);
      const solid = (x: number, y: number) => L.tiles[y * L.w + x] !== 0;
      expect(solid(L.spawn.cx, L.spawn.cy + 1)).toBe(true);
      for (const c of L.checkpoints) expect(solid(c.cx, c.cy + 1)).toBe(true);
      for (const e of L.exits) expect(solid(e.cx, e.bottom + 1)).toBe(true);
      for (const p of L.plates) expect(solid(p.cx, p.cy + 1)).toBe(true);
      for (const g of L.gates) expect(L.plates.some((p) => p.gates.includes(g.key)) || g.open).toBe(true);
      const keys = L.items.filter((it) => it.kind === 'key').length;
      expect(keys).toBeGreaterThanOrEqual(L.doors.length);
      // the outer border is stone, so nothing can leave the map sideways
      for (let y = 0; y < L.h; y++) { expect(solid(0, y)).toBe(true); expect(solid(L.w - 1, y)).toBe(true); }
    });
  });
});
