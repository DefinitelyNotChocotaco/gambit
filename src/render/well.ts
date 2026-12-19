// The well: a baked tile background (walls, back wall, floor ledge), a smooth vignette, the hero's
// cyan light pool and slow ambient motes / falling code bits.
import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';
import type { AtlasMap, TextureBank } from './assets';
import { BG_COLOR, COL } from './colors';
import { WALL, type Layout } from './layout';
import { BACK, ADD, type Particles } from './particles';

function hash(x: number, y: number): number {
  let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ 0x5bd1e995) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return (h ^ (h >>> 12)) >>> 0;
}

export class Well {
  readonly back = new Container();
  readonly front = new Container();
  private bg: Sprite | null = null;
  private vignette: Sprite | null = null;
  private heroGlow: Sprite;
  private moteT = 0;
  private bitT = 0;
  private W = 180;
  private topY = 20;
  private floorY = 170;

  constructor(
    private bank: TextureBank,
    private atlas: AtlasMap,
  ) {
    this.heroGlow = new Sprite(atlas.glow[0]);
    this.heroGlow.anchor.set(0.5);
    this.heroGlow.blendMode = 'add';
    this.heroGlow.tint = COL.cyan;
  }

  rebuild(L: Layout) {
    this.W = L.W;
    this.topY = L.topY;
    this.floorY = L.floorY;
    this.bg?.destroy({ texture: true, textureSource: true });
    this.vignette?.destroy({ texture: true, textureSource: true });
    this.back.removeChildren();
    this.front.removeChildren();

    // ── baked tiles (logical resolution, nearest) ──
    const W = L.W,
      H = L.H;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#' + BG_COLOR.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, W, H);
    const bank = this.bank;
    const backFrames = bank.frames('tile_back');
    const wallFrames = bank.frames('tile_wall');
    // back wall, aligned so the column grid is centred
    const innerW = W - WALL * 2;
    const ox = WALL + Math.floor((innerW % 16) / 2) - (innerW % 16 ? 16 : 0);
    const oy = (L.floorY % 16) - 16;
    for (let y = oy; y < L.floorY; y += 16) {
      for (let x = ox; x < W - WALL; x += 16) {
        const h = hash(x, y);
        const v = backFrames > 1 && h % 4 === 0 ? 1 + (h % (backFrames - 1)) : 0;
        ctx.drawImage(bank.canvas('tile_back', v), x, y);
      }
    }
    // soft contact shadows next to the walls
    ctx.fillStyle = 'rgba(12,8,28,0.55)';
    ctx.fillRect(WALL, 0, 2, L.floorY);
    ctx.fillRect(W - WALL - 2, 0, 2, L.floorY);
    ctx.fillStyle = 'rgba(12,8,28,0.25)';
    ctx.fillRect(WALL + 2, 0, 2, L.floorY);
    ctx.fillRect(W - WALL - 4, 0, 2, L.floorY);
    // walls
    for (let y = oy; y < H; y += 16) {
      const hl = hash(1, y),
        hr = hash(2, y);
      ctx.drawImage(bank.canvas('tile_wall', wallFrames > 1 && hl % 3 === 0 ? 1 : 0), 0, y);
      ctx.drawImage(bank.canvas('tile_wall', wallFrames > 1 && hr % 3 === 0 ? 1 : 0), W - WALL, y);
    }
    // floor ledge + the dark pit below it
    ctx.fillStyle = '#' + COL.ink.toString(16).padStart(6, '0');
    ctx.fillRect(WALL, L.floorY, innerW, H - L.floorY);
    const floorH = bank.height('tile_floor');
    for (let x = ox; x < W - WALL; x += 16) ctx.drawImage(bank.canvas('tile_floor', 0), x, L.floorY);
    ctx.fillStyle = 'rgba(12,8,28,0.6)';
    ctx.fillRect(WALL, L.floorY + floorH, innerW, 1);

    const tex = new Texture({ source: new CanvasSource({ resource: c, scaleMode: 'nearest' }) });
    this.bg = new Sprite(tex);
    this.back.addChild(this.bg);

    // hero light pool on the floor
    this.heroGlow.position.set(L.heroX, L.floorY - 2);
    this.back.addChild(this.heroGlow);

    // ── vignette (smooth, small canvas scaled up with linear filtering) ──
    const vw = 64,
      vh = Math.max(64, Math.round((64 * H) / W));
    const v = document.createElement('canvas');
    v.width = vw;
    v.height = vh;
    const vx = v.getContext('2d')!;
    const top = vx.createLinearGradient(0, 0, 0, vh);
    const hudK = Math.min(0.5, (L.topY + 6) / H);
    top.addColorStop(0, 'rgba(10,6,24,0.92)');
    top.addColorStop(hudK * 0.6, 'rgba(10,6,24,0.55)');
    top.addColorStop(Math.min(0.9, hudK + 0.12), 'rgba(10,6,24,0)');
    top.addColorStop(0.86, 'rgba(10,6,24,0)');
    top.addColorStop(1, 'rgba(10,6,24,0.35)');
    vx.fillStyle = top;
    vx.fillRect(0, 0, vw, vh);
    const rad = vx.createRadialGradient(vw / 2, vh * 0.72, vw * 0.25, vw / 2, vh * 0.6, vh * 0.75);
    rad.addColorStop(0, 'rgba(10,6,24,0)');
    rad.addColorStop(1, 'rgba(10,6,24,0.55)');
    vx.fillStyle = rad;
    vx.fillRect(0, 0, vw, vh);
    const vt = new Texture({ source: new CanvasSource({ resource: v, scaleMode: 'linear' }) });
    this.vignette = new Sprite(vt);
    this.vignette.width = W;
    this.vignette.height = H;
    this.front.addChild(this.vignette);
  }

  update(dt: number, time: number, fx: Particles) {
    // breathing hero light
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.1);
    this.heroGlow.alpha = 0.16 + 0.07 * pulse;
    this.heroGlow.scale.set(2.3 + 0.1 * pulse, 0.75 + 0.04 * pulse);

    // ambient dust motes drifting up through the lamp light
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = 0.22 + Math.random() * 0.25;
      const f = fx.spawn(ADD, this.atlas.dot1, WALL + 4 + Math.random() * (this.W - WALL * 2 - 8), this.topY + Math.random() * (this.floorY - this.topY));
      if (f) {
        f.vx = (Math.random() - 0.5) * 3;
        f.vy = -2 - Math.random() * 4;
        f.life = 3 + Math.random() * 3;
        f.color = Math.random() < 0.3 ? COL.cyan : COL.lavender;
        f.a0 = 0.45;
        f.a1 = 0;
        f.fadeIn = 0.3;
      }
    }
    // falling code bits along the walls (the well is made of software)
    this.bitT -= dt;
    if (this.bitT <= 0) {
      this.bitT = 0.5 + Math.random() * 0.6;
      const left = Math.random() < 0.5;
      const x = left ? WALL + 3 + Math.random() * 10 : this.W - WALL - 3 - Math.random() * 10;
      const f = fx.spawn(BACK, this.atlas.glyph, x, this.topY - 10 + Math.random() * 30);
      if (f) {
        f.frame0 = Math.random() < 0.5 ? 0 : 1;
        f.vy = 6 + Math.random() * 6;
        f.life = 4 + Math.random() * 3;
        f.color = Math.random() < 0.75 ? COL.cyanDark : COL.violet;
        f.a0 = 0.5;
        f.a1 = 0;
        f.fadeIn = 0.25;
      }
    }
  }

  destroy() {
    this.bg?.destroy({ texture: true, textureSource: true });
    this.vignette?.destroy({ texture: true, textureSource: true });
    this.bg = null;
    this.vignette = null;
  }
}
