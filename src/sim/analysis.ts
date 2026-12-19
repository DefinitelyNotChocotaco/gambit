// Turns battle stats into the replay heatmap and plain-language "suggest a fix" hints.
import { BALANCE } from './balance';
import { Battle } from './battle';
import { ACTIONS, CONDITIONS } from './cards';
import { chainMult } from './formulas';
import { FIREWALL_INFO, firewallFor } from './stages';
import type { BattleResult, BattleStats, CardKey, FailReason, HeroStats, Program } from './types';

export type Heat = 'hot' | 'warm' | 'cool' | 'cold' | 'dead' | 'empty';

export interface RuleReport {
  index: number;
  fires: number;
  /** Share of all damage dealt, 0..1 (burn and drones credited to the rule that made them). */
  share: number;
  /** Fraction of ticks this rule fired on. */
  rate: number;
  heat: Heat;
  topFail: FailReason | null;
  breaks: number;
  maxChainPos: number;
}

export interface Hint {
  id: string;
  text: string;
  rule?: number;
  /** 0 = most important. */
  priority: number;
  /** Suggest loading the recommended build alongside this hint. */
  offerPreset?: boolean;
}

export interface Analysis {
  rules: RuleReport[];
  hints: Hint[];
  dps: number;
  ticks: number;
  longestChain: number;
  manaStarved: number; // 0..1 of active ticks
  stuck: number; // 0..1 of active ticks where nothing fired
}

function ruleName(p: Program, i: number): string {
  const r = p.rules[i];
  const a = r.action ? ACTIONS[r.action].name : 'empty';
  const c = r.cond ? `If ${CONDITIONS[r.cond.id].name}${CONDITIONS[r.cond.id].params ? ' ' + r.cond.n + (r.cond.id === 'every' ? '' : '%') : ''}` : 'Always';
  return `Rule ${i + 1} (${c} → ${a})`;
}

export function analyze(program: Program, stats: BattleStats, result: BattleResult, stage: number, unlocked: Set<CardKey>): Analysis {
  const total = Math.max(1e-9, stats.totalDamage);
  const active = Math.max(1, stats.ticks - stats.idleTicks);
  const rules: RuleReport[] = program.rules.map((r, i) => {
    const s = stats.rules[i] ?? { evals: 0, fires: 0, damage: 0, condFalse: 0, noMana: 0, used: 0, chainBreaks: 0, maxChainPos: 0 };
    const share = s.damage / total;
    const rate = s.fires / active;
    let heat: Heat;
    if (!r.action) heat = 'empty';
    else if (s.fires === 0) heat = 'dead';
    else if (share >= 0.35 || rate >= 0.6) heat = 'hot';
    else if (share >= 0.15 || rate >= 0.3) heat = 'warm';
    else if (share >= 0.04 || rate >= 0.08) heat = 'cool';
    else heat = 'cold';
    const fails: [FailReason, number][] = [
      ['cond', s.condFalse],
      ['mana', s.noMana],
      ['used', s.used],
    ];
    fails.sort((a, b) => b[1] - a[1]);
    return {
      index: i,
      fires: s.fires,
      share,
      rate,
      heat,
      topFail: fails[0][1] > 0 ? fails[0][0] : null,
      breaks: s.chainBreaks,
      maxChainPos: s.maxChainPos,
    };
  });

  const hints: Hint[] = [];
  const has = (k: CardKey) => unlocked.has(k);
  const actions = program.rules.map((r) => r.action);
  const filled = program.rules.filter((r) => r.action).length;
  const fw = firewallFor(stage);

  if (filled === 0) {
    hints.push({ id: 'empty', priority: 0, text: 'Your program is empty, so the hero just stands there. Add a Strike with no If.', offerPreset: true });
  }

  // Firewall-specific advice first: it is the reason a boss stage walls you.
  if (fw && result === 'fail') {
    const info = FIREWALL_INFO[fw];
    let fix = '';
    if (fw === 'frostproof') fix = has('a:channel') ? 'Swap to a burn build: Ignite → Strike → Channel.' : 'Swap to a burn build: Ignite chained into Strike.';
    if (fw === 'fireproof') fix = 'Swap to an ice build: Freeze → Shatter → Strike.';
    if (fw === 'chaincap') fix = 'Pack the best 3 actions first: Freeze → Shatter → Strike or Channel.';
    if (fw === 'warded') fix = 'Put "If Shielded → Shatter" at the top so the shield breaks every time it returns.';
    if (fw === 'noloop') fix = 'Replace Loop links with Chain links for this fight.';
    hints.push({ id: 'firewall', priority: 0, text: `Firewall: ${info.name}. ${info.text} ${fix}`, offerPreset: true });
  }

  rules.forEach((rr, i) => {
    const r = program.rules[i];
    if (!r.action || rr.heat !== 'dead') return;
    const name = ruleName(program, i);
    if (rr.topFail === 'cond' && r.cond) {
      if (r.cond.id === 'frozen' && !actions.slice(0, i).includes('freeze')) {
        hints.push({ id: `dead-frozen-${i}`, rule: i, priority: 1, text: `${name} was never used: nothing above it Freezes. Put Freeze with a Chain link right above it.` });
      } else if (r.cond.id === 'burning' && !actions.slice(0, i).includes('ignite')) {
        hints.push({ id: `dead-burning-${i}`, rule: i, priority: 1, text: `${name} was never used: nothing above it Ignites. Put Ignite with a Chain link right above it.` });
      } else if (r.cond.id === 'shielded') {
        hints.push({ id: `dead-shield-${i}`, rule: i, priority: 3, text: `${name} was never used: no shielded bugs here. It will matter against Shellbugs and Warded bosses.` });
      } else {
        hints.push({ id: `dead-cond-${i}`, rule: i, priority: 2, text: `${name} was never used: its If was never true when it was checked. Rules above it go first.` });
      }
    } else if (rr.topFail === 'used') {
      hints.push({ id: `dead-used-${i}`, rule: i, priority: 1, text: `${name} was never used: each action fires once per tick, and ${ACTIONS[r.action].name} already fired. Use a different action${has('l:loop') ? ', or a Loop link to repeat it' : ''}.` });
    } else if (rr.topFail === 'mana') {
      hints.push({ id: `dead-mana-${i}`, rule: i, priority: 1, text: `${name} was never used: never enough mana when it came up (${ACTIONS[r.action].cost} needed).` });
    } else if (rr.fires === 0 && rr.topFail === null && i > 0) {
      hints.push({ id: `dead-shadow-${i}`, rule: i, priority: 2, text: `${name} never got a turn: a rule above it always goes first and doesn't Chain into it.` });
    }
  });

  rules.forEach((rr, i) => {
    if (rr.breaks >= 3 && rr.breaks >= stats.ticks * 0.15) {
      const tip = has('l:else') ? 'link it with Else, or move it' : 'reorder so its If is true when the chain arrives';
      hints.push({ id: `break-${i}`, rule: i, priority: 2, text: `Your chain keeps breaking at rule ${i + 1} (${rr.breaks}×): its If is false or it can't pay when the chain reaches it. Try to ${tip}.` });
    }
  });

  const starved = stats.manaStarvedTicks / active;
  if (starved > 0.3) {
    if (has('a:channel') && !actions.includes('channel')) {
      hints.push({ id: 'mana', priority: 1, text: `Out of mana on ${Math.round(starved * 100)}% of turns. Put Channel at the end of your chain: it refills mana and costs nothing there.`, offerPreset: true });
    } else if (!has('a:channel')) {
      hints.push({ id: 'mana', priority: 2, text: `Out of mana on ${Math.round(starved * 100)}% of turns. Keep a free Strike at the bottom so empty turns still hit.` });
    }
  }

  const stuck = stats.stuckTicks / active;
  if (stuck > 0.2 && filled > 0) {
    hints.push({ id: 'stuck', priority: 1, text: `The hero did nothing on ${Math.round(stuck * 100)}% of turns. Add a fallback rule with no If at the bottom.` });
  }

  if (has('l:chain') && stats.longestChain <= 1 && filled > 0) {
    hints.push({ id: 'chain', priority: 1, text: `You never chained. Give a rule a Chain link: the next rule fires in the same tick for ×${chainMult(2, null)}, then ×${chainMult(3, null)}, ×${chainMult(4, null).toFixed(1)}…`, offerPreset: true });
  }

  if (result === 'fail' && stats.damageTaken > 0 && stats.enemiesReachedHero > 0) {
    const tip = has('a:freeze') && !actions.includes('freeze') ? ' Freeze holds a bug in place.' : ' More Armor helps you outlast them.';
    hints.push({ id: 'reached', priority: 3, text: `${stats.enemiesReachedHero} bug${stats.enemiesReachedHero === 1 ? '' : 's'} reached you.${tip}` });
  }

  if (program.meta === 'lean' && filled > 4) {
    hints.push({ id: 'lean', priority: 3, text: `Lean Code pays ×${BALANCE.meta.leanPerEmpty} per empty slot. You use ${filled} rules: can a shorter program do the same job?` });
  }

  if (result === 'clear' && hints.length === 0) {
    hints.push({ id: 'good', priority: 9, text: 'Clean run. Push deeper, or try to move your biggest hitter later in the chain for a bigger multiplier.' });
  }

  hints.sort((a, b) => a.priority - b.priority);
  return {
    rules,
    hints,
    dps: stats.totalDamage / Math.max(1, stats.ticks),
    ticks: stats.ticks,
    longestChain: stats.longestChain,
    manaStarved: starved,
    stuck,
  };
}

/** Best single-tick damage of a program (every hit, burn and familiar hit landing in one tick), measured on a
 *  fixed bench stage where bug HP never caps a hit and the hero cannot die. POWER and the compare chips use it,
 *  so a number on screen always means the same thing. Pure and deterministic. */
export function benchProgram(program: Program, hero: HeroStats): { best: number; avg: number } {
  const O = BALANCE.onboarding;
  const b = new Battle({ stage: O.benchStage, program, hero: { ...hero, maxHp: hero.maxHp * 1e6 } });
  let best = 0;
  let early = 0;
  let n = 0;
  for (let i = 0; i < O.benchTicks && b.result === 'running'; i++) {
    let sum = 0;
    for (const e of b.step()) if (e.t === 'dmg') sum += e.amount;
    if (sum > best) best = sum;
    if (i < O.powerTicks) {
      early += sum;
      n++;
    }
  }
  return { best, avg: n ? early / n : 0 };
}
