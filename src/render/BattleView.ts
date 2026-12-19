// The battle view: watches the hero's program execute.
// BattleView owns the frame loop — every Pixi frame it calls runner.update(dt) and then animates.
// Each runner tick's events are turned into a short timeline: the chain's actions play as a rapid
// sequence (cast → projectile → impact → numbers), then familiars, burns and enemy attacks.
import { Application, Container, Sprite, Texture, TextureStyle } from 'pixi.js';
import { fmt, fmtMult } from '../game/format';
import type { Runner, RunnerEvent } from '../game/runner';
import { BALANCE, type ActionId, type Battle, type BattleEvent, type BonusId, type EnemyKind, type EnemyState, type FailReason } from '../sim';
import { TextureBank, buildAtlas, type AtlasMap } from './assets';
import { BossBar, Banners } from './banners';
import { ComboHud } from './combo';
import { ACTION_COLOR, BG_COLOR, COL, KIND_COLOR, chainColor, lerpColor } from './colors';
import { Coins } from './coins';
import { EnemyView } from './enemies';
import { FamiliarView, ZIP_TIME } from './familiars';
import { ensureFont } from './fonts';
import { HeroView } from './hero';
import { Layout } from './layout';
import { ADD, BACK, FRONT, Particles, type Fx } from './particles';
import { musicIntensity, play } from './sfx';
import { FloatTexts } from './texts';
import { Well } from './well';
import type { CanvasSource } from 'pixi.js';

export interface BattleViewOptions {
  /** Screen-space point (CSS px, relative to the mounted element) where gold coins should fly to (the HUD gold counter). */
  coinTarget?: () => { x: number; y: number };
  onCoinsLanded?: (gold: number) => void;
  /** A one-off headline (a new card) to show in place of the next stage banner. */
  takeAnnounce?: () => { title: string; sub: string } | null;
  reducedMotion?: boolean; // no screen shake / hit-stop
  /** CSS px at the top of the element covered by an overlaid HUD (boss bar and spawns sit below it). Default 64. */
  hudInset?: number;
}

type ActEv = Extract<BattleEvent, { t: 'act' }>;
type DieEv = Extract<BattleEvent, { t: 'die' }>;

const enum K {
  Spawn,
  Act,
  Impact,
  Fam,
  FamImpact,
  Burn,
  HeroHit,
  Loose,
  ChainEnd,
  End,
}

interface Step {
  t: number;
  k: K;
  ev: BattleEvent | null;
  act: ActEv | null;
  group: BattleEvent[];
  n: number;
  big: boolean;
  overheat: boolean;
  dur: number;
}

const BONUS_LABEL: Record<BonusId, string> = {
  'strike-burning': 'SCORCH',
  'shatter-frozen': 'SHATTER',
  'shatter-shield': 'CRACK',
  'ignite-frozen': 'MELT',
};

/** Why a link didn't continue (shown after 'chain broke · R3'). */
const BREAK_REASON: Record<FailReason, string> = { cond: '(if)', mana: '(mana)', used: '(repeat)', empty: '(empty)', target: '', cap: '(limit)' };

const REASONS: readonly FailReason[] = ['cond', 'mana', 'used', 'empty', 'target', 'cap'];

const COINS_FOR: Record<EnemyKind, number> = { slime: 2, bat: 2, imp: 3, beetle: 3, golem: 5, warden: 12 };

class Proj {
  active = false;
  f: Fx | null = null;
  fire = true;
  target = 0;
  sx = 0;
  sy = 0;
  tx = 0;
  ty = 0;
  t = 0;
  dur = 0.1;
  side = 1;
  trailT = 0;
}

class IconPop {
  active = false;
  t = 0;
  constructor(public s: Sprite) {}
}

export class BattleView {
  private app: Application | null = null;
  private el: HTMLElement | null = null;
  private ro: ResizeObserver | null = null;
  private unsub: (() => void) | null = null;
  private destroyed = false;
  private reduced: boolean;
  private hudInset: number;

  private L = new Layout();
  private bank = new TextureBank();
  private atlas!: AtlasMap;
  private atlasSource: CanvasSource | null = null;
  private world = new Container();
  private ui = new Container();
  private actors = new Container();
  private well!: Well;
  private fx!: Particles;
  private texts!: FloatTexts;
  private hero!: HeroView;
  private combo!: ComboHud;
  private banners!: Banners;
  private bossBar!: BossBar;
  private coins!: Coins;
  private flash = new Sprite(Texture.WHITE);
  private flashA = 0;
  private glitch: Sprite[] = [];
  private glitchT = 0;
  private pops: IconPop[] = [];

  private enemies = new Map<number, EnemyView>();
  private enemyPool: EnemyView[] = [];
  private familiars = new Map<number, FamiliarView>();
  private famPool: FamiliarView[] = [];
  private enemyList: EnemyView[] = [];
  private famList: FamiliarView[] = [];
  private famSlot = 0;
  private projs: Proj[] = [];

  private queue: Step[] = [];
  private stepPool: Step[] = [];
  private time = 0;
  private hitStop = 0;
  private lastHitStop = -1;
  private shakeAmp = 0;
  private shakeX = 0;
  private shakeY = 0;
  private heroHp = 1;
  private heroMaxHp = 1;
  private heroMana = 1;
  private heroMaxMana = 1;
  private battle: Battle | null = null;
  private stack = new Map<number, { n: number; t: number; off: number }>();
  private slotX = 0;
  private slotY = 0;
  private pendingTag: ActEv | null = null;
  private tagSeen: Partial<Record<BonusId, { t: number; m: number }>> = {};
  /** Floating-text lifetime factor: shorter at high speed so successive ticks don't pile up. */
  private lifeK = 1;
  private lastFirewall = -9;
  private lastBreakKey = -1;
  private lastBreakT = -9;
  private clearBonus = 0;
  private firewall: Battle['firewall'] = null;

  constructor(
    private runner: Runner,
    private opts: BattleViewOptions = {},
  ) {
    this.reduced = !!opts.reducedMotion;
    this.hudInset = opts.hudInset ?? 64;
  }

  // ───────────────────────────── lifecycle ─────────────────────────────

  async mount(el: HTMLElement): Promise<void> {
    this.el = el;
    TextureStyle.defaultOptions.scaleMode = 'nearest';
    await ensureFont();
    if (this.destroyed) return;
    const app = new Application();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.max(1, el.clientWidth),
      h = Math.max(1, el.clientHeight);
    await app.init({
      width: w,
      height: h,
      resolution: dpr,
      autoDensity: true,
      antialias: false,
      roundPixels: true,
      background: BG_COLOR,
      preference: 'webgl',
      powerPreference: 'low-power',
    });
    if (this.destroyed) {
      app.destroy({ removeView: true }, { children: true });
      return;
    }
    this.app = app;
    const canvas = app.canvas;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.imageRendering = 'pixelated';
    el.appendChild(canvas);

    this.build();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.unsub = this.runner.subscribe((e) => this.onRunner(e));
    if (this.runner.battle) this.syncBattle(this.runner.battle);
    app.ticker.add(this.onFrame);
  }

  destroy(): void {
    this.destroyed = true;
    this.unsub?.();
    this.unsub = null;
    this.ro?.disconnect();
    this.ro = null;
    if (this.app) {
      this.app.ticker.remove(this.onFrame);
      this.well?.destroy();
      this.banners?.destroy();
      this.app.destroy({ removeView: true }, { children: true });
      this.app = null;
    }
    this.bank.destroy();
    this.atlasSource?.destroy();
    this.atlasSource = null;
    this.enemies.clear();
    this.familiars.clear();
    this.enemyList.length = 0;
    this.famList.length = 0;
  }

  setReducedMotion(on: boolean): void {
    this.reduced = on;
    if (on) {
      this.shakeAmp = 0;
      this.hitStop = 0;
    }
  }

  private build() {
    const app = this.app!;
    const built = buildAtlas();
    this.atlas = built.map;
    this.atlasSource = built.source;
    const blank = this.atlas.dot1[0];
    this.fx = new Particles(blank, { 0: 24, 1: 80, 2: 60 });
    this.well = new Well(this.bank, this.atlas);
    this.texts = new FloatTexts(44);
    this.hero = new HeroView(this.bank);
    this.combo = new ComboHud(this.bank, this.atlas, this.fx);
    this.banners = new Banners(this.bank);
    this.bossBar = new BossBar(this.bank);
    this.coins = new Coins(
      this.atlas.coin,
      () => this.coinTarget(),
      (gold) => this.opts.onCoinsLanded?.(gold),
      (x, y, i) => this.onCoinLand(x, y, i),
    );
    this.actors.sortableChildren = true;
    this.actors.addChild(this.hero.root);
    this.hero.root.zIndex = 100000;

    for (let i = 0; i < 4; i++) {
      const s = new Sprite(this.bank.tex('i_firewall'));
      s.anchor.set(0.5);
      s.visible = false;
      this.pops.push(new IconPop(s));
    }
    for (let i = 0; i < 16; i++) this.projs.push(new Proj());

    this.world.addChild(
      this.well.back,
      this.fx.layers[BACK],
      this.actors,
      this.hero.bars,
      this.well.front,
      this.fx.layers[FRONT],
      this.fx.layers[ADD],
      this.texts.container,
      ...this.pops.map((p) => p.s),
    );
    this.flash.alpha = 0;
    this.flash.visible = false;
    for (let i = 0; i < 7; i++) {
      const g = new Sprite(Texture.WHITE);
      g.visible = false;
      g.blendMode = 'add';
      this.glitch.push(g);
    }
    this.ui.addChild(this.combo.root, this.bossBar.root, ...this.glitch, this.flash, this.banners.root, this.coins.layer);
    app.stage.addChild(this.world, this.ui);
  }

  private resize() {
    if (!this.app || !this.el) return;
    const w = Math.max(1, this.el.clientWidth),
      h = Math.max(1, this.el.clientHeight);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (this.app.renderer.resolution !== dpr) this.app.renderer.resolution = dpr;
    this.app.renderer.resize(w, h);
    const L = this.L;
    L.update(w, h, dpr, this.hudInset);
    this.world.scale.set(L.scale);
    this.ui.scale.set(L.scale);
    this.ui.position.set(L.offX, L.offY);
    this.well.rebuild(L);
    this.hero.place(L.heroX, L.heroY);
    this.combo.layout(L);
    this.banners.layout(L);
    this.bossBar.layout(L);
    this.flash.width = L.W;
    this.flash.height = L.H;
    this.texts.width = L.W;
  }

  private coinTarget(): { x: number; y: number } {
    const p = this.opts.coinTarget?.();
    if (!p) return { x: 24, y: Math.max(6, this.L.hudTop * 0.5) };
    return { x: this.L.toLogicalX(p.x), y: this.L.toLogicalY(p.y) };
  }

  // ───────────────────────────── runner events ─────────────────────────────

  private onRunner(e: RunnerEvent) {
    if (!this.app) return;
    switch (e.t) {
      case 'battleStart':
        this.onBattleStart(e);
        break;
      case 'tick':
        this.onTick(e.battle, e.events);
        break;
      case 'battleEnd':
        this.onBattleEnd(e);
        break;
    }
  }

  private syncBattle(b: Battle) {
    this.battle = b;
    this.firewall = b.firewall;
    this.heroHp = b.hero.hp;
    this.heroMaxHp = b.hero.maxHp;
    this.heroMana = b.hero.mana;
    this.heroMaxMana = b.hero.maxMana;
    this.hero.setHp(this.heroHp, this.heroMaxHp, true);
    this.hero.setMana(this.heroMana, this.heroMaxMana, true);
    for (const s of b.enemies) {
      if (!s.alive || this.enemies.has(s.id)) continue;
      const v = this.addEnemy(s);
      v.prevY = v.curY = s.y;
      v.spawnT = 1;
      if (s.boss) {
        this.bossBar.show(b.firewall);
        this.bossBar.set(s.hp, s.maxHp, s.shield, s.maxShield);
      }
    }
    musicIntensity(b.firewall !== null ? 1 : 0);
  }

  private onBattleStart(e: Extract<RunnerEvent, { t: 'battleStart' }>) {
    // drop anything still queued from the previous attempt
    for (const s of this.queue) this.recycle(s);
    this.queue.length = 0;
    for (const v of this.enemyList) {
      if (!v.dying) this.burstAt(v.px, v.midY, this.atlas.fx_puff, COL.lavender, 1);
      v.release();
      this.enemyPool.push(v);
    }
    this.enemies.clear();
    this.enemyList.length = 0;
    for (const f of this.famList) f.gone();
    this.familiars.clear(); // ids restart each battle; the old drones finish fading from famList
    for (const p of this.projs) this.killProj(p);
    this.combo.hide();
    this.hero.reset();
    this.bossBar.hide();
    this.clearBonus = 0;
    this.stack.clear();
    this.tagSeen = {};
    this.lastFirewall = -9;
    this.syncBattle(e.battle);
    this.banners.dismiss();
    const speed = this.runner.speed;
    if (e.restart) {
      this.banners.show('restart', 'RECOMPILED', `STAGE ${e.stage}`, null, speed);
      this.glitchT = 0.35;
    } else if (e.boss) {
      this.banners.show('boss', 'GATE BOSS', '', e.firewall, speed);
      play('bossAppear', this.time);
      this.shake(2);
    } else {
      const a = this.opts.takeAnnounce?.();
      if (a) {
        this.banners.show('unlock', a.title, a.sub, null, speed);
        play('unlock', this.time);
      } else this.banners.show('stage', `STAGE ${e.stage}`, `${e.battle.totalEnemies} BUGS INBOUND`, null, speed);
    }
    musicIntensity(e.boss ? 1 : 0);
  }

  private onBattleEnd(e: Extract<RunnerEvent, { t: 'battleEnd' }>) {
    const at = this.queue.length ? this.queue[this.queue.length - 1].t + 0.08 : this.time;
    const s = this.step(at, K.End);
    s.n = e.result === 'clear' ? 1 : 0;
    s.big = e.battle.hero.hp <= 0;
    s.dur = e.gold;
    this.queue.push(s);
  }

  // ───────────────────────────── tick → timeline ─────────────────────────────

  private onTick(b: Battle, events: BattleEvent[]) {
    this.battle = b;
    this.flush();
    for (const v of this.enemyList) v.onTick();

    const ts = this.runner.tickSeconds;
    const D = Math.min(0.45, 0.75 * ts);
    this.lifeK = Math.max(0.6, Math.min(1, ts / 0.6));
    let n = 0;
    let maxMult = 0;
    for (const ev of events) if (ev.t === 'act') {
      n++;
      if (ev.mult > maxMult) maxMult = ev.mult;
    }
    const sp = n > 1 ? Math.min(0.13, D / n) : Math.min(0.13, D);
    let maxTravel = 0;
    for (const ev of events) if (ev.t === 'act') maxTravel = Math.max(maxTravel, travel(ev.action, sp));
    const now = this.time;
    const chainEnd = n > 0 ? (n - 1) * sp + maxTravel + 0.04 : 0;
    const after = Math.min(Math.max(chainEnd + 0.03, 0.08), 0.8 * ts);
    const cap = 0.92 * ts;

    let cur: Step | null = null;
    let looseT = now;
    let actI = 0,
      famI = 0,
      burnI = 0,
      hitI = 0;
    let overheat = false;
    let bigDone = false;

    for (const ev of events) {
      switch (ev.t) {
        case 'spawn': {
          const s = this.step(now, K.Spawn);
          s.ev = ev;
          this.queue.push(s);
          break;
        }
        case 'overheat':
          overheat = true;
          break;
        case 'act': {
          const t0 = now + actI * sp;
          const tr = travel(ev.action, sp);
          const a = this.step(t0, K.Act);
          a.act = ev;
          a.n = n;
          a.overheat = overheat;
          a.dur = tr;
          this.queue.push(a);
          const im = this.step(t0 + tr, K.Impact);
          im.act = ev;
          im.n = n;
          im.big = !bigDone && ev.mult >= 5 && ev.mult === maxMult;
          if (im.big) bigDone = true;
          this.queue.push(im);
          cur = im;
          looseT = im.t;
          actI++;
          overheat = false;
          break;
        }
        case 'familiarHit': {
          const t0 = Math.min(now + after + famI * 0.07, now + cap - ZIP_TIME);
          const f = this.step(t0, K.Fam);
          f.ev = ev;
          this.queue.push(f);
          const im = this.step(t0 + ZIP_TIME, K.FamImpact);
          im.group.push(ev);
          this.queue.push(im);
          cur = im;
          looseT = im.t;
          famI++;
          break;
        }
        case 'dmg':
          if (ev.kind === 'burn') {
            const s = this.step(Math.min(now + after + 0.06 + burnI * 0.035, now + cap), K.Burn);
            s.group.push(ev);
            this.queue.push(s);
            cur = s;
            looseT = s.t;
            burnI++;
          } else this.attach(cur, ev, looseT);
          break;
        case 'heroHit': {
          const s = this.step(Math.min(now + after + 0.12 + hitI * 0.06, now + cap), K.HeroHit);
          s.ev = ev;
          this.queue.push(s);
          looseT = s.t;
          hitI++;
          break;
        }
        case 'chainBreak': {
          const s = this.step(now + chainEnd + 0.02, K.Loose);
          s.group.push(ev);
          this.queue.push(s);
          break;
        }
        case 'firewall':
          if (ev.firewall === 'chaincap') {
            const s = this.step(now + chainEnd + 0.03, K.Loose);
            s.group.push(ev);
            this.queue.push(s);
          } else this.attach(cur, ev, looseT);
          break;
        case 'shieldUp': {
          const s = this.step(Math.min(now + after + 0.1, now + cap), K.Loose);
          s.group.push(ev);
          this.queue.push(s);
          break;
        }
        case 'stageClear':
          this.clearBonus = ev.gold;
          break;
        case 'stageFail':
          break;
        default:
          this.attach(cur, ev, looseT);
      }
    }
    if (n > 0) {
      const s = this.step(now + chainEnd, K.ChainEnd);
      s.n = n;
      this.queue.push(s);
    }
    this.queue.sort(byTime);
  }

  private attach(cur: Step | null, ev: BattleEvent, t: number) {
    if (cur) cur.group.push(ev);
    else {
      const s = this.step(t, K.Loose);
      s.group.push(ev);
      this.queue.push(s);
    }
  }

  private step(t: number, k: K): Step {
    const s = this.stepPool.pop() ?? { t: 0, k, ev: null, act: null, group: [], n: 0, big: false, overheat: false, dur: 0 };
    s.t = t;
    s.k = k;
    s.ev = null;
    s.act = null;
    s.group.length = 0;
    s.n = 0;
    s.big = false;
    s.overheat = false;
    s.dur = 0;
    return s;
  }

  private recycle(s: Step) {
    s.group.length = 0;
    s.ev = null;
    s.act = null;
    this.stepPool.push(s);
  }

  /** Play everything still queued right now (a new tick arrived before the last finished). */
  private flush() {
    if (!this.queue.length) return;
    const q = this.queue;
    this.queue = [];
    for (const s of q) {
      this.run(s);
      this.recycle(s);
    }
    // anything run() queued (none today) is kept
  }

  private runDue() {
    let i = 0;
    const q = this.queue;
    while (i < q.length && q[i].t <= this.time) {
      this.run(q[i]);
      i++;
    }
    if (i > 0) {
      const done = q.splice(0, i);
      for (const s of done) this.recycle(s);
      if (!q.length) this.settle();
    }
  }

  /** Queue drained: make bars match the sim exactly. */
  private settle() {
    const b = this.battle;
    if (!b) return;
    this.heroHp = b.hero.hp;
    this.heroMana = b.hero.mana;
    this.hero.setHp(this.heroHp, this.heroMaxHp);
    this.hero.setMana(this.heroMana, this.heroMaxMana);
  }

  // ───────────────────────────── step playback ─────────────────────────────

  private run(s: Step) {
    switch (s.k) {
      case K.Spawn:
        this.doSpawn(s.ev as Extract<BattleEvent, { t: 'spawn' }>);
        break;
      case K.Act:
        this.doAct(s);
        break;
      case K.Impact:
        this.doImpact(s);
        break;
      case K.Fam: {
        const ev = s.ev as Extract<BattleEvent, { t: 'familiarHit' }>;
        const f = this.familiars.get(ev.familiar);
        const v = this.enemies.get(ev.target);
        if (f && v) f.zip(v.px, v.midY);
        break;
      }
      case K.FamImpact:
      case K.Burn:
      case K.Loose:
        for (const ev of s.group) this.apply(ev, null);
        break;
      case K.HeroHit:
        this.doHeroHit(s.ev as Extract<BattleEvent, { t: 'heroHit' }>);
        break;
      case K.ChainEnd:
        this.combo.end();
        if (s.n >= 4) play('combo', this.time, { chain: Math.min(12, s.n) });
        break;
      case K.End:
        this.doEnd(s.n === 1, s.big, s.dur);
        break;
    }
  }

  private addEnemy(state: EnemyState): EnemyView {
    const v = this.enemyPool.pop() ?? new EnemyView(this.bank, this.atlas);
    if (!v.root.parent) this.actors.addChild(v.root);
    v.init(state);
    this.enemies.set(state.id, v);
    this.enemyList.push(v);
    return v;
  }

  private doSpawn(ev: Extract<BattleEvent, { t: 'spawn' }>) {
    let state = this.battle?.enemies.find((e) => e.id === ev.id) ?? null;
    if (!state) {
      // killed in the same tick it spawned: a stub that dies when its damage lands
      state = stubEnemy(ev.id, ev.kind, ev.boss, ev.x);
    }
    const v = this.addEnemy(state);
    if (!state.alive) v.prevY = v.curY = 0;
    const x = this.L.enemyX(ev.x, 0),
      y = this.L.enemyY(0);
    // glitch-in: magenta/cyan pixels scatter where the bug compiles
    for (let i = 0; i < 6; i++) {
      const f = this.fx.spawn(ADD, this.atlas.dot2, x + (Math.random() - 0.5) * 14, y - Math.random() * v.height);
      if (!f) break;
      f.vx = (Math.random() - 0.5) * 30;
      f.life = 0.3 + Math.random() * 0.2;
      f.color = i % 2 ? COL.magenta : COL.cyan;
    }
    if (ev.boss) {
      this.bossBar.show(this.firewall);
      this.bossBar.set(state.hp, state.maxHp, state.shield, state.maxShield);
      play('bossAppear', this.time, { volume: 0.7 });
      this.shake(3);
      this.flashScreen(COL.magenta, 0.25);
    }
  }

  private targetPos(id: number | null): { x: number; y: number } {
    if (id !== null) {
      const v = this.enemies.get(id);
      if (v) return { x: v.px, y: v.midY };
    }
    return { x: this.L.heroX, y: this.L.enemyY(0.6) };
  }

  private doAct(s: Step) {
    const a = s.act!;
    const hx = this.hero.x,
      hy = this.hero.y - 10;
    this.hero.cast();
    const tp = this.targetPos(a.target);
    const pan = Math.max(-0.6, Math.min(0.6, (tp.x - this.L.cx) / (this.L.W / 2)));
    play(a.action, this.time, { chain: Math.min(12, a.chainPos), pan });
    if (s.overheat) {
      play('overheat', this.time);
      this.fx.burst(ADD, this.atlas.dot2, hx, hy, 6, 30, 60, COL.red, 0.35, -40);
    }
    if (a.chainPos === 1) this.combo.begin(s.n);
    if (s.n >= 2) this.combo.step(a.action, a.chainPos, a.loop);
    // mana spent shows on the bar as the action fires (display only)
    const cost = BALANCE.actions[a.action].cost + (a.loop ? BALANCE.loop.extraCost : 0);
    if (cost > 0) {
      this.heroMana = Math.max(0, this.heroMana - cost);
      this.hero.setMana(this.heroMana, this.heroMaxMana);
    }
    // cast spark at the hero's chest
    const g = this.fx.spawn(ADD, this.atlas.glowS, hx, hy);
    if (g) {
      g.life = 0.18;
      g.color = ACTION_COLOR[a.action];
      g.s0 = 1.6;
      g.s1 = 0.6;
    }
    switch (a.action) {
      case 'strike': {
        // a quick streak from the hero to the target
        for (let i = 1; i <= 5; i++) {
          const k = i / 6;
          const f = this.fx.spawn(ADD, this.atlas.dot2, hx + (tp.x - hx) * k, hy + (tp.y - hy) * k);
          if (!f) break;
          f.life = 0.1 + k * 0.08;
          f.color = lerpColor(COL.cyan, COL.white, k);
          f.s0 = 1;
          f.s1 = 0.3;
        }
        break;
      }
      case 'ignite':
      case 'freeze':
        this.launch(a.action === 'ignite', a.target ?? 0, hx, hy, tp.x, tp.y, s.dur);
        break;
      case 'shatter': {
        // frost motes converge on the target
        for (let i = 0; i < 8; i++) {
          const f = this.fx.spawn(ADD, this.atlas.dot1, tp.x, tp.y);
          if (!f) break;
          f.orbit = true;
          f.cx = tp.x;
          f.cy = tp.y;
          f.r = 14 + Math.random() * 4;
          f.ang = (i / 8) * Math.PI * 2;
          f.w = 9;
          f.vrad = -f.r / Math.max(0.05, s.dur);
          f.squash = 0.8;
          f.life = Math.max(0.05, s.dur);
          f.color = i % 2 ? COL.frost : COL.white;
          f.a1 = 1;
        }
        break;
      }
      case 'channel': {
        for (let i = 0; i < 12; i++) {
          const f = this.fx.spawn(ADD, i % 3 ? this.atlas.dot1 : this.atlas.dot2, hx, hy);
          if (!f) break;
          f.orbit = true;
          f.cx = hx;
          f.cy = hy - 2;
          f.r = 18 + Math.random() * 6;
          f.ang = (i / 12) * Math.PI * 2;
          f.w = 7 + Math.random() * 2;
          f.vrad = -30;
          f.squash = 0.45;
          f.life = 0.45 + Math.random() * 0.15;
          f.color = i % 4 ? COL.cyan : COL.white;
          f.a0 = 1;
          f.a1 = 0;
          f.fadeIn = 0.15;
        }
        const r = this.fx.spawn(ADD, this.atlas.ring, hx, hy - 2);
        if (r) {
          r.frame0 = 3;
          r.life = 0.35;
          r.s0 = 1.4;
          r.s1 = 0.3;
          r.color = COL.cyan;
          r.a0 = 0.8;
        }
        break;
      }
      case 'summon': {
        this.fx.burst(ADD, this.atlas.dot1, hx, hy, 8, 20, 45, COL.purple, 0.4, -30);
        break;
      }
    }
  }

  private launch(fire: boolean, target: number, sx: number, sy: number, tx: number, ty: number, dur: number) {
    const p = this.projs.find((q) => !q.active);
    if (!p) return;
    const f = this.fx.spawn(fire ? ADD : FRONT, fire ? this.atlas.fireball : this.atlas.iceshard, sx, sy);
    if (!f) return;
    p.active = true;
    p.f = f;
    p.fire = fire;
    p.target = target;
    p.sx = sx;
    p.sy = sy;
    p.tx = tx;
    p.ty = ty;
    p.t = 0;
    p.dur = Math.max(0.03, dur);
    p.side = Math.random() < 0.5 ? -1 : 1;
    p.trailT = 0;
    f.life = 10;
    f.fps = fire ? 16 : 0;
    f.loop = true;
    f.a0 = f.a1 = 1;
    f.s0 = f.s1 = 1;
  }

  private killProj(p: Proj) {
    if (p.f) p.f.age = p.f.life;
    p.f = null;
    p.active = false;
  }

  private updateProjs(dt: number) {
    for (const p of this.projs) {
      if (!p.active || !p.f) continue;
      p.t += dt;
      const v = this.enemies.get(p.target);
      if (v && !v.dying) {
        p.tx = v.px;
        p.ty = v.midY;
      }
      const k = Math.min(1, p.t / p.dur);
      const arc = Math.sin(k * Math.PI) * 10 * p.side;
      const x = p.sx + (p.tx - p.sx) * k + arc;
      const y = p.sy + (p.ty - p.sy) * k;
      const f = p.f;
      const dx = x - f.x,
        dy = y - f.y;
      f.x = x;
      f.y = y;
      if (dx !== 0 || dy !== 0) f.rot = Math.atan2(dy, dx);
      p.trailT -= dt;
      while (p.trailT <= 0) {
        p.trailT += 0.012;
        const tr = this.fx.spawn(ADD, p.fire ? this.atlas.dot2 : this.atlas.dot1, x - dx * Math.random(), y - dy * Math.random());
        if (!tr) break;
        tr.vx = (Math.random() - 0.5) * 12;
        tr.vy = (Math.random() - 0.5) * 12 + (p.fire ? -10 : 4);
        tr.life = 0.18 + Math.random() * 0.12;
        tr.color = p.fire ? (Math.random() < 0.5 ? COL.ember : COL.gold) : Math.random() < 0.5 ? COL.frost : COL.white;
        tr.s1 = 0.3;
      }
      if (k >= 1) this.killProj(p);
    }
  }

  private doImpact(s: Step) {
    const a = s.act!;
    const tp = this.targetPos(a.target);
    const m = a.mult;
    const power = Math.log2(Math.max(1, m));
    const at = this.atlas;
    switch (a.action) {
      case 'strike': {
        const f = this.fx.spawn(FRONT, at.fx_slash, tp.x, tp.y);
        if (f) {
          f.fps = 22;
          f.life = at.fx_slash.length / 22;
          f.s0 = f.s1 = 1.1 + Math.min(0.9, power * 0.18);
          f.rot = (Math.random() - 0.5) * 0.8 + (a.chainPos % 2 ? 0 : Math.PI / 2);
          f.a1 = 0.8;
        }
        this.fx.burst(ADD, at.dot1, tp.x, tp.y, 5 + Math.min(6, power | 0), 40, 90, COL.white, 0.22);
        break;
      }
      case 'ignite': {
        for (let i = 0; i < 3; i++) {
          const f = this.fx.spawn(FRONT, at.fx_flame, tp.x + (i - 1) * 5, tp.y + 6 - (i === 1 ? 3 : 0));
          if (!f) break;
          f.fps = 14;
          f.life = 0.3;
          f.vy = -18;
          f.s0 = 1.2;
          f.s1 = 0.8;
          f.a1 = 0.2;
          f.delay = i * 0.02;
        }
        this.fx.burst(ADD, at.dot2, tp.x, tp.y, 8, 30, 70, COL.ember, 0.35, -60);
        this.glowAt(tp.x, tp.y, COL.ember, 0.8);
        break;
      }
      case 'freeze': {
        this.fx.burst(ADD, at.flake, tp.x, tp.y, 6, 25, 55, COL.frost, 0.4, 0, 0, Math.PI * 2, 0.8);
        this.fx.burst(ADD, at.dot1, tp.x, tp.y, 6, 30, 70, COL.white, 0.3);
        const r = this.fx.spawn(ADD, at.ring, tp.x, tp.y);
        if (r) {
          r.frame0 = 1;
          r.life = 0.25;
          r.s0 = 0.6;
          r.s1 = 1.5;
          r.color = COL.frost;
        }
        break;
      }
      case 'shatter': {
        const f = this.fx.spawn(FRONT, at.fx_shatter, tp.x, tp.y);
        if (f) {
          f.fps = 16;
          f.life = at.fx_shatter.length / 16;
          f.s0 = 1.3 + Math.min(0.7, power * 0.12);
          f.s1 = f.s0 + 0.3;
          f.a1 = 0.6;
        }
        for (let i = 0; i < 12; i++) {
          const sh = this.fx.spawn(FRONT, at.shard, tp.x, tp.y);
          if (!sh) break;
          const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
          const sp = 50 + Math.random() * 60 + power * 6;
          sh.vx = Math.cos(ang) * sp;
          sh.vy = Math.sin(ang) * sp - 30;
          sh.ay = 260;
          sh.drag = 1.2;
          sh.vr = (Math.random() - 0.5) * 20;
          sh.frame0 = i % 3;
          sh.life = 0.45 + Math.random() * 0.25;
          sh.color = i % 3 === 0 ? COL.white : i % 3 === 1 ? COL.frost : COL.teal;
          sh.a0 = 1;
          sh.a1 = 0.2;
          sh.floor = this.L.floorY;
        }
        this.glowAt(tp.x, tp.y, COL.frost, 0.9);
        this.shake(Math.min(4.5, 1.2 + power * 0.55));
        break;
      }
      case 'channel':
        break;
      case 'summon':
        break;
    }
    if (s.big || m >= 12) this.bigRing(tp.x, tp.y, chainColor(a.chainPos), m);
    if (s.big && !this.reduced && this.time - this.lastHitStop > 0.35) {
      this.hitStop = Math.min(0.07, 0.04 + 0.01 * Math.log2(m / 5 + 1));
      this.lastHitStop = this.time;
    }
    this.pendingTag = a.bonus && a.target !== null ? a : null;
    for (const ev of s.group) this.apply(ev, a);
    if (this.pendingTag) this.spawnTag(this.pendingTag, tp.x, tp.y);
  }

  private glowAt(x: number, y: number, color: number, scale: number) {
    const g = this.fx.spawn(ADD, this.atlas.glow, x, y);
    if (!g) return;
    g.life = 0.16;
    g.color = color;
    g.s0 = scale;
    g.s1 = scale * 0.5;
    g.a0 = 0.8;
  }

  private bigRing(x: number, y: number, color: number, mult: number) {
    const r = this.fx.spawn(ADD, this.atlas.ring, x, y);
    if (r) {
      r.frame0 = 4;
      r.life = 0.32;
      r.s0 = 0.4;
      r.s1 = 1.3 + Math.min(1, Math.log10(mult) * 0.4);
      r.color = color;
      r.a0 = 1;
    }
    const g = this.fx.spawn(ADD, this.atlas.glow, x, y);
    if (g) {
      g.life = 0.25;
      g.color = color;
      g.s0 = 1.8;
      g.s1 = 0.8;
      g.a0 = 0.8;
    }
  }

  /** Lowest allowed baseline for floating text of this size (clear of the HUD and boss bar). */
  private textY(y: number, size: number): number {
    const min = this.L.hudTop + (this.bossBar.visible ? 20 : 8) + size;
    return y < min ? min : y;
  }

  /** Where the next number on this bug goes: successive hits stack upward and alternate sides,
   *  or stack downward over the bug while it is still up under the HUD. Sets slotX/slotY. */
  private numberSlot(v: EnemyView, size: number) {
    let st = this.stack.get(v.id);
    if (!st) {
      st = { n: 0, t: -9, off: 0 };
      this.stack.set(v.id, st);
    }
    if (this.time - st.t > 0.6 || st.n >= 5) {
      st.n = 0;
      st.off = 0;
    }
    const min = this.textY(0, size);
    let y = v.headY - 1 - st.off;
    let x = v.px + (st.n === 0 ? 0 : st.n % 2 ? 5 : -5);
    if (y < min) {
      // bug is still up under the HUD: numbers go beside it (toward the middle) so it stays visible
      y = Math.max(min, v.midY + 4) + (st.n % 3) * Math.max(6, size * 0.8);
      const side = v.px < this.L.cx ? 1 : -1;
      x = v.px + side * (v.width / 2 + 4 + size * 1.1);
      x = Math.max(this.L.innerL + size * 1.2, Math.min(this.L.innerR - size * 1.2, x));
    }
    this.slotX = x + (Math.random() - 0.5) * 3;
    this.slotY = y;
    st.off += Math.min(10, size * 0.6 + 2);
    st.n++;
    st.t = this.time;
  }

  /** Bonus tag ("SHATTER ×4.5"). Throttled per bonus so a combo that fires every tick stays readable. */
  private spawnTag(a: ActEv, x: number, y: number) {
    this.pendingTag = null;
    if (!a.bonus) return;
    const last = this.tagSeen[a.bonus];
    if (last && this.time - last.t < 1.6 && a.mult < last.m * 1.5) return;
    this.tagSeen[a.bonus] = { t: this.time, m: a.mult };
    const t = this.texts.spawn(`${BONUS_LABEL[a.bonus]} ${fmtMult(a.mult)}`, x, y, 6.5, bonusColor(a.bonus));
    t.vy = -30;
    t.life = 0.95 * this.lifeK;
    t.hold = t.life - 0.25;
    t.pop = 1.5;
  }

  // ───────────────────────────── applying events ─────────────────────────────

  private apply(ev: BattleEvent, act: ActEv | null) {
    switch (ev.t) {
      case 'dmg':
        this.applyDmg(ev, act);
        break;
      case 'status': {
        const v = this.enemies.get(ev.target);
        if (!v) break;
        v.setStatus(ev.status, ev.on);
        if (ev.on) {
          if (ev.status === 'frozen') this.fx.burst(ADD, this.atlas.flake, v.px, v.midY, 5, 10, 30, COL.frost, 0.5, -10);
          else this.fx.burst(ADD, this.atlas.dot2, v.px, v.midY, 5, 10, 30, COL.ember, 0.45, -50);
        } else if (ev.status === 'frozen') {
          this.fx.burst(FRONT, this.atlas.shard, v.px, v.midY, 4, 20, 40, COL.frost, 0.35, 150);
        }
        break;
      }
      case 'shieldBreak': {
        const v = this.enemies.get(ev.target);
        if (!v) break;
        v.breakShield();
        this.fx.burst(FRONT, this.atlas.shard, v.px, v.midY, 10, 40, 90, COL.teal, 0.5, 220);
        this.glowAt(v.px, v.midY, COL.teal, 1.3);
        const t = this.texts.spawn('SHIELD BREAK', v.px, this.textY(v.headY - 12, 5.5), 5.5, COL.teal);
        t.vy = -20;
        play('shieldBreak', this.time);
        if (v.boss) this.bossBar.set(v.hp, v.maxHp, v.shield, v.maxShield);
        break;
      }
      case 'shieldUp': {
        const v = this.enemies.get(ev.target);
        if (!v) break;
        v.raiseShield();
        const r = this.fx.spawn(ADD, this.atlas.ring, v.px, v.midY);
        if (r) {
          r.frame0 = 4;
          r.life = 0.4;
          r.s0 = 1.5;
          r.s1 = 0.7;
          r.color = COL.teal;
        }
        const t = this.texts.spawn('SHIELD UP', v.px, this.textY(v.headY - 6, 5.5), 5.5, COL.teal);
        t.vy = -16;
        if (v.boss) this.bossBar.set(v.hp, v.maxHp, v.shield, v.maxShield);
        break;
      }
      case 'die':
        this.doDie(ev);
        break;
      case 'heal': {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + ev.amount);
        this.hero.setHp(this.heroHp, this.heroMaxHp);
        if (ev.amount >= 1) {
          const t = this.texts.spawn('+' + fmt(ev.amount), this.hero.x - 12, this.hero.headY, 5.5, COL.green);
          t.vy = -24;
        }
        break;
      }
      case 'manaGain': {
        this.heroMana = Math.min(this.heroMaxMana, this.heroMana + ev.amount);
        this.hero.setMana(this.heroMana, this.heroMaxMana);
        if (ev.amount >= 1) {
          const t = this.texts.spawn('+' + fmt(ev.amount), this.hero.x + 13, this.hero.headY + 2, 6, COL.cyan);
          t.vy = -26;
        }
        break;
      }
      case 'summon': {
        const slot = (this.famSlot = this.famSlot ? 0 : 1);
        const x = this.hero.x + (slot ? 14 : -14),
          y = this.hero.y - 24;
        const f = this.famPool.pop() ?? new FamiliarView(this.bank);
        if (!f.root.parent) this.actors.addChild(f.root);
        f.init(ev.familiar, slot, x, y);
        this.familiars.set(ev.familiar, f);
        this.famList.push(f);
        const p = this.fx.spawn(FRONT, this.atlas.fx_summon, x, y);
        if (p) {
          p.fps = 12;
          p.life = this.atlas.fx_summon.length / 12 + 0.05;
          p.s0 = 1.2;
          p.s1 = 1.5;
          p.a1 = 0.3;
        }
        this.glowAt(x, y, COL.purple, 0.9);
        break;
      }
      case 'familiarGone': {
        const f = this.familiars.get(ev.familiar);
        if (!f) break;
        f.gone();
        this.burstAt(f.x, f.y, this.atlas.fx_puff, COL.lavender, 0.8);
        break;
      }
      case 'chainBreak': {
        // grey puff off the hero's head: the link it tried to follow didn't fire
        this.fx.burst(FRONT, this.atlas.dot2, this.hero.x, this.hero.headY - 6, 6, 10, 30, COL.stoneDark, 0.4, 40);
        const key = ev.rule * 8 + REASONS.indexOf(ev.reason);
        if (key === this.lastBreakKey && this.time - this.lastBreakT < 1.2) break;
        this.lastBreakKey = key;
        this.lastBreakT = this.time;
        const why = BREAK_REASON[ev.reason];
        const t = this.texts.spawn(`chain broke · R${ev.rule + 1}${why ? ' ' + why : ''}`, this.hero.x, this.hero.headY - 10, 5, COL.stone);
        t.vy = -14;
        t.life = 0.95;
        t.hold = 0.7;
        t.pop = 1.2;
        play('chainBreak', this.time, { volume: 0.6 });
        break;
      }
      case 'firewall': {
        // the same firewall bites every tick: say it loudly, then only now and then
        if (this.time - this.lastFirewall < 1.4) break;
        this.lastFirewall = this.time;
        const tp = this.targetPos(ev.target);
        const v = this.enemies.get(ev.target);
        const y = v ? v.headY - 4 : tp.y;
        const label = ev.firewall === 'chaincap' ? 'CHAIN LIMIT' : 'BLOCKED';
        const t = this.texts.spawn(label, tp.x + 5, this.textY(y - 2, 6.5), 6.5, COL.red);
        t.vy = -18;
        t.shake = 1;
        t.life = 0.95;
        t.hold = 0.7;
        this.popIcon(tp.x - (label.length * 2.6 + 3), this.textY(y - 2, 6.5) - 4);
        play('firewallBlock', this.time);
        break;
      }
      case 'heroHit':
        this.doHeroHit(ev);
        break;
      default:
        break;
    }
  }

  private applyDmg(ev: Extract<BattleEvent, { t: 'dmg' }>, act: ActEv | null) {
    const v = this.enemies.get(ev.target);
    if (!v) return;
    v.damage(ev.amount, ev.shielded);
    if (v.boss) this.bossBar.set(v.hp, v.maxHp, v.shield, v.maxShield);
    let size: number, color: number;
    if (ev.kind === 'hit') {
      const m = act ? act.mult : 1;
      size = Math.min(20, 7 + 2.5 * Math.log2(Math.max(1, m)));
      color = chainColor(ev.chainPos);
      if (ev.shielded) {
        color = COL.teal;
        size *= 0.8;
      }
      this.numberSlot(v, size);
      v.hit(Math.log2(Math.max(1, m)));
      this.combo.addDamage(ev.amount);
      const t = this.texts.spawn(fmt(ev.amount), this.slotX, this.slotY, size, color);
      if (m >= 5) {
        t.shake = 1.2;
        t.vy = -55;
        t.life = 1.0 * this.lifeK;
        t.pop = 2.1;
      } else t.life = (m > 1.01 ? 0.8 : 0.6) * this.lifeK;
      t.hold = t.life - 0.25;
      // the bonus tag rides just under its number
      if (this.pendingTag === act && act) this.spawnTag(act, this.slotX, this.slotY + 7);
      play('enemyHit', this.time, { volume: Math.min(0.8, 0.3 + size * 0.025), pitch: 1 + Math.min(0.4, ev.chainPos * 0.03) });
    } else if (ev.kind === 'burn') {
      size = 5.5;
      this.numberSlot(v, size);
      color = 0xffb070;
      v.hit(0);
      const t = this.texts.spawn(fmt(ev.amount), this.slotX, this.slotY, size, color);
      t.alpha = 0.85;
      t.vy = -28;
      t.life = 0.65 * this.lifeK;
      t.hold = t.life - 0.22;
      t.pop = 1.3;
      this.fx.burst(ADD, this.atlas.dot1, v.px, v.midY, 3, 10, 30, COL.ember, 0.35, -60);
      play('burnTick', this.time, { volume: 0.45 });
    } else {
      size = 6;
      this.numberSlot(v, size);
      color = 0xd8b4ff;
      v.hit(0.5);
      const t = this.texts.spawn(fmt(ev.amount), this.slotX, this.slotY, size, color);
      t.alpha = 0.9;
      t.vy = -30;
      t.life = 0.7 * this.lifeK;
      t.hold = t.life - 0.22;
      this.fx.burst(ADD, this.atlas.dot1, v.px, v.midY, 4, 20, 50, COL.purple, 0.25);
      play('familiarHit', this.time, { volume: 0.6 });
    }
  }

  private doDie(ev: DieEv) {
    const v = this.enemies.get(ev.target);
    const x = v ? v.px : this.L.cx,
      y = v ? v.midY : this.L.enemyY(0.5);
    const [c1, c2] = KIND_COLOR[v ? v.kind : 'slime'];
    if (v) v.die();
    this.burstAt(x, y, this.atlas.fx_puff, COL.cream, ev.boss ? 2.2 : 1.2);
    this.fx.burst(FRONT, this.atlas.dot2, x, y, ev.boss ? 16 : 8, 40, 100, c1, 0.5, 240);
    this.fx.burst(FRONT, this.atlas.dot1, x, y, ev.boss ? 10 : 5, 30, 80, c2, 0.45, 240);
    this.glowAt(x, y, COL.white, ev.boss ? 2.4 : 1);
    const coins = v ? COINS_FOR[v.kind] : 2;
    this.coins.drop(x, y, coins, ev.gold, ev.boss);
    if (ev.boss) {
      play('bossDie', this.time);
      this.shake(6);
      this.flashScreen(COL.white, 0.6);
      if (!this.reduced) this.hitStop = Math.max(this.hitStop, 0.12);
      for (let i = 0; i < 4; i++) {
        const f = this.fx.spawn(FRONT, this.atlas.fx_puff, x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 24);
        if (!f) break;
        f.fps = 12;
        f.life = this.atlas.fx_puff.length / 12;
        f.delay = 0.08 + i * 0.07;
        f.s0 = f.s1 = 1.6;
      }
      this.bossBar.hide();
    } else {
      play('enemyDie', this.time, { pan: Math.max(-0.6, Math.min(0.6, (x - this.L.cx) / (this.L.W / 2))) });
    }
  }

  private doHeroHit(ev: Extract<BattleEvent, { t: 'heroHit' }>) {
    this.heroHp = Math.max(0, this.heroHp - ev.amount);
    this.hero.setHp(this.heroHp, this.heroMaxHp);
    this.hero.hurt();
    const v = this.enemies.get(ev.from);
    v?.lunge();
    const t = this.texts.spawn('-' + fmt(ev.amount), this.hero.x + (Math.random() - 0.5) * 8, this.hero.headY - 2, 7, COL.red);
    t.vy = -30;
    this.fx.burst(FRONT, this.atlas.dot1, this.hero.x, this.hero.y - 12, 5, 20, 60, COL.red, 0.3, 120);
    play('heroHurt', this.time);
    this.shake(1.5);
    this.flashScreen(COL.red, 0.12);
  }

  private doEnd(clear: boolean, heroDown: boolean, gold: number) {
    const speed = this.runner.speed;
    this.combo.end();
    if (clear) {
      this.banners.show('clear', 'CLEAR', '+' + fmt(gold), null, speed);
      play('stageClear', this.time);
      if (this.clearBonus > 0) {
        const cy = this.L.topY + (this.L.bottomY - this.L.topY) * 0.42;
        this.coins.drop(this.L.cx, cy, 8, this.clearBonus, true);
      }
      this.fx.burst(ADD, this.atlas.star5, this.L.cx, this.L.topY + (this.L.bottomY - this.L.topY) * 0.42, 14, 40, 110, COL.gold, 0.6, 60);
    } else {
      // No advice in the banner: the hero-down screen (or the Report) explains what to change.
      this.banners.show('fail', heroDown ? 'HERO DOWN' : 'TIME UP', 'try again', null, speed);
      play('stageFail', this.time);
      if (heroDown) this.hero.knockOut();
      for (const v of this.enemyList) v.cheer();
      this.shake(2);
    }
    for (const v of this.enemyList) v.prevY = v.curY;
  }

  private burstAt(x: number, y: number, frames: Texture[], color: number, scale: number) {
    const f = this.fx.spawn(FRONT, frames, x, y);
    if (!f) return;
    f.fps = 14;
    f.life = frames.length / 14 + 0.02;
    f.color = color === COL.cream ? 0xffffff : color;
    f.s0 = scale;
    f.s1 = scale * 1.15;
    f.a1 = 0.6;
  }

  private popIcon(x: number, y: number) {
    const p = this.pops.find((q) => !q.active) ?? this.pops[0];
    p.active = true;
    p.t = 0;
    p.s.texture = this.bank.tex('i_firewall');
    p.s.position.set(Math.round(x), Math.round(y));
    p.s.visible = true;
  }

  private onCoinLand(x: number, y: number, i: number) {
    play('coin', this.time, { pitch: 1 + (i % 5) * 0.06, volume: 0.6 });
    if (y > 0 && y < this.L.H) {
      const f = this.fx.spawn(ADD, this.atlas.star5, x, y);
      if (f) {
        f.life = 0.2;
        f.color = COL.gold;
        f.s0 = 1;
        f.s1 = 0.2;
      }
    }
  }

  private shake(amount: number) {
    if (this.reduced) return;
    this.shakeAmp = Math.max(this.shakeAmp, amount);
  }

  private flashScreen(color: number, alpha: number) {
    if (this.reduced && alpha > 0.2) alpha = 0.2;
    this.flash.tint = color;
    this.flashA = Math.max(this.flashA, alpha);
  }

  // ───────────────────────────── frame ─────────────────────────────

  private onFrame = () => {
    const app = this.app;
    if (!app) return;
    const real = Math.min(0.1, app.ticker.deltaMS / 1000);
    let dt = real;
    if (this.hitStop > 0) {
      this.hitStop -= real;
      dt = 0;
    }
    this.runner.update(dt);
    this.time += dt;
    this.runDue();

    const L = this.L;
    const progress = this.runner.inTransition ? 1 : this.runner.tickProgress;
    // (arrays, not Map iterators: nothing allocates per frame)
    const el = this.enemyList;
    for (let i = el.length - 1; i >= 0; i--) {
      const v = el[i];
      if (v.update(dt, this.time, progress, L)) {
        if (this.enemies.get(v.id) === v) this.enemies.delete(v.id);
        el[i] = el[el.length - 1];
        el.pop();
        v.release();
        this.enemyPool.push(v);
      }
    }
    const fl = this.famList;
    for (let i = fl.length - 1; i >= 0; i--) {
      const f = fl[i];
      if (f.update(dt, this.hero.x, this.hero.y)) {
        if (this.familiars.get(f.id) === f) this.familiars.delete(f.id);
        fl[i] = fl[fl.length - 1];
        fl.pop();
        this.famPool.push(f);
      }
    }
    this.hero.update(dt, this.time);
    this.updateProjs(dt);
    this.fx.update(dt);
    this.texts.update(dt);
    this.well.update(dt, this.time, this.fx);
    this.combo.update(real, this.time);
    this.bossBar.update(real, this.time);
    this.banners.update(real, this.time);
    this.coins.update(real);
    this.updatePops(dt);
    this.updateOverlay(real);

    // screen shake (decays on real time so it settles even during hit-stop)
    if (this.shakeAmp > 0.05) {
      this.shakeX = Math.round((Math.random() - 0.5) * 2 * this.shakeAmp);
      this.shakeY = Math.round((Math.random() - 0.5) * 2 * this.shakeAmp);
      this.shakeAmp *= Math.exp(-real * 12);
    } else {
      this.shakeAmp = 0;
      this.shakeX = this.shakeY = 0;
    }
    this.world.position.set(L.offX + this.shakeX * L.scale, L.offY + this.shakeY * L.scale);
  };

  private updatePops(dt: number) {
    for (const p of this.pops) {
      if (!p.active) continue;
      p.t += dt;
      const k = p.t / 0.9;
      if (k >= 1) {
        p.active = false;
        p.s.visible = false;
        continue;
      }
      const sc = p.t < 0.12 ? 0.5 + (p.t / 0.12) * 0.8 : 1.3 - Math.min(0.3, (p.t - 0.12) * 2);
      p.s.scale.set(sc);
      p.s.alpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      p.s.y -= dt * 14;
    }
  }

  private updateOverlay(dt: number) {
    if (this.flashA > 0.01) {
      this.flash.visible = true;
      this.flash.alpha = this.flashA;
      this.flashA *= Math.exp(-dt * 9);
    } else {
      this.flash.visible = false;
      this.flashA = 0;
    }
    if (this.glitchT > 0) {
      this.glitchT -= dt;
      const L = this.L;
      for (let i = 0; i < this.glitch.length; i++) {
        const g = this.glitch[i];
        g.visible = this.glitchT > 0 && Math.random() < 0.7;
        g.tint = i % 2 ? COL.magenta : COL.cyan;
        g.alpha = 0.25;
        g.x = Math.round((Math.random() - 0.5) * 20);
        g.y = Math.round(L.topY + Math.random() * (L.floorY - L.topY));
        g.width = L.W;
        g.height = 1 + ((Math.random() * 3) | 0);
      }
    } else for (const g of this.glitch) g.visible = false;
  }
}

function byTime(a: Step, b: Step): number {
  return a.t - b.t;
}

/** Seconds from an action firing to its impact. */
function travel(action: ActionId, sp: number): number {
  switch (action) {
    case 'strike':
      return 0.03 + 0.2 * sp;
    case 'ignite':
    case 'freeze':
      return Math.max(0.05, 0.9 * sp);
    case 'shatter':
      return 0.04 + 0.35 * sp;
    case 'channel':
      return 0.02;
    case 'summon':
      return 0.05;
  }
}

function bonusColor(b: BonusId): number {
  switch (b) {
    case 'strike-burning':
      return COL.ember;
    case 'ignite-frozen':
      return COL.gold;
    case 'shatter-frozen':
      return COL.frost;
    case 'shatter-shield':
      return COL.teal;
  }
}

function stubEnemy(id: number, kind: EnemyKind, boss: boolean, x: number): EnemyState {
  return {
    id,
    kind,
    boss,
    hp: 1,
    maxHp: 1,
    shield: 0,
    maxShield: 0,
    y: 0,
    x,
    speed: 0,
    atk: 0,
    burnTicks: 0,
    burnDmg: 0,
    frozenTicks: 0,
    alive: false,
    gold: 0,
  };
}
