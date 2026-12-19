// Drives the deterministic Battle in real time and broadcasts what happens.
// The renderer and audio subscribe; the game store decides what the next stage is.
import { BALANCE, Battle, type BattleEvent, type BattleSetup, type BattleStats, type FirewallId } from '../sim';

export type RunnerEvent =
  | { t: 'battleStart'; battle: Battle; stage: number; boss: boolean; firewall: FirewallId | null; restart: boolean }
  | { t: 'tick'; battle: Battle; events: BattleEvent[]; tick: number }
  | { t: 'battleEnd'; battle: Battle; result: 'clear' | 'fail'; stage: number; stats: BattleStats; gold: number };

export interface RunnerHost {
  /** Setup for the next battle (stage, program, hero stats). */
  nextSetup(): BattleSetup;
  /** Called once when a battle ends, before the transition pause. */
  onBattleEnd(e: Extract<RunnerEvent, { t: 'battleEnd' }>): void;
  /** Real-time multiplier (slow motion during a lesson). Called every frame: must not allocate. */
  timeScale?(): number;
}

export const TRANSITION_SECONDS = 1.3;

export class Runner {
  battle: Battle | null = null;
  speed = 1;
  paused = false;
  private acc = 0;
  private transition = 0;
  private listeners = new Set<(e: RunnerEvent) => void>();

  constructor(private host: RunnerHost) {}

  subscribe(fn: (e: RunnerEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: RunnerEvent) {
    for (const fn of this.listeners) fn(e);
  }

  /** Seconds per tick at the current speed. */
  get tickSeconds(): number {
    return BALANCE.tickSeconds / this.speed;
  }

  /** 0..1 progress through the current tick, for smooth interpolation. */
  get tickProgress(): number {
    return Math.min(1, this.acc / this.tickSeconds);
  }

  /** True during the pause between stages. */
  get inTransition(): boolean {
    return this.transition > 0;
  }

  start() {
    this.begin(false);
  }

  /** Throw away the current attempt and start the stage again (after a program change). */
  restart() {
    this.transition = 0;
    this.begin(true);
  }

  private begin(restart: boolean) {
    const setup = this.host.nextSetup();
    this.battle = new Battle(setup);
    this.acc = 0;
    this.emit({ t: 'battleStart', battle: this.battle, stage: setup.stage, boss: this.battle.firewall !== null, firewall: this.battle.firewall, restart });
  }

  /** Advance by real seconds. Call every animation frame. */
  update(dt: number) {
    if (this.paused || !this.battle) return;
    dt = Math.min(dt, 0.25); // don't explode after a background tab
    // Slow motion only stretches real time; the battle itself is the same tick for tick.
    dt *= this.host.timeScale?.() ?? 1;
    if (this.transition > 0) {
      this.transition -= dt * this.speed;
      if (this.transition <= 0) {
        this.transition = 0;
        this.begin(false);
      }
      return;
    }
    this.acc += dt;
    let guard = 0;
    while (this.acc >= this.tickSeconds && this.battle.result === 'running' && guard++ < 8) {
      this.acc -= this.tickSeconds;
      const events = this.battle.step();
      this.emit({ t: 'tick', battle: this.battle, events, tick: this.battle.tick });
      if (this.battle.result !== 'running') {
        const end: Extract<RunnerEvent, { t: 'battleEnd' }> = {
          t: 'battleEnd',
          battle: this.battle,
          result: this.battle.result,
          stage: this.battle.stage,
          stats: this.battle.stats,
          gold: this.battle.stats.gold,
        };
        this.host.onBattleEnd(end);
        this.emit(end);
        this.transition = TRANSITION_SECONDS;
        this.acc = 0;
        break;
      }
    }
  }
}
