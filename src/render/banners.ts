// Stage-flow overlays: the slide-in banner (STAGE / RECOMPILED / GATE BOSS / CLEAR / WALL), the
// boss HP bar under the HUD and the firewall chip.
import { BitmapText, CanvasSource, Container, Sprite, Texture, TilingSprite } from 'pixi.js';
import type { FirewallId } from '../sim';
import { FIREWALL_INFO } from '../sim';
import type { TextureBank } from './assets';
import { Bar } from './bar';
import { COL } from './colors';
import { FONT, FONT_BASE } from './fonts';
import type { Layout } from './layout';

function text(size: number, color: number, anchorX = 0.5, anchorY = 0.5): BitmapText {
  const t = new BitmapText({ text: '', style: { fontFamily: FONT, fontSize: FONT_BASE } });
  t.anchor.set(anchorX, anchorY);
  t.scale.set(size / FONT_BASE);
  t.tint = color;
  return t;
}

function hazardTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 4;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 8 < 4 ? '#e8443a' : '#1b1430';
      ctx.fillRect(x, y, 1, 1);
    }
  return new Texture({ source: new CanvasSource({ resource: c, scaleMode: 'nearest' }) });
}

export type BannerKind = 'stage' | 'restart' | 'boss' | 'clear' | 'fail' | 'unlock';

export class Banners {
  readonly root = new Container();
  private band = new Sprite(Texture.WHITE);
  private edgeTop = new Sprite(Texture.WHITE);
  private edgeBot = new Sprite(Texture.WHITE);
  private stripesTop: TilingSprite;
  private stripesBot: TilingSprite;
  private title = text(20, COL.white);
  private sub = text(7, COL.cream);
  private icon: Sprite;
  private fwLine = text(6, COL.cream);
  private t = 0;
  private dur = 1.1;
  private active = false;
  private kind: BannerKind = 'stage';
  private W = 180;
  private cy = 90;
  private hazardTex: Texture;
  private iconOn = false;
  private subSize = 7;

  constructor(private bank: TextureBank) {
    this.hazardTex = hazardTexture();
    this.stripesTop = new TilingSprite({ texture: this.hazardTex, width: 180, height: 4 });
    this.stripesBot = new TilingSprite({ texture: this.hazardTex, width: 180, height: 4 });
    this.band.tint = COL.ink;
    this.band.alpha = 0.88;
    this.edgeTop.tint = COL.cyan;
    this.edgeBot.tint = COL.cyan;
    this.icon = new Sprite(bank.tex('i_gold'));
    this.icon.anchor.set(0.5);
    this.icon.roundPixels = true;
    this.fwLine.style.wordWrap = true;
    this.fwLine.style.align = 'center';
    this.root.addChild(this.band, this.edgeTop, this.edgeBot, this.stripesTop, this.stripesBot, this.title, this.sub, this.icon, this.fwLine);
    this.root.visible = false;
  }

  layout(L: Layout) {
    this.W = L.W;
    this.cy = Math.round(L.topY + (L.bottomY - L.topY) * 0.42);
    this.band.width = L.W;
    this.edgeTop.width = this.edgeBot.width = L.W;
    this.stripesTop.width = this.stripesBot.width = L.W;
    this.fwLine.style.wordWrapWidth = ((L.W - 36) * FONT_BASE) / 6;
  }

  show(kind: BannerKind, title: string, sub: string, firewall: FirewallId | null = null, speed = 1) {
    this.kind = kind;
    this.active = true;
    this.t = 0;
    this.dur = (kind === 'boss' ? 1.7 : kind === 'unlock' ? 1.4 : kind === 'clear' || kind === 'fail' ? 1.05 : 0.95) / Math.max(1, speed * 0.75);
    this.root.visible = true;
    this.title.text = title;
    this.sub.text = sub;
    const big = kind === 'boss' ? 17 : kind === 'restart' || kind === 'unlock' ? 15 : 20;
    this.title.scale.set(big / FONT_BASE);
    const colors: Record<BannerKind, [number, number, number]> = {
      stage: [COL.white, COL.cyan, COL.lavender],
      restart: [COL.cyan, COL.cyan, COL.frost],
      boss: [COL.ember, COL.red, COL.cream],
      clear: [COL.gold, COL.gold, COL.gold],
      fail: [COL.red, COL.red, COL.cream],
      unlock: [COL.gold, COL.cyan, COL.cream],
    };
    const [tc, ec, sc] = colors[kind];
    this.title.tint = tc;
    this.edgeTop.tint = this.edgeBot.tint = ec;
    this.sub.tint = sc;
    const hazard = kind === 'boss' || kind === 'fail';
    this.stripesTop.visible = this.stripesBot.visible = hazard;
    this.edgeTop.visible = this.edgeBot.visible = !hazard;
    this.iconOn = kind === 'clear' || (kind === 'boss' && !!firewall);
    this.icon.visible = false;
    this.subSize = kind === 'clear' ? 11 : 7;
    this.sub.scale.set(this.subSize / FONT_BASE);
    this.icon.texture = this.bank.tex(kind === 'clear' ? 'i_gold' : 'i_firewall');
    this.band.tint = kind === 'fail' ? 0x2a0e1e : COL.ink;
    if (kind === 'boss' && firewall) {
      const info = FIREWALL_INFO[firewall];
      this.fwLine.text = info.text;
      this.fwLine.visible = true;
      this.sub.text = 'FIREWALL: ' + info.name.toUpperCase();
    } else this.fwLine.visible = false;
  }

  hide() {
    this.active = false;
    this.root.visible = false;
  }

  /** Fast fade if a new stage starts while an end banner is still up. */
  dismiss() {
    if (this.active && this.t < this.dur - 0.15) this.t = this.dur - 0.15;
  }

  update(dt: number, time: number) {
    if (!this.active) return;
    this.t += dt;
    const t = this.t,
      d = this.dur;
    if (t >= d) {
      this.hide();
      return;
    }
    const inT = 0.16,
      outT = 0.18;
    const boss = this.kind === 'boss';
    const bandH = boss ? 44 : this.kind === 'clear' ? 38 : this.sub.text.length > 0 ? 34 : 26;
    // band opens vertically, text slides in from the left with overshoot and out to the right
    let open: number, slide: number;
    if (t < inT) {
      const k = t / inT;
      open = 1 - (1 - k) * (1 - k);
      slide = -1 + this.backOut(k);
    } else if (t > d - outT) {
      const k = (t - (d - outT)) / outT;
      open = 1 - k * k;
      slide = k * k;
    } else {
      open = 1;
      slide = 0;
    }
    const h = Math.max(1, Math.round(bandH * open));
    const cy = this.cy;
    const top = Math.round(cy - h / 2);
    this.band.position.set(0, top);
    this.band.height = h;
    this.edgeTop.position.set(0, top - 1);
    this.edgeTop.height = 1;
    this.edgeBot.position.set(0, top + h);
    this.edgeBot.height = 1;
    this.stripesTop.position.set(0, top - 4);
    this.stripesBot.position.set(0, top + h);
    this.stripesTop.tilePosition.x = time * 24;
    this.stripesBot.tilePosition.x = -time * 24;
    const sx = Math.round(this.W / 2 + slide * this.W * 0.9);
    const textOn = open > 0.6;
    this.title.visible = this.sub.visible = textOn;
    const hasSub = this.sub.text.length > 0;
    const titleY = boss ? cy - 12 : hasSub ? cy - 5 : cy;
    this.title.position.set(sx, Math.round(titleY));
    if (boss) this.title.tint = Math.floor(time * 8) % 2 ? COL.ember : COL.red;
    const subY = Math.round(titleY + (boss ? 12 : this.kind === 'clear' ? 15 : 13));
    this.sub.position.set(sx + (this.iconOn && !boss ? 7 : 0), subY);
    this.icon.visible = this.iconOn && textOn;
    if (this.iconOn) {
      if (boss) this.icon.position.set(Math.round(sx - this.sub.width / 2 - 8), subY);
      else this.icon.position.set(Math.round(sx + 7 - this.sub.width / 2 - 8), subY);
    }
    if (this.fwLine.visible || boss) {
      this.fwLine.visible = textOn && boss;
      this.fwLine.position.set(sx, Math.round(cy + 13));
    }
    // title punch on entry
    const big = boss ? 17 : this.kind === 'restart' ? 15 : 20;
    const punch = t < inT + 0.12 ? Math.sin(Math.min(1, (t - inT * 0.5) / 0.2) * Math.PI) * 0.18 : 0;
    this.title.scale.set((big / FONT_BASE) * (1 + Math.max(0, punch)));
  }

  private backOut(k: number): number {
    const c1 = 1.70158,
      c3 = c1 + 1;
    return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
  }

  destroy() {
    this.hazardTex.destroy(true);
  }
}

/** Boss HP bar under the HUD with the firewall chip. */
export class BossBar {
  readonly root = new Container();
  private bar: Bar;
  private name = text(6, COL.magenta, 0, 1);
  private fwIcon: Sprite;
  private fwName = text(6, COL.ember, 1, 1);
  private hpText = text(6, COL.cream, 0, 1);
  private showT = 0;
  private on = false;
  private W = 180;
  private y = 10;
  private hp = 1;
  private shield = 0;
  private lastPct = -1;

  constructor(private bank: TextureBank) {
    this.bar = new Bar(140, 4, COL.magenta);
    this.fwIcon = new Sprite(bank.tex('i_firewall'));
    this.fwIcon.anchor.set(0.5, 1);
    this.fwIcon.scale.set(0.75);
    this.root.addChild(this.bar, this.name, this.fwIcon, this.fwName, this.hpText);
    this.root.visible = false;
    this.name.text = 'WARDEN';
  }

  layout(L: Layout) {
    this.W = L.W;
    this.y = Math.max(10, L.hudTop + 9);
    this.bar.resize(L.W - 36);
    if (this.on) this.place();
  }

  show(firewall: FirewallId | null) {
    this.on = true;
    this.showT = 0;
    this.root.visible = true;
    this.fwIcon.texture = this.bank.tex('i_firewall');
    this.fwIcon.visible = !!firewall;
    this.fwName.text = firewall ? FIREWALL_INFO[firewall].name.toUpperCase() : '';
    this.bar.set(1, 0, true);
    this.lastPct = -1;
    this.hpText.text = '100%';
    this.place();
  }

  /** Static layout (children are relative to root, which only slides vertically). */
  private place() {
    const x0 = 18;
    this.bar.position.set(x0, 3);
    this.name.position.set(x0, 1);
    this.hpText.position.set(Math.round(x0 + this.name.width + 4), 1);
    this.fwName.position.set(this.W - 18, 1);
    this.fwIcon.position.set(Math.round(this.W - 18 - this.fwName.width - 6), 2);
  }

  hide() {
    this.on = false;
    this.root.visible = false;
  }

  get visible(): boolean {
    return this.on;
  }

  set(hp: number, maxHp: number, shield: number, maxShield: number) {
    this.hp = maxHp > 0 ? hp / maxHp : 0;
    this.shield = maxShield > 0 ? shield / maxShield : 0;
    this.bar.set(this.hp, this.shield);
  }

  update(dt: number, time: number) {
    if (!this.on) return;
    this.showT += dt;
    const k = Math.min(1, this.showT / 0.3);
    const drop = (1 - k) * (1 - k) * 14;
    this.root.alpha = k;
    this.root.y = Math.round(this.y - drop);
    const pct = Math.ceil(this.hp * 100);
    if (pct !== this.lastPct) {
      this.lastPct = pct;
      this.hpText.text = pct + '%';
    }
    this.bar.update(dt);
    this.name.tint = Math.floor(time * 3) % 2 ? COL.magenta : COL.pure;
  }
}
