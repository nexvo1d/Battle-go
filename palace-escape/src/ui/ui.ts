import type { Lang } from '../levels/types';
import type { Settings } from '../core/save';
import { CONTROLS_HELP, HINTS, STR, tr } from './i18n';
import type { HintId } from '../levels/types';

export type ScreenId = 'boot' | 'title' | 'settings' | 'howto' | 'pause' | 'dead' | 'card' | 'end' | 'confirm';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

/** The menus and HUD are plain HTML over the game canvas (crisp text, proper right-to-left Arabic). */
export class UI {
  lang: Lang = 'ar';
  current: ScreenId = 'boot';
  private hintTimer = 0;
  private toastTimer = 0;
  private lastHearts = '';

  setLang(lang: Lang) {
    this.lang = lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = lang === 'ar' ? 'هروب القصر — Palace Escape' : 'Palace Escape — هروب القصر';
    for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
      const v = (STR as Record<string, unknown>)[el.dataset.t!];
      if (v && typeof v === 'object' && 'ar' in v) el.textContent = tr(v as { ar: string; en: string }, lang);
    }
    this.renderHowTo();
    this.lastHearts = '';
  }

  show(id: ScreenId) {
    for (const el of document.querySelectorAll<HTMLElement>('.screen')) el.classList.remove('show');
    $(`#s-${id}`).classList.add('show');
    this.current = id;
  }
  hideScreens() {
    for (const el of document.querySelectorAll<HTMLElement>('.screen')) el.classList.remove('show');
    this.current = 'boot';
  }

  setPlaying(on: boolean, touch: boolean) {
    $('#hud').classList.toggle('hidden', !on);
    $('#touch').classList.toggle('hidden', !(on && touch));
    if (!on) { this.hideHint(); $('#toast').classList.add('hidden'); }
  }

  applySettings(s: Settings) {
    document.documentElement.style.setProperty('--ctrl', String(s.ctrlSize));
    document.documentElement.style.setProperty('--ctrl-op', String(s.ctrlOpacity));
    for (const b of document.querySelectorAll<HTMLElement>('.toggle')) {
      const on = !!s[b.dataset.arg as 'sfx' | 'music' | 'shake'];
      b.classList.toggle('on', on);
      b.textContent = tr(on ? STR.on : STR.off, this.lang);
    }
    for (const b of document.querySelectorAll<HTMLElement>('[data-act="setLang"]')) b.classList.toggle('sel', b.dataset.arg === s.lang);
    $<HTMLInputElement>('#in-size').value = String(s.ctrlSize);
    $<HTMLInputElement>('#in-opacity').value = String(s.ctrlOpacity);
  }

  private renderHowTo() {
    const L = this.lang;
    const rows = CONTROLS_HELP.map((c) => `<tr><td class="k">${c.touch}</td><td class="k">${c.keys}</td><td>${tr(c.what, L)}</td></tr>`).join('');
    $('#howto-table').innerHTML = `<tr><th>${tr(STR.touchTitle, L)}</th><th>${tr(STR.keysTitle, L)}</th><th></th></tr>${rows}`;
  }

  hud(hp: number, maxHp: number, keys: number, levelLabel: string) {
    const sig = `${hp}/${maxHp}/${keys}/${levelLabel}`;
    if (sig === this.lastHearts) return;
    this.lastHearts = sig;
    $('#hearts').innerHTML = Array.from({ length: maxHp }, (_, i) => `<i class="heart ${i < hp ? 'full' : 'empty'}"></i>`).join('');
    const k = $('#keys');
    k.classList.toggle('hidden', keys <= 0);
    k.textContent = `🗝 ×${keys}`;
    $('#lvl-name').textContent = levelLabel;
  }

  showHint(id: HintId, keyboard: boolean): string[] {
    const h = HINTS[id];
    const el = $('#hint');
    el.textContent = tr(keyboard ? h.keys : h.touch, this.lang);
    el.classList.remove('hidden');
    el.classList.remove('top');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    // between the two groups of touch buttons if it fits, otherwise at the top
    const pads = document.querySelectorAll<HTMLElement>('#touch:not(.hidden) .pad');
    if (pads.length === 2) {
      const gap = pads[1].getBoundingClientRect().left - pads[0].getBoundingClientRect().right;
      if (el.getBoundingClientRect().width > gap - 16) el.classList.add('top');
    }
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => this.hideHint(), 7000);
    return h.buttons;
  }
  onHintHide: () => void = () => {};
  hideHint() { $('#hint').classList.add('hidden'); this.onHintHide(); }

  toast(text: string) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), 2200);
  }

  setBlockIcon(fighting: boolean) {
    const el = $('#block-icon');
    const want = fighting ? '🛡' : '👣';
    if (el.textContent !== want) el.textContent = want;
  }

  setContinue(info: string | null) {
    $('#btn-continue').classList.toggle('hidden', info === null);
    $('#continue-info').textContent = info ?? '';
  }

  setDamaged(on: boolean) { $('#damaged').classList.toggle('hidden', !on); }
  setDeath(text: string) { $('#dead-cause').textContent = text; }
  setCard(num: string, name: string, sub: string) { $('#card-num').textContent = num; $('#card-name').textContent = name; $('#card-sub').textContent = sub; }
  setEnd(time: string, attempts: number) { $('#end-time').textContent = time; $('#end-attempts').textContent = String(attempts); }
  setConfirm(text: string) { $('#confirm-text').textContent = text; }
}

export function fmtTime(sec: number) {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}
