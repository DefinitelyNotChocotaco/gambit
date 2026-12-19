/**
 * "Deep in the Well" — the procedural battle loop. Original composition, pure + deterministic.
 *
 * 104 BPM, 32 bars (~74 s), A natural minor. Form: A · A' · B · A'' with a 2-bar call motif
 * (E-D-E-G-A … D-C-D-E) that is sequenced over the chords. Voices:
 *   base  = pulse lead (+ well echo), thin pulse broken-chord arpeggio (+ echo), NES-style
 *           triangle bass with a faint pulse "presence" an octave up for phone speakers,
 *           soft offbeat noise hats, a heartbeat kick on downbeats, and rare water "drips".
 *   drive = gate-boss intensity layer: kick/snare backbeat with fills, octave-pumping pulse bass,
 *           16th hats and section crashes. Same length as base; start both in sync and crossfade.
 *
 * Both layers are rendered as seamless loops: notes ringing past the end wrap to the start, and
 * the echo is pre-warmed with the loop's own tail.
 *
 * Rendering is a generator that yields every few voices so a browser can spread the work over
 * many short slices (see `musicJob`); node code can just call `renderMusic`.
 */
import { Echo, Tape, hashString, midiHz, noteMidi, type VoiceSpec } from './synth';

export type MusicTrack = 'battle';
export type MusicLayer = 'base' | 'drive';

export const MUSIC_BPM = 104;
export const MUSIC_BARS = 32;
/** Music renders at a low rate to keep render time and memory small on phones. */
export const MUSIC_SR = 22050;

const STEP = 60 / MUSIC_BPM / 4; // one 16th note, seconds
const STEPS_PER_BAR = 16;

/** Loop length in seconds. */
export function musicLoopSeconds(): number {
  return MUSIC_BARS * STEPS_PER_BAR * STEP;
}
/** Loop length in samples (identical for both layers). */
export function musicLoopSamples(sr: number): number {
  return Math.round(musicLoopSeconds() * sr);
}

// ---------------------------------------------------------------------------------------------
// score

interface Chord {
  root: number; // bass midi
  arp: readonly [number, number, number, number];
}

const CHORDS: Record<string, Chord> = {
  Am: { root: 45, arp: [57, 60, 64, 69] }, // A C E A
  F: { root: 41, arp: [53, 57, 60, 64] }, // Fmaj7
  Dm: { root: 38, arp: [50, 57, 60, 65] }, // Dm7
  Esus: { root: 40, arp: [52, 57, 59, 64] }, // Esus4
  Em: { root: 40, arp: [52, 55, 59, 62] }, // Em7
  G: { root: 43, arp: [55, 59, 62, 67] },
  C: { root: 48, arp: [55, 59, 60, 64] }, // Cmaj7
  Asus: { root: 45, arp: [57, 62, 64, 69] }, // Asus4
};

/** One chord per bar. */
const PROGRESSION = [
  // A
  'Am', 'Am', 'F', 'F', 'Dm', 'Dm', 'Esus', 'Em',
  // A'
  'Am', 'Am', 'F', 'F', 'Dm', 'G', 'C', 'Em',
  // B
  'F', 'G', 'Em', 'Am', 'F', 'G', 'Asus', 'Am',
  // A''
  'Am', 'Am', 'F', 'F', 'Dm', 'Dm', 'Esus', 'Em',
];

/** Lead melody: `Note:len` in 16ths, `-` = rest, `|` = bar line (each bar must total 16). */
const LEAD = [
  // A
  'E5:3 D5:1 E5:2 G5:2 A5:4 G5:2 E5:2 | D5:3 C5:1 D5:2 E5:6 -:4 |' +
    'C5:3 B4:1 C5:2 E5:2 G5:4 E5:2 C5:2 | A4:6 -:6 C5:2 E5:2 |' +
    'F5:3 E5:1 F5:2 A5:2 C6:4 A5:2 F5:2 | E5:3 D5:1 E5:2 F5:6 -:4 |' +
    'E5:2 D5:2 B4:4 A4:4 B4:4 | B4:10 -:2 C5:2 D5:2',
  // A'
  'E5:3 D5:1 E5:2 G5:2 A5:4 B5:2 C6:2 | B5:3 A5:1 G5:2 E5:6 -:4 |' +
    'C5:3 B4:1 C5:2 E5:2 G5:4 A5:2 G5:2 | E5:6 -:6 D5:2 E5:2 |' +
    'F5:3 E5:1 F5:2 A5:2 G5:4 F5:2 E5:2 | D5:6 B4:2 D5:4 G5:4 |' +
    'E5:3 D5:1 E5:2 G5:2 B5:4 G5:2 E5:2 | D5:6 E5:2 B4:8',
  // B
  'A5:6 G5:2 E5:8 | D5:6 E5:2 G5:8 | B5:6 A5:2 G5:4 E5:4 | C6:6 B5:2 A5:8 |' +
    'A5:6 G5:2 E5:4 C5:4 | D5:6 E5:2 G5:4 B5:4 | A5:4 G5:2 E5:2 D5:8 | E5:10 -:2 C5:2 D5:2',
  // A''
  'E5:3 D5:1 E5:2 G5:2 A5:4 G5:2 E5:2 | D5:3 C5:1 D5:2 E5:6 -:4 |' +
    'C5:3 B4:1 C5:2 E5:2 G5:4 E5:2 C5:2 | A4:6 -:6 C5:2 E5:2 |' +
    'F5:3 E5:1 F5:2 A5:2 C6:4 D6:2 C6:2 | A5:6 G5:2 F5:4 E5:4 |' +
    'E5:2 D5:2 B4:4 A4:4 B4:4 | B4:10 -:2 C5:2 D5:2',
].join(' | ');

/** Rare water drips echoing down the well: [bar, step, note]. */
const DRIPS: [number, number, string][] = [
  [1, 13, 'E6'],
  [5, 10, 'A6'],
  [11, 13, 'C7'],
  [13, 7, 'E6'],
  [25, 13, 'A6'],
  [29, 9, 'G6'],
  [31, 5, 'E6'],
];

const ARP_PATTERN = [0, 1, 2, 3, 1, 2, 3, 2] as const;

type Section = 'A' | 'A2' | 'B' | 'A3';
const sectionOf = (bar: number): Section => (bar < 8 ? 'A' : bar < 16 ? 'A2' : bar < 24 ? 'B' : 'A3');

export interface LeadNote {
  step: number;
  len: number;
  midi: number;
}

/** Parses the lead line; throws if any bar does not add up to 16 sixteenths. */
export function parseLead(src: string = LEAD): LeadNote[] {
  const notes: LeadNote[] = [];
  const bars = src.split('|');
  bars.forEach((bar, b) => {
    let pos = b * STEPS_PER_BAR;
    for (const tok of bar.trim().split(/\s+/)) {
      if (!tok) continue;
      const [name, l] = tok.split(':');
      const len = Number(l);
      if (!Number.isInteger(len) || len <= 0) throw new Error(`bad lead token "${tok}" in bar ${b}`);
      if (name !== '-') notes.push({ step: pos, len, midi: noteMidi(name) });
      pos += len;
    }
    if (pos !== (b + 1) * STEPS_PER_BAR) throw new Error(`lead bar ${b} has ${pos - b * STEPS_PER_BAR} sixteenths`);
  });
  if (bars.length !== MUSIC_BARS) throw new Error(`lead has ${bars.length} bars, expected ${MUSIC_BARS}`);
  return notes;
}

interface Ev {
  v: VoiceSpec;
  /** Routed through the well echo. */
  wet: boolean;
}

const at = (step: number): number => step * STEP;

function baseEvents(): Ev[] {
  const ev: Ev[] = [];

  // lead
  for (const n of parseLead()) {
    const sec = sectionOf(Math.floor(n.step / STEPS_PER_BAR));
    const dur = n.len * STEP * 0.92 + 0.02;
    const long = n.len >= 4;
    ev.push({
      wet: true,
      v: {
        wave: 'pulse',
        duty: sec === 'B' ? 0.5 : sec === 'A3' ? 0.125 : 0.25,
        freq: midiHz(n.midi),
        at: at(n.step),
        dur,
        a: 0.006,
        d: 0.3,
        s: 0.6,
        dc: 1.5,
        r: Math.min(0.06, dur * 0.4),
        vol: sec === 'B' ? 0.32 : 0.3,
        lp: sec === 'B' ? 2600 : 3200,
        vib: long ? { rate: 5.2, depth: 0.16, delay: 0.2 } : undefined,
      },
    });
    if (sec === 'B') {
      // warm triangle doubling an octave below in the bridge
      ev.push({ wet: true, v: { wave: 'tri', freq: midiHz(n.midi - 12), at: at(n.step), dur, a: 0.01, d: 0.4, s: 0.5, r: Math.min(0.06, dur * 0.4), vol: 0.14 } });
    }
  }

  for (let bar = 0; bar < MUSIC_BARS; bar++) {
    const ch = CHORDS[PROGRESSION[bar]];
    const sec = sectionOf(bar);
    const b0 = bar * STEPS_PER_BAR;

    // broken-chord arpeggio in 8ths
    for (let k = 0; k < 8; k++) {
      const midi = ch.arp[ARP_PATTERN[k]] + (sec === 'B' ? 12 : 0);
      ev.push({
        wet: true,
        v: {
          wave: 'pulse',
          duty: 0.25,
          freq: midiHz(midi),
          at: at(b0 + k * 2),
          dur: 0.24,
          a: 0.002,
          d: 0.22,
          s: 0,
          dc: 2,
          vol: k % 4 === 0 ? 0.15 : 0.11,
          lp: sec === 'B' ? 2400 : 1900,
        },
      });
    }

    // triangle bass (+ faint pulse presence an octave up so phone speakers hear the line)
    const r = ch.root;
    const pattern: [number, number, number][] =
      sec === 'B'
        ? [
            [0, 4, r],
            [4, 2, r + 12],
            [6, 2, r + 7],
            [8, 4, r],
            [12, 2, r + 7],
            [14, 2, r + 12],
          ]
        : [
            [0, 6, r],
            [6, 2, r],
            [8, 6, r + 7],
            [14, 2, r + 12],
          ];
    for (const [st, len, midi] of pattern) {
      const dur = len * STEP * 0.9;
      ev.push({ wet: false, v: { wave: 'nestri', freq: midiHz(midi), at: at(b0 + st), dur, a: 0.004, d: 0.25, s: 0.75, r: 0.03, vol: 0.45 } });
      ev.push({ wet: false, v: { wave: 'pulse', duty: 0.5, freq: midiHz(midi + 12), at: at(b0 + st), dur, a: 0.006, d: 0.2, s: 0.5, r: 0.03, vol: 0.07, lp: 900 } });
    }

    // soft offbeat hats (+ ghost 16ths in the bridge)
    for (let st = 2; st < 16; st += 4) {
      ev.push({ wet: false, v: { wave: 'noise', freq: 40000, at: at(b0 + st), dur: 0.04, a: 0.0005, d: 0.04, s: 0, dc: 3, vol: 0.1, filter: { type: 'hp', freq: 6000 } } });
    }
    if (sec === 'B') {
      for (let st = 1; st < 16; st += 2) {
        ev.push({ wet: false, v: { wave: 'noise', freq: 40000, at: at(b0 + st), dur: 0.025, a: 0.0005, d: 0.025, s: 0, dc: 3, vol: 0.04, filter: { type: 'hp', freq: 7000 } } });
      }
    }

    // heartbeat kick
    ev.push({ wet: false, v: { wave: 'sine', freq: 100, freqEnd: 45, slideTime: 0.05, at: at(b0), dur: 0.15, a: 0.001, d: 0.15, s: 0, vol: 0.32 } });
    if (sec === 'B') {
      ev.push({ wet: false, v: { wave: 'sine', freq: 100, freqEnd: 45, slideTime: 0.05, at: at(b0 + 8), dur: 0.15, a: 0.001, d: 0.15, s: 0, vol: 0.22 } });
    }
  }

  // drips
  for (const [bar, st, nm] of DRIPS) {
    const hz = midiHz(noteMidi(nm));
    ev.push({ wet: true, v: { wave: 'sine', freq: hz, freqEnd: hz * 1.9, slideTime: 0.035, slideCurve: 0.5, at: at(bar * STEPS_PER_BAR + st), dur: 0.09, a: 0.001, d: 0.09, s: 0, vol: 0.2 } });
  }
  return ev;
}

function driveEvents(): Ev[] {
  const ev: Ev[] = [];
  const kick = (step: number, vol: number): void => {
    ev.push({ wet: false, v: { wave: 'sine', freq: 150, freqEnd: 42, slideTime: 0.07, at: at(step), dur: 0.2, a: 0.001, d: 0.2, s: 0, dc: 1.6, vol } });
    ev.push({ wet: false, v: { wave: 'noise', freq: 40000, at: at(step), dur: 0.006, a: 0.0003, d: 0.006, s: 0, vol: vol * 0.3, filter: { type: 'lp', freq: 3000 } } });
  };
  const snare = (step: number, vol: number): void => {
    ev.push({ wet: false, v: { wave: 'noise', freq: 11000, at: at(step), dur: 0.13, a: 0.0005, d: 0.13, s: 0, dc: 2, vol: vol * 0.55, filter: { type: 'bp', freq: 1900, q: 0.8 } } });
    ev.push({ wet: false, v: { wave: 'tri', freq: 220, freqEnd: 165, at: at(step), dur: 0.07, a: 0.0005, d: 0.07, s: 0, vol: vol * 0.4 } });
  };

  for (let bar = 0; bar < MUSIC_BARS; bar++) {
    const ch = CHORDS[PROGRESSION[bar]];
    const b0 = bar * STEPS_PER_BAR;
    const fillBar = bar % 8 === 7;

    kick(b0, 0.6);
    kick(b0 + 8, 0.55);
    kick(b0 + 10, 0.45);
    if (bar % 2 === 1 && !fillBar) kick(b0 + 14, 0.35);

    snare(b0 + 4, 0.8);
    if (fillBar) {
      [0.45, 0.55, 0.7, 0.9].forEach((vol, k) => snare(b0 + 12 + k, vol));
    } else snare(b0 + 12, 0.8);

    if (bar % 8 === 0) {
      ev.push({ wet: false, v: { wave: 'noise', freq: 14000, at: at(b0), dur: 1.0, a: 0.001, d: 1.0, s: 0, dc: 2, vol: 0.16, filter: { type: 'hp', freq: 3500 } } });
    }

    for (let st = 0; st < 16; st++) {
      if (st % 4 === 2) continue; // base layer already ticks the offbeats
      ev.push({ wet: false, v: { wave: 'noise', freq: 40000, at: at(b0 + st), dur: 0.02, a: 0.0005, d: 0.02, s: 0, dc: 3, vol: st % 2 === 0 ? 0.07 : 0.045, filter: { type: 'hp', freq: 7000 } } });
    }

    // octave-pumping bass in 8ths
    for (let k = 0; k < 8; k++) {
      const midi = ch.root + (k % 2 === 1 ? 12 : 0);
      ev.push({ wet: false, v: { wave: 'pulse', duty: 0.25, freq: midiHz(midi), at: at(b0 + k * 2), dur: STEP * 1.8, a: 0.002, d: 0.12, s: 0.35, r: 0.02, vol: 0.3, lp: 1200 } });
    }
  }
  return ev;
}

// ---------------------------------------------------------------------------------------------
// rendering

const PEAK: Record<MusicLayer, number> = { base: 0.5, drive: 0.42 };
const VOICES_PER_SLICE = 5;
const SAMPLES_PER_SLICE = 12000;

/**
 * Incremental render of one layer. Yields between small slices of work; the return value is
 * the finished loop. Drive with `.next()` until `done`.
 */
export function* musicJob(_track: MusicTrack, layer: MusicLayer, sr: number = MUSIC_SR): Generator<void, Float32Array<ArrayBuffer>, void> {
  const len = musicLoopSamples(sr);
  const tape = new Tape(sr, len, hashString(`music:${layer}`), true);
  const events = layer === 'base' ? baseEvents() : driveEvents();
  yield;

  let count = 0;
  for (const e of events) {
    if (!e.wet) continue;
    tape.add(e.v);
    if (++count % VOICES_PER_SLICE === 0) yield;
  }

  if (layer === 'base') {
    // "well" echo: dotted-eighth, darkened repeats; warmed with the loop tail so the seam is seamless
    const fx = new Echo(sr, STEP * 3, 0.34, 0.36, 2300);
    const warm = Math.min(len, Math.round(5 * sr));
    for (let i = len - warm; i < len; i += SAMPLES_PER_SLICE) {
      fx.process(tape.buf, i, Math.min(len, i + SAMPLES_PER_SLICE), false);
      yield;
    }
    for (let i = 0; i < len; i += SAMPLES_PER_SLICE) {
      fx.process(tape.buf, i, Math.min(len, i + SAMPLES_PER_SLICE), true);
      yield;
    }
  }

  for (const e of events) {
    if (e.wet) continue;
    tape.add(e.v);
    if (++count % VOICES_PER_SLICE === 0) yield;
  }

  // remove DC (keeps the loop seam continuous) and normalise
  const buf = tape.buf;
  let sum = 0;
  for (let i = 0; i < len; i++) sum += buf[i];
  const mean = sum / len;
  yield;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const x = buf[i] - mean;
    buf[i] = x;
    const a = x < 0 ? -x : x;
    if (a > peak) peak = a;
  }
  yield;
  if (peak > 0) {
    const g = PEAK[layer] / peak;
    for (let i = 0; i < len; i++) buf[i] *= g;
  }
  return buf;
}

/** Synchronous render (node tools/tests). */
export function renderMusic(track: MusicTrack, layer: MusicLayer, sr: number = MUSIC_SR): Float32Array<ArrayBuffer> {
  const job = musicJob(track, layer, sr);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}
