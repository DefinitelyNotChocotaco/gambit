// Pixelify Sans gives Gambit its look, but its digits are hard to read small: 2 looks like Z, 5 like S, 8 like B.
// An idle game is mostly numbers, so 1-9 come from Monocraft (also OFL), registered as a digits-only face
// that sits first in the font stack. Letters still fall through to Pixelify Sans.
// - Jersey 10 was tried first and dropped: its flat-topped 2 still read as Z at 11-13px, and its small 9 closed up.
// - Monocraft's zero is slashed, and small "10" read as "18". Zero comes from Pixelify instead (a plain one),
//   scaled to Monocraft's digit height, under the same family name.
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/700.css';
import digitsUrl from '@fontsource/monocraft/files/monocraft-latin-700-normal.woff2?url';
import zeroUrl from '@fontsource/pixelify-sans/files/pixelify-sans-latin-700-normal.woff2?url';

export const DIGITS_FAMILY = 'Gambit Digits';

/** Monocraft digits are 1.25× Pixelify's cap height; 90% keeps them a touch taller than letters, which helps small numbers. */
const DIGITS_SIZE = 0.9;
/** Pixelify's zero, scaled to the same height as the Monocraft digits around it (cap 64 vs digit 80 at 100px). */
const ZERO_SIZE = (DIGITS_SIZE * 80) / 64;

let ready: Promise<void> | null = null;

/** Registers the digit faces and waits (briefly) for all fonts. Safe to call more than once. */
export function loadFonts(timeoutMs = 2000): Promise<void> {
  if (ready) return ready;
  type Desc = FontFaceDescriptors & { sizeAdjust?: string };
  // One face serves every weight, so the browser never fakes a blurry bold.
  const base: Desc = { weight: '100 900', display: 'block' };
  const digits = new FontFace(DIGITS_FAMILY, `url(${digitsUrl}) format('woff2')`, { ...base, unicodeRange: 'U+0031-0039', sizeAdjust: `${DIGITS_SIZE * 100}%` } as Desc);
  const zero = new FontFace(DIGITS_FAMILY, `url(${zeroUrl}) format('woff2')`, { ...base, unicodeRange: 'U+0030', sizeAdjust: `${ZERO_SIZE * 100}%` } as Desc);
  document.fonts.add(digits);
  document.fonts.add(zero);
  const all = Promise.all([
    digits.load(),
    zero.load(),
    document.fonts.load('700 16px "Pixelify Sans"'),
    document.fonts.load('400 16px "Pixelify Sans"'),
  ]).then(() => undefined);
  ready = Promise.race([all, new Promise<void>((r) => setTimeout(r, timeoutMs))]).catch(() => undefined);
  return ready;
}
