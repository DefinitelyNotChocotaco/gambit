// Card catalogue: names, rules text and parameter options. Pure data for UI and sim.
import { BALANCE } from './balance';
import { chainMult } from './formulas';

const X = (n: number) => `×${Math.round(n * 100) / 100}`;
import type { ActionId, CardKey, ConditionId, LinkId, MetaId } from './types';

export interface CardInfo {
  key: CardKey;
  kind: 'cond' | 'action' | 'link' | 'meta';
  id: string;
  name: string;
  /** One short line, shown under the card in the picker. */
  short: string;
  /** Full rules text for the card detail. */
  text: string;
  icon: string; // sprite id
  params?: number[]; // allowed parameter values
  paramLabel?: (n: number) => string;
  cost?: number;
}

const A = BALANCE.actions;

export const CONDITIONS: Record<ConditionId, CardInfo> = {
  burning: {
    key: 'c:burning', kind: 'cond', id: 'burning', name: 'Burning', icon: 'c_burning',
    short: 'Target is burning',
    text: 'True when the front enemy is Burning.',
  },
  frozen: {
    key: 'c:frozen', kind: 'cond', id: 'frozen', name: 'Frozen', icon: 'c_frozen',
    short: 'Target is frozen',
    text: 'True when the front enemy is Frozen.',
  },
  shielded: {
    key: 'c:shielded', kind: 'cond', id: 'shielded', name: 'Shielded', icon: 'c_shielded',
    short: 'Target has a shield',
    text: `True when the front enemy has a shield up. Shields cut damage to ${X(BALANCE.bonus.shieldedTaken)} until broken.`,
  },
  mana: {
    key: 'c:mana', kind: 'cond', id: 'mana', name: 'Mana ≥', icon: 'c_mana',
    short: 'Mana at least n%',
    text: 'True when your mana is at least the chosen percentage.',
    params: [25, 50, 75, 100], paramLabel: (n) => `${n}%`,
  },
  hp: {
    key: 'c:hp', kind: 'cond', id: 'hp', name: 'HP <', icon: 'c_hp',
    short: 'HP below n%',
    text: 'True when your HP is below the chosen percentage.',
    params: [30, 50, 70], paramLabel: (n) => `${n}%`,
  },
  every: {
    key: 'c:every', kind: 'cond', id: 'every', name: 'Every N', icon: 'c_every',
    short: 'Every Nth tick',
    text: 'True on every Nth tick of the fight.',
    params: [2, 3, 4], paramLabel: (n) => `×${n}`,
  },
};

export const ACTIONS: Record<ActionId, CardInfo> = {
  strike: {
    key: 'a:strike', kind: 'action', id: 'strike', name: 'Strike', icon: 'a_strike', cost: A.strike.cost,
    short: '1× damage, free',
    text: `Hit the front enemy for 1× damage. Costs no mana. ${X(BALANCE.bonus.strikeBurning)} against a Burning enemy.`,
  },
  ignite: {
    key: 'a:ignite', kind: 'action', id: 'ignite', name: 'Ignite', icon: 'a_ignite', cost: A.ignite.cost,
    short: 'Sets target Burning',
    text: `${A.ignite.coef}× damage and sets the enemy Burning (${A.ignite.burnCoef}× per tick for ${A.ignite.burnTicks} ticks). On a Frozen enemy: thaws it for ${X(BALANCE.bonus.igniteFrozen)} steam damage.`,
  },
  freeze: {
    key: 'a:freeze', kind: 'action', id: 'freeze', name: 'Freeze', icon: 'a_freeze', cost: A.freeze.cost,
    short: 'Stops the target',
    text: `0.25× damage and Freezes the enemy for ${A.freeze.frozenTicks} ticks: it can't move or attack. Puts out Burning.`,
  },
  shatter: {
    key: 'a:shatter', kind: 'action', id: 'shatter', name: 'Shatter', icon: 'a_shatter', cost: A.shatter.cost,
    short: `${X(BALANCE.bonus.shatterFrozen)} on Frozen`,
    text: `1× damage. ${X(BALANCE.bonus.shatterFrozen)} against a Frozen enemy (ends the freeze). Breaks any shield outright.`,
  },
  channel: {
    key: 'a:channel', kind: 'action', id: 'channel', name: 'Channel', icon: 'a_channel', cost: A.channel.cost,
    short: A.channel.endsChain ? `+${A.channel.mana} mana, ends chain` : `+${A.channel.mana} mana`,
    text: `Gain ${A.channel.mana} mana and heal ${A.channel.healPct * 100}% HP.${A.channel.endsChain ? ' Ends the chain.' : ' Chain into a Summon to spend it.'}`,
  },
  summon: {
    key: 'a:summon', kind: 'action', id: 'summon', name: 'Summon', icon: 'a_summon', cost: A.summon.cost,
    short: 'Drone attacks 6 ticks',
    text: `Summon a drone that hits for ${A.summon.familiarCoef}× every tick for ${A.summon.familiarTicks} ticks. Its damage keeps the chain bonus it was summoned with. Max ${A.summon.maxFamiliars}.`,
  },
};

export const LINKS: Record<LinkId, CardInfo> = {
  chain: {
    key: 'l:chain', kind: 'link', id: 'chain', name: 'Chain', icon: 'l_chain',
    short: 'Also fire the next rule',
    text: `After this rule fires, try the rule below in the same tick. Each step in a chain deals ${X(BALANCE.chain.base)} more. If the next rule can't fire, the chain breaks.`,
  },
  else: {
    key: 'l:else', kind: 'link', id: 'else', name: 'Else', icon: 'l_else',
    short: 'If this fails, do the next',
    text: 'If this rule\'s If is false, fire the rule below instead, ignoring its If. Keeps chains alive.',
  },
  loop: {
    key: 'l:loop', kind: 'link', id: 'loop', name: 'Loop', icon: 'l_loop',
    short: 'Repeat this action',
    text: `Repeat this rule's action up to n more times in the same chain. Each repeat costs +${BALANCE.loop.extraCost} mana.`,
    params: [1, 2, 3], paramLabel: (n) => `×${n}`,
  },
};

export const METAS: Record<MetaId, CardInfo> = {
  echo: {
    key: 'm:echo', kind: 'meta', id: 'echo', name: 'Echo', icon: 'm_echo',
    short: 'Long chains hit harder',
    text: `The chain bonus grows faster. An 8-chain's last hit goes from ×${Math.round(chainMult(8, null))} to ×${Math.round(chainMult(8, 'echo'))}.`,
  },
  lean: {
    key: 'm:lean', kind: 'meta', id: 'lean', name: 'Lean Code', icon: 'm_lean',
    short: `${X(BALANCE.meta.leanPerEmpty)} per empty slot`,
    text: `All damage ×${BALANCE.meta.leanPerEmpty} for each empty rule, counted against ${BALANCE.meta.leanAgainst} slots. Fewer rules, more power.`,
  },
  inherit: {
    key: 'm:inherit', kind: 'meta', id: 'inherit', name: 'Inheritance', icon: 'm_inherit',
    short: 'Bonuses carry forward',
    text: `After a status bonus (like Shatter on Frozen), the next action in the chain inherits ${Math.round(BALANCE.bonus.inheritShare * 100)}% of that bonus.`,
  },
};

export function cardInfo(key: CardKey): CardInfo {
  const [k, id] = key.split(':') as [string, string];
  if (k === 'c') return CONDITIONS[id as ConditionId];
  if (k === 'a') return ACTIONS[id as ActionId];
  if (k === 'l') return LINKS[id as LinkId];
  return METAS[id as MetaId];
}

export const ALL_CARDS: CardKey[] = [
  ...Object.values(CONDITIONS).map((c) => c.key),
  ...Object.values(ACTIONS).map((c) => c.key),
  ...Object.values(LINKS).map((c) => c.key),
  ...Object.values(METAS).map((c) => c.key),
];
