import { ACTIONS, CONDITIONS, LINKS, type CardInfo, type CardKey } from '../sim';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

export function CardPicker() {
  const game = useGame();
  const p = game.ui.picker;
  if (!p) return null;
  const rule = game.ui.draft.rules[p.rule];
  const cards: CardInfo[] = p.slot === 'cond' ? Object.values(CONDITIONS) : p.slot === 'action' ? Object.values(ACTIONS) : Object.values(LINKS);
  // Early on the picker shows only what you can use. Later, one locked card per type is a teaser for what's next.
  const lockedCards = cards
    .filter((c) => !game.isUnlocked(c.key))
    .sort((a, b) => (game.unlockStageOf(a.key) ?? 999) - (game.unlockStageOf(b.key) ?? 999));
  const visible = cards.filter((c) => game.isUnlocked(c.key) || (game.shown('locked') && c === lockedCards[0]));
  const title = p.slot === 'cond' ? 'IF — when may it fire?' : p.slot === 'action' ? 'THEN — what does the hero do?' : 'LINK — what happens next?';
  const currentKey: CardKey | null =
    p.slot === 'cond' ? (rule.cond ? `c:${rule.cond.id}` : null) : p.slot === 'action' ? (rule.action ? `a:${rule.action}` : null) : rule.link ? `l:${rule.link.id}` : null;
  const currentN = p.slot === 'cond' ? rule.cond?.n : p.slot === 'link' ? rule.link?.n : undefined;

  const place = (c: CardInfo, n?: number) => {
    if (!game.isUnlocked(c.key)) {
      sfx('uiError');
      const st = game.unlockStageOf(c.key);
      game.toast(`${c.name} unlocks at stage ${st ?? '?'}.`, 'bad');
      return;
    }
    sfx('uiPlace');
    const param = n ?? c.params?.[Math.min(1, (c.params?.length ?? 1) - 1)] ?? 0;
    if (c.kind === 'cond') game.setCond(p.rule, { id: c.id as never, n: param });
    else if (c.kind === 'action') game.setAction(p.rule, c.id as never);
    else game.setLink(p.rule, { id: c.id as never, n: c.id === 'loop' ? n ?? 1 : 0 });
  };

  const clear = () => {
    sfx('uiRemove');
    if (p.slot === 'cond') game.setCond(p.rule, null);
    else if (p.slot === 'action') game.setAction(p.rule, null);
    else game.setLink(p.rule, null);
  };

  return (
    <>
      <div className="sheet-backdrop" onClick={() => game.closePicker()} />
      <div className="sheet" role="dialog" aria-label={title}>
        <div className="sheet-head">
          <div>
            <div className="sub">Rule {p.rule + 1}</div>
            <h3>{title}</h3>
          </div>
          <button className="icon-btn close" onClick={() => game.closePicker()} aria-label="Close">
            <Icon id="i_close" scale={2} />
          </button>
        </div>
        <div className="sheet-body">
          <div className="card-grid">
            {game.shown('pickerEmpty') && (
            <button className={`pcard ${currentKey === null ? 'current' : ''}`} data-coach="card-none" onClick={clear}>
              <span style={{ width: 36, textAlign: 'center', fontSize: 22 }}>—</span>
              <span>
                <div className="name">{p.slot === 'cond' ? 'No IF' : p.slot === 'action' ? 'Empty' : 'No link'}</div>
                <div className="short">
                  {p.slot === 'cond' ? 'Runs any time' : p.slot === 'action' ? 'Skip this rule' : 'Stop after this rule'}
                </div>
              </span>
            </button>
            )}
            {visible.map((c) => {
              const unlocked = game.isUnlocked(c.key);
              const stage = game.unlockStageOf(c.key);
              const isCur = currentKey === c.key;
              return (
                <div
                  key={c.key}
                  className={`pcard ${isCur ? 'current' : ''} ${unlocked ? '' : 'locked'}`}
                  data-coach={`card-${c.key}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!c.params || !unlocked) place(c);
                  }}
                >
                  {c.cost ? <span className="cost">{c.cost} mana</span> : null}
                  <Icon id={unlocked ? c.icon : 'i_lock'} scale={3} dim={!unlocked} />
                  <span style={{ minWidth: 0 }}>
                    <div className="name">{c.name}</div>
                    <div className="short">{unlocked ? c.short : ''}</div>
                    {!unlocked && <div className="lockline">Stage {stage ?? '?'}</div>}
                    {unlocked && c.params && (
                      <div className="param-row">
                        {c.params.map((n) => (
                          <button
                            key={n}
                            data-coach={`card-${c.key}-${n}`}
                            className={`chip ${isCur && currentN === n ? 'on' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              place(c, n);
                            }}
                          >
                            {c.paramLabel?.(n)}
                          </button>
                        ))}
                      </div>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          {currentKey && <p className="card-detail" style={{ marginTop: 10 }}>{cards.find((c) => c.key === currentKey)?.text}</p>}
        </div>
      </div>
    </>
  );
}
