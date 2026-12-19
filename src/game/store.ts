// The game store: persistent save data, UI state, and every player action.
// React reads it through useGame(); the Runner asks it for the next battle.
import {
  FIREWALL_INFO,
  isBossStage,
  ACTIONS,
  BALANCE,
  CONDITIONS,
  LINKS,
  PRESETS,
  Battle,
  analyze,
  benchProgram,
  blockedCards,
  cardInfo,
  cardsUsed,
  cloneProgram,
  decodeBuild,
  emptyProgram,
  encodeBuild,
  firewallFor,
  gearCost,
  heroStats,
  insightFor,
  insightMult,
  nextUnlock,
  offlineRatePerMinute,
  offlineReward,
  recommend,
  resizeProgram,
  sameProgram,
  slotsFor,
  unlockedCards,
  type ActionId,
  type Analysis,
  type BattleSetup,
  type BattleStats,
  type CardKey,
  type CondCard,
  type FirewallId,
  type GearId,
  type LinkCard,
  type MetaId,
  type Program,
  type Unlock,
  R,
  P,
  UNLOCKS,
} from '../sim';
import { track } from '../analytics/events';
import { fmt } from './format';
import { Runner, type RunnerEvent } from './runner';
import {
  LESSONS,
  REPLAY_FROM,
  coachView,
  lessonTarget,
  freshTutorial,
  lessonMet,
  type CoachAct,
  type CoachView,
  type Ghost,
  type LessonId,
  type RevealId,
  type Slot,
  type TutorialState,
} from './tutorial';

export type { Slot } from './tutorial';

export interface Settings {
  speed: 1 | 2 | 3;
  music: boolean;
  sfx: boolean;
  autoPush: boolean;
  reducedMotion: boolean;
}

export interface Report {
  stage: number;
  result: 'clear' | 'fail';
  stats: BattleStats;
  program: Program;
}

export interface SaveData {
  v: 2;
  createdAt: number;
  lastSeen: number;
  stage: number;
  bestRun: number;
  bestEver: number;
  gold: number;
  weapon: number;
  armor: number;
  insight: number;
  ascends: number;
  metas: MetaId[];
  draftsTaken: number[];
  program: Program;
  library: { name: string; code: string }[];
  settings: Settings;
  tutorial: TutorialState;
  /** Highest unlock stage handed to the player. Unlocks arrive one per stage clear, never in a pile. */
  seenUnlocks: number;
  /** UI shown so far (see RevealId). A graduated tutorial shows everything. */
  revealed: Partial<Record<RevealId, boolean>>;
  /** Cards an old (v1) save had already unlocked under the previous schedule. */
  grantedCards: CardKey[];
  /** The program before a change made during a gate boss, offered back after the clear. */
  prevProgram?: Program | null;
  wall: { stage: number; fails: number };
  offline: { rate: number; stage: number };
  counters: {
    kills: number;
    goldEarned: number;
    edits: number;
    voluntaryEdits: number;
    presetLoads: number;
    codeImports: number;
    codeExports: number;
    bestChain: number;
    stagesCleared: number;
    sessions: number;
    playSeconds: number;
  };
  lastReport: Report | null;
  surveyDone?: boolean;
  /** Meta-rule choices offered at Ascend but not picked yet (survives a reload). */
  pendingDraft?: MetaId[] | null;
  /** Offline gold shown but not collected yet (survives a reload; later time away adds to it). */
  pendingOffline?: { gold: number; minutes: number; capped: boolean } | null;
}

export type Tab = 'rules' | 'heatmap' | 'gear' | 'well';

export type Modal =
  | { kind: 'offline'; gold: number; minutes: number; capped: boolean }
  | { kind: 'unlock'; unlock: Unlock }
  | { kind: 'draft'; choices: MetaId[] }
  | { kind: 'ascend' }
  | { kind: 'code' }
  | { kind: 'settings' }
  | { kind: 'card'; key: CardKey }
  | { kind: 'survey' }
  | { kind: 'howto' }
  | { kind: 'debrief'; d: Debrief };

/** One way to get past a stage, on the hero-down screen. Gear rows are added by the UI (they track gold live). */
export type DebriefAct = 'fix' | 'suggest' | 'rules' | 'report';
export interface DebriefItem {
  icon: string;
  text: string;
  act: DebriefAct;
  label: string;
}
export interface Debrief {
  stage: number;
  boss: boolean;
  firewall: FirewallId | null;
  heroDown: boolean;
  killed: number;
  total: number;
  items: DebriefItem[];
}

export interface FixNote {
  name: string;
  what: string;
  why: string;
}

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

export interface UiState {
  tab: Tab;
  picker: { rule: number; slot: Slot } | null;
  modals: Modal[];
  toasts: Toast[];
  /** Program being edited. Equal to save.program when there are no pending changes. */
  draft: Program;
  /** Live analysis of the stage in progress (refreshed every few ticks). */
  live: Analysis | null;
  liveStage: number;
  /** Last finished stage analysis. */
  report: Analysis | null;
  pulseRun: boolean;
  lastPresetId: string | null;
  /** Before/after chip over the battle after a lesson's Run or a gear buy. */
  compare: { id: number; title: string; from: string; to: string; sub?: string } | null;
  /** Best tick of the live program with current gear ÷ Strike alone at gear 0 (bench). */
  power: number;
  /** An unlock that arrived without a lesson: a chip in Rules opens its reveal. */
  newUnlock: Unlock | null;
  /** Firewall of the battle in progress, for BLOCKED stamps. */
  firewall: FirewallId | null;
  /** After a gate boss: offer the build from before the boss back. */
  swapBack: boolean;
  /** The battle runs in slow motion because the player is editing inside a lesson. */
  slowmo: boolean;
  /** A think moment: the battle is paused until the player chooses. */
  hold: 'boss' | 'debrief' | null;
  /** What the last Fix it / Suggest loaded and why. Shown until Run or Revert. */
  fixNote: FixNote | null;
}

const SAVE_KEY = 'gambit.save.v1';

function freshSave(): SaveData {
  const now = Date.now();
  const program = emptyProgram(slotsFor(0));
  program.rules[0] = R(null, 'strike');
  return {
    v: 2,
    createdAt: now,
    lastSeen: now,
    stage: 1,
    bestRun: 0,
    bestEver: 0,
    gold: 0,
    weapon: 0,
    armor: 0,
    insight: 0,
    ascends: 0,
    metas: [],
    draftsTaken: [],
    program,
    library: [],
    settings: { speed: 1, music: true, sfx: true, autoPush: true, reducedMotion: false },
    tutorial: freshTutorial(),
    seenUnlocks: 1,
    revealed: {},
    grantedCards: [],
    prevProgram: null,
    wall: { stage: 0, fails: 0 },
    offline: { rate: 0, stage: 0 },
    counters: { kills: 0, goldEarned: 0, edits: 0, voluntaryEdits: 0, presetLoads: 0, codeImports: 0, codeExports: 0, bestChain: 0, stagesCleared: 0, sessions: 0, playSeconds: 0 },
    lastReport: null,
  };
}

/** What the v1 schedule had unlocked by each depth. Frozen here so an old save keeps every card it already had. */
const V1_CARDS: [number, CardKey[]][] = [
  [2, ['a:ignite', 'c:burning']],
  [4, ['l:chain']],
  [6, ['a:freeze', 'c:frozen', 'a:shatter']],
  [11, ['a:channel', 'c:mana']],
  [20, ['a:summon']],
  [24, ['l:loop']],
  [26, ['c:shielded']],
  [30, ['c:hp']],
  [36, ['l:else']],
  [42, ['c:every']],
];
const V1_TIPS: Record<string, LessonId> = { firewall: 'firewall', heatmap: 'heatmap', channel: 'channel', slot: 'slot4', ascend: 'ascend' };

/** v1 → v2: keep the cards, graduate anyone past the opening, replay the new opening for the rest. */
function migrateV1(old: Omit<SaveData, 'v'> & { v: 1 }): SaveData {
  const oldT = old.tutorial as unknown as { done?: string[]; complete?: boolean } | undefined;
  const reached = (old.bestEver ?? 0) + 1;
  const graduated = (old.bestEver ?? 0) >= 6 || !!oldT?.complete;
  const t = freshTutorial();
  if (graduated) {
    t.active = null;
    t.graduated = true;
    t.complete = true;
    t.done = ['watch', 'second', 'chain', 'gear', 'combo3', ...(oldT?.done ?? []).map((d) => V1_TIPS[d]).filter(Boolean)];
  } else if (reached > 1) t.active = null;
  const delivered = UNLOCKS.filter((u) => u.stage <= reached).map((u) => u.stage);
  return {
    ...(old as unknown as SaveData),
    v: 2,
    tutorial: t,
    seenUnlocks: graduated ? Math.max(1, ...delivered) : 1,
    revealed: {},
    grantedCards: V1_CARDS.filter(([st]) => reached >= st).flatMap(([, c]) => c),
    prevProgram: null,
  };
}

function loadSave(): { save: SaveData; fresh: boolean } {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SaveData | (Omit<SaveData, 'v'> & { v: 1 });
      if (parsed && (parsed.v === 1 || parsed.v === 2)) {
        const s = parsed.v === 1 ? migrateV1(parsed) : parsed;
        const base = freshSave();
        return {
          save: {
            ...base,
            ...s,
            revealed: { ...s.revealed },
            grantedCards: s.grantedCards ?? [],
            settings: { ...base.settings, ...s.settings },
            counters: { ...base.counters, ...s.counters },
            tutorial: { ...base.tutorial, ...s.tutorial },
          },
          fresh: false,
        };
      }
    }
  } catch {
    /* corrupt save: start fresh */
  }
  return { save: freshSave(), fresh: true };
}

let toastId = 1;

/** Need-based tips: they jump the queue and replace a plain tip that is up. */
const URGENT = new Set<LessonId>(['firewall', 'heatmap']);
/** POWER is measured against Strike alone with no gear: a fixed yardstick. */
const BASE_HERO = heroStats({ weapon: 0, armor: 0, insight: 0 });
let basePowerCache = 0;
function basePower(): number {
  if (!basePowerCache) basePowerCache = benchProgram(P([R(null, 'strike')]), BASE_HERO).avg || 1;
  return basePowerCache;
}

export class GameStore {
  save: SaveData;
  ui: UiState;
  readonly runner: Runner;
  private listeners = new Set<() => void>();
  private version = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionStart = Date.now();
  private liveCounter = 0;
  private clearsSinceRate = 0;
  /** Kill gold already credited during the current battle (paid as each bug dies). */
  private creditedThisBattle = 0;
  /** Ticks left in a lesson's payoff, or in watching rule 2 never fire. Not saved: a reload finishes the step. */
  private payoffLeft = 0;
  private payoffSlow = true;
  private observeLeft = 0;
  /** Wall time of the last tap inside a lesson: slow motion ends after a quiet spell. */
  private lastInputAt = 0;
  private slowEdit = false;
  private pendingAnnounce: { title: string; sub: string } | null = null;
  private compareId = 1;

  constructor() {
    const { save, fresh } = loadSave();
    this.save = save;
    this.save.program = resizeProgram(this.save.program, this.slots);
    this.ui = {
      tab: 'rules',
      picker: null,
      modals: [],
      toasts: [],
      draft: cloneProgram(this.save.program),
      live: null,
      liveStage: this.save.stage,
      report: null,
      pulseRun: false,
      lastPresetId: null,
      compare: null,
      power: 1,
      newUnlock: null,
      hold: null,
      fixNote: null,
      firewall: null,
      swapBack: false,
      slowmo: false,
    };
    if (this.save.lastReport) this.ui.report = this.analyzeReport(this.save.lastReport);
    this.runner = new Runner({
      nextSetup: () => this.nextSetup(),
      onBattleEnd: (e) => this.onBattleEnd(e),
      timeScale: () => this.timeScale(),
    });
    this.runner.speed = this.save.settings.speed;
    this.runner.subscribe((e) => this.onRunnerEvent(e));
    this.save.counters.sessions++;
    track('session_start', { fresh, sessions: this.save.counters.sessions, stage: this.save.stage, bestEver: this.save.bestEver });
    if (!fresh) this.checkOffline(Date.now() - this.save.lastSeen);
    // Never in the middle of a hands-on lesson: it waits for a later session.
    const mid = this.save.tutorial.active && LESSONS[this.save.tutorial.active].hands;
    if (this.save.counters.sessions >= 3 && !this.save.surveyDone && this.save.counters.stagesCleared >= 10 && !mid) this.ui.modals.push({ kind: 'survey' });
    if (this.save.offline.rate === 0) this.refreshOfflineRate();
    this.updatePower();
    // A lesson caught mid-celebration by a reload simply finishes.
    const tut = this.save.tutorial;
    if (tut.active && tut.phase !== 'edit') this.endLesson(tut.active, 'done');
    // Things the player was shown but hadn't answered when the app closed.
    const p = this.save.pendingOffline;
    if (p && p.gold > 0 && !this.ui.modals.some((m) => m.kind === 'offline')) this.ui.modals.unshift({ kind: 'offline', ...p });
    const d = this.save.pendingDraft;
    if (d?.length && this.save.metas.length < 3) this.ui.modals.push({ kind: 'draft', choices: d.filter((m) => !this.save.metas.includes(m)) });
  }

  // ───────────────────────── subscription ─────────────────────────

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = () => this.version;

  private changed(persist = true) {
    const t = this.save.tutorial;
    this.slowEdit = !!t.active && LESSONS[t.active].hands && t.phase === 'edit' && (!!this.ui.picker || this.dirty);
    this.ui.slowmo = this.slowEdit;
    this.version++;
    for (const fn of this.listeners) fn();
    if (persist) this.scheduleSave();
  }

  private scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.persist(), 1500);
  }

  /** Set while a reset reloads the page, so nothing writes the old save back. */
  private wiping = false;

  persist() {
    if (this.wiping) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.save.lastSeen = Date.now();
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch {
      /* ignore */
    }
  }

  // ───────────────────────── derived ─────────────────────────

  get reachedEver(): number {
    return this.save.bestEver + 1;
  }
  /** Slots and cards count only what has been delivered (one unlock per stage clear), not merely reached. */
  get slots(): number {
    return slotsFor(this.save.seenUnlocks);
  }
  get unlocked(): Set<CardKey> {
    const u = unlockedCards(this.save.seenUnlocks);
    for (const k of this.save.grantedCards) u.add(k);
    return u;
  }
  /** Is this piece of UI on screen yet? */
  shown(id: RevealId): boolean {
    return this.save.tutorial.graduated || !!this.save.revealed[id];
  }
  /** Rule rows on screen: they slide in with the lessons, but a row that holds cards is never hidden. */
  get visibleRows(): number {
    const n = this.ui.draft.rules.length;
    if (this.shown('row3')) return n;
    let used = 0;
    this.ui.draft.rules.forEach((r, i) => {
      if (r.action || r.cond || r.link) used = i + 1;
    });
    this.save.program.rules.forEach((r, i) => {
      if (r.action || r.cond || r.link) used = Math.max(used, i + 1);
    });
    return Math.min(n, Math.max(this.shown('row2') ? 2 : 1, used));
  }
  get metaSet(): Set<MetaId> {
    return new Set(this.save.metas);
  }
  get hero() {
    return heroStats({ weapon: this.save.weapon, armor: this.save.armor, insight: this.save.insight });
  }
  get dirty(): boolean {
    return !sameProgram(this.ui.draft, this.save.program);
  }
  get canAscend(): boolean {
    return this.save.bestRun >= BALANCE.prestige.ascendAt;
  }
  get ascendGain(): number {
    return insightFor(this.save.bestRun);
  }
  get nextUnlock() {
    return nextUnlock(this.reachedEver);
  }
  isUnlocked(key: CardKey): boolean {
    if (key.startsWith('m:')) return this.metaSet.has(key.slice(2) as MetaId);
    return this.unlocked.has(key);
  }
  unlockStageOf(key: CardKey): number | null {
    for (const u of UNLOCKS) if (u.cards?.includes(key)) return u.stage;
    return null;
  }

  // ───────────────────────── runner host ─────────────────────────

  private nextSetup(): BattleSetup {
    this.ui.liveStage = this.save.stage;
    this.ui.live = null;
    this.creditedThisBattle = 0;
    return { stage: this.save.stage, program: cloneProgram(this.save.program), hero: this.hero };
  }

  private onRunnerEvent(e: RunnerEvent) {
    if (e.t === 'battleStart') {
      this.ui.firewall = e.firewall;
      if (e.boss && !this.save.tutorial.done.includes('firewall')) this.offer('firewall');
      // Think moment: the boss blocks part of the program. Wait for "Fix it" or "Fight anyway".
      if (e.boss && this.save.tutorial.active === 'firewall' && this.blockedRows(this.save.program).length && this.attentive()) this.ui.hold = 'boss';
      this.changed(false);
    } else if (e.t === 'tick') {
      let paid = 0;
      for (const ev of e.events) {
        if (ev.t === 'act' && ev.chainPos > this.save.counters.bestChain) {
          this.save.counters.bestChain = ev.chainPos;
          const t = Math.round((Date.now() - this.sessionStart) / 1000);
          if (ev.chainPos === 2) track('first_chain', { t, stage: e.battle.stage });
          if (ev.chainPos === 3) track('first_3chain', { t, stage: e.battle.stage });
        }
        if (ev.t === 'die') paid += ev.gold;
      }
      if (paid > 0) {
        this.save.gold += paid;
        this.save.counters.goldEarned += paid;
        this.creditedThisBattle += paid;
        this.changed(false);
      }
      const tut = this.save.tutorial;
      if (this.observeLeft > 0 && --this.observeLeft === 0 && tut.active === 'second') this.endLesson('second', 'done');
      // The gear win waits on the Gear tab, pointing back to Rules: it ends when the player goes back.
      const waitForRules = tut.active === 'gear' && this.ui.tab !== 'rules';
      if (this.payoffLeft > 0 && !waitForRules && --this.payoffLeft === 0 && tut.active && tut.phase === 'payoff') this.endLesson(tut.active, 'done');
      if (++this.liveCounter % 3 === 0) {
        this.ui.live = analyze(e.battle.program, e.battle.stats, 'running', e.battle.stage, this.unlocked);
        this.maybeChannelLesson();
        this.changed(false);
      }
    }
  }

  private analyzeReport(r: Report): Analysis {
    return analyze(r.program, r.stats, r.result, r.stage, this.unlocked);
  }

  private onBattleEnd(e: Extract<RunnerEvent, { t: 'battleEnd' }>) {
    const s = this.save;
    const t = s.tutorial;
    const O = BALANCE.onboarding;
    const rest = Math.max(0, e.gold - this.creditedThisBattle);
    s.gold += rest;
    s.counters.goldEarned += rest;
    this.creditedThisBattle = 0;
    s.counters.kills += e.stats.kills;
    s.counters.playSeconds += e.stats.ticks * BALANCE.tickSeconds;
    s.lastReport = { stage: e.stage, result: e.result, stats: e.stats, program: cloneProgram(e.battle.program) };
    this.ui.report = this.analyzeReport(s.lastReport);
    this.ui.live = null;

    if (e.result === 'clear' && isBossStage(e.stage)) {
      // Beating a gate boss shows the player has met a Firewall; the tip has done its job.
      if (t.active === 'firewall') this.endLesson('firewall', 'done');
      else if (!t.done.includes('firewall')) t.done.push('firewall');
      t.queue = t.queue.filter((q) => q !== 'firewall');
      this.ui.swapBack = !!s.prevProgram && !sameProgram(s.prevProgram, s.program);
      if (!this.ui.swapBack) s.prevProgram = null;
    }

    if (e.result === 'clear') {
      s.counters.stagesCleared++;
      s.bestRun = Math.max(s.bestRun, e.stage);
      s.bestEver = Math.max(s.bestEver, e.stage);
      if (e.stage >= s.wall.stage) s.wall = { stage: 0, fails: 0 };
      if (s.settings.autoPush || e.stage < s.bestRun) s.stage = e.stage + 1;
      track('stage_clear', { stage: e.stage, ticks: e.stats.ticks, chain: e.stats.longestChain });
      if (++this.clearsSinceRate >= 6) this.refreshOfflineRate();
      if (t.active === 'watch') this.endLesson('watch', 'done');
      this.deliverUnlock();
      if (s.bestEver >= O.wellTabStage) this.reveal(['tabs', 'well']);
      if (this.canAscend && !t.done.includes('ascend')) this.offer('ascend');
      // An untouched hands-on lesson steps aside after a while: the game never waits on the player.
      if (t.active && LESSONS[t.active].hands && t.phase === 'edit' && !t.engaged && s.counters.stagesCleared - t.since >= O.lessonParkClears) {
        this.endLesson(t.active, 'timeout');
      }
      if (t.complete && s.counters.playSeconds >= O.awayMinutes * 60) this.offer('away');
      if (this.reachedEver >= O.channelFallbackStage && this.unlocked.has('a:channel') && this.slots >= 4) this.offer('channel');
    } else {
      if (s.wall.stage === e.stage) s.wall.fails++;
      else s.wall = { stage: e.stage, fails: 1 };
      track('stage_fail', { stage: e.stage, fails: s.wall.fails });
      if (!t.done.includes('chain') && !t.graduated) {
        // Strike alone hit a wall: bring the set-aside opening lesson back, with a line that says why.
        const back = (['second', 'chain'] as LessonId[]).find((id) => t.parked.includes(id) || t.queue.includes(id));
        if (back && (!t.active || !LESSONS[t.active].hands)) {
          this.resumeLesson(back);
          t.wall = true;
        }
      } else if (s.wall.fails >= (isBossStage(e.stage) ? 1 : 2)) this.offer('heatmap');
      if (s.wall.fails === 3) {
        track('wall_hit', { stage: e.stage });
        this.toast(this.shown('heatmap') ? `Wall at stage ${e.stage}. Check the Report for a fix.` : `Wall at stage ${e.stage}.`, 'bad');
        if (t.complete) this.offer('away');
      }
      // Think moment: the first time the hero goes down on a stage, and every time a gate boss wins, stop and show the ways forward.
      // A hands-on lesson that just came back is its own guidance.
      const lesson = t.active && LESSONS[t.active].hands;
      if ((s.wall.fails === 1 || isBossStage(e.stage)) && !lesson && this.attentive()) {
        this.ui.modals.push({ kind: 'debrief', d: this.buildDebrief(e) });
        this.ui.hold = 'debrief';
      }
      // Drop back one stage to farm, then try again.
      s.stage = s.settings.autoPush ? Math.max(1, e.stage - 1) : e.stage;
    }

    this.maybeCoachGear();
    this.nextLesson();
    this.changed();
  }

  /** Hand over the next reached unlock: one per stage clear at most, never in the middle of a hands-on lesson. */
  private deliverUnlock() {
    const s = this.save;
    const t = s.tutorial;
    if (t.active && LESSONS[t.active].hands) return;
    if (s.counters.stagesCleared - t.lastDelivery < BALANCE.onboarding.unlockGapClears) return;
    const u = UNLOCKS.find((x) => x.stage > s.seenUnlocks && x.stage <= this.reachedEver);
    if (!u) return;
    s.seenUnlocks = u.stage;
    t.lastDelivery = s.counters.stagesCleared;
    if (u.slots) {
      s.program = resizeProgram(s.program, this.slots);
      this.ui.draft = resizeProgram(this.ui.draft, this.slots);
    }
    track('unlock', { stage: u.stage, title: u.title, waited: this.reachedEver - u.stage });
    if (u.ascend) {
      this.ui.modals.push({ kind: 'unlock', unlock: u });
      this.reveal(['tabs', 'well']);
      return;
    }
    const fresh = (u.cards ?? []).filter((k) => !s.grantedCards.includes(k));
    if (!fresh.length && !u.slots) return; // an old save already had these cards
    this.pendingAnnounce = { title: !fresh.length ? 'NEW RULE SLOT' : fresh.length > 1 ? 'NEW CARDS' : 'NEW CARD', sub: u.title.toUpperCase() };
    const LESSON_AT: Record<number, LessonId> = { 2: 'second', 6: 'combo3', 16: 'slot4', 18: 'summon', 21: 'loop', 23: 'shell', 25: 'hp', 28: 'else', 32: 'every' };
    const lesson: LessonId | null = LESSON_AT[u.stage] ?? null;
    if (lesson && !t.graduated && !t.done.includes(lesson)) this.offer(lesson);
    else this.ui.newUnlock = u;
  }

  /** The battle view shows this in place of the next stage banner. */
  takeAnnounce(): { title: string; sub: string } | null {
    const a = this.pendingAnnounce;
    this.pendingAnnounce = null;
    return a;
  }

  /** Open the reveal of an unlock that arrived quietly. */
  openNewUnlock() {
    const u = this.ui.newUnlock;
    if (!u) return;
    this.ui.newUnlock = null;
    this.openModal({ kind: 'unlock', unlock: u });
  }

  private maybeCoachGear() {
    const t = this.save.tutorial;
    if (t.graduated || t.done.includes('gear') || !t.done.includes('chain')) return;
    if (this.save.gold >= gearCost('weapon', this.save.weapon)) this.offer('gear');
  }

  private maybeChannelLesson() {
    const t = this.save.tutorial;
    const live = this.ui.live;
    const O = BALANCE.onboarding;
    if (!live || t.done.includes('channel') || t.active === 'channel' || !this.unlocked.has('a:channel') || this.slots < 4) return;
    if (live.ticks >= O.manaNeedMinTicks && live.manaStarved >= O.manaNeed) this.offer('channel');
  }

  // ───────────────────────── lessons ─────────────────────────

  /** What the coach line shows right now, or null. */
  get coach(): CoachView | null {
    const t = this.save.tutorial;
    if (!t.active) return null;
    return coachView(t.active, {
      draft: this.ui.draft,
      picker: this.ui.picker,
      tab: this.ui.tab,
      phase: t.phase,
      wall: t.wall,
      firewall: this.ui.firewall,
      blockedRules: this.blockedRows(this.save.program).length,
      draftBlocked: this.blockedRows(this.ui.draft).length,
      dirty: this.dirty,
      blockedNames: this.blockedNames(),
      engaged: t.engaged,
      basis: t.basis ?? null,
      fixNote: this.ui.fixNote,
      manaStarved: this.ui.live?.manaStarved ?? this.ui.report?.manaStarved ?? 0,
      offlineRate: this.save.offline.rate,
      bounty: BALANCE.onboarding.challengeGold,
      rulesMult: this.rulesPower,
      gearMult: this.hero.damage / BALANCE.hero.baseDamage,
    });
  }

  /** Rules of `p` that the current gate boss's Firewall makes useless. */
  blockedRows(p: Program): number[] {
    const fw = this.ui.firewall;
    if (!fw) return [];
    const keys = new Set<CardKey>(blockedCards(fw));
    const out: number[] = [];
    let step = 0;
    p.rules.forEach((r, i) => {
      const prev = p.rules[i - 1];
      step = i > 0 && prev?.action && prev.link?.id === 'chain' && r.action ? step + 1 : 1;
      const uses: (CardKey | null)[] = [r.cond ? `c:${r.cond.id}` : null, r.action ? `a:${r.action}` : null, r.link ? `l:${r.link.id}` : null];
      if (uses.some((k) => k && keys.has(k)) || (fw === 'chaincap' && step > BALANCE.firewalls.chainCap)) out.push(i);
    });
    return out;
  }

  /** "Freeze and IF Frozen": the cards the current gate boss blocks, as the player sees them. */
  blockedNames(join = 'and'): string {
    const fw = this.ui.firewall;
    if (!fw) return '';
    if (fw === 'chaincap') return `chain steps past ${BALANCE.firewalls.chainCap}`;
    const names = blockedCards(fw).map((k) => (k.startsWith('c:') ? `IF ${cardInfo(k).name}` : cardInfo(k).name));
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} ${join} ${names[names.length - 1]}` : names[0] ?? '';
  }

  /** The player touched the game recently: a think moment may pause the battle. Idle play never stalls. */
  private attentive(): boolean {
    return Date.now() - Math.max(this.lastInputAt, this.sessionStart) < BALANCE.onboarding.holdIdleSeconds * 1000;
  }

  private buildDebrief(e: Extract<RunnerEvent, { t: 'battleEnd' }>): Debrief {
    const s = this.save;
    const rep = this.ui.report;
    const fw = e.battle.firewall;
    const items: DebriefItem[] = [];
    const blocked = fw ? this.blockedRows(s.program) : [];
    if (fw && blocked.length) {
      const n = blocked.length;
      items.push({ icon: 'i_firewall', text: `${FIREWALL_INFO[fw].text} ${n === 1 ? '1 rule' : `${n} rules`} did nothing.`, act: 'fix', label: 'Fix it' });
    }
    const filled = s.program.rules.map((r, i) => ({ r, i })).filter(({ r }) => r.action);
    const dead = rep ? filled.find(({ i }) => rep.rules[i] && rep.rules[i].fires === 0 && !blocked.includes(i)) : undefined;
    const empty = s.program.rules.findIndex((r) => !r.action);
    if (dead) items.push({ icon: 'i_rules', text: `Rule ${dead.i + 1} never ran.`, act: 'rules', label: 'Edit' });
    else if (rep && rep.manaStarved > 0.3)
      items.push({ icon: 'i_mana', text: `Out of mana ${Math.round(rep.manaStarved * 100)}% of turns.`, act: 'suggest', label: 'Suggest' });
    else if (rep && rep.longestChain < 2 && this.unlocked.has('l:chain'))
      items.push({ icon: LINKS.chain.icon, text: `No chains. Each chained rule hits ×${BALANCE.chain.base}.`, act: 'rules', label: 'Edit' });
    else if (empty >= 0) items.push({ icon: 'i_plus', text: `Rule ${empty + 1} is empty.`, act: 'rules', label: 'Edit' });
    if (!items.some((x) => x.act === 'fix' || x.act === 'suggest'))
      items.push({ icon: 'i_wand', text: 'Best build for this stage.', act: 'suggest', label: 'Suggest' });
    if (this.shown('heatmap')) items.push({ icon: 'i_heatmap', text: 'What each rule did.', act: 'report', label: 'Report' });
    return { stage: e.stage, boss: !!fw, firewall: fw, heroDown: e.battle.hero.hp <= 0, killed: e.stats.kills, total: e.battle.totalEnemies, items: items.slice(0, 3) };
  }

  /** A choice on the hero-down screen. Gear buys keep it open; everything else closes it and resumes. */
  debriefAct(act: DebriefAct | 'retry') {
    this.ui.modals = this.ui.modals.filter((m) => m.kind !== 'debrief');
    if (this.ui.hold === 'debrief') this.ui.hold = null;
    this.touch();
    track('debrief_choice', { act });
    if (act === 'fix') this.suggestFix(true);
    else if (act === 'suggest') this.suggestFix();
    else if (act === 'rules') this.setTab('rules');
    else if (act === 'report') this.setTab('heatmap');
    this.changed();
  }

  private rulesPower = 1;
  private updatePower() {
    const base = basePower();
    this.rulesPower = benchProgram(this.save.program, BASE_HERO).avg / base;
    this.ui.power = benchProgram(this.save.program, this.hero).avg / base;
  }

  private timeScale(): number {
    const O = BALANCE.onboarding;
    if (this.ui.hold) return 0;
    if (this.payoffLeft > 0 && this.payoffSlow) return O.payoffSlowMo;
    if (this.slowEdit && Date.now() - this.lastInputAt < O.editIdleSeconds * 1000) return O.editSlowMo;
    return 1;
  }

  private touch() {
    const t = this.save.tutorial;
    this.lastInputAt = Date.now();
    if (t.active && !t.engaged) {
      t.engaged = true;
      track('tutorial_step', { step: t.active, phase: 'engaged' });
    }
  }

  reveal(ids: RevealId[]) {
    for (const id of ids) {
      if (this.save.revealed[id]) continue;
      this.save.revealed[id] = true;
      track('ui_reveal', { el: id });
    }
  }

  /** Ask for a lesson. It starts now if nothing else is showing and the pacing gap allows; otherwise it waits. */
  private offer(id: LessonId) {
    const t = this.save.tutorial;
    if (t.done.includes(id) || t.active === id || t.queue.includes(id) || t.parked.includes(id)) return;
    if (LESSONS[id].hands && t.graduated) return;
    const urgent = URGENT.has(id);
    if (urgent) t.queue.unshift(id);
    else t.queue.push(id);
    // A need-based tip replaces a plain tip that is up. It never interrupts a hands-on lesson.
    if (urgent && t.active && !LESSONS[t.active].hands && !URGENT.has(t.active)) this.endLesson(t.active, 'skipped');
    else this.nextLesson();
  }

  private nextLesson() {
    const t = this.save.tutorial;
    if (t.active || !t.queue.length) return;
    const gapOk = this.save.counters.stagesCleared - t.lastEnd >= BALANCE.onboarding.lessonGapClears;
    const i = t.queue.findIndex((id) => gapOk || LESSONS[id].opening || URGENT.has(id));
    if (i < 0) return;
    const [id] = t.queue.splice(i, 1);
    this.startLesson(id);
  }

  private startLesson(id: LessonId) {
    const t = this.save.tutorial;
    const L = LESSONS[id];
    t.parked = t.parked.filter((p) => p !== id);
    t.queue = t.queue.filter((q) => q !== id);
    this.reveal(L.onStart);
    // The lesson introduces the new card itself: its "New" chip has done its job.
    const nu = this.ui.newUnlock;
    if (nu && L.target && nu.cards?.some((k) => cardsUsed(L.target!).includes(k as CardKey))) this.ui.newUnlock = null;
    // Worked it out on their own already: count it and move on.
    if (L.hands && lessonMet(id, this.save.program)) {
      this.endLesson(id, 'auto');
      return;
    }
    t.active = id;
    t.phase = 'edit';
    t.since = this.save.counters.stagesCleared;
    t.engaged = false;
    t.wall = false;
    t.basis = cloneProgram(this.save.program);
    this.lastInputAt = 0;
    track('tutorial_step', { step: id, phase: 'shown' });
    this.changed();
  }

  /** Finish, skip or park a lesson. "later" and "timeout" park a hands-on lesson as a chip. */
  endLesson(id: LessonId, how: 'done' | 'auto' | 'skipped' | 'later' | 'timeout') {
    const t = this.save.tutorial;
    const L = LESSONS[id];
    this.reveal(L.onEnd);
    if (t.active === id) {
      t.active = null;
      t.phase = 'edit';
      t.wall = false;
      t.lastEnd = this.save.counters.stagesCleared;
      t.basis = null;
      this.payoffLeft = 0;
      this.observeLeft = 0;
    }
    t.queue = t.queue.filter((q) => q !== id);
    const park = (how === 'later' || how === 'timeout') && L.hands;
    if (park) {
      if (!t.parked.includes(id)) t.parked.push(id);
    } else {
      if (!t.done.includes(id)) t.done.push(id);
      t.parked = t.parked.filter((p) => p !== id);
    }
    track('tutorial_step', { step: id, phase: how });
    const finished = how === 'done' || how === 'auto';
    if (finished && L.completes && !t.complete) {
      t.complete = true;
      track('tutorial_complete', { skipped: false, seconds: Math.round(this.save.counters.playSeconds) });
    }
    if (finished && id === 'second') this.offer('chain');
    if (finished && id === 'chain') this.maybeCoachGear();
    this.nextLesson();
    this.changed();
  }

  /** "×" on the coach line: set the lesson aside. */
  parkLesson() {
    const a = this.save.tutorial.active;
    if (a) this.endLesson(a, 'later');
  }

  /** Tap on a parked lesson's chip. */
  resumeLesson(id: LessonId) {
    const t = this.save.tutorial;
    if (t.active === id) return;
    const cur = t.active;
    if (cur) {
      t.active = null;
      if (LESSONS[cur].hands) {
        if (!t.parked.includes(cur)) t.parked.push(cur);
      } else t.queue.unshift(cur);
    }
    track('tutorial_step', { step: id, phase: 'resumed' });
    this.startLesson(id);
  }

  coachAct(act: CoachAct) {
    const a = this.save.tutorial.active;
    if (act === 'gear' || act === 'heatmap' || act === 'well') this.setTab(act);
    else if (act === 'rules') this.setTab('rules');
    else if (act === 'fix') this.suggestFix(true);
    else if (a) {
      // OK / Fight anyway: the boss fight goes ahead with the program as it is.
      if (this.ui.hold === 'boss') this.ui.hold = null;
      this.endLesson(a, 'done');
    }
  }

  /** Tap on a glowing ghost card: place it, no picker. */
  applyGhost(g: Ghost) {
    const r = this.ui.draft.rules[g.rule];
    if (!r) return;
    if (g.slot === 'cond') r.cond = g.value as CondCard | null;
    else if (g.slot === 'action') r.action = g.value as ActionId | null;
    else r.link = g.value as LinkCard | null;
    this.ui.picker = null;
    this.edited(g.slot, 'ghost', 'tutorial');
  }

  /** "Do it for me": place the lesson's cards one by one so the player sees each land. Run stays theirs. */
  autoBuild() {
    const view = this.coach;
    if (!view?.ghosts.length) return;
    track('tutorial_step', { step: view.id, phase: 'auto' });
    this.touch();
    this.ui.picker = null;
    const ghosts = [...view.ghosts];
    ghosts.forEach((g, i) =>
      setTimeout(() => {
        this.applyGhost(g);
        if (i === ghosts.length - 1) {
          this.ui.pulseRun = true;
          this.changed(false);
        }
      }, 160 * i),
    );
  }

  /** A lesson's Run met its goal: watch it work, then show what it was worth. */
  private beginPayoff(id: LessonId, before: Program) {
    const t = this.save.tutorial;
    const O = BALANCE.onboarding;
    if (id === 'second') {
      t.phase = 'observe';
      this.observeLeft = O.observeTicks;
      return;
    }
    t.phase = 'payoff';
    this.payoffLeft = O.payoffTicks;
    this.payoffSlow = true;
    if (id === 'channel' || id === 'slot4' || id === 'summon' || id === 'loop') {
      const starved = (p: Program) => {
        const b = new Battle({ stage: this.save.stage, program: p, hero: this.hero });
        b.runToEnd();
        return Math.round(analyze(p, b.stats, b.result, b.stage, this.unlocked).manaStarved * 100);
      };
      const base = basePower();
      const px = (p: Program) => `×${(benchProgram(p, this.hero).avg / base).toFixed(1)}`;
      const [was, now] = [starved(before), starved(this.save.program)];
      this.showCompare('POWER', px(before), px(this.save.program), was !== now ? `out of mana ${was}% → ${now}%` : undefined);
    } else {
      const sub = id === 'chain' ? `+${O.challengeGold} gold bug bounty` : undefined;
      this.showCompare('BEST TICK', fmt(benchProgram(before, this.hero).best), fmt(benchProgram(this.save.program, this.hero).best), sub);
    }
    if (id === 'chain') {
      this.save.gold += O.challengeGold;
      this.save.counters.goldEarned += O.challengeGold;
    }
  }

  private showCompare(title: string, from: string, to: string, sub?: string) {
    this.ui.compare = { id: this.compareId++, title, from, to, sub };
  }

  /** Settings → Skip tutorial: everything revealed, no more hands-on lessons. Short tips still show once. */
  skipTutorial() {
    const t = this.save.tutorial;
    track('tutorial_skip', { scope: 'all', active: t.active ?? '', seconds: Math.round((Date.now() - this.sessionStart) / 1000) });
    t.graduated = true;
    t.complete = true;
    const skip = (id: LessonId) => LESSONS[id].hands || id === 'watch' || id === 'gear';
    for (const id of Object.keys(LESSONS) as LessonId[]) if (skip(id) && !t.done.includes(id)) t.done.push(id);
    if (t.active && skip(t.active)) t.active = null;
    t.phase = 'edit';
    t.parked = [];
    t.queue = t.queue.filter((q) => !skip(q));
    this.payoffLeft = 0;
    this.observeLeft = 0;
    this.toast('Tips off. How to play is in Settings.', 'info');
    this.nextLesson();
    this.changed();
  }

  /** How to play → Replay: run a hands-on lesson again from its starting program (in the draft only). */
  replayLesson(id: LessonId): boolean {
    const from = REPLAY_FROM[id];
    const target = lessonTarget(id, from);
    if (!from || !target) return false;
    if (!this.programAllowed(resizeProgram(target, Math.max(this.slots, target.rules.length))) || target.rules.length > this.slots) {
      this.toast('That lesson needs cards you haven’t unlocked yet.', 'bad');
      return false;
    }
    const t = this.save.tutorial;
    if (t.active && t.active !== id) this.resumeLesson(id);
    t.done = t.done.filter((d) => d !== id);
    t.parked = t.parked.filter((p) => p !== id);
    t.active = id;
    t.phase = 'edit';
    t.since = this.save.counters.stagesCleared;
    t.engaged = true;
    t.basis = cloneProgram(from);
    this.reveal(LESSONS[id].onStart);
    this.ui.draft = { ...resizeProgram(cloneProgram(from), this.slots), meta: this.ui.draft.meta };
    this.ui.modals = [];
    this.ui.tab = 'rules';
    track('lesson_replay', { id });
    this.changed();
    return true;
  }

  /** After a gate boss: put the build from before the boss back in the draft. */
  swapBackProgram() {
    const p = this.save.prevProgram;
    this.ui.swapBack = false;
    this.save.prevProgram = null;
    if (!p) return this.changed();
    this.ui.draft = resizeProgram(cloneProgram(p), this.slots);
    this.ui.tab = 'rules';
    this.edited('preset', 'swapback');
  }

  dismissSwapBack() {
    this.ui.swapBack = false;
    this.save.prevProgram = null;
    this.changed();
  }

  // ───────────────────────── editing ─────────────────────────

  private edited(kind: string, detail: string, source: 'player' | 'preset' | 'tutorial' | 'hint' | 'code' = 'player') {
    const t = this.save.tutorial;
    this.save.counters.edits++;
    const voluntary = source === 'player' && t.complete;
    if (voluntary) this.save.counters.voluntaryEdits++;
    if (source === 'player' && this.save.counters.edits === 1) track('first_edit', { kind, lesson: t.active ?? '' });
    if (voluntary && !t.active) track('unprompted_edit', { kind });
    track('rule_edit', { kind, detail, source, voluntary });
    // A changed draft always gets a Run button, lesson or not.
    if (this.dirty) this.reveal(['run']);
    this.ui.pulseRun = this.dirty;
    this.touch();
    this.changed();
  }

  openPicker(rule: number, slot: Slot) {
    this.ui.picker = { rule, slot };
    this.touch();
    this.changed(false);
  }
  closePicker() {
    this.ui.picker = null;
    this.changed(false);
  }

  setCond(rule: number, cond: CondCard | null) {
    this.ui.draft.rules[rule].cond = cond;
    this.ui.picker = null;
    this.edited('cond', cond ? `${cond.id}:${cond.n}` : 'none');
  }

  setAction(rule: number, action: ActionId | null) {
    this.ui.draft.rules[rule].action = action;
    this.ui.picker = null;
    this.edited('action', action ?? 'none');
  }

  setLink(rule: number, link: LinkCard | null) {
    this.ui.draft.rules[rule].link = link;
    this.ui.picker = null;
    this.edited('link', link ? `${link.id}:${link.n}` : 'none');
  }

  setMeta(meta: MetaId | null) {
    this.ui.draft.meta = meta;
    this.edited('meta', meta ?? 'none');
  }

  moveRule(i: number, dir: -1 | 1) {
    const j = i + dir;
    const rules = this.ui.draft.rules;
    if (j < 0 || j >= rules.length) return;
    [rules[i], rules[j]] = [rules[j], rules[i]];
    this.edited('move', `${i}->${j}`);
  }

  clearRule(i: number) {
    this.ui.draft.rules[i] = R(null, null);
    this.edited('clear', String(i));
  }

  revert() {
    this.ui.fixNote = null;
    this.ui.draft = cloneProgram(this.save.program);
    this.ui.pulseRun = false;
    this.changed(false);
  }

  /** Compile & run: the draft becomes the live program and the stage restarts. */
  commit() {
    if (!this.dirty) return;
    const before = this.save.program;
    // Rewriting during a gate boss: remember the old build so it can come back after the clear.
    if (this.ui.firewall && !this.save.prevProgram) this.save.prevProgram = cloneProgram(before);
    this.save.program = cloneProgram(this.ui.draft);
    this.ui.pulseRun = false;
    this.ui.fixNote = null;
    if (this.ui.hold === 'boss') this.ui.hold = null;
    this.touch();
    track('program_commit', { code: encodeBuild(this.save.program), preset: this.ui.lastPresetId ?? '' });
    const t = this.save.tutorial;
    const act = t.active;
    if (act && LESSONS[act].hands && t.phase === 'edit' && lessonMet(act, this.save.program)) this.beginPayoff(act, before);
    // Any set-aside lesson the new program satisfies is done, however the player got there.
    for (const id of [...t.parked, ...t.queue]) if (LESSONS[id].hands && lessonMet(id, this.save.program)) this.endLesson(id, 'auto');
    this.ui.lastPresetId = null;
    this.refreshOfflineRate();
    this.updatePower();
    this.runner.restart();
    this.changed();
  }

  loadPreset(id: string, source: 'player' | 'tutorial' | 'hint' = 'player') {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    const prog = resizeProgram(p.program, this.slots);
    if (!this.programAllowed(prog)) {
      this.toast(`${p.name} needs cards you haven't unlocked yet.`, 'bad');
      return;
    }
    if (!prog.meta && this.ui.draft.meta) prog.meta = this.ui.draft.meta;
    this.ui.draft = prog;
    this.ui.lastPresetId = id;
    this.save.counters.presetLoads++;
    track('preset_load', { id, source });
    this.edited('preset', id, source === 'player' ? 'preset' : source);
  }

  /** "Suggest a fix": load the strongest build for the stage you're stuck on. */
  suggestFix(bossFocus = false): string | null {
    const focus = bossFocus || this.save.wall.fails >= 2;
    const stuck = bossFocus ? this.save.stage : this.save.wall.fails >= 2 ? this.save.wall.stage : this.save.stage;
    const best = recommend(this.unlocked, this.metaSet, this.slots, this.hero, stuck, this.ui.draft.meta, focus);
    if (sameProgram(resizeProgram(best.program, this.slots), this.save.program)) {
      this.toast('Your program is already the best preset here. Try gear, or invent something better!', 'info');
      return null;
    }
    const before = this.save.program;
    const blockedBefore = this.blockedRows(before).length;
    this.loadPreset(best.id, 'hint');
    track('hint_apply', { preset: best.id, stage: stuck });
    this.ui.tab = 'rules';
    this.ui.pulseRun = true;
    // Say why, not just what: the reason this build beats the one it replaces.
    const fw = this.ui.firewall;
    const base = basePower();
    const was = benchProgram(before, this.hero).avg / base;
    const now = benchProgram(this.ui.draft, this.hero).avg / base;
    const px = (n: number) => `×${n >= 10 ? Math.round(n) : n.toFixed(1)}`;
    let why: string;
    if (fw && blockedBefore && !this.blockedRows(this.ui.draft).length) why = `No ${this.blockedNames('or')}: nothing to block.`;
    else if (now > was * 1.05) why = `POWER ${px(was)} → ${px(now)}.`;
    else why = `Best build for stage ${stuck}.`;
    this.ui.fixNote = { name: best.name, what: best.blurb, why };
    this.changed();
    return best.id;
  }

  programAllowed(p: Program): boolean {
    return cardsUsed(p).every((k) => this.isUnlocked(k)) && p.rules.length <= this.slots;
  }

  // ───────────────────────── build codes & library ─────────────────────────

  /** The draft program's build code. Pure: showing it is not an export. */
  exportCode(): string {
    return encodeBuild(this.ui.draft);
  }

  /** Call when the player actually copies or shares a code. */
  noteCodeExport(code: string) {
    this.save.counters.codeExports++;
    track('code_export', { code });
  }

  importCode(code: string): { ok: boolean; error?: string } {
    const r = decodeBuild(code);
    if (!r.ok) return { ok: false, error: r.error };
    const locked = cardsUsed(r.program).filter((k) => !this.isUnlocked(k));
    if (locked.length) {
      const names = [...new Set(locked)].map((k) => cardInfo(k).name).join(', ');
      return { ok: false, error: `Locked cards: ${names}` };
    }
    // Drop trailing empty rules only: an empty rule in the middle still matters (it breaks a chain).
    const rules = [...r.program.rules];
    while (rules.length > 1 && !rules[rules.length - 1].action && !rules[rules.length - 1].cond && !rules[rules.length - 1].link) rules.pop();
    if (rules.length > this.slots) return { ok: false, error: `Needs ${rules.length} rule slots (you have ${this.slots})` };
    const trimmed = P(rules, r.program.meta);
    this.ui.draft = resizeProgram(trimmed, this.slots);
    this.save.counters.codeImports++;
    track('code_import', { code });
    this.edited('import', code, 'code');
    return { ok: true };
  }

  saveToLibrary(name: string) {
    const code = encodeBuild(this.ui.draft);
    const lib = this.save.library.filter((b) => b.code !== code);
    lib.unshift({ name: name.trim().slice(0, 18) || `Build ${lib.length + 1}`, code });
    this.save.library = lib.slice(0, 6);
    track('build_save', { code });
    this.toast('Build saved', 'good');
    this.changed();
  }

  deleteFromLibrary(code: string) {
    this.save.library = this.save.library.filter((b) => b.code !== code);
    this.changed();
  }

  // ───────────────────────── gear ─────────────────────────

  gearCost(g: GearId): number {
    return gearCost(g, this.save[g]);
  }

  buy(g: GearId, max = false): number {
    let bought = 0;
    while (this.save.gold >= gearCost(g, this.save[g])) {
      this.save.gold -= gearCost(g, this.save[g]);
      this.save[g]++;
      bought++;
      if (!max) break;
    }
    if (bought) {
      track('gear_buy', { gear: g, level: this.save[g], bought });
      // Apply to the fight in progress so upgrades feel instant.
      const b = this.runner.battle;
      if (b && b.result === 'running') {
        const h = this.hero;
        const ratio = b.hero.hp / b.hero.maxHp;
        b.hero.damage = h.damage;
        b.hero.maxHp = h.maxHp;
        b.hero.hp = Math.max(1, h.maxHp * ratio);
      }
      const was = this.ui.power;
      this.updatePower();
      const t = this.save.tutorial;
      this.touch();
      if (t.active === 'gear' && t.phase === 'edit') {
        t.phase = 'payoff';
        this.payoffLeft = BALANCE.onboarding.payoffTicks;
        this.payoffSlow = false;
        const gearX = this.hero.damage / BALANCE.hero.baseDamage;
        this.showCompare('POWER', `×${was.toFixed(1)}`, `×${this.ui.power.toFixed(1)}`, `rules ×${this.rulesPower.toFixed(1)} · gear ×${gearX.toFixed(2)}`);
      }
      this.changed();
    }
    return bought;
  }

  // ───────────────────────── prestige ─────────────────────────

  ascend() {
    if (!this.canAscend) return;
    const s = this.save;
    const gain = this.ascendGain;
    s.insight += gain;
    s.ascends++;
    track('ascend', { from: s.bestRun, gain, total: s.insight, n: s.ascends });
    s.stage = 1;
    s.bestRun = 0;
    s.gold = 0;
    s.weapon = 0;
    s.armor = 0;
    s.wall = { stage: 0, fails: 0 };
    this.ui.modals = this.ui.modals.filter((m) => m.kind !== 'ascend');
    // One meta-rule draft per new depth milestone.
    const fresh = BALANCE.prestige.draftMilestones.filter((m) => s.bestEver >= m && !s.draftsTaken.includes(m));
    if (fresh.length && s.metas.length < 3) {
      s.draftsTaken.push(fresh[0]);
      const choices = (['echo', 'lean', 'inherit'] as MetaId[]).filter((m) => !s.metas.includes(m));
      s.pendingDraft = choices;
      this.ui.modals.push({ kind: 'draft', choices });
    }
    if (this.save.tutorial.active === 'ascend') this.endLesson('ascend', 'done');
    this.updatePower();
    this.toast(`Ascended! Insight ${s.insight}: all damage ×${insightMult(s.insight).toFixed(2)}`, 'good');
    this.refreshOfflineRate();
    this.persist();
    this.runner.restart();
    this.changed();
  }

  pickMeta(m: MetaId) {
    if (!this.save.metas.includes(m)) this.save.metas.push(m);
    this.save.pendingDraft = null;
    this.ui.modals = this.ui.modals.filter((x) => x.kind !== 'draft');
    // Equip it straight away: the run just restarted, and a fresh meta-rule should be felt at once.
    this.save.program = { ...cloneProgram(this.save.program), meta: m };
    this.ui.draft = { ...cloneProgram(this.ui.draft), meta: m };
    track('meta_pick', { meta: m });
    this.updatePower();
    this.toast(`${cardInfo(`m:${m}`).name} is live. Swap meta-rules any time in the Rules tab.`, 'good');
    this.ui.tab = 'rules';
    this.persist();
    this.runner.restart();
    this.changed();
  }

  // ───────────────────────── offline ─────────────────────────

  refreshOfflineRate() {
    const best = Math.max(1, this.save.bestRun);
    const r = offlineRatePerMinute(best, this.save.program, this.hero);
    this.save.offline = { rate: r.rate, stage: r.stage };
    this.clearsSinceRate = 0;
  }

  checkOffline(elapsedMs: number) {
    // Mark this away time as counted, so a later visibility event can't pay it again.
    this.save.lastSeen = Date.now();
    const r = offlineReward(this.save.offline.rate, elapsedMs);
    if (r.gold <= 0) return;
    const pending = this.save.pendingOffline;
    if (r.minutes < BALANCE.offline.quietMinutes && !pending) {
      // A quick app switch pays quietly; the full modal is for real time away.
      this.save.gold += r.gold;
      this.save.counters.goldEarned += r.gold;
      track('offline_claim', { gold: r.gold, quiet: true });
      this.toast(`+${fmt(r.gold)} gold while away`, 'good');
    } else {
      // Add to any gold still waiting to be collected, and save it so a reload can't lose it.
      const total = {
        gold: (pending?.gold ?? 0) + r.gold,
        minutes: (pending?.minutes ?? 0) + r.minutes,
        capped: (pending?.capped ?? false) || r.capped,
      };
      this.save.pendingOffline = total;
      this.ui.modals = [{ kind: 'offline', ...total }, ...this.ui.modals.filter((m) => m.kind !== 'offline')];
      this.persist();
    }
    this.changed(false);
  }

  claimOffline() {
    const gold = this.save.pendingOffline?.gold ?? 0;
    this.save.pendingOffline = null;
    this.save.gold += gold;
    this.save.counters.goldEarned += gold;
    track('offline_claim', { gold });
    this.ui.modals = this.ui.modals.filter((m) => m.kind !== 'offline');
    this.maybeCoachGear();
    this.changed();
  }

  /** Call when the page is hidden / shown so away-time pays out. */
  onVisibility(hidden: boolean) {
    if (hidden) {
      this.persist();
      track('session_end', { seconds: Math.round((Date.now() - this.sessionStart) / 1000), stage: this.save.stage });
    } else {
      const away = Date.now() - this.save.lastSeen;
      this.sessionStart = Date.now();
      this.checkOffline(away);
      this.save.lastSeen = Date.now();
      this.changed();
    }
  }

  answerSurvey(answer: 'very' | 'somewhat' | 'not' | 'skip') {
    this.save.surveyDone = true;
    track('survey_answer', { answer, sessions: this.save.counters.sessions, bestEver: this.save.bestEver, voluntaryEdits: this.save.counters.voluntaryEdits });
    this.ui.modals = this.ui.modals.filter((m) => m.kind !== 'survey');
    if (answer !== 'skip') this.toast('Thanks! That helps a lot.', 'good');
    this.changed();
  }

  // ───────────────────────── ui ─────────────────────────

  setTab(t: Tab) {
    this.ui.tab = t;
    this.ui.picker = null;
    if (t === 'heatmap') track('heatmap_open', { stage: this.save.stage });
    this.touch();
    const a = this.save.tutorial.active;
    if ((a === 'heatmap' && t === 'heatmap') || (a === 'ascend' && t === 'well')) this.endLesson(a, 'done');
    if (a === 'gear' && t === 'rules' && this.save.tutorial.phase === 'payoff') this.endLesson(a, 'done');
    this.changed(false);
  }

  openModal(m: Modal) {
    this.ui.modals.push(m);
    this.changed(false);
  }

  closeModal() {
    this.ui.modals.shift();
    this.changed(false);
  }

  toast(text: string, tone: Toast['tone'] = 'info') {
    const t = { id: toastId++, text, tone };
    this.ui.toasts = [...this.ui.toasts.slice(-2), t];
    setTimeout(() => {
      this.ui.toasts = this.ui.toasts.filter((x) => x.id !== t.id);
      this.changed(false);
    }, 3800);
    this.changed(false);
  }

  setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.save.settings[k] = v;
    if (k === 'speed') this.runner.speed = v as number;
    this.changed();
  }

  cycleSpeed() {
    const next = ((this.save.settings.speed % 3) + 1) as 1 | 2 | 3;
    this.setSetting('speed', next);
  }

  resetSave() {
    this.wiping = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    track('save_reset', { bestEver: this.save.bestEver, ascends: this.save.ascends });
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  }

  /** Text names for cards, shared with UI. */
  static condLabel(c: CondCard): string {
    const info = CONDITIONS[c.id];
    return info.params && info.paramLabel ? `${info.name} ${info.paramLabel(c.n)}` : info.name;
  }
  static linkLabel(l: LinkCard): string {
    const info = LINKS[l.id];
    return info.params && info.paramLabel ? `${info.name} ${info.paramLabel(l.n)}` : info.name;
  }
  static actionLabel(a: ActionId): string {
    return ACTIONS[a].name;
  }
  static firewallFor = firewallFor;
}

