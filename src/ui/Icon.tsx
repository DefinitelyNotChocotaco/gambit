import { hasSprite } from '../render/pixel/sprites';
import { spriteDataURL } from '../render/pixel/raster';
import { getSprite } from '../render/pixel/sprites';

interface Props {
  id: string;
  /** Pixel scale (1 sprite pixel = scale CSS px). */
  scale?: number;
  frame?: number;
  dim?: boolean;
  silhouette?: boolean;
  className?: string;
  title?: string;
}

/** A crisp pixel-art sprite as an <img>. Falls back to a blank square if the sprite is missing. */
export function Icon({ id, scale = 2, frame = 0, dim, silhouette, className, title }: Props) {
  const s = getSprite(id);
  if (!s || !hasSprite(id)) {
    return <span className={className} title={title} style={{ display: 'inline-block', width: 12 * scale, height: 12 * scale }} />;
  }
  const src = spriteDataURL(id, frame, 1, { dim: dim ? 0.55 : undefined, solid: silhouette ? '#a88a5e' : undefined });
  return (
    <img
      className={`px ${className ?? ''}`}
      src={src}
      width={s.w * scale}
      height={s.h * scale}
      alt={title ?? ''}
      title={title}
      draggable={false}
    />
  );
}
