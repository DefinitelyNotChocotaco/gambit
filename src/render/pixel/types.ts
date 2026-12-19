/**
 * A sprite is one or more frames; each frame is `h` strings of exactly `w` palette keys.
 * '.' and ' ' are transparent. Optional `anchor` is the pivot in pixels (default: bottom-centre).
 */
export interface PixelSprite {
  w: number;
  h: number;
  frames: string[][];
  anchor?: [number, number];
}
