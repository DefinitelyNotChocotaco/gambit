import { useState } from 'react';
import { fmt } from '../game/format';
import { ACTIONS, CONDITIONS, LINKS, type RuleReport } from '../sim';
import { Coach } from './Coach';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

/** Why a rule that never ran never ran, in plain words. */
function unusedReason(rr: RuleReport): string {
  if (rr.topFail === 'cond') return 'never used: its IF was never true';
  if (rr.topFail === 'mana') return 'never used: not enough mana';
  if (rr.topFail === 'used') return 'never used: that action already ran this turn';
  return 'never used: a rule above always went first';
}

/** The fight report (tab "Report"): what each rule did, as bars and sentences. No colour code to learn. */
export function HeatmapPanel() {
  const game = useGame();
  const [mode, setMode] = useState<'live' | 'last'>('live');
  const [moreHints, setMoreHints] = useState(false);
  const live = game.ui.live;
  const last = game.ui.report;
  const a = mode === 'live' ? live ?? last : last ?? live;
  const showingLive = a === live && !!live;
  const rep = game.save.lastReport;
  const program = showingLive ? game.save.program : rep?.program ?? game.save.program;
  const summary = showingLive
    ? `Stage ${game.ui.liveStage} · fight in progress`
    : rep
      ? `Stage ${rep.stage} · ${rep.result === 'clear' ? 'cleared' : 'failed'} · ${rep.stats.kills} bug${rep.stats.kills === 1 ? '' : 's'} beaten`
      : '';
  const top = a ? Math.max(0.0001, ...a.rules.map((r) => r.share)) : 1;

  return (
    <div className="panel-body">
      <Coach />
      <div className="panel-title">
        <h2>Fight report</h2>
        <div className="seg">
          <button className={mode === 'live' ? 'on' : ''} onClick={() => setMode('live')}>
            This fight
          </button>
          <button className={mode === 'last' ? 'on' : ''} onClick={() => setMode('last')}>
            Last fight
          </button>
        </div>
      </div>
      {!a ? (
        <div className="empty-state">Watch a stage run. The report fills in as your rules are used.</div>
      ) : (
        <>
          <div className="muted" style={{ margin: '-4px 2px 6px' }}>
            {summary}
          </div>
          <p className="report-legend">Each bar is a rule’s share of your damage.</p>
          <div className="report-rows">
            {program.rules.map((r, i) => {
              const rr = a.rules[i];
              if (!rr || !r.action) return null;
              const unused = rr.fires === 0;
              return (
                <div key={i} className={`report-row ${unused ? 'unused' : ''}`}>
                  <b className="n">{i + 1}</b>
                  <div className="mini-rule">
                    {r.cond && <Icon id={CONDITIONS[r.cond.id].icon} scale={2} />}
                    <Icon id={ACTIONS[r.action].icon} scale={2} />
                    {r.link && <Icon id={LINKS[r.link.id].icon} scale={2} />}
                  </div>
                  <div className="report-bar">
                    <span style={{ width: `${Math.round((rr.share / top) * 100)}%` }} />
                  </div>
                  <div className="report-text">
                    {unused ? (
                      unusedReason(rr)
                    ) : (
                      <>
                        used <b>{rr.fires}×</b> · <b>{Math.round(rr.share * 100)}%</b> of damage
                        {rr.maxChainPos > 1 ? ` · chain step ${rr.maxChainPos}` : ''}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="tiles report-tiles">
            <div className="tile">
              <div className="v">{fmt(a.dps)}</div>
              <div className="k">damage per turn</div>
            </div>
            <div className={`tile ${a.longestChain >= 3 ? 'good' : ''}`}>
              <div className="v">{a.longestChain}</div>
              <div className="k">longest chain</div>
            </div>
            {a.manaStarved > 0 && (
              <div className={`tile ${a.manaStarved > 0.3 ? 'bad' : ''}`}>
                <div className="v">{Math.round(a.manaStarved * 100)}%</div>
                <div className="k">turns out of mana</div>
              </div>
            )}
            {a.stuck > 0 && (
              <div className={`tile ${a.stuck > 0.2 ? 'bad' : ''}`}>
                <div className="v">{Math.round(a.stuck * 100)}%</div>
                <div className="k">turns doing nothing</div>
              </div>
            )}
          </div>
          <div className="panel-title" style={{ marginTop: 4 }}>
            <h2>What to try</h2>
            {a.hints.length > 1 && (
              <button className="link-btn" onClick={() => setMoreHints((m) => !m)}>
                {moreHints ? 'Less' : `More (${a.hints.length - 1})`}
              </button>
            )}
          </div>
          <div className="hints">
            {a.hints.slice(0, moreHints ? 4 : 1).map((h, idx) => (
              <div key={h.id} className={`hint ${idx === 0 ? 'first' : ''}`}>
                <Icon id={idx === 0 ? 'i_wand' : 'i_star'} scale={2} />
                <div style={{ flex: 1 }}>{h.text}</div>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <button
          className="btn primary"
          style={{ flex: 1 }}
          onClick={() => {
            sfx('uiPlace');
            game.suggestFix();
          }}
        >
          <Icon id="i_wand" scale={2} />
          Suggest a fix
        </button>
      </div>
      <p className="muted" style={{ textAlign: 'center' }}>
        Loads the strongest build for {game.save.wall.fails >= 2 ? `stage ${game.save.wall.stage}` : 'where you are'} and says why. You still press Run.
      </p>
    </div>
  );
}
