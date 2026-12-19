// Texture management for the battle view:
//  - TextureBank: crisp textures for pixel sprites (any frame, optional solid flash colour), with a
//    safe coloured-block fallback while sprite art is still being drawn.
//  - Atlas: one shared texture holding every particle / fx / coin image, so ParticleContainers can
//    batch them (a ParticleContainer needs all particles on one texture source).
import { CanvasSource, Rectangle, Texture } from 'pixi.js';
import { PALETTE } from './pixel/palette';
import { spriteCanvas } from './pixel/raster';
import { getSprite } from './pixel/sprites';

/** Expected sizes for fallbacks: [w, h, frames, colour]. */
const FALLBACK: Record<string, [number, number, number, string]> = {
  hero: [16, 18, 5, PALETTE.b],
  familiar: [10, 10, 2, PALETTE.p],
  slime: [14, 12, 2, PALETTE.g],
  bat: [16, 10, 2, PALETTE.p],
  imp: [14, 14, 2, PALETTE.r],
  beetle: [16, 13, 2, PALETTE.t],
  golem: [18, 20, 2, PALETTE.s],
  warden: [30, 28, 2, PALETTE.m],
  tile_wall: [16, 16, 2, PALETTE.i],
  tile_back: [16, 16, 2, PALETTE.n],
  tile_floor: [16, 8, 1, PALETTE.S],
  st_burn: [7, 7, 1, PALETTE.o],
  st_frozen: [7, 7, 1, PALETTE.f],
  st_shield: [7, 7, 1, PALETTE.t],
};

function fallbackCanvas(id: string, frame: number, solid?: string): HTMLCanvasElement {
  const [w, h, , col] = FALLBACK[id] ?? [12, 12, 1, PALETTE.l];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = solid ?? PALETTE.k;
  ctx.fillRect(0, 0, w, h);
  if (!solid) {
    ctx.fillStyle = col;
    ctx.fillRect(1, 1, w - 2, h - 2);
    if (h >= 10 && !id.startsWith('tile')) {
      // two little eyes so placeholder bugs still read as creatures
      ctx.fillStyle = PALETTE.w;
      const ey = Math.floor(h * 0.35) + (frame % 2);
      ctx.fillRect(Math.floor(w * 0.3), ey, 2, 2);
      ctx.fillRect(Math.floor(w * 0.6), ey, 2, 2);
    }
  }
  return c;
}

function canvasTexture(c: HTMLCanvasElement): Texture {
  return new Texture({ source: new CanvasSource({ resource: c, scaleMode: 'nearest' }) });
}

export class TextureBank {
  private cache = new Map<string, Texture>();
  private sets = new Map<string, Texture[]>();

  has(id: string): boolean {
    return !!getSprite(id);
  }

  frames(id: string): number {
    const s = getSprite(id);
    if (s) return Math.max(1, s.frames.length);
    return FALLBACK[id]?.[2] ?? 1;
  }

  width(id: string): number {
    return getSprite(id)?.w ?? FALLBACK[id]?.[0] ?? 12;
  }

  height(id: string): number {
    return getSprite(id)?.h ?? FALLBACK[id]?.[1] ?? 12;
  }

  /** Canvas for a frame (used when baking the background). */
  canvas(id: string, frame = 0): HTMLCanvasElement {
    const f = frame % this.frames(id);
    if (getSprite(id)) {
      try {
        return spriteCanvas(id, f, 1);
      } catch {
        /* fall through */
      }
    }
    return fallbackCanvas(id, f);
  }

  /** Texture of a frame; `solid` paints every opaque pixel one colour (hit flash). */
  tex(id: string, frame = 0, solid?: string): Texture {
    const f = frame % this.frames(id);
    const key = `${id}|${f}|${solid ?? ''}`;
    let t = this.cache.get(key);
    if (t) return t;
    let c: HTMLCanvasElement;
    if (getSprite(id)) {
      try {
        c = spriteCanvas(id, f, 1, solid ? { solid } : {});
      } catch {
        c = fallbackCanvas(id, f, solid);
      }
    } else c = fallbackCanvas(id, f, solid);
    t = canvasTexture(c);
    this.cache.set(key, t);
    return t;
  }

  /** All frames of a sprite as an array (cached) — index it in per-frame code instead of calling tex(). */
  frameSet(id: string, solid?: string): Texture[] {
    const key = `${id}|*|${solid ?? ''}`;
    let set = this.sets.get(key);
    if (!set) {
      set = [];
      for (let f = 0; f < this.frames(id); f++) set.push(this.tex(id, f, solid));
      this.sets.set(key, set);
    }
    return set;
  }

  destroy() {
    for (const t of this.cache.values()) t.destroy(true);
    this.cache.clear();
    this.sets.clear();
  }
}

// ───────────────────────────── particle / fx atlas ─────────────────────────────

type Draw = (ctx: CanvasRenderingContext2D, x: number, y: number) => void;
interface Item {
  name: string;
  w: number;
  h: number;
  draw: Draw;
}

const HEX: Record<string, string> = PALETTE as unknown as Record<string, string>;

function grid(rows: string[]): Item['draw'] {
  return (ctx, ox, oy) => {
    for (let y = 0; y < rows.length; y++) {
      const r = rows[y];
      for (let x = 0; x < r.length; x++) {
        const ch = r[x];
        if (ch === '.' || ch === ' ') continue;
        const col = HEX[ch];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  };
}

function ring(r: number, col = '#ffffff'): Item['draw'] {
  return (ctx, ox, oy) => {
    ctx.fillStyle = col;
    const c = r;
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d <= r + 0.35 && d > r - 0.75) ctx.fillRect(ox + c + x, oy + c + y, 1, 1);
      }
  };
}

function disc(r: number, col = '#ffffff'): Item['draw'] {
  return (ctx, ox, oy) => {
    ctx.fillStyle = col;
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) ctx.fillRect(ox + r + x, oy + r + y, 1, 1);
  };
}

/** Banded soft glow (3 alpha steps) — pixel-styled, used additively. */
function glow(r: number): Item['draw'] {
  return (ctx, ox, oy) => {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d = Math.sqrt(x * x + y * y) / r;
        if (d > 1) continue;
        const a = d < 0.3 ? 1 : d < 0.6 ? 0.45 : 0.14;
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.fillRect(ox + r + x, oy + r + y, 1, 1);
      }
  };
}

function ellipse(w: number, h: number, rgba: string): Item['draw'] {
  return (ctx, ox, oy) => {
    ctx.fillStyle = rgba;
    const rx = w / 2,
      ry = h / 2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - rx) / rx,
          dy = (y + 0.5 - ry) / ry;
        if (dx * dx + dy * dy <= 1) ctx.fillRect(ox + x, oy + y, 1, 1);
      }
  };
}

function spriteFrames(id: string, fallback: (f: number) => Item['draw'], fw: number, fh: number, fframes: number): Item[] {
  const s = getSprite(id);
  if (s) {
    return s.frames.map((_, f) => ({
      name: `${id}#${f}`,
      w: s.w,
      h: s.h,
      draw: (ctx: CanvasRenderingContext2D, x: number, y: number) => {
        try {
          ctx.drawImage(spriteCanvas(id, f, 1), x, y);
        } catch {
          fallback(f)(ctx, x, y);
        }
      },
    }));
  }
  return Array.from({ length: fframes }, (_, f) => ({ name: `${id}#${f}`, w: fw, h: fh, draw: fallback(f) }));
}

const COIN = [
  ['..kkk..', '.kyyyk.', 'kyhyybk', 'kyyyybk', 'kyybbBk', '.kbBBk.', '..kkk..'],
  ['...k...', '..kyk..', '.kyhyk.', '.kyybk.', '.kybBk.', '..kBk..', '...k...'],
  ['...k...', '...k...', '..kyk..', '..kbk..', '..kBk..', '...k...', '...k...'],
  ['...k...', '..kbk..', '.kbybk.', '.kbbBk.', '.kbBBk.', '..kBk..', '...k...'],
];

const FIREBALL = [
  ['..oo...', '.oyyo..', 'oyhhyo.', 'oyhwyoo', 'oyyyyo.', '.oooo..', '..o....'],
  ['...o...', '.ooyo..', 'oyhhyo.', 'oyhwyo.', 'ooyyyoo', '.oyoo..', '..oo...'],
];

const ICESHARD = ['...ff...', '.ffhhf..', 'fhhhhhfF', '.FffFFF.', '...FF...'];

function items(): Item[] {
  const list: Item[] = [
    { name: 'dot1', w: 1, h: 1, draw: grid(['h']) },
    { name: 'dot2', w: 2, h: 2, draw: grid(['hh', 'hh']) },
    { name: 'dot3', w: 3, h: 3, draw: grid(['.h.', 'hhh', '.h.']) },
    { name: 'sq3', w: 3, h: 3, draw: grid(['hhh', 'hhh', 'hhh']) },
    { name: 'star5', w: 5, h: 5, draw: grid(['..h..', '..h..', 'hhhhh', '..h..', '..h..']) },
    { name: 'cross5', w: 5, h: 5, draw: grid(['h...h', '.h.h.', '..h..', '.h.h.', 'h...h']) },
    { name: 'flake', w: 5, h: 5, draw: grid(['h.h.h', '.hhh.', 'hhhhh', '.hhh.', 'h.h.h']) },
    { name: 'shard#0', w: 3, h: 3, draw: grid(['h..', 'hh.', 'hhh']) },
    { name: 'shard#1', w: 2, h: 4, draw: grid(['.h', 'hh', 'hh', 'h.']) },
    { name: 'shard#2', w: 4, h: 3, draw: grid(['hhhh', '.hh.', '..h.']) },
    { name: 'glyph#0', w: 3, h: 5, draw: grid(['hhh', 'h.h', 'h.h', 'h.h', 'hhh']) },
    { name: 'glyph#1', w: 3, h: 5, draw: grid(['.h.', 'hh.', '.h.', '.h.', 'hhh']) },
    { name: 'shadow', w: 16, h: 5, draw: ellipse(16, 5, 'rgba(10,6,24,0.55)') },
    { name: 'glow', w: 31, h: 31, draw: glow(15) },
    { name: 'glowS', w: 11, h: 11, draw: glow(5) },
    { name: 'iceshard', w: 8, h: 5, draw: grid(ICESHARD) },
    { name: 'link', w: 1, h: 3, draw: grid(['h', 'h', 'h']) },
  ];
  [3, 5, 7, 10, 14].forEach((r, i) => list.push({ name: `ring#${i}`, w: r * 2 + 1, h: r * 2 + 1, draw: ring(r) }));
  [2, 3, 4, 6].forEach((r, i) => list.push({ name: `disc#${i}`, w: r * 2 + 1, h: r * 2 + 1, draw: disc(r) }));
  COIN.forEach((rows, i) => list.push({ name: `coin#${i}`, w: 7, h: 7, draw: grid(rows) }));
  FIREBALL.forEach((rows, i) => list.push({ name: `fireball#${i}`, w: 7, h: 7, draw: grid(rows) }));

  // Effect sprites from the art pass, with simple procedural stand-ins until they exist.
  list.push(
    ...spriteFrames('fx_puff', (f) => disc(4 - f, PALETTE.c), 9, 9, 4),
    ...spriteFrames(
      'fx_slash',
      (f) => (ctx, x, y) => {
        ctx.fillStyle = f === 2 ? PALETTE.l : PALETTE.h;
        for (let i = 1 + f; i < 11 - f; i++) ctx.fillRect(x + i, y + 11 - i, 2, 1);
      },
      12,
      12,
      3,
    ),
    ...spriteFrames('fx_flame', (f) => grid(f === 1 ? ['..o....', '.oyo...', '.oyyo..', 'oyyyo..', 'oywyo..', 'oyhyyo.', 'oyyyyo.', '.ooooo.', '.......'] : ['...o...', '..oyo..', '..oyyo.', '.oyyyo.', '.oywyo.', 'oyhwyo.', 'oyyyyyo', '.ooooo.', '.......']), 7, 9, 3),
    ...spriteFrames('fx_shatter', (f) => ring(3 + f * 2, PALETTE.f), 12, 12, 3),
    ...spriteFrames('fx_spark', (f) => grid(f ? ['h...h', '.h.h.', '..h..', '.h.h.', 'h...h'] : ['..h..', '..h..', 'hhhhh', '..h..', '..h..']), 5, 5, 2),
    ...spriteFrames('fx_summon', (f) => ring(3 + f * 2, PALETTE.p), 12, 12, 3),
  );
  return list;
}

export type AtlasMap = Record<string, Texture[]>;

/** Builds the shared particle atlas. Keys: 'dot1', 'ring' (frames 0..4), 'fx_puff' (frames)… */
export function buildAtlas(): { map: AtlasMap; source: CanvasSource } {
  const list = items();
  const W = 256;
  const PAD = 1;
  let x = PAD,
    y = PAD,
    rowH = 0;
  const placed: [Item, number, number][] = [];
  // tallest first packs a little tighter
  const sorted = [...list].sort((a, b) => b.h - a.h);
  for (const it of sorted) {
    if (x + it.w + PAD > W) {
      x = PAD;
      y += rowH + PAD;
      rowH = 0;
    }
    placed.push([it, x, y]);
    x += it.w + PAD;
    rowH = Math.max(rowH, it.h);
  }
  const H = Math.max(8, y + rowH + PAD);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (const [it, px, py] of placed) it.draw(ctx, px, py);
  const source = new CanvasSource({ resource: canvas, scaleMode: 'nearest' });
  const map: AtlasMap = {};
  for (const [it, px, py] of placed) {
    const [base, idx] = it.name.split('#');
    const t = new Texture({ source, frame: new Rectangle(px, py, it.w, it.h) });
    const arr = (map[base] ??= []);
    arr[idx ? Number(idx) : 0] = t;
  }
  return { map, source };
}
