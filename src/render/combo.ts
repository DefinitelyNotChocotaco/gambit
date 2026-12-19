// The chain read-out: the hero's executed actions stack up the left wall as glowing icons (a live
// "stack trace" of the program), with a climbing CHAIN ×N counter and the chain's running damage.
import { BitmapText, Container, Sprite, Texture } from 'pixi.js';
import type { ActionId } from '../sim';
import { fmt } from '../game/format';
import type { AtlasMap, TextureBank } from './assets';
import { ACTION_COLOR, COL, chainColor } from './colors';
import { FONT, FONT_BASE } from './fonts';
import { WALL, type Layout } from './layout';
import { ADD, type Particles } from './particles';

const MAX_ICONS = 14;

interface Slot {
  icon: Sprite;
  link: Sprite;
  popT: number;
  y: number;
  on: boolean;
}

export class ComboHud {
  readonly root = new Container();
  private plate = new Sprite(Texture.WHITE);
  private slots: Slot[] = [];
  private label: BitmapText;
  private count: BitmapText;
  private total: BitmapText;
  private n = 0;
  private expected = 0;
  private pos = 0;
  private totalDmg = 0;
  private shownDmg = 0;
  private punch = 0;
  private totalPunch = 0;
  private lastShown = -1;
  private alpha = 0;
  private holdT = 0;
  private textY = 0;
  private overheat = false;
  private spacing = 13;
  private floorY = 170;
  private topY = 20;

  constructor(
    private bank: TextureBank,
    private atlas: AtlasMap,
    private fx: Particles,
  ) {
    this.plate.tint = COL.ink;
    this.plate.alpha = 0.6;
    this.root.addChild(this.plate);
    for (let i = 0; i < MAX_ICONS; i++) {
      const link = new Sprite(Texture.WHITE);
      link.tint = COL.cyan;
      link.width = 2;
      link.visible = false;
      const icon = new Sprite(bank.tex('a_strike'));
      icon.anchor.set(0.5);
      icon.visible = false;
      icon.roundPixels = true;
      this.root.addChild(link, icon);
      this.slots.push({ icon, link, popT: 0, y: 0, on: false });
    }
    this.label = new BitmapText({ text: 'CHAIN', style: { fontFamily: FONT, fontSize: FONT_BASE } });
    this.label.tint = COL.lavender;
    this.label.anchor.set(0, 1);
    this.label.scale.set(6 / FONT_BASE);
    this.count = new BitmapText({ text: '×2', style: { fontFamily: FONT, fontSize: FONT_BASE } });
    this.count.anchor.set(0, 0.5);
    this.total = new BitmapText({ text: '', style: { fontFamily: FONT, fontSize: FONT_BASE } });
    this.total.anchor.set(0, 0);
    this.total.tint = COL.gold;
    this.total.scale.set(7 / FONT_BASE);
    this.root.addChild(this.label, this.count, this.total);
    this.root.alpha = 0;
  }

  layout(L: Layout) {
    this.floorY = L.floorY;
    this.topY = L.topY;
  }

  /** A new chain of `n` actions is about to play. Chains of 1 don't show the HUD. */
  begin(n: number) {
    this.expected = n;
    this.n = 0;
    this.pos = 0;
    this.totalDmg = 0;
    this.shownDmg = 0;
    this.overheat = false;
    this.totalPunch = 0;
    this.lastShown = -1;
    for (const s of this.slots) {
      s.on = false;
      s.icon.visible = false;
      s.link.visible = false;
    }
    if (n < 2) {
      this.holdT = 0;
      return;
    }
    const avail = this.floorY - 8 - (this.topY + 6);
    this.spacing = Math.max(7, Math.min(13, Math.floor(avail / Math.min(n, MAX_ICONS))));
    this.alpha = 1;
    this.holdT = 99;
    this.textY = this.floorY - 8;
    this.label.visible = false;
    this.count.visible = false;
    this.total.visible = false;
  }

  /** One action fired at chain position `pos`. */
  step(action: ActionId, pos: number, loop: boolean) {
    if (this.expected < 2) return;
    this.pos = pos;
    const i = Math.min(this.n, MAX_ICONS - 1);
    if (this.n >= MAX_ICONS) {
      // scroll: drop the oldest icon
      for (let k = 0; k < MAX_ICONS - 1; k++) this.slots[k].icon.texture = this.slots[k + 1].icon.texture;
    }
    this.n++;
    const s = this.slots[i];
    s.on = true;
    s.popT = 0;
    s.y = this.floorY - 8 - i * this.spacing;
    s.icon.texture = this.bank.tex(`a_${action}`);
    s.icon.visible = true;
    s.icon.position.set(WALL / 2, s.y);
    s.icon.tint = loop ? COL.frost : 0xffffff;
    if (i > 0) {
      const prev = this.slots[i - 1];
      s.link.visible = true;
      s.link.position.set(WALL / 2 - 1, s.y);
      s.link.height = prev.y - s.y;
      s.link.tint = chainColor(pos);
    }
    const g = this.fx.spawn(ADD, this.atlas.glow, WALL / 2, s.y);
    if (g) {
      g.life = 0.35;
      g.color = ACTION_COLOR[action];
      g.s0 = 0.9;
      g.s1 = 0.4;
      g.a0 = 0.9;
    }
    this.overheat = pos >= 9;
    if (pos >= 2) {
      this.label.visible = this.count.visible = this.total.visible = true;
      this.label.text = this.overheat ? 'OVERHEAT' : 'CHAIN';
      this.count.text = '×' + pos;
      this.punch = 1;
    }
  }

  addDamage(amount: number) {
    if (this.expected < 2) return;
    this.totalDmg += amount;
  }

  /** The chain is over; hold the read-out briefly then fade. */
  end() {
    if (this.expected < 2) return;
    this.holdT = 0.75;
    this.totalPunch = 1;
  }

  hide() {
    this.holdT = 0;
    this.alpha = 0;
    this.root.alpha = 0;
  }

  update(dt: number, time: number) {
    if (this.holdT < 90) {
      this.holdT -= dt;
      if (this.holdT <= 0) this.alpha = Math.max(0, this.alpha - dt * 4);
    }
    this.root.alpha = this.alpha;
    if (this.alpha <= 0) return;

    // plate grows behind the icons
    const top = this.n > 0 ? this.slots[Math.min(this.n, MAX_ICONS) - 1].y - 7 : this.floorY - 8;
    this.plate.position.set(1, top);
    this.plate.width = WALL - 2;
    this.plate.height = Math.max(0, this.floorY - 1 - top);
    this.plate.visible = this.n > 0;

    for (let i = 0; i < MAX_ICONS; i++) {
      const s = this.slots[i];
      if (!s.on) continue;
      s.popT += dt;
      const k = Math.min(1, s.popT / 0.14);
      const sc = k < 1 ? 1.7 - 0.7 * k + Math.sin(k * Math.PI) * 0.25 : 1;
      s.icon.scale.set(sc);
    }

    // counter climbs with the stack
    const targetY = this.n > 0 ? this.slots[Math.min(this.n, MAX_ICONS) - 1].y : this.floorY - 8;
    this.textY += (targetY - this.textY) * Math.min(1, dt * 18);
    this.punch = Math.max(0, this.punch - dt * 5);
    const p = this.punch;
    const col = this.overheat ? COL.red : chainColor(this.pos);
    this.count.tint = col;
    const size = Math.min(19, 12 + this.pos * 0.8);
    this.count.scale.set(((size / FONT_BASE) * (1 + 0.55 * p * p)));
    let jx = 0;
    if (this.overheat) jx = Math.round(Math.sin(time * 60) * 1);
    const x = WALL + 3;
    this.count.position.set(x + jx, Math.round(this.textY));
    this.label.position.set(x + 1, Math.round(this.textY - (size * 0.5 + 1) * (1 + 0.2 * p)));
    this.label.tint = this.overheat ? (Math.floor(time * 10) % 2 ? COL.red : COL.ember) : COL.lavender;

    // running total counts up
    this.shownDmg += (this.totalDmg - this.shownDmg) * Math.min(1, dt * 14);
    if (this.totalDmg - this.shownDmg < this.totalDmg * 0.002) this.shownDmg = this.totalDmg;
    if (this.total.visible) {
      if (this.shownDmg !== this.lastShown) {
        this.lastShown = this.shownDmg;
        const s = fmt(this.shownDmg);
        if (this.total.text !== s) this.total.text = s;
      }
      // the chain's total lands with a punch when the last action resolves
      this.totalPunch = Math.max(0, this.totalPunch - dt * 4);
      const tp = this.totalPunch;
      this.total.scale.set((7 / FONT_BASE) * (1 + 0.6 * tp * tp));
      this.total.tint = tp > 0.5 ? COL.pure : COL.gold;
      this.total.position.set(x + 1, Math.round(this.textY + size * 0.5 + 1));
    }
  }
}
