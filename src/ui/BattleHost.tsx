import { useEffect, useRef } from 'react';
import { BattleView } from '../render/BattleView';
import { useGame } from './useGame';

/** Mounts the Pixi battle view once and keeps it alive across re-renders. */
export function BattleHost({ onCoins }: { onCoins: (gold: number) => void }) {
  const game = useGame();
  const el = useRef<HTMLDivElement>(null);
  const view = useRef<BattleView | null>(null);
  const coinsCb = useRef(onCoins);
  coinsCb.current = onCoins;

  useEffect(() => {
    if (!el.current) return;
    const v = new BattleView(game.runner, {
      coinTarget: () => {
        const target = document.getElementById('coin-target');
        const host = el.current;
        if (!target || !host) return { x: 30, y: 20 };
        const a = target.getBoundingClientRect();
        const b = host.getBoundingClientRect();
        return { x: a.left - b.left + 12, y: a.top - b.top + 12 };
      },
      onCoinsLanded: (gold) => coinsCb.current(gold),
      takeAnnounce: () => game.takeAnnounce(),
      reducedMotion: game.save.settings.reducedMotion,
    });
    view.current = v;
    let cancelled = false;
    let raf = 0;
    v.mount(el.current)
      .then(() => {
        if (!cancelled && !game.runner.battle) game.runner.start();
      })
      .catch((err: unknown) => {
        // No WebGL/canvas: the battle view owns the update loop, so keep the game running without it.
        console.error('Battle view failed to start', err);
        if (cancelled) return;
        game.toast('The battle view could not start on this device. Your program keeps running.', 'bad');
        if (!game.runner.battle) game.runner.start();
        let last = performance.now();
        const loop = (now: number) => {
          if (cancelled) return;
          game.runner.update(Math.min(0.25, (now - last) / 1000));
          last = now;
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      v.destroy();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    view.current?.setReducedMotion(game.save.settings.reducedMotion);
  }, [game.save.settings.reducedMotion]);

  return <div className="battle-canvas" ref={el} />;
}
