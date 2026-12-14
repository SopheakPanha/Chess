import { Chess, type Color } from 'chess.js';
import { countGrades, type NewGame } from '../../shared/db';
import { gameAccuracy, gradeMove } from '../../shared/evaluation';
import { moveToUci, uciToSan } from '../../shared/chessUtil';
import { explainMove } from '../../shared/patterns';
import type { Settings } from '../../shared/settings';
import type { Analysis, GradedMove } from '../../shared/types';
import { analyze, header, type ImportedGame } from '../api';

export interface ReviewProgress {
  done: number;
  total: number;
}

/**
 * Analyzes every position of a game, then grades and explains every move.
 * Returns a game record ready to save.
 */
export async function runReview(
  game: ImportedGame,
  userColor: Color,
  settings: Settings,
  onProgress: (p: ReviewProgress) => void,
  isCancelled: () => boolean,
): Promise<NewGame> {
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const history = chess.history({ verbose: true });
  if (history.length === 0) throw new Error('This game has no moves.');

  const fens = [history[0].before, ...history.map((m) => m.after)];
  const analyses: (Analysis | null)[] = [];
  for (let i = 0; i < fens.length; i++) {
    if (isCancelled()) throw new Error('cancelled');
    const position = new Chess(fens[i]);
    analyses.push(position.isGameOver() ? null : await analyze(fens[i], settings.reviewMovetimeMs, 2));
    onProgress({ done: i + 1, total: fens.length });
  }

  const moves: GradedMove[] = [];
  history.forEach((move, i) => {
    const before = analyses[i];
    if (!before) return;
    const after = analyses[i + 1];
    const afterGame = new Chess(move.after);
    const terminal = afterGame.isCheckmate() ? 'checkmate' : afterGame.isDraw() ? 'draw' : null;
    const uci = moveToUci(move);
    const result = gradeMove({ before, after, playedUci: uci, terminal, thresholds: settings.thresholds });
    if (!result) return;
    const explanation = explainMove({
      fenBefore: move.before,
      playedUci: uci,
      grade: result.grade,
      before,
      after,
      missedWin: result.missedWin,
    });
    moves.push({
      ply: i + 1,
      color: move.color,
      fenBefore: move.before,
      uci,
      san: move.san,
      bestUci: result.bestUci,
      bestSan: uciToSan(move.before, result.bestUci),
      grade: result.grade,
      winLoss: result.winLoss,
      winAfter: result.winAfter,
      missedWin: result.missedWin,
      explanation: explanation.text,
      tags: explanation.tags,
    });
  });

  const mine = moves.filter((m) => m.color === userColor);
  return {
    source: 'review',
    site: game.site,
    externalId: game.id,
    url: game.url,
    date: game.date,
    userColor,
    white: game.white,
    black: game.black,
    result: header(game.pgn, 'Result') ?? '*',
    pgn: game.pgn,
    accuracy: gameAccuracy(mine.map((m) => m.winLoss)),
    counts: countGrades(moves, userColor),
    hintsUsed: 0,
    moves,
  };
}

/** Accuracy for one side of a reviewed game. */
export function sideAccuracy(moves: GradedMove[], color: Color): number | null {
  return gameAccuracy(moves.filter((m) => m.color === color).map((m) => m.winLoss));
}
