import { useSyncExternalStore } from 'react';

/** A tiny observable value. Enough for this app, so there is no state library to learn. */
export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T | ((old: T) => T)) {
      value = typeof next === 'function' ? (next as (old: T) => T)(value) : next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Store<T> = ReturnType<typeof createStore<T>>;

export const useStore = <T>(store: Store<T>): T => useSyncExternalStore(store.subscribe, store.get);
