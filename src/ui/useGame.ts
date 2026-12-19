import { useSyncExternalStore } from 'react';
import { store } from '../game/instance';

/** Re-render when the game store changes; returns the store. */
export function useGame() {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}
