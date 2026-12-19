/*
 * An original, trailer-style soundtrack made live in the browser (Web Audio): no files to download,
 * nothing copyrighted. Pads, a driving string ostinato, taiko-like booms, "braam" hits on every
 * slide change, risers before the next slide, a drum roll for the totals and a major-key finale.
 */

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

let shared: AudioContext | null = null;
/** Call from the click that starts the show, so the browser lets sound play. */
export function primeAudio(): AudioContext {
  shared ??= new AudioContext();
  shared.resume().catch(() => {});
  return shared;
}

// i – VI – III – VII in D minor; the finale switches to D major (I – IV – vi – V)
const MINOR = [
  { root: 38, chord: [50, 53, 57] }, // Dm
  { root: 34, chord: [46, 50, 53] }, // Bb
  { root: 41, chord: [48, 53, 57] }, // F
  { root: 36, chord: [48, 52, 55] }, // C
];
const MAJOR = [
  { root: 38, chord: [50, 54, 57] }, // D
  { root: 43, chord: [50, 55, 59] }, // G
  { root: 35, chord: [50, 54, 59] }, // Bm
  { root: 45, chord: [49, 52, 57] }, // A
];

const BPM = 100;
const SIXTEENTH = 60 / BPM / 4;

export type Intensity = 0 | 1 | 2 | 3;

export class EpicScore {
  private ctx: AudioContext;
  private master: GainNode;
  private reverb: ConvolverNode;
  private noise: AudioBuffer;
  private timer: number | undefined;
  private nextTime = 0;
  private step = 0;
  private intensity: Intensity = 1;
  private chords = MINOR;
  private stopped = false;

  constructor(ctx: AudioContext = primeAudio()) {
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 6;
    comp.ratio.value = 8;
    comp.attack.value = 0.002;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(comp);

    this.reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 3.5);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
    }
    this.reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.reverb.connect(wet).connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  }

  start(volume = 0.6, fadeIn = 1.2) {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(0.0001, t);
    this.master.gain.exponentialRampToValueAtTime(volume, t + fadeIn);
    this.nextTime = t + 0.1;
    this.timer = window.setInterval(() => this.pump(), 30);
  }

  /** Fades out, then lets go of everything. */
  stop(fade = 1.5) {
    if (this.stopped) return;
    this.stopped = true;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
    this.master.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    window.setTimeout(() => { window.clearInterval(this.timer); this.master.disconnect(); }, fade * 1000 + 200);
  }

  setIntensity(level: Intensity) { this.intensity = level; }

  private later: number[] = [];
  private after(seconds: number, fn: () => void) { this.later.push(window.setTimeout(() => !this.stopped && fn(), seconds * 1000)); }
  /** Drops cues still waiting (the slide changed before they played). */
  cancelPending() { this.later.forEach((t) => window.clearTimeout(t)); this.later = []; }

  /** The opening: a dark drone, then a hit for each piece of the title as it appears. */
  opening(beats: { hit: number; booms: number[]; groove: number }) {
    this.setIntensity(0);
    this.after(beats.hit, () => this.hit());
    beats.booms.forEach((b) => this.after(b, () => { this.boom(this.ctx.currentTime, 0.9); this.cymbal(this.ctx.currentTime, 0.2); }));
    this.after(beats.groove, () => this.setIntensity(1));
  }

  /* ── cues ── */

  /** The big trailer hit for a new slide. */
  hit(at = this.ctx.currentTime) {
    const { root } = this.chords[Math.floor(this.step / 16) % 4];
    this.braam(at, root - 12);
    this.boom(at, 1);
    this.cymbal(at, 0.35);
  }

  /** A rising whoosh that lands `seconds` from now. */
  riser(seconds = 2) {
    const t = this.ctx.currentTime;
    const src = this.noiseSource(t, seconds + 0.05);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(250, t);
    bp.frequency.exponentialRampToValueAtTime(7000, t + seconds);
    const g = this.env(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + seconds);
    g.gain.linearRampToValueAtTime(0, t + seconds + 0.04);
    src.connect(bp).connect(g);
    this.out(g, 0.5);
    // a rising tone under the noise
    const o = this.osc('sawtooth', 110, t, seconds + 0.05);
    o.frequency.exponentialRampToValueAtTime(880, t + seconds);
    const og = this.env(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.06, t + seconds);
    og.gain.linearRampToValueAtTime(0, t + seconds + 0.04);
    const lp = this.filter('lowpass', 1800);
    o.connect(lp).connect(og);
    this.out(og, 0.4);
  }

  /** A snare roll that swells for `seconds`, then a hit. */
  drumroll(seconds = 3) {
    const t = this.ctx.currentTime;
    const hits = Math.floor(seconds / (SIXTEENTH / 2));
    for (let k = 0; k < hits; k++) this.snare(t + k * (SIXTEENTH / 2), 0.05 + 0.4 * (k / hits) ** 2);
    for (let k = 0; k < seconds / (SIXTEENTH * 4); k++) this.boom(t + k * SIXTEENTH * 4, 0.4 + 0.5 * (k * SIXTEENTH * 4) / seconds);
    this.hit(t + seconds);
  }

  /** The ending: the key turns major with a huge chord. */
  finale() {
    const t = this.ctx.currentTime;
    this.chords = MAJOR;
    this.step = 0;
    this.nextTime = t + SIXTEENTH * 16 * 2; // let the chord ring before the groove returns
    this.intensity = 1;
    this.braam(t, 26);
    [0, 0.32, 0.64].forEach((d, k) => this.boom(t + d, 1 - k * 0.15));
    this.cymbal(t, 0.5);
    this.pad(t, [50, 54, 57, 62, 66, 69], SIXTEENTH * 16 * 2, 0.11, 2400);
    this.choir(t, [62, 66, 69, 74], SIXTEENTH * 16 * 2);
  }

  /* ── the groove ── */

  private pump() {
    while (this.nextTime < this.ctx.currentTime + 0.25) {
      this.play(this.step, this.nextTime);
      this.nextTime += SIXTEENTH;
      this.step++;
    }
  }

  private play(step: number, t: number) {
    const lvl = this.intensity;
    const { root, chord } = this.chords[Math.floor(step / 16) % 4];
    const s = step % 16;
    const bar = SIXTEENTH * 16;

    if (s === 0) {
      this.pad(t, [...chord, chord[0] + 12], bar, 0.045 + lvl * 0.02, 700 + lvl * 500);
      if (lvl >= 3) this.choir(t, chord.map((n) => n + 12), bar);
    }
    if (lvl >= 1 && [0, 3, 6, 8, 11, 14].includes(s)) this.bass(t, root, SIXTEENTH * (s === 0 || s === 8 ? 2 : 1.4));
    if (lvl >= 2) {
      const every = lvl >= 3 ? 1 : 2;
      if (s % every === 0) {
        const notes = [chord[0] + 12, chord[0] + 12, chord[2] + 12, chord[0] + 24];
        this.pluck(t, notes[(s / every) % 4]);
      }
    }
    if (lvl >= 1 && (s === 0 || s === 10)) this.boom(t, 0.75);
    if (lvl >= 2 && (s === 6 || s === 8)) this.boom(t, 0.5);
    if (lvl >= 2 && (s === 4 || s === 12)) this.snare(t, 0.22);
    if (lvl >= 3 && s >= 13) this.tom(t, 0.35);
  }

  /* ── instruments ── */

  private pad(t: number, notes: number[], dur: number, vol: number, cutoff: number) {
    const lp = this.filter('lowpass', cutoff);
    const g = this.env(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.5);
    g.gain.setValueAtTime(vol, t + dur - 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.9);
    lp.connect(g);
    this.out(g, 0.7);
    for (const n of notes) for (const cents of [-9, 9]) {
      const o = this.osc('sawtooth', hz(n), t, dur + 1);
      o.detune.value = cents;
      o.connect(lp);
    }
  }

  private choir(t: number, notes: number[], dur: number) {
    const g = this.env(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.7);
    g.gain.setValueAtTime(0.05, t + dur - 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.2);
    const bp = this.filter('lowpass', 2600);
    bp.connect(g);
    this.out(g, 0.9);
    for (const n of notes) {
      const o = this.osc('triangle', hz(n), t, dur + 1.3);
      const lfo = this.osc('sine', 5, t, dur + 1.3);
      const depth = this.ctx.createGain();
      depth.gain.value = 6;
      lfo.connect(depth).connect(o.detune);
      o.connect(bp);
    }
  }

  private bass(t: number, midi: number, dur: number) {
    const lp = this.filter('lowpass', 320);
    const g = this.env(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g);
    this.out(g, 0.1);
    this.osc('sawtooth', hz(midi - 12), t, dur).connect(lp);
    this.osc('sine', hz(midi - 12), t, dur).connect(lp);
  }

  private pluck(t: number, midi: number) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(500, t + 0.15);
    const g = this.env(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    lp.connect(g);
    this.out(g, 0.35);
    for (const c of [-6, 6]) {
      const o = this.osc('sawtooth', hz(midi), t, 0.2);
      o.detune.value = c;
      o.connect(lp);
    }
  }

  private boom(t: number, vol: number) {
    const o = this.osc('sine', 120, t, 1.2);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.4);
    const g = this.env(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7 * vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(g);
    this.out(g, 0.35);
    const n = this.noiseSource(t, 0.12);
    const lp = this.filter('lowpass', 900);
    const ng = this.env(0.4 * vol, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    n.connect(lp).connect(ng);
    this.out(ng, 0.4);
  }

  private tom(t: number, vol: number) {
    const o = this.osc('sine', 180, t, 0.4);
    o.frequency.exponentialRampToValueAtTime(80, t + 0.2);
    const g = this.env(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g);
    this.out(g, 0.3);
  }

  private snare(t: number, vol: number) {
    const n = this.noiseSource(t, 0.25);
    const hp = this.filter('highpass', 1400);
    const g = this.env(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    n.connect(hp).connect(g);
    this.out(g, 0.4);
    const o = this.osc('triangle', 200, t, 0.12);
    const og = this.env(vol * 0.5, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og);
    this.out(og, 0.2);
  }

  private cymbal(t: number, vol: number) {
    const n = this.noiseSource(t, 3);
    const hp = this.filter('highpass', 6000);
    const g = this.env(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
    n.connect(hp).connect(g);
    this.out(g, 0.6);
  }

  /** The low brass "BRAAAM". */
  private braam(t: number, root: number) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(120, t);
    lp.frequency.exponentialRampToValueAtTime(2200, t + 0.25);
    lp.frequency.exponentialRampToValueAtTime(260, t + 3);
    const g = this.env(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
    lp.connect(g);
    this.out(g, 0.8);
    for (const n of [root, root + 12, root + 19, root + 24]) for (const c of [-12, 0, 12]) {
      const o = this.osc('sawtooth', hz(n), t, 3.7);
      o.detune.value = c;
      o.connect(lp);
    }
  }

  /* ── plumbing ── */

  private osc(type: OscillatorType, freq: number, t: number, dur: number) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    o.stop(t + dur);
    return o;
  }
  private noiseSource(t: number, dur: number) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.start(t);
    s.stop(t + dur);
    return s;
  }
  private filter(type: BiquadFilterType, freq: number) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    return f;
  }
  private env(start: number, t: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(start, t);
    return g;
  }
  private out(node: AudioNode, wet: number) {
    node.connect(this.master);
    if (wet > 0) {
      const send = this.ctx.createGain();
      send.gain.value = wet;
      node.connect(send).connect(this.reverb);
    }
  }
}
