import { CHAR_SPRITES } from './sprites-chars';
import { ICON_SPRITES } from './sprites-icons';
import type { PixelSprite } from './types';

export const SPRITES = { ...CHAR_SPRITES, ...ICON_SPRITES } as const;
export type SpriteId = keyof typeof SPRITES;

export function getSprite(id: string): PixelSprite | undefined {
  return (SPRITES as Record<string, PixelSprite>)[id];
}

export function hasSprite(id: string): id is SpriteId {
  return id in SPRITES;
}
