// Numeric colours for Pixi, all derived from the one palette so the battle matches the sprites.
import type { ActionId, EnemyKind } from '../sim';
import { PALETTE, hexToNumber } from './pixel/palette';

const n = (k: keyof typeof PALETTE) => hexToNumber(PALETTE[k]);

export const COL = {
  ink: n('k'),
  night: n('n'),
  indigo: n('i'),
  violet: n('v'),
  lavender: n('l'),
  pure: n('h'),
  white: n('w'),
  cream: n('c'),
  creamShadow: n('d'),
  wood: n('e'),
  brass: n('b'),
  brassDark: n('B'),
  gold: n('y'),
  ember: n('o'),
  red: n('r'),
  darkRed: n('R'),
  magenta: n('m'),
  darkMagenta: n('M'),
  purple: n('p'),
  teal: n('t'),
  darkTeal: n('T'),
  green: n('g'),
  darkGreen: n('G'),
  cyan: n('a'),
  cyanDark: n('A'),
  frost: n('f'),
  blue: n('F'),
  stone: n('s'),
  stoneDark: n('S'),
} as const;

/** Background clear colour (a touch darker than the darkest palette entry). */
export const BG_COLOR = 0x120d22;

export function lerpColor(a: number, b: number, t: number): number {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const ar = (a >> 16) & 255,
    ag = (a >> 8) & 255,
    ab = a & 255;
  const br = (b >> 16) & 255,
    bg = (b >> 8) & 255,
    bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t)
  );
}

const CHAIN_STOPS: [number, number][] = [
  [1, COL.white],
  [3, COL.gold],
  [5, COL.ember],
  [7, COL.magenta],
  [9, COL.purple],
];

/** Damage / counter colour by chain position: white → gold → ember → magenta. */
export function chainColor(pos: number): number {
  if (pos <= CHAIN_STOPS[0][0]) return CHAIN_STOPS[0][1];
  for (let i = 1; i < CHAIN_STOPS.length; i++) {
    const [p1, c1] = CHAIN_STOPS[i];
    if (pos <= p1) {
      const [p0, c0] = CHAIN_STOPS[i - 1];
      return lerpColor(c0, c1, (pos - p0) / (p1 - p0));
    }
  }
  return CHAIN_STOPS[CHAIN_STOPS.length - 1][1];
}

export const ACTION_COLOR: Record<ActionId, number> = {
  strike: COL.white,
  ignite: COL.ember,
  freeze: COL.frost,
  shatter: COL.frost,
  channel: COL.cyan,
  summon: COL.purple,
};

/** Main body colour of each bug, for death debris. */
export const KIND_COLOR: Record<EnemyKind, [number, number]> = {
  slime: [COL.green, COL.darkGreen],
  bat: [COL.purple, COL.violet],
  imp: [COL.red, COL.magenta],
  beetle: [COL.teal, COL.darkTeal],
  golem: [COL.stone, COL.stoneDark],
  warden: [COL.magenta, COL.darkMagenta],
};
