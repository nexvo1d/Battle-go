import type { SfxName } from '../sim/world';

/**
 * All sounds are made on the fly with the Web Audio API: no sound files to download.
 * Browsers only allow sound after the player touches or presses something, so
 * `unlock()` is called from the first tap/key.
 */
class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  sfxOn = true;
  musicOn = true;
  private musicTimer: number | null = null;
  private nextNote = 0;
  private bar = 0;
  private suspendedByUs = false;

  unlock() {
    if (!this.ctx) {
      const AC = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = 0.8; this.master.connect(c.destination);
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.sfxOn ? 0.9 : 0; this.sfxBus.connect(this.master);
      this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicOn ? 0.32 : 0; this.musicBus.connect(this.master);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended' && !this.suspendedByUs) this.ctx.resume().catch(() => {});
    this.startMusic();
  }

  setSfx(on: boolean) { this.sfxOn = on; if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05); }
  setMusic(on: boolean) { this.musicOn = on; if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.2); }

  /** Pause all sound (app in background). */
  suspend() { this.suspendedByUs = true; this.ctx?.suspend().catch(() => {}); }
  resume() { this.suspendedByUs = false; if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }

  // ------------------------------------------------------------ building blocks
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, pan = 0) {
    const c = this.ctx!; const t = c.currentTime + delay;
    const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); this.out(g, pan); o.start(t); o.stop(t + dur + 0.02);
  }
  private hiss(dur: number, vol: number, f: number, q = 1, type: BiquadFilterType = 'bandpass', delay = 0, pan = 0, f1?: number) {
    const c = this.ctx!; const t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); this.out(g, pan); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  private out(n: AudioNode, pan: number) {
    const c = this.ctx!;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); n.connect(p); p.connect(this.sfxBus); }
    else n.connect(this.sfxBus);
  }

  play(name: SfxName, pan = 0) {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running') return;
    const r = () => 0.9 + Math.random() * 0.2;
    switch (name) {
      case 'step': this.hiss(0.05, 0.12, 300 * r(), 1.5, 'lowpass'); break;
      case 'jump': this.hiss(0.18, 0.12, 600, 0.8, 'bandpass', 0, 0, 1800); break;
      case 'land': this.hiss(0.12, 0.3, 200, 1, 'lowpass'); this.tone('sine', 120, 50, 0.12, 0.25); break;
      case 'thud': this.hiss(0.25, 0.5, 160, 1, 'lowpass'); this.tone('sine', 90, 35, 0.3, 0.5); break;
      case 'grab': this.hiss(0.06, 0.2, 1200, 2); break;
      case 'climb': this.hiss(0.25, 0.1, 500, 1, 'bandpass', 0, 0, 900); break;
      case 'hurt': this.tone('sawtooth', 220, 110, 0.22, 0.18); this.hiss(0.1, 0.2, 800, 1); break;
      case 'die': this.tone('triangle', 330, 70, 0.9, 0.3); this.tone('sine', 165, 40, 1.1, 0.25, 0.05); break;
      case 'slash': this.hiss(0.22, 0.45, 3000, 2, 'bandpass', 0, pan, 900); this.tone('square', 600, 90, 0.3, 0.12); break;
      case 'swing': this.hiss(0.14, 0.22, 1400, 1.2, 'bandpass', 0, pan, 4000); break;
      case 'hit': this.hiss(0.1, 0.35, 700, 1); this.tone('sine', 180, 60, 0.15, 0.3); break;
      case 'clang':
        for (const f of [1220, 1870, 2630]) this.tone('square', f * r(), f * 0.97, 0.35, 0.05, 0, pan);
        this.tone('triangle', 960, 900, 0.5, 0.12, 0, pan); break;
      case 'block': this.tone('triangle', 1500, 1300, 0.08, 0.06); break;
      case 'alert': this.tone('square', 440, 440, 0.08, 0.05, 0, pan); this.tone('square', 587, 587, 0.12, 0.05, 0.09, pan); break;
      case 'guardDie': this.tone('sawtooth', 200, 50, 0.6, 0.15, 0, pan); this.hiss(0.3, 0.2, 300, 1, 'lowpass', 0.1, pan); break;
      case 'crumble': for (let i = 0; i < 4; i++) this.hiss(0.05, 0.12, 900 + i * 200, 3, 'bandpass', i * 0.12, pan); break;
      case 'crash': this.hiss(0.45, 0.45, 400, 0.7, 'lowpass', 0, pan); this.tone('sine', 70, 30, 0.4, 0.4); break;
      case 'click': this.tone('square', 900, 700, 0.04, 0.08, 0, pan); this.hiss(0.05, 0.1, 2000, 3, 'bandpass', 0, pan); break;
      case 'gate': for (let i = 0; i < 6; i++) this.hiss(0.04, 0.12, 1600, 4, 'bandpass', i * 0.07, pan); this.tone('sawtooth', 70, 60, 0.5, 0.05, 0, pan); break;
      case 'gateShut': this.hiss(0.2, 0.4, 500, 1, 'lowpass', 0, pan); this.tone('square', 140, 60, 0.25, 0.1, 0, pan); break;
      case 'unlock': this.tone('square', 1300, 1300, 0.05, 0.06); this.tone('square', 900, 900, 0.08, 0.06, 0.08); this.hiss(0.5, 0.12, 300, 1, 'lowpass', 0.15); break;
      case 'locked': this.tone('square', 220, 200, 0.08, 0.08); this.tone('square', 220, 200, 0.08, 0.08, 0.12); break;
      case 'potion': [523, 659, 784, 1046].forEach((f, i) => this.tone('sine', f, f * 1.02, 0.18, 0.12, i * 0.07)); break;
      case 'key': [1318, 1760].forEach((f, i) => this.tone('triangle', f, f, 0.2, 0.1, i * 0.08)); break;
      case 'sword': this.hiss(0.4, 0.25, 5000, 3, 'bandpass', 0, 0, 2000); [392, 523, 659].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.1, 0.1 + i * 0.1)); break;
      case 'checkpoint': this.hiss(0.5, 0.15, 400, 0.6, 'bandpass', 0, 0, 1500); [587, 880].forEach((f, i) => this.tone('sine', f, f, 0.5, 0.1, 0.1 + i * 0.12)); break;
      case 'spikes': this.hiss(0.08, 0.2, 3500, 3, 'bandpass', 0, pan); this.tone('square', 1800, 1200, 0.06, 0.04, 0, pan); break;
      case 'slicer': this.hiss(0.09, 0.3, 4200, 4, 'bandpass', 0, pan); this.tone('square', 2400, 600, 0.08, 0.06, 0, pan); break;
      case 'exit': [294, 370, 440, 587, 740].forEach((f, i) => this.tone('triangle', f, f, 0.6, 0.1, i * 0.1)); break;
    }
  }

  // ------------------------------------------------------------ music
  /** A slow, quiet loop in a Hijaz-like mode: a drone and an oud-like pluck. */
  private startMusic() {
    if (this.musicTimer !== null || !this.ctx) return;
    this.nextNote = this.ctx.currentTime + 0.2;
    this.musicTimer = window.setInterval(() => this.schedule(), 200);
  }

  private pluck(f: number, t: number, vol: number, dur = 0.9) {
    const c = this.ctx!;
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'triangle';
    o.frequency.value = f; o2.frequency.value = f * 2.001;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(f * 6, t); fl.frequency.exponentialRampToValueAtTime(f * 1.2, t + dur * 0.6);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(this.musicBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  private drone(f: number, t: number, dur: number) {
    const c = this.ctx!;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }

  private schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (!this.musicOn) { this.nextNote = c.currentTime + 0.3; return; }
    // D Hijaz: D Eb F# G A Bb C
    const scale = [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 261.63, 293.66, 311.13, 369.99];
    const phrases = [[0, 2, 1, 0, -1, 4, 3, 2], [4, 5, 4, 3, 2, 1, 2, 0], [7, 6, 5, 4, -1, 3, 2, 1], [0, -1, 2, 3, 4, 3, 2, 1]];
    const beat = 0.42;
    while (this.nextNote < c.currentTime + 0.8) {
      const t = this.nextNote;
      const phrase = phrases[this.bar % phrases.length];
      if (this.bar % 2 === 0) this.drone(73.42, t, beat * 8.2);
      phrase.forEach((n, i) => {
        if (n < 0) return;
        this.pluck(scale[n], t + i * beat, 0.07 + (i === 0 ? 0.03 : 0));
        if (i % 4 === 0) this.pluck(scale[n] / 2, t + i * beat, 0.04, 1.4);
      });
      this.nextNote += beat * 8;
      this.bar++;
      // breathe between phrases
      if (this.bar % 4 === 0) this.nextNote += beat * 4;
    }
  }
}

export const audio = new Audio();
