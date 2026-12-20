import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels';
import { freshPersist, World } from '../src/sim/world';
import { SOLUTIONS } from './solutions';
import { runLevel } from './bot';

describe('every level can be finished by pressing the real buttons', () => {
  let carry = { hasSword: false, maxHp: 3 };
  LEVELS.forEach((def, i) => {
    it(`level ${i + 1}: ${def.name.en}`, () => {
      const w = new World(def, freshPersist(carry));
      const b = runLevel(w, SOLUTIONS[i]);
      expect(w.status).toBe('complete');
      carry = { hasSword: w.player.hasSword, maxHp: w.player.maxHp };
      console.log(`level ${i + 1} solved in ${b.t.toFixed(1)} s of game time, hp ${w.player.hp}/${w.player.maxHp}`);
    });
  });
});
