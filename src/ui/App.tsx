import { useCallback, useState } from 'react';
import { BattleHost } from './BattleHost';
import { CardPicker } from './CardPicker';
import { Spotlight, Toasts } from './Coach';
import { CompareChip } from './CompareChip';
import { GearPanel } from './GearPanel';
import { HeatmapPanel } from './HeatmapPanel';
import { Hud } from './Hud';
import { Icon } from './Icon';
import { Modals } from './Modals';
import { RulesPanel } from './RulesPanel';
import { WellPanel } from './WellPanel';
import { sfx } from './sound';
import { useGame } from './useGame';
import type { Tab } from '../game/store';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'rules', label: 'Rules', icon: 'i_rules' },
  { id: 'heatmap', label: 'Report', icon: 'i_heatmap' },
  { id: 'gear', label: 'Gear', icon: 'i_weapon' },
  { id: 'well', label: 'Well', icon: 'i_ascend' },
];

export function App() {
  const game = useGame();
  const [bump, setBump] = useState(0);
  const onCoins = useCallback(() => setBump((b) => b + 1), []);
  const s = game.save;
  const coach = game.coach;
  // Tabs arrive with the lessons that need them; one tab alone gets no tab bar at all.
  const tabs = TABS.filter((t) => t.id === 'rules' || game.shown(t.id));
  const tab = tabs.some((t) => t.id === game.ui.tab) ? game.ui.tab : 'rules';
  const canBuy = s.gold >= Math.min(game.gearCost('weapon'), game.gearCost('armor'));
  const dots: Record<Tab, boolean> = {
    rules: game.dirty || s.tutorial.parked.length > 0 || !!game.ui.newUnlock || game.coach?.anchor === 'tab-rules',
    heatmap: s.wall.fails >= 3 || coach?.id === 'heatmap',
    gear: canBuy,
    well: game.canAscend || coach?.id === 'ascend',
  };

  return (
    <div className="app">
      <div className="battle">
        <BattleHost onCoins={onCoins} />
        <Hud bump={bump} />
        <CompareChip />
        <Toasts />
      </div>
      <div className="panel">
        {tab === 'rules' && <RulesPanel />}
        {tab === 'heatmap' && <HeatmapPanel />}
        {tab === 'gear' && <GearPanel />}
        {tab === 'well' && <WellPanel />}
        {game.shown('tabs') && tabs.length > 1 && (
          <nav className="tabs">
            {tabs.map((t) => (
              <button
                key={t.id}
                data-coach={`tab-${t.id}`}
                className={`tab ${tab === t.id ? 'on' : ''}`}
                onClick={() => {
                  sfx('uiTap');
                  game.setTab(t.id);
                }}
              >
                {dots[t.id] && tab !== t.id && <span className="dot" />}
                <Icon id={t.icon} scale={2} />
                {t.label}
              </button>
            ))}
          </nav>
        )}
        <CardPicker />
        <Spotlight />
      </div>
      <Modals />
    </div>
  );
}
