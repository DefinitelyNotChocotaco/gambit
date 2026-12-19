// Summoned drones: orbit the hero, zip to the target on familiarHit, fly home.
import { Container, Sprite, type Texture } from 'pixi.js';
import type { TextureBank } from './assets';

export const ZIP_TIME = 0.08;
const BACK_TIME = 0.18;

export class FamiliarView {
  readonly root = new Container();
  private sprite: Sprite;
  id = 0;
  free = true;
  slot = 0;
  private t = 0;
  private mode: 'orbit' | 'go' | 'back' | 'gone' = 'orbit';
  private modeT = 0;
  private fromX = 0;
  private fromY = 0;
  private toX = 0;
  private toY = 0;
  private popT = 0;
  x = 0;
  y = 0;
  private frames: Texture[];

  constructor(bank: TextureBank) {
    this.frames = bank.frameSet('familiar');
    this.sprite = new Sprite(this.frames[0]);
    this.sprite.anchor.set(0.5);
    this.sprite.roundPixels = true;
    this.root.addChild(this.sprite);
    this.root.visible = false;
  }

  init(id: number, slot: number, x: number, y: number) {
    this.id = id;
    this.slot = slot;
    this.free = false;
    this.mode = 'orbit';
    this.t = slot * Math.PI;
    this.popT = 0;
    this.x = x;
    this.y = y;
    this.root.visible = true;
    this.root.alpha = 1;
  }

  zip(tx: number, ty: number) {
    if (this.mode === 'gone') return;
    this.mode = 'go';
    this.modeT = 0;
    this.fromX = this.x;
    this.fromY = this.y;
    this.toX = tx;
    this.toY = ty;
  }

  gone() {
    this.mode = 'gone';
    this.modeT = 0;
  }

  /** Returns true when the view can be released. */
  update(dt: number, hx: number, hy: number): boolean {
    this.t += dt;
    this.popT += dt;
    this.modeT += dt;
    const ang = this.t * 2.6 + this.slot * Math.PI;
    const ox = hx + Math.cos(ang) * 15;
    const oy = hy - 24 + Math.sin(ang) * 5 + Math.sin(this.t * 6) * 1.5;
    let sc = this.popT < 0.2 ? 0.4 + (this.popT / 0.2) * 0.6 + Math.sin((this.popT / 0.2) * Math.PI) * 0.3 : 1;
    switch (this.mode) {
      case 'orbit':
        this.x += (ox - this.x) * Math.min(1, dt * 10);
        this.y += (oy - this.y) * Math.min(1, dt * 10);
        break;
      case 'go': {
        const k = Math.min(1, this.modeT / ZIP_TIME);
        const e = k * k;
        this.x = this.fromX + (this.toX - this.fromX) * e;
        this.y = this.fromY + (this.toY - this.fromY) * e;
        sc = 1.15;
        if (k >= 1) {
          this.mode = 'back';
          this.modeT = 0;
          this.fromX = this.toX;
          this.fromY = this.toY;
        }
        break;
      }
      case 'back': {
        const k = Math.min(1, this.modeT / BACK_TIME);
        const e = 1 - (1 - k) * (1 - k);
        this.x = this.fromX + (ox - this.fromX) * e;
        this.y = this.fromY + (oy - this.fromY) * e - Math.sin(k * Math.PI) * 6;
        if (k >= 1) this.mode = 'orbit';
        break;
      }
      case 'gone': {
        const k = this.modeT / 0.25;
        this.root.alpha = Math.max(0, 1 - k);
        sc = 1 + k * 0.5;
        if (k >= 1) {
          this.free = true;
          this.root.visible = false;
          return true;
        }
        break;
      }
    }
    const tex = this.frames[Math.floor(this.t * 8) % this.frames.length];
    if (this.sprite.texture !== tex) this.sprite.texture = tex;
    this.sprite.scale.set(sc * (Math.cos(ang) < 0 && this.mode === 'orbit' ? -1 : 1), sc);
    this.root.position.set(Math.round(this.x), Math.round(this.y));
    // behind the hero while on the far side of the orbit
    this.root.zIndex = this.mode === 'orbit' && Math.sin(ang) < 0 ? hy - 1 : hy + 1;
    return false;
  }
}
