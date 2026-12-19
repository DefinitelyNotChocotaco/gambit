import { useEffect, useState } from 'react';
import { fmt, fmtDuration } from '../game/format';
import { track } from '../analytics/events';
import { LESSONS, REPLAYABLE, type LessonId } from '../game/tutorial';
import { ACTIONS, BALANCE, CONDITIONS, FIREWALL_INFO, LINKS, METAS, cardInfo, cardsUsed, insightMult, type CardKey, type GearId } from '../sim';
import type { Debrief } from '../game/store';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

export function Modals() {
  const game = useGame();
  const m = game.ui.modals[0];
  useEffect(() => {
    if (!m) return;
    if (m.kind === 'unlock') sfx('unlock');
    if (m.kind === 'offline') sfx('offlineReward');
    if (m.kind === 'draft') sfx('unlock');
  }, [m]);
  if (!m) return null;
  return (
    <div className="modal-backdrop">
      {m.kind === 'offline' && <OfflineModal gold={m.gold} minutes={m.minutes} capped={m.capped} />}
      {m.kind === 'unlock' && <UnlockModal />}
      {m.kind === 'draft' && <DraftModal />}
      {m.kind === 'ascend' && <AscendModal />}
      {m.kind === 'code' && <CodeModal />}
      {m.kind === 'settings' && <SettingsModal />}
      {m.kind === 'card' && <CardModal k={m.key} />}
      {m.kind === 'survey' && <SurveyModal />}
      {m.kind === 'howto' && <HowToModal />}
      {m.kind === 'debrief' && <DebriefModal d={m.d} />}
    </div>
  );
}

function OfflineModal({ gold, minutes, capped }: { gold: number; minutes: number; capped: boolean }) {
  const game = useGame();
  return (
    <div className="modal">
      <h2>While you were away</h2>
      <p>Your program kept running for {fmtDuration(minutes)}{capped ? ` (max ${BALANCE.offline.capHours}h)` : ''}.</p>
      <div className="big">
        <Icon id="i_gold" scale={3} />+{fmt(gold)}
      </div>
      <p className="muted">Better rules earn more while you sleep: offline gold is measured from full stages your program clears.</p>
      <div className="actions">
        <button
          className="btn primary"
          onClick={() => {
            sfx('coin');
            game.claimOffline();
          }}
        >
          Collect
        </button>
      </div>
    </div>
  );
}

function UnlockModal() {
  const game = useGame();
  const m = game.ui.modals[0];
  if (m?.kind !== 'unlock') return null;
  const u = m.unlock;
  const cards = (u.cards ?? []) as CardKey[];
  return (
    <div className="modal">
      <div className="muted">Stage {u.stage} reached</div>
      <h2>{u.title}</h2>
      <div className="reveal">
        {cards.map((k) => {
          const c = cardInfo(k);
          return (
            <div key={k} className="reveal-card">
              <Icon id={c.icon} scale={5} />
              <div className="name">{c.name}</div>
              <div className="muted">{c.kind === 'cond' ? 'IF' : c.kind === 'action' ? 'THEN' : 'LINK'}</div>
            </div>
          );
        })}
        {u.slots && (
          <div className="reveal-card">
            <Icon id="i_plus" scale={5} />
            <div className="name">Rule slot {u.slots}</div>
          </div>
        )}
        {u.ascend && (
          <div className="reveal-card">
            <Icon id="i_ascend" scale={5} />
            <div className="name">Ascend</div>
          </div>
        )}
      </div>
      <p>{u.text}</p>
      <div className="actions">
        <button
          className="btn primary"
          onClick={() => {
            sfx('uiTap');
            game.closeModal();
            if (cards.length || u.slots) game.setTab('rules');
          }}
        >
          {cards.length ? 'Try it' : 'Nice'}
        </button>
      </div>
    </div>
  );
}

function DraftModal() {
  const game = useGame();
  const m = game.ui.modals[0];
  if (m?.kind !== 'draft') return null;
  return (
    <div className="modal">
      <h2>Draft a meta-rule</h2>
      <p>Meta-rules rewrite how your rules score. Pick one to keep forever.</p>
      <div className="draft-grid">
        {m.choices.map((id) => (
          <button
            key={id}
            className="draft-card"
            onClick={() => {
              sfx('purchase');
              game.pickMeta(id);
            }}
          >
            <Icon id={METAS[id].icon} scale={4} />
            <div>
              <div className="name">{METAS[id].name}</div>
              <div className="text">{METAS[id].text}</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function AscendModal() {
  const game = useGame();
  const s = game.save;
  const gain = game.ascendGain;
  const willDraft = BALANCE.prestige.draftMilestones.some((ms) => s.bestEver >= ms && !s.draftsTaken.includes(ms)) && s.metas.length < 3;
  return (
    <div className="modal">
      <h2>Ascend?</h2>
      <p>
        This run reached stage {s.bestRun}. Climb out of the well wiser, then dive again faster.
      </p>
      <div className="big" style={{ color: 'var(--purple)' }}>
        <Icon id="i_insight" scale={3} />+{fmt(gain)}
      </div>
      <p>
        Damage ×{insightMult(s.insight).toFixed(2)} → <b>×{insightMult(s.insight + gain).toFixed(2)}</b>
        {willDraft && (
          <>
            <br />
            <b>+ draft a meta-rule</b>
          </>
        )}
      </p>
      <div className="list-card" style={{ textAlign: 'left' }}>
        <div className="grow">
          <b>Lose:</b> stage, gold, Weapon & Armor levels.
          <br />
          <b>Keep:</b> cards, rule slots, meta-rules, builds, Insight.
        </div>
      </div>
      <div className="actions">
        <button className="btn ghost" onClick={() => game.closeModal()}>
          Not yet
        </button>
        <button
          className="btn purple"
          onClick={() => {
            sfx('ascend');
            game.ascend();
          }}
        >
          Ascend
        </button>
      </div>
    </div>
  );
}

function CodeModal() {
  const game = useGame();
  const [code] = useState(() => game.exportCode());
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <div className="modal">
      <h2>Build codes</h2>
      <p className="muted">Your draft program as a code. Share it; paste a friend's to load theirs.</p>
      <div className="list-card" style={{ justifyContent: 'center' }}>
        <code className="code" style={{ fontSize: 16 }}>
          {code}
        </code>
      </div>
      <button
        className="btn small"
        style={{ width: '100%' }}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            game.noteCodeExport(code);
            setCopied(true);
            sfx('uiPlace');
          } catch {
            setCopied(false);
            setMsg('Copy failed: select the code and copy it by hand.');
          }
        }}
      >
        {copied ? 'Copied!' : 'Copy code'}
      </button>
      <div className="row" style={{ marginTop: 12 }}>
        <input className="text-input code-input" placeholder="GB-XXXX-XXXX-…" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <button
          className="btn small primary"
          onClick={() => {
            const r = game.importCode(paste);
            if (r.ok) {
              sfx('uiPlace');
              game.closeModal();
              game.setTab('rules');
              game.toast('Code loaded into your editor. Press Run.', 'good');
            } else {
              sfx('uiError');
              setMsg(r.error ?? 'Invalid code');
            }
          }}
        >
          Load
        </button>
      </div>
      {msg && (
        <p style={{ color: 'var(--red)', marginTop: 8 }}>
          {msg}
        </p>
      )}
      <div className="actions">
        <button className="btn ghost" onClick={() => game.closeModal()}>
          Close
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <div className="toggle-row">
      <span>{label}</span>
      <button
        className={`switch ${on ? 'on' : ''}`}
        onClick={() => {
          sfx('uiTap');
          set(!on);
        }}
        aria-pressed={on}
        aria-label={label}
      />
    </div>
  );
}

function SettingsModal() {
  const game = useGame();
  const st = game.save.settings;
  const [confirmReset, setConfirmReset] = useState(0);
  return (
    <div className="modal">
      <h2>Settings</h2>
      <Toggle label="Music" on={st.music} set={(v) => game.setSetting('music', v)} />
      <Toggle label="Sound effects" on={st.sfx} set={(v) => game.setSetting('sfx', v)} />
      <Toggle label="Auto-push to next stage" on={st.autoPush} set={(v) => game.setSetting('autoPush', v)} />
      <Toggle label="Reduce screen shake" on={st.reducedMotion} set={(v) => game.setSetting('reducedMotion', v)} />
      {game.shown('speed') && (
      <div className="toggle-row">
        <span>Speed</span>
        <div className="seg">
          {([1, 2, 3] as const).map((n) => (
            <button key={n} className={st.speed === n ? 'on' : ''} onClick={() => game.setSetting('speed', n)}>
              ×{n}
            </button>
          ))}
        </div>
      </div>
      )}
      <div className="settings-links">
        <button
          className="btn small"
          onClick={() => {
            sfx('uiTap');
            game.closeModal();
            game.openModal({ kind: 'howto' });
          }}
        >
          How to play
        </button>
        {game.shown('codePaste') && (
          <button
            className="btn small"
            onClick={() => {
              sfx('uiTap');
              game.closeModal();
              game.openModal({ kind: 'code' });
            }}
          >
            Paste a build code
          </button>
        )}
        {!game.save.tutorial.graduated && (
          <button
            className="btn small ghost"
            onClick={() => {
              game.closeModal();
              game.skipTutorial();
            }}
          >
            Skip tips
          </button>
        )}
      </div>
      <p className="muted" style={{ marginTop: 10 }}>
        Gambit prototype · every sprite and sound is generated in code.
      </p>
      <div className="actions">
        <button
          className="btn small danger"
          onClick={() => {
            if (confirmReset >= 1) game.resetSave();
            else setConfirmReset(1);
          }}
        >
          {confirmReset ? 'Tap again to erase' : 'Reset progress'}
        </button>
        <button className="btn primary" onClick={() => game.closeModal()}>
          Done
        </button>
      </div>
    </div>
  );
}

function CardModal({ k }: { k: CardKey }) {
  const game = useGame();
  const c = cardInfo(k);
  const all = { ...CONDITIONS, ...ACTIONS, ...LINKS, ...METAS };
  void all;
  return (
    <div className="modal">
      <Icon id={c.icon} scale={6} className="" />
      <h2>{c.name}</h2>
      <p>{c.text}</p>
      <div className="actions">
        <button className="btn primary" onClick={() => game.closeModal()}>
          OK
        </button>
      </div>
    </div>
  );
}

function SurveyModal() {
  const game = useGame();
  const pick = (a: 'very' | 'somewhat' | 'not' | 'skip') => {
    sfx('uiTap');
    game.answerSurvey(a);
  };
  return (
    <div className="modal">
      <h2>Quick question</h2>
      <p>How would you feel if you could no longer play Gambit?</p>
      <div className="draft-grid">
        <button className="btn" onClick={() => pick('very')}>Very disappointed</button>
        <button className="btn" onClick={() => pick('somewhat')}>Somewhat disappointed</button>
        <button className="btn" onClick={() => pick('not')}>Not disappointed</button>
      </div>
      <div className="actions">
        <button className="btn ghost small" onClick={() => pick('skip')}>
          Skip
        </button>
      </div>
    </div>
  );
}

const HOWTO: { icon: string; line: string }[] = [
  { icon: 'i_rules', line: 'Your hero runs your program by itself.' },
  { icon: 'i_play', line: 'Each tick, the first rule that can fire, fires.' },
  { icon: LINKS.chain.icon, line: `Chain fires the next rule too: ×${BALANCE.chain.base} per step.` },
  { icon: ACTIONS.shatter.icon, line: 'Put your biggest hit last in a chain.' },
  { icon: 'i_firewall', line: 'Gate bosses block one trick. Rewrite, don’t grind.' },
];

const LESSON_NAMES: Partial<Record<LessonId, string>> = {
  second: 'A second rule',
  chain: 'Chain two rules',
  combo3: 'Freeze, Shatter, Strike',
  channel: 'Channel: free mana',
  slot4: 'Rule slot 4 + Channel',
  summon: 'Summon a drone',
  loop: 'Loop: twin drones',
};

function HowToModal() {
  const game = useGame();
  useEffect(() => track('howto_open'), []);
  const t = game.save.tutorial;
  return (
    <div className="modal howto">
      <h2>How to play</h2>
      <div className="howto-list">
        {HOWTO.map((h) => (
          <div className="howto-row" key={h.line}>
            <Icon id={h.icon} scale={3} />
            <span>{h.line}</span>
          </div>
        ))}
      </div>
      <h3>Lessons</h3>
      <div className="howto-list">
        {REPLAYABLE.map((id) => {
          const target = LESSONS[id].target!;
          const can = cardsUsed(target).every((k) => game.isUnlocked(k)) && target.rules.length <= game.slots;
          return (
            <div className="howto-row" key={id}>
              <Icon id={t.done.includes(id) ? 'i_check' : can ? 'i_wand' : 'i_lock'} scale={2} />
              <span>{LESSON_NAMES[id]}</span>
              <button
                className="btn small"
                disabled={!can}
                onClick={() => {
                  if (game.replayLesson(id)) sfx('uiPlace');
                }}
              >
                Replay
              </button>
            </div>
          );
        })}
      </div>
      <p className="muted">Replays use your draft. Your live program only changes when you press Run.</p>
      <div className="actions">
        <button className="btn primary" onClick={() => game.closeModal()}>
          Done
        </button>
      </div>
    </div>
  );
}

const GEAR_LINE: Record<GearId, (lv: number) => string> = {
  weapon: (lv) => `Weapon Lv ${lv}: +${Math.round((BALANCE.gear.weapon.effect - 1) * 1000) / 10}% damage`,
  armor: (lv) => `Armor Lv ${lv}: +${Math.round((BALANCE.gear.armor.effect - 1) * 100)}% HP`,
};

/** Think moment: the battle is paused. What happened, then the ways forward, each one tap away. */
function DebriefModal({ d }: { d: Debrief }) {
  const game = useGame();
  const s = game.save;
  const gear: GearId[] = !game.shown('gear') ? [] : d.heroDown ? ['weapon', 'armor'] : ['weapon'];
  const pct = d.total ? Math.round((d.killed / d.total) * 100) : 0;
  return (
    <div className="modal debrief">
      <div className="muted">
        Stage {d.stage}
        {d.firewall ? ` · gate boss: ${FIREWALL_INFO[d.firewall].name}` : ''}
      </div>
      <h2>{d.heroDown ? 'Hero down' : 'Out of time'}</h2>
      <div className="debrief-bar" aria-label={`${d.killed} of ${d.total} bugs beaten`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="muted" style={{ margin: '4px 0 10px' }}>
        {d.killed} of {d.total} bugs beaten
      </p>
      <h3>Ways to get stronger</h3>
      <div className="debrief-list">
        {d.items.map((it) => (
          <div className="debrief-row" key={it.act + it.text}>
            <Icon id={it.icon} scale={2} />
            <span>{it.text}</span>
            <button
              className="btn small cyan"
              onClick={() => {
                sfx('uiTap');
                game.debriefAct(it.act);
              }}
            >
              {it.label}
            </button>
          </div>
        ))}
        {gear.map((g) => {
          const cost = game.gearCost(g);
          const can = s.gold >= cost;
          return (
            <div className="debrief-row" key={g}>
              <Icon id={g === 'weapon' ? 'i_weapon' : 'i_armor'} scale={2} />
              <span>
                {GEAR_LINE[g](s[g] + 1)}
                {!can && <em> Need {fmt(cost - s.gold)} more gold</em>}
              </span>
              <button
                className="btn small primary"
                disabled={!can}
                onClick={() => {
                  if (game.buy(g)) sfx('purchase');
                }}
              >
                <span className="price">
                  <Icon id="i_gold" scale={1} />
                  {fmt(cost)}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      {d.boss && <p className="muted">Bosses block one trick: rewrite, don’t grind.</p>}
      <div className="actions">
        <button
          className="btn primary"
          onClick={() => {
            sfx('uiTap');
            game.debriefAct('retry');
          }}
        >
          Try again
        </button>
      </div>
    </div>
  );
}
