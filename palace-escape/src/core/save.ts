import { PLAYER } from '../config';
import type { Lang } from '../levels/types';
import type { Persist } from '../sim/world';

/**
 * Everything is kept in this browser's localStorage: no account, no server.
 * Damaged or unexpected data never crashes the game: it is set aside under a
 * "_broken" key and replaced with defaults.
 */
export const SAVE_KEY = 'palace_escape_save_v1';
export const SETTINGS_KEY = 'palace_escape_settings_v1';

export interface Settings {
  lang: Lang;
  sfx: boolean;
  music: boolean;
  /** touch button size, 0.7 – 1.5 */
  ctrlSize: number;
  /** touch button opacity, 0.15 – 0.9 */
  ctrlOpacity: number;
  shake: boolean;
}

export interface Progress {
  v: 1;
  /** 0-based level index */
  level: number;
  persist: Persist;
  time: number;
  deaths: number;
  finished: boolean;
}

export const defaultSettings = (): Settings => ({
  lang: 'ar',
  sfx: true,
  music: true,
  ctrlSize: 1,
  ctrlOpacity: 0.45,
  shake: true,
});

/** localStorage can be missing or throw (private mode, blocked storage). */
function store(): Storage | null {
  try {
    const s = globalThis.localStorage;
    const k = '__pe_test__';
    s.setItem(k, '1'); s.removeItem(k);
    return s;
  } catch { return null; }
}

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 500) : []);

export function cleanSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  return {
    lang: r.lang === 'en' || r.lang === 'ar' ? r.lang : d.lang,
    sfx: bool(r.sfx, d.sfx),
    music: bool(r.music, d.music),
    ctrlSize: num(r.ctrlSize, 0.7, 1.5, d.ctrlSize),
    ctrlOpacity: num(r.ctrlOpacity, 0.15, 0.9, d.ctrlOpacity),
    shake: bool(r.shake, d.shake),
  };
}

/** Returns a valid Progress, or null if the data can't be trusted. */
export function cleanProgress(raw: unknown, levelCount: number): Progress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return null;
  if (typeof r.level !== 'number' || !Number.isInteger(r.level) || r.level < 0 || r.level >= levelCount) return null;
  const p = r.persist as Record<string, unknown> | undefined;
  if (!p || typeof p !== 'object') return null;
  return {
    v: 1,
    level: r.level,
    persist: {
      checkpoint: typeof p.checkpoint === 'string' ? p.checkpoint : null,
      collected: strArr(p.collected),
      opened: strArr(p.opened),
      deadGuards: strArr(p.deadGuards),
      keys: Math.floor(num(p.keys, 0, 9, 0)),
      hasSword: bool(p.hasSword, false),
      maxHp: Math.floor(num(p.maxHp, 1, PLAYER.maxHpCap, PLAYER.startHp)),
    },
    time: num(r.time, 0, 1e7, 0),
    deaths: Math.floor(num(r.deaths, 0, 1e6, 0)),
    finished: bool(r.finished, false),
  };
}

function readJSON(key: string): { ok: true; value: unknown } | { ok: false; raw: string } | null {
  const s = store();
  if (!s) return null;
  let raw: string | null = null;
  try { raw = s.getItem(key); } catch { return null; }
  if (raw === null) return null;
  try { return { ok: true, value: JSON.parse(raw) }; } catch { return { ok: false, raw }; }
}

function setAside(key: string, raw: string) {
  const s = store();
  try { s?.setItem(key + '_broken', raw.slice(0, 20000)); s?.removeItem(key); } catch { /* storage full or blocked: ignore */ }
}

export function loadSettings(): Settings {
  const r = readJSON(SETTINGS_KEY);
  if (!r) return defaultSettings();
  if (!r.ok) { setAside(SETTINGS_KEY, r.raw); return defaultSettings(); }
  return cleanSettings(r.value);
}

export function saveSettings(s: Settings) {
  try { store()?.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/** `damaged` is true when there was a save but it could not be read. */
export function loadProgress(levelCount: number): { progress: Progress | null; damaged: boolean } {
  const r = readJSON(SAVE_KEY);
  if (!r) return { progress: null, damaged: false };
  if (!r.ok) { setAside(SAVE_KEY, r.raw); return { progress: null, damaged: true }; }
  const p = cleanProgress(r.value, levelCount);
  if (!p) { setAside(SAVE_KEY, JSON.stringify(r.value)); return { progress: null, damaged: true }; }
  return { progress: p, damaged: false };
}

export function saveProgress(p: Progress) {
  try { store()?.setItem(SAVE_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

export function clearProgress() {
  try { store()?.removeItem(SAVE_KEY); } catch { /* ignore */ }
}
