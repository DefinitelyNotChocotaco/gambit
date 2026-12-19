// Local analytics log. Event names map to the prototype test plan's pass bars; a PostHog
// adapter can forward `track` later without touching call sites.
export type EventName =
  | 'session_start'
  | 'session_end'
  | 'tutorial_step'
  | 'tutorial_complete'
  | 'rule_edit'
  | 'program_commit'
  | 'preset_load'
  | 'hint_apply'
  | 'heatmap_open'
  | 'code_export'
  | 'code_import'
  | 'build_save'
  | 'stage_clear'
  | 'stage_fail'
  | 'wall_hit'
  | 'gear_buy'
  | 'ascend'
  | 'meta_pick'
  | 'offline_claim'
  | 'unlock'
  | 'survey_answer'
  | 'save_reset'
  // first-session funnel (docs/tutorial-plan.md §8)
  | 'first_edit'
  | 'first_chain'
  | 'first_3chain'
  | 'unprompted_edit'
  | 'ui_reveal'
  | 'tutorial_skip'
  | 'lesson_replay'
  | 'howto_open'
  | 'compare_shown'
  | 'debrief_choice';

export interface LoggedEvent {
  e: EventName;
  at: number;
  p?: Record<string, string | number | boolean | null>;
}

const KEY = 'gambit.events.v1';
const MAX = 600;
let buffer: LoggedEvent[] | null = null;
type Sink = (ev: LoggedEvent) => void;
const sinks: Sink[] = [];

function load(): LoggedEvent[] {
  if (buffer) return buffer;
  try {
    buffer = JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    buffer = [];
  }
  return buffer!;
}

let flushTimer: ReturnType<typeof setTimeout> | null = null;
function flush() {
  flushTimer = null;
  try {
    localStorage.setItem(KEY, JSON.stringify(load().slice(-MAX)));
  } catch {
    /* storage full or unavailable: analytics must never break the game */
  }
}

export function track(e: EventName, p?: LoggedEvent['p']): void {
  const ev: LoggedEvent = { e, at: Date.now(), p };
  const b = load();
  b.push(ev);
  if (b.length > MAX * 1.2) b.splice(0, b.length - MAX);
  if (!flushTimer) flushTimer = setTimeout(flush, 2000);
  for (const s of sinks) {
    try {
      s(ev);
    } catch {
      /* ignore */
    }
  }
  if (import.meta.env?.DEV) console.debug('[track]', e, p ?? '');
}

/** Forward events elsewhere (e.g. PostHog) without changing call sites. */
export function addSink(s: Sink): void {
  sinks.push(s);
}

export function recentEvents(): LoggedEvent[] {
  return load().slice();
}

export function flushEvents(): void {
  flush();
}
