import type { TimeClass } from '../types';

export interface TimeControl {
  timeClass: TimeClass;
  initial?: number;
  increment?: number;
}

/** Reads a PGN TimeControl value such as "600+5", "180", "1/86400" or "40/7200:3600". */
export function parseTimeControl(raw: string | undefined): TimeControl {
  const text = (raw ?? '').trim();
  const perMove = /^1\/(\d+)$/.exec(text);
  if (perMove) return { timeClass: Number(perMove[1]) >= 86400 ? 'daily' : 'unknown' };

  const staged = /^\d+\/(\d+)/.exec(text);
  if (staged) return { timeClass: 'classical', initial: Number(staged[1]), increment: 0 };

  const simple = /^(\d+)(?:\+(\d+))?$/.exec(text);
  if (!simple) return { timeClass: 'unknown' };
  const initial = Number(simple[1]);
  const increment = Number(simple[2] ?? 0);
  return { timeClass: classify(initial, increment), initial, increment };
}

/** Same idea as Lichess: assume a game lasts about 40 moves per side. */
export function classify(initial: number, increment: number): TimeClass {
  const total = initial + 40 * increment;
  if (total < 180) return 'bullet';
  if (total < 480) return 'blitz';
  if (total < 1500) return 'rapid';
  return 'classical';
}

export function formatTimeControl(tc: { timeClass: TimeClass; initial?: number; increment?: number }): string {
  if (tc.initial === undefined) return tc.timeClass === 'daily' ? 'Daily' : 'Unknown';
  const base = tc.initial % 60 === 0 ? `${tc.initial / 60}` : tc.initial < 60 ? `${tc.initial}s` : (tc.initial / 60).toFixed(1);
  return `${base}+${tc.increment ?? 0}`;
}
