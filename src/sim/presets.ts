// Named starter builds. They teach by example: each one is the "next insight" after the last.
// `recommend` picks the strongest one the player can actually run right now.
import { BALANCE } from './balance';
import { Battle } from './battle';
import { C, L, P, R, cardsUsed, resizeProgram } from './program';
import type { CardKey, HeroStats, MetaId, Program } from './types';

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  program: Program;
}

export const PRESETS: Preset[] = [
  {
    id: 'first-light',
    name: 'First Light',
    blurb: 'Just hit things. Everyone starts here.',
    program: P([R(null, 'strike')]),
  },
  {
    id: 'ember',
    name: 'Ember',
    blurb: `Set bugs alight, then strike burning ones for ×${BALANCE.bonus.strikeBurning}.`,
    program: P([R('burning', 'strike'), R(null, 'ignite')]),
  },
  {
    id: 'kindling',
    name: 'Kindling',
    blurb: `Ignite chains into Strike: ×${BALANCE.chain.base} for the chain, ×${BALANCE.bonus.strikeBurning} on a burning bug.`,
    program: P([R(null, 'ignite', 'chain'), R(null, 'strike')]),
  },
  {
    id: 'cold-snap',
    name: 'Cold Snap',
    blurb: `Freeze, Shatter for ×${BALANCE.bonus.shatterFrozen}, then Strike. Your first 3-chain.`,
    program: P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'strike')]),
  },
  {
    id: 'overclock',
    name: 'Overclock',
    blurb: 'Channel at the end of a chain is free mana. Combo every tick.',
    program: P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'strike', 'chain'), R(null, 'channel')]),
  },
  {
    id: 'wildfire',
    name: 'Wildfire',
    blurb: 'No ice needed: Ignite, Strike the burning bug, Channel. Beats Frostproof.',
    program: P([R(null, 'ignite', 'chain'), R(null, 'strike', 'chain'), R(null, 'channel')]),
  },
  {
    id: 'snap-charge',
    name: 'Snap Charge',
    blurb: 'Freeze, Shatter, Channel: a 3-step chain that fits under a Chain Limit.',
    program: P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'channel')]),
  },
  {
    id: 'drone-charge',
    name: 'Drone Charge',
    blurb: 'Channel chains into Summon: the drone keeps the late-chain bonus. Only when mana is 50%+.',
    program: P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'channel', 'chain'), R(C('mana', 50), 'summon')]),
  },
  {
    id: 'twin-drones',
    name: 'Twin Drones',
    blurb: 'Loop the Summon: two drones at once whenever mana is 75%+.',
    program: P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'channel', 'chain'), R(C('mana', 75), 'summon', L('loop', 1))]),
  },
  {
    id: 'thermal-shock',
    name: 'Thermal Shock',
    blurb: 'Shatter, then Ignite late in the chain so the burn keeps the bonus.',
    program: P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'ignite', 'chain'), R(null, 'strike', 'chain'), R(null, 'channel')]),
  },
  {
    id: 'drone-line',
    name: 'Drone Line',
    blurb: `Summon late in the chain: the drone keeps that multiplier for ${BALANCE.actions.summon.familiarTicks} ticks.`,
    program: P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'ignite', 'chain'), R(C('mana', 50), 'summon', 'chain'), R(null, 'strike', 'chain'), R(null, 'channel')]),
  },
  {
    id: 'shellcracker',
    name: 'Shellcracker',
    blurb: 'Shatter shields first, then run the freeze combo.',
    program: P([R('shielded', 'shatter', 'chain'), R(null, 'freeze', 'chain'), R('frozen', 'ignite', 'chain'), R(null, 'strike', 'chain'), R(null, 'channel')]),
  },
  {
    id: 'echo-chamber',
    name: 'Echo Chamber',
    blurb: 'Loop the last Strike so the chain runs long. Best with Echo.',
    program: P(
      [R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'ignite', 'chain'), R(C('mana', 50), 'summon', 'chain'), R(null, 'strike', L('loop', 2)), R(null, 'channel')],
      'echo',
    ),
  },
  {
    id: 'minimalist',
    name: 'Minimalist',
    blurb: 'Three rules and Lean Code: the empty slots are the damage.',
    program: P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'strike', 'chain'), R(null, 'channel')], 'lean'),
  },
  {
    id: 'heirloom',
    name: 'Heirloom',
    blurb: 'Inheritance: the ×3 from Shatter flows into everything after it.',
    program: P([R(null, 'freeze', 'chain'), R('frozen', 'shatter', 'chain'), R(null, 'strike', 'chain'), R(null, 'ignite', 'chain'), R(C('mana', 50), 'summon', 'chain'), R(null, 'channel')], 'inherit'),
  },
];

export function presetFits(p: Preset, unlocked: Set<CardKey>, metas: Set<MetaId>, slots: number): boolean {
  if (p.program.rules.length > slots) return false;
  return cardsUsed(p.program).every((k) => (k.startsWith('m:') ? metas.has(k.slice(2) as MetaId) : unlocked.has(k)));
}

/** A rough strength score: how far the build pushes from `stage`, and how fast it clears.
 *  With `focus`, score only that one stage (used when the player is stuck at a wall). */
export function scoreProgram(program: Program, hero: HeroStats, stage: number, focus = false): number {
  if (focus) {
    const b = new Battle({ stage, program, hero });
    b.runToEnd();
    if (b.result === 'clear') return 100 + 100 / Math.max(10, b.tick);
    return (b.stats.kills / b.totalEnemies) * 10 + b.stats.totalDamage / Math.max(1, b.stats.totalDamage + b.enemies.reduce((s, e) => s + e.hp + e.shield, 0));
  }
  let score = 0;
  for (let s = Math.max(1, stage - 1); s <= stage + 12; s++) {
    const b = new Battle({ stage: s, program, hero });
    b.runToEnd();
    if (b.result !== 'clear') {
      score += (b.stats.kills / b.totalEnemies) * 0.9;
      break;
    }
    score += 1 + 30 / Math.max(10, b.tick);
  }
  return score;
}

/** Best preset the player can run now, padded to their slot count. */
export function recommend(
  unlocked: Set<CardKey>,
  metas: Set<MetaId>,
  slots: number,
  hero: HeroStats,
  stage: number,
  equippedMeta: MetaId | null,
  focus = false,
): Preset {
  let best = PRESETS[0];
  let bestScore = -1;
  for (const p of PRESETS) {
    if (!presetFits(p, unlocked, metas, slots)) continue;
    // Meta presets only count if that meta is what the player has equipped or owns.
    const prog = resizeProgram(p.program, slots);
    if (!p.program.meta && equippedMeta && metas.has(equippedMeta)) prog.meta = equippedMeta;
    const sc = scoreProgram(prog, hero, stage, focus);
    if (sc > bestScore) {
      bestScore = sc;
      best = { ...p, program: prog };
    }
  }
  return best;
}
