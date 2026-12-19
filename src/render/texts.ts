// Pooled floating texts: damage numbers, bonus tags, "BLOCKED", "chain broke", hero hurt numbers.
// BitmapText instances are created once and reused; visual size is set with scale.
import { BitmapText, Container } from 'pixi.js';
import { FONT, FONT_BASE } from './fonts';

export class FloatText {
  active = false;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  drag = 4;
  age = 0;
  life = 0.8;
  /** Seconds before the fade-out starts (fade = life - hold). */
  hold = 0.55;
  size = 8;
  pop = 1.7;
  popTime = 0.12;
  color = 0xffffff;
  /** Jitter amplitude (logical px) for the first moments of big hits. */
  shake = 0;
  alpha = 1;
  delay = 0;
  constructor(public t: BitmapText) {}
}

export class FloatTexts {
  readonly container = new Container();
  /** View width in logical px; texts are kept inside it (0 = no clamp). */
  width = 0;
  private pool: FloatText[] = [];
  private next = 0;

  constructor(size = 44) {
    for (let i = 0; i < size; i++) {
      const t = new BitmapText({ text: '', style: { fontFamily: FONT, fontSize: FONT_BASE } });
      t.anchor.set(0.5, 1);
      t.visible = false;
      this.container.addChild(t);
      this.pool.push(new FloatText(t));
    }
  }

  /** Spawns a text (steals the oldest when the pool is full). */
  spawn(text: string, x: number, y: number, size: number, color: number): FloatText {
    let f: FloatText | null = null;
    for (let k = 0; k < this.pool.length; k++) {
      const c = this.pool[(this.next + k) % this.pool.length];
      if (!c.active) {
        f = c;
        this.next = (this.next + k + 1) % this.pool.length;
        break;
      }
    }
    if (!f) {
      let oldest = this.pool[0];
      for (const c of this.pool) if (c.age > oldest.age) oldest = c;
      f = oldest;
    }
    f.active = true;
    f.x = x;
    f.y = y;
    f.vx = 0;
    f.vy = -42;
    f.drag = 5;
    f.age = 0;
    f.life = 0.85;
    f.hold = 0.6;
    f.size = size;
    f.pop = 1.75;
    f.popTime = 0.12;
    f.color = color;
    f.shake = 0;
    f.alpha = 1;
    f.delay = 0;
    const t = f.t;
    if (t.text !== text) t.text = text;
    t.tint = color;
    t.visible = false;
    t.alpha = 1;
    // newest on top
    this.container.addChild(t);
    return f;
  }

  update(dt: number) {
    for (let i = 0; i < this.pool.length; i++) {
      const f = this.pool[i];
      if (!f.active) continue;
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.age += dt;
      if (f.age >= f.life) {
        f.active = false;
        f.t.visible = false;
        continue;
      }
      const d = 1 / (1 + f.drag * dt);
      f.vx *= d;
      f.vy *= d;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      const t = f.t;
      t.visible = true;
      // pop: overshoot then settle
      let s = 1;
      if (f.age < f.popTime) {
        const k = f.age / f.popTime;
        s = f.pop + (1 - f.pop) * (1 - (1 - k) * (1 - k));
      } else if (f.age < f.popTime + 0.08) {
        s = 1 - 0.06 * Math.sin(((f.age - f.popTime) / 0.08) * Math.PI);
      }
      const sc = (f.size / FONT_BASE) * s;
      t.scale.set(sc);
      let jx = 0,
        jy = 0;
      if (f.shake > 0 && f.age < 0.25) {
        const amp = f.shake * (1 - f.age / 0.25);
        jx = (Math.random() - 0.5) * 2 * amp;
        jy = (Math.random() - 0.5) * 2 * amp;
      }
      t.x = f.x + jx;
      if (this.width > 0) {
        // keep labels like BLOCKED from spilling past the well walls
        const half = t.width / 2 + 2;
        t.x = Math.min(this.width - half, Math.max(half, t.x));
      }
      t.y = f.y + jy;
      let a = f.alpha;
      if (f.age > f.hold) {
        const k = (f.age - f.hold) / Math.max(0.01, f.life - f.hold);
        a *= 1 - k;
        t.y -= k * 4;
      }
      t.alpha = a;
    }
  }

  clear() {
    for (const f of this.pool) {
      f.active = false;
      f.t.visible = false;
    }
  }
}
