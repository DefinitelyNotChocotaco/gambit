import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LESSONS } from '../game/tutorial';
import { BALANCE } from '../sim';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

/** The coach line: at most two short lines at the top of the panel, never a paragraph. */
export function Coach() {
  const game = useGame();
  const v = game.coach;
  const phase = game.save.tutorial.phase;
  const [offer, setOffer] = useState(false);
  const key = v ? `${v.id}|${v.line1}|${v.anchor ?? ''}` : '';
  // "Do it for me" waits a few seconds on each step: the player gets the first go.
  useEffect(() => {
    setOffer(false);
    if (!v?.doIt || v.doItNow) return;
    const h = setTimeout(() => setOffer(true), BALANCE.onboarding.autoOfferSeconds * 1000);
    return () => clearTimeout(h);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return null;
  const showDoIt = !!v.doIt && v.ghosts.length > 0 && (offer || v.doItNow);
  return (
    <div className={`coach-line ${v.win ? 'win' : ''}`} role="status" key={v.id}>
      <Icon id={v.win ? 'i_star' : 'i_wand'} scale={2} />
      <div className="txt">
        <b>{v.line1}</b>
        {v.line2 && <span>{v.line2}</span>}
      </div>
      <div className="acts">
        {showDoIt && (
          <button
            className="btn small cyan"
            onClick={() => {
              sfx('uiPlace');
              game.autoBuild();
            }}
          >
            {v.doIt}
          </button>
        )}
        {v.cta && (
          <button
            className="btn small cyan"
            onClick={() => {
              sfx('uiTap');
              game.coachAct(v.cta!.act);
            }}
          >
            {v.cta.label}
          </button>
        )}
        {v.alt && (
          <button
            className="btn small ghost"
            onClick={() => {
              sfx('uiTap');
              game.coachAct(v.alt!.act);
            }}
          >
            {v.alt.label}
          </button>
        )}
        {v.skipAll && (
          <button
            className="link-btn"
            onClick={() => {
              sfx('uiTap');
              game.skipTutorial();
            }}
          >
            Skip tips
          </button>
        )}
        {!v.win && !v.skipAll && phase === 'edit' && (
          <button
            className="icon-btn later"
            onClick={() => {
              sfx('uiTap');
              game.parkLesson();
            }}
            aria-label="Later"
          >
            <Icon id="i_close" scale={1} />
          </button>
        )}
      </div>
    </div>
  );
}

/** Set-aside lessons, a quietly delivered unlock, and the post-boss swap-back: one-line chips in Rules. */
export function CoachChips() {
  const game = useGame();
  const parked = game.save.tutorial.parked;
  const u = game.ui.newUnlock;
  const note = game.dirty && game.coach?.id !== 'firewall' ? game.ui.fixNote : null;
  if (!parked.length && !u && !game.ui.swapBack && !note) return null;
  return (
    <div className="coach-chips">
      {note && (
        <div className="fix-note" role="status">
          <Icon id="i_wand" scale={2} />
          <div>
            <b>Loaded {note.name}.</b>
            <span>{note.why} Press Run.</span>
          </div>
        </div>
      )}
      {u && (
        <button
          className="lesson-chip new"
          onClick={() => {
            sfx('uiTap');
            game.openNewUnlock();
          }}
        >
          <Icon id="i_star" scale={1} />
          New: {u.title}
        </button>
      )}
      {parked.map((id) => (
        <button
          key={id}
          className="lesson-chip"
          onClick={() => {
            sfx('uiTap');
            game.resumeLesson(id);
          }}
        >
          <Icon id="i_wand" scale={1} />
          {LESSONS[id].chip}
        </button>
      ))}
      {game.ui.swapBack && (
        <span className="lesson-chip swap">
          <button
            onClick={() => {
              sfx('uiPlace');
              game.swapBackProgram();
            }}
          >
            <Icon id="i_rules" scale={1} />
            Swap back to your last build?
          </button>
          <button className="x" onClick={() => game.dismissSwapBack()} aria-label="No thanks">
            <Icon id="i_close" scale={1} />
          </button>
        </span>
      )}
    </div>
  );
}

/** Dims the panel around the control a lesson is about, with a bobbing pixel hand. Taps pass straight through. */
/** How long the spotlight rests on a view's preAnchor (the problem) before moving to its anchor (the fix). */
const PRE_ANCHOR_MS = 2500;

export function Spotlight() {
  const game = useGame();
  const v = game.coach;
  const [pre, setPre] = useState(false);
  const preKey = v?.preAnchor ? `${v.id}|${v.line1}|${v.preAnchor}` : '';
  useEffect(() => {
    if (!preKey) {
      setPre(false);
      return;
    }
    setPre(true);
    const h = setTimeout(() => setPre(false), PRE_ANCHOR_MS);
    return () => clearTimeout(h);
  }, [preKey]);
  const anchor = pre && v?.preAnchor ? v.preAnchor : v?.anchor;
  const hole = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!anchor) return;
    const sel = `[data-coach="${CSS.escape(anchor)}"]`;
    const first = document.querySelector<HTMLElement>(sel);
    first?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    let raf = 0;
    // Measure every frame while a lesson points at something: rows slide in and the list scrolls.
    const place = () => {
      raf = requestAnimationFrame(place);
      const h = hole.current;
      const p = h?.parentElement;
      const el = document.querySelector<HTMLElement>(sel);
      if (!h || !p || !hand.current) return;
      if (!el || !el.offsetParent) {
        h.style.opacity = '0';
        hand.current.style.opacity = '0';
        return;
      }
      const a = el.getBoundingClientRect();
      const b = p.getBoundingClientRect();
      const x = a.left - b.left;
      const y = a.top - b.top;
      h.style.opacity = '1';
      h.style.transform = `translate(${x - 3}px, ${y - 3}px)`;
      h.style.width = `${a.width + 6}px`;
      h.style.height = `${a.height + 6}px`;
      // The hand sits under the target pointing up, or above it pointing down near the bottom edge.
      const below = y + a.height + 44 < b.height;
      hand.current.style.opacity = '1';
      hand.current.style.transform = `translate(${x + a.width / 2 - 8}px, ${below ? y + a.height - 6 : y - 34}px) scaleY(${below ? 1 : -1})`;
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [anchor]);

  if (!anchor) return null;
  return (
    <div className="spotlight" aria-hidden>
      <div className="spot-hole" ref={hole} />
      <div className="spot-hand" ref={hand}>
        <div className="bob">
          <Icon id="i_hand" scale={3} />
        </div>
      </div>
    </div>
  );
}

export function Toasts() {
  const game = useGame();
  return (
    <div className="toasts">
      {game.ui.toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
