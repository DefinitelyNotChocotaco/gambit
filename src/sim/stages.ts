// Stage composition: which bugs come down the well, in what order, and gate-boss firewalls.
import { BALANCE } from './balance';
import { enemyAtk, enemyHp, killGold } from './formulas';
import { hashSeed, makeRng } from './rng';
import type { CardKey, EnemyKind, FirewallId } from './types';

export interface SpawnPlan {
  kind: EnemyKind;
  tick: number;
  x: number;
  boss: boolean;
  hp: number;
  shield: number;
  atk: number;
  speed: number;
  gold: number;
}

export function isBossStage(stage: number): boolean {
  return stage % BALANCE.enemy.bossEvery === 0;
}

export function firewallFor(stage: number): FirewallId | null {
  if (!isBossStage(stage)) return null;
  const order = BALANCE.firewalls.order;
  return order[(stage / BALANCE.enemy.bossEvery - 1) % order.length];
}

export const FIREWALL_INFO: Record<FirewallId, { name: string; text: string }> = {
  fireproof: { name: 'Fireproof', text: 'The Warden cannot be set Burning.' },
  frostproof: { name: 'Frostproof', text: 'The Warden cannot be Frozen.' },
  chaincap: { name: 'Chain Limit', text: 'Chains stop after 3 actions on this stage.' },
  warded: { name: 'Warded', text: 'The Warden raises a shield every 8 ticks. Shatter breaks it.' },
  noloop: { name: 'No Loops', text: 'Loop links do nothing on this stage.' },
};

function pick<T>(rng: () => number, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [it, w] of items) {
    r -= w;
    if (r <= 0) return it;
  }
  return items[items.length - 1][0];
}

const WEIGHTS: Record<Exclude<EnemyKind, 'warden'>, number> = { slime: 4, bat: 3, imp: 3, golem: 1.4, beetle: 2 };

function makeSpawn(kind: EnemyKind, stage: number, tick: number, x: number, boss: boolean): SpawnPlan {
  const k = BALANCE.kinds[kind];
  const hp = enemyHp(stage) * k.hp;
  let shield = hp * k.shield;
  if (boss && firewallFor(stage) === 'warded') shield = hp * BALANCE.firewalls.wardedShield;
  return {
    kind, tick, x, boss, hp, shield,
    atk: enemyAtk(stage) * k.atk,
    speed: k.speed,
    gold: killGold(stage) * k.gold,
  };
}

/** Deterministic spawn list for a stage. */
/** Cards a Firewall makes useless against its Warden (Chain Limit is about chain length, not a card). */
export function blockedCards(fw: FirewallId | null): CardKey[] {
  switch (fw) {
    case 'fireproof':
      return ['a:ignite', 'c:burning'];
    case 'frostproof':
      return ['a:freeze', 'c:frozen'];
    case 'noloop':
      return ['l:loop'];
    default:
      return [];
  }
}

export function stagePlan(stage: number): SpawnPlan[] {
  const E = BALANCE.enemy;
  const rng = makeRng(hashSeed('stage', stage));
  const pool = (Object.keys(WEIGHTS) as Exclude<EnemyKind, 'warden'>[])
    .filter((k) => stage >= BALANCE.kinds[k].from)
    .map((k) => [k, WEIGHTS[k]] as [EnemyKind, number]);
  const boss = isBossStage(stage);
  const count = boss ? 3 : E.earlyCount[stage - 1] ?? Math.min(E.countMax, E.countBase + Math.floor(stage / E.countPer));
  const plan: SpawnPlan[] = [];
  let tick = 1;
  for (let i = 0; i < count; i++) {
    const kind = pick(rng, pool);
    const x = Math.round((rng() * 1.6 - 0.8) * 100) / 100;
    plan.push(makeSpawn(kind, stage, tick, x, false));
    tick += kind === 'bat' ? E.spawnInterval - 1 : E.spawnInterval;
  }
  if (boss) plan.push(makeSpawn('warden', stage, tick + 4, 0, true));
  return plan;
}
