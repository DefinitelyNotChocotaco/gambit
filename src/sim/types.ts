// Core types for the deterministic Gambit simulation. No DOM, no randomness outside sim/rng.

export type ConditionId = 'burning' | 'frozen' | 'shielded' | 'mana' | 'hp' | 'every';
export type ActionId = 'strike' | 'ignite' | 'freeze' | 'shatter' | 'channel' | 'summon';
export type LinkId = 'chain' | 'else' | 'loop';
export type MetaId = 'echo' | 'lean' | 'inherit';

/** Card ids as stored in saves and unlock lists, e.g. "a:strike", "c:mana", "l:loop", "m:echo". */
export type CardKey = `c:${ConditionId}` | `a:${ActionId}` | `l:${LinkId}` | `m:${MetaId}`;

export interface CondCard {
  id: ConditionId;
  /** Parameter: mana ≥ n%, hp < n%, every n ticks. Ignored for status conditions. */
  n: number;
}

export interface LinkCard {
  id: LinkId;
  /** Loop repeat count (1..3). Ignored for other links. */
  n: number;
}

export interface Rule {
  cond: CondCard | null; // null = always
  action: ActionId | null; // null = empty rule (skipped)
  link: LinkCard | null;
}

export interface Program {
  rules: Rule[]; // length = rule slots
  meta: MetaId | null;
}

export type EnemyKind = 'slime' | 'bat' | 'imp' | 'beetle' | 'golem' | 'warden';

export type FirewallId = 'fireproof' | 'frostproof' | 'chaincap' | 'warded' | 'noloop';

export interface HeroStats {
  damage: number; // base damage per action before card coefficients
  maxHp: number;
  maxMana: number;
  manaRegen: number; // per tick
}

export interface BattleSetup {
  stage: number;
  program: Program;
  hero: HeroStats;
  /** Defaults to a seed derived from the stage, so a stage always plays the same way. */
  seed?: number;
}

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  boss: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  /** 0 = top of the well, 1 = reached the hero. */
  y: number;
  /** Cosmetic horizontal position, -1..1. */
  x: number;
  speed: number;
  atk: number;
  burnTicks: number;
  burnDmg: number;
  frozenTicks: number;
  alive: boolean;
  gold: number;
  /** Rule that applied the current burn (for heatmap credit). */
  burnRule?: number;
}

export interface FamiliarState {
  id: number;
  ticksLeft: number;
  dmg: number;
  /** Rule that summoned it (for heatmap credit). */
  rule?: number;
}

export type BonusId = 'strike-burning' | 'shatter-frozen' | 'shatter-shield' | 'ignite-frozen';

export type BattleEvent =
  | { t: 'spawn'; id: number; kind: EnemyKind; boss: boolean; x: number }
  | {
      t: 'act';
      rule: number;
      action: ActionId;
      chainPos: number;
      target: number | null;
      /** Total multiplier applied (chain × bonus × inherit) for the floating text. */
      mult: number;
      bonus: BonusId | null;
      loop: boolean;
    }
  | { t: 'dmg'; target: number; amount: number; kind: 'hit' | 'burn' | 'familiar'; shielded: boolean; chainPos: number }
  | { t: 'status'; target: number; status: 'burn' | 'frozen'; on: boolean }
  | { t: 'shieldBreak'; target: number }
  | { t: 'shieldUp'; target: number }
  | { t: 'die'; target: number; gold: number; boss: boolean }
  | { t: 'heroHit'; amount: number; from: number }
  | { t: 'heal'; amount: number }
  | { t: 'manaGain'; amount: number }
  | { t: 'summon'; familiar: number }
  | { t: 'familiarHit'; familiar: number; target: number; amount: number }
  | { t: 'familiarGone'; familiar: number }
  | { t: 'chainBreak'; rule: number; reason: FailReason }
  | { t: 'overheat'; chainPos: number }
  | { t: 'firewall'; target: number; firewall: FirewallId }
  | { t: 'stageClear'; stage: number; gold: number }
  | { t: 'stageFail'; stage: number; reason: 'hero' | 'timeout' };

export type FailReason = 'cond' | 'mana' | 'used' | 'empty' | 'target' | 'cap';

export interface RuleStats {
  evals: number;
  fires: number;
  damage: number;
  condFalse: number;
  noMana: number;
  used: number;
  chainBreaks: number;
  /** Highest chain position this rule fired at. */
  maxChainPos: number;
}

export interface BattleStats {
  ticks: number;
  rules: RuleStats[];
  familiarDamage: number;
  burnDamage: number;
  totalDamage: number;
  damageTaken: number;
  idleTicks: number;
  /** Ticks where no rule could fire although an enemy was present. */
  stuckTicks: number;
  longestChain: number;
  kills: number;
  gold: number;
  enemiesReachedHero: number;
  manaStarvedTicks: number;
}

export type BattleResult = 'running' | 'clear' | 'fail';
