import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/** Title screen. Its tap is also the user gesture that unlocks audio on mobile. */
export function Boot({ onStart, returning }: { onStart: () => void; returning: boolean }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setFrame((f) => (f + 1) % 2), 420);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="boot" onPointerDown={onStart} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onStart()}>
      <div className="logo">GAMBIT</div>
      <Icon id="hero" frame={frame} scale={6} className="hero-img" />
      <div className="tagline">Do less. Earn more. Because you're smarter.</div>
      <button className="btn primary start">{returning ? 'Continue' : 'Tap to start'}</button>
      <div className="fine">You never control the hero. You program it.</div>
    </div>
  );
}
