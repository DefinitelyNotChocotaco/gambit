import { useEffect, useRef, type ReactNode } from 'react';
import { ACTIONS, BALANCE, CONDITIONS, LINKS, METAS, blockedCards, chainMult, sameProgram, type CardKey, type Heat, type Rule } from '../sim';
import { fmtMult } from '../game/format';
import { ghostIcon, type Ghost, type Slot } from '../game/tutorial';
import { Coach, CoachChips } from './Coach';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

function condCaption(r: Rule): string {
  if (!r.cond) return 'no condition';
  const info = CONDITIONS[r.cond.id];
  return info.params && info.paramLabel ? `${info.name} ${info.paramLabel(r.cond.n)}` : info.name;
}

function linkCaption(r: Rule): string {
  if (!r.link) return '';
  const info = LINKS[r.link.id];
  return info.params && info.paramLabel ? `${info.name} ${info.paramLabel(r.link.n)}` : info.name;
}

/** The card a lesson wants in a slot that already holds one: a small badge in the corner, the old card stays visible. */
function GhostBadge({ g }: { g: Ghost }) {
  const { icon } = ghostIcon(g);
  return <span className="todo-badge">{icon ? <Icon id={icon} scale={2} /> : '—'}</span>;
}

/** A faint card sitting in an empty slot the lesson wants filled. Tapping the slot opens the picker. */
function GhostFace({ g }: { g: Ghost }) {
  const { icon, label } = ghostIcon(g);
  return (
    <span className="ghost-face">
      {icon ? <Icon id={icon} scale={3} /> : <span className="plus">—</span>}
      <span>{label}</span>
    </span>
  );
}

export function RulesPanel() {
  const game = useGame();
  const draft = game.ui.draft;
  const committed = game.save.program;
  // Per-rule stats only for the program that produced them: right after Run, the last report is the old program's.
  const last = game.save.lastReport;
  const analysis = game.ui.live ?? (last && sameProgram(last.program, committed) ? game.ui.report : null);
  const dirty = game.dirty;
  const picker = game.ui.picker;
  const ownedMetas = game.save.metas;
  const coach = game.coach;
  const ghosts = coach?.glow ? coach.ghosts : [];
  const ghostAt = (i: number, slot: Slot) => ghosts.find((g) => g.rule === i && g.slot === slot);
  const blocked = new Set(game.blockedRows(committed));
  // Cards the gate boss ignores get a ⊘ on the card itself, so it's clear which card is the problem.
  const nope = new Set<CardKey>(game.ui.firewall ? blockedCards(game.ui.firewall) : []);
  const slotKey = (r: Rule, slot: Slot): CardKey | null =>
    slot === 'cond' ? (r.cond ? `c:${r.cond.id}` : null) : slot === 'action' ? (r.action ? `a:${r.action}` : null) : r.link ? `l:${r.link.id}` : null;
  const rows = game.visibleRows;
  const show = {
    if: game.shown('if'),
    link: game.shown('link'),
    trash: game.shown('trash'),
    arrows: game.shown('arrows'),
    stats: game.shown('stats'),
    counter: game.shown('counter'),
    run: game.shown('run'),
    suggest: game.shown('suggest'),
    revert: game.shown('revert') && dirty,
  };
  // Static chain step of each rule if the chain runs from the top uninterrupted.
  const steps: number[] = [];
  draft.rules.forEach((r, i) => {
    const prev = draft.rules[i - 1];
    steps[i] = i > 0 && prev?.action && prev.link?.id === 'chain' && r.action ? steps[i - 1] + 1 : 1;
  });

  // Something visibly happens every turn: the rule that runs flashes and its counter pops; when two rules run in
  // the same turn, the chain link between them flashes too. A rule that never runs sits dimmed at a red ×0.
  // All of it is direct DOM work (class toggles, text node values): no React render per tick.
  const rowEls = useRef<(HTMLDivElement | null)[]>([]);
  const linkEls = useRef<(HTMLDivElement | null)[]>([]);
  const countEls = useRef<(HTMLSpanElement | null)[]>([]);
  const counts = useRef<number[]>(committed.rules.map((_, i) => game.ui.live?.rules[i]?.fires ?? 0));
  const turns = useRef(game.ui.live?.ticks ?? 0);
  useEffect(() => {
    const flash = (el: HTMLElement | null | undefined, cls = 'fire') => {
      if (!el) return;
      el.classList.remove(cls);
      void el.offsetWidth; // restart the animation
      el.classList.add(cls);
    };
    const paint = (i: number, pop: boolean) => {
      const el = countEls.current[i];
      const text = el?.firstChild;
      if (!el || !text) return;
      const n = counts.current[i] ?? 0;
      text.nodeValue = `×${n}`;
      el.classList.toggle('zero', n === 0 && turns.current >= BALANCE.onboarding.observeTicks);
      if (pop) flash(el, 'pop');
    };
    return game.runner.subscribe((e) => {
      if (e.t === 'battleStart') {
        counts.current = e.battle.program.rules.map(() => 0);
        turns.current = 0;
        countEls.current.forEach((_, i) => paint(i, false));
        return;
      }
      if (e.t !== 'tick') return;
      turns.current = e.tick;
      for (const ev of e.events) {
        if (ev.t !== 'act') continue;
        counts.current[ev.rule] = (counts.current[ev.rule] ?? 0) + 1;
        paint(ev.rule, true);
        flash(rowEls.current[ev.rule]);
        if (ev.chainPos > 1) flash(linkEls.current[ev.rule - 1]);
      }
      if (e.tick === BALANCE.onboarding.observeTicks) countEls.current.forEach((_, i) => paint(i, false));
    });
  }, [game]);
  const zeroAt = (i: number) => (counts.current[i] ?? 0) === 0 && turns.current >= BALANCE.onboarding.observeTicks;

  const slotButton = (i: number, slot: Slot, className: string, label: string, body: ReactNode) => {
    const g = ghostAt(i, slot);
    // The lesson's next slot glows; the others it will change get a quiet outline. A card that is already there
    // stays visible, with the card it becomes in a corner badge. Only an empty slot shows the faint new card.
    const current = !!g && ghosts[0] === g;
    const sel = picker?.rule === i && picker.slot === slot;
    const r = draft.rules[i];
    const k = slotKey(r, slot);
    const was = committed.rules[i] ? slotKey(committed.rules[i], slot) : null;
    const changed = dirty && k !== was && !g;
    const blockedCard = !!k && nope.has(k);
    return (
      <button
        className={`slot ${slot} ${className} ${sel ? 'selected' : ''} ${g ? 'ghosted' : ''} ${current ? 'current' : ''} ${changed ? 'changed' : ''} ${blockedCard ? 'nope' : ''}`}
        data-coach={`r${i}-${slot}`}
        onClick={() => {
          // A glowing slot opens the picker like any other: the lesson points at the right card there.
          sfx('uiTap');
          game.openPicker(i, slot);
        }}
        aria-label={label}
      >
        <span className="tag">{slot === 'cond' ? 'IF' : slot === 'action' ? 'THEN' : 'LINK'}</span>
        {g && !k ? <GhostFace g={g} /> : body}
        {g && k && <GhostBadge g={g} />}
        {blockedCard && <span className="nope-mark" aria-label="No effect on this boss">⊘</span>}
      </button>
    );
  };

  const footer = [show.revert, show.suggest, show.run].filter(Boolean).length;

  return (
    <>
      <div className="panel-body">
        <Coach />
        <CoachChips />
        <div className="panel-title">
          <h2>Program</h2>
          {show.counter && (
            <span>
              {draft.rules.filter((r) => r.action).length}/{draft.rules.length} rules · in priority order
            </span>
          )}
        </div>

        {ownedMetas.length > 0 && (
          <div className="meta-row">
            <b>Meta</b>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {ownedMetas.map((m) => (
                <button
                  key={m}
                  className={`chip ${draft.meta === m ? 'on' : ''}`}
                  onClick={() => {
                    sfx('uiPlace');
                    game.setMeta(draft.meta === m ? null : m);
                  }}
                  title={METAS[m].text}
                >
                  <span className="row" style={{ gap: 3 }}>
                    <Icon id={METAS[m].icon} scale={1} />
                    {METAS[m].name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="rules">
          {draft.rules.slice(0, rows).map((r, i) => {
            const rep = analysis?.rules[i];
            const heat: Heat = rep ? rep.heat : r.action ? 'cold' : 'empty';
            const sameAsLive = JSON.stringify(committed.rules[i]) === JSON.stringify(r);
            const showStats = show.stats && !!rep && sameAsLive && !!r.action && rep.fires > 0;
            const isBlocked = blocked.has(i) && sameAsLive;
            const next = i < rows - 1;
            return (
              <div key={i} style={{ display: 'contents' }}>
                <div
                  className={`rule ${sameAsLive ? '' : 'dirty'} ${isBlocked ? 'blocked' : ''}`}
                  data-coach={`r${i}-row`}
                  ref={(el) => {
                    rowEls.current[i] = el;
                  }}
                >
                  <div className={`rule-heat heat-${showStats ? heat : 'empty'}`} />
                  <div className="rule-num">
                    <span>{i + 1}</span>
                    {/* Clear sits apart from the move buttons, so a slip never wipes a rule. */}
                    {show.trash && (
                      <button
                        className="icon-btn trash"
                        disabled={!r.action && !r.cond && !r.link}
                        onClick={() => {
                          sfx('uiRemove');
                          game.clearRule(i);
                        }}
                        aria-label={`Clear rule ${i + 1}`}
                      >
                        <Icon id="i_trash" scale={2} />
                      </button>
                    )}
                  </div>
                  <div className="rule-cards">
                    {show.if && (
                      <>
                        {slotButton(
                          i,
                          'cond',
                          r.cond ? '' : 'always',
                          `Rule ${i + 1} If: ${condCaption(r)}`,
                          <>
                            {r.cond ? (
                              <>
                                <Icon id={CONDITIONS[r.cond.id].icon} scale={3} />
                                <span>{condCaption(r)}</span>
                              </>
                            ) : (
                              <span style={{ fontSize: 16 }}>—</span>
                            )}
                          </>,
                        )}
                        <span className="arrow">→</span>
                      </>
                    )}
                    {slotButton(
                      i,
                      'action',
                      r.action ? '' : 'empty',
                      `Rule ${i + 1} Then: ${r.action ? ACTIONS[r.action].name : 'empty'}`,
                      r.action ? (
                        <>
                          <Icon id={ACTIONS[r.action].icon} scale={3} />
                          <span>{ACTIONS[r.action].name}</span>
                          {ACTIONS[r.action].cost ? <span className="mana-cost">{ACTIONS[r.action].cost}</span> : null}
                          {steps[i] > 1 && <span className="step-badge">{fmtMult(chainMult(steps[i], draft.meta))}</span>}
                        </>
                      ) : (
                        <>
                          <span className="plus">+</span>
                          <span>Add</span>
                        </>
                      ),
                    )}
                    {show.link &&
                      slotButton(
                        i,
                        'link',
                        r.link ? '' : 'empty',
                        `Rule ${i + 1} Link: ${r.link ? linkCaption(r) : 'none'}`,
                        r.link ? (
                          <>
                            <Icon id={LINKS[r.link.id].icon} scale={3} />
                            <span>{linkCaption(r)}</span>
                          </>
                        ) : (
                          <span style={{ fontSize: 16 }}>—</span>
                        ),
                      )}
                  </div>
                  {show.arrows && (
                    <div className="rule-menu">
                      <button
                        className="icon-btn"
                        disabled={i === 0}
                        onClick={() => {
                          sfx('uiTap');
                          game.moveRule(i, -1);
                        }}
                        aria-label="Move up"
                      >
                        <Icon id="i_up" scale={2} />
                      </button>
                      <button
                        className="icon-btn"
                        disabled={!next}
                        onClick={() => {
                          sfx('uiTap');
                          game.moveRule(i, 1);
                        }}
                        aria-label="Move down"
                      >
                        <Icon id="i_down" scale={2} />
                      </button>
                    </div>
                  )}
                  {/* Turns this fight: pops each time the rule runs. Red ×0 (and the rule dims) if it never does. */}
                  {r.action && sameAsLive && (
                    <span
                      className={zeroAt(i) ? 'turns zero' : 'turns'}
                      data-coach={`r${i}-turns`}
                      aria-label="times used this fight"
                      ref={(el) => {
                        countEls.current[i] = el;
                      }}
                    >
                      {`×${counts.current[i] ?? 0}`}
                    </span>
                  )}
                  {isBlocked && <div className="rule-note blocked">⊘ No effect on this boss</div>}
                  {showStats && rep && (
                    <div className="rule-stat">
                      <span>
                        used <b>{rep.fires}×</b>
                      </span>
                      <span>
                        <b>{Math.round(rep.share * 100)}%</b> of damage
                      </span>
                      {rep.maxChainPos > 1 && (
                        <span>
                          chain step <b>{rep.maxChainPos}</b>
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {r.link && next && (
                  <div
                    className={`chain-link ${r.link.id}`}
                    ref={(el) => {
                      linkEls.current[i] = el;
                    }}
                  >
                    <span>{r.link.id === 'chain' ? `CHAIN ↓ ×${BALANCE.chain.base}` : r.link.id === 'else' ? 'ELSE ↓' : `LOOP ×${r.link.n} ↺`}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {show.counter && game.nextUnlock?.slots && (
          <p className="dirty-note">
            Rule slot {game.nextUnlock.slots} unlocks at stage {game.nextUnlock.stage}
          </p>
        )}
      </div>
      {footer > 0 && (
        <div className="rules-footer" style={{ gridTemplateColumns: [show.revert && '1fr', show.suggest && '1fr', show.run && '1.6fr'].filter(Boolean).join(' ') }}>
          {show.revert && (
            <button
              className="btn small ghost"
              onClick={() => {
                sfx('uiRemove');
                game.revert();
              }}
            >
              Revert
            </button>
          )}
          {show.suggest && (
            <button
              className="btn small"
              onClick={() => {
                sfx('uiTap');
                game.suggestFix();
              }}
            >
              <Icon id="i_wand" scale={1} />
              Suggest
            </button>
          )}
          {show.run && (
            <button
              className={`btn go ${game.ui.pulseRun && dirty ? 'pulse' : ''}`}
              data-coach="run"
              disabled={!dirty}
              onClick={() => {
                sfx('uiPlace');
                game.commit();
              }}
            >
              <Icon id="i_play" scale={2} />
              {dirty ? 'Run' : 'Running'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
