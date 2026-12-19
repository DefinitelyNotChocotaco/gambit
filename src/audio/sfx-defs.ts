/**
 * Every sound effect in the game, synthesised from math (see synth.ts). Pure + deterministic.
 *
 * Signature mechanic — chains are melodies: the six hero actions and `combo` take a chain position
 * (1..12). Position p plays step p-1 of the C-major pentatonic scale starting at C5, so a chain
 * reads as a rising arpeggio that always harmonises with the A-minor battle music (same notes as
 * A-minor pentatonic). Longer chains get extra sparkle + a little echo; positions above 8
 * ("overheat") get a detuned double, a strained wobble, bit-grit and a faint sizzle.
 */
import {
  Tape,
  crushBuf,
  echo,
  finalize,
  hashString,
  midiHz,
  noteHz,
  normalize,
  pentaSemis,
  type VoiceSpec,
} from './synth';

export type SfxName =
  | 'strike'
  | 'ignite'
  | 'freeze'
  | 'shatter'
  | 'channel'
  | 'summon'
  | 'familiarHit'
  | 'burnTick'
  | 'enemyHit'
  | 'enemyDie'
  | 'bossDie'
  | 'heroHurt'
  | 'shieldBreak'
  | 'coin'
  | 'stageClear'
  | 'stageFail'
  | 'bossAppear'
  | 'purchase'
  | 'unlock'
  | 'ascend'
  | 'uiTap'
  | 'uiPlace'
  | 'uiRemove'
  | 'uiError'
  | 'chainBreak'
  | 'overheat'
  | 'firewallBlock'
  | 'offlineReward'
  | 'combo';

export const SFX_NAMES: readonly SfxName[] = [
  'strike',
  'ignite',
  'freeze',
  'shatter',
  'channel',
  'summon',
  'familiarHit',
  'burnTick',
  'enemyHit',
  'enemyDie',
  'bossDie',
  'heroHurt',
  'shieldBreak',
  'coin',
  'stageClear',
  'stageFail',
  'bossAppear',
  'purchase',
  'unlock',
  'ascend',
  'uiTap',
  'uiPlace',
  'uiRemove',
  'uiError',
  'chainBreak',
  'overheat',
  'firewallBlock',
  'offlineReward',
  'combo',
];

/** Sounds whose pitch follows the chain position. */
export const CHAIN_SFX: ReadonlySet<SfxName> = new Set<SfxName>([
  'strike',
  'ignite',
  'freeze',
  'shatter',
  'channel',
  'summon',
  'combo',
]);

export const MAX_CHAIN = 12;
/** Chain positions above this are "overheat". */
export const OVERHEAT_FROM = 9;

/** Upper bound on rendered length (seconds), checked by tests and tools/audio-render.ts. */
export const SFX_BUDGET: Readonly<Record<SfxName, number>> = {
  strike: 0.4,
  ignite: 0.5,
  freeze: 0.55,
  shatter: 0.6,
  channel: 0.55,
  summon: 0.6,
  familiarHit: 0.1,
  burnTick: 0.12,
  enemyHit: 0.15,
  enemyDie: 0.36,
  bossDie: 1.8,
  heroHurt: 0.25,
  shieldBreak: 0.45,
  coin: 0.25,
  stageClear: 1.0,
  stageFail: 1.0,
  bossAppear: 1.4,
  purchase: 0.55,
  unlock: 1.1,
  ascend: 2.5,
  uiTap: 0.06,
  uiPlace: 0.15,
  uiRemove: 0.22,
  uiError: 0.3,
  chainBreak: 0.18,
  overheat: 0.45,
  firewallBlock: 0.3,
  offlineReward: 1.2,
  combo: 0.45,
};

export function isSfxName(x: unknown): x is SfxName {
  return typeof x === 'string' && (SFX_NAMES as readonly string[]).includes(x);
}

// ---------------------------------------------------------------------------------------------
// chain context

const CHAIN_ROOT_MIDI = 72; // C5

interface Chain {
  /** 1..12 */
  pos: number;
  /** Scale step (pos-1). */
  step: number;
  /** Frequency of this position's note. */
  note: number;
  /** 0 below overheat, 0.25..1 for positions 9..12. */
  heat: number;
  /** 0..1 growth with chain length (saturates at 8). */
  glow: number;
}

/** Frequency for pentatonic step `step` above C5. */
export function chainStepHz(step: number): number {
  return midiHz(CHAIN_ROOT_MIDI + pentaSemis(step));
}

function chainOf(pos: number): Chain {
  const p = Math.min(MAX_CHAIN, Math.max(1, Math.round(Number.isFinite(pos) ? pos : 1)));
  return {
    pos: p,
    step: p - 1,
    note: chainStepHz(p - 1),
    heat: p >= OVERHEAT_FROM ? (p - OVERHEAT_FROM + 1) / (MAX_CHAIN - OVERHEAT_FROM + 1) : 0,
    glow: (Math.min(p, 8) - 1) / 7,
  };
}

/** Decorative layers above this are folded down by octaves (keeps the pitch class, saves the ears). */
const FOLD_HZ = 3000;

function fold(hz: number): number {
  while (hz >= FOLD_HZ) hz /= 2;
  return hz;
}

/** Gentle equal-loudness tilt: high tones sound louder and harsher, so turn them down. */
function airGain(hz: number): number {
  return hz > 2000 ? Math.sqrt(2000 / hz) : 1;
}

/**
 * Adds a tonal chain voice. `deco` voices (octave doublings, partials, sparkles) are folded into a
 * comfortable register. Under overheat every voice also gets a strained detuned double and a
 * nervous wobble.
 */
function tone(t: Tape, c: Chain, v: VoiceSpec, deco = false): void {
  let spec = v;
  if (deco && v.freq >= FOLD_HZ) {
    const f = fold(v.freq);
    const k = f / v.freq;
    spec = { ...v, freq: f, freqEnd: v.freqEnd !== undefined ? v.freqEnd * k : undefined };
  }
  spec = { ...spec, vol: (spec.vol ?? 1) * airGain(spec.freq) };
  if (c.heat <= 0) {
    t.add(spec);
    return;
  }
  const wobble = spec.vib ?? { rate: 12 + 4 * c.heat, depth: 0.06 + 0.1 * c.heat };
  t.add({ ...spec, vib: wobble });
  t.add({
    ...spec,
    vib: wobble,
    detune: (spec.detune ?? 0) + 14 + 22 * c.heat,
    vol: (spec.vol ?? 1) * 0.5,
  });
}

const WHITE = 40000; // LFSR clock high enough to act as white noise at any sample rate

interface ChainSfx {
  len: number;
  peak: number;
  build(t: Tape, c: Chain): void;
}

/** A sound whose voices are queued on a deferred tape, plus the post-processing to finish it. */
interface Prepared {
  tape: Tape;
  post(): Float32Array<ArrayBuffer>;
}

function prepareChain(name: SfxName, def: ChainSfx, sr: number, pos: number): Prepared {
  const c = chainOf(pos);
  const tail = c.pos >= 5 ? 0.14 : 0;
  const t = Tape.seconds(sr, def.len + tail, hashString(name)).defer();
  def.build(t, c);

  // satisfaction layers: a soft octave bell from 3+, a high sparkle at the peak of a clean chain
  if (c.pos >= 3) {
    tone(t, { ...c, heat: 0 }, { wave: 'sine', freq: c.note * 2, fm: { ratio: 2, index: 0.6 }, at: 0.004, dur: 0.2, d: 0.2, s: 0, dc: 2.5, vol: 0.05 + 0.1 * c.glow }, true);
  }
  if (c.pos === 8) {
    tone(t, c, { wave: 'tri', freq: c.note * 4, at: 0.01, dur: 0.16, d: 0.16, s: 0, dc: 2.5, vol: 0.12, trem: { rate: 30, depth: 0.4 } }, true);
  }
  if (c.heat > 0) {
    // strained sizzle under the note
    t.add({
      wave: 'noise',
      freq: WHITE,
      dur: 0.16,
      a: 0.004,
      d: 0.15,
      s: 0,
      vol: 0.04 + 0.06 * c.heat,
      filter: { type: 'bp', freq: 4500, q: 0.9 },
      trem: { rate: 41, depth: 0.7 },
    });
  }

  const post = (): Float32Array<ArrayBuffer> => {
    if (c.pos >= 5) echo(t.buf, sr, 0.072, 0.14 + 0.1 * c.glow + 0.04 * c.heat, 0.16 + 0.1 * c.glow, 3800);
    if (c.heat > 0) {
      normalize(t.buf, 0.95);
      crushBuf(t.buf, Math.round(10 - 3 * c.heat), sr > 30000 && c.heat >= 1 ? 2 : 1);
    }
    const crescendo = 0.018 * (Math.min(c.pos, 8) - 1);
    return finalize(t.buf, sr, { peak: Math.min(0.85, def.peak + crescendo) });
  };
  return { tape: t, post };
}

// ---------------------------------------------------------------------------------------------
// chain (melodic) action sounds

const CHAIN_DEFS: Record<'strike' | 'ignite' | 'freeze' | 'shatter' | 'channel' | 'summon' | 'combo', ChainSfx> = {
  /** Short bright square "tik-shing". */
  strike: {
    len: 0.2,
    peak: 0.56,
    build(t, c) {
      const N = c.note;
      tone(t, { ...c, heat: 0 }, { wave: 'pulse', duty: 0.5, freq: N * 4, dur: 0.012, a: 0.0005, d: 0.012, s: 0, vol: 0.28, lp: 9000 }, true);
      tone(t, c, {
        wave: 'pulse',
        duty: 0.25,
        freq: N * 1.5,
        freqEnd: N,
        slideTime: 0.016,
        dur: 0.17,
        a: 0.001,
        d: 0.16,
        s: 0,
        dc: 2.2,
        vol: 0.55,
        lp: 5500,
      });
      tone(t, c, { wave: 'tri', freq: N * 2, dur: 0.15, a: 0.001, d: 0.14, s: 0, dc: 2, vol: 0.3 }, true);
      t.add({
        wave: 'noise',
        freq: WHITE,
        at: 0.004,
        dur: 0.15,
        a: 0.002,
        d: 0.14,
        s: 0,
        dc: 3,
        vol: 0.17,
        filter: { type: 'bp', freq: 6000, freqEnd: 7500, q: 1.3 },
      });
    },
  },

  /** Whooshy noise + a pitch that rises onto the chain note. */
  ignite: {
    len: 0.32,
    peak: 0.38,
    build(t, c) {
      const N = c.note;
      t.add({
        wave: 'noise',
        freq: WHITE,
        dur: 0.3,
        a: 0.05,
        d: 0.25,
        s: 0,
        dc: 1.6,
        vol: 0.34,
        filter: { type: 'bp', freq: 500, freqEnd: 3200, q: 1.8, time: 0.22 },
      });
      tone(t, c, {
        wave: 'pulse',
        duty: 0.5,
        dutyEnd: 0.18,
        freq: N * 0.5,
        freqEnd: N,
        slideTime: 0.09,
        slideCurve: 0.6,
        dur: 0.26,
        a: 0.008,
        d: 0.25,
        s: 0,
        dc: 1.6,
        vol: 0.46,
        lp: 4200,
      });
      tone(t, c, { wave: 'tri', freq: N, at: 0.07, dur: 0.18, a: 0.01, d: 0.17, s: 0, vol: 0.28 });
      for (let k = 0; k < 3; k++) {
        t.add({
          wave: 'noise',
          freq: 14000,
          at: 0.05 + 0.065 * k + t.range(0, 0.02),
          dur: 0.012,
          a: 0.0005,
          d: 0.012,
          s: 0,
          vol: 0.22 - 0.05 * k,
          filter: { type: 'bp', freq: 2600, q: 2 },
        });
      }
    },
  },

  /** Crystalline high triangle shimmer + a glassy downward sweep. */
  freeze: {
    len: 0.36,
    peak: 0.5,
    build(t, c) {
      const N = c.note;
      tone(t, c, { wave: 'tri', freq: N * 2, dur: 0.33, a: 0.003, d: 0.32, s: 0, dc: 2, vol: 0.45, trem: { rate: 28, depth: 0.45 } });
      tone(t, c, { wave: 'tri', freq: N * 3, at: 0.018, dur: 0.26, a: 0.003, d: 0.25, s: 0, dc: 2.5, vol: 0.2, trem: { rate: 35, depth: 0.6 } }, true);
      tone(t, { ...c, heat: 0 }, { wave: 'sine', freq: N * 4, dur: 0.06, a: 0.001, d: 0.06, s: 0, vol: 0.18 }, true);
      t.add({
        wave: 'pulse',
        duty: 0.125,
        freq: 3000,
        freqEnd: 700,
        slideTime: 0.22,
        slideCurve: 0.8,
        dur: 0.26,
        a: 0.004,
        d: 0.25,
        s: 0,
        dc: 1.5,
        vol: 0.12,
        lp: 3200,
      });
      t.add({
        wave: 'noise',
        freq: WHITE,
        dur: 0.12,
        a: 0.001,
        d: 0.12,
        s: 0,
        dc: 3,
        vol: 0.09,
        filter: { type: 'hp', freq: 6000 },
      });
    },
  },

  /** The big payoff: thump + glass crack + bell partials tuned to the note + falling shards. */
  shatter: {
    len: 0.42,
    peak: 0.72,
    build(t, c) {
      const N = c.note;
      t.add({ wave: 'sine', freq: 190, freqEnd: 55, slideTime: 0.07, dur: 0.13, a: 0.001, d: 0.13, s: 0, vol: 0.65 });
      t.add({
        wave: 'noise',
        freq: WHITE,
        dur: 0.09,
        a: 0.0005,
        d: 0.09,
        s: 0,
        dc: 3,
        vol: 0.55,
        filter: { type: 'hp', freq: 1800 },
      });
      t.add({
        wave: 'noise',
        freq: WHITE,
        at: 0.004,
        dur: 0.3,
        a: 0.002,
        d: 0.3,
        s: 0,
        dc: 3,
        vol: 0.2,
        filter: { type: 'bp', freq: 4800, freqEnd: 3400, q: 3 },
      });
      // inharmonic "glass bar" partials anchored on the chain note
      const partials: [number, number, number, boolean][] = [
        [2, 0.45, 0.34, false],
        [5.52, 0.24, 0.22, true],
        [10.8, 0.14, 0.13, true],
      ];
      for (const [ratio, vol, dur, deco] of partials) {
        tone(t, c, { wave: 'sine', freq: N * ratio, at: 0.003, dur, a: 0.001, d: dur, s: 0, dc: 2.6, vol }, deco);
      }
      tone(t, c, { wave: 'pulse', duty: 0.25, freq: N, dur: 0.12, a: 0.001, d: 0.12, s: 0, dc: 2.5, vol: 0.24, lp: 5000 });
      for (let k = 0; k < 5; k++) {
        const hz = chainStepHz(c.step + 6 + Math.floor(t.range(0, 5)));
        tone(t, { ...c, heat: 0 }, { wave: 'tri', freq: hz, at: 0.05 + t.range(0, 0.26), dur: 0.045, a: 0.001, d: 0.045, s: 0, vol: 0.15 - 0.015 * k }, true);
      }
    },
  },

  /** Soft rising swirl. */
  channel: {
    len: 0.36,
    peak: 0.44,
    build(t, c) {
      const N = c.note;
      tone(t, c, {
        wave: 'tri',
        freq: N * 0.5,
        freqEnd: N,
        slideTime: 0.16,
        slideCurve: 0.8,
        dur: 0.34,
        a: 0.09,
        d: 0.24,
        s: 0,
        dc: 1.5,
        vol: 0.55,
        vib: { rate: 9, depth: 0.3, delay: 0.04 },
      });
      tone(t, c, {
        wave: 'pulse',
        duty: 0.5,
        freq: N,
        detune: 8,
        at: 0.06,
        dur: 0.27,
        a: 0.07,
        d: 0.2,
        s: 0,
        vol: 0.16,
        lp: 2400,
        vib: { rate: 7, depth: 0.2 },
      });
      t.add({
        wave: 'noise',
        freq: WHITE,
        dur: 0.32,
        a: 0.14,
        d: 0.18,
        s: 0,
        vol: 0.14,
        filter: { type: 'bp', freq: 700, freqEnd: 2600, q: 4 },
        trem: { rate: 12, depth: 0.6 },
      });
    },
  },

  /** Magical chime arpeggio that lands on the chain note an octave up. */
  summon: {
    len: 0.45,
    peak: 0.54,
    build(t, c) {
      const steps = [c.step, c.step + 2, c.step + 5];
      steps.forEach((st, k) => {
        const hz = chainStepHz(st);
        const at = k * 0.045;
        // brighter FM attack on low notes, purer on high ones
        const index = 1.6 * Math.min(1, 900 / hz);
        tone(t, c, {
          wave: 'sine',
          freq: hz,
          fm: { ratio: 3.01, index, indexEnd: 0 },
          at,
          dur: 0.3 - k * 0.02,
          a: 0.002,
          d: 0.28,
          s: 0,
          dc: 2.2,
          vol: 0.4,
        });
        tone(t, { ...c, heat: 0 }, { wave: 'tri', freq: hz * 2, at, dur: 0.1, a: 0.002, d: 0.1, s: 0, vol: 0.1 }, true);
      });
      t.add({
        wave: 'noise',
        freq: WHITE,
        dur: 0.3,
        a: 0.03,
        d: 0.27,
        s: 0,
        vol: 0.045,
        filter: { type: 'hp', freq: 7000 },
        trem: { rate: 24, depth: 0.7 },
      });
    },
  },

  /** Sparkly accent: a tiny rising high flourish in the chain's key. */
  combo: {
    len: 0.3,
    peak: 0.46,
    build(t, c) {
      const steps = [c.step + 5, c.step + 7, c.step + 10];
      steps.forEach((st, k) => {
        tone(
          t,
          c,
          {
            wave: 'tri',
            freq: chainStepHz(st),
            at: k * 0.03,
            dur: 0.2 - k * 0.02,
            a: 0.001,
            d: 0.18,
            s: 0,
            dc: 2.4,
            vol: 0.34,
            trem: { rate: 26, depth: 0.3 },
          },
          true,
        );
      });
      tone(t, { ...c, heat: 0 }, { wave: 'sine', freq: chainStepHz(c.step + 10), fm: { ratio: 2, index: 1 }, at: 0.06, dur: 0.22, a: 0.002, d: 0.22, s: 0, dc: 2.5, vol: 0.2 }, true);
      t.add({
        wave: 'noise',
        freq: WHITE,
        dur: 0.22,
        a: 0.01,
        d: 0.2,
        s: 0,
        vol: 0.06,
        filter: { type: 'hp', freq: 7500 },
        trem: { rate: 33, depth: 0.8 },
      });
    },
  },
};


// ---------------------------------------------------------------------------------------------
// one-shot sounds

interface PlainSfx {
  len: number;
  peak: number;
  /** Optional echo applied after all voices: [time s, feedback, mix, damping Hz]. */
  echo?: readonly [number, number, number, number];
  build(t: Tape): void;
}

/** Coin pairs (low → a fourth up), all inside the pentatonic set. */
const COIN_PAIRS: [string, string][] = [
  ['E5', 'A5'],
  ['G5', 'C6'],
  ['A5', 'D6'],
  ['D6', 'G6'],
];

function coinVoices(t: Tape, at: number, lo: number, hi: number, vol: number): void {
  t.add({ wave: 'pulse', duty: 0.5, freq: lo, at, dur: 0.055, a: 0.001, r: 0.006, vol, lp: 5200 });
  t.add({ wave: 'pulse', duty: 0.5, freq: hi, at: at + 0.05, dur: 0.16, a: 0.001, d: 0.16, s: 0, dc: 1.6, vol, lp: 5200 });
}

function bell(t: Tape, hz: number, at: number, dur: number, vol: number, ratio = 3.5, index = 2): void {
  t.add({ wave: 'sine', freq: hz, fm: { ratio, index, indexEnd: 0 }, at, dur, a: 0.001, d: dur, s: 0, dc: 2.4, vol });
}

const PLAIN_DEFS: Record<Exclude<SfxName, keyof typeof CHAIN_DEFS>, PlainSfx> = {
  /** Tiny blip. */
  familiarHit: {
    len: 0.07,
    peak: 0.3,
    build(t) {
      t.add({ wave: 'pulse', duty: 0.25, freq: noteHz('E6'), freqEnd: noteHz('A6'), slideTime: 0.02, dur: 0.055, a: 0.001, d: 0.055, s: 0, vol: 0.5, lp: 5000 });
    },
  },

  /** Very quiet crackle. */
  burnTick: {
    len: 0.09,
    peak: 0.2,
    build(t) {
      for (let k = 0; k < 3; k++) {
        t.add({
          wave: 'noise',
          freq: 14000,
          at: k * 0.024 + t.range(0, 0.012),
          dur: 0.008 + t.range(0, 0.008),
          a: 0.0005,
          d: 0.012,
          s: 0,
          vol: 0.6 - 0.15 * k,
          filter: { type: 'bp', freq: 2800 + 600 * k, q: 1.5 },
        });
      }
      t.add({ wave: 'noise', freq: WHITE, dur: 0.05, a: 0.003, d: 0.05, s: 0, vol: 0.2, filter: { type: 'lp', freq: 1500 } });
    },
  },

  /** Soft thud-blip. */
  enemyHit: {
    len: 0.12,
    peak: 0.42,
    build(t) {
      t.add({ wave: 'tri', freq: 320, freqEnd: 110, slideTime: 0.05, dur: 0.09, a: 0.001, d: 0.09, s: 0, vol: 0.7 });
      t.add({ wave: 'pulse', duty: 0.5, freq: 880, freqEnd: 660, dur: 0.04, a: 0.001, d: 0.04, s: 0, vol: 0.22, lp: 3000 });
      t.add({ wave: 'noise', freq: 8000, dur: 0.02, a: 0.0005, d: 0.02, s: 0, vol: 0.25, filter: { type: 'lp', freq: 2500 } });
    },
  },

  /** Cute "pop" + descending bleep. */
  enemyDie: {
    len: 0.32,
    peak: 0.5,
    build(t) {
      t.add({ wave: 'sine', freq: 420, freqEnd: 1500, slideTime: 0.025, dur: 0.05, a: 0.001, d: 0.05, s: 0, vol: 0.6 });
      t.add({ wave: 'noise', freq: WHITE, dur: 0.01, a: 0.0005, d: 0.01, s: 0, vol: 0.35, filter: { type: 'bp', freq: 3000, q: 1 } });
      t.add({
        wave: 'pulse',
        duty: 0.25,
        freq: noteHz('G6'),
        freqEnd: noteHz('C5'),
        stepped: 1,
        slideTime: 0.2,
        at: 0.04,
        dur: 0.25,
        a: 0.002,
        d: 0.25,
        s: 0,
        dc: 1.3,
        vol: 0.34,
        lp: 5000,
      });
    },
  },

  /** Bigger explosion + victory flourish. */
  bossDie: {
    len: 1.7,
    peak: 0.8,
    echo: [0.14, 0.25, 0.25, 3500],
    build(t) {
      t.add({ wave: 'noise', freq: 5000, freqEnd: 220, dur: 0.95, a: 0.002, d: 0.95, s: 0, dc: 1.8, vol: 0.7, lp: 5000 });
      t.add({ wave: 'sine', freq: 110, freqEnd: 34, slideTime: 0.4, dur: 0.5, a: 0.001, d: 0.5, s: 0, vol: 0.8 });
      t.add({ wave: 'noise', freq: 3000, freqEnd: 150, at: 0.13, dur: 0.55, a: 0.002, d: 0.55, s: 0, dc: 2, vol: 0.45, lp: 3500 });
      const run = ['C5', 'E5', 'G5', 'C6'];
      run.forEach((nm, k) => {
        const at = 0.45 + k * 0.07;
        t.add({ wave: 'pulse', duty: 0.25, freq: noteHz(nm), at, dur: 0.08, a: 0.002, r: 0.01, vol: 0.3, lp: 6000 });
        t.add({ wave: 'tri', freq: noteHz(nm) / 2, at, dur: 0.08, a: 0.002, r: 0.01, vol: 0.3 });
      });
      const end = 0.45 + 4 * 0.07;
      t.add({ wave: 'pulse', duty: 0.25, freq: noteHz('E6'), at: end, dur: 0.85, a: 0.003, d: 0.85, s: 0, dc: 1.4, vol: 0.28, lp: 6000, vib: { rate: 6, depth: 0.15, delay: 0.15 } });
      t.add({ wave: 'pulse', duty: 0.125, freq: noteHz('C6'), at: end, dur: 0.85, a: 0.003, d: 0.85, s: 0, dc: 1.4, vol: 0.2, lp: 6000 });
      t.add({ wave: 'tri', freq: noteHz('G4'), at: end, dur: 0.85, a: 0.003, d: 0.85, s: 0, dc: 1.4, vol: 0.35 });
      t.add({ wave: 'tri', freq: noteHz('C4'), at: end, dur: 0.85, a: 0.003, d: 0.85, s: 0, dc: 1.4, vol: 0.35 });
      bell(t, noteHz('G6'), end + 0.02, 0.5, 0.12);
    },
  },

  /** Crunchy low blip. */
  heroHurt: {
    len: 0.2,
    peak: 0.46,
    build(t) {
      t.add({ wave: 'pulse', duty: 0.5, freq: 260, freqEnd: 115, slideTime: 0.12, dur: 0.16, a: 0.001, d: 0.16, s: 0, dc: 1.5, vol: 0.6, crush: 4, hold: 9000, lp: 4000 });
      t.add({ wave: 'noise', freq: 6000, dur: 0.06, a: 0.0005, d: 0.06, s: 0, vol: 0.4, filter: { type: 'lp', freq: 2000 } });
    },
  },

  /** Metallic clank + crack. */
  shieldBreak: {
    len: 0.42,
    peak: 0.62,
    build(t) {
      t.add({ wave: 'metal', freq: 5200, dur: 0.3, a: 0.001, d: 0.3, s: 0, dc: 2.5, vol: 0.38, filter: { type: 'bp', freq: 3000, q: 1 } });
      for (const [hz, vol] of [
        [587, 0.22],
        [1397, 0.16],
        [2210, 0.11],
      ] as const) {
        t.add({ wave: 'pulse', duty: 0.5, freq: hz, dur: 0.26, a: 0.001, d: 0.26, s: 0, dc: 3, vol, lp: 6000 });
      }
      t.add({ wave: 'noise', freq: WHITE, dur: 0.03, a: 0.0005, d: 0.03, s: 0, vol: 0.6, filter: { type: 'hp', freq: 2500 } });
      t.add({ wave: 'noise', freq: WHITE, at: 0.06, dur: 0.05, a: 0.0005, d: 0.05, s: 0, vol: 0.45, filter: { type: 'hp', freq: 3000 } });
      for (let k = 0; k < 3; k++) {
        t.add({ wave: 'sine', freq: t.range(2600, 3500), at: 0.1 + t.range(0, 0.2), dur: 0.04, a: 0.001, d: 0.04, s: 0, vol: 0.1 });
      }
    },
  },

  /** Classic two-note coin ding — light, it fires constantly. */
  coin: {
    len: 0.22,
    peak: 0.3,
    build(t) {
      coinVoices(t, 0, noteHz('A5'), noteHz('D6'), 0.5);
    },
  },

  /** Happy 4-note jingle. */
  stageClear: {
    len: 0.98,
    peak: 0.66,
    echo: [0.11, 0.22, 0.24, 4000],
    build(t) {
      const lead = ['C5', 'E5', 'G5'];
      lead.forEach((nm, k) => {
        t.add({ wave: 'pulse', duty: 0.25, freq: noteHz(nm), at: k * 0.09, dur: 0.085, a: 0.002, r: 0.01, vol: 0.32, lp: 6000 });
      });
      t.add({ wave: 'pulse', duty: 0.25, freq: noteHz('C6'), at: 0.27, dur: 0.5, a: 0.003, d: 0.5, s: 0.25, r: 0.12, vol: 0.34, lp: 6000, vib: { rate: 6, depth: 0.18, delay: 0.12 } });
      t.add({ wave: 'pulse', duty: 0.125, freq: noteHz('E5'), at: 0.27, dur: 0.5, a: 0.003, d: 0.5, s: 0.2, r: 0.12, vol: 0.16, lp: 5000 });
      t.add({ wave: 'nestri', freq: noteHz('C4'), dur: 0.17, a: 0.003, r: 0.02, vol: 0.4 });
      t.add({ wave: 'nestri', freq: noteHz('G3'), at: 0.18, dur: 0.09, a: 0.003, r: 0.02, vol: 0.4 });
      t.add({ wave: 'nestri', freq: noteHz('C4'), at: 0.27, dur: 0.5, a: 0.003, d: 0.5, s: 0.3, r: 0.1, vol: 0.4 });
      bell(t, noteHz('G6'), 0.28, 0.35, 0.1);
    },
  },

  /** Descending sad "wah wah wah waaah". */
  stageFail: {
    len: 0.98,
    peak: 0.55,
    build(t) {
      const notes = ['G4', 'F#4', 'F4', 'E4'];
      notes.forEach((nm, k) => {
        const last = k === notes.length - 1;
        const at = k * 0.18;
        const dur = last ? 0.42 : 0.17;
        const hz = noteHz(nm);
        const v: VoiceSpec = {
          wave: 'saw',
          freq: hz,
          freqEnd: hz * (last ? 0.97 : 0.985),
          slideDelay: dur * 0.6,
          at,
          dur,
          a: 0.012,
          r: last ? 0.12 : 0.025,
          vol: 0.4,
          filter: { type: 'lp', freq: 280, freqEnd: last ? 1300 : 1500, time: dur * 0.55, q: 4 },
          vib: last ? { rate: 5.5, depth: 0.35, delay: 0.1 } : undefined,
        };
        t.add(v);
        t.add({ ...v, wave: 'pulse', duty: 0.5, detune: 7, vol: 0.18 });
      });
    },
  },

  /** Ominous low warning horn (two blasts, tritone). */
  bossAppear: {
    len: 1.3,
    peak: 0.68,
    build(t) {
      const blast = (at: number, dur: number, base: number, open: number): void => {
        const f: VoiceSpec['filter'] = { type: 'lp', freq: 220, freqEnd: open, time: dur * 0.7, q: 2.5 };
        t.add({ wave: 'saw', freq: base * 0.94, freqEnd: base, slideTime: 0.12, at, dur, a: 0.05, r: 0.14, vol: 0.45, filter: f });
        t.add({ wave: 'saw', freq: base * 0.94, freqEnd: base, slideTime: 0.12, detune: 14, at, dur, a: 0.05, r: 0.14, vol: 0.38, filter: f });
        t.add({ wave: 'pulse', duty: 0.5, freq: base * Math.SQRT2, at: at + 0.02, dur: dur - 0.02, a: 0.06, r: 0.14, vol: 0.22, filter: f });
      };
      blast(0, 0.52, midiHz(45), 1300);
      blast(0.6, 0.68, midiHz(45), 1800);
      t.add({ wave: 'tri', freq: midiHz(33), dur: 1.28, a: 0.1, r: 0.3, vol: 0.45, vib: { rate: 3, depth: 0.2 } });
      t.add({ wave: 'metal', freq: 1800, at: 0.6, dur: 0.08, a: 0.001, d: 0.08, s: 0, vol: 0.1, filter: { type: 'bp', freq: 1500, q: 1 } });
    },
  },

  /** Cash ding + sparkle. */
  purchase: {
    len: 0.5,
    peak: 0.56,
    build(t) {
      t.add({ wave: 'metal', freq: 9000, dur: 0.035, a: 0.0005, d: 0.035, s: 0, vol: 0.35, filter: { type: 'hp', freq: 2000 } });
      bell(t, noteHz('E6'), 0.03, 0.36, 0.42, 3.5, 1.3);
      bell(t, noteHz('G6'), 0.07, 0.32, 0.26, 3.5, 1.1);
      ['C7', 'D7', 'E7', 'G7'].forEach((nm, k) => {
        t.add({ wave: 'tri', freq: noteHz(nm), at: 0.1 + k * 0.04, dur: 0.06, a: 0.001, d: 0.06, s: 0, vol: 0.12 });
      });
    },
  },

  /** Magical reveal arpeggio. */
  unlock: {
    len: 1.05,
    peak: 0.62,
    echo: [0.09, 0.3, 0.3, 4500],
    build(t) {
      const run = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6'];
      run.forEach((nm, k) => {
        const at = k * 0.05;
        t.add({ wave: 'tri', freq: noteHz(nm), at, dur: 0.2, a: 0.002, d: 0.2, s: 0, vol: 0.4 });
        t.add({ wave: 'pulse', duty: 0.125, freq: noteHz(nm) * 2, at, dur: 0.1, a: 0.002, d: 0.1, s: 0, vol: 0.1, lp: 6000 });
      });
      const at = run.length * 0.05 + 0.02;
      for (const nm of ['C6', 'E6', 'G6']) {
        t.add({ wave: 'sine', freq: noteHz(nm), fm: { ratio: 2, index: 1.2, indexEnd: 0.2 }, at, dur: 0.5, a: 0.004, d: 0.5, s: 0, dc: 1.8, vol: 0.26, trem: { rate: 18, depth: 0.3 } });
      }
      t.add({ wave: 'noise', freq: WHITE, at, dur: 0.45, a: 0.02, d: 0.43, s: 0, vol: 0.06, filter: { type: 'hp', freq: 7000 }, trem: { rate: 22, depth: 0.7 } });
    },
  },

  /** The prestige moment: big rising shimmering sweep into a bloom. */
  ascend: {
    len: 2.3,
    peak: 0.8,
    echo: [0.16, 0.3, 0.25, 4000],
    build(t) {
      const rise = 1.6;
      t.add({ wave: 'noise', freq: WHITE, dur: rise + 0.05, a: rise - 0.2, d: 0.25, s: 0, vol: 0.32, filter: { type: 'bp', freq: 300, freqEnd: 6000, q: 2, time: rise } });
      for (const det of [-9, 0, 9]) {
        t.add({
          wave: 'saw',
          freq: noteHz('C3'),
          freqEnd: noteHz('C5'),
          slideTime: rise,
          slideCurve: 1.3,
          detune: det,
          dur: rise + 0.05,
          a: 0.5,
          r: 0.08,
          vol: 0.2,
          filter: { type: 'lp', freq: 400, freqEnd: 4000, time: rise, q: 1.4 },
          vib: { rate: 6, depth: 0.12, delay: 0.6 },
        });
      }
      for (let k = 0; k < 16; k++) {
        const at = 0.35 + k * 0.075;
        t.add({ wave: 'pulse', duty: 0.125, freq: midiHz(60 + pentaSemis(k)), at, dur: 0.1, a: 0.002, d: 0.1, s: 0, vol: 0.1 + 0.006 * k, lp: 5000 });
      }
      for (const nm of ['C6', 'E6', 'G6', 'C7']) {
        t.add({ wave: 'sine', freq: noteHz(nm), fm: { ratio: 2, index: 1.5, indexEnd: 0.1 }, at: rise, dur: 0.65, a: 0.003, d: 0.65, s: 0, dc: 2, vol: 0.24, trem: { rate: 14, depth: 0.25 } });
      }
      t.add({ wave: 'tri', freq: noteHz('C4'), at: rise, dur: 0.6, a: 0.003, d: 0.6, s: 0, vol: 0.3 });
      t.add({ wave: 'sine', freq: 90, freqEnd: 40, slideTime: 0.4, at: rise, dur: 0.5, a: 0.001, d: 0.5, s: 0, vol: 0.55 });
      t.add({ wave: 'noise', freq: WHITE, at: rise, dur: 0.6, a: 0.005, d: 0.6, s: 0, vol: 0.12, filter: { type: 'hp', freq: 6000 }, trem: { rate: 30, depth: 0.6 } });
    },
  },

  /** Tiny soft click. */
  uiTap: {
    len: 0.045,
    peak: 0.28,
    build(t) {
      t.add({ wave: 'tri', freq: 1760, freqEnd: 1320, slideTime: 0.01, dur: 0.032, a: 0.0005, d: 0.032, s: 0, vol: 0.6 });
      t.add({ wave: 'noise', freq: WHITE, dur: 0.004, a: 0.0003, d: 0.004, s: 0, vol: 0.2, filter: { type: 'bp', freq: 4000, q: 1 } });
    },
  },

  /** Satisfying card "clack". */
  uiPlace: {
    len: 0.13,
    peak: 0.5,
    build(t) {
      t.add({ wave: 'noise', freq: WHITE, dur: 0.035, a: 0.0005, d: 0.035, s: 0, dc: 3, vol: 0.7, filter: { type: 'bp', freq: 1700, q: 1.8 } });
      t.add({ wave: 'noise', freq: WHITE, at: 0.018, dur: 0.02, a: 0.0005, d: 0.02, s: 0, dc: 3, vol: 0.35, filter: { type: 'bp', freq: 3200, q: 2 } });
      t.add({ wave: 'tri', freq: 240, freqEnd: 90, slideTime: 0.04, dur: 0.08, a: 0.001, d: 0.08, s: 0, vol: 0.5 });
      t.add({ wave: 'sine', freq: noteHz('C6'), dur: 0.04, a: 0.001, d: 0.04, s: 0, vol: 0.22 });
    },
  },

  /** Reverse-ish swoosh. */
  uiRemove: {
    len: 0.2,
    peak: 0.38,
    build(t) {
      t.add({ wave: 'noise', freq: WHITE, dur: 0.18, a: 0.13, r: 0.045, vol: 0.6, filter: { type: 'bp', freq: 2800, freqEnd: 600, q: 1.5 } });
      t.add({ wave: 'tri', freq: 700, freqEnd: 300, dur: 0.17, a: 0.12, r: 0.045, vol: 0.2 });
    },
  },

  /** Low double buzz. */
  uiError: {
    len: 0.26,
    peak: 0.34,
    build(t) {
      for (let k = 0; k < 2; k++) {
        const at = k * 0.12;
        t.add({ wave: 'pulse', duty: 0.5, freq: noteHz('D3'), at, dur: 0.09, a: 0.003, r: 0.015, vol: 0.5, lp: 1800 });
        t.add({ wave: 'saw', freq: noteHz('D3') * 1.03, at, dur: 0.09, a: 0.003, r: 0.015, vol: 0.3, lp: 1500 });
      }
    },
  },

  /** Short dull "thunk". */
  chainBreak: {
    len: 0.16,
    peak: 0.48,
    build(t) {
      t.add({ wave: 'tri', freq: 200, freqEnd: 70, slideTime: 0.06, dur: 0.12, a: 0.001, d: 0.12, s: 0, vol: 0.8 });
      t.add({ wave: 'noise', freq: 6000, dur: 0.05, a: 0.0005, d: 0.05, s: 0, vol: 0.4, filter: { type: 'lp', freq: 700 } });
      t.add({ wave: 'pulse', duty: 0.5, freq: noteHz('G4'), freqEnd: noteHz('C4'), slideTime: 0.05, dur: 0.07, a: 0.001, d: 0.07, s: 0, vol: 0.18, lp: 1500 });
    },
  },

  /** Hiss/sizzle with crackle. */
  overheat: {
    len: 0.4,
    peak: 0.4,
    build(t) {
      t.add({ wave: 'noise', freq: WHITE, dur: 0.38, a: 0.01, d: 0.37, s: 0, dc: 1.4, vol: 0.3, filter: { type: 'hp', freq: 3500 } });
      t.add({ wave: 'noise', freq: WHITE, dur: 0.26, a: 0.005, d: 0.26, s: 0, vol: 0.28, filter: { type: 'bp', freq: 4500, freqEnd: 2200, q: 1.2 } });
      for (let k = 0; k < 20; k++) {
        const at = Math.pow(t.rand(), 1.6) * 0.34;
        t.add({ wave: 'noise', freq: 16000, at, dur: 0.006, a: 0.0003, d: 0.006, s: 0, vol: 0.4 * (1 - at / 0.4), filter: { type: 'bp', freq: t.range(2500, 5500), q: 1.5 } });
      }
      t.add({ wave: 'pulse', duty: 0.125, freq: noteHz('D7'), freqEnd: noteHz('A6'), dur: 0.22, a: 0.01, d: 0.21, s: 0, vol: 0.06, lp: 6000, vib: { rate: 14, depth: 0.3 } });
    },
  },

  /** Buzzing "denied" zap. */
  firewallBlock: {
    len: 0.28,
    peak: 0.56,
    build(t) {
      t.add({ wave: 'pulse', duty: 0.125, freq: 2400, freqEnd: 300, slideTime: 0.06, dur: 0.07, a: 0.0005, d: 0.07, s: 0, vol: 0.2, lp: 5000 });
      const f: VoiceSpec['filter'] = { type: 'lp', freq: 2000, q: 3 };
      t.add({ wave: 'saw', freq: 110, at: 0.03, dur: 0.22, a: 0.005, r: 0.05, vol: 0.35, filter: f, trem: { rate: 50, depth: 0.5 }, crush: 6 });
      t.add({ wave: 'saw', freq: 116.5, at: 0.03, dur: 0.22, a: 0.005, r: 0.05, vol: 0.3, filter: f, trem: { rate: 50, depth: 0.5 } });
      t.add({ wave: 'metal', freq: 1100, at: 0.03, dur: 0.2, a: 0.005, r: 0.05, vol: 0.18, filter: { type: 'bp', freq: 1600, q: 1 } });
    },
  },

  /** Coins cascade (~1 s). */
  offlineReward: {
    len: 1.15,
    peak: 0.55,
    build(t) {
      const n = 12;
      for (let k = 0; k < n; k++) {
        const at = 0.72 * Math.pow(k / n, 0.85) + t.range(0, 0.015);
        const [lo, hi] = COIN_PAIRS[Math.floor(t.rand() * COIN_PAIRS.length)];
        coinVoices(t, at, noteHz(lo), noteHz(hi), 0.32 * (1 - k / (n + 6)));
      }
      coinVoices(t, 0.82, noteHz('G5'), noteHz('C6'), 0.4);
      bell(t, noteHz('C7'), 0.88, 0.25, 0.1);
      ['C7', 'E7', 'G7'].forEach((nm, k) => {
        t.add({ wave: 'tri', freq: noteHz(nm), at: 0.9 + k * 0.04, dur: 0.06, a: 0.001, d: 0.06, s: 0, vol: 0.1 });
      });
    },
  },
};

/**
 * Render one sound effect. For chain sounds `chain` is the 1-based chain position (1..12);
 * it is ignored for other sounds. Deterministic for a given (name, sampleRate, chain).
 */
export function renderSfx(name: SfxName, sr: number, chain = 1): Float32Array<ArrayBuffer> {
  const p = prepare(name, sr, chain);
  p.tape.renderPending();
  return p.post();
}

/**
 * Incremental version of renderSfx: yields after every voice so a browser can spread the render
 * of a big sound (ascend, bossDie…) over several short time slices. Same output as renderSfx.
 */
export function* sfxJob(name: SfxName, sr: number, chain = 1): Generator<void, Float32Array<ArrayBuffer>, void> {
  const p = prepare(name, sr, chain);
  while (p.tape.renderPending(1) > 0) yield;
  yield;
  return p.post();
}

function prepare(name: SfxName, sr: number, chain: number): Prepared {
  if (name in CHAIN_DEFS) {
    const key = name as keyof typeof CHAIN_DEFS;
    return prepareChain(name, CHAIN_DEFS[key], sr, chain);
  }
  const def = PLAIN_DEFS[name as Exclude<SfxName, keyof typeof CHAIN_DEFS>];
  const t = Tape.seconds(sr, def.len, hashString(name)).defer();
  def.build(t);
  return {
    tape: t,
    post: () => {
      if (def.echo) echo(t.buf, sr, def.echo[0], def.echo[1], def.echo[2], def.echo[3]);
      return finalize(t.buf, sr, { peak: def.peak });
    },
  };
}
