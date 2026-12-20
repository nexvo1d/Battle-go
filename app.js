/*
 * DOS player for phones.
 * Runs the player's own copy of a DOS game, unchanged, inside DOSBox (js-dos "emulators", GPL-2.0).
 * This file only handles: loading the files from the device, the screen, touch/keyboard input,
 * pause/sound and keeping the game's own saved files between visits.
 */
{
'use strict';

const $ = (id) => document.getElementById(id);

/* Sound: phones only allow it after a tap. Remember every audio context the emulator makes,
   and wake them on the next real tap or key press (touchend/click/keydown count as a gesture). */
const audioContexts = [];
for (const name of ['AudioContext', 'webkitAudioContext']) {
  const Orig = window[name];
  if (!Orig) continue;
  const Wrapped = function (...a) { const c = new Orig(...a); audioContexts.push(c); return c; };
  Wrapped.prototype = Orig.prototype;
  window[name] = Wrapped;
}
function wakeAudio() {
  for (const c of audioContexts) if (c.state === 'suspended') c.resume().catch(() => {});
}
for (const t of ['touchend', 'click', 'keydown', 'pointerup']) document.addEventListener(t, wakeAudio, true);

/* ---------- key codes understood by the emulator (js-dos key codes) ---------- */
const KEY = {
  left: 263, right: 262, up: 265, down: 264, shift: 340, ctrl: 341, alt: 342,
  esc: 256, enter: 257, tab: 258, backspace: 259, space: 32,
  home: 268, end: 269, pageup: 266, pagedown: 267, insert: 260, delete: 261,
};
for (let c = 65; c <= 90; c++) KEY[String.fromCharCode(c + 32)] = c;   // a..z
for (let d = 0; d <= 9; d++) KEY[String(d)] = 48 + d;                    // 0..9
for (let f = 1; f <= 12; f++) KEY['f' + f] = 289 + f;                    // f1..f12

/* Browser KeyboardEvent.code -> emulator key (PC keyboard pass-through) */
const CODE = {
  ArrowLeft: KEY.left, ArrowRight: KEY.right, ArrowUp: KEY.up, ArrowDown: KEY.down,
  ShiftLeft: 340, ShiftRight: 344, ControlLeft: 341, ControlRight: 345, AltLeft: 342, AltRight: 346,
  Escape: KEY.esc, Enter: KEY.enter, NumpadEnter: 335, Tab: KEY.tab, Backspace: KEY.backspace, Space: KEY.space,
  Home: KEY.home, End: KEY.end, PageUp: KEY.pageup, PageDown: KEY.pagedown, Insert: KEY.insert, Delete: KEY.delete,
  Minus: 45, Equal: 61, BracketLeft: 91, BracketRight: 93, Backslash: 92, Semicolon: 59, Quote: 39,
  Comma: 44, Period: 46, Slash: 47, Backquote: 96,
};
for (let c = 65; c <= 90; c++) CODE['Key' + String.fromCharCode(c)] = c;
for (let d = 0; d <= 9; d++) { CODE['Digit' + d] = 48 + d; CODE['Numpad' + d] = 320 + d; }
for (let f = 1; f <= 12; f++) CODE['F' + f] = 289 + f;

/* ---------- settings (small, in localStorage) ---------- */
const SKEY = 'dosplayer_settings_v1';
const DEF = { size: 1, op: 0.45, aspect: '4:3', cycles: '3000', vib: true, muted: false };
function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch { s = {}; }
  const out = { ...DEF };
  const num = (v, lo, hi, d) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);
  out.size = num(s.size, 0.7, 1.5, DEF.size);
  out.op = num(s.op, 0.15, 0.9, DEF.op);
  out.aspect = s.aspect === 'px' ? 'px' : '4:3';
  out.cycles = ['3000', '6000', '12000'].includes(s.cycles) ? s.cycles : DEF.cycles;
  out.vib = typeof s.vib === 'boolean' ? s.vib : DEF.vib;
  out.muted = s.muted === true;
  return out;
}
const settings = loadSettings();
function saveSettings() { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* storage off */ } }

/* ---------- IndexedDB: the game files and the files the game changed ---------- */
const DB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      let r;
      try { r = indexedDB.open('dosplayer', 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async get(k) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const q = db.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
  },
  async set(k, v) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k);
      t.oncomplete = () => res(); t.onerror = () => rej(t.error);
    });
  },
  async del(k) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k);
      t.oncomplete = () => res(); t.onerror = () => rej(t.error);
    });
  },
};

/* ---------- reading the file names inside a ZIP (central directory) ---------- */
function zipNames(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const names = [];
  const dec = new TextDecoder('latin1');
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip');
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    names.push(dec.decode(u8.subarray(p + 46, p + 46 + nl)));
    p += 46 + nl + el + cl;
  }
  return names;
}

/* Pick the program to start. Prefer PRINCE.EXE, otherwise let the player choose. */
function programs(names) {
  return names.filter((n) => /\.(exe|com|bat)$/i.test(n) && !n.endsWith('/')).sort((a, b) => a.length - b.length);
}
function preferred(list) {
  return list.find((n) => /(^|\/)prince\.exe$/i.test(n)) || (list.length === 1 ? list[0] : null);
}

/* ---------- UI helpers ---------- */
const ui = {
  msg(text, err) { const m = $('setup-msg'); m.textContent = text || ''; m.classList.toggle('err', !!err); },
  status(text) { $('status').textContent = text || ''; },
  show(id, on) { $(id).hidden = !on; },
  applySettings() {
    const r = document.documentElement.style;
    r.setProperty('--size', settings.size);
    r.setProperty('--op', settings.op);
    $('b-mute').textContent = settings.muted ? '🔇' : '🔊';
    layout();
  },
};

/* ---------- emulator session ---------- */
let game = null;         // { name, kind: 'zip'|'files', zip?, files?, exe }
let ci = null;           // emulator command interface
let paused = false;
let starting = false;
let lastPersist = 0;
let persistTimer = 0;
let savedAt = 0;
let frameW = 320, frameH = 200;
const view = $('screen');
const vctx = view.getContext('2d', { alpha: false });
let img = vctx.createImageData(320, 200);

function dosPath(p) { return p.replace(/\\/g, '/'); }

async function buildInit() {
  emulators.pathPrefix = new URL('emu/', location.href).href;
  const bundle = await emulators.bundle();
  const exe = dosPath(game.exe);
  const parts = exe.split('/');
  const prog = parts.pop();
  const lines = [];
  if (parts.length) lines.push('cd ' + parts.join('\\'));
  lines.push(prog);
  bundle.autoexec(...lines);
  let conf = bundle.dosboxConf.replace(/^cycles=.*$/m, 'cycles=fixed ' + settings.cycles);
  const init = [{ dosboxConf: conf, jsdosConf: bundle.jsdosConf }];
  if (game.kind === 'zip') init.push(new Uint8Array(game.zip));
  else for (const f of game.files) init.push({ path: f.path, contents: new Uint8Array(f.data) });
  const changes = await DB.get('changes').catch(() => null);
  if (changes && changes.byteLength) init.push(new Uint8Array(changes));
  return init;
}

async function start() {
  if (starting || ci) return;
  starting = true;
  showScreen('player');
  ui.status('جارٍ تشغيل المحاكي…');
  try {
    const init = await buildInit();
    ci = await emulators.dosboxWorker(init, { audioWorklet: true });
    const ev = ci.events();
    ev.onFrameSize((w, h) => resizeFrame(w, h));
    ev.onFrame((rgb, rgba) => drawFrame(rgb, rgba));
    ev.onExit(() => { ui.status('انتهى البرنامج. اضغط ☰ ثم «إعادة تشغيل المحاكي».'); });
    resizeFrame(ci.width() || 320, ci.height() || 200);
    if (settings.muted) ci.mute();
    paused = false;
    ui.status('');
    clearInterval(persistTimer);
    persistTimer = setInterval(() => persist(), 15000);
  } catch (e) {
    console.error(e);
    ci = null;
    showScreen('setup');
    ui.msg('تعذّر تشغيل المحاكي: ' + (e && e.message ? e.message : e), true);
  } finally {
    starting = false;
  }
}

async function stop() {
  clearInterval(persistTimer);
  releaseAll();
  if (!ci) return;
  await persist(true);
  const c = ci; ci = null;
  try { await c.exit(); } catch { /* already stopped */ }
}

/* Keep the files the game wrote (its own save file, high scores, settings). */
async function persist(force) {
  if (!ci) return;
  const now = Date.now();
  if (!force && now - lastPersist < 5000) return;
  lastPersist = now;
  try {
    const z = await ci.persist(true);
    if (z && z.byteLength) {
      await DB.set('changes', z.slice().buffer);
      savedAt = Date.now();
    }
  } catch (e) { console.warn('persist failed', e); }
  updateSaveLine();
}
function updateSaveLine() {
  $('save-line').textContent = savedAt
    ? 'آخر نسخ لملفات اللعبة على هذا الجهاز: ' + new Date(savedAt).toLocaleTimeString()
    : 'لم تغيّر اللعبة أي ملف بعد. (حفظ اللعبة نفسها بـ Ctrl+G من المرحلة 3)';
}

/* ---------- picture ---------- */
function resizeFrame(w, h) {
  if (!w || !h) return;
  frameW = w; frameH = h;
  view.width = w; view.height = h;
  img = vctx.createImageData(w, h);
  layout();
}
function drawFrame(rgb, rgba) {
  const d = img.data;
  if (rgba) {
    if (rgba.length === d.length) d.set(rgba);
    else return;
  } else if (rgb) {
    const n = Math.min(rgb.length / 3, d.length / 4);
    for (let i = 0, j = 0, k = 0; i < n; i++, j += 3, k += 4) { d[k] = rgb[j]; d[k + 1] = rgb[j + 1]; d[k + 2] = rgb[j + 2]; d[k + 3] = 255; }
  } else return;
  vctx.putImageData(img, 0, 0);
}
/* Fit the game into the middle area, keeping its shape: 4:3 like the original monitor, or square pixels. */
function layout() {
  const wrap = $('screen-wrap');
  const W = wrap.clientWidth, H = wrap.clientHeight;
  if (!W || !H) return;
  const ratio = settings.aspect === '4:3' ? 4 / 3 : frameW / frameH;
  let w = W, h = W / ratio;
  if (h > H) { h = H; w = H * ratio; }
  view.style.width = Math.floor(w) + 'px';
  view.style.height = Math.floor(h) + 'px';
}

/* ---------- input: every source holds keys; a key goes up when no source holds it ---------- */
const held = new Map();       // key -> Set of holders
function hold(holder, key, on) {
  let s = held.get(key);
  if (!s) { s = new Set(); held.set(key, s); }
  const before = s.size > 0;
  if (on) s.add(holder); else s.delete(holder);
  const after = s.size > 0;
  if (before !== after && ci && !paused) ci.sendKeyEvent(key, after);
}
function releaseHolder(holder) {
  for (const [key, s] of held) if (s.has(holder)) hold(holder, key, false);
}
function releaseAll() {
  for (const [key, s] of held) {
    if (s.size && ci) ci.sendKeyEvent(key, false);
    s.clear();
  }
  pointers.clear();
  paintTouch();
}
function tapKeys(combo) {
  if (!ci || paused) return;
  const keys = combo.split('+').map((k) => KEY[k]);
  keys.forEach((k) => ci.sendKeyEvent(k, true));
  setTimeout(() => { if (ci) [...keys].reverse().forEach((k) => ci.sendKeyEvent(k, false)); }, 90);
}

/* Touch: each finger is tracked by id and can slide between controls. */
const pointers = new Map();   // pointerId -> { x, y }
const dpad = $('dpad');
const btns = [...document.querySelectorAll('#pad-right .act')];

function dpadDir(x, y) {
  const r = dpad.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const dx = x - cx, dy = y - cy;
  const dist = Math.hypot(dx, dy);
  const R = r.width / 2;
  if (dist > R * 1.35) return null;          // finger slid far away: not on the pad
  if (dist < R * 0.22) return { keys: [], dx: 0, dy: 0 };
  // 8 sectors of 45 degrees
  const a = Math.atan2(dy, dx);
  const s = Math.round(a / (Math.PI / 4));   // -4..4
  const map = { 0: ['right'], 1: ['down', 'right'], 2: ['down'], 3: ['down', 'left'], 4: ['left'], '-4': ['left'], '-3': ['up', 'left'], '-2': ['up'], '-1': ['up', 'right'] };
  return { keys: map[s], dx: dx / R, dy: dy / R };
}

function hit(el, x, y, pad) {
  const r = el.getBoundingClientRect();
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

function recompute() {
  const want = new Map();   // holder -> keys
  let dot = null;
  for (const [id, p] of pointers) {
    const keys = [];
    const d = dpadDir(p.x, p.y);
    if (d && (p.pad || hit(dpad, p.x, p.y, 0))) { p.pad = true; keys.push(...d.keys); dot = d; }
    else {
      p.pad = false;
      for (const b of btns) if (hit(b, p.x, p.y, 8)) keys.push(b.dataset.key);
    }
    want.set('p' + id, keys);
  }
  // apply: release what is no longer wanted, press the new
  for (const [key, s] of held) {
    for (const h of [...s]) {
      if (!h.startsWith('p')) continue;
      const ks = want.get(h);
      if (!ks || !ks.some((k) => KEY[k] === key)) hold(h, key, false);
    }
  }
  for (const [h, ks] of want) for (const k of ks) {
    const s = held.get(KEY[k]);
    if (!s || !s.has(h)) { hold(h, KEY[k], true); buzz(); }
  }
  paintTouch(dot);
}

function paintTouch(dot) {
  const on = (k) => (held.get(KEY[k]) || new Set()).size > 0;
  const u = on('up'), d = on('down'), l = on('left'), r = on('right');
  const set = (sel, v) => dpad.querySelector(sel).classList.toggle('on', v);
  set('.u', u && !l && !r); set('.d', d && !l && !r); set('.l', l && !u && !d); set('.r', r && !u && !d);
  set('.ul', u && l); set('.ur', u && r); set('.dl', d && l); set('.dr', d && r);
  for (const b of btns) b.classList.toggle('on', on(b.dataset.key));
  const dotEl = $('dpad-dot');
  if (dot && (dot.dx || dot.dy)) {
    const m = Math.min(1, Math.hypot(dot.dx, dot.dy));
    const a = Math.atan2(dot.dy, dot.dx);
    dotEl.style.transform = `translate(${Math.cos(a) * m * 80}%, ${Math.sin(a) * m * 80}%)`;
  } else dotEl.style.transform = '';
}

let lastBuzz = 0;
function buzz() {
  if (!settings.vib || !navigator.vibrate) return;
  const t = performance.now();
  if (t - lastBuzz < 60) return;
  lastBuzz = t;
  try { navigator.vibrate(8); } catch { /* not allowed */ }
}

const touchArea = $('stage');
touchArea.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.target.closest('#bar')) return;
  usedTouch(e);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pad: false });
  try { touchArea.setPointerCapture(e.pointerId); } catch { /* ok */ }
  recompute();
  e.preventDefault();
});
touchArea.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  recompute();
});
const lift = (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  releaseHolder('p' + e.pointerId);
  recompute();
};
touchArea.addEventListener('pointerup', lift);
touchArea.addEventListener('pointercancel', lift);
touchArea.addEventListener('lostpointercapture', lift);
// no scrolling, zooming, long-press menus or double-tap zoom while playing
for (const t of ['touchstart', 'touchmove', 'touchend']) {
  $('player').addEventListener(t, (e) => { if (!e.target.closest('.sheet, #bar')) e.preventDefault(); }, { passive: false });
}
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => { if (!$('player').hidden) e.preventDefault(); });

function usedTouch(e) {
  if (e.pointerType === 'touch' || e.pointerType === 'pen') document.body.classList.remove('no-touch');
}
if (!matchMedia('(pointer: coarse)').matches) document.body.classList.add('no-touch');

/* PC keyboard: passed straight to the game. P pauses the emulator, M mutes. */
window.addEventListener('keydown', (e) => {
  if ($('player').hidden || !$('menu').hidden || !$('settings').hidden || !$('help').hidden) return;
  if (e.code === 'KeyP' && !e.ctrlKey) { e.preventDefault(); togglePause(); return; }
  if (e.code === 'KeyM' && !e.ctrlKey) { e.preventDefault(); toggleMute(); return; }
  const k = CODE[e.code];
  if (k === undefined) return;
  e.preventDefault();
  if (!e.repeat) hold('kb', k, true) ;
});
window.addEventListener('keyup', (e) => {
  const k = CODE[e.code];
  if (k === undefined) return;
  e.preventDefault();
  const s = held.get(k);
  if (s && s.has('kb')) hold('kb', k, false);
});

/* ---------- pause, sound, background ---------- */
function setPaused(p, why) {
  if (!ci) return;
  if (p === paused) { if (p) openMenu(why); return; }
  if (p) {
    releaseAll();
    ci.pause();
    paused = true;
    persist(true);
    openMenu(why);
  } else {
    paused = false;
    ci.resume();
    closeOverlays();
  }
  $('b-pause').textContent = paused ? '▶' : '⏸';
}
function togglePause() { setPaused(!paused); }
function openMenu(why) {
  $('menu-title').textContent = why || 'متوقفة';
  updateSaveLine();
  ui.show('menu', true);
}
function closeOverlays() { for (const id of ['menu', 'settings', 'help']) ui.show(id, false); ui.show('keys-panel', false); }
function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings();
  if (ci) settings.muted ? ci.mute() : ci.unmute();
  ui.applySettings();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { releaseAll(); if (ci && !paused) setPaused(true, 'توقفت أثناء الخروج من الصفحة'); else persist(true); }
});
window.addEventListener('pagehide', () => { releaseAll(); persist(true); });
window.addEventListener('blur', () => releaseAll());

/* ---------- orientation ---------- */
function checkRotate() {
  const portrait = innerHeight > innerWidth;
  const touchy = !document.body.classList.contains('no-touch');
  const show = portrait && touchy && !$('player').hidden;
  if (show && $('rotate').hidden) { releaseAll(); if (ci && !paused) setPaused(true); }
  ui.show('rotate', show);
  layout();
}
window.addEventListener('resize', checkRotate);
window.addEventListener('orientationchange', () => { releaseAll(); setTimeout(checkRotate, 300); });

/* ---------- screens and buttons ---------- */
function showScreen(id) {
  ui.show('setup', id === 'setup');
  ui.show('player', id === 'player');
  checkRotate();
  requestAnimationFrame(layout);
}

async function refreshSetup() {
  game = await DB.get('game').catch(() => null);
  if (game && !game.exe) game = null;
  ui.show('have-game', !!game);
  ui.show('exe-pick', false);
  if (game) $('game-name').textContent = game.name + ' — ' + game.exe;
}

/* A copy placed next to the page as game/game.zip (not part of the project files) */
async function checkBundled() {
  try {
    const r = await fetch('game/game.zip', { method: 'HEAD', cache: 'no-store' });
    ui.show('bundled', r.ok && (r.headers.get('content-type') || '').indexOf('html') < 0);
  } catch { ui.show('bundled', false); }
}
async function playBundled() {
  ui.msg('جارٍ تحميل ملفات اللعبة…');
  try {
    const r = await fetch('game/game.zip', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    const buf = await r.arrayBuffer();
    const names = zipNames(new Uint8Array(buf));
    const progs = programs(names);
    const pick = preferred(progs);
    if (!pick) { ui.msg('لم أجد PRINCE.EXE داخل game/game.zip.', true); return; }
    const g = { name: 'game.zip', kind: 'zip', zip: buf, exe: pick, bundled: true };
    const prev = await DB.get('game').catch(() => null);
    if (!prev || !prev.bundled || prev.zip.byteLength !== buf.byteLength) {
      await DB.set('game', g).catch(() => {});
      if (prev && !prev.bundled) await DB.del('changes').catch(() => {});
    }
    game = g;
    ui.msg('');
    start();
  } catch (e) {
    ui.msg('تعذّر تحميل game/game.zip.', true);
  }
}

async function takeFiles(kind, files) {
  ui.msg('جارٍ قراءة الملفات…');
  try {
    let g;
    if (kind === 'zip') {
      const f = files[0];
      const buf = await f.arrayBuffer();
      const names = zipNames(new Uint8Array(buf));
      g = { name: f.name, kind: 'zip', zip: buf, names };
    } else {
      const list = [];
      for (const f of files) list.push({ path: f.name, data: await f.arrayBuffer() });
      g = { name: list.length + ' ملفًا', kind: 'files', files: list, names: list.map((f) => f.path) };
    }
    const progs = programs(g.names);
    if (!progs.length) { ui.msg('لم أجد ملف تشغيل (EXE أو COM أو BAT) بين الملفات.', true); return; }
    const pick = preferred(progs);
    if (pick) await choose(g, pick);
    else {
      ui.msg('');
      const box = $('exe-list');
      box.replaceChildren(...progs.map((p) => {
        const b = document.createElement('button');
        b.textContent = p;
        b.onclick = () => choose(g, p);
        return b;
      }));
      ui.show('exe-pick', true);
    }
  } catch (e) {
    console.error(e);
    ui.msg('تعذّر قراءة الملفات. إذا اخترت ZIP فتأكد أنه ملف ZIP سليم.', true);
  }
}
async function choose(g, exe) {
  g.exe = exe;
  delete g.names;
  try {
    await DB.set('game', g);
    await DB.del('changes');
    ui.msg('تم حفظ ملفات اللعبة على هذا الجهاز. اضغط «تشغيل».');
  } catch (e) {
    ui.msg('لم أستطع حفظ الملفات في المتصفح (قد يكون التخزين ممتلئًا أو الوضع الخاص مفعّلًا). سأشغّلها هذه المرة فقط.', true);
    game = g;
    ui.show('have-game', true);
    $('game-name').textContent = g.name + ' — ' + exe;
    ui.show('exe-pick', false);
    return;
  }
  await refreshSetup();
}

$('in-zip').addEventListener('change', (e) => { if (e.target.files.length) takeFiles('zip', e.target.files); e.target.value = ''; });
$('in-files').addEventListener('change', (e) => {
  const fs = [...e.target.files];
  if (fs.length === 1 && /\.zip$/i.test(fs[0].name)) takeFiles('zip', fs);
  else if (fs.length) takeFiles('files', fs);
  e.target.value = '';
});

const ACT = {
  play: () => start(),
  bundled: () => playBundled(),
  forget: async () => {
    if (!$('confirm-forget')) {
      const b = document.querySelector('[data-act=forget]');
      b.textContent = 'اضغط مرة أخرى للتأكيد: ستُحذف الملفات وحفظ اللعبة من هذا الجهاز';
      b.id = 'confirm-forget';
      setTimeout(() => { b.id = ''; b.textContent = 'حذف ملفات اللعبة من هذا الجهاز'; }, 4000);
      return;
    }
    await DB.del('game').catch(() => {}); await DB.del('changes').catch(() => {});
    game = null;
    ui.msg('حُذفت ملفات اللعبة من هذا الجهاز.');
    refreshSetup();
  },
  pause: () => togglePause(),
  resume: () => setPaused(false),
  mute: () => toggleMute(),
  menu: () => setPaused(true),
  keys: () => { if (ci && !paused) ui.show('keys-panel', true); },
  'close-sheet': () => ui.show('keys-panel', false),
  settings: () => { fillSettings(); ui.show('settings', true); },
  'close-settings': () => ui.show('settings', false),
  help: () => ui.show('help', true),
  'close-help': () => ui.show('help', false),
  restart: async () => { closeOverlays(); await stop(); paused = false; $('b-pause').textContent = '⏸'; start(); },
  exit: async () => { closeOverlays(); await stop(); paused = false; $('b-pause').textContent = '⏸'; showScreen('setup'); refreshSetup(); },
};
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]');
  if (a) { e.preventDefault(); ACT[a.dataset.act]?.(); return; }
  const t = e.target.closest('[data-tap]');
  if (t) { e.preventDefault(); tapKeys(t.dataset.tap); }
});

function fillSettings() {
  $('s-size').value = settings.size; $('s-op').value = settings.op;
  $('s-aspect').value = settings.aspect; $('s-cycles').value = settings.cycles; $('s-vib').checked = settings.vib;
}
$('s-size').addEventListener('input', (e) => { settings.size = +e.target.value; saveSettings(); ui.applySettings(); });
$('s-op').addEventListener('input', (e) => { settings.op = +e.target.value; saveSettings(); ui.applySettings(); });
$('s-aspect').addEventListener('change', (e) => { settings.aspect = e.target.value; saveSettings(); layout(); });
$('s-cycles').addEventListener('change', (e) => { settings.cycles = e.target.value; saveSettings(); });
$('s-vib').addEventListener('change', (e) => { settings.vib = e.target.checked; saveSettings(); });

new ResizeObserver(layout).observe($('screen-wrap'));
ui.applySettings();
checkBundled();
refreshSetup().catch(() => ui.msg('التخزين في هذا المتصفح غير متاح. يمكنك اختيار الملفات وتشغيلها، لكنها لن تبقى بعد إغلاق الصفحة.', true));

// for automated checks
window.__DP = { get ci() { return ci; }, held, settings, start, stop, persist, get paused() { return paused; } };
}
