import type { GameRecord } from '../types';

/** Time left when the player started thinking about a move, or null when unknown. */
export function clockBefore(game: GameRecord, index: number): number | null {
  if (!game.clocks || game.initial === undefined) return null;
  return index < 2 ? game.initial : (game.clocks[index - 2] ?? null);
}

/** Time trouble: less than a tenth of the starting time, and always under 10 seconds. */
export const troubleLimit = (initial: number) => Math.max(10, initial / 10);

export function inTimeTrouble(game: GameRecord, index: number): boolean | undefined {
  const left = clockBefore(game, index);
  return left === null ? undefined : left < troubleLimit(game.initial!);
}
