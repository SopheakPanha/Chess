import type { Color } from 'chess.js';

export type { Color };

export type Grade = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

/** One engine line. Scores are from the point of view of the side to move. */
export interface EngineLine {
  multipv: number;
  depth: number;
  /** Centipawns (100 = one pawn). null when the line is a forced mate. */
  cp: number | null;
  /** Moves to mate: positive = side to move mates, negative = gets mated. */
  mate: number | null;
  /** Principal variation in UCI notation, e.g. ["e2e4", "e7e5"]. */
  pv: string[];
}

export interface Analysis {
  fen: string;
  depth: number;
  movetimeMs: number;
  /** Best line first. Empty when the position is checkmate or stalemate. */
  lines: EngineLine[];
}

/** Everything the coach decided about one move. */
export interface GradedMove {
  ply: number;
  color: Color;
  fenBefore: string;
  uci: string;
  san: string;
  bestUci: string;
  bestSan: string;
  grade: Grade;
  /** How many win-% points the move gave away (0-100). */
  winLoss: number;
  /** Win % for the mover after their move (0-100). */
  winAfter: number;
  missedWin: boolean;
  explanation: string;
  tags: string[];
}

export const GRADE_LABEL: Record<Grade, string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export const GRADE_SYMBOL: Record<Grade, string> = {
  best: '★',
  good: '✓',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};

export const GRADE_COLOR: Record<Grade, string> = {
  best: '#5fb85a',
  good: '#97c26b',
  inaccuracy: '#e8c547',
  mistake: '#e8893c',
  blunder: '#d9473f',
};
