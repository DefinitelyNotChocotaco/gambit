import { PALETTE, hexToRgb } from './palette';
import { getSprite } from './sprites';

export interface RasterOpts {
  /** Paint every opaque pixel this colour (hit flash, silhouettes). Hex like '#ffffff'. */
  solid?: string;
  /** Multiply brightness (0..1) — used for locked/disabled icons. */
  dim?: number;
  /** Mirror horizontally. */
  flipX?: boolean;
}

export interface Rgba {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

const RGB: Record<string, [number, number, number]> = {};
for (const [k, hex] of Object.entries(PALETTE)) RGB[k] = hexToRgb(hex);

/** Pure (node-safe) rasterizer: sprite frame → RGBA pixels at 1×. */
export function spriteRGBA(id: string, frame = 0, opts: RasterOpts = {}): Rgba {
  const s = getSprite(id);
  if (!s) throw new Error(`Unknown sprite: ${id}`);
  const rows = s.frames[Math.min(frame, s.frames.length - 1)];
  const data = new Uint8ClampedArray(s.w * s.h * 4);
  const solid = opts.solid ? hexToRgb(opts.solid) : null;
  const dim = opts.dim ?? 1;
  for (let y = 0; y < s.h; y++) {
    const row = rows[y] ?? '';
    for (let x = 0; x < s.w; x++) {
      const ch = row[opts.flipX ? s.w - 1 - x : x];
      if (!ch || ch === '.' || ch === ' ') continue;
      const rgb = solid ?? RGB[ch];
      if (!rgb) continue;
      const o = (y * s.w + x) * 4;
      data[o] = rgb[0] * dim;
      data[o + 1] = rgb[1] * dim;
      data[o + 2] = rgb[2] * dim;
      data[o + 3] = 255;
    }
  }
  return { w: s.w, h: s.h, data };
}

const canvasCache = new Map<string, HTMLCanvasElement>();
const urlCache = new Map<string, string>();

function key(id: string, frame: number, scale: number, opts: RasterOpts) {
  return `${id}|${frame}|${scale}|${opts.solid ?? ''}|${opts.dim ?? 1}|${opts.flipX ? 1 : 0}`;
}

/** Browser: sprite frame → crisp canvas at integer scale (cached). */
export function spriteCanvas(id: string, frame = 0, scale = 1, opts: RasterOpts = {}): HTMLCanvasElement {
  const k = key(id, frame, scale, opts);
  const hit = canvasCache.get(k);
  if (hit) return hit;
  const px = spriteRGBA(id, frame, opts);
  const base = document.createElement('canvas');
  base.width = px.w;
  base.height = px.h;
  const bctx = base.getContext('2d')!;
  const img = bctx.createImageData(px.w, px.h);
  img.data.set(px.data);
  bctx.putImageData(img, 0, 0);
  let out = base;
  if (scale !== 1) {
    out = document.createElement('canvas');
    out.width = px.w * scale;
    out.height = px.h * scale;
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, 0, 0, out.width, out.height);
  }
  canvasCache.set(k, out);
  return out;
}

/** Browser: data URL for <img> tags in React UI (cached). */
export function spriteDataURL(id: string, frame = 0, scale = 1, opts: RasterOpts = {}): string {
  const k = key(id, frame, scale, opts);
  const hit = urlCache.get(k);
  if (hit) return hit;
  const url = spriteCanvas(id, frame, scale, opts).toDataURL('image/png');
  urlCache.set(k, url);
  return url;
}
