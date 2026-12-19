// One pre-installed bitmap font for every number and banner in the battle.
// Glyphs are white with an ink outline + hard drop shadow; colour comes from `tint`, so a single
// font atlas serves damage numbers, chain counters and banners.
import { BitmapFont } from 'pixi.js';
import { COL } from './colors';

export const FONT = 'GambitPx';
/** Every BitmapText is created at this font size; visual size is set with `scale`. */
export const FONT_BASE = 10;

const GLYPH_PX = 72;
let installed = false;
let installing: Promise<void> | null = null;

function timeout(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Waits (briefly) for Pixelify Sans, then installs the bitmap font once per page. */
export function ensureFont(): Promise<void> {
  if (installed) return Promise.resolve();
  if (installing) return installing;
  installing = (async () => {
    try {
      if (typeof document !== 'undefined' && document.fonts) {
        await Promise.race([
          Promise.all([document.fonts.load(`700 ${GLYPH_PX}px "Pixelify Sans"`), document.fonts.load(`700 ${GLYPH_PX}px "Gambit Digits"`, '0123456789')]),
          timeout(2500),
        ]);
      }
    } catch {
      /* fall back to whatever the browser has */
    }
    BitmapFont.install({
      name: FONT,
      style: {
        // 'Gambit Digits' (registered by src/ui/fonts.ts) covers 0-9 only; letters fall through to Pixelify Sans.
        fontFamily: ['Gambit Digits', 'Pixelify Sans', 'monospace'],
        fontWeight: '700',
        fontSize: GLYPH_PX,
        fill: 0xffffff,
        stroke: { color: COL.ink, width: 9, join: 'round' }, // thinner outline keeps 2/3/5 open at small sizes
        dropShadow: { color: COL.ink, alpha: 1, angle: Math.PI / 2, distance: 6, blur: 0 },
        letterSpacing: 2,
      },
      chars: [['a', 'z'], ['A', 'Z'], ['0', '9'], ' .,:;!?+-×·%/()#\'"<>=_[]'],
      resolution: 1,
      padding: 4,
      textureStyle: { scaleMode: 'linear' },
    });
    installed = true;
  })();
  return installing;
}
