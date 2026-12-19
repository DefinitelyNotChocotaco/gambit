import { useEffect, useState } from 'react';
import { track } from '../analytics/events';
import { useGame } from './useGame';

/** Before → after, over the battle, for a few seconds after a lesson's Run or a gear buy. */
export function CompareChip() {
  const game = useGame();
  const c = game.ui.compare;
  const [live, setLive] = useState<number | null>(null);
  useEffect(() => {
    if (!c) return;
    setLive(c.id);
    track('compare_shown', { title: c.title, from: c.from, to: c.to });
    const h = setTimeout(() => setLive(null), 4200);
    return () => clearTimeout(h);
  }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c || live !== c.id) return null;
  return (
    <div className="compare-chip" key={c.id} role="status">
      <div className="t">{c.title}</div>
      <div className="v">
        <span className="from">{c.from}</span>
        <span className="to-arrow">→</span>
        <b>{c.to}</b>
      </div>
      {c.sub && <div className="s">{c.sub}</div>}
    </div>
  );
}
