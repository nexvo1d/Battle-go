/**
 * Browser check: drives the built game in headless Chromium like a player would.
 *   npm run build && npx vite preview --port 4173 &   then   node e2e/browser-check.mjs
 * Needs Playwright (npm i -D playwright && npx playwright install chromium).
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const URL = process.env.GAME_URL || 'http://localhost:4173/';
const SHOTS = process.env.SHOTS || '';
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) failures++; };

const world = (page, fn) => page.evaluate(fn);
const player = (page) => world(page, () => { const p = window.__PE.session.world?.player; return p && { x: p.x, y: p.y, state: p.state, vx: p.vx, onGround: p.onGround, hp: p.hp }; });
const screen = (page) => page.evaluate(() => document.querySelector('.screen.show')?.id || null);

async function open(browser, name, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  await page.waitForFunction(() => document.querySelector('#s-title.show'), null, { timeout: 15000 });
  console.log(`\n${name} (${opts.viewport.width}×${opts.viewport.height})`);
  return { ctx, page, errors };
}

async function startNew(page, touch) {
  await page.evaluate(() => localStorage.clear());
  if (touch) await page.tap('[data-act=new]'); else await page.click('[data-act=new]');
  await page.waitForFunction(() => document.querySelector('#s-card.show'));
  if (touch) await page.tap('#s-card'); else await page.click('#s-card');
  await page.waitForFunction(() => !document.querySelector('.screen.show'));
}

/** Multi-touch through the DevTools protocol: several fingers down at once. */
async function fingers(page, cdp, type, buttons) {
  const pts = [];
  for (const b of buttons) {
    const r = await page.evaluate((b) => { const e = document.querySelector(`[data-btn="${b}"]`).getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 }; }, b);
    pts.push({ x: r.x, y: r.y, id: pts.length + 1 });
  }
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : pts });
}

const browser = await chromium.launch();

// ---------------------------------------------------------------- desktop
{
  const { ctx, page, errors } = await open(browser, 'Desktop', { viewport: { width: 1366, height: 860 } });
  ok(await page.isVisible('#s-title [data-act=new]'), 'title screen with New game');
  ok(await page.evaluate(() => document.documentElement.dir === 'rtl'), 'Arabic, right-to-left by default');
  await startNew(page, false);
  ok(!(await page.isVisible('#touch')), 'no touch buttons on a computer with a mouse');
  const p0 = await player(page);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(900);
  const p1 = await player(page);
  ok(p1.x > p0.x + 60 && p1.state === 'run', `arrow key walks then runs (x ${p0.x.toFixed(0)} → ${p1.x.toFixed(0)}, ${p1.state})`);
  await page.keyboard.up('ArrowRight'); await page.waitForTimeout(500);
  ok((await player(page)).vx === 0, 'releasing the key stops the hero');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  ok((await screen(page)) === 's-pause', 'Esc pauses');
  const px = (await player(page)).x;
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(400); await page.keyboard.up('ArrowRight');
  ok((await player(page)).x === px, 'nothing moves while paused');
  await page.click('[data-act=resume]');
  ok((await screen(page)) === null, 'resume');
  // death and retry
  await world(page, () => { const w = window.__PE.session.world; w.player.die(w, 'spikes'); });
  await page.waitForFunction(() => document.querySelector('#s-dead.show'), null, { timeout: 4000 });
  ok(true, 'death screen appears');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(200);
  const pr = await player(page);
  ok((await screen(page)) === null && pr.state !== 'dead' && pr.hp === 3, 'a key press retries from the checkpoint with full health');
  // finish the level → next level card
  await world(page, () => { const w = window.__PE.session.world; const e = w.lvl.exits[0]; w.player.place(e.cx * 16 + 8, (e.bottom + 1) * 16); });
  await page.waitForFunction(() => document.querySelector('#s-card.show'), null, { timeout: 4000 });
  ok((await page.textContent('#card-name')).length > 0, `level 2 card: "${await page.textContent('#card-name')}"`);
  // reload: Continue resumes level 2
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#s-title.show'));
  ok(await page.isVisible('#btn-continue'), `Continue offered: "${(await page.textContent('#continue-info')).trim()}"`);
  await page.click('#btn-continue');
  await page.waitForFunction(() => document.querySelector('#s-card.show'));
  ok(await page.evaluate(() => window.__PE.session.level === 1), 'Continue loads the saved level');
  // language switch
  await page.click('#s-card'); await page.keyboard.press('Escape');
  await page.click('#s-pause [data-act=settings]');
  await page.click('[data-act=setLang][data-arg=en]');
  ok(await page.evaluate(() => document.documentElement.dir === 'ltr' && document.querySelector('#s-settings h2').textContent === 'Settings'), 'switch to English');
  await page.click('#s-settings [data-act=back]');
  ok((await screen(page)) === 's-pause', 'back returns to the pause menu');
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
{
  // a damaged save, already there before the game starts
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); localStorage.setItem('palace_escape_save_v1', '{"v":1,"level":'); } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.waitForFunction(() => document.querySelector('#s-title.show'));
  ok(await page.isVisible('#damaged') && errors.length === 0, 'a damaged save shows a notice instead of breaking the game');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/desktop-title-damaged.png' });
  await startNew(page, false);
  ok(errors.length === 0 && (await player(page)) !== null, 'and a new game starts normally');
  await ctx.close();
}

// ---------------------------------------------------------------- phones
for (const vp of [{ width: 844, height: 390 }, { width: 667, height: 375 }, { width: 932, height: 430 }, { width: 800, height: 360 }]) {
  const { ctx, page, errors } = await open(browser, 'Phone, landscape', { viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await startNew(page, true);
  ok(await page.isVisible('#touch'), 'touch buttons shown');
  const rects = await page.evaluate(() => [...document.querySelectorAll('[data-btn]')].map((e) => { const r = e.getBoundingClientRect(); return { b: e.dataset.btn, l: r.left, t: r.top, r: r.right, bt: r.bottom }; }));
  const inside = rects.every((r) => r.l >= 0 && r.t >= 0 && r.r <= vp.width && r.bt <= vp.height);
  const overlap = rects.some((a, i) => rects.some((b, j) => i < j && a.l < b.r && b.l < a.r && a.t < b.bt && b.t < a.bt));
  ok(inside && !overlap, 'all six buttons on screen, none overlapping');
  const cdp = await ctx.newCDPSession(page);
  // hold right and jump at the same time
  const a = await player(page);
  await fingers(page, cdp, 'touchStart', ['right']);
  await page.waitForTimeout(700);
  await fingers(page, cdp, 'touchMove', ['right', 'jump']);
  await page.waitForTimeout(90);
  const mid = await player(page);
  await page.waitForTimeout(250);
  const b = await player(page);
  ok(b.x > a.x + 40 && (mid.state === 'jump' || mid.state === 'fall' || mid.state === 'hang' || !mid.onGround), `move + jump together (x ${a.x.toFixed(0)} → ${b.x.toFixed(0)}, ${mid.state})`);
  await fingers(page, cdp, 'touchEnd', []);
  await page.waitForTimeout(900);
  const c = await player(page);
  ok(Math.abs(c.vx) < 1, 'lifting the fingers stops the hero');
  // a cancelled touch (incoming call, system gesture) also releases
  await fingers(page, cdp, 'touchStart', ['left']);
  await page.waitForTimeout(300);
  await fingers(page, cdp, 'touchCancel', []);
  await page.waitForTimeout(700);
  ok(Math.abs((await player(page)).vx) < 1, 'a cancelled touch releases the button');
  // going to the background pauses and saves
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok((await screen(page)) === 's-pause', 'switching apps pauses the game');
  ok(await page.evaluate(() => !!localStorage.getItem('palace_escape_save_v1')), 'progress saved on leaving');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.tap('#s-pause [data-act=resume]');
  await world(page, () => { const w = window.__PE.session.world; w.player.place(w.lvl.spawn.cx * 16 + 8, (w.lvl.spawn.cy + 1) * 16); });
  await fingers(page, cdp, 'touchStart', ['right']);
  await page.waitForTimeout(400);
  const d = await player(page);
  await fingers(page, cdp, 'touchEnd', []);
  ok(Math.abs(d.vx) > 10, 'controls work after coming back');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-${vp.width}x${vp.height}.png` });
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- phone turned upright, then back
{
  const { ctx, page, errors } = await open(browser, 'Phone, portrait → landscape', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  await startNew(page, true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  ok(await page.isVisible('#rotate'), 'upright phone: "turn your phone" message');
  ok(await page.evaluate(() => window.__PE.session.paused), 'the game pauses while upright');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/phone-portrait.png' });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  ok(!(await page.isVisible('#rotate')), 'message gone in landscape');
  await page.tap('#s-pause [data-act=resume]');
  const cdp = await ctx.newCDPSession(page);
  const a = await player(page);
  await fingers(page, cdp, 'touchStart', ['right']);
  await page.waitForTimeout(500);
  await fingers(page, cdp, 'touchEnd', []);
  ok((await player(page)).x > a.x + 20, 'touch controls still work after rotating');
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

// ---------------------------------------------------------------- tablet
{
  const { ctx, page, errors } = await open(browser, 'Tablet', { viewport: { width: 1024, height: 768 }, isMobile: true, hasTouch: true });
  await startNew(page, true);
  ok(await page.isVisible('#touch'), 'touch buttons on a tablet');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/tablet.png' });
  ok(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll browser checks passed');
process.exit(failures ? 1 : 0);
