import './ui/styles.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { audio } from './audio';
import { store } from './game/instance';
import { App } from './ui/App';
import { Boot } from './ui/Boot';
import { useGame } from './ui/useGame';
import { loadFonts } from './ui/fonts';

function applyAudioSettings() {
  const st = store.save.settings;
  audio.setMuted(!st.sfx && !st.music);
  audio.setVolumes({ sfx: st.sfx ? 0.9 : 0, music: st.music ? 0.55 : 0 });
  if (st.music && audio.isUnlocked()) audio.startMusic('battle');
  if (!st.music) audio.stopMusic();
}

function Root() {
  const game = useGame();
  const [started, setStarted] = useState(false);
  const st = game.save.settings;
  useEffect(() => {
    if (started) applyAudioSettings();
  }, [started, st.music, st.sfx]);
  return (
    <>
      {started ? (
        <App />
      ) : (
        <div className="app">
          <Boot
            returning={game.save.counters.stagesCleared > 0}
            onStart={() => {
              audio
                .unlock()
                .then(applyAudioSettings)
                .catch(() => undefined);
              setStarted(true);
            }}
          />
        </div>
      )}
    </>
  );
}

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__game = { store, audio };

// Hot reload can run this file again: keep one root and one set of page listeners per page.
const boot = window as unknown as { __gambitRoot?: Root; __gambitListeners?: boolean };
if (!boot.__gambitListeners) {
  boot.__gambitListeners = true;
  document.addEventListener('visibilitychange', () => store.onVisibility(document.hidden));
  window.addEventListener('pagehide', () => store.persist());
}

// Wait for the fonts so canvas text renders with them from the first frame.
loadFonts().finally(() => {
  boot.__gambitRoot ??= createRoot(document.getElementById('root')!);
  boot.__gambitRoot.render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
});
