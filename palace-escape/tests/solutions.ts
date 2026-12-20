import type { Bot } from './bot';

/** Scripted runs through each level (column numbers refer to the level maps). */
export const SOLUTIONS: ((b: Bot) => void)[] = [
  // 1 — The Cell
  (b) => {
    b.runJump(1);            // over the pit
    b.toFace(28, 1);         // under the hole, facing the wall
    b.jumpUp();              // catch the ledge and climb
    b.goCol(34);
    b.crawlTo(42);           // the low passage
    b.toFace(51, 1);         // careful walk to the shaft edge
    b.climbDownDrop();
    b.goCol(64);
  },
  // 2 — The Corridors
  (b) => {
    b.goCol(20);                       // over the crumbling bridge, onto the plate
    b.wait(0.8);
    b.runJump(1);                      // through gate A, leap the wide gap, catch the ledge
    b.goCol(36);                       // checkpoint
    b.goCol(38);
    const sp = b.w.spikes[0];
    b.waitFor(() => sp.phase === 2, 5, 'spikes up');
    b.waitFor(() => sp.phase === 0, 5, 'spikes down');
    b.goCol(43);
    b.goCol(46);                       // timed plate
    b.goX(57 * 16 + 16 + 4);           // race through gate B before it shuts
    b.toFace(60, 1);
    b.jumpUp();
    b.goCol(64);                       // potion
    b.dropOff(1);
    b.goCol(86);
  },
  // 3 — The Guard Hall
  (b) => {
    b.goCol(10);                       // sword
    b.goCol(13);                       // checkpoint
    b.goCol(18);
    b.fight();                         // guard 1 comes to us
    b.goCol(30);                       // potion
    b.dropOff(1);                      // down the shaft into B
    const sp = b.w.spikes[0];
    b.goCol(42);
    b.waitFor(() => sp.phase === 2, 5, 'spikes up');
    b.waitFor(() => sp.phase === 0, 5, 'spikes down');
    b.goCol(48);
    b.goX(54 * 16 + 12);               // stand on the crumbling floor
    b.waitFor(() => b.p.onGround && b.row === 12, 4, 'fall through to C');
    b.settle();
    b.goCol(50);
    b.fight();                         // guard 2
    b.goCol(32);                       // key
    b.crawlTo(23);                     // life flask behind the low passage
    b.crawlTo(31);
    b.toFace(66, 1);                   // unlock the door
    b.wait(1.2);
    b.goCol(69);
    b.goCol(72);                       // plate opens gate A
    b.wait(1);
    b.toFace(80, 1);
    b.jumpUp();
    b.goCol(86);
    b.fight();                         // guard 3
    b.goCol(102);
  },
  // 4 — The Towers (climbing from the bottom floor to the top)
  (b) => {
    const opened = (s: { phase: number }) => { b.waitFor(() => s.phase === 2, 5, 'shut'); b.waitFor(() => s.phase === 0, 5, 'open'); };
    const slicerAt = (c: number) => b.w.slicers.find((s) => s.cx === c)!;
    const spikesAt = (c: number) => b.w.spikes.find((s) => s.cx === c)!;
    // floor 6, heading right
    b.goCol(10); opened(slicerAt(12)); b.goCol(16);
    b.goCol(18); opened(slicerAt(20)); b.goCol(24);
    b.goCol(28);
    b.toFace(40, -1); b.jumpUp();
    // floor 5, heading left
    b.goCol(36);
    b.goCol(33); opened(spikesAt(30)); b.goCol(27);
    b.goCol(19);                        // over the crumbling bridge
    b.fight();                          // fast guard
    b.goCol(7);
    b.toFace(3, 1); b.jumpUp();
    // floor 4, heading right
    b.goCol(5);
    b.runJump(1);                       // wide gap: catch the ledge
    b.goCol(22); opened(slicerAt(24)); b.goCol(27);
    b.goCol(28);                        // timed plate
    opened(spikesAt(33));
    b.goCol(39);
    b.toFace(40, -1); b.jumpUp();
    // floor 3, heading left
    b.goCol(37); b.goCol(33);
    b.fight();                          // fast guard
    b.goCol(17); opened(slicerAt(15)); b.goCol(11);
    b.toFace(3, 1); b.jumpUp();
    // floor 2, heading right
    b.goCol(5);
    b.goCol(18);                        // run over the crumbling floor
    b.crawlTo(24);
    b.goCol(25); opened(spikesAt(27)); b.goCol(31);
    b.toFace(40, -1); b.jumpUp();
    // floor 1, heading left
    b.goCol(30);                        // life flask
    b.fight();
    b.goCol(4);
  },
  // 5 — The Escape Gate
  (b) => {
    const opened = (s: { phase: number }) => { b.waitFor(() => s.phase === 2, 5, 'shut'); b.waitFor(() => s.phase === 0, 5, 'open'); };
    const slicerAt = (c: number) => b.w.slicers.find((s) => s.cx === c)!;
    const spikesAt = (c: number) => b.w.spikes.find((s) => s.cx === c)!;
    b.goCol(6);
    b.goCol(10); opened(slicerAt(12));
    b.goCol(21);                        // through the blades and over the crumbling bridge
    b.fight();                          // guard
    b.fight();                          // fast guard
    b.toFace(41, 1); b.jumpUp();
    b.goCol(44);
    b.goCol(44); opened(spikesAt(46)); b.goCol(49);
    b.runJump(1);                       // wide gap
    b.goCol(60);
    b.goCol(64);                        // plate: opens gate A down below
    b.wait(0.5);
    b.dropOff(1);
    b.goCol(78); opened(slicerAt(80)); b.goCol(84);
    b.goCol(85);                        // timed plate
    b.goX(96 * 16 + 4);                 // over the crumbling bridge, through gate B
    b.goCol(98); b.goCol(99);
    b.goCol(106);
    b.fight(120);                       // the Captain
    b.goCol(124);
  },
];
