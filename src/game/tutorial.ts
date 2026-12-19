// First-session lessons (see docs/tutorial-plan.md, revision 2: a visible gain inside 30 s, compounding by minute 2).
// A lesson is either a one-line tip or a hands-on edit of the real program. Everything a lesson shows (its two
// lines, the control it points at, the ghost cards that glow) is derived from the current state: draft, live
// program, open picker and tab. So a lesson can never fall out of step with the screen, whatever the player taps.
import {
  ACTIONS,
  BALANCE,
  CONDITIONS,
  FIREWALL_INFO,
  LINKS,
  C,
  L,
  P,
  R,
  type ActionId,
  type CardKey,
  type CondCard,
  type FirewallId,
  type LinkCard,
  type Program,
} from '../sim';

export type LessonId =
  | 'watch'
  | 'second'
  | 'chain'
  | 'gear'
  | 'combo3'
  | 'firewall'
  | 'heatmap'
  | 'channel'
  | 'slot4'
  | 'summon'
  | 'loop'
  | 'shell'
  | 'hp'
  | 'else'
  | 'every'
  | 'away'
  | 'ascend';

/** UI that starts hidden and appears when it is first useful. */
export type RevealId =
  | 'row2'
  | 'run'
  | 'link'
  | 'power'
  | 'tabs'
  | 'gear'
  | 'row3'
  | 'if'
  | 'pickerEmpty'
  | 'counter'
  | 'arrows'
  | 'trash'
  | 'revert'
  | 'speed'
  | 'locked'
  | 'codePaste'
  | 'heatmap'
  | 'stats'
  | 'suggest'
  | 'manaTile'
  | 'gearExtras'
  | 'well';

export type Slot = 'cond' | 'action' | 'link';
export type Phase = 'edit' | 'observe' | 'payoff';

export interface Lesson {
  id: LessonId;
  /** Hands-on: the player edits the program (slow motion, spotlight, ghost cards, "Do it for me"). */
  hands: boolean;
  /** Program the ghost cards lead to. */
  target?: Program;
  /** Revealed when the lesson starts, and when it ends (done, skipped or parked). */
  onStart: RevealId[];
  onEnd: RevealId[];
  /** Text of the chip a parked lesson collapses to. */
  chip: string;
  /** Finishing it completes the core tutorial. */
  completes?: boolean;
  /** Part of the opening run of beats: starts straight away, no gap after the previous lesson. */
  opening?: boolean;
}


export const LESSONS: Record<LessonId, Lesson> = {
  watch: { id: 'watch', hands: false, onStart: [], onEnd: [], chip: '' },
  second: {
    id: 'second',
    hands: true,
    target: P([R(null, 'strike'), R(null, 'ignite')]),
    onStart: ['row2'],
    onEnd: ['run'],
    chip: 'New card: Ignite',
    opening: true,
  },
  chain: {
    id: 'chain',
    hands: true,
    target: P([R(null, 'strike', 'chain'), R(null, 'ignite')]),
    onStart: ['link', 'run'],
    onEnd: ['power'],
    chip: 'Fix rule 2',
    opening: true,
  },
  gear: { id: 'gear', hands: false, onStart: ['tabs', 'gear'], onEnd: [], chip: 'Spend your gold', opening: true },
  combo3: {
    id: 'combo3',
    hands: true,
    // Keeps rule 1, swaps rule 2 for Freeze and adds rule 3 (see lessonTarget: built from the player's own rule 1).
    target: P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter')]),
    onStart: ['row3', 'if', 'pickerEmpty', 'counter'],
    onEnd: ['arrows', 'trash', 'revert', 'speed', 'locked', 'codePaste'],
    chip: 'New: Freeze + Shatter',
    completes: true,
  },
  firewall: { id: 'firewall', hands: false, onStart: [], onEnd: [], chip: 'Gate boss' },
  heatmap: { id: 'heatmap', hands: false, onStart: ['tabs', 'heatmap', 'stats', 'suggest'], onEnd: [], chip: 'Why did it fail?' },
  // Channel only helps last in a chain, so it is taught when rule slot 4 gives it room: keep rules 1-3, add Channel.
  channel: { id: 'channel', hands: true, target: P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter', 'chain'), R(null, 'channel')]), onStart: ['manaTile'], onEnd: [], chip: 'Out of mana' },
  slot4: { id: 'slot4', hands: true, target: P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter', 'chain'), R(null, 'channel')]), onStart: [], onEnd: [], chip: 'Rule slot 4' },
  away: { id: 'away', hands: false, onStart: ['gearExtras'], onEnd: [], chip: '' },
  // Mid-game (stage 18+): Summon and Loop each add to the build; the other four are counters, so a one-line tip.
  summon: {
    id: 'summon',
    hands: true,
    target: P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter', 'chain'), R(null, 'channel', 'chain'), R(C('mana', 50), 'summon')]),
    onStart: [],
    onEnd: [],
    chip: 'New: Summon',
  },
  loop: {
    id: 'loop',
    hands: true,
    target: P([R(null, 'strike', 'chain'), R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter', 'chain'), R(null, 'channel', 'chain'), R(C('mana', 75), 'summon', L('loop', 1))]),
    onStart: [],
    onEnd: [],
    chip: 'New: Loop',
  },
  shell: { id: 'shell', hands: false, onStart: [], onEnd: [], chip: 'Shellbugs' },
  hp: { id: 'hp', hands: false, onStart: [], onEnd: [], chip: 'New: HP <' },
  else: { id: 'else', hands: false, onStart: [], onEnd: [], chip: 'New: Else' },
  every: { id: 'every', hands: false, onStart: [], onEnd: [], chip: 'New: Every N' },
  ascend: { id: 'ascend', hands: false, onStart: ['tabs', 'well'], onEnd: [], chip: 'Ascend is open' },
};

export const ALL_REVEALS: RevealId[] = [
  'row2', 'run', 'link', 'power', 'tabs', 'gear', 'row3', 'if', 'pickerEmpty', 'counter', 'arrows', 'trash',
  'revert', 'speed', 'locked', 'codePaste', 'heatmap', 'stats', 'suggest', 'manaTile', 'gearExtras', 'well',
];

/** Where a replayed lesson starts from (it plays out in the draft only). */
export const REPLAY_FROM: Partial<Record<LessonId, Program>> = {
  second: P([R(null, 'strike')]),
  chain: LESSONS.second.target,
  combo3: LESSONS.chain.target,
  channel: LESSONS.combo3.target,
  slot4: LESSONS.combo3.target,
  summon: LESSONS.slot4.target,
  loop: LESSONS.summon.target,
};

/**
 * What a hands-on lesson builds, from the program it started on (`basis`): what the player has stays.
 * The new cards go into the new row, and only the slots that must change are highlighted.
 */
export function lessonTarget(id: LessonId, basis: Program | null | undefined): Program | undefined {
  const fixed = LESSONS[id].target;
  if (!basis) return fixed;
  const chain = { id: 'chain', n: 0 } as const;
  if (id === 'combo3') {
    const r0 = basis.rules[0];
    const first = r0?.action && r0.action !== 'freeze' && r0.action !== 'shatter' ? r0 : R(null, 'strike');
    return P([{ ...first, link: { ...chain } }, R(null, 'freeze', 'chain'), R(C('frozen'), 'shatter')], basis.meta);
  }
  if (id === 'summon') {
    // Keep the build, let Channel chain on, and put the drone after it (where the chain bonus is biggest).
    const filled = basis.rules.filter((r) => r.action).slice(0, 4);
    if (filled.length >= 3 && !filled.some((r) => r.action === 'summon'))
      return P([...filled.map((r) => ({ ...r, link: { ...chain } })), R(C('mana', 50), 'summon')], basis.meta);
    return fixed;
  }
  if (id === 'loop') {
    // Same build; the Summon rule loops once (two drones) and waits for a fuller tank.
    const i = basis.rules.findIndex((r) => r.action === 'summon');
    if (i < 0) return fixed;
    const q = P(basis.rules.map((r) => ({ ...r })), basis.meta);
    q.rules[i] = { ...q.rules[i], cond: C('mana', 75), link: L('loop', 1) };
    return q;
  }
  if (id === 'slot4' || id === 'channel') {
    const top = basis.rules.slice(0, 3);
    if (top.length === 3 && top.every((r) => r.action && r.action !== 'channel')) return P([...top.map((r) => ({ ...r, link: { ...chain } })), R(null, 'channel')], basis.meta);
  }
  return fixed;
}

/** Hands-on lessons a player can replay from How to play. */
export const REPLAYABLE: LessonId[] = ['second', 'chain', 'combo3', 'slot4', 'summon', 'loop'];

export interface TutorialState {
  done: LessonId[];
  active: LessonId | null;
  phase: Phase;
  queue: LessonId[];
  /** Lessons the player set aside ("Later", or untouched for a while). Shown as chips; a tap resumes one. */
  parked: LessonId[];
  /** Core tutorial finished (first 3-chain). */
  complete: boolean;
  /** Skipped, or an old save: everything revealed, no hands-on lessons. Short tips still show once. */
  graduated: boolean;
  /** stagesCleared when the active lesson started. */
  since: number;
  /** The player has touched the active lesson. */
  engaged: boolean;
  /** The program the active lesson started from: its target is built on it (see lessonTarget). */
  basis?: Program | null;
  /** stagesCleared when the last lesson ended / the last unlock was delivered (pacing gaps). */
  lastEnd: number;
  lastDelivery: number;
  /** The active lesson was resumed because Strike alone hit a wall. */
  wall: boolean;
}

export function freshTutorial(): TutorialState {
  return {
    done: [],
    active: 'watch',
    phase: 'edit',
    queue: [],
    parked: [],
    complete: false,
    graduated: false,
    since: 0,
    engaged: false,
    lastEnd: -99,
    lastDelivery: -99,
    wall: false,
  };
}

/** Does the live program show the lesson has been learned? */
export function lessonMet(id: LessonId, p: Program): boolean {
  const acts = p.rules.map((r) => r.action);
  switch (id) {
    case 'second':
      return acts.includes('ignite');
    case 'chain':
      return p.rules.some((r, i) => !!r.action && r.link?.id === 'chain' && !!p.rules[i + 1]?.action);
    case 'combo3':
      return acts.includes('freeze') && acts.includes('shatter') && p.rules.some((r) => r.link?.id === 'chain');
    case 'channel':
      return acts.includes('channel');
    case 'slot4':
      return acts.filter(Boolean).length >= 4;
    case 'summon':
      return acts.includes('summon');
    case 'loop':
      return p.rules.some((r) => r.action && r.link?.id === 'loop');
    default:
      return false;
  }
}

// ───────────────────────── ghost cards ─────────────────────────

export type GhostValue = CondCard | ActionId | LinkCard | null;

export interface Ghost {
  rule: number;
  slot: Slot;
  value: GhostValue;
}

const sameCond = (a: CondCard | null, b: CondCard | null) => (a?.id ?? null) === (b?.id ?? null) && (a?.n ?? 0) === (b?.n ?? 0);
const sameLink = (a: LinkCard | null, b: LinkCard | null) => (a?.id ?? null) === (b?.id ?? null) && (a?.n ?? 0) === (b?.n ?? 0);

/** The cards that would turn the draft into the target, slot by slot (top rule first, IF → THEN → LINK). */
export function ghostsFor(draft: Program, target: Program): Ghost[] {
  const out: Ghost[] = [];
  target.rules.forEach((t, i) => {
    const d = draft.rules[i];
    if (!d) return;
    if (!sameCond(d.cond, t.cond)) out.push({ rule: i, slot: 'cond', value: t.cond });
    if (d.action !== t.action) out.push({ rule: i, slot: 'action', value: t.action });
    if (!sameLink(d.link, t.link)) out.push({ rule: i, slot: 'link', value: t.link });
  });
  return out;
}

export function ghostIcon(g: Ghost): { icon: string | null; label: string } {
  const v = g.value;
  if (v === null) return { icon: null, label: g.slot === 'cond' ? 'No IF' : g.slot === 'link' ? 'No link' : 'Empty' };
  if (g.slot === 'action') {
    const a = ACTIONS[v as ActionId];
    return { icon: a.icon, label: a.name };
  }
  if (g.slot === 'cond') {
    const c = CONDITIONS[(v as CondCard).id];
    return { icon: c.icon, label: c.name };
  }
  const l = LINKS[(v as LinkCard).id];
  return { icon: l.icon, label: l.name };
}

export function ghostKey(g: Ghost): CardKey | null {
  const v = g.value;
  if (v === null) return null;
  if (g.slot === 'action') return `a:${v as ActionId}`;
  if (g.slot === 'cond') return `c:${(v as CondCard).id}`;
  return `l:${(v as LinkCard).id}`;
}

// ───────────────────────── what the coach says ─────────────────────────

export type CoachAct = 'gear' | 'heatmap' | 'fix' | 'well' | 'ok' | 'rules' | 'fight';

export interface CoachView {
  id: LessonId;
  line1: string;
  line2?: string;
  /** data-coach id of the control to spotlight. */
  anchor?: string;
  /** Spotlighted first, for a moment, before `anchor`: point at the problem, then at the fix. */
  preAnchor?: string;
  ghosts: Ghost[];
  /** Label of the auto-build button. Hands-on lessons only. */
  doIt?: string;
  /** Show the auto-build button at once instead of after a few seconds. */
  doItNow?: boolean;
  cta?: { label: string; act: CoachAct };
  /** A second, quieter button. */
  alt?: { label: string; act: CoachAct };
  skipAll?: boolean;
  /** Celebrating: the payoff of a lesson. */
  win?: boolean;
  /** Show the lesson's target cards as faint glowing previews in their slots. Tapping one opens the picker. */
  glow?: boolean;
}

export interface ViewCtx {
  draft: Program;
  picker: { rule: number; slot: Slot } | null;
  tab: string;
  phase: Phase;
  wall: boolean;
  firewall: FirewallId | null;
  blockedRules: number;
  /** Blocked rules in the draft: what Run would load. */
  draftBlocked: number;
  dirty: boolean;
  /** Names of the cards the gate boss blocks, e.g. "Freeze and IF Frozen". */
  blockedNames: string;
  /** The player has tapped something since the lesson started: the intro line has been read. */
  engaged: boolean;
  basis: Program | null;
  /** What the last Fix it / Suggest loaded, and why it helps. */
  fixNote: { name: string; what: string; why: string } | null;
  manaStarved: number;
  offlineRate: number;
  bounty: number;
  rulesMult: number;
  gearMult: number;
}

const anchorOf = (g: Ghost) => `r${g.rule}-${g.slot}`;
const SLOT_NAME: Record<Slot, string> = { cond: 'IF', action: 'THEN', link: 'LINK' };

/** One plain sentence about a card, from the point of view of the lesson placing it. */
export function cardLine(g: Ghost): string {
  const k = ghostKey(g);
  switch (k) {
    case 'a:freeze':
      return 'Freeze stops a bug.';
    case 'a:shatter':
      return `Shatter: ×${BALANCE.bonus.shatterFrozen} on a Frozen bug.`;
    case 'a:strike':
      return 'Strike: a plain hit.';
    case 'a:ignite':
      return 'Ignite sets a bug on fire.';
    case 'a:channel':
      return `Channel: +${BALANCE.actions.channel.mana} mana.`;
    case 'c:frozen':
      return 'IF Frozen: only on a Frozen bug.';
    case 'c:burning':
      return 'IF Burning: only on a burning bug.';
    case 'l:chain':
      return 'Chain: run the next rule too.';
    case 'a:summon':
      return 'Summon: a drone that keeps hitting.';
    case 'c:mana':
      return 'IF Mana ≥: only when you can afford it.';
    case 'l:loop':
      return 'Loop: do it again, right away.';
    case null:
      return g.slot === 'cond' ? 'No IF: runs any time.' : g.slot === 'link' ? 'No link.' : 'Empty.';
    default: {
      const { label } = ghostIcon(g);
      return `${label}.`;
    }
  }
}

/**
 * Guided like the first lessons: the hand points at one slot, the picker opens, the hand points at the card.
 * The faint glowing previews show where the build is going; the player still places every card.
 */
/** Parameter of a ghost card that has one (Mana ≥ 50, Loop ×1), else null. */
function paramOf(g: Ghost): number | null {
  const v = g.value as { id?: string; n?: number } | null;
  if (!v || typeof v !== 'object' || g.slot === 'action') return null;
  const info = g.slot === 'cond' ? CONDITIONS[v.id as CondCard['id']] : LINKS[v.id as LinkCard['id']];
  return info.params ? v.n ?? null : null;
}
function paramLabel(g: Ghost): string {
  const v = g.value as { id: string; n: number };
  const info = g.slot === 'cond' ? CONDITIONS[v.id as CondCard['id']] : LINKS[v.id as LinkCard['id']];
  return info.paramLabel ? info.paramLabel(v.n) : String(v.n);
}
/** The picker element the hand points at: the card, or the card's parameter chip. */
export function cardAnchor(g: Ghost): string {
  const n = paramOf(g);
  const k = ghostKey(g) ?? 'none';
  return n !== null ? `card-${k}-${n}` : `card-${k}`;
}

function stepView(id: LessonId, c: ViewCtx, ghosts: Ghost[], first: { line1: string; line2?: string } | null, doIt: string): CoachView {
  const p = c.picker;
  if (p) {
    const g = ghosts.find((x) => x.rule === p.rule && x.slot === p.slot);
    if (g) {
      const { label } = ghostIcon(g);
      return { id, line1: cardLine(g), line2: `Pick ${label}${paramOf(g) ? ` ${paramLabel(g)}` : ''}.`, anchor: cardAnchor(g), ghosts, doIt, glow: true };
    }
    return { id, line1: 'Not this slot.', line2: 'Tap the glowing one.', ghosts, doIt, glow: true };
  }
  const g = ghosts[0];
  const where = `Tap the glowing ${SLOT_NAME[g.slot]}.`;
  return { id, line1: first?.line1 ?? cardLine(g), line2: where, anchor: anchorOf(g), ghosts, doIt, glow: true };
}

/** A hands-on lesson waits for the player in Rules: from any other tab, point at the Rules tab first. */
function inRules(v: CoachView, c: ViewCtx): CoachView {
  if (c.tab === 'rules' || v.win || c.phase !== 'edit') return v;
  return { id: v.id, line1: v.line1, line2: 'Back to Rules.', anchor: 'tab-rules', ghosts: v.ghosts, cta: { label: 'Rules', act: 'rules' } };
}
const x = (n: number) => `×${n >= 10 ? Math.round(n) : n.toFixed(1)}`;

export function coachView(id: LessonId, c: ViewCtx): CoachView {
  const v = view(id, c);
  return LESSONS[id].hands ? inRules(v, c) : v;
}

function view(id: LessonId, c: ViewCtx): CoachView {
  const wallLine = 'Wall: Strike alone can’t go deeper.';
  switch (id) {
    case 'watch':
      return { id, line1: 'Your hero runs this program.', line2: 'One rule: Strike. Watch it work.', ghosts: [], skipAll: true };

    case 'second': {
      if (c.phase !== 'edit') return { id, line1: 'The counter shows how often a rule triggers.', anchor: 'r0-turns', ghosts: [] };
      const ghosts = ghostsFor(c.draft, LESSONS.second.target!);
      const placed = c.draft.rules.some((r) => r.action === 'ignite');
      if (placed) return { id, line1: c.wall ? wallLine : 'Press Run to load your program.', line2: c.wall ? 'Press Run to load your new rule.' : undefined, anchor: 'run', ghosts: [] };
      if (c.picker?.slot === 'action') return { id, line1: 'Pick Ignite: it sets bugs on fire.', anchor: 'card-a:ignite', ghosts, doIt: 'Do it for me' };
      return { id, line1: c.wall ? wallLine : 'New card: Ignite!', line2: 'Tap the empty slot to add it.', anchor: 'r1-action', ghosts, doIt: 'Do it for me' };
    }

    case 'chain': {
      if (c.phase === 'payoff')
        return { id, line1: 'Both rules run every turn!', line2: `+${c.bounty} gold bounty`, ghosts: [], win: true };
      const ghosts = ghostsFor(c.draft, LESSONS.chain.target!);
      if (c.draft.rules[0]?.link?.id === 'chain') return { id, line1: 'Press Run.', ghosts: [], anchor: 'run' };
      if (c.picker?.slot === 'link') return { id, line1: 'Chain: run rule 2 too.', line2: 'Pick Chain.', anchor: 'card-l:chain', ghosts, doIt: 'Do it for me' };
      // Point at the problem (rule 2's red 0) for a moment, then at the fix (rule 1's LINK).
      return {
        id,
        line1: c.wall ? wallLine : 'Red 0: rule 2 never triggers.',
        line2: 'Fix: tap rule 1’s LINK.',
        preAnchor: 'r1-turns',
        anchor: 'r0-link',
        ghosts,
        doIt: 'Do it for me',
      };
    }

    case 'gear':
      if (c.phase === 'payoff')
        return {
          id,
          line1: `Gear ×${c.gearMult.toFixed(2)}. Your rules ${x(c.rulesMult)}.`,
          line2: 'Gear helps. Rules win. Back to your rules!',
          ghosts: [],
          win: true,
          anchor: c.tab === 'rules' ? undefined : 'tab-rules',
          cta: c.tab === 'rules' ? undefined : { label: 'Rules', act: 'rules' },
        };
      if (c.tab !== 'gear') return { id, line1: 'Spend your gold on gear.', line2: 'Open the Gear tab.', anchor: 'tab-gear', ghosts: [] };
      return { id, line1: 'Buy a Weapon level.', line2: 'More damage on every hit.', anchor: 'buy-weapon', ghosts: [] };

    case 'combo3': {
      if (c.phase === 'payoff') return { id, line1: '3-chain!', line2: 'Biggest hit last.', ghosts: [], win: true };
      const ghosts = ghostsFor(c.draft, lessonTarget(id, c.basis)!);
      if (!ghosts.length) return { id, line1: 'Press Run.', anchor: 'run', ghosts };
      // Until the first tap the line names the plan; after that every step explains the card being placed.
      return stepView(id, c, ghosts, !c.engaged ? { line1: 'New: Freeze + Shatter.' } : null, 'Build it for me');
    }

    case 'firewall': {
      const info = c.firewall ? FIREWALL_INFO[c.firewall] : null;
      const rule = info ? info.text : 'This gate boss blocks one trick.';
      if (c.dirty && c.draftBlocked === 0) {
        const n = c.fixNote;
        if (n) return { id, line1: `Loaded ${n.name}.`, line2: `${n.why} Press Run.`, ghosts: [], anchor: 'run' };
        return { id, line1: 'Press Run.', ghosts: [], anchor: 'run' };
      }
      if (c.blockedRules > 0 || c.draftBlocked > 0)
        return {
          id,
          line1: rule,
          line2: '⊘ cards do nothing here.',
          ghosts: [],
          cta: { label: 'Fix it', act: 'fix' },
          alt: { label: 'Fight anyway', act: 'fight' },
        };
      return { id, line1: rule, line2: 'Your rules don’t need it. Go!', ghosts: [], cta: { label: 'OK', act: 'ok' } };
    }

    case 'heatmap':
      return { id, line1: 'Why did it fail?', line2: 'The Report shows what each rule did.', ghosts: [], anchor: c.tab === 'heatmap' ? undefined : 'tab-heatmap', cta: { label: 'Open Report', act: 'heatmap' } };

    case 'channel': {
      if (c.phase === 'payoff') return { id, line1: 'Mana keeps flowing!', line2: 'Combos every turn.', ghosts: [], win: true };
      const ghosts = ghostsFor(c.draft, lessonTarget(id, c.basis)!);
      if (!ghosts.length) return { id, line1: 'Press Run.', anchor: 'run', ghosts };
      const pct = Math.round(c.manaStarved * 100);
      return stepView(id, c, ghosts, !c.engaged ? { line1: pct > 0 ? `Out of mana ${pct}% of turns.` : 'End the chain with Channel.' } : null, 'Do it for me');
    }

    case 'slot4': {
      if (c.phase === 'payoff') return { id, line1: '4-chain!', line2: 'Channel keeps the mana coming.', ghosts: [], win: true };
      const ghosts = ghostsFor(c.draft, lessonTarget(id, c.basis)!);
      if (!ghosts.length) return { id, line1: 'Press Run.', anchor: 'run', ghosts };
      return stepView(id, c, ghosts, !c.engaged ? { line1: 'Rule slot 4: end with Channel.' } : null, 'Do it for me');
    }

    case 'summon': {
      if (c.phase === 'payoff') return { id, line1: 'Drones!', line2: 'They keep the late-chain bonus.', ghosts: [], win: true };
      const ghosts = ghostsFor(c.draft, lessonTarget(id, c.basis)!);
      if (!ghosts.length) return { id, line1: 'Press Run.', anchor: 'run', ghosts };
      return stepView(id, c, ghosts, !c.engaged ? { line1: 'New: rule slot 5 + Summon.' } : null, 'Do it for me');
    }

    case 'loop': {
      if (c.phase === 'payoff') return { id, line1: 'Twin drones!', line2: 'Loop repeats an action.', ghosts: [], win: true };
      const ghosts = ghostsFor(c.draft, lessonTarget(id, c.basis)!);
      if (!ghosts.length) return { id, line1: 'Press Run.', anchor: 'run', ghosts };
      return stepView(id, c, ghosts, !c.engaged ? { line1: 'New: Loop.' } : null, 'Do it for me');
    }

    case 'shell':
      return { id, line1: 'Shellbugs! Shields soak hits.', line2: 'Shatter breaks them.', ghosts: [], cta: { label: 'OK', act: 'ok' } };
    case 'hp':
      return { id, line1: 'New: IF HP <.', line2: 'Runs only when your hero is hurt.', ghosts: [], cta: { label: 'OK', act: 'ok' } };
    case 'else':
      return { id, line1: 'New: Else.', line2: 'If a rule can’t run, the one below runs.', ghosts: [], cta: { label: 'OK', act: 'ok' } };
    case 'every':
      return { id, line1: 'New: Every N.', line2: 'Runs on a beat: every 2nd, 3rd or 4th turn.', ghosts: [], cta: { label: 'OK', act: 'ok' } };

    case 'away':
      return { id, line1: 'Stuck is normal: bugs outgrow gear.', line2: `You earn ${Math.round(c.offlineRate)} gold/min while away.`, ghosts: [], cta: { label: 'OK', act: 'ok' } };

    case 'ascend':
      return { id, line1: 'Ascend is open!', line2: 'Reset for Insight and a meta-rule.', ghosts: [], anchor: c.tab === 'well' ? undefined : 'tab-well', cta: { label: 'Open the Well', act: 'well' } };
  }
}

