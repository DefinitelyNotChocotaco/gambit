// Every tunable number in Gambit lives here. Tuned with `npm run balance`.
import type { ActionId, EnemyKind, FirewallId } from './types';

export const BALANCE = {
  /** Real-time seconds per simulation tick at 1× speed. */
  tickSeconds: 0.6,
  /** A stage that lasts longer than this many ticks fails (stops infinite freeze-locks). */
  stageTimeLimit: 110,
  maxChainSafety: 24,

  hero: {
    baseDamage: 10,
    baseHp: 100,
    baseMana: 100,
    manaRegen: 8,
  },

  chain: {
    base: 1.5, // ×1.5 per chain position
    overheatAt: 8, // positions past this give overheatStep instead
    overheatStep: 1.1,
    echoExponent: 1.1, // Echo meta: chain exponent (k-1)^1.1
  },

  actions: {
    strike: { cost: 0, coef: 1.0 },
    ignite: { cost: 10, coef: 0.4, burnCoef: 0.3, burnTicks: 6 },
    freeze: { cost: 8, coef: 0.25, frozenTicks: 4, bossFrozenTicks: 2 },
    shatter: { cost: 12, coef: 1.0 },
    // endsChain 1: nothing runs after Channel in the same turn. Channel can never be looped (that would be free mana).
    channel: { cost: 0, coef: 0, mana: 30, healPct: 0.04, endsChain: 0 },
    summon: { cost: 30, coef: 0, familiarCoef: 0.8, familiarTicks: 6, maxFamiliars: 2 },
  } satisfies Record<ActionId, { cost: number; coef: number } & Record<string, number>>,

  bonus: {
    strikeBurning: 1.4,
    shatterFrozen: 3,
    igniteFrozen: 2,
    shieldedTaken: 0.25, // damage while a shield is up is ×0.25 and hits the shield
    inheritShare: 0.5, // Inheritance: next action gets 1 + (bonus-1)×0.5
  },

  loop: { extraCost: 8 }, // each loop repeat costs the action's cost + this

  meta: {
    leanPerEmpty: 1.35,
    leanAgainst: 6, // Lean Code counts empty slots against this fixed number
  },

  enemy: {
    hpBase: 26,
    hpGrowth: 1.135,
    atkBase: 7,
    atkGrowth: 1.075,
    goldBase: 2,
    goldGrowth: 1.055,
    clearBonusKills: 3, // stage clear pays this many base kills
    spawnInterval: 3,
    /** When the field is clear, the next bug comes at once instead of on its timer (1 = on). */
    rushWhenClear: 1,
    countBase: 5,
    /** Bugs on stages 1, 2, … before countBase takes over: the first clear lands in ~7 s. */
    earlyCount: [3, 4] as readonly number[],
    countPer: 8, // +1 enemy every N stages
    countMax: 10,
    bossEvery: 10,
  },

  kinds: {
    slime: { hp: 1.0, speed: 0.045, atk: 1.0, gold: 1.0, shield: 0, from: 1 },
    bat: { hp: 0.6, speed: 0.08, atk: 0.7, gold: 1.0, shield: 0, from: 4 },
    imp: { hp: 1.25, speed: 0.055, atk: 1.3, gold: 1.3, shield: 0, from: 9 },
    golem: { hp: 2.6, speed: 0.03, atk: 2.0, gold: 2.5, shield: 0, from: 18 },
    beetle: { hp: 1.0, speed: 0.04, atk: 1.0, gold: 1.6, shield: 0.8, from: 23 },
    warden: { hp: 6, speed: 0.024, atk: 2.5, gold: 12, shield: 0, from: 10 },
  } satisfies Record<EnemyKind, { hp: number; speed: number; atk: number; gold: number; shield: number; from: number }>,

  firewalls: {
    // Stage 10 blocks ice, so the first gate boss is solved by the fire chain the player built by hand.
    order: ['frostproof', 'fireproof', 'chaincap', 'warded', 'noloop'] as FirewallId[],
    chainCap: 3,
    wardedShield: 0.5, // shield as a fraction of boss HP, regenerates
    wardedEvery: 8, // ticks between shield regenerations
  },

  gear: {
    weapon: { costBase: 50, costGrowth: 1.09, effect: 1.075 }, // damage ×1.075 per level
    armor: { costBase: 50, costGrowth: 1.09, effect: 1.08 }, // max HP ×1.08 per level
  },

  prestige: {
    ascendAt: 50,
    insightDivisor: 20,
    insightPower: 3,
    insightScale: 1.5,
    insightPerPoint: 0.08, // damage ×(1 + 0.08 × insight)
    draftMilestones: [50, 75, 100, 125, 150],
  },

  /** First-session pacing. Read by the store and UI only; the battle sim never sees these. */
  onboarding: {
    unlockGapClears: 1, // stage clears between two unlock deliveries
    lessonGapClears: 1, // stage clears between two lessons (the first beats chain with no gap)
    lessonParkClears: 2, // an untouched hands-on lesson parks as a chip after this many clears
    observeTicks: 3, // ticks the player watches before a rule is called out as never firing
    editSlowMo: 0.25, // battle speed while editing inside a lesson
    editIdleSeconds: 10, // back to full speed if the player stops touching things
    // "Think moments" (hero down, a gate boss that blocks your rules) pause the battle and wait for a tap,
    // but only for a player who touched the game in the last few minutes: idle play never stalls.
    holdIdleSeconds: 180,
    payoffSlowMo: 0.5, // battle speed right after a lesson's Run …
    payoffTicks: 4, // … for this many ticks
    autoOfferSeconds: 6, // "Do it for me" appears after this long on one step
    challengeGold: 50, // the order challenge pays enough for the first Weapon level
    manaNeed: 0.3, // mana-starved share of ticks that triggers the Channel lesson
    manaNeedMinTicks: 20,
    channelFallbackStage: 15,
    awayMinutes: 10,
    wellTabStage: 20,
    benchStage: 19, // POWER and compare chips measure here, where bug HP never caps a hit
    benchTicks: 30,
    // POWER is the average damage per tick over about one early fight, so a burst that runs dry on mana
    // (Cold Snap: 70 a tick for 7 ticks, then 2.5) never outranks a build that sustains it (Snap Charge, 48 every tick).
    powerTicks: 12,
  },

  offline: {
    share: 0.6,
    capHours: 12,
    minMinutes: 1,
    /** Away for less than this: pay with a toast instead of the full modal. */
    quietMinutes: 5,
  },
} as const;

export type GearId = keyof typeof BALANCE.gear;
