import { audio, type SfxName, type PlayOpts } from '../audio';

/** UI sound helper. Muting is handled inside the audio module via settings. */
export function sfx(name: SfxName, opts?: PlayOpts): void {
  try {
    audio.play(name, opts);
  } catch {
    /* audio must never break the UI */
  }
}
