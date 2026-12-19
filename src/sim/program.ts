// Helpers for building and comparing programs.
import type { ActionId, CardKey, CondCard, LinkCard, MetaId, Program, Rule } from './types';

export function emptyRule(): Rule {
  return { cond: null, action: null, link: null };
}

export function emptyProgram(slots: number): Program {
  return { rules: Array.from({ length: slots }, emptyRule), meta: null };
}

export function cloneProgram(p: Program): Program {
  return {
    meta: p.meta,
    rules: p.rules.map((r) => ({
      cond: r.cond ? { ...r.cond } : null,
      action: r.action,
      link: r.link ? { ...r.link } : null,
    })),
  };
}

export function resizeProgram(p: Program, slots: number): Program {
  const q = cloneProgram(p);
  while (q.rules.length < slots) q.rules.push(emptyRule());
  if (q.rules.length > slots) q.rules = q.rules.slice(0, slots);
  return q;
}

export function sameProgram(a: Program, b: Program): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Every card a program uses, so we can check it against unlocks. */
export function cardsUsed(p: Program): CardKey[] {
  const out: CardKey[] = [];
  for (const r of p.rules) {
    if (r.cond) out.push(`c:${r.cond.id}`);
    if (r.action) out.push(`a:${r.action}`);
    if (r.link) out.push(`l:${r.link.id}`);
  }
  if (p.meta) out.push(`m:${p.meta}`);
  return out;
}

export function usesOnly(p: Program, unlocked: Set<CardKey>, metas: Set<MetaId>): boolean {
  return cardsUsed(p).every((k) => (k.startsWith('m:') ? metas.has(k.slice(2) as MetaId) : unlocked.has(k)));
}

// Compact constructors used by presets and tests: R('frozen', 'shatter', 'chain').
export function C(id: CondCard['id'], n = 0): CondCard {
  return { id, n };
}
export function L(id: LinkCard['id'], n = 0): LinkCard {
  return { id, n };
}
export function R(cond: CondCard | CondCard['id'] | null, action: ActionId | null, link?: LinkCard | LinkCard['id'] | null): Rule {
  return {
    cond: typeof cond === 'string' ? { id: cond, n: 0 } : cond,
    action,
    link: typeof link === 'string' ? { id: link, n: link === 'loop' ? 1 : 0 } : link ?? null,
  };
}
export function P(rules: Rule[], meta: MetaId | null = null): Program {
  return { rules, meta };
}
