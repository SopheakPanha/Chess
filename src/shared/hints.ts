import { Chess, type Square } from 'chess.js';
import { PIECE_NAME, uciToSan } from './chessUtil';
import { moveFacts } from './patterns';
import type { Analysis } from './types';

/** "piece" shows which piece to move; "move" shows the full best move. */
export type HintKind = 'piece' | 'move';

export interface Hint {
  kind: HintKind;
  text: string;
  /** Square of the piece to move (highlighted on the board). */
  square: Square;
  /** Only for "move": the arrow drawn on the board. */
  arrow?: { from: Square; to: Square };
}

export function hintFor(kind: HintKind, analysis: Analysis): Hint | null {
  const best = analysis.lines[0];
  if (!best || best.pv.length === 0) return null;
  const fen = analysis.fen;
  const bestUci = best.pv[0];
  const from = bestUci.slice(0, 2) as Square;
  const to = bestUci.slice(2, 4) as Square;
  const piece = new Chess(fen).get(from);
  const pieceName = piece ? PIECE_NAME[piece.type] : 'piece';

  if (kind === 'piece') {
    return { kind, text: `Move your ${pieceName} on ${from}.`, square: from };
  }

  const facts = moveFacts(fen, bestUci, best.pv);
  const mate = best.mate !== null && best.mate > 0 ? ` Mate in ${best.mate}.` : '';
  return {
    kind,
    text: `Best move: ${uciToSan(fen, bestUci)}${facts?.phrase ? `, which ${facts.phrase}` : ''}.${mate}`,
    square: from,
    arrow: { from, to },
  };
}
