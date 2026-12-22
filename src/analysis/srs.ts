// Spaced repetition: a missed puzzle comes back after 1, 3, 7, 14, then 30 days.
import type { ReviewState } from '../types';

export const LADDER = [1, 3, 7, 14, 30];

/** clean: first try, no help. helped: solved with a hint. missed: a wrong move or the solution was shown. */
export type PuzzleResult = 'clean' | 'helped' | 'missed';

export const newReview = (): ReviewState => ({ status: 'new', stage: 0, due: null, attempts: 0, solved: 0, lastAt: null });

/** Midnight at the start of the day, a number of days from now, in local time. */
export function dayFrom(now: number, days: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

/** YYYY-MM-DD in local time. */
export function dayKey(ms: number): string {
  const date = new Date(ms);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export const isDue = (review: ReviewState, now: number) => review.status === 'learning' && review.due !== null && review.due <= now;

export function schedule(old: ReviewState, result: PuzzleResult, now: number): ReviewState {
  const next: ReviewState = { ...old, attempts: old.attempts + 1, solved: old.solved + (result === 'missed' ? 0 : 1), lastAt: now };
  const at = (stage: number): ReviewState => ({ ...next, status: 'learning', stage, due: dayFrom(now, LADDER[stage]) });

  if (result === 'missed') return at(0);
  if (old.status === 'done') return next;
  if (old.status === 'new') return result === 'clean' ? { ...next, status: 'done' } : at(1);
  // Extra practice before the puzzle is due doesn't move it up the ladder.
  if (!isDue(old, now)) return next;
  if (result === 'helped') return at(old.stage);
  return old.stage + 1 < LADDER.length ? at(old.stage + 1) : { ...next, status: 'done', due: null };
}
