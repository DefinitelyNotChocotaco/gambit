// Logical (pixel-art) coordinate system for the battle view.
// Everything in the world is laid out in logical pixels (1 sprite pixel = 1 logical pixel) and the
// whole stage is scaled by the largest integer number of *physical* pixels that fits ~180 px wide.

export const LOGICAL_W = 180;
export const WALL = 16;
/** Logical px from the floor line (hero feet) to the bottom edge: ledge + bars. */
export const FLOOR_PAD = 24;

export class Layout {
  /** CSS px per logical px (an integer number of physical px). */
  scale = 2;
  /** Logical size of the view. */
  W = LOGICAL_W;
  H = 200;
  /** CSS-px offset of the logical origin inside the element (sub-logical-pixel centring). */
  offX = 0;
  offY = 0;
  cssW = 360;
  cssH = 400;
  /** Logical px at the top hidden behind an overlaid HUD. */
  hudTop = 0;
  /** Hero feet line. */
  floorY = 176;
  /** Enemy feet at y = 0 / y = 1. */
  topY = 20;
  bottomY = 160;
  cx = 90;
  innerL = WALL;
  innerR = LOGICAL_W - WALL;

  update(cssW: number, cssH: number, dpr: number, hudInsetCss: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    const phys = Math.max(1, Math.floor((this.cssW * dpr) / LOGICAL_W));
    this.scale = phys / dpr;
    this.W = Math.max(64, Math.floor(this.cssW / this.scale));
    this.H = Math.max(120, Math.ceil(this.cssH / this.scale));
    this.offX = Math.round(((this.cssW - this.W * this.scale) / 2) * dpr) / dpr;
    this.offY = 0;
    this.hudTop = Math.round(hudInsetCss / this.scale);
    this.cx = Math.round(this.W / 2);
    this.innerL = WALL;
    this.innerR = this.W - WALL;
    this.floorY = this.H - FLOOR_PAD;
    this.topY = Math.max(18, this.hudTop + 20);
    this.bottomY = this.floorY - 12;
    if (this.bottomY - this.topY < 60) this.topY = Math.max(10, this.bottomY - 60);
  }

  /** Horizontal spread of the lane at the top of the well. */
  get spread(): number {
    return (this.innerR - this.innerL) / 2 - 12;
  }

  /** Enemy feet x for sim x (-1..1) at depth y (0..1): lanes converge on the hero. */
  enemyX(x: number, y: number): number {
    const yy = y < 0 ? 0 : y > 1 ? 1 : y;
    return this.cx + x * this.spread * (1 - 0.6 * yy * yy);
  }

  /** Enemy feet y for depth y (0 = top, 1 = at the hero). */
  enemyY(y: number): number {
    return this.topY + (this.bottomY - this.topY) * y;
  }

  get heroX(): number {
    return this.cx;
  }

  get heroY(): number {
    return this.floorY;
  }

  /** CSS px (relative to the mounted element) → logical px. */
  toLogicalX(cssX: number): number {
    return (cssX - this.offX) / this.scale;
  }

  toLogicalY(cssY: number): number {
    return (cssY - this.offY) / this.scale;
  }
}
