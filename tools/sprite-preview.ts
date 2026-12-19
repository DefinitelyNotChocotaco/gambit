/**
 * Renders sprites to a PNG contact sheet for visual review.
 *   npx tsx tools/sprite-preview.ts                 → every sprite, all frames
 *   npx tsx tools/sprite-preview.ts hero slime      → only these ids
 *   npx tsx tools/sprite-preview.ts --prefix=a_     → ids starting with a_
 *   --scale=8  pixel scale (default 6)
 * Each sprite is drawn twice: on night indigo (left) and on punch-card cream (right),
 * so you can check readability on both backgrounds. Writes tools/out/sprites.png and prints the order.
 */
import { SPRITES } from '../src/render/pixel/sprites';
import { spriteRGBA } from '../src/render/pixel/raster';
import { PALETTE, hexToRgb } from '../src/render/pixel/palette';
import { writePNG } from './png';

const args = process.argv.slice(2);
const scale = Number(args.find((a) => a.startsWith('--scale='))?.split('=')[1] ?? 6);
const prefix = args.find((a) => a.startsWith('--prefix='))?.split('=')[1];
const out = args.find((a) => a.startsWith('--out='))?.split('=')[1] ?? 'tools/out/sprites.png';
const names = args.filter((a) => !a.startsWith('--'));
let ids = Object.keys(SPRITES);
if (names.length) ids = ids.filter((id) => names.includes(id));
if (prefix) ids = ids.filter((id) => id.startsWith(prefix));

type Cell = { id: string; frame: number; w: number; h: number };
const cells: Cell[] = [];
for (const id of ids) {
  const s = (SPRITES as Record<string, { w: number; h: number; frames: string[][] }>)[id];
  s.frames.forEach((_, f) => cells.push({ id, frame: f, w: s.w, h: s.h }));
}

const pad = 2;
const cellW = Math.max(...cells.map((c) => c.w)) * 2 + pad * 3;
const cellH = Math.max(...cells.map((c) => c.h)) + pad * 2;
const cols = Math.max(1, Math.min(cells.length, Math.floor(1600 / (cellW * scale))));
const rows = Math.ceil(cells.length / cols);
const W = cols * cellW * scale;
const H = rows * cellH * scale;
const img = new Uint8ClampedArray(W * H * 4);

function fill(x0: number, y0: number, w: number, h: number, rgb: [number, number, number]) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const o = (y * W + x) * 4;
      img[o] = rgb[0];
      img[o + 1] = rgb[1];
      img[o + 2] = rgb[2];
      img[o + 3] = 255;
    }
}

const night = hexToRgb(PALETTE.n);
const cream = hexToRgb(PALETTE.c);
const grid = hexToRgb(PALETTE.k);
fill(0, 0, W, H, grid);

cells.forEach((c, idx) => {
  const cx = (idx % cols) * cellW * scale;
  const cy = Math.floor(idx / cols) * cellH * scale;
  const half = Math.floor(cellW / 2);
  fill(cx + scale, cy + scale, (half - 1) * scale, (cellH - 2) * scale, night);
  fill(cx + half * scale, cy + scale, (cellW - half - 1) * scale, (cellH - 2) * scale, cream);
  const px = spriteRGBA(c.id, c.frame);
  for (const side of [0, 1]) {
    const ox = cx + (side ? half : 0) * scale + Math.floor(((half - 1) - c.w) / 2 + 1) * scale;
    const oy = cy + Math.floor((cellH - c.h) / 2) * scale;
    for (let y = 0; y < c.h; y++)
      for (let x = 0; x < c.w; x++) {
        const o = (y * c.w + x) * 4;
        if (px.data[o + 3] === 0) continue;
        fill(ox + x * scale, oy + y * scale, scale, scale, [px.data[o], px.data[o + 1], px.data[o + 2]]);
      }
  }
});

writePNG(out, W, H, img);
console.log(`Wrote ${out} (${W}x${H}), ${cols} per row. Order:`);
console.log(cells.map((c, i) => `${i}:${c.id}#${c.frame}`).join('  '));
