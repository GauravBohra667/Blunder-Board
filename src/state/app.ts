// App-wide state: settings, the player whose games are open, and a counter that tells
// screens to re-read the database after something was saved.
import type { Library } from '../types';
import { getLibraries, getSetting, setSetting } from '../storage/db';
import { createStore } from './store';

export type BoardTheme = 'walnut' | 'green' | 'newsprint';
export type Strength = 'quick' | 'standard' | 'deep';

export interface Settings {
  sound: boolean;
  boardTheme: BoardTheme;
  strength: Strength;
  lastSite: 'lichess' | 'chesscom';
  lastUsername: string;
}

const DEFAULT_SETTINGS: Settings = { sound: true, boardTheme: 'walnut', strength: 'standard', lastSite: 'lichess', lastUsername: '' };

export const settings = createStore<Settings>(DEFAULT_SETTINGS);
export const libraries = createStore<Library[]>([]);
export const activeOwner = createStore<string | null>(null);
export const dataVersion = createStore(0);

export const dataChanged = () => dataVersion.set((v) => v + 1);

export function updateSettings(change: Partial<Settings>): void {
  settings.set((old) => ({ ...old, ...change }));
  void setSetting('settings', settings.get());
}

export async function openLibrary(owner: string | null): Promise<void> {
  libraries.set(await getLibraries());
  activeOwner.set(owner);
  await setSetting('activeOwner', owner);
  dataChanged();
}

export async function loadAppState(): Promise<void> {
  settings.set({ ...DEFAULT_SETTINGS, ...(await getSetting<Partial<Settings>>('settings')) });
  const all = await getLibraries();
  libraries.set(all);
  const saved = await getSetting<string>('activeOwner');
  const newest = [...all].sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id ?? null;
  activeOwner.set(all.some((l) => l.id === saved) ? saved! : newest);
  dataChanged();
}
