import { useEffect, useRef, useState } from 'react';
import { fmt } from '../game/format';
import { insightMult } from '../sim';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

function useCountUp(target: number): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    if (a === target) return;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 420);
      const v = a + (target - a) * (1 - Math.pow(1 - k, 3));
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target]);
  return shown;
}

export function Hud({ bump }: { bump: number }) {
  const game = useGame();
  const s = game.save;
  const gold = useCountUp(s.gold);
  const [kills, setKills] = useState({ k: 0, total: 0, boss: false, stage: s.stage });

  useEffect(() => {
    return game.runner.subscribe((e) => {
      if (e.t === 'battleStart') setKills({ k: 0, total: e.battle.totalEnemies, boss: e.boss, stage: e.stage });
      else if (e.t === 'tick' && e.events.some((x) => x.t === 'die')) setKills((p) => ({ ...p, k: e.battle.stats.kills }));
    });
  }, [game]);

  const walled = s.wall.fails >= 3;
  const p = game.ui.power;
  const power = p >= 10 ? String(Math.round(p)) : p.toFixed(1);
  return (
    <div className="hud">
      <div className="hud-left">
        <div className={`hud-pill hud-gold ${bump ? 'bump' : ''}`} key={`gold-${bump}`} id="coin-target">
          <Icon id="i_gold" scale={2} />
          {fmt(gold)}
        </div>
        {game.shown('power') && (
          <button
            className="hud-pill hud-power"
            key={`power-${power}`}
            onClick={() => {
              sfx('uiTap');
              game.toast(`POWER ×${power}: your damage vs. Strike alone with no gear.`, 'info');
            }}
            aria-label={`Power ×${power}`}
          >
            <Icon id="i_power" scale={1} />×{power}
          </button>
        )}
        {s.insight > 0 && (
          <div className="hud-pill hud-insight" title="Insight: permanent damage multiplier">
            <Icon id="i_insight" scale={1} />×{insightMult(s.insight).toFixed(1)}
          </div>
        )}
      </div>
      <button
        className={`hud-pill hud-stage ${kills.boss ? 'boss' : ''}`}
        onClick={() => {
          if (!game.shown('heatmap')) return;
          sfx('uiTap');
          game.setTab('heatmap');
        }}
      >
        <span className="label">{kills.boss ? 'GATE BOSS' : 'STAGE'}</span>
        <span className="num">{kills.stage}</span>
        <span className="kill-dots">
          {Array.from({ length: kills.total }, (_, i) => (
            <span key={i} className={`${i < kills.k ? 'on' : ''} ${kills.boss && i === kills.total - 1 ? 'boss' : ''}`} />
          ))}
        </span>
        {walled && <span className="wall-chip">WALL ×{s.wall.fails}</span>}
      </button>
      {game.ui.slowmo && <div className="slowmo-tag">SLOW-MO · EDITING</div>}
      <div className="hud-right">
        {game.shown('speed') && (
        <button
          className="hud-pill hud-btn"
          onClick={() => {
            sfx('uiTap');
            game.cycleSpeed();
          }}
          aria-label="Game speed"
        >
          <Icon id="i_speed" scale={2} />×{s.settings.speed}
        </button>
        )}
        <button
          className="hud-pill hud-btn"
          onClick={() => {
            sfx('uiTap');
            game.openModal({ kind: 'settings' });
          }}
          aria-label="Settings"
        >
          <Icon id="i_gear" scale={2} />
        </button>
      </div>
    </div>
  );
}
