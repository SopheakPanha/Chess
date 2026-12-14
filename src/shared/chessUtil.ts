import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export const START_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function placementOf(fen: string): string {
  return fen.split(' ')[0];
}

/** Plays a UCI move ("e2e4", "e7e8q") on a copy of the position. Returns null if illegal. */
export function playUci(fen: string, uci: string): { chess: Chess; move: Move } | null {
  const chess = new Chess(fen);
  try {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return { chess, move };
  } catch {
    return null;
  }
}

export function uciToSan(fen: string, uci: string): string {
  return playUci(fen, uci)?.move.san ?? uci;
}

export function moveToUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return move.from + move.to + (move.promotion ?? '');
}

/** Converts the first `count` moves of a UCI line into SAN. */
export function pvToSan(fen: string, pv: string[], count = 6): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, count)) {
    try {
      out.push(
        chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san,
      );
    } catch {
      break;
    }
  }
  return out;
}

/** Material balance in pawns from `color`'s point of view (kings ignored). */
export function materialBalance(chess: Chess, color: Color): number {
  let score = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.type === 'k') continue;
      score += piece.color === color ? PIECE_VALUE[piece.type] : -PIECE_VALUE[piece.type];
    }
  }
  return score;
}

/** How much material `color` gains by playing out the first `plies` moves of a line. */
export function materialSwing(fen: string, pv: string[], color: Color, plies = 6): number {
  const chess = new Chess(fen);
  const start = materialBalance(chess, color);
  for (const uci of pv.slice(0, plies)) {
    try {
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
  }
  return materialBalance(chess, color) - start;
}

/** "your knight on f5" style description of the piece on a square. */
export function describeSquare(chess: Chess, square: Square, owner: 'your' | 'their' | 'a' = 'a') {
  const piece = chess.get(square);
  if (!piece) return square;
  return `${owner} ${PIECE_NAME[piece.type]} on ${square}`;
}

/** Builds a full FEN from a board placement, guessing the missing fields. */
export function fenFromPlacement(
  placement: string,
  turn: Color,
  lastMove: { from?: string; to?: string } | null,
): string {
  const chess = new Chess();
  chess.clear();
  const rows = placement.split('/');
  const files = 'abcdefgh';
  rows.forEach((row, r) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
      chess.put({ type: ch.toLowerCase() as PieceSymbol, color }, `${files[file]}${8 - r}` as Square);
      file++;
    }
  });

  const at = (sq: string) => chess.get(sq as Square);
  const is = (sq: string, type: PieceSymbol, color: Color) =>
    at(sq)?.type === type && at(sq)?.color === color;
  let castling = '';
  if (is('e1', 'k', 'w') && is('h1', 'r', 'w')) castling += 'K';
  if (is('e1', 'k', 'w') && is('a1', 'r', 'w')) castling += 'Q';
  if (is('e8', 'k', 'b') && is('h8', 'r', 'b')) castling += 'k';
  if (is('e8', 'k', 'b') && is('a8', 'r', 'b')) castling += 'q';

  let ep = '-';
  if (lastMove?.from && lastMove.to) {
    const piece = at(lastMove.to);
    const fromRank = Number(lastMove.from[1]);
    const toRank = Number(lastMove.to[1]);
    if (piece?.type === 'p' && lastMove.from[0] === lastMove.to[0] && Math.abs(toRank - fromRank) === 2) {
      ep = `${lastMove.to[0]}${(fromRank + toRank) / 2}`;
    }
  }

  return `${placement} ${turn} ${castling || '-'} ${ep} 0 1`;
}

export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}
