// The wind-up automaton: idle bob, cast frames while its program runs, hurt flash + shake,
// HP and mana bars on the ledge below it.
import { Container, Sprite, type Texture } from 'pixi.js';
import type { TextureBank } from './assets';
import { Bar } from './bar';
import { COL, lerpColor } from './colors';
import { PALETTE } from './pixel/palette';

const IDLE0 = 0,
  IDLE1 = 1,
  CAST0 = 2,
  CAST1 = 3,
  HURT = 4;

export class HeroView {
  readonly root = new Container();
  readonly bars = new Container();
  private body = new Container();
  private sprite: Sprite;
  private hp: Bar;
  private mana: Bar;
  private castT = 0;
  private castFrame = 0;
  private hurtT = 0;
  private flashT = 0;
  private shakeT = 0;
  private squash = 0;
  private bobT = 0;
  private hpV = 1;
  private down = false;
  private lowPulse = 0;
  private frames: Texture[];
  private hurtFrames: Texture[];

  constructor(private bank: TextureBank) {
    this.frames = bank.frameSet('hero');
    this.hurtFrames = bank.frameSet('hero', PALETTE.r);
    this.sprite = new Sprite(this.frames[IDLE0 % this.frames.length]);
    this.sprite.anchor.set(0.5, 1);
    this.sprite.roundPixels = true;
    this.body.addChild(this.sprite);
    this.root.addChild(this.body);
    this.hp = new Bar(30, 3, COL.green);
    this.mana = new Bar(30, 2, COL.cyan, COL.white);
    this.hp.position.set(-15, 0);
    this.mana.position.set(-15, 5);
    this.bars.addChild(this.hp, this.mana);
  }

  place(x: number, y: number) {
    this.root.position.set(x, y);
    this.bars.position.set(x, y + 10);
  }

  get headY(): number {
    return this.root.y - this.bank.height('hero');
  }

  get x(): number {
    return this.root.x;
  }

  get y(): number {
    return this.root.y;
  }

  reset() {
    this.down = false;
    this.castT = this.hurtT = this.flashT = this.shakeT = 0;
    this.root.alpha = 1;
  }

  cast() {
    this.castT = 0.18;
    this.castFrame = this.castFrame ? 0 : 1;
    this.squash = 1;
  }

  hurt() {
    this.hurtT = 0.26;
    this.flashT = 0.08;
    this.shakeT = 0.2;
  }

  knockOut() {
    this.down = true;
    this.hurtT = 9;
  }

  setHp(hp: number, max: number, instant = false) {
    this.hpV = max > 0 ? hp / max : 0;
    this.hp.set(this.hpV, 0, instant);
    this.hp.setColor(this.hpV < 0.3 ? COL.red : this.hpV < 0.55 ? lerpColor(COL.gold, COL.green, (this.hpV - 0.3) / 0.25) : COL.green);
  }

  setMana(m: number, max: number, instant = false) {
    this.mana.set(max > 0 ? m / max : 0, 0, instant);
  }

  update(dt: number, time: number) {
    this.hp.update(dt);
    this.mana.update(dt);
    this.bobT += dt;
    if (this.castT > 0) this.castT -= dt;
    if (this.hurtT > 0) this.hurtT -= dt;
    if (this.flashT > 0) this.flashT -= dt;
    if (this.shakeT > 0) this.shakeT -= dt;
    this.squash = Math.max(0, this.squash - dt * 9);

    let frame: number;
    if (this.hurtT > 0) frame = HURT;
    else if (this.castT > 0) frame = this.castFrame ? CAST1 : CAST0;
    else frame = Math.floor(this.bobT * 2.4) % 2 ? IDLE1 : IDLE0;
    const set = this.flashT > 0 ? this.hurtFrames : this.frames;
    const tex = set[frame % set.length];
    if (this.sprite.texture !== tex) this.sprite.texture = tex;

    // squash & stretch on cast, 1px bob on idle
    const sq = this.squash;
    this.body.scale.set(1 - 0.1 * sq, 1 + 0.14 * sq);
    const bob = this.castT > 0 || this.down ? 0 : Math.floor(this.bobT * 2.4) % 2 ? -1 : 0;
    const sh = this.shakeT > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
    this.body.position.set(sh, bob);
    if (this.down) this.root.alpha = 0.55 + 0.25 * Math.sin(time * 10);

    // low-HP warning pulse on the bar
    if (this.hpV < 0.3 && !this.down) {
      this.lowPulse += dt * 8;
      this.hp.alpha = 0.7 + 0.3 * Math.sin(this.lowPulse);
    } else this.hp.alpha = 1;
  }
}
