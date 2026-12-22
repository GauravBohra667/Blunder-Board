import type { Color, GameRecord, Outcome, TimeClass } from '../types';

export const OUTCOME: Record<Outcome, string> = { win: 'Win', loss: 'Loss', draw: 'Draw', unknown: 'Unknown' };
export const TIME_CLASS: Record<TimeClass, string> = {
  bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', daily: 'Daily', unknown: 'Unknown',
};
export const COLOUR: Record<Color, string> = { white: 'White', black: 'Black' };

const dates = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const formatDate = (ms: number | null) => (ms === null ? 'No date' : dates.format(ms));

export const opponentOf = (game: GameRecord) => (game.playerColor === 'white' ? game.black : game.white);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** 17 -> "9." and 18 -> "9…" (numbering for the half-move that reached this ply). */
export const moveNumber = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'}`;
