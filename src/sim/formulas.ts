// Progression math: enemy scaling, gold, gear, hero stats, prestige.
import { BALANCE, type GearId } from './balance';
import type { HeroStats, MetaId, Program } from './types';

const E = BALANCE.enemy;

export function enemyHp(stage: number): number {
  return E.hpBase * Math.pow(E.hpGrowth, stage - 1);
}

export function enemyAtk(stage: number): number {
  return E.atkBase * Math.pow(E.atkGrowth, stage - 1);
}

export function killGold(stage: number): number {
  return E.goldBase * Math.pow(E.goldGrowth, stage - 1);
}

export function clearBonus(stage: number): number {
  return killGold(stage) * E.clearBonusKills;
}

export function gearCost(gear: GearId, level: number): number {
  const g = BALANCE.gear[gear];
  return Math.ceil(g.costBase * Math.pow(g.costGrowth, level));
}

export function gearEffect(gear: GearId, level: number): number {
  return Math.pow(BALANCE.gear[gear].effect, level);
}

export function insightMult(insight: number): number {
  return 1 + BALANCE.prestige.insightPerPoint * insight;
}

/** Insight earned by ascending after reaching `stage` this run. */
export function insightFor(stage: number): number {
  const p = BALANCE.prestige;
  if (stage < p.ascendAt) return 0;
  return Math.floor(p.insightScale * Math.pow(stage / p.insightDivisor, p.insightPower));
}

export interface Loadout {
  weapon: number;
  armor: number;
  insight: number;
}

export function heroStats(l: Loadout): HeroStats {
  const h = BALANCE.hero;
  return {
    damage: h.baseDamage * gearEffect('weapon', l.weapon) * insightMult(l.insight),
    maxHp: h.baseHp * gearEffect('armor', l.armor),
    maxMana: h.baseMana,
    manaRegen: h.manaRegen,
  };
}

export function filledRules(p: Program): number {
  return p.rules.filter((r) => r.action !== null).length;
}

/** Lean Code multiplier for a program (1 when Lean Code isn't equipped). */
export function leanMult(p: Program): number {
  if (p.meta !== 'lean') return 1;
  const empty = Math.max(0, BALANCE.meta.leanAgainst - filledRules(p));
  return Math.pow(BALANCE.meta.leanPerEmpty, empty);
}

/** Chain multiplier for the k-th action (1-based) in a tick's chain. */
export function chainMult(k: number, meta: MetaId | null): number {
  const c = BALANCE.chain;
  const capped = Math.min(k, c.overheatAt);
  const exp = meta === 'echo' ? Math.pow(capped - 1, c.echoExponent) : capped - 1;
  let m = Math.pow(c.base, exp);
  if (k > c.overheatAt) m *= Math.pow(c.overheatStep, k - c.overheatAt);
  return m;
}

/** Stages per multiplier at the design gap, for UI ("worth ~N stages"). */
export function stagesFor(mult: number): number {
  return Math.log(mult) / Math.log(BALANCE.enemy.hpGrowth / BALANCE.gear.weapon.effect ** (Math.log(BALANCE.enemy.goldGrowth) / Math.log(BALANCE.gear.weapon.costGrowth)));
}
