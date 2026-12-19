import { fmt, fmtStat } from '../game/format';
import { BALANCE, insightMult, type GearId } from '../sim';
import { Coach } from './Coach';
import { Icon } from './Icon';
import { sfx } from './sound';
import { useGame } from './useGame';

const GEAR: Record<GearId, { name: string; icon: string; desc: string }> = {
  weapon: { name: 'Weapon', icon: 'i_weapon', desc: `+${Math.round((BALANCE.gear.weapon.effect - 1) * 1000) / 10}% damage per level` },
  armor: { name: 'Armor', icon: 'i_armor', desc: `+${Math.round((BALANCE.gear.armor.effect - 1) * 100)}% max HP per level` },
};

export function GearPanel() {
  const game = useGame();
  const s = game.save;
  const hero = game.hero;
  const next = game.nextUnlock;
  // Stat tiles, Max and the away rate arrive later (the away tip, or plenty of gold): first just Weapon and Armor.
  const extras = game.shown('gearExtras');
  const maxBtn = extras || s.gold >= game.gearCost('weapon') * 3;
  return (
    <div className="panel-body">
      <Coach />
      <div className="panel-title">
        <h2>Gear</h2>
        {extras && (
          <span className="row" style={{ gap: 4 }}>
            <Icon id="i_gold" scale={1} /> {fmt(game.save.offline.rate)}/min while away
          </span>
        )}
      </div>
      {extras && (
      <div className="stat-row">
        <div className="tile">
          <div className="v">{fmtStat(hero.damage)}</div>
          <div className="k">damage</div>
        </div>
        <div className="tile">
          <div className="v">{fmtStat(hero.maxHp)}</div>
          <div className="k">max HP</div>
        </div>
        <div className="tile">
          <div className="v">×{insightMult(s.insight).toFixed(2)}</div>
          <div className="k">insight</div>
        </div>
      </div>
      )}
      {(Object.keys(GEAR) as GearId[]).map((g) => {
        const cost = game.gearCost(g);
        const can = s.gold >= cost;
        return (
          <div key={g} className="gear-card">
            <Icon id={GEAR[g].icon} scale={4} />
            <div>
              <div className="title">
                {GEAR[g].name} <span className="lv">Lv {s[g]}</span>
              </div>
              <div className="desc">{GEAR[g].desc}</div>
            </div>
            <div className="gear-buttons">
              <button
                className="btn small primary"
                data-coach={`buy-${g}`}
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
              {maxBtn && (
              <button
                className="btn small"
                disabled={!can}
                onClick={() => {
                  const n = game.buy(g, true);
                  if (n) {
                    sfx('purchase');
                    game.toast(`${GEAR[g].name} +${n} levels`, 'good');
                  }
                }}
              >
                Max
              </button>
              )}
            </div>
          </div>
        );
      })}
      {extras && (
      <p className="muted" style={{ margin: '4px 2px 0' }}>
        Bugs get {Math.round((BALANCE.enemy.hpGrowth - 1) * 1000) / 10}% tougher every stage. Gear keeps up about halfway. Rules close the gap.
      </p>
      )}
      {next && extras && (
        <div className="teaser">
          <Icon id={next.cards?.length ? 'i_rules' : next.ascend ? 'i_ascend' : 'i_plus'} scale={3} />
          <div style={{ flex: 1 }}>
            <b>Stage {next.stage}:</b> {next.title}
            <div className="muted">{next.text}</div>
            <div className="progress">
              <span style={{ width: `${Math.min(100, (game.reachedEver / next.stage) * 100)}%` }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
