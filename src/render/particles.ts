// Pooled particles on three ParticleContainers (ambient back layer, front normal, front additive).
// Every particle is pre-allocated; inactive ones sit at alpha 0. No allocation after construction.
import { Particle, ParticleContainer, type Texture } from 'pixi.js';

export const BACK = 0;
export const FRONT = 1;
export const ADD = 2;
export type LayerId = typeof BACK | typeof FRONT | typeof ADD;

export class Fx {
  active = false;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  ax = 0;
  ay = 0;
  /** Velocity damping per second (0 = none, 4 = strong). */
  drag = 0;
  age = 0;
  life = 1;
  delay = 0;
  frames: Texture[] = [];
  /** Frames per second; 0 = static frame `frame0`. */
  fps = 0;
  frame0 = 0;
  loop = false;
  s0 = 1;
  s1 = 1;
  a0 = 1;
  a1 = 0;
  /** Fraction of life spent fading in (0 = pop in). */
  fadeIn = 0;
  rot = 0;
  vr = 0;
  /** Align rotation to velocity. */
  face = false;
  color = 0xffffff;
  /** Orbit mode: circle (cx, cy) with radius r, angle ang, angular speed w, radius speed vr2. */
  orbit = false;
  cx = 0;
  cy = 0;
  r = 0;
  ang = 0;
  w = 0;
  vrad = 0;
  squash = 0.5;
  /** Floor bounce y (Infinity = none). */
  floor = Infinity;
  constructor(public p: Particle) {}
}

const DEFAULT_CAPS: Record<LayerId, number> = { 0: 40, 1: 110, 2: 70 };

export class Particles {
  readonly layers: ParticleContainer[] = [];
  private pools: Fx[][] = [[], [], []];
  private cursor = [0, 0, 0];
  private live = [0, 0, 0];

  constructor(blank: Texture, caps: Record<LayerId, number> = DEFAULT_CAPS) {
    for (let l = 0; l < 3; l++) {
      const pc = new ParticleContainer({
        dynamicProperties: { position: true, rotation: true, color: true, vertex: true, uvs: true },
        texture: blank,
        roundPixels: false,
      });
      if (l === ADD) pc.blendMode = 'add';
      const n = caps[l as LayerId];
      for (let i = 0; i < n; i++) {
        const p = new Particle({ texture: blank, alpha: 0, anchorX: 0.5, anchorY: 0.5 });
        p.x = -9999;
        pc.addParticle(p);
        this.pools[l].push(new Fx(p));
      }
      this.layers.push(pc);
    }
  }

  get count(): number {
    return this.live[0] + this.live[1] + this.live[2];
  }

  /** Grab a free particle (null when the layer is at its cap). Fields are reset to defaults. */
  spawn(layer: LayerId, frames: Texture[], x: number, y: number): Fx | null {
    const pool = this.pools[layer];
    const n = pool.length;
    let c = this.cursor[layer];
    for (let k = 0; k < n; k++) {
      const f = pool[c];
      c = c + 1 === n ? 0 : c + 1;
      if (f.active) continue;
      this.cursor[layer] = c;
      f.active = true;
      this.live[layer]++;
      f.x = x;
      f.y = y;
      f.vx = f.vy = f.ax = f.ay = f.drag = 0;
      f.age = 0;
      f.life = 0.5;
      f.delay = 0;
      f.frames = frames;
      f.fps = 0;
      f.frame0 = 0;
      f.loop = false;
      f.s0 = f.s1 = 1;
      f.a0 = 1;
      f.a1 = 0;
      f.fadeIn = 0;
      f.rot = f.vr = 0;
      f.face = false;
      f.color = 0xffffff;
      f.orbit = false;
      f.squash = 0.5;
      f.floor = Infinity;
      f.p.texture = frames[0];
      f.p.x = x;
      f.p.y = y;
      f.p.alpha = 0;
      return f;
    }
    return null;
  }

  /** Radial burst helper. Returns how many were spawned. */
  burst(
    layer: LayerId,
    frames: Texture[],
    x: number,
    y: number,
    count: number,
    speedMin: number,
    speedMax: number,
    color: number,
    life: number,
    gravity = 0,
    dir = 0,
    spread = Math.PI * 2,
    scale = 1,
  ): number {
    let made = 0;
    for (let i = 0; i < count; i++) {
      const f = this.spawn(layer, frames, x, y);
      if (!f) break;
      const a = dir + (Math.random() - 0.5) * spread;
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      f.vx = Math.cos(a) * sp;
      f.vy = Math.sin(a) * sp;
      f.ay = gravity;
      f.drag = 2.5;
      f.life = life * (0.7 + Math.random() * 0.6);
      f.color = color;
      f.frame0 = frames.length > 1 ? (Math.random() * frames.length) | 0 : 0;
      f.s0 = scale;
      f.s1 = scale * 0.5;
      f.a0 = 1;
      f.a1 = 0;
      f.rot = Math.random() * 6.28;
      made++;
    }
    return made;
  }

  update(dt: number) {
    for (let l = 0; l < 3; l++) {
      const pool = this.pools[l];
      for (let i = 0; i < pool.length; i++) {
        const f = pool[i];
        if (!f.active) continue;
        if (f.delay > 0) {
          f.delay -= dt;
          f.p.alpha = 0;
          continue;
        }
        f.age += dt;
        if (f.age >= f.life) {
          f.active = false;
          this.live[l]--;
          f.p.alpha = 0;
          f.p.x = -9999;
          continue;
        }
        const k = f.age / f.life;
        if (f.orbit) {
          f.ang += f.w * dt;
          f.r += f.vrad * dt;
          if (f.r < 0) f.r = 0;
          f.x = f.cx + Math.cos(f.ang) * f.r;
          f.y = f.cy + Math.sin(f.ang) * f.r * f.squash;
        } else {
          if (f.drag > 0) {
            const d = 1 / (1 + f.drag * dt);
            f.vx *= d;
            f.vy *= d;
          }
          f.vx += f.ax * dt;
          f.vy += f.ay * dt;
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          if (f.y > f.floor) {
            f.y = f.floor;
            f.vy = -f.vy * 0.45;
            f.vx *= 0.7;
          }
        }
        const p = f.p;
        p.x = f.x;
        p.y = f.y;
        const s = f.s0 + (f.s1 - f.s0) * k;
        p.scaleX = s;
        p.scaleY = s;
        if (f.face) p.rotation = Math.atan2(f.vy, f.vx);
        else if (f.vr !== 0) {
          f.rot += f.vr * dt;
          p.rotation = f.rot;
        } else p.rotation = f.rot;
        let a = f.a0 + (f.a1 - f.a0) * k;
        if (f.fadeIn > 0 && k < f.fadeIn) a *= k / f.fadeIn;
        p.alpha = a < 0 ? 0 : a > 1 ? 1 : a;
        if (p.tint !== f.color) p.tint = f.color;
        const frames = f.frames;
        if (frames.length > 1) {
          let fi: number;
          if (f.fps > 0) {
            fi = (f.age * f.fps) | 0;
            fi = f.loop ? (fi + f.frame0) % frames.length : Math.min(frames.length - 1, fi + f.frame0);
          } else fi = f.frame0 % frames.length;
          if (p.texture !== frames[fi]) p.texture = frames[fi];
        }
      }
    }
  }

  clear() {
    for (let l = 0; l < 3; l++) {
      for (const f of this.pools[l]) {
        f.active = false;
        f.p.alpha = 0;
        f.p.x = -9999;
      }
      this.live[l] = 0;
    }
  }
}
