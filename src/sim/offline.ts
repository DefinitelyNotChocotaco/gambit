// Offline earnings: 60% of the gold/min a full stage cycle earns at your best cleared stage.
import { BALANCE } from './balance';
import { Battle } from './battle';
import type { HeroStats, Program } from './types';

/** Gold per minute while away, measured by simulating whole stages (so burst builds don't game it). */
export function offlineRatePerMinute(bestCleared: number, program: Program, hero: HeroStats): { rate: number; stage: number } {
  for (let s = Math.max(1, bestCleared); s >= Math.max(1, bestCleared - 6); s--) {
    const b = new Battle({ stage: s, program, hero });
    b.runToEnd();
    if (b.result === 'clear') {
      const seconds = b.tick * BALANCE.tickSeconds + 1.2; // + transition time between stages
      return { rate: (b.stats.gold / seconds) * 60 * BALANCE.offline.share, stage: s };
    }
  }
  return { rate: 0, stage: 0 };
}

export function offlineReward(ratePerMin: number, elapsedMs: number): { gold: number; minutes: number; capped: boolean } {
  const minutes = elapsedMs / 60000;
  if (minutes < BALANCE.offline.minMinutes) return { gold: 0, minutes, capped: false };
  const capMin = BALANCE.offline.capHours * 60;
  const used = Math.min(minutes, capMin);
  return { gold: Math.floor(ratePerMin * used), minutes: used, capped: minutes > capMin };
}
