import { describe, expect, it } from 'vitest';
import { CHAIN_SFX, MAX_CHAIN, SFX_BUDGET, SFX_NAMES, chainStepHz, renderSfx, type SfxName } from '../src/audio/sfx-defs';
import { MUSIC_SR, musicJob, musicLoopSamples, parseLead, renderMusic } from '../src/audio/music';
import { analyze, estimatePitch, mulberry32, noteMidi, pentaSemis } from '../src/audio/synth';
import { audio } from '../src/audio/index';

const ALL: SfxName[] = [
  'strike', 'ignite', 'freeze', 'shatter', 'channel', 'summon',
  'familiarHit', 'burnTick', 'enemyHit', 'enemyDie', 'bossDie', 'heroHurt',
  'shieldBreak', 'coin', 'stageClear', 'stageFail', 'bossAppear',
  'purchase', 'unlock', 'ascend', 'uiTap', 'uiPlace', 'uiRemove', 'uiError',
  'chainBreak', 'overheat', 'firewallBlock', 'offlineReward', 'combo',
];

function expectHealthy(data: Float32Array, sr: number, budget: number): void {
  const st = analyze(data, sr);
  expect(st.nan).toBe(false);
  expect(st.over).toBe(false);
  expect(st.peak).toBeLessThanOrEqual(1);
  expect(st.peak).toBeGreaterThan(0.05); // non-silent
  expect(st.rms).toBeGreaterThan(0.005);
  expect(st.seconds).toBeLessThanOrEqual(budget + 1e-9);
  expect(Math.abs(st.dc)).toBeLessThan(0.01);
  // anti-click fades: first and last samples are (near) zero
  expect(st.startAbs).toBeLessThan(0.02);
  expect(st.endAbs).toBeLessThan(0.02);
}

describe('sfx catalogue', () => {
  it('SFX_NAMES covers exactly the public SfxName list', () => {
    expect([...SFX_NAMES].sort()).toEqual([...ALL].sort());
    for (const n of ALL) expect(SFX_BUDGET[n]).toBeGreaterThan(0);
  });

  for (const sr of [44100, 22050]) {
    it(`every sound renders finite, non-silent, ≤1 and within budget @${sr}`, () => {
      for (const name of SFX_NAMES) expectHealthy(renderSfx(name, sr), sr, SFX_BUDGET[name]);
    });
  }

  it('most sounds stay short (idle game: they play constantly)', () => {
    const long = SFX_NAMES.filter((n) => renderSfx(n, 22050).length / 22050 > 0.4);
    expect(long.length).toBeLessThanOrEqual(9);
  });

  it('every chain position of every chain sound is healthy @48000', () => {
    for (const name of CHAIN_SFX) {
      for (let p = 1; p <= MAX_CHAIN; p++) expectHealthy(renderSfx(name, 48000, p), 48000, SFX_BUDGET[name]);
    }
  });

  it('rendering is deterministic', () => {
    for (const name of ['strike', 'shatter', 'offlineReward', 'overheat'] as SfxName[]) {
      expect(renderSfx(name, 22050, 3)).toEqual(renderSfx(name, 22050, 3));
    }
  });

  it('out-of-range chain values are clamped, not thrown', () => {
    expect(renderSfx('strike', 22050, 0)).toEqual(renderSfx('strike', 22050, 1));
    expect(renderSfx('strike', 22050, 99)).toEqual(renderSfx('strike', 22050, MAX_CHAIN));
    expect(renderSfx('strike', 22050, Number.NaN)).toEqual(renderSfx('strike', 22050, 1));
  });
});

describe('chains are melodies', () => {
  it('chain notes climb the major pentatonic from C5', () => {
    expect(pentaSemis(0)).toBe(0);
    expect([0, 1, 2, 3, 4, 5, 6].map(pentaSemis)).toEqual([0, 2, 4, 7, 9, 12, 14]);
    for (let s = 1; s < MAX_CHAIN; s++) expect(chainStepHz(s)).toBeGreaterThan(chainStepHz(s - 1));
    expect(chainStepHz(0)).toBeCloseTo(523.25, 1);
  });

  it('strike pitch follows the chain position (clean positions 1..8)', () => {
    const sr = 44100;
    for (let p = 1; p <= 8; p++) {
      const data = renderSfx('strike', sr, p);
      const hz = estimatePitch(data, sr, Math.round(0.03 * sr), Math.round(0.05 * sr), 200, 3000);
      const want = chainStepHz(p - 1);
      expect(Math.abs(12 * Math.log2(hz / want))).toBeLessThan(0.6); // within ~half a semitone
    }
  });

  it('overheat positions differ from a plain transposition (grit/detune applied)', () => {
    const a = renderSfx('strike', 22050, 8);
    const b = renderSfx('strike', 22050, 9);
    expect(a).not.toEqual(b);
  });
});

describe('music', () => {
  it('lead melody parses into 32 bars of 16ths', () => {
    const notes = parseLead();
    expect(notes.length).toBeGreaterThan(100);
    expect(notes.every((n) => n.step >= 0 && n.step < 32 * 16)).toBe(true);
    expect(() => parseLead('E5:3 D5:1')).toThrow();
    expect(noteMidi('A4')).toBe(69);
  });

  it('both layers render as equal-length, finite, non-clipping loops', () => {
    const base = renderMusic('battle', 'base', MUSIC_SR);
    const drive = renderMusic('battle', 'drive', MUSIC_SR);
    expect(base.length).toBe(musicLoopSamples(MUSIC_SR));
    expect(drive.length).toBe(base.length);
    const loopS = base.length / MUSIC_SR;
    expect(loopS).toBeGreaterThan(30);
    expect(loopS).toBeLessThan(80);
    for (const [buf, peak] of [
      [base, 0.5],
      [drive, 0.42],
    ] as const) {
      const st = analyze(buf, MUSIC_SR);
      expect(st.nan).toBe(false);
      expect(st.peak).toBeCloseTo(peak, 3);
      expect(st.rms).toBeGreaterThan(0.02);
      expect(Math.abs(st.dc)).toBeLessThan(1e-3);
    }
    // layered together (intensity 1) must still not clip
    let p = 0;
    for (let i = 0; i < base.length; i++) p = Math.max(p, Math.abs(base[i] + drive[i]));
    expect(p).toBeLessThan(1);
    // seamless: the wrap-around step is no bigger than a typical in-loop step
    expect(Math.abs(base[0] - base[base.length - 1])).toBeLessThan(0.05);
  });

  it('the incremental job yields in small slices', () => {
    const job = musicJob('battle', 'base', 11025);
    let slices = 0;
    let longest = 0;
    for (;;) {
      const t0 = performance.now();
      const r = job.next();
      longest = Math.max(longest, performance.now() - t0);
      slices++;
      if (r.done) break;
    }
    expect(slices).toBeGreaterThan(50);
    expect(longest).toBeLessThan(100); // generous: CI machines are slow; typical slice is ~1 ms
  });
});

describe('playback facade in node (no WebAudio)', () => {
  it('is a safe no-op before unlock', async () => {
    expect(audio.isUnlocked()).toBe(false);
    expect(() => audio.play('strike', { chain: 3 })).not.toThrow();
    expect(() => audio.play('coin')).not.toThrow();
    expect(() => audio.startMusic('battle')).not.toThrow();
    expect(() => audio.setMusicIntensity(1)).not.toThrow();
    expect(() => audio.setVolumes({ master: 2, sfx: -1, music: 0.3 })).not.toThrow();
    expect(() => audio.setMuted(true)).not.toThrow();
    expect(() => audio.stopMusic()).not.toThrow();
    await expect(audio.unlock()).resolves.toBeUndefined();
    expect(audio.isUnlocked()).toBe(false);
  });
});

describe('prng', () => {
  it('mulberry32 is deterministic and in [0,1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('incremental sfx rendering', () => {
  it('sfxJob produces exactly what renderSfx produces, in small steps', async () => {
    const { sfxJob } = await import('../src/audio/sfx-defs');
    for (const [name, pos] of [['ascend', 1], ['shatter', 10], ['coin', 1]] as [SfxName, number][]) {
      const job = sfxJob(name, 22050, pos);
      let steps = 0;
      let r = job.next();
      while (!r.done) {
        steps++;
        r = job.next();
      }
      expect(r.value).toEqual(renderSfx(name, 22050, pos));
      expect(steps).toBeGreaterThan(1);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// A tiny fake WebAudio so the playback logic (voice cap, retrigger guard, chain stagger, music
// layering) can be exercised in node.

/* eslint-disable @typescript-eslint/no-explicit-any */
class FakeParam {
  events: [string, number, number][] = [];
  constructor(public value = 0) {}
  setValueAtTime(v: number, t: number): this {
    this.events.push(['set', v, t]);
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number, t: number): this {
    this.events.push(['ramp', v, t]);
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number, t: number): this {
    this.events.push(['target', v, t]);
    this.value = v;
    return this;
  }
  cancelScheduledValues(t: number): this {
    this.events.push(['cancel', 0, t]);
    return this;
  }
}
class FakeNode {
  out: FakeNode[] = [];
  connect(n: FakeNode): FakeNode {
    this.out.push(n);
    return n;
  }
  disconnect(): void {
    this.out = [];
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}
class FakeBuffer {
  private data: Float32Array;
  constructor(
    public numberOfChannels: number,
    public length: number,
    public sampleRate: number,
  ) {
    this.data = new Float32Array(length);
  }
  get duration(): number {
    return this.length / this.sampleRate;
  }
  getChannelData(): Float32Array {
    return this.data;
  }
}
class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  playbackRate = new FakeParam(1);
  onended: (() => void) | null = null;
  startAt: number | null = null;
  offset: number | undefined;
  stopAt: number | null = null;
  constructor(private ctx: FakeCtx) {
    super();
  }
  start(when = 0, offset?: number): void {
    this.startAt = when;
    this.offset = offset;
    this.ctx.sources.push(this);
  }
  stop(t = 0): void {
    this.stopAt = t;
  }
}
class FakeCtx {
  static last: FakeCtx | null = null;
  state: string = 'suspended';
  sampleRate = 48000;
  currentTime = 0;
  destination = new FakeNode();
  sources: FakeSource[] = [];
  onstatechange: (() => void) | null = null;
  constructor() {
    FakeCtx.last = this;
  }
  createGain(): FakeGain {
    return new FakeGain();
  }
  createBufferSource(): FakeSource {
    return new FakeSource(this);
  }
  createBuffer(c: number, l: number, sr: number): FakeBuffer {
    return new FakeBuffer(c, l, sr);
  }
  createDynamicsCompressor(): any {
    return Object.assign(new FakeNode(), { threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(), attack: new FakeParam(), release: new FakeParam() });
  }
  createStereoPanner(): any {
    return Object.assign(new FakeNode(), { pan: new FakeParam() });
  }
  async resume(): Promise<void> {
    this.state = 'running';
    this.onstatechange?.();
  }
  async suspend(): Promise<void> {
    this.state = 'suspended';
    this.onstatechange?.();
  }
}

async function waitFor(cond: () => boolean, ms = 20000): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe('playback logic with a fake AudioContext', () => {
  it('unlocks, layers music in sync, staggers chains, guards retriggers and caps voices', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    vi.stubGlobal('window', { AudioContext: FakeCtx });
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => undefined });
    try {
      const { audio: a } = await import('../src/audio/index');
      a.startMusic('battle'); // before unlock: remembered
      await a.unlock();
      expect(a.isUnlocked()).toBe(true);
      const ctx = FakeCtx.last as FakeCtx;

      // base music starts looping once rendered
      const loops = (): FakeSource[] => ctx.sources.filter((s) => s.loop);
      await waitFor(() => loops().length >= 1);
      const base = loops()[0];
      expect(base.buffer?.length).toBe(musicLoopSamples(MUSIC_SR));

      // gate boss: the drive layer joins in sync and its gain ramps to 1
      ctx.currentTime = 10;
      a.setMusicIntensity(1);
      await waitFor(() => loops().length >= 2);
      const drive = loops()[1];
      expect(drive.buffer?.length).toBe(base.buffer?.length);
      const loopS = (base.buffer as FakeBuffer).duration;
      const expectedOffset = ((drive.startAt as number) - (base.startAt as number)) % loopS;
      expect(drive.offset).toBeCloseTo(expectedOffset, 4); // within one sample at 22050 Hz
      a.startMusic('battle'); // idempotent
      expect(loops().length).toBe(2);

      // chain notes fired in one frame are staggered into an arpeggio
      ctx.currentTime = 20;
      const before = ctx.sources.length;
      a.play('strike', { chain: 1 });
      a.play('ignite', { chain: 2 });
      a.play('strike', { chain: 3 });
      const chainSrcs = ctx.sources.slice(before);
      expect(chainSrcs.map((s) => +(((s.startAt as number) - 20).toFixed(3)))).toEqual([0, 0.065, 0.13]);

      // retrigger guard for ordinary sounds
      ctx.currentTime = 21;
      const n0 = ctx.sources.length;
      a.play('coin');
      a.play('coin');
      expect(ctx.sources.length).toBe(n0 + 1);
      ctx.currentTime = 21.05;
      a.play('coin');
      expect(ctx.sources.length).toBe(n0 + 2);

      // voice cap: never more than 10 overlapping sfx voices (16 different sounds in ~16 ms)
      ctx.currentTime = 30;
      const capNames: SfxName[] = ['uiTap', 'uiPlace', 'uiRemove', 'uiError', 'coin', 'enemyHit', 'enemyDie', 'heroHurt', 'shieldBreak', 'burnTick', 'familiarHit', 'chainBreak', 'overheat', 'firewallBlock', 'purchase', 'unlock'];
      const nCap = ctx.sources.length;
      for (const n of capNames) {
        ctx.currentTime += 0.001;
        a.play(n);
      }
      const capSrcs = ctx.sources.slice(nCap);
      expect(capSrcs.length).toBe(16);
      expect(capSrcs.filter((s) => s.stopAt === null).length).toBe(10);
      expect(capSrcs.slice(0, 6).every((s) => s.stopAt !== null)).toBe(true); // oldest were dropped

      // bad input never throws
      expect(() => a.play('nope' as SfxName)).not.toThrow();
      expect(() => a.play('strike', { chain: Number.NaN, volume: Number.NaN, pitch: -3, pan: 9 })).not.toThrow();

      // mute: silent and no new voices
      a.setMuted(true);
      const n1 = ctx.sources.length;
      ctx.currentTime = 40;
      a.play('uiTap');
      expect(ctx.sources.length).toBe(n1);
      a.setMuted(false);

      a.stopMusic();
      expect(base.stopAt).not.toBeNull();
      expect(drive.stopAt).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30000);
});

describe('long chains', () => {
  it('a 12-chain fired in one frame stays one evenly spaced arpeggio', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    vi.stubGlobal('window', { AudioContext: FakeCtx });
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => undefined });
    try {
      const { audio: a, CHAIN_NOTE_GAP_S } = await import('../src/audio/index');
      await a.unlock();
      const ctx = FakeCtx.last as FakeCtx;
      ctx.currentTime = 5;
      const before = ctx.sources.length;
      for (let p = 1; p <= 12; p++) a.play(p % 2 ? 'strike' : 'freeze', { chain: p });
      const starts = ctx.sources.slice(before).map((s) => (s.startAt as number) - 5);
      expect(starts.length).toBe(12);
      starts.forEach((s, i) => expect(s).toBeCloseTo(i * CHAIN_NOTE_GAP_S, 6));
      // the cap is applied at each note's start time, so no early note is cut by later ones
      const chainSrcs = ctx.sources.slice(before);
      expect(chainSrcs.slice(0, 4).every((s) => s.stopAt === null)).toBe(true);
      // a new chain starting later restarts at "now"
      ctx.currentTime = 7;
      a.play('strike', { chain: 1 });
      expect(ctx.sources[ctx.sources.length - 1].startAt).toBe(7);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
