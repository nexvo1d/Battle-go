import { noInput, type Input } from '../sim/input';

type Btn = keyof Input;
const BTNS: Btn[] = ['left', 'right', 'down', 'jump', 'attack', 'block'];

/**
 * Touch buttons and keyboard, merged into one Input.
 *
 * Touch: every finger on the control layer is tracked by its pointer id and tested
 * against the button rectangles on each move, so several buttons can be held at once
 * and a finger can slide from one button to the next. Lifting, cancelling (an incoming
 * call, a system gesture) or losing focus releases everything that finger held.
 * A tap shorter than one frame is still seen (it is latched until the game reads it).
 */
export class Controls {
  private touchHeld = new Set<Btn>();
  private keyHeld = new Set<Btn>();
  private latch = new Set<Btn>();
  private pointers = new Map<number, { x: number; y: number }>();
  private els = new Map<Btn, HTMLElement>();
  usedKeyboard = false;
  usedTouch = false;
  onPause: () => void = () => {};
  onAnyInput: () => void = () => {};

  constructor(layer: HTMLElement) {
    for (const b of BTNS) {
      const el = layer.querySelector<HTMLElement>(`[data-btn="${b}"]`);
      if (el) this.els.set(b, el);
    }
    const down = (e: PointerEvent) => {
      e.preventDefault();
      this.usedTouch = true;
      this.onAnyInput();
      try { layer.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.recompute();
    };
    const move = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      e.preventDefault();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.recompute();
    };
    const up = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      this.recompute();
    };
    layer.addEventListener('pointerdown', down);
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
    layer.addEventListener('lostpointercapture', up);
    // Stop the page from scrolling, zooming or opening menus while playing.
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'contextmenu', 'dblclick'])
      layer.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    window.addEventListener('orientationchange', () => this.releaseAll());
    window.addEventListener('resize', () => { if (this.pointers.size) this.recompute(); });
  }

  private key(e: KeyboardEvent, isDown: boolean) {
    const k = e.code || e.key;
    const map: Record<string, Btn> = {
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'down', KeyS: 'down',
      KeyX: 'attack', KeyJ: 'attack', KeyZ: 'block', KeyK: 'block', ShiftLeft: 'block', ShiftRight: 'block',
    };
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT')) return;
    if (isDown && (k === 'KeyP' || k === 'Escape')) { if (!e.repeat) this.onPause(); e.preventDefault(); return; }
    const b = map[k];
    if (!b) return;
    e.preventDefault();
    this.usedKeyboard = true;
    if (isDown) {
      this.onAnyInput();
      if (!this.keyHeld.has(b)) this.latch.add(b);
      this.keyHeld.add(b);
    } else this.keyHeld.delete(b);
  }

  private recompute() {
    const now = new Set<Btn>();
    for (const [b, el] of this.els) {
      if (el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      const pad = 6;
      for (const p of this.pointers.values()) {
        if (p.x >= r.left - pad && p.x <= r.right + pad && p.y >= r.top - pad && p.y <= r.bottom + pad) { now.add(b); break; }
      }
    }
    for (const b of now) if (!this.touchHeld.has(b)) this.latch.add(b);
    this.touchHeld = now;
    for (const [b, el] of this.els) el.classList.toggle('on', now.has(b));
  }

  releaseAll() {
    this.pointers.clear();
    this.touchHeld.clear();
    this.keyHeld.clear();
    this.latch.clear();
    for (const el of this.els.values()) el.classList.remove('on');
  }

  /** Read the buttons for this frame. */
  sample(): Input {
    const i = noInput();
    for (const b of BTNS) i[b] = this.touchHeld.has(b) || this.keyHeld.has(b) || this.latch.has(b);
    this.latch.clear();
    return i;
  }

  /** A latched quick tap must be seen as released at least once, so it counts as a press. */
  get heldCount() { return this.touchHeld.size + this.keyHeld.size; }

  highlight(buttons: string[]) {
    for (const [b, el] of this.els) el.classList.toggle('teach', buttons.includes(b));
  }
}
