/**
 * The one palette for all Gambit pixel art. Each sprite row is a string of these keys.
 * '.' (or ' ') is transparent. Keep this list small: limited palettes are the style.
 */
export const PALETTE = {
  k: '#1b1430', // ink outline
  n: '#2a2245', // deep indigo
  i: '#3b3166', // indigo
  v: '#5a4a8f', // violet
  l: '#8a7cc4', // lavender
  h: '#ffffff', // pure highlight
  w: '#fff8ec', // warm white
  c: '#f2e6c9', // punch-card cream
  d: '#d9c49a', // cream shadow
  e: '#a88a5e', // cream deep shadow / wood
  b: '#c8963e', // brass
  B: '#8a5a2b', // brass dark
  y: '#ffd75e', // gold
  o: '#ff8a3d', // ember orange
  r: '#e8443a', // red
  R: '#9e2a35', // dark red
  m: '#ff4f8b', // glitch magenta
  M: '#a8326e', // dark magenta
  p: '#b45cd6', // purple
  t: '#3fb8b0', // teal
  T: '#1f6f78', // dark teal
  g: '#6fd36b', // green
  G: '#2f8a4a', // dark green
  a: '#5ee0e0', // signature cyan glow
  A: '#2a8fb0', // cyan dark
  f: '#8fd3ff', // frost blue
  F: '#4a7fd0', // deep blue
  s: '#9a9ab0', // stone
  S: '#5c5a78', // stone dark
} as const;

export type PaletteKey = keyof typeof PALETTE;

/** CSS/hex colours the UI and renderer may reuse so everything matches the sprites. */
export const COLORS = {
  ink: PALETTE.k,
  night: PALETTE.n,
  indigo: PALETTE.i,
  violet: PALETTE.v,
  lavender: PALETTE.l,
  cream: PALETTE.c,
  creamShadow: PALETTE.d,
  brass: PALETTE.b,
  gold: PALETTE.y,
  ember: PALETTE.o,
  red: PALETTE.r,
  magenta: PALETTE.m,
  purple: PALETTE.p,
  teal: PALETTE.t,
  green: PALETTE.g,
  cyan: PALETTE.a,
  frost: PALETTE.f,
  blue: PALETTE.F,
  stone: PALETTE.s,
  white: PALETTE.w,
} as const;

export function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function hexToNumber(hex: string): number {
  return parseInt(hex.slice(1), 16);
}
