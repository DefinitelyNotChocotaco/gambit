// Pixel-style bar built from tinted 1×1 white sprites (cheap: no Graphics rebuilds per frame).
// Ink outline, dark back, a white "ghost" chunk that drains after a hit, the fill with a 1px shine,
// and an optional teal shield row on top.
import { Container, Sprite, Texture } from 'pixi.js';
import { COL, lerpColor } from './colors';

function rect(color: number): Sprite {
  const s = new Sprite(Texture.WHITE);
  s.tint = color;
  s.roundPixels = true;
  return s;
}

export class Bar extends Container {
  private outline = rect(COL.ink);
  private back = rect(COL.night);
  private ghost = rect(COL.white);
  private fill = rect(COL.green);
  private shine = rect(COL.white);
  private shieldBack = rect(COL.darkTeal);
  private shieldFill = rect(COL.teal);
  value = 1;
  ghostValue = 1;
  shieldValue = 0;
  private ghostDelay = 0;
  private hasShieldRow = false;

  constructor(
    public w: number,
    public h: number,
    public color: number,
    private shineColor = lerpColor(color, 0xffffff, 0.45),
    backColor: number = COL.night,
  ) {
    super();
    this.back.tint = backColor;
    this.fill.tint = color;
    this.shine.tint = this.shineColor;
    this.shine.alpha = 0.9;
    this.addChild(this.outline, this.back, this.ghost, this.fill, this.shine, this.shieldBack, this.shieldFill);
    this.layout();
  }

  setColor(color: number) {
    if (color === this.color) return;
    this.color = color;
    this.fill.tint = color;
    this.shineColor = lerpColor(color, 0xffffff, 0.45);
    this.shine.tint = this.shineColor;
  }

  resize(w: number) {
    if (w === this.w) return;
    this.w = w;
    this.layout();
  }

  /** v, shield in 0..1. Ghost drains toward v after a short delay. */
  set(v: number, shield = 0, instant = false) {
    v = v < 0 ? 0 : v > 1 ? 1 : v;
    shield = shield < 0 ? 0 : shield > 1 ? 1 : shield;
    if (instant) this.ghostValue = v;
    else if (v < this.value) {
      if (this.ghostValue < this.value) this.ghostValue = this.value;
      this.ghostDelay = 0.28;
    } else if (v > this.ghostValue) this.ghostValue = v;
    this.value = v;
    const wantRow = shield > 0;
    this.shieldValue = shield;
    if (wantRow !== this.hasShieldRow) {
      this.hasShieldRow = wantRow;
    }
    this.layout();
  }

  update(dt: number) {
    if (this.ghostValue > this.value) {
      if (this.ghostDelay > 0) this.ghostDelay -= dt;
      else {
        this.ghostValue = Math.max(this.value, this.ghostValue - dt * 1.6);
        this.layoutGhost();
      }
    }
  }

  private layoutGhost() {
    const gw = Math.round(this.w * this.ghostValue);
    this.ghost.visible = gw > 0 && this.ghostValue > this.value;
    this.ghost.width = gw;
  }

  private layout() {
    const { w, h } = this;
    const top = this.hasShieldRow ? -2 : 0;
    this.outline.x = -1;
    this.outline.y = top - 1;
    this.outline.width = w + 2;
    this.outline.height = h - top + 2;
    this.back.x = 0;
    this.back.y = 0;
    this.back.width = w;
    this.back.height = h;
    this.ghost.y = 0;
    this.ghost.height = h;
    this.layoutGhost();
    const fw = this.value > 0 ? Math.max(1, Math.round(w * this.value)) : 0;
    this.fill.visible = fw > 0;
    this.fill.width = fw;
    this.fill.height = h;
    this.shine.visible = fw > 0 && h >= 3;
    this.shine.width = fw;
    this.shine.height = 1;
    this.shieldBack.visible = this.shieldFill.visible = this.hasShieldRow;
    if (this.hasShieldRow) {
      this.shieldBack.y = -2;
      this.shieldBack.width = w;
      this.shieldBack.height = 1;
      this.shieldFill.y = -2;
      const sw = Math.max(1, Math.round(w * this.shieldValue));
      this.shieldFill.width = sw;
      this.shieldFill.height = 1;
    }
  }
}
