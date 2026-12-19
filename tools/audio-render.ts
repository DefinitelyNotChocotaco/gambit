/**
 * Renders every sound effect and the battle music to WAV for listening, and prints a QA table.
 *   npx tsx tools/audio-render.ts               → all SFX (chain sounds at position 1), chain demos, music
 *   npx tsx tools/audio-render.ts strike coin   → only these SFX (+ demos/music unless --sfx-only)
 *   --sr=48000      sample rate for SFX (default 44100)
 *   --sfx-only      skip demos and music
 * Output: tools/out/audio/*.wav
 *
 * Columns: dur (s) / budget, peak, rms, loud (max 50 ms RMS ≈ perceived loudness), hf (share of
 * energy above ~6 kHz; high = harsh), dc (mean), edge (|first|,|last| sample — should be ~0),
 * ms (render time). A row fails if any sample is NaN/Inf, |x|>1, it is silent, or over budget.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { CHAIN_SFX, MAX_CHAIN, SFX_BUDGET, SFX_NAMES, chainStepHz, renderSfx, type SfxName } from '../src/audio/sfx-defs';
import { MUSIC_SR, musicLoopSeconds, renderMusic } from '../src/audio/music';
import { analyze, estimatePitch, type SignalStats } from '../src/audio/synth';

const OUT = 'tools/out/audio';
const args = process.argv.slice(2);
const sr = Number(args.find((a) => a.startsWith('--sr='))?.split('=')[1] ?? 44100);
const sfxOnly = args.includes('--sfx-only');
const only = args.filter((a) => !a.startsWith('--'));

function writeWav(path: string, data: Float32Array, rate: number): void {
  const n = data.length;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const x = Number.isFinite(data[i]) ? data[i] : 0;
    b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x * 32767))), 44 + i * 2);
  }
  writeFileSync(path, b);
}

/** Mix clips into one buffer at given start times (seconds). */
function mixAt(rate: number, clips: { at: number; data: Float32Array; gain?: number }[], tail = 0.3): Float32Array {
  const end = Math.max(...clips.map((c) => c.at + c.data.length / rate)) + tail;
  const out = new Float32Array(Math.ceil(end * rate));
  for (const c of clips) {
    const o = Math.round(c.at * rate);
    const g = c.gain ?? 1;
    for (let i = 0; i < c.data.length && o + i < out.length; i++) out[o + i] += c.data[i] * g;
  }
  return out;
}

const f3 = (x: number): string => x.toFixed(3);
const pad = (s: string, n: number): string => s.padEnd(n);
const padl = (s: string, n: number): string => s.padStart(n);

interface Row {
  name: string;
  st: SignalStats;
  budget: number;
  ms: number;
  ok: boolean;
  why: string;
}

function check(name: string, data: Float32Array, rate: number, budget: number, ms: number): Row {
  const st = analyze(data, rate);
  const why: string[] = [];
  if (st.nan) why.push('NaN');
  if (st.over) why.push('>1');
  if (st.peak < 0.01) why.push('silent');
  if (st.seconds > budget + 1e-9) why.push('over budget');
  if (Math.abs(st.dc) > 0.01) why.push('dc');
  if (st.startAbs > 0.02 || st.endAbs > 0.02) why.push('edge click');
  return { name, st, budget, ms, ok: why.length === 0, why: why.join(',') };
}

function printRows(rows: Row[]): void {
  console.log(
    `${pad('sound', 20)}${padl('dur', 7)}${padl('budget', 8)}${padl('peak', 7)}${padl('rms', 7)}${padl('loud', 7)}${padl('hf', 7)}${padl('dc', 8)}${padl('edge', 13)}${padl('ms', 7)}  status`,
  );
  for (const r of rows) {
    const s = r.st;
    console.log(
      `${pad(r.name, 20)}${padl(s.seconds.toFixed(3), 7)}${padl(r.budget.toFixed(2), 8)}${padl(f3(s.peak), 7)}${padl(f3(s.rms), 7)}${padl(f3(s.loud), 7)}${padl(f3(s.hf), 7)}${padl(s.dc.toExponential(1), 8)}${padl(`${f3(s.startAbs)}/${f3(s.endAbs)}`, 13)}${padl(r.ms.toFixed(1), 7)}  ${r.ok ? 'ok' : `FAIL ${r.why}`}`,
    );
  }
}

mkdirSync(OUT, { recursive: true });
const names = (only.length ? SFX_NAMES.filter((n) => only.includes(n)) : SFX_NAMES) as SfxName[];
const rows: Row[] = [];
const rendered = new Map<string, Float32Array>();

for (const name of names) {
  const t0 = performance.now();
  const data = renderSfx(name, sr, 1);
  const ms = performance.now() - t0;
  rendered.set(name, data);
  writeWav(`${OUT}/${name}.wav`, data, sr);
  rows.push(check(name, data, sr, SFX_BUDGET[name], ms));
}
console.log(`\nSFX @ ${sr} Hz (chain sounds at position 1)`);
printRows(rows);

// every chain position of every chain sound
const chainRows: Row[] = [];
let pitchReport = '';
for (const name of names.filter((n) => CHAIN_SFX.has(n))) {
  const clips: { at: number; data: Float32Array }[] = [];
  const pitches: string[] = [];
  for (let p = 1; p <= MAX_CHAIN; p++) {
    const t0 = performance.now();
    const data = renderSfx(name, sr, p);
    const ms = performance.now() - t0;
    chainRows.push(check(`${name}#${p}`, data, sr, SFX_BUDGET[name], ms));
    clips.push({ at: (p - 1) * 0.075, data });
    if (name === 'strike') {
      const hz = estimatePitch(data, sr, Math.round(0.03 * sr), Math.round(0.05 * sr), 200, 3000);
      pitches.push(`${p}:${hz.toFixed(0)}/${chainStepHz(p - 1).toFixed(0)}`);
    }
  }
  if (pitches.length) pitchReport = `strike pitch est/expected Hz → ${pitches.join('  ')}`;
  writeWav(`${OUT}/chain-${name}.wav`, mixAt(sr, clips), sr);
}
if (chainRows.length) {
  console.log(`\nChain variants (positions 1..${MAX_CHAIN})`);
  printRows(chainRows);
  if (pitchReport) console.log(pitchReport);
}

const allRows = [...rows, ...chainRows];
let musicOk = true;

if (!sfxOnly && !only.length) {
  // a mixed 8-chain the way the game would fire it, then an overheated 11-chain + overheat hiss
  const seq: SfxName[] = ['strike', 'ignite', 'strike', 'freeze', 'shatter', 'channel', 'summon', 'strike'];
  const clips = seq.map((n, i) => ({ at: i * 0.065, data: renderSfx(n, sr, i + 1) }));
  clips.push({ at: seq.length * 0.065, data: renderSfx('combo', sr, 8) });
  const seq2: SfxName[] = ['strike', 'strike', 'ignite', 'strike', 'freeze', 'strike', 'shatter', 'strike', 'ignite', 'strike', 'shatter'];
  const base2 = 1.5;
  seq2.forEach((n, i) => clips.push({ at: base2 + i * 0.065, data: renderSfx(n, sr, i + 1) }));
  clips.push({ at: base2 + 8 * 0.065, data: renderSfx('overheat', sr) });
  clips.push({ at: base2 + seq2.length * 0.065 + 0.1, data: renderSfx('chainBreak', sr) });
  writeWav(`${OUT}/demo-chains.wav`, mixAt(sr, clips), sr);

  // a busy idle-battle moment: hits, coins, deaths under each other
  const busy: { at: number; data: Float32Array; gain?: number }[] = [];
  for (let k = 0; k < 10; k++) {
    busy.push({ at: k * 0.3, data: renderSfx('strike', sr, 1 + (k % 3)) });
    busy.push({ at: k * 0.3 + 0.08, data: renderSfx('enemyHit', sr) });
    busy.push({ at: k * 0.3 + 0.12, data: renderSfx('burnTick', sr) });
    if (k % 3 === 2) busy.push({ at: k * 0.3 + 0.15, data: renderSfx('enemyDie', sr) }, { at: k * 0.3 + 0.25, data: renderSfx('coin', sr) });
    if (k % 4 === 1) busy.push({ at: k * 0.3 + 0.2, data: renderSfx('familiarHit', sr) });
  }
  writeWav(`${OUT}/demo-busy.wav`, mixAt(sr, busy), sr);

  // music
  const t0 = performance.now();
  const base = renderMusic('battle', 'base', MUSIC_SR);
  const t1 = performance.now();
  const drive = renderMusic('battle', 'drive', MUSIC_SR);
  const t2 = performance.now();
  const both = new Float32Array(base.length);
  for (let i = 0; i < base.length; i++) both[i] = base[i] + drive[i];

  const secs = 20;
  const n20 = Math.min(base.length, secs * MUSIC_SR);
  writeWav(`${OUT}/music-base-20s.wav`, base.subarray(0, n20), MUSIC_SR);
  writeWav(`${OUT}/music-drive-20s.wav`, both.subarray(0, n20), MUSIC_SR);
  writeWav(`${OUT}/music-base-loop.wav`, base, MUSIC_SR);
  // loop seam check: last 4 s followed by first 4 s
  const k4 = 4 * MUSIC_SR;
  const seam = new Float32Array(2 * k4);
  seam.set(base.subarray(base.length - k4), 0);
  seam.set(base.subarray(0, k4), k4);
  writeWav(`${OUT}/music-seam.wav`, seam, MUSIC_SR);

  const mrows: Row[] = [];
  const loop = musicLoopSeconds();
  for (const [name, data, ms] of [
    ['music base', base, t1 - t0],
    ['music drive', drive, t2 - t1],
    ['music base+drive', both, 0],
  ] as const) {
    const st = analyze(data, MUSIC_SR);
    const why: string[] = [];
    if (st.nan) why.push('NaN');
    if (st.over) why.push('>1');
    if (st.peak < 0.01) why.push('silent');
    mrows.push({ name, st, budget: loop, ms, ok: why.length === 0, why: why.join(',') });
  }
  // seam discontinuity vs typical sample-to-sample step
  let maxStep = 0;
  for (let i = 1; i < base.length; i++) maxStep = Math.max(maxStep, Math.abs(base[i] - base[i - 1]));
  const seamStep = Math.abs(base[0] - base[base.length - 1]);
  console.log(`\nMusic @ ${MUSIC_SR} Hz, loop ${loop.toFixed(2)} s (${base.length} samples)`);
  printRows(mrows);
  console.log(`seam step ${seamStep.toFixed(4)} (max in-loop step ${maxStep.toFixed(4)})`);
  musicOk = mrows.every((r) => r.ok) && seamStep <= maxStep;
}

const bad = allRows.filter((r) => !r.ok);
console.log(`\n${allRows.length} sfx renders, ${bad.length} failing; music ${musicOk ? 'ok' : 'FAIL'}. WAVs in ${OUT}/`);
if (bad.length || !musicOk) process.exitCode = 1;
