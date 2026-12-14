import type { Analysis, EngineLine, Grade } from './types';
import type { Settings } from './settings';

const MATE_CP = 10000;

/** Turns a line's score into centipawns (mates become very large numbers). */
export function lineCp(line: EngineLine): number {
  if (line.mate !== null) {
    if (line.mate === 0) return -MATE_CP; // side to move is already mated
    const sign = line.mate > 0 ? 1 : -1;
    return sign * (MATE_CP - Math.abs(line.mate) * 10);
  }
  return line.cp ?? 0;
}

/**
 * Chance of winning (0-100) for the side whose score this is.
 * Same curve Lichess uses, so 0 cp = 50%, +300 cp ≈ 75%.
 */
export function winPercent(cp: number): number {
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/** Best-line score for the side to move, or null if the engine found nothing. */
export function bestCp(analysis: Analysis): number | null {
  return analysis.lines[0] ? lineCp(analysis.lines[0]) : null;
}

/** Evaluation from White's point of view, for the eval bar. */
export function whiteCp(analysis: Analysis): number | null {
  const cp = bestCp(analysis);
  if (cp === null) return null;
  return sideToMove(analysis.fen) === 'w' ? cp : -cp;
}

export function sideToMove(fen: string): 'w' | 'b' {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** "+1.3", "-0.4", "M3", "-M2" from White's point of view. */
export function formatEval(analysis: Analysis): string {
  const line = analysis.lines[0];
  if (!line) return '–';
  const flip = sideToMove(analysis.fen) === 'w' ? 1 : -1;
  if (line.mate !== null) {
    const m = line.mate * flip;
    return m > 0 ? `M${m}` : `-M${Math.abs(m)}`;
  }
  const pawns = ((line.cp ?? 0) * flip) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export interface GradeInput {
  before: Analysis;
  /** Analysis of the position after the move (opponent to move). */
  after: Analysis | null;
  playedUci: string;
  /** Set when the move ended the game. */
  terminal?: 'checkmate' | 'draw' | null;
  thresholds: Settings['thresholds'];
}

export interface GradeResult {
  grade: Grade;
  winLoss: number;
  winBefore: number;
  winAfter: number;
  bestUci: string;
  missedWin: boolean;
}

/** Grades a move by how much it lowered the mover's chances of winning. */
export function gradeMove(input: GradeInput): GradeResult | null {
  const best = input.before.lines[0];
  if (!best || best.pv.length === 0) return null;

  const winBefore = winPercent(lineCp(best));

  let playedCp: number | null = null;
  if (input.terminal === 'checkmate') playedCp = MATE_CP;
  else if (input.terminal === 'draw') playedCp = 0;
  else {
    const sameLine = input.before.lines.find((l) => l.pv[0] === input.playedUci);
    if (sameLine) playedCp = lineCp(sameLine);
    else if (input.after?.lines[0]) playedCp = -lineCp(input.after.lines[0]);
  }
  if (playedCp === null) return null;

  const winAfter = winPercent(playedCp);
  const winLoss = Math.max(0, winBefore - winAfter);
  const t = input.thresholds;

  let grade: Grade;
  if (input.playedUci === best.pv[0] || winLoss < 1) grade = 'best';
  else if (winLoss < t.inaccuracy) grade = 'good';
  else if (winLoss < t.mistake) grade = 'inaccuracy';
  else if (winLoss < t.blunder) grade = 'mistake';
  else grade = 'blunder';

  const hadMate = best.mate !== null && best.mate > 0;
  const missedWin =
    grade !== 'best' && grade !== 'good' && (hadMate || winBefore >= 85) && winAfter < 70;

  return { grade, winLoss, winBefore, winAfter, bestUci: best.pv[0], missedWin };
}

/** Per-move accuracy (0-100) from win-% loss, using Lichess's formula. */
export function moveAccuracy(winLoss: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * winLoss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export function gameAccuracy(winLosses: number[]): number | null {
  if (winLosses.length === 0) return null;
  const sum = winLosses.reduce((total, loss) => total + moveAccuracy(loss), 0);
  return sum / winLosses.length;
}
