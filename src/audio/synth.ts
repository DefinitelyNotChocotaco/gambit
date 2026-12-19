/**
 * Pure sample synthesis — no WebAudio, no DOM, no Math.random.
 * Everything here returns / writes plain Float32Array mono samples so it runs identically
 * in the browser, in node tools and in vitest.
 *
 * Building blocks:
 *  - band-limited (PolyBLEP) pulse/saw, triangle, NES-style stepped triangle, sine (+2-op FM),
 *    NES-style LFSR noise ('noise' = long mode, 'metal' = short 93-step mode)
 *  - ADSR with curved decay/release, tremolo, vibrato, pitch slides (optionally stepped), arpeggio
 *  - per-voice TPT state-variable filter (lp/bp/hp, swept), one-pole tone lp/hp, bit-crush, sample-hold
 *  - Tape: a mix buffer you add voices to; Echo: feedback delay (works on loops too); finalize(): DC
 *    block, tail trim, anti-click fades and peak normalisation.
 */

export const TAU = Math.PI * 2;

/** Small fast seeded PRNG (mulberry32). Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a string hash, for deriving per-sound seeds from names. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
export const semi = (s: number): number => Math.pow(2, s / 12);

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'A4' → 69, 'C#5' → 73, 'Eb4' → 63. Throws on malformed names. */
export function noteMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note name: ${name}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + NOTE_INDEX[m[1]] + acc;
}
export const noteHz = (name: string): number => midiHz(noteMidi(name));

/** Major pentatonic scale degrees in semitones. */
export const PENTA = [0, 2, 4, 7, 9] as const;
/** Semitone offset of pentatonic step `step` (0 = root, 5 = octave, negative allowed). */
export function pentaSemis(step: number): number {
  const oct = Math.floor(step / 5);
  return oct * 12 + PENTA[step - oct * 5];
}

export type Wave = 'pulse' | 'saw' | 'tri' | 'nestri' | 'sine' | 'noise' | 'metal';

export interface FilterSpec {
  type: 'lp' | 'bp' | 'hp';
  /** Cutoff / centre in Hz. */
  freq: number;
  /** Optional exponential sweep target. */
  freqEnd?: number;
  /** Sweep time in seconds (default: voice duration). */
  time?: number;
  /** Resonance (0.5 … 10). Default 0.707. Band-pass output is normalised to unity peak. */
  q?: number;
}

export interface VoiceSpec {
  wave: Wave;
  /** Oscillator frequency in Hz; for noise waves it is the LFSR clock rate. */
  freq: number;
  /** Exponential pitch slide target. */
  freqEnd?: number;
  slideTime?: number;
  slideDelay?: number;
  /** Shapes the slide progress x^curve (<1 = fast start, >1 = slow start). */
  slideCurve?: number;
  /** Quantise the slide to steps of this many semitones (chiptune staircase). */
  stepped?: number;
  /** Pulse duty 0..1 (default 0.5) and optional linear sweep target. */
  duty?: number;
  dutyEnd?: number;
  /** Start offset in seconds. */
  at?: number;
  /** Total voice length in seconds, release included. */
  dur: number;
  /** Envelope: attack, decay, sustain level (used only when d>0), release (all seconds except s). */
  a?: number;
  d?: number;
  s?: number;
  r?: number;
  /** Decay curve exponent (default 2; higher = more percussive). */
  dc?: number;
  vol?: number;
  /** Vibrato depth in semitones. */
  vib?: { rate: number; depth: number; delay?: number };
  /** Amplitude modulation 0..1. */
  trem?: { rate: number; depth: number };
  /** Classic chip arpeggio: semitone offsets cycled at `rate` Hz. */
  arp?: { steps: readonly number[]; rate: number };
  /** Detune in cents. */
  detune?: number;
  /** 2-op FM for 'sine': modulator at freq*ratio, index sweeps index → indexEnd (default 0). */
  fm?: { ratio: number; index: number; indexEnd?: number };
  filter?: FilterSpec;
  /** One-pole tone low-pass / high-pass cutoffs (Hz). */
  lp?: number;
  hp?: number;
  /** Bit depth for crushing (2..16). */
  crush?: number;
  /** Sample-and-hold rate in Hz (sample-rate reduction). */
  hold?: number;
}

function blep(t: number, dt: number): number {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

/**
 * Mix one voice into `out`. `seed` drives the noise LFSR. With `wrap`, samples past the end
 * wrap around to the start (used for seamless music loops).
 */
export function renderVoice(out: Float32Array, sr: number, v: VoiceSpec, seed: number, wrap: boolean): void {
  const len = out.length;
  const start = Math.round((v.at ?? 0) * sr);
  if (start >= len && !wrap) return;
  const n = Math.max(1, Math.round(v.dur * sr));
  const wave = v.wave;
  const isNoise = wave === 'noise' || wave === 'metal';
  const vol = v.vol ?? 1;
  const atk = Math.max(v.a ?? 0.002, 0.0003);
  const dec = v.d ?? 0;
  const sus = v.s ?? 1;
  const dcurve = v.dc ?? 2;
  const rel = Math.min(Math.max(v.r ?? Math.min(0.012, v.dur * 0.3), 0.0003), v.dur);
  const relStart = v.dur - rel;
  const det = v.detune ? Math.pow(2, v.detune / 1200) : 1;
  const f0 = v.freq * det;
  const hasSlide = v.freqEnd !== undefined && v.freqEnd !== v.freq;
  const lnRatio = hasSlide ? Math.log((v.freqEnd as number) / v.freq) : 0;
  const slideDelay = v.slideDelay ?? 0;
  const slideTime = Math.max(v.slideTime ?? v.dur - slideDelay, 1e-4);
  const slideCurve = v.slideCurve ?? 1;
  const stepped = v.stepped ?? 0;
  const semisTotal = (12 * lnRatio) / Math.LN2;
  const duty0 = v.duty ?? 0.5;
  const dutyD = (v.dutyEnd ?? duty0) - duty0;
  const vib = v.vib;
  const vibDelay = vib?.delay ?? 0;
  const trem = v.trem;
  const arp = v.arp;
  const arpMul = arp ? arp.steps.map(semi) : null;
  const fm = v.fm;
  const fmEnd = fm ? (fm.indexEnd ?? 0) : 0;
  const nyq = sr * 0.5;

  // one-pole tone filters
  const lpa = v.lp ? 1 - Math.exp((-TAU * v.lp) / sr) : 0;
  const hpa = v.hp ? 1 - Math.exp((-TAU * v.hp) / sr) : 0;
  let lpz = 0;
  let hpz = 0;

  // state-variable filter
  const fs = v.filter;
  const fType = fs ? (fs.type === 'lp' ? 0 : fs.type === 'bp' ? 1 : 2) : -1;
  const fk = fs ? 1 / (fs.q ?? 0.707) : 1;
  const fSweep = !!fs && fs.freqEnd !== undefined && fs.freqEnd !== fs.freq;
  const fLn = fs && fSweep ? Math.log((fs.freqEnd as number) / fs.freq) : 0;
  const fTime = Math.max(fs?.time ?? v.dur, 1e-4);
  let fa1 = 0;
  let fa2 = 0;
  let fa3 = 0;
  let ic1 = 0;
  let ic2 = 0;
  const setF = (hz: number): void => {
    const w = Math.tan((Math.PI * Math.min(Math.max(hz, 10), sr * 0.45)) / sr);
    fa1 = 1 / (1 + w * (w + fk));
    fa2 = w * fa1;
    fa3 = w * fa2;
  };
  if (fs) setF(fs.freq);

  // crush / hold
  const crushQ = v.crush ? Math.pow(2, Math.max(2, v.crush) - 1) - 1 : 0;
  const holdN = v.hold ? Math.max(1, Math.round(sr / v.hold)) : 1;
  let held = 0;

  // noise LFSR (15-bit, NES style)
  let lfsr = (seed % 32767) + 1;
  const tap = wave === 'metal' ? 6 : 1;
  let nacc = 0;
  let nval = 1;

  let phase = 0;
  let mphase = 0;

  for (let i = 0; i < n; i++) {
    let idx = start + i;
    if (idx >= len) {
      if (!wrap) break;
      idx -= len;
      if (idx >= len) break;
    }
    const t = i / sr;

    // ---- envelope
    let env: number;
    if (t < atk) env = t / atk;
    else if (dec > 0) {
      const x = (t - atk) / dec;
      env = x >= 1 ? sus : sus + (1 - sus) * Math.pow(1 - x, dcurve);
    } else env = 1;
    if (t > relStart) {
      const x = (t - relStart) / rel;
      env *= x >= 1 ? 0 : (1 - x) * (1 - x);
    }
    if (trem) env *= 1 - trem.depth * (0.5 + 0.5 * Math.sin(TAU * trem.rate * t));

    // ---- frequency
    let f = f0;
    if (hasSlide) {
      let x = (t - slideDelay) / slideTime;
      x = x <= 0 ? 0 : x >= 1 ? 1 : x;
      if (slideCurve !== 1) x = Math.pow(x, slideCurve);
      if (stepped > 0) f = f0 * semi(Math.round((semisTotal * x) / stepped) * stepped);
      else f = f0 * Math.exp(lnRatio * x);
    }
    if (arpMul && arp) f *= arpMul[Math.floor(t * arp.rate) % arpMul.length];
    if (vib && t >= vibDelay) {
      const vt = t - vibDelay;
      const ramp = vt < 0.08 ? vt / 0.08 : 1;
      f *= semi(vib.depth * ramp * Math.sin(TAU * vib.rate * vt));
    }

    // ---- oscillator
    let s: number;
    if (isNoise) {
      nacc += f / sr;
      let guard = 8;
      while (nacc >= 1 && guard-- > 0) {
        nacc -= 1;
        const fb = (lfsr ^ (lfsr >> tap)) & 1;
        lfsr = (lfsr >> 1) | (fb << 14);
        nval = lfsr & 1 ? 1 : -1;
      }
      if (nacc >= 1) nacc -= Math.floor(nacc);
      s = nval;
    } else {
      if (f > nyq * 0.98) f = nyq * 0.98;
      const dt = f / sr;
      switch (wave) {
        case 'pulse': {
          const duty = dutyD !== 0 ? duty0 + dutyD * Math.min(1, t / v.dur) : duty0;
          let p = phase < duty ? 1 : -1;
          p += blep(phase, dt);
          let p2 = phase - duty;
          if (p2 < 0) p2 += 1;
          p -= blep(p2, dt);
          s = (p - (2 * duty - 1)) / (2 * Math.max(duty, 1 - duty));
          break;
        }
        case 'saw':
          s = 2 * phase - 1 - blep(phase, dt);
          break;
        case 'tri':
        case 'nestri': {
          s = phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4;
          if (wave === 'nestri') s = Math.round(s * 7.5) / 7.5;
          break;
        }
        default: {
          // sine (+ optional FM)
          if (fm) {
            const k = Math.min(1, t / v.dur);
            const index = fm.index + (fmEnd - fm.index) * k;
            s = Math.sin(TAU * phase + index * Math.sin(TAU * mphase));
            mphase += dt * fm.ratio;
            if (mphase >= 1) mphase -= Math.floor(mphase);
          } else s = Math.sin(TAU * phase);
        }
      }
      phase += dt;
      if (phase >= 1) phase -= 1;
    }

    // ---- filters
    if (fType >= 0) {
      if (fSweep && (i & 15) === 0 && fs) setF(fs.freq * Math.exp(fLn * Math.min(1, t / fTime)));
      const v3 = s - ic2;
      const v1 = fa1 * ic1 + fa2 * v3;
      const v2 = ic2 + fa2 * ic1 + fa3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      s = fType === 0 ? v2 : fType === 1 ? fk * v1 : s - fk * v1 - v2;
    }
    if (lpa) {
      lpz += lpa * (s - lpz);
      s = lpz;
    }
    if (hpa) {
      hpz += hpa * (s - hpz);
      s -= hpz;
    }
    if (crushQ) s = Math.round(s * crushQ) / crushQ;
    if (holdN > 1) {
      if (i % holdN === 0) held = s;
      s = held;
    }

    out[idx] += s * env * vol;
  }
}

/**
 * A mix buffer. Voices are rendered straight into it, or — after `defer()` — queued and rendered
 * later by `renderPending()`, so a caller can spread a big sound over several time slices.
 */
export class Tape {
  readonly buf: Float32Array<ArrayBuffer>;
  private readonly rng: () => number;
  private pending: { v: VoiceSpec; seed: number }[] | null = null;
  private pendingAt = 0;

  constructor(
    readonly sr: number,
    lengthSamples: number,
    seed = 1,
    readonly wrap = false,
  ) {
    this.buf = new Float32Array(Math.max(1, Math.round(lengthSamples)));
    this.rng = mulberry32(seed);
  }

  static seconds(sr: number, seconds: number, seed = 1): Tape {
    return new Tape(sr, seconds * sr, seed);
  }

  /** From now on, add() queues voices instead of rendering them. */
  defer(): this {
    this.pending ??= [];
    return this;
  }

  /** Renders up to `max` queued voices; returns how many are still queued. */
  renderPending(max = Infinity): number {
    const q = this.pending;
    if (!q) return 0;
    let n = 0;
    while (this.pendingAt < q.length && n < max) {
      const { v, seed } = q[this.pendingAt++];
      renderVoice(this.buf, this.sr, v, seed, this.wrap);
      n++;
    }
    const left = q.length - this.pendingAt;
    if (!left) {
      q.length = 0;
      this.pendingAt = 0;
    }
    return left;
  }

  /** Adds a voice; tonal voices whose start pitch is above Nyquist are skipped (no aliasing). */
  add(v: VoiceSpec): void {
    const vseed = 1 + Math.floor(this.rng() * 32766);
    if (v.vol === 0) return;
    if (v.wave !== 'noise' && v.wave !== 'metal') {
      const det = v.detune ? Math.pow(2, v.detune / 1200) : 1;
      if (v.freq * det > this.sr * 0.45) return;
    }
    if (this.pending) this.pending.push({ v, seed: vseed });
    else renderVoice(this.buf, this.sr, v, vseed, this.wrap);
  }

  /** Deterministic random in [0,1). */
  rand(): number {
    return this.rng();
  }

  /** Deterministic random in [lo, hi). */
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.rng();
  }
}

/**
 * Feedback delay with damped (low-passed) repeats. Stateful so it can process a long buffer in
 * chunks, and so a loop can be "warmed up" with its own tail for a seamless wrap.
 */
export class Echo {
  private readonly ring: Float32Array;
  private idx = 0;
  private z = 0;
  private readonly a: number;

  constructor(
    sr: number,
    time: number,
    private readonly fb: number,
    private readonly mix: number,
    damp = 3000,
  ) {
    this.ring = new Float32Array(Math.max(1, Math.round(time * sr)));
    this.a = 1 - Math.exp((-TAU * damp) / sr);
  }

  /** Processes buf[from, to). With write=false only the delay state is updated. */
  process(buf: Float32Array, from: number, to: number, write: boolean): void {
    const ring = this.ring;
    const rl = ring.length;
    const a = this.a;
    const fb = this.fb;
    const mix = this.mix;
    let idx = this.idx;
    let z = this.z;
    for (let n = from; n < to; n++) {
      z += a * (ring[idx] - z);
      const x = buf[n];
      ring[idx] = x + fb * z;
      if (write) buf[n] = x + mix * z;
      if (++idx === rl) idx = 0;
    }
    this.idx = idx;
    this.z = z;
  }
}

/** One-shot (non-looping) echo, in place. Leave room at the end of the buffer for the tail. */
export function echo(buf: Float32Array, sr: number, time: number, fb: number, mix: number, damp = 3000): void {
  new Echo(sr, time, fb, mix, damp).process(buf, 0, buf.length, true);
}

/** Scales the buffer so its peak is `peak`. Returns the gain applied. */
export function normalize(buf: Float32Array, peak: number): number {
  let p = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > p) p = a;
  }
  if (p < 1e-9) return 0;
  const g = peak / p;
  for (let i = 0; i < buf.length; i++) buf[i] *= g;
  return g;
}

/** Bit-crush + sample-hold the whole buffer (assumes roughly full-scale input). */
export function crushBuf(buf: Float32Array, bits: number, holdN = 1): void {
  const q = Math.pow(2, Math.max(2, bits) - 1) - 1;
  let held = 0;
  for (let i = 0; i < buf.length; i++) {
    if (i % holdN === 0) held = Math.round(buf[i] * q) / q;
    buf[i] = held;
  }
}

export interface FinishOpts {
  /** Target absolute peak after normalisation. */
  peak: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Trim near-silent tail (default true). */
  trim?: boolean;
}

/** DC-block, trim the silent tail, apply anti-click fades and normalise. */
export function finalize(buf: Float32Array<ArrayBuffer>, sr: number, o: FinishOpts): Float32Array<ArrayBuffer> {
  // DC blocker (one-pole high-pass ~15 Hz)
  const R = 1 - (TAU * 15) / sr;
  let x1 = 0;
  let y1 = 0;
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    const y = x - x1 + R * y1;
    x1 = x;
    y1 = y;
    buf[i] = y;
    const a = Math.abs(y);
    if (a > peak) peak = a;
  }
  if (peak < 1e-9) return buf;

  let out = buf;
  if (o.trim !== false) {
    const thr = peak * 0.0015;
    let end = buf.length;
    while (end > 1 && Math.abs(buf[end - 1]) < thr) end--;
    end = Math.min(buf.length, end + Math.round(0.004 * sr));
    if (end < buf.length) out = buf.slice(0, end);
  }

  const fi = Math.min(out.length, Math.max(1, Math.round((o.fadeIn ?? 0.0015) * sr)));
  for (let i = 0; i < fi; i++) out[i] *= i / fi;
  const fo = Math.min(out.length, Math.max(1, Math.round((o.fadeOut ?? 0.008) * sr)));
  for (let i = 0; i < fo; i++) out[out.length - 1 - i] *= i / fo;

  normalize(out, o.peak);
  return out;
}

export interface SignalStats {
  seconds: number;
  peak: number;
  rms: number;
  /** Loudest 50 ms window RMS — a rough perceived-loudness proxy. */
  loud: number;
  dc: number;
  /** Fraction of RMS energy above ~6 kHz (harshness proxy). */
  hf: number;
  startAbs: number;
  endAbs: number;
  nan: boolean;
  over: boolean;
}

export function analyze(buf: Float32Array, sr: number): SignalStats {
  let peak = 0;
  let sum = 0;
  let sq = 0;
  let nan = false;
  let over = false;
  const win = Math.max(1, Math.round(0.05 * sr));
  let wsq = 0;
  let loud = 0;
  // high-pass for hf estimate (2× one-pole at 6 kHz)
  const a = 1 - Math.exp((-TAU * 6000) / sr);
  let l1 = 0;
  let l2 = 0;
  let hsq = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    if (!Number.isFinite(x)) {
      nan = true;
      continue;
    }
    const ax = Math.abs(x);
    if (ax > peak) peak = ax;
    if (ax > 1) over = true;
    sum += x;
    sq += x * x;
    wsq += x * x;
    if (i >= win) {
      const o = buf[i - win];
      if (Number.isFinite(o)) wsq -= o * o;
    }
    if (i >= win - 1) loud = Math.max(loud, Math.sqrt(Math.max(0, wsq) / win));
    l1 += a * (x - l1);
    l2 += a * (l1 - l2);
    const h = x - l2;
    hsq += h * h;
  }
  const n = Math.max(1, buf.length);
  if (buf.length < win) loud = Math.sqrt(sq / n);
  return {
    seconds: buf.length / sr,
    peak,
    rms: Math.sqrt(sq / n),
    loud,
    dc: sum / n,
    hf: sq > 0 ? Math.sqrt(hsq / sq) : 0,
    startAbs: Math.abs(buf[0] ?? 0),
    endAbs: Math.abs(buf[buf.length - 1] ?? 0),
    nan,
    over,
  };
}

/** Crude autocorrelation pitch estimate over a window (Hz, or 0 if none). For tooling/tests. */
export function estimatePitch(buf: Float32Array, sr: number, from: number, len: number, minHz = 80, maxHz = 4000): number {
  const end = Math.min(buf.length, from + len);
  const minLag = Math.max(2, Math.floor(sr / maxHz));
  const maxLag = Math.min(Math.floor(sr / minHz), Math.floor((end - from) / 2));
  let best = 0;
  let bestLag = 0;
  let e0 = 0;
  for (let i = from; i < end; i++) e0 += buf[i] * buf[i];
  if (e0 <= 0) return 0;
  const corr: number[] = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    for (let i = from; i + lag < end; i++) c += buf[i] * buf[i + lag];
    corr.push(c);
    if (c > best) {
      best = c;
      bestLag = lag;
    }
  }
  if (!bestLag) return 0;
  // prefer the first strong peak (avoid octave errors)
  for (let k = 0; k < corr.length; k++) {
    const lag = minLag + k;
    if (corr[k] > best * 0.85 && k > 0 && k < corr.length - 1 && corr[k] >= corr[k - 1] && corr[k] >= corr[k + 1]) {
      bestLag = lag;
      break;
    }
  }
  return sr / bestLag;
}
