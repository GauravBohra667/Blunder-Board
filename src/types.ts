// Shared data shapes. Everything here is plain JSON so it can be stored and exported as-is.

export type Color = 'white' | 'black';
export type Source = 'lichess' | 'chesscom' | 'pgn' | 'demo';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily' | 'unknown';
export type Outcome = 'win' | 'loss' | 'draw' | 'unknown';
export type Termination = 'checkmate' | 'resignation' | 'time' | 'draw' | 'abandoned' | 'other';

export interface Player {
  name: string;
  rating?: number;
}

export interface GameRecord {
  /** Unique inside the app: `${owner}|${key}`. */
  id: string;
  /** Identifies the game itself, whoever imported it. Analyses are cached under this. */
  key: string;
  /** Which library the game belongs to, e.g. `lichess:magnus` or `demo`. */
  owner: string;
  source: Source;
  url?: string;
  white: Player;
  black: Player;
  playerColor: Color;
  outcome: Outcome;
  termination: Termination;
  opening: { eco?: string; name: string };
  timeClass: TimeClass;
  /** Starting time and increment in seconds. Missing for daily games and unknown controls. */
  initial?: number;
  increment?: number;
  /** Milliseconds since 1970, or null when the PGN has no usable date. */
  playedAt: number | null;
  startFen?: string;
  /** Moves in standard notation, one entry per half-move. */
  sans: string[];
  /** Seconds left on the mover's clock after each half-move. */
  clocks?: (number | null)[];
}

/** A collection of games belonging to one player. */
export interface Library {
  id: string;
  source: Source;
  name: string;
  updatedAt: number;
}

/** An engine evaluation, always from White's point of view. */
export interface PositionEval {
  /** Centipawns. */
  cp?: number;
  /** Moves to mate: positive when White is mating. */
  mate?: number;
  /** Set when the game is already finished in this position. */
  over?: Color | 'draw';
  /** Engine's preferred continuation in UCI notation; the first entry is the best move. */
  pv: string[];
}

export interface GameAnalysis {
  key: string;
  version: number;
  nodes: number;
  createdAt: number;
  /** One entry per position: index 0 is the start, index n is after half-move n. */
  evals: PositionEval[];
  /** Several good moves for the position before a blunder, keyed by half-move index. */
  candidates: Record<number, PositionEval[]>;
}

export type Label = 'inaccuracy' | 'mistake' | 'blunder';
export type Phase = 'opening' | 'middlegame' | 'endgame';

export interface PuzzleCandidate {
  uci: string;
  san: string;
  /** Win probability (0-100) for the player after this move. */
  win: number;
  eval: PositionEval;
}

export interface Puzzle {
  /** `${game.key}#${ply}` */
  id: string;
  gameId: string;
  owner: string;
  ply: number;
  fen: string;
  color: Color;
  phase: Phase;
  /** True when the player was short of time; undefined when the game has no clock data. */
  timeTrouble?: boolean;
  /** The opponent's move just before, for highlighting. */
  lastUci?: string;
  playedUci: string;
  playedSan: string;
  winBefore: number;
  winAfter: number;
  candidates: PuzzleCandidate[];
  /** What the opponent does after the blunder, in UCI notation. */
  refutation: string[];
  createdAt: number;
  review: ReviewState;
}

export interface ReviewState {
  status: 'new' | 'learning' | 'done';
  /** Position in the spaced-repetition ladder. */
  stage: number;
  /** When the puzzle should come back; null when it is new or done. */
  due: number | null;
  attempts: number;
  solved: number;
  lastAt: number | null;
}
