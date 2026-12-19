// Gold coins: pop out of a dead bug with a bounce, then arc into the HUD gold counter.
// When the last coin of a drop lands, onLanded(gold) fires so the HUD can bump.
import { Particle, ParticleContainer, type Texture } from 'pixi.js';

const MAX = 64;

class Coin {
  active = false;
  phase = 0; // 0 = pop, 1 = fly
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  floor = 0;
  t = 0;
  pop = 0.4;
  dur = 0.5;
  sx = 0;
  sy = 0;
  cx = 0;
  cy = 0;
  tx = 0;
  ty = 0;
  side = 1;
  spin = 0;
  group = 0;
  constructor(public p: Particle) {}
}

interface Group {
  remaining: number;
  gold: number;
}

export class Coins {
  readonly layer: ParticleContainer;
  private coins: Coin[] = [];
  private groups: Group[] = [];
  private freeGroups: number[] = [];
  private landedQueue: number[] = [];

  constructor(
    private frames: Texture[],
    private target: () => { x: number; y: number },
    private onLanded: (gold: number) => void,
    private onCoin: (x: number, y: number, i: number) => void,
  ) {
    this.layer = new ParticleContainer({
      dynamicProperties: { position: true, rotation: false, color: true, vertex: true, uvs: true },
      texture: frames[0],
    });
    for (let i = 0; i < MAX; i++) {
      const p = new Particle({ texture: frames[0], alpha: 0, anchorX: 0.5, anchorY: 0.5 });
      p.x = -9999;
      this.layer.addParticle(p);
      this.coins.push(new Coin(p));
    }
  }

  get flying(): number {
    let n = 0;
    for (const c of this.coins) if (c.active) n++;
    return n;
  }

  /** Drop `count` coins worth `gold` at (x, y) (logical px, UI space). */
  drop(x: number, y: number, count: number, gold: number, burst = false) {
    const gi = this.freeGroups.length ? this.freeGroups.pop()! : this.groups.push({ remaining: 0, gold: 0 }) - 1;
    const g = this.groups[gi];
    g.gold = gold;
    g.remaining = 0;
    for (let i = 0; i < count; i++) {
      const c = this.coins.find((k) => !k.active);
      if (!c) break;
      c.active = true;
      c.phase = 0;
      c.group = gi;
      c.x = x + (Math.random() - 0.5) * 4;
      c.y = y;
      const a = -Math.PI / 2 + (Math.random() - 0.5) * (burst ? 2.6 : 1.6);
      const sp = burst ? 90 + Math.random() * 70 : 60 + Math.random() * 45;
      c.vx = Math.cos(a) * sp;
      c.vy = Math.sin(a) * sp;
      c.floor = y + 4 + Math.random() * 4;
      c.t = 0;
      c.pop = (burst ? 0.35 : 0.42) + i * 0.045 + Math.random() * 0.08;
      c.dur = 0.42 + Math.random() * 0.12;
      c.side = Math.random() < 0.5 ? -1 : 1;
      c.spin = Math.random() * 4;
      c.p.alpha = 1;
      g.remaining++;
    }
    if (g.remaining === 0) {
      this.freeGroups.push(gi);
      this.onLanded(gold);
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (!c.active) continue;
      c.t += dt;
      c.spin += dt * 14;
      if (c.phase === 0) {
        c.vy += 340 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vx *= 1 / (1 + 2 * dt);
        if (c.y > c.floor && c.vy > 0) {
          c.y = c.floor;
          c.vy = -c.vy * 0.4;
          c.vx *= 0.6;
        }
        if (c.t >= c.pop) {
          c.phase = 1;
          c.t = 0;
          c.sx = c.x;
          c.sy = c.y;
          const tg = this.target();
          c.tx = tg.x;
          c.ty = tg.y;
          c.cx = c.sx + (c.tx - c.sx) * 0.25 + c.side * 22;
          c.cy = Math.min(c.sy, c.ty) - 16;
        }
      } else {
        const k = Math.min(1, c.t / c.dur);
        const e = k * k * (1.6 - 0.6 * k); // accelerate into the counter
        const u = 1 - e;
        c.x = u * u * c.sx + 2 * u * e * c.cx + e * e * c.tx;
        c.y = u * u * c.sy + 2 * u * e * c.cy + e * e * c.ty;
        if (k >= 1) {
          c.active = false;
          c.p.alpha = 0;
          c.p.x = -9999;
          this.onCoin(c.tx, c.ty, i);
          const g = this.groups[c.group];
          g.remaining--;
          if (g.remaining <= 0) {
            this.freeGroups.push(c.group);
            this.landedQueue.push(g.gold);
          }
          continue;
        }
      }
      const p = c.p;
      p.x = c.x;
      p.y = c.y;
      const fi = Math.floor(c.spin) % this.frames.length;
      if (p.texture !== this.frames[fi]) p.texture = this.frames[fi];
      const s = c.phase === 1 ? 1 + 0.25 * Math.sin(Math.min(1, c.t / c.dur) * Math.PI) : 1;
      p.scaleX = p.scaleY = s;
    }
    // fire callbacks outside the loop
    while (this.landedQueue.length) this.onLanded(this.landedQueue.pop()!);
  }

  clear() {
    for (const c of this.coins) {
      c.active = false;
      c.p.alpha = 0;
      c.p.x = -9999;
    }
    this.groups.length = 0;
    this.freeGroups.length = 0;
  }
}
