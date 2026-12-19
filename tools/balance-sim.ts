/**
 * Headless balance check. Two reports:
 *  1. Walls: for each preset and gear level, the first stage it fails.
 *  2. Journey: a "smart player" who plays short sessions with offline time between,
 *     buys gear greedily, always runs the best preset it has unlocked, and Ascends at a wall.
 *  npx tsx tools/balance-sim.ts [--days=4] [--session=12] [--gap=180] [--walls-only]
 */
import { BALANCE } from '../src/sim/balance';
import { Battle } from '../src/sim/battle';
import { gearCost, heroStats, insightFor, insightMult } from '../src/sim/formulas';
import { offlineRatePerMinute, offlineReward } from '../src/sim/offline';
import { PRESETS, presetFits, recommend } from '../src/sim/presets';
import { slotsFor, unlockedCards } from '../src/sim/progression';
import { resizeProgram } from '../src/sim/program';
import type { MetaId, Program } from '../src/sim/types';

const arg = (k: string, d: number) => Number(process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d);
const DAYS = arg('days', 4);
const SESSION_MIN = arg('session', 12);
const GAP_MIN = arg('gap', 180);
const SESSIONS_PER_DAY = arg('perday', 5);

function wall(program: Program, weapon: number, armor: number, insight = 0, from = 1): number {
  const hero = heroStats({ weapon, armor, insight });
  for (let s = from; s < 400; s++) {
    if (s % BALANCE.enemy.bossEvery === 0) continue; // bosses reported separately
    const b = new Battle({ stage: s, program, hero });
    b.runToEnd();
    if (b.result !== 'clear') return s;
  }
  return 400;
}

console.log('== Walls (first failing non-boss stage) by gear level (weapon=armor=L) ==');
const levels = [0, 10, 20, 30, 40, 60];
console.log('preset'.padEnd(15) + levels.map((l) => `L${l}`.padStart(6)).join(''));
for (const p of PRESETS) {
  const prog = resizeProgram(p.program, Math.max(3, p.program.rules.length));
  console.log(p.id.padEnd(15) + levels.map((l) => String(wall(prog, l, l)).padStart(6)).join(''));
}
console.log('\n== Gate bosses: lowest weapon level (armor = weapon) that clears, best eligible preset vs the stage before ==');
for (const boss of [10, 20, 30, 40, 50, 60, 70, 80]) {
  const unlocked = unlockedCards(boss);
  const slots = slotsFor(boss);
  const lv = (stage: number) => {
    for (let L = 0; L < 200; L++) {
      const hero = heroStats({ weapon: L, armor: L, insight: 0 });
      for (const p of PRESETS) {
        if (p.program.meta) continue;
        if (!presetFits(p, unlocked, new Set(), slots)) continue;
        const b = new Battle({ stage, program: resizeProgram(p.program, slots), hero });
        if (b.runToEnd() === 'clear') return `L${L} ${p.id}`;
      }
    }
    return 'never';
  };
  console.log(`boss ${boss}: ${lv(boss).padEnd(24)} stage ${boss - 1}: ${lv(boss - 1)}`);
}
if (process.argv.includes('--walls-only')) process.exit(0);

// ───────────────────────── journey ─────────────────────────
interface S {
  t: number; // seconds of wall-clock time
  active: number; // seconds actually playing
  stage: number;
  maxRun: number;
  maxEver: number;
  gold: number;
  weapon: number;
  armor: number;
  insight: number;
  metas: MetaId[];
  ascends: number;
  program: Program;
  failsHere: number;
  wallStage: number;
}
const s: S = { t: 0, active: 0, stage: 1, maxRun: 1, maxEver: 1, gold: 0, weapon: 0, armor: 0, insight: 0, metas: [], ascends: 0, program: PRESETS[0].program, failsHere: 0, wallStage: 0 };
const milestones = new Map<string, number>();
const fmt = (sec: number) => {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `d${d + 1} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};
const mark = (k: string) => {
  if (!milestones.has(k)) {
    milestones.set(k, s.t);
    console.log(`${fmt(s.t)}  active ${(s.active / 60).toFixed(0).padStart(4)}m  ${k.padEnd(28)} stage ${s.stage} W${s.weapon} A${s.armor} I${s.insight} ${s.program === null ? '' : ''}`);
  }
};
let lastPick = '';
function repick() {
  const unlocked = unlockedCards(s.maxEver);
  const slots = slotsFor(s.maxEver);
  const meta = s.metas.length ? s.metas[s.metas.length - 1] : null;
  const hero = heroStats({ weapon: s.weapon, armor: s.armor, insight: s.insight });
  const stuck = s.failsHere >= 2;
  const best = recommend(unlocked, new Set(s.metas), slots, hero, stuck ? s.wallStage : s.stage, meta, stuck);
  s.program = best.program;
  if (best.id !== lastPick) {
    lastPick = best.id;
    mark(`build → ${best.id}`);
  }
}
function buy() {
  for (;;) {
    const cw = gearCost('weapon', s.weapon);
    const ca = gearCost('armor', s.armor);
    const pickW = cw <= ca * 1.25;
    const cost = pickW ? cw : ca;
    if (cost > s.gold) break;
    s.gold -= cost;
    if (pickW) s.weapon++;
    else s.armor++;
  }
}
let lastRepickStage = 0;
const minuteLog: string[] = [];
function playFor(seconds: number) {
  const end = s.active + seconds;
  while (s.active < end) {
    if (Math.abs(s.stage - lastRepickStage) >= 4 || (s.failsHere >= 2 && s.failsHere % 2 === 0)) {
      repick();
      lastRepickStage = s.stage;
    }
    const hero = heroStats({ weapon: s.weapon, armor: s.armor, insight: s.insight });
    const b = new Battle({ stage: s.stage, program: s.program, hero });
    b.runToEnd();
    const dt = b.tick * BALANCE.tickSeconds + 1.2;
    s.active += dt;
    s.t += dt;
    s.gold += b.stats.gold;
    if (b.result === 'clear') {
      s.stage++;
      if (s.stage > s.wallStage) s.failsHere = 0;
      if (s.stage > s.maxRun) {
        // Log each milestone when this run first reaches it.
        const prev = s.maxRun;
        s.maxRun = s.stage;
        for (const m of [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150]) if (prev < m && s.maxRun >= m) mark(`reach ${m}${s.ascends ? ` (asc ${s.ascends})` : ''}`);
      }
      if (s.stage > s.maxEver) s.maxEver = s.stage;
    } else {
      if (s.stage === s.wallStage) s.failsHere++;
      else {
        s.wallStage = s.stage;
        s.failsHere = 1;
      }
      s.stage = Math.max(1, s.stage - 1);
      if (s.failsHere === 6) mark(`wall @${s.wallStage} (run ${s.ascends})`);
    }
    buy();
    if (s.t < 9 * 3600 + 40 * 60 && Math.floor((s.active - dt) / 60) !== Math.floor(s.active / 60)) minuteLog.push(`m${Math.floor(s.active / 60)}:s${s.stage}`);
    // Ascend when walled past the threshold and the reward is worth it.
    const gain = insightFor(s.maxRun);
    if (s.failsHere >= 6 && s.maxRun >= BALANCE.prestige.ascendAt && insightMult(s.insight + gain) / insightMult(s.insight) > 1.6) {
      s.insight += gain;
      s.ascends++;
      const owned = new Set(s.metas);
      const drafts = BALANCE.prestige.draftMilestones.filter((m) => s.maxEver >= m).length;
      const order: MetaId[] = ['echo', 'lean', 'inherit'];
      while (s.metas.length < Math.min(drafts, 3)) s.metas.push(order.find((m) => !owned.has(m) && !s.metas.includes(m))!);
      mark(`ASCEND #${s.ascends} +${gain} insight (x${insightMult(s.insight).toFixed(1)})`);
      s.stage = 1;
      s.maxRun = 1;
      s.weapon = 0;
      s.armor = 0;
      s.gold = 0;
      s.failsHere = 0;
      s.wallStage = 0;
      lastRepickStage = -99;
    }
  }
}

console.log(`\n== Journey: ${SESSIONS_PER_DAY} sessions/day of ${SESSION_MIN} min, ${GAP_MIN} min apart, ${DAYS} days ==`);
const daySeconds = 86400;
for (let d = 0; d < DAYS; d++) {
  for (let k = 0; k < SESSIONS_PER_DAY; k++) {
    s.t = d * daySeconds + (9 * 3600) + k * GAP_MIN * 60;
    const before = s.t;
    playFor(SESSION_MIN * 60);
    // offline until next session
    const hero = heroStats({ weapon: s.weapon, armor: s.armor, insight: s.insight });
    const { rate } = offlineRatePerMinute(Math.max(1, s.maxRun - 1), s.program, hero);
    const next = k < SESSIONS_PER_DAY - 1 ? GAP_MIN * 60 : daySeconds - (s.t - d * daySeconds) + 9 * 3600;
    const r = offlineReward(rate, Math.max(0, next - (s.t - before)) * 1000);
    s.gold += r.gold;
    buy();
  }
  if (d === 0) console.log('first session by minute: ' + minuteLog.join(' '));
  console.log(`-- end of day ${d + 1}: stage ${s.stage} best-run ${s.maxRun} best-ever ${s.maxEver} W${s.weapon} A${s.armor} insight ${s.insight} metas [${s.metas}] build ${lastPick}`);
}
