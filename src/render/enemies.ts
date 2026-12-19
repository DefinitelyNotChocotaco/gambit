// One bug in the well. Owns its sprite, shadow, burn flame, status badges and HP/shield bar.
// Visual HP/shield/status are driven by *events as they play*, not by the sim state, so numbers,
// bars and deaths stay in sync with the chain animation.
import { Container, Sprite, type Texture } from 'pixi.js';
import type { EnemyKind, EnemyState } from '../sim';
import type { AtlasMap, TextureBank } from './assets';
import { Bar } from './bar';
import { COL } from './colors';
import type { Layout } from './layout';

const FROZEN_TINT = 0x9ad8ff;
const ANIM_FPS: Record<EnemyKind, number> = { slime: 3, bat: 7, imp: 4, beetle: 4, golem: 2.5, warden: 2.5 };

export class EnemyView {
  readonly root = new Container();
  private shadow: Sprite;
  private aura: Sprite;
  private body = new Container();
  private sprite: Sprite;
  private flame: Sprite;
  private badges: Sprite[] = [];
  private bar: Bar;

  id = 0;
  kind: EnemyKind = 'slime';
  boss = false;
  state: EnemyState | null = null;
  simX = 0;
  prevY = 0;
  curY = 0;
  hp = 1;
  maxHp = 1;
  shield = 0;
  maxShield = 0;
  burning = false;
  frozen = false;
  dying = false;
  deathT = 0;
  free = true;
  spawnT = 0;
  /** Current visual position of the feet (logical px). */
  px = 0;
  py = 0;
  private animT = 0;
  private flashT = 0;
  private knock = 0;
  private knockV = 0;
  private lungeT = 0;
  private squash = 0;
  private w = 14;
  private h = 12;
  private barShown = false;
  private celebrate = false;
  private frames: Texture[] = [];
  private flashFrames: Texture[] = [];

  constructor(
    private bank: TextureBank,
    private atlas: AtlasMap,
  ) {
    this.shadow = new Sprite(atlas.shadow[0]);
    this.shadow.anchor.set(0.5, 0.5);
    this.aura = new Sprite(atlas.glow[0]);
    this.aura.anchor.set(0.5);
    this.aura.blendMode = 'add';
    this.aura.tint = COL.magenta;
    this.sprite = new Sprite(bank.tex('slime', 0));
    this.sprite.anchor.set(0.5, 1);
    this.sprite.roundPixels = true;
    this.flame = new Sprite(atlas.fx_flame[0]);
    this.flame.anchor.set(0.5, 1);
    this.flame.visible = false;
    this.body.addChild(this.sprite, this.flame);
    for (let i = 0; i < 3; i++) {
      const b = new Sprite(bank.tex('st_burn'));
      b.anchor.set(0.5, 1);
      b.visible = false;
      b.roundPixels = true;
      this.badges.push(b);
    }
    this.bar = new Bar(14, 2, COL.red, COL.ember);
    this.root.addChild(this.shadow, this.aura, this.body, this.bar, ...this.badges);
    this.root.visible = false;
  }

  init(state: EnemyState) {
    this.free = false;
    this.state = state;
    this.id = state.id;
    this.kind = state.kind;
    this.boss = state.boss;
    this.simX = state.x;
    this.prevY = -0.12;
    this.curY = state.y;
    this.hp = state.hp;
    this.maxHp = state.maxHp;
    this.shield = state.shield;
    this.maxShield = state.maxShield;
    this.burning = state.burnTicks > 0;
    this.frozen = state.frozenTicks > 0;
    this.dying = false;
    this.deathT = 0;
    this.spawnT = 0;
    this.animT = Math.random() * 3;
    this.flashT = this.knock = this.knockV = this.lungeT = this.squash = 0;
    this.celebrate = false;
    this.w = this.bank.width(this.kind);
    this.h = this.bank.height(this.kind);
    this.frames = this.bank.frameSet(this.kind);
    this.flashFrames = this.bank.frameSet(this.kind, '#ffffff');
    this.sprite.texture = this.frames[0];
    this.sprite.tint = 0xffffff;
    this.sprite.alpha = 1;
    this.body.scale.set(1);
    this.body.alpha = 1;
    this.shadow.scale.set(Math.max(0.6, this.w / 16), 1);
    this.aura.visible = this.boss;
    this.aura.scale.set(1.6, 1.4);
    this.bar.resize(this.boss ? 26 : Math.max(10, Math.min(16, this.w - 2)));
    this.bar.position.set(-Math.round(this.bar.w / 2), -this.h - 4);
    this.barShown = false;
    this.bar.visible = false;
    this.bar.set(1, 0, true);
    this.root.visible = true;
    this.root.alpha = 1;
    this.refreshBadges();
    this.refreshBar(true);
  }

  release() {
    this.free = true;
    this.state = null;
    this.root.visible = false;
  }

  /** Head-top position for numbers/badges. */
  get headY(): number {
    return this.py - this.h - (this.kind === 'bat' ? 4 : 0);
  }

  get midY(): number {
    return this.py - this.h * 0.5 - (this.kind === 'bat' ? 4 : 0);
  }

  get width(): number {
    return this.w;
  }

  get height(): number {
    return this.h;
  }

  /** New tick: the sim moved the bug. */
  onTick() {
    if (!this.state || this.dying) return;
    this.prevY = this.curY;
    this.curY = this.state.y;
  }

  hit(strength: number) {
    this.flashT = 0.07;
    this.knockV = Math.min(70, 28 + strength * 10);
    this.squash = 1;
  }

  lunge() {
    this.lungeT = 0.22;
  }

  damage(amount: number, shielded: boolean) {
    if (shielded) this.shield = Math.max(0, this.shield - amount);
    else this.hp = Math.max(0, this.hp - amount);
    this.refreshBar(false);
  }

  breakShield() {
    this.shield = 0;
    this.refreshBar(false);
    this.refreshBadges();
  }

  raiseShield() {
    this.shield = this.maxShield;
    this.refreshBar(false);
    this.refreshBadges();
  }

  setStatus(status: 'burn' | 'frozen', on: boolean) {
    if (status === 'burn') this.burning = on;
    else this.frozen = on;
    this.refreshBadges();
  }

  die() {
    this.dying = true;
    this.deathT = 0;
    this.flashT = 0.06;
    this.bar.visible = false;
    for (const b of this.badges) b.visible = false;
    this.flame.visible = false;
  }

  /** Wins the stage (hero fell): little hop. */
  cheer() {
    this.celebrate = true;
  }

  private refreshBar(instant: boolean) {
    const show = !this.boss && (this.hp < this.maxHp - 1e-9 || this.shield > 0);
    if (show && !this.barShown) {
      this.barShown = true;
      instant = true;
    }
    this.bar.visible = show && !this.dying;
    this.bar.set(this.maxHp > 0 ? this.hp / this.maxHp : 0, this.maxShield > 0 ? this.shield / this.maxShield : 0, instant);
  }

  private refreshBadges() {
    let n = 0;
    const set = (id: string) => {
      const b = this.badges[n++];
      b.texture = this.bank.tex(id);
      b.visible = !this.dying;
    };
    if (this.shield > 0) set('st_shield');
    if (this.burning) set('st_burn');
    if (this.frozen) set('st_frozen');
    for (let i = n; i < 3; i++) this.badges[i].visible = false;
    const gap = 8;
    const x0 = -((n - 1) * gap) / 2;
    const top = -this.h - (this.barShown || this.boss ? 7 : 3) - (this.kind === 'bat' ? 4 : 0);
    for (let i = 0; i < n; i++) this.badges[i].position.set(Math.round(x0 + i * gap), top);
  }

  /** Returns true when the death animation has finished and the view can be released. */
  update(dt: number, time: number, progress: number, L: Layout): boolean {
    this.spawnT += dt;
    if (!this.frozen || this.dying) this.animT += dt;
    if (this.flashT > 0) this.flashT -= dt;
    this.squash = Math.max(0, this.squash - dt * 8);
    // knockback spring (pushes the bug back up the well, away from the hero)
    this.knock += this.knockV * dt;
    this.knockV -= (this.knock * 160 + this.knockV * 14) * dt;
    if (this.lungeT > 0) this.lungeT -= dt;

    const y = this.dying ? this.curY : this.prevY + (this.curY - this.prevY) * progress;
    this.px = L.enemyX(this.simX, y);
    this.py = L.enemyY(y) + (this.boss ? Math.round((1 - y) * 16) : 0);
    let bodyY = -this.knock;
    if (this.lungeT > 0) bodyY += Math.sin((1 - this.lungeT / 0.22) * Math.PI) * 5;

    const fps = ANIM_FPS[this.kind];
    const fi = Math.floor(this.animT * fps) % this.frames.length;
    if (this.kind === 'bat') bodyY += -4 + Math.round(Math.sin(this.animT * 5) * 1.5);
    else if (!this.frozen && fi === 1) bodyY -= 1;
    if (this.celebrate) bodyY -= Math.abs(Math.sin(time * 9)) * 3;

    this.root.position.set(Math.round(this.px), Math.round(this.py));
    this.root.zIndex = this.py;
    this.body.y = Math.round(bodyY);

    const flash = this.flashT > 0;
    const tex = (flash ? this.flashFrames : this.frames)[fi];
    if (this.sprite.texture !== tex) this.sprite.texture = tex;
    this.sprite.tint = this.frozen && !flash ? FROZEN_TINT : 0xffffff;
    const sq = this.squash;
    this.body.scale.set(1 + 0.18 * sq, 1 - 0.16 * sq);

    // shadow shrinks for fliers
    this.shadow.alpha = this.kind === 'bat' ? 0.55 : 0.9;

    if (this.boss) {
      const p = 0.5 + 0.5 * Math.sin(time * 3);
      this.aura.alpha = 0.18 + 0.12 * p;
      this.aura.y = -this.h * 0.5;
    }

    // burn flame overlay
    if (this.burning && !this.dying) {
      this.flame.visible = true;
      const ff = this.atlas.fx_flame;
      this.flame.texture = ff[Math.floor(time * 12 + this.id) % ff.length];
      this.flame.y = -1;
      this.flame.x = ((Math.floor(time * 7 + this.id * 3) % 3) - 1) * 1;
      this.flame.alpha = 0.8;
      const s = this.boss ? 1.5 : this.w > 15 ? 1.3 : 1.1;
      this.flame.scale.set(s);
    } else this.flame.visible = false;

    // spawn glitch-in flicker
    if (this.spawnT < 0.4 && !this.dying) {
      const k = this.spawnT / 0.4;
      this.body.alpha = k < 0.75 ? (Math.floor(this.spawnT * 30) % 2 ? 0.25 : 0.9) : 1;
      this.root.alpha = Math.min(1, 0.4 + k);
    } else if (!this.dying) {
      this.body.alpha = 1;
      this.root.alpha = 1;
    }

    this.bar.update(dt);

    if (this.dying) {
      this.deathT += dt;
      const k = this.deathT / 0.14;
      this.body.scale.set(1 + 0.35 * k, Math.max(0, 1 - k));
      this.shadow.alpha = Math.max(0, 1 - k);
      this.aura.alpha *= Math.max(0, 1 - k);
      if (k >= 1) return true;
    }
    return false;
  }
}
