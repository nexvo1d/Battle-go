import Phaser from 'phaser';
import './style.css';
import { MAX_FRAME_TIME, SIM_STEP } from './config';
import { audio } from './core/audio';
import { clearProgress, loadProgress, loadSettings, saveProgress, saveSettings, type Progress, type Settings } from './core/save';
import { GameScene, type SceneHost } from './game/GameScene';
import { LEVELS } from './levels';
import type { HintId } from './levels/types';
import { clonePersist, freshPersist, World, type SimEvent } from './sim/world';
import { Controls } from './ui/controls';
import { STR, tr } from './ui/i18n';
import { fmtTime, UI, type ScreenId } from './ui/ui';

/**
 * The game flow: title → level card → play ⇄ pause / death → next level → ending.
 * Progress is saved at the start of each level, at every checkpoint, on every death
 * and whenever the app goes to the background.
 */
class Session implements SceneHost {
  settings: Settings = loadSettings();
  ui = new UI();
  controls = new Controls(document.getElementById('touch')!);
  world: World | null = null;
  level = 0;
  time = 0;
  deaths = 0;
  paused = true;
  playing = false;
  private acc = 0;
  private deadShown = false;
  private cardTimer = 0;
  private returnTo: ScreenId = 'title';
  private confirmAction: (() => void) | null = null;
  private saveTimer = 0;
  private hintButtons: string[] = [];
  private touchUI = matchMedia('(pointer: coarse)').matches;

  get shakeOn() { return this.settings.shake; }

  constructor() {
    this.ui.setLang(this.settings.lang);
    this.ui.applySettings(this.settings);
    audio.setSfx(this.settings.sfx);
    audio.setMusic(this.settings.music);
    this.ui.onHintHide = () => { this.hintButtons = []; this.controls.highlight([]); };
    this.controls.onPause = () => {
      if (this.playing && !this.paused) this.pause();
      else if (this.ui.current === 'pause') this.resume();
    };
    this.controls.onAnyInput = () => {
      audio.unlock();
      // a key or tap on the death screen retries, a tap on the level card skips it
      if (this.ui.current === 'dead' && this.deadShown) this.retry();
    };
    const first = () => { audio.unlock(); };
    window.addEventListener('pointerdown', first, { capture: true });
    window.addEventListener('keydown', first, { capture: true });
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !this.touchUI) { this.touchUI = true; if (this.playing) this.ui.setPlaying(true, true); }
    }, { capture: true, passive: true });

    document.addEventListener('click', (e) => this.click(e));
    document.getElementById('in-size')!.addEventListener('input', (e) => { this.settings.ctrlSize = +(e.target as HTMLInputElement).value; this.saveSettings(); });
    document.getElementById('in-opacity')!.addEventListener('input', (e) => { this.settings.ctrlOpacity = +(e.target as HTMLInputElement).value; this.saveSettings(); });

    // going to the background: stop the clock, save, silence; come back to the pause menu
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.playing && !this.paused) this.pause(); this.persistNow(); audio.suspend(); }
      else audio.resume();
    });
    window.addEventListener('pagehide', () => this.persistNow());
    const orient = () => {
      const portrait = window.innerHeight > window.innerWidth * 1.05;
      const phone = this.touchUI;
      document.body.classList.toggle('portrait-touch', portrait && phone);
      if (portrait && phone && this.playing && !this.paused) this.pause();
      this.controls.releaseAll();
    };
    window.addEventListener('resize', orient);
    window.addEventListener('orientationchange', () => setTimeout(orient, 150));
    orient();

    const { progress, damaged } = loadProgress(LEVELS.length);
    this.ui.setDamaged(damaged);
    this.refreshContinue(progress);
  }

  private refreshContinue(p: Progress | null) {
    if (p && !p.finished) this.ui.setContinue(`${tr(STR.level, this.ui.lang)} ${p.level + 1} — ${tr(LEVELS[p.level].name, this.ui.lang)}`);
    else this.ui.setContinue(null);
  }

  private saveSettings() {
    saveSettings(this.settings);
    this.ui.applySettings(this.settings);
  }

  // ---------------------------------------------------------------- buttons
  private click(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el) return;
    audio.unlock();
    audio.play('click');
    const arg = el.dataset.arg ?? '';
    switch (el.dataset.act) {
      case 'new': {
        const { progress } = loadProgress(LEVELS.length);
        if (progress && !progress.finished) this.confirm(tr(STR.confirmNew, this.ui.lang), () => this.newGame());
        else this.newGame();
        break;
      }
      case 'continue': this.continueGame(); break;
      case 'settings': this.returnTo = this.ui.current; this.ui.show('settings'); break;
      case 'howto': this.returnTo = this.ui.current; this.ui.show('howto'); break;
      case 'back': this.ui.show(this.returnTo); break;
      case 'lang': this.setLang(this.ui.lang === 'ar' ? 'en' : 'ar'); break;
      case 'setLang': this.setLang(arg === 'en' ? 'en' : 'ar'); break;
      case 'toggle': {
        const k = arg as 'sfx' | 'music' | 'shake';
        this.settings[k] = !this.settings[k];
        audio.setSfx(this.settings.sfx); audio.setMusic(this.settings.music);
        this.saveSettings();
        break;
      }
      case 'reset': this.confirm(tr(STR.confirmReset, this.ui.lang), () => { clearProgress(); this.refreshContinue(null); this.ui.setDamaged(false); this.quitToTitle(); }); break;
      case 'pause': this.pause(); break;
      case 'resume': this.resume(); break;
      case 'restartCp': if (this.world) { this.world.respawn(); this.deaths++; this.persistNow(); } this.resume(); break;
      case 'quit': this.persistNow(); this.quitToTitle(); break;
      case 'retry': this.retry(); break;
      case 'skipCard': this.endCard(); break;
      case 'playAgain': clearProgress(); this.refreshContinue(null); this.newGame(); break;
      case 'confirmYes': { const a = this.confirmAction; this.confirmAction = null; this.ui.show(this.returnTo); a?.(); break; }
      case 'confirmNo': this.confirmAction = null; this.ui.show(this.returnTo); break;
    }
  }

  private confirm(text: string, action: () => void) {
    this.returnTo = this.ui.current === 'confirm' ? this.returnTo : this.ui.current;
    this.confirmAction = action;
    this.ui.setConfirm(text);
    this.ui.show('confirm');
  }

  private setLang(l: 'ar' | 'en') {
    this.settings.lang = l;
    this.ui.setLang(l);
    this.saveSettings();
    this.refreshContinue(loadProgress(LEVELS.length).progress);
    if (this.world) this.ui.hud(this.world.player.hp, this.world.player.maxHp, this.world.player.keys, this.levelLabel());
  }

  // ---------------------------------------------------------------- flow
  private newGame() {
    this.time = 0; this.deaths = 0;
    this.startLevel(0, freshPersist());
  }

  private continueGame() {
    const { progress } = loadProgress(LEVELS.length);
    if (!progress || progress.finished) return this.newGame();
    this.time = progress.time; this.deaths = progress.deaths;
    this.startLevel(progress.level, progress.persist);
  }

  private startLevel(i: number, persist: ReturnType<typeof freshPersist>) {
    this.level = i;
    this.world = new World(LEVELS[i], persist, (Date.now() & 0xffff) + i);
    this.deadShown = false;
    this.persistNow();
    this.playing = true;
    this.paused = true;
    this.ui.setPlaying(true, this.touchUI);
    this.ui.hud(this.world.player.hp, this.world.player.maxHp, this.world.player.keys, this.levelLabel());
    const d = LEVELS[i];
    this.ui.setCard(`${tr(STR.level, this.ui.lang)} ${i + 1} ${tr(STR.of, this.ui.lang)} ${LEVELS.length}`, tr(d.name, this.ui.lang), tr(d.subtitle, this.ui.lang));
    this.ui.show('card');
    clearTimeout(this.cardTimer);
    this.cardTimer = window.setTimeout(() => this.endCard(), 2600);
  }

  private endCard() {
    clearTimeout(this.cardTimer);
    if (this.ui.current !== 'card') return;
    this.ui.hideScreens();
    this.paused = false;
    this.controls.releaseAll();
  }

  private levelLabel() { return `${this.level + 1}/${LEVELS.length} · ${tr(LEVELS[this.level].name, this.ui.lang)}`; }

  pause() {
    if (!this.playing || this.paused) return;
    this.paused = true;
    this.controls.releaseAll();
    this.persistNow();
    this.returnTo = 'pause';
    this.ui.show('pause');
  }

  resume() {
    if (!this.playing) return;
    if (this.world?.status === 'dead') { this.ui.show('dead'); return; }
    this.ui.hideScreens();
    this.paused = false;
    this.acc = 0;
    this.controls.releaseAll();
  }

  private retry() {
    if (!this.world || this.world.status !== 'dead') return;
    this.world.respawn();
    this.deadShown = false;
    this.ui.hideScreens();
    this.paused = false;
    this.controls.releaseAll();
    this.persistNow();
  }

  private quitToTitle() {
    this.playing = false;
    this.paused = true;
    this.world = null;
    this.ui.setPlaying(false, false);
    this.refreshContinue(loadProgress(LEVELS.length).progress);
    this.ui.show('title');
  }

  /** Save the level, the last checkpoint state, time and attempts. */
  private persistNow() {
    if (!this.world) return;
    saveProgress({ v: 1, level: this.level, persist: clonePersist(this.world.snapshot), time: this.time, deaths: this.deaths, finished: false });
  }

  // ---------------------------------------------------------------- per frame (called by the scene)
  frame(dt: number) {
    const w = this.world;
    if (!w || !this.playing) return;
    if (!this.paused) {
      const step = Math.min(dt, MAX_FRAME_TIME);
      this.acc += step;
      const input = this.controls.sample();
      let n = 0;
      while (this.acc >= SIM_STEP && n < 40) {
        w.step(SIM_STEP, input);
        this.acc -= SIM_STEP; n++;
      }
      if (w.status === 'play') this.time += step;
      this.saveTimer += step;
      if (this.saveTimer > 15) { this.saveTimer = 0; this.persistNow(); }
      if (w.status === 'dead' && w.deadT > 1.3 && !this.deadShown) {
        this.deadShown = true;
        this.deaths++;
        this.persistNow();
        this.ui.setDeath(tr(STR.died[w.player.deathCause ?? 'fall'] ?? STR.youDied, this.ui.lang));
        this.controls.releaseAll();
        this.ui.show('dead');
      }
    }
    const p = w.player;
    this.ui.hud(p.hp, p.maxHp, p.keys, this.levelLabel());
    this.ui.setBlockIcon(p.hasSword && (p.state === 'combat' || !!w.engagedGuard()));
  }

  onEvents(events: SimEvent[]) {
    for (const e of events) {
      if (e.type === 'hint') this.showHint(e.id);
      else if (e.type === 'checkpoint') { this.persistNow(); this.ui.toast(tr(STR.checkpoint, this.ui.lang)); }
      else if (e.type === 'pickup') this.ui.toast(tr(STR.got[e.item], this.ui.lang));
      else if (e.type === 'complete') this.completeLevel();
    }
  }

  private showHint(id: HintId) {
    const keyboard = this.controls.usedKeyboard && !this.controls.usedTouch || !this.touchUI;
    this.hintButtons = this.ui.showHint(id, keyboard);
    this.controls.highlight(this.hintButtons);
  }

  private completeLevel() {
    const w = this.world!;
    const carry = { hasSword: w.player.hasSword, maxHp: w.player.maxHp };
    setTimeout(() => {
      if (this.level + 1 < LEVELS.length) this.startLevel(this.level + 1, freshPersist(carry));
      else this.finish();
    }, 900);
  }

  private finish() {
    this.playing = false;
    this.paused = true;
    saveProgress({ v: 1, level: this.level, persist: freshPersist(), time: this.time, deaths: this.deaths, finished: true });
    this.ui.setPlaying(false, false);
    this.ui.setEnd(fmtTime(this.time), this.deaths + 1);
    this.ui.show('end');
    this.world = null;
  }

  boot() { this.ui.show('title'); }
}

// ---------------------------------------------------------------- start
const session = new Session();

const DPR = Math.min(2, window.devicePixelRatio || 1);
const size = () => ({ w: Math.max(1, Math.round(window.innerWidth * DPR)), h: Math.max(1, Math.round(window.innerHeight * DPR)) });
const s0 = size();
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: s0.w,
  height: s0.h,
  backgroundColor: '#05040a',
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  scale: { mode: Phaser.Scale.NONE },
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  audio: { noAudio: true },
  banner: false,
  fps: { target: 60, smoothStep: false },
  scene: [],
  callbacks: {
    preBoot: (g) => g.registry.set('host', session),
  },
});
game.scene.add('game', GameScene, true);
const fit = () => { const s = size(); game.scale.resize(s.w, s.h); };
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => setTimeout(fit, 200));
game.events.once('ready', () => session.boot());
setTimeout(() => { if (document.querySelector('#s-boot.show')) session.boot(); }, 4000);

// handy for automated tests
(window as unknown as { __PE: unknown }).__PE = { session, game };

// offline support: cache the game's files once they have loaded
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
