import { useState } from 'react';
import { fmt } from '../game/format';
import { BALANCE, METAS, PRESETS, insightMult, presetFits, decodeBuild } from '../sim';
import { Coach } from './Coach';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

export function WellPanel() {
  const game = useGame();
  const s = game.save;
  const [name, setName] = useState('');
  const at = BALANCE.prestige.ascendAt;
  const gain = game.ascendGain;
  const now = insightMult(s.insight);
  const after = insightMult(s.insight + gain);
  const presets = PRESETS.filter((p) => presetFits(p, game.unlocked, game.metaSet, game.slots));

  return (
    <div className="panel-body">
      <Coach />
      <div className="panel-title">
        <h2>The Well</h2>
        <span>
          deepest ever: <b>{s.bestEver}</b>
        </span>
      </div>

      <div className="ascend-card">
        <h3 className="row" style={{ gap: 6 }}>
          <Icon id="i_ascend" scale={2} /> Ascend {s.ascends > 0 && <small style={{ color: 'var(--lavender)' }}>· done {s.ascends}×</small>}
        </h3>
        <p>Reset stage and gear. Keep every card, slot and meta-rule. Gain permanent Insight.</p>
        {game.canAscend ? (
          <div className="ascend-gain">
            <span>
              +{fmt(gain)} Insight
            </span>
            <span>
              damage ×{now.toFixed(2)} → <b style={{ color: 'var(--gold)' }}>×{after.toFixed(2)}</b>
            </span>
          </div>
        ) : (
          <>
            <div className="muted" style={{ color: 'var(--lavender)' }}>
              Clear stage {at} this run to open the gate ({s.bestRun}/{at})
            </div>
            <div className="progress">
              <span style={{ width: `${Math.min(100, (s.bestRun / at) * 100)}%` }} />
            </div>
          </>
        )}
        <button
          className="btn purple"
          style={{ width: '100%', marginTop: 10 }}
          disabled={!game.canAscend}
          onClick={() => {
            sfx('uiTap');
            game.openModal({ kind: 'ascend' });
          }}
        >
          Ascend
        </button>
      </div>

      <div className="section-h">META-RULES</div>
      {s.metas.length === 0 ? (
        <div className="list-card">
          <Icon id="i_lock" scale={2} />
          <div className="grow muted">Your first Ascend past stage {at} drafts a meta-rule: Echo, Lean Code or Inheritance. They change how rules score.</div>
        </div>
      ) : (
        s.metas.map((m) => (
          <div key={m} className="list-card">
            <Icon id={METAS[m].icon} scale={2} />
            <div className="grow">
              <b>{METAS[m].name}</b>
              <div className="muted">{METAS[m].text}</div>
            </div>
          </div>
        ))
      )}

      <div className="section-h">BUILD CODES</div>
      <div className="row" style={{ marginBottom: 8 }}>
        <button
          className="btn small"
          style={{ flex: 1 }}
          onClick={() => {
            sfx('uiTap');
            game.openModal({ kind: 'code' });
          }}
        >
          <Icon id="i_code" scale={1} />
          Share / paste a code
        </button>
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <input className="text-input" placeholder="Name this build" value={name} maxLength={18} onChange={(e) => setName(e.target.value)} />
        <button
          className="btn small primary"
          onClick={() => {
            sfx('uiPlace');
            game.saveToLibrary(name);
            setName('');
          }}
        >
          Save draft
        </button>
      </div>
      {s.library.map((b) => {
        const d = decodeBuild(b.code);
        const ok = d.ok && game.programAllowed(d.program);
        return (
          <div key={b.code} className="list-card">
            <Icon id="i_code" scale={2} />
            <div className="grow">
              <b>{b.name}</b>
              <div>
                <code>{b.code}</code>
              </div>
            </div>
            <button
              className="btn small"
              disabled={!ok}
              onClick={() => {
                const r = game.importCode(b.code);
                if (r.ok) {
                  sfx('uiPlace');
                  game.setTab('rules');
                } else {
                  sfx('uiError');
                  game.toast(r.error ?? 'Could not load', 'bad');
                }
              }}
            >
              Load
            </button>
            <button
              className="icon-btn"
              onClick={() => {
                sfx('uiRemove');
                game.deleteFromLibrary(b.code);
              }}
              aria-label="Delete"
            >
              <Icon id="i_trash" scale={1} />
            </button>
          </div>
        );
      })}

      <div className="section-h">STARTER BUILDS</div>
      {presets.map((p) => (
        <div key={p.id} className="list-card">
          <Icon id="i_rules" scale={2} />
          <div className="grow">
            <b>{p.name}</b>
            <div className="muted">{p.blurb}</div>
          </div>
          <button
            className="btn small"
            onClick={() => {
              sfx('uiPlace');
              game.loadPreset(p.id);
              game.setTab('rules');
            }}
          >
            Load
          </button>
        </div>
      ))}

      <div className="section-h">RECORDS</div>
      <div className="stats-grid list-card" style={{ display: 'grid' }}>
        <span>Bugs squashed</span>
        <span>{fmt(s.counters.kills)}</span>
        <span>Gold earned</span>
        <span>{fmt(s.counters.goldEarned)}</span>
        <span>Longest chain</span>
        <span>{s.counters.bestChain}</span>
        <span>Stages cleared</span>
        <span>{fmt(s.counters.stagesCleared)}</span>
        <span>Ascends</span>
        <span>{s.ascends}</span>
      </div>
    </div>
  );
}
