// Runs game analyses, shares their progress with the screens, and saves the results.
import { ANALYSIS_VERSION, analyseGame } from '../analysis/analyseGame';
import { dataChanged, settings, type Strength } from '../state/app';
import { createStore } from '../state/store';
import { getAnalysis, saveAnalysis } from '../storage/db';
import type { GameAnalysis, GameRecord, PositionEval } from '../types';
import { engine } from './browser';

/** Positions the engine looks at per move. Counting positions, not seconds, gives every device the same answer. */
export const NODES: Record<Strength, number> = { quick: 100_000, standard: 250_000, deep: 800_000 };

export const PRIORITY = { background: 0, waiting: 1, onScreen: 2, answer: 3 } as const;

export type JobState =
  | { status: 'running'; evals: PositionEval[]; total: number }
  | { status: 'failed'; message: string };

/** Analyses in progress (or failed), by game key. */
export const jobs = createStore<Record<string, JobState>>({});
/** The game the user is looking at goes first. */
let onScreen: string | null = null;
const running = new Map<string, { promise: Promise<GameAnalysis>; abort: AbortController }>();

const setJob = (key: string, state: JobState | null) =>
  jobs.set(({ [key]: _old, ...rest }) => (state ? { ...rest, [key]: state } : rest));

export function setOnScreen(key: string | null): void {
  onScreen = key;
}

export async function cachedAnalysis(key: string): Promise<GameAnalysis | undefined> {
  const saved = await getAnalysis(key);
  return saved?.version === ANALYSIS_VERSION ? saved : undefined;
}

/** Returns the saved analysis, joins one already in progress, or starts a new one. */
export async function analyse(game: GameRecord, background = false): Promise<GameAnalysis> {
  const saved = await cachedAnalysis(game.key);
  if (saved) return saved;
  const existing = running.get(game.key);
  if (existing) return existing.promise;

  const abort = new AbortController();
  setJob(game.key, { status: 'running', evals: [], total: game.sans.length + 1 });
  const promise = analyseGame(game, engine, {
    nodes: NODES[settings.get().strength],
    priority: () => (onScreen === game.key ? PRIORITY.onScreen : background ? PRIORITY.background : PRIORITY.waiting),
    signal: abort.signal,
    onProgress: (evals, total) => setJob(game.key, { status: 'running', evals, total }),
  }).then(
    async (analysis) => {
      await saveAnalysis(analysis);
      running.delete(game.key);
      setJob(game.key, null);
      dataChanged();
      return analysis;
    },
    (error: unknown) => {
      running.delete(game.key);
      setJob(game.key, abort.signal.aborted ? null : { status: 'failed', message: error instanceof Error ? error.message : 'The analysis stopped.' });
      throw error;
    },
  );
  running.set(game.key, { promise, abort });
  return promise;
}

export function cancelAnalysis(key: string): void {
  running.get(key)?.abort.abort(new DOMException('Cancelled', 'AbortError'));
}
