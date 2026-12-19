// Thin, never-throwing bridge from the battle view to the audio module, with per-sound throttles
// so a 12-hit chain or a coin shower doesn't machine-gun the mixer.
import { audio, type PlayOpts, type SfxName } from '../audio';

const MIN_GAP: Partial<Record<SfxName, number>> = {
  coin: 0.045,
  enemyHit: 0.05,
  burnTick: 0.09,
  familiarHit: 0.05,
  heroHurt: 0.08,
  enemyDie: 0.04,
  shieldBreak: 0.06,
  firewallBlock: 0.15,
  chainBreak: 0.12,
  overheat: 0.25,
};

const last = new Map<SfxName, number>();

export function play(name: SfxName, now: number, opts?: PlayOpts): void {
  const gap = MIN_GAP[name];
  if (gap !== undefined) {
    const t = last.get(name);
    if (t !== undefined && now - t < gap && now >= t) return;
    last.set(name, now);
  }
  try {
    audio.play(name, opts);
  } catch {
    /* audio must never break the battle */
  }
}

export function musicIntensity(level: 0 | 1): void {
  try {
    audio.setMusicIntensity(level);
  } catch {
    /* ignore */
  }
}
