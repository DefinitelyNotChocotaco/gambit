// What unlocks when. Cards and slots unlock by the deepest stage ever reached (kept through Ascend).
import { BALANCE } from './balance';
import type { CardKey } from './types';

export interface Unlock {
  stage: number;
  cards?: CardKey[];
  slots?: number;
  ascend?: boolean;
  title: string;
  text: string;
}

export const START_CARDS: CardKey[] = ['a:strike'];
export const START_SLOTS = 3;
export const MAX_SLOTS = 6;

export const UNLOCKS: Unlock[] = [
  // Ignite raises the question ("why does rule 2 never fire?") that Chain answers, so they arrive together.
  { stage: 2, cards: ['a:ignite', 'l:chain'], title: 'Ignite & Chain', text: `Ignite sets bugs Burning. Chain fires the next rule in the same tick, ×${BALANCE.chain.base} harder each step.` },
  { stage: 6, cards: ['a:freeze', 'c:frozen', 'a:shatter', 'c:burning'], title: 'Freeze & Shatter', text: `Freeze stops a bug. Shatter hits Frozen bugs ×${BALANCE.bonus.shatterFrozen}. IF cards make a rule wait for the right moment.` },
  { stage: 12, cards: ['a:channel'], title: 'Channel', text: 'Refill mana so your combos keep firing.' },
  { stage: 16, slots: 4, title: 'Rule slot 4', text: 'One more rule. Slots are the scarce resource: spend them well.' },
  // Mid-game: something new every 2-3 stages. Summon and Loop are build upgrades (each taught by a lesson);
  // Shellbugs, HP <, Else and Every N are counters for specific situations (a one-line tip when they arrive).
  { stage: 18, slots: 5, cards: ['a:summon', 'c:mana'], title: 'Summon', text: 'Rule slot 5 and a drone that keeps the chain bonus it was born with. Mana ≥ tells it when you can afford one.' },
  { stage: 21, cards: ['l:loop'], title: 'Loop', text: 'Do the same action again, right away, in the same chain.' },
  { stage: 23, cards: ['c:shielded'], title: 'Shellbugs', text: `Shielded bugs take ×${BALANCE.bonus.shieldedTaken} damage. Shatter breaks shields.` },
  { stage: 25, cards: ['c:hp'], title: 'HP <', text: 'A rule for emergencies: runs only when your hero is hurt.' },
  { stage: 28, cards: ['l:else'], title: 'Else', text: 'If a rule can’t run, run the one below instead. Chains that never break.' },
  { stage: 32, cards: ['c:every'], title: 'Every N', text: 'Run a rule on a beat: every 2nd, 3rd or 4th turn.' },
  { stage: BALANCE.prestige.ascendAt, slots: 6, ascend: true, title: 'Ascend', text: `Clear stage ${BALANCE.prestige.ascendAt} to open Ascend: reset the well for permanent Insight and a meta-rule.` },
];

export function unlockedCards(maxStage: number): Set<CardKey> {
  const s = new Set<CardKey>(START_CARDS);
  for (const u of UNLOCKS) if (maxStage >= u.stage) u.cards?.forEach((c) => s.add(c));
  return s;
}

export function slotsFor(maxStage: number): number {
  let n = START_SLOTS;
  for (const u of UNLOCKS) if (maxStage >= u.stage && u.slots) n = Math.max(n, u.slots);
  return n;
}

export function nextUnlock(maxStage: number): Unlock | null {
  return UNLOCKS.find((u) => u.stage > maxStage) ?? null;
}

/** Unlocks crossed when the deepest stage goes from `from` to `to`. */
export function unlocksBetween(from: number, to: number): Unlock[] {
  return UNLOCKS.filter((u) => u.stage > from && u.stage <= to);
}
