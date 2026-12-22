import { useEffect, useState } from 'react';
import { dataVersion } from '../state/app';
import { useStore } from '../state/store';

export type Loadable<T> = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; value: T };

/**
 * Loads something from the database and reloads it when saved data changes.
 * The old value stays on screen during a reload, so nothing flickers.
 */
export function useData<T>(load: () => Promise<T>, deps: unknown[]): Loadable<T> {
  const version = useStore(dataVersion);
  const key = JSON.stringify(deps);
  const [state, setState] = useState<Loadable<T> & { key?: string }>({ status: 'loading' });
  useEffect(() => {
    let current = true;
    load().then(
      (value) => current && setState({ status: 'ready', value, key }),
      (error: unknown) => current && setState({ status: 'error', error, key }),
    );
    return () => {
      current = false;
    };
    // `load` is a fresh function every render; `deps` says when it really changes.
  }, [key, version]);
  return state.key === key ? state : { status: 'loading' };
}

/** Calls the handler for plain key presses, ignoring typing in fields and browser shortcuts. */
export function useKeys(handler: (key: string, event: KeyboardEvent) => boolean | void): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest('input:not([type=checkbox]):not([type=radio]), textarea, select, dialog[open]')) return;
      if (event.key === 'Enter' && target.closest('a, button')) return;
      if (event.key.startsWith('Arrow') && target.closest('[role=radiogroup], [type=radio]')) return;
      if (handler(event.key, event)) event.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
}

export function useTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Blunder Board` : 'Blunder Board';
  }, [title]);
}
