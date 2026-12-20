import { beforeEach, describe, expect, it } from 'vitest';
import { cleanProgress, cleanSettings, loadProgress, loadSettings, SAVE_KEY, saveProgress, SETTINGS_KEY } from '../src/core/save';
import { freshPersist } from '../src/sim/world';

// a tiny in-memory localStorage for node
class MemStore {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  key() { return null; }
  get length() { return this.m.size; }
}

describe('saving', () => {
  let mem: MemStore;
  beforeEach(() => { mem = new MemStore(); (globalThis as unknown as { localStorage: MemStore }).localStorage = mem; });

  it('round-trips progress', () => {
    const p = { v: 1 as const, level: 2, persist: { ...freshPersist({ hasSword: true, maxHp: 4 }), checkpoint: 'c13,3', keys: 1 }, time: 321.5, deaths: 4, finished: false };
    saveProgress(p);
    expect(loadProgress(5)).toEqual({ progress: p, damaged: false });
  });

  it('survives broken JSON: reports it, keeps a copy aside, starts clean', () => {
    mem.setItem(SAVE_KEY, '{"v":1,"level":');
    const r = loadProgress(5);
    expect(r).toEqual({ progress: null, damaged: true });
    expect(mem.getItem(SAVE_KEY + '_broken')).toContain('"level"');
    expect(mem.getItem(SAVE_KEY)).toBeNull();
  });

  it('rejects impossible values instead of crashing', () => {
    expect(cleanProgress({ v: 1, level: 99, persist: {} }, 5)).toBeNull();
    expect(cleanProgress({ v: 2, level: 0, persist: {} }, 5)).toBeNull();
    expect(cleanProgress('hello', 5)).toBeNull();
    const p = cleanProgress({ v: 1, level: 1, persist: { keys: -5, maxHp: 999, collected: [1, 'a', null] }, time: 'x', deaths: -1 }, 5)!;
    expect(p.persist.keys).toBe(0);
    expect(p.persist.maxHp).toBe(6);
    expect(p.persist.collected).toEqual(['a']);
    expect(p.time).toBe(0);
    expect(p.deaths).toBe(0);
  });

  it('settings fall back to defaults field by field', () => {
    mem.setItem(SETTINGS_KEY, JSON.stringify({ lang: 'fr', sfx: false, ctrlSize: 50 }));
    const s = loadSettings();
    expect(s.lang).toBe('ar');
    expect(s.sfx).toBe(false);
    expect(s.ctrlSize).toBe(1.5);
    expect(cleanSettings(null).music).toBe(true);
  });

  it('works when storage is unavailable', () => {
    (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
    expect(loadProgress(5)).toEqual({ progress: null, damaged: false });
    expect(() => saveProgress({ v: 1, level: 0, persist: freshPersist(), time: 0, deaths: 0, finished: false })).not.toThrow();
    expect(loadSettings().lang).toBe('ar');
  });
});
