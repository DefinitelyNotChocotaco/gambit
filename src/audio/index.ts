/**
 * WebAudio playback for Gambit. All sounds are synthesised in code (sfx-defs.ts, music.ts),
 * rendered once into AudioBuffers and cached.
 *
 * Graph:  source → voice gain → [panner] → sfx bus ─┐
 *         music base / drive → layer gains → track ──┴→ music bus → master → soft limiter → out
 *
 * Mobile notes: one AudioContext, created lazily inside `unlock()` (call it from the first
 * pointerdown). SFX are capped at 10 voices (oldest dropped); the same non-chain sound retriggered
 * within 35 ms is ignored. SFX and music are rendered in the background in ≤5 ms slices during
 * idle time (requestIdleCallback, timer fallback), so nothing blocks a frame; a sound requested
 * before its pre-warm finished is rendered on the spot. The context is suspended while the page is
 * hidden or the game is muted, so an idle game costs no audio CPU in the background.
 *
 * Chains: play the chain sounds with `{ chain: n }`. Notes of one chain fired in the same frame
 * are automatically staggered ~65 ms apart so they read as a rising arpeggio; if the game
 * already spaces them out, they play when called.
 */
import { CHAIN_SFX, MAX_CHAIN, SFX_NAMES, isSfxName, renderSfx, sfxJob, type SfxName } from './sfx-defs';
import { MUSIC_SR, musicJob, musicLoopSeconds, type MusicLayer, type MusicTrack } from './music';

export type { SfxName } from './sfx-defs';

export interface PlayOpts {
  /** 1-based position in a rule chain (1..12) — pitches chain sounds up the pentatonic scale. */
  chain?: number;
  /** Per-play gain multiplier, 0..1 (values up to 2 allowed). */
  volume?: number;
  /** Playback-rate multiplier (1 = as designed). */
  pitch?: number;
  /** Stereo position -1..1. */
  pan?: number;
}

export interface GameAudio {
  /** Call from the first pointerdown; creates/resumes the context. Never rejects. */
  unlock(): Promise<void>;
  /** No-op (never throws) before unlock or when muted. */
  play(name: SfxName, opts?: PlayOpts): void;
  /** Seamless loop; safe to call repeatedly. */
  startMusic(track: 'battle'): void;
  stopMusic(): void;
  /** 1 = gate-boss stage: crossfades in the drive layer (drums + octave bass) over ~1 s. */
  setMusicIntensity(level: 0 | 1): void;
  /** 0..1 each. */
  setVolumes(v: { master?: number; sfx?: number; music?: number }): void;
  setMuted(muted: boolean): void;
  isUnlocked(): boolean;
}

// ---------------------------------------------------------------------------------------------
// tuning

const MAX_VOICES = 10;
const RETRIGGER_S = 0.035;
/**
 * Spacing between notes of one chain when they are played in the same frame. Exported so the
 * renderer can pace chain VFX to the arpeggio if it wants to.
 */
export const CHAIN_NOTE_GAP_S = 0.065;
const CHAIN_GAP_S = CHAIN_NOTE_GAP_S;
/** Max main-thread time per background slice (ms). */
const SLICE_MS = 5;
const MUSIC_FADE_IN_S = 1.2;
const MUSIC_FADE_OUT_S = 0.4;
const INTENSITY_FADE_S = 1.0;

/** Random playback-rate spread for frequent, non-melodic sounds (avoids machine-gun repetition). */
const JITTER: Partial<Record<SfxName, number>> = {
  enemyHit: 0.05,
  familiarHit: 0.04,
  burnTick: 0.1,
  uiTap: 0.03,
  heroHurt: 0.03,
  enemyDie: 0.025,
};

/** Rendering order for background pre-warming: the most frequent sounds first. */
const PREWARM_FIRST: readonly SfxName[] = ['uiTap', 'uiPlace', 'strike', 'enemyHit', 'enemyDie', 'coin', 'familiarHit', 'burnTick', 'heroHurt'];

const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
const num = (x: unknown, fallback: number): number => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);

// ---------------------------------------------------------------------------------------------
// state

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  startAt: number;
  endAt: number;
}

interface MusicNodes {
  track: GainNode;
  base: AudioBufferSourceNode;
  driveGain: GainNode;
  drive: AudioBufferSourceNode | null;
  startTime: number;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let unlocked = false;
let unlockStarted = false;
let muted = false;
let hidden = false;
const vol = { master: 0.9, sfx: 0.8, music: 0.5 };

const sfxCache = new Map<string, AudioBuffer>();
const lastPlay = new Map<SfxName, number>();
const voices: Voice[] = [];
let chainCursor = 0;

let wantMusic = false;
let intensity: 0 | 1 = 0;
const musicBufs: Partial<Record<MusicLayer, AudioBuffer>> = {};
const musicJobsStarted = new Set<MusicLayer>();
let musicNodes: MusicNodes | null = null;

// ---------------------------------------------------------------------------------------------
// time-sliced background work

type Task = () => boolean; // returns true when finished
/** Lower runs first. */
const PRIO = { musicNow: 0, driveNow: 1, sfx: 2, background: 3 } as const;
const tasks: { run: Task; prio: number; tag?: string }[] = [];
let pumping = false;

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

interface IdleDeadlineLike {
  didTimeout: boolean;
  timeRemaining(): number;
}
type IdleFn = (cb: (d: IdleDeadlineLike) => void, opts?: { timeout: number }) => number;

/** Prefer idle time between frames; fall back to a paced timer (≤ ~40% main-thread duty). */
function schedulePump(): void {
  const ric = (globalThis as unknown as { requestIdleCallback?: IdleFn }).requestIdleCallback;
  if (typeof ric === 'function') ric((d) => pump(d.didTimeout ? 3 : Math.min(SLICE_MS, d.timeRemaining() - 1)), { timeout: 120 });
  else setTimeout(() => pump(4), 6);
}

function pump(budgetMs: number = SLICE_MS): void {
  const t0 = now();
  let first = true;
  try {
    while (tasks.length && (first || now() - t0 < budgetMs)) {
      first = false; // always make progress, even with a tiny idle budget
      let done = true;
      try {
        done = tasks[0].run();
      } catch {
        done = true; // a failing task must never wedge the queue
      }
      if (done) tasks.shift();
    }
  } finally {
    if (tasks.length) schedulePump();
    else pumping = false;
  }
}

function enqueue(run: Task, prio: number, tag?: string): void {
  let i = tasks.length;
  while (i > 0 && tasks[i - 1].prio > prio) i--;
  tasks.splice(i, 0, { run, prio, tag });
  if (!pumping) {
    pumping = true;
    schedulePump();
  }
}

// ---------------------------------------------------------------------------------------------
// sfx buffers

function sfxKey(name: SfxName, pos: number): string {
  return CHAIN_SFX.has(name) ? `${name}#${Math.max(1, pos)}` : name;
}

function storeSfx(key: string, data: Float32Array): AudioBuffer | null {
  if (!ctx) return null;
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.getChannelData(0).set(data);
  sfxCache.set(key, buf);
  return buf;
}

/** Cached buffer, rendered synchronously on a miss (pre-warming makes misses rare). */
function getSfxBuffer(name: SfxName, pos: number): AudioBuffer | null {
  if (!ctx) return null;
  const key = sfxKey(name, pos);
  return sfxCache.get(key) ?? storeSfx(key, renderSfx(name, ctx.sampleRate, Math.max(1, pos)));
}

function prewarmSfx(): void {
  const order: [SfxName, number][] = [];
  const seen = new Set<string>();
  const push = (n: SfxName, pos: number): void => {
    const k = sfxKey(n, pos);
    if (!seen.has(k)) {
      seen.add(k);
      order.push([n, pos]);
    }
  };
  for (const n of PREWARM_FIRST) push(n, CHAIN_SFX.has(n) ? 1 : 0);
  for (let p = 1; p <= 5; p++) for (const n of SFX_NAMES) if (CHAIN_SFX.has(n)) push(n, p);
  for (const n of SFX_NAMES) if (!CHAIN_SFX.has(n)) push(n, 0);
  for (let p = 6; p <= MAX_CHAIN; p++) for (const n of SFX_NAMES) if (CHAIN_SFX.has(n)) push(n, p);
  let i = 0;
  let job: Generator<void, Float32Array, void> | null = null;
  let jobKey = '';
  enqueue(() => {
    if (!ctx) return true;
    if (!job) {
      while (i < order.length && sfxCache.has(sfxKey(order[i][0], order[i][1]))) i++;
      if (i >= order.length) return true;
      const [n, p] = order[i++];
      jobKey = sfxKey(n, p);
      job = sfxJob(n, ctx.sampleRate, Math.max(1, p));
    }
    const r = job.next(); // one voice per step: big sounds never block a frame
    if (r.done) {
      if (!sfxCache.has(jobKey)) storeSfx(jobKey, r.value);
      job = null;
    }
    return false;
  }, PRIO.sfx);
}

// ---------------------------------------------------------------------------------------------
// voices

/** Drops finished voices in place (no allocation on the hot path). */
function pruneVoices(t: number): void {
  let w = 0;
  for (let r = 0; r < voices.length; r++) if (voices[r].endAt > t) voices[w++] = voices[r];
  voices.length = w;
}

/**
 * Enforces the voice cap at time `at` (when the new voice will start): voices that will still be
 * sounding then are counted, and the oldest of them is faded out at that moment. Counting at
 * `at` rather than now keeps a long chain scheduled in one frame from cutting its own first notes.
 */
function makeRoom(at: number): void {
  for (;;) {
    let count = 0;
    let oldest: Voice | null = null;
    for (const v of voices) {
      if (v.endAt <= at) continue;
      count++;
      if (!oldest || v.startAt < oldest.startAt) oldest = v;
    }
    if (count < MAX_VOICES || !oldest) return;
    voices.splice(voices.indexOf(oldest), 1);
    try {
      const g = oldest.gain.gain;
      g.cancelScheduledValues(at);
      g.setValueAtTime(g.value, at);
      g.setTargetAtTime(0, at, 0.004);
      oldest.src.stop(at + 0.025);
    } catch {
      /* already stopped */
    }
  }
}

function play(name: SfxName, opts?: PlayOpts): void {
  try {
    if (!ctx || !unlocked || muted || hidden || !sfxBus || ctx.state !== 'running') return;
    if (!isSfxName(name)) return;
    const t = ctx.currentTime;
    const chainable = CHAIN_SFX.has(name) && opts?.chain !== undefined && opts.chain !== null;
    const pos = chainable ? clamp(Math.round(num(opts?.chain, 1)), 1, MAX_CHAIN) : 0;

    if (!chainable) {
      const last = lastPlay.get(name);
      if (last !== undefined && t - last < RETRIGGER_S && t >= last) return;
    }
    lastPlay.set(name, t);

    const buf = getSfxBuffer(name, pos);
    if (!buf) return;

    let when = t;
    if (chainable) {
      // continue the arpeggio of the chain that is still being scheduled (a 12-chain spans ~0.8 s)
      if (pos > 1 && chainCursor > t && chainCursor - t < CHAIN_GAP_S * (MAX_CHAIN + 1)) when = chainCursor;
      chainCursor = when + CHAIN_GAP_S;
    }

    pruneVoices(t);
    makeRoom(when);

    const jitter = JITTER[name];
    const rate = clamp(num(opts?.pitch, 1) * (jitter ? 1 + (Math.random() * 2 - 1) * jitter : 1), 0.25, 4);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = clamp(num(opts?.volume, 1), 0, 2);
    src.connect(gain);

    const pan = clamp(num(opts?.pan, 0), -1, 1);
    let panner: StereoPannerNode | null = null;
    if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(sfxBus);
    } else gain.connect(sfxBus);

    const voice: Voice = { src, gain, startAt: when, endAt: when + buf.duration / rate + 0.05 };
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
        panner?.disconnect();
      } catch {
        /* ignore */
      }
      const i = voices.indexOf(voice);
      if (i >= 0) voices.splice(i, 1);
    };
    src.start(when);
    voices.push(voice);
  } catch {
    /* audio must never break the game */
  }
}

// ---------------------------------------------------------------------------------------------
// music

function ensureMusicJob(layer: MusicLayer, urgent: boolean): void {
  if (musicBufs[layer]) return;
  const prio = layer === 'base' ? PRIO.musicNow : urgent ? PRIO.driveNow : PRIO.background;
  const tag = `music:${layer}`;
  if (musicJobsStarted.has(layer)) {
    // already queued: just raise its priority if needed
    const i = tasks.findIndex((t) => t.tag === tag);
    if (i >= 0 && tasks[i].prio > prio) {
      const [entry] = tasks.splice(i, 1);
      enqueue(entry.run, prio, tag);
    }
    return;
  }
  musicJobsStarted.add(layer);
  const track: MusicTrack = 'battle';
  const job = musicJob(track, layer, MUSIC_SR);
  enqueue(() => {
    let r: IteratorResult<void, Float32Array<ArrayBuffer>>;
    try {
      r = job.next();
    } catch {
      musicJobsStarted.delete(layer); // allow a later retry
      return true;
    }
    if (!r.done) return false;
    if (ctx) {
      const data = r.value;
      const buf = ctx.createBuffer(1, data.length, MUSIC_SR);
      buf.getChannelData(0).set(data);
      musicBufs[layer] = buf;
      onMusicBufferReady(layer);
    }
    return true;
  }, prio, tag);
}

function onMusicBufferReady(layer: MusicLayer): void {
  if (!wantMusic) return;
  if (layer === 'base' && !musicNodes) beginMusic();
  else if (layer === 'drive' && musicNodes && !musicNodes.drive) startDrive(musicNodes);
}

function beginMusic(): void {
  if (!ctx || !musicBus || !musicBufs.base || musicNodes) return;
  const t0 = ctx.currentTime + 0.06;
  const track = ctx.createGain();
  track.gain.setValueAtTime(0, ctx.currentTime);
  track.gain.setValueAtTime(0, t0);
  track.gain.linearRampToValueAtTime(1, t0 + MUSIC_FADE_IN_S);
  track.connect(musicBus);

  const base = ctx.createBufferSource();
  base.buffer = musicBufs.base;
  base.loop = true;
  base.connect(track);
  base.start(t0);

  const driveGain = ctx.createGain();
  driveGain.gain.value = intensity;
  driveGain.connect(track);

  musicNodes = { track, base, driveGain, drive: null, startTime: t0 };
  if (musicBufs.drive) startDrive(musicNodes);
  else ensureMusicJob('drive', intensity === 1);
}

function startDrive(m: MusicNodes): void {
  if (!ctx || !musicBufs.drive || m.drive) return;
  const src = ctx.createBufferSource();
  src.buffer = musicBufs.drive;
  src.loop = true;
  src.connect(m.driveGain);
  const loop = musicLoopSeconds();
  const when = Math.max(ctx.currentTime + 0.03, m.startTime);
  const offset = ((((when - m.startTime) % loop) + loop) % loop) * (musicBufs.drive.duration / loop);
  src.start(when, offset);
  m.drive = src;
}

function startMusic(track: 'battle'): void {
  try {
    if (track !== 'battle') return;
    wantMusic = true;
    if (!ctx || !unlocked) return;
    if (musicNodes) return;
    if (musicBufs.base) beginMusic();
    else ensureMusicJob('base', true);
  } catch {
    /* ignore */
  }
}

function stopMusic(): void {
  try {
    wantMusic = false;
    const m = musicNodes;
    musicNodes = null;
    if (!m || !ctx) return;
    const t = ctx.currentTime;
    const g = m.track.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + MUSIC_FADE_OUT_S);
    m.base.stop(t + MUSIC_FADE_OUT_S + 0.05);
    m.drive?.stop(t + MUSIC_FADE_OUT_S + 0.05);
    setTimeout(() => {
      try {
        m.track.disconnect();
      } catch {
        /* ignore */
      }
    }, (MUSIC_FADE_OUT_S + 0.2) * 1000);
  } catch {
    /* ignore */
  }
}

function setMusicIntensity(level: 0 | 1): void {
  try {
    intensity = level ? 1 : 0;
    if (!ctx) return;
    if (intensity === 1 && wantMusic) ensureMusicJob('drive', true);
    const m = musicNodes;
    if (!m) return;
    const t = ctx.currentTime;
    const g = m.driveGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(intensity, t + INTENSITY_FADE_S);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------------------------
// context / volumes

function applyVolumes(ramp = 0.03): void {
  if (!ctx || !master || !sfxBus || !musicBus) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(muted ? 0 : vol.master, t, ramp);
  sfxBus.gain.setTargetAtTime(vol.sfx, t, ramp);
  musicBus.gain.setTargetAtTime(vol.music, t, ramp);
}

function buildGraph(c: AudioContext): void {
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 6;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  limiter.connect(c.destination);

  master = c.createGain();
  master.gain.value = muted ? 0 : vol.master;
  master.connect(limiter);
  sfxBus = c.createGain();
  sfxBus.gain.value = vol.sfx;
  sfxBus.connect(master);
  musicBus = c.createGain();
  musicBus.gain.value = vol.music;
  musicBus.connect(master);
}

/** Suspend when hidden or muted (saves battery), resume otherwise. */
function syncRunning(): void {
  if (!ctx) return;
  const shouldRun = !hidden && !muted;
  try {
    if (shouldRun && ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    else if (!shouldRun && ctx.state === 'running') {
      setTimeout(() => {
        if (ctx && (hidden || muted) && ctx.state === 'running') void ctx.suspend().catch(() => undefined);
      }, 120);
    }
  } catch {
    /* ignore */
  }
}

function onFirstRun(): void {
  if (unlocked) return;
  unlocked = true;
  if (wantMusic) startMusic('battle');
  prewarmSfx();
  // render the gate-boss layer in the background too, after the common sounds
  enqueue(() => {
    if (wantMusic) ensureMusicJob('drive', false);
    return true;
  }, PRIO.background);
}

async function unlock(): Promise<void> {
  try {
    if (typeof window === 'undefined') return;
    if (!ctx) {
      const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor({ latencyHint: 'interactive' });
      buildGraph(ctx);
      const c = ctx;
      c.onstatechange = () => {
        if (c.state === 'running') onFirstRun();
      };
      if (typeof document !== 'undefined' && !unlockStarted) {
        hidden = document.visibilityState === 'hidden';
        document.addEventListener('visibilitychange', () => {
          hidden = document.visibilityState === 'hidden';
          syncRunning();
        });
      }
      unlockStarted = true;
    }
    const c = ctx;
    if (unlocked && (c.state === 'running' || muted || hidden)) return; // nothing to do on later taps
    // a 1-sample silent blip unlocks iOS/WebView output inside the gesture
    try {
      const b = c.createBuffer(1, 1, c.sampleRate);
      const s = c.createBufferSource();
      s.buffer = b;
      s.connect(c.destination);
      s.start(0);
    } catch {
      /* ignore */
    }
    if (c.state !== 'running') {
      await Promise.race([c.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 400))]);
    }
    if ((c.state as AudioContextState) === 'running') onFirstRun();
    if (muted) syncRunning();
  } catch {
    /* never reject */
  }
}

function setVolumes(v: { master?: number; sfx?: number; music?: number }): void {
  try {
    if (v.master !== undefined) vol.master = clamp(num(v.master, vol.master), 0, 1);
    if (v.sfx !== undefined) vol.sfx = clamp(num(v.sfx, vol.sfx), 0, 1);
    if (v.music !== undefined) vol.music = clamp(num(v.music, vol.music), 0, 1);
    applyVolumes();
  } catch {
    /* ignore */
  }
}

function setMuted(m: boolean): void {
  try {
    muted = !!m;
    applyVolumes(0.02);
    syncRunning();
  } catch {
    /* ignore */
  }
}

export const audio: GameAudio = {
  unlock,
  play,
  startMusic,
  stopMusic,
  setMusicIntensity,
  setVolumes,
  setMuted,
  isUnlocked: () => unlocked,
};
