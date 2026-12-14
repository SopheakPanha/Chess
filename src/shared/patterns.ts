import { Chess, type Color, type Move, type Square } from 'chess.js';
import {
  PIECE_NAME,
  PIECE_VALUE,
  materialSwing,
  opposite,
  playUci,
  pvToSan,
  uciToSan,
} from './chessUtil';
import type { Analysis, Grade } from './types';

// Rule-based checks that explain *why* a move is good or bad.
// The engine says what the best move is; these functions put it into words.

/** Squares of `color`'s pieces (not the king) that can be won by the opponent. */
export function hangingPieces(chess: Chess, color: Color): Square[] {
  const enemy = opposite(color);
  const result: Square[] = [];
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.color !== color || piece.type === 'k') continue;
      const attackers = chess.attackers(piece.square, enemy);
      if (attackers.length === 0) continue;
      const defenders = chess.attackers(piece.square, color);
      const cheapestAttacker = Math.min(
        ...attackers.map((sq) => PIECE_VALUE[chess.get(sq)!.type]),
      );
      if (defenders.length === 0 || cheapestAttacker < PIECE_VALUE[piece.type]) {
        result.push(piece.square);
      }
    }
  }
  return result;
}

/** Valuable enemy pieces (king, or worth at least the attacker) hit by the piece on `square`. */
export function forkTargets(chess: Chess, square: Square): Square[] {
  const piece = chess.get(square);
  if (!piece) return [];
  const enemy = opposite(piece.color);
  const targets: Square[] = [];
  for (const row of chess.board()) {
    for (const target of row) {
      if (!target || target.color !== enemy) continue;
      const worthIt =
        target.type === 'k' ||
        PIECE_VALUE[target.type] > PIECE_VALUE[piece.type] ||
        (PIECE_VALUE[target.type] >= 3 && chess.attackers(target.square, enemy).length === 0);
      if (worthIt && chess.attackers(target.square, piece.color).includes(square)) {
        targets.push(target.square);
      }
    }
  }
  // Most valuable first, so text reads "forks the king and rook".
  return targets.sort((a, b) => PIECE_VALUE[chess.get(b)!.type] - PIECE_VALUE[chess.get(a)!.type]);
}

/** Enemy pieces (not the king) hit by the piece on `square` that nothing defends. */
export function looseTargets(chess: Chess, square: Square): Square[] {
  const piece = chess.get(square);
  if (!piece) return [];
  const enemy = opposite(piece.color);
  const targets: Square[] = [];
  for (const row of chess.board()) {
    for (const target of row) {
      if (!target || target.color !== enemy || target.type === 'k') continue;
      const hit = chess.attackers(target.square, piece.color).includes(square);
      const loose = chess.attackers(target.square, enemy).length === 0 || PIECE_VALUE[target.type] > PIECE_VALUE[piece.type];
      if (hit && loose) targets.push(target.square);
    }
  }
  return targets.sort((a, b) => PIECE_VALUE[chess.get(b)!.type] - PIECE_VALUE[chess.get(a)!.type]);
}

/** Is the piece on `square` pinned to a more valuable piece behind it? */
export function pinnedPieces(chess: Chess, color: Color): { pinned: Square; to: Square }[] {
  const enemy = opposite(color);
  const result: { pinned: Square; to: Square }[] = [];
  const files = 'abcdefgh';
  const dirs: [number, number, 'rook' | 'bishop'][] = [
    [1, 0, 'rook'], [-1, 0, 'rook'], [0, 1, 'rook'], [0, -1, 'rook'],
    [1, 1, 'bishop'], [1, -1, 'bishop'], [-1, 1, 'bishop'], [-1, -1, 'bishop'],
  ];
  for (const row of chess.board()) {
    for (const slider of row) {
      if (!slider || slider.color !== enemy || !['b', 'r', 'q'].includes(slider.type)) continue;
      const f0 = files.indexOf(slider.square[0]);
      const r0 = Number(slider.square[1]);
      for (const [df, dr, kind] of dirs) {
        if (kind === 'rook' && slider.type === 'b') continue;
        if (kind === 'bishop' && slider.type === 'r') continue;
        const hits: Square[] = [];
        for (let i = 1; i < 8 && hits.length < 2; i++) {
          const f = f0 + df * i;
          const r = r0 + dr * i;
          if (f < 0 || f > 7 || r < 1 || r > 8) break;
          const sq = `${files[f]}${r}` as Square;
          if (chess.get(sq)) hits.push(sq);
        }
        if (hits.length < 2) continue;
        const [first, second] = hits.map((sq) => chess.get(sq)!);
        if (first.color === color && second.color === color) {
          if (second.type === 'k' || PIECE_VALUE[second.type] > PIECE_VALUE[first.type]) {
            result.push({ pinned: hits[0], to: hits[1] });
          }
        }
      }
    }
  }
  return result;
}

export interface MoveFacts {
  san: string;
  move: Move;
  tags: string[];
  /** Short phrase like "forks the king and rook" or "wins a bishop". */
  phrase: string | null;
}

/** What a move does: captures, checks, forks, mates. */
export function moveFacts(fen: string, uci: string, line: string[] = []): MoveFacts | null {
  const played = playUci(fen, uci);
  if (!played) return null;
  const { chess, move } = played;
  const tags: string[] = [];
  let phrase: string | null = null;

  const gain = materialSwing(fen, line.length ? line : [uci], move.color, 6);

  if (chess.isCheckmate()) {
    tags.push('mate');
    phrase = 'is checkmate';
  } else {
    if (move.captured) tags.push('capture');
    if (move.san.includes('+')) tags.push('check');
    if (move.promotion) tags.push('promotion');
    if (move.isKingsideCastle() || move.isQueensideCastle()) tags.push('castle');

    const forks = forkTargets(chess, move.to);
    const loose = looseTargets(chess, move.to);
    if (forks.length >= 2) {
      tags.push('fork');
      const names = forks.map((sq) => PIECE_NAME[chess.get(sq)!.type]);
      phrase = `forks the ${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    } else if (loose.length >= 2) {
      tags.push('double-attack');
      const [a, b] = loose.map((sq) => `the ${PIECE_NAME[chess.get(sq)!.type]} on ${sq}`);
      phrase = `attacks ${a} and ${b} at once`;
    }

    // Only a forcing move (capture, check, fork) is said to "win" material itself.
    const forcing = !!move.captured || tags.includes('check') || forks.length >= 2 || loose.length >= 2;
    if (!phrase && gain >= 2 && forcing) {
      phrase = `wins ${materialPhrase(gain)}`;
    } else if (!phrase && move.captured && gain >= 0) {
      phrase = `takes the ${PIECE_NAME[move.captured]}`;
    } else if (!phrase && move.promotion) {
      phrase = 'promotes the pawn';
    }
    if (gain >= 2) tags.push(forcing ? 'wins-material' : 'leads-to-material');
  }

  return { san: move.san, move, tags, phrase };
}

function materialPhrase(pawns: number): string {
  if (pawns >= 9) return 'the queen';
  if (pawns >= 5) return 'a rook';
  if (pawns >= 3) return 'a piece';
  return `${pawns} pawns`;
}

export interface ExplainInput {
  fenBefore: string;
  playedUci: string;
  grade: Grade;
  before: Analysis;
  after: Analysis | null;
  missedWin: boolean;
}

export interface Explanation {
  text: string;
  tags: string[];
}

/** Turns a graded move into one or two plain-English sentences. */
export function explainMove(input: ExplainInput): Explanation {
  const { fenBefore, playedUci, grade, before, after } = input;
  const best = before.lines[0];
  const played = playUci(fenBefore, playedUci);
  if (!best || !played) return { text: '', tags: [] };

  const mover = played.move.color;
  const playedFacts = moveFacts(fenBefore, playedUci);
  const bestUci = best.pv[0];
  const bestFacts = moveFacts(fenBefore, bestUci, best.pv);
  const bestSan = uciToSan(fenBefore, bestUci);
  const tags: string[] = [];

  // Good moves: say what makes them good.
  if (grade === 'best' || grade === 'good') {
    if (played.chess.isCheckmate()) return { text: 'Checkmate!', tags: ['mate'] };
    if (best.mate !== null && best.mate > 0) {
      const sameLine = before.lines.find((l) => l.pv[0] === playedUci);
      if (sameLine?.mate && sameLine.mate > 0) {
        return { text: `Keeps a forced mate in ${sameLine.mate}.`, tags: ['mate'] };
      }
    }
    const lead = grade === 'best' ? 'Best move' : `Good move — close to ${bestSan}`;
    if (playedFacts?.phrase && grade === 'best') {
      return { text: `${lead}: it ${playedFacts.phrase}.`, tags: playedFacts.tags };
    }
    return { text: `${lead}.`, tags: playedFacts?.tags ?? [] };
  }

  // Bad moves: find the clearest reason.
  let reason = '';
  const afterBest = after?.lines[0];
  const reply = afterBest?.pv[0];
  const afterFen = played.chess.fen();

  if (afterBest?.mate !== null && afterBest?.mate !== undefined && afterBest.mate > 0) {
    const line = pvToSan(afterFen, afterBest.pv, Math.min(afterBest.pv.length, 5));
    reason = `This allows checkmate in ${afterBest.mate} (${line.join(' ')}).`;
    tags.push('allows-mate');
  } else if (best.mate !== null && best.mate > 0) {
    reason = `You missed a forced mate in ${best.mate} starting with ${bestSan}.`;
    tags.push('missed-mate');
  } else {
    const hangingNow = hangingPieces(played.chess, mover);
    const hangingBefore = new Set(hangingPieces(new Chess(fenBefore), mover));
    const movedHangs = hangingNow.includes(played.move.to);
    const newlyHanging = hangingNow.find((sq) => !hangingBefore.has(sq));

    if (movedHangs) {
      reason = `Your ${PIECE_NAME[played.move.piece === 'p' && played.move.promotion ? played.move.promotion : played.move.piece]} on ${played.move.to} can be taken.`;
      tags.push('hanging');
    } else if (newlyHanging) {
      reason = `This leaves your ${PIECE_NAME[played.chess.get(newlyHanging)!.type]} on ${newlyHanging} undefended.`;
      tags.push('hanging');
    } else if (reply && afterBest) {
      const replyFacts = moveFacts(afterFen, reply, afterBest.pv);
      if (replyFacts?.tags.includes('fork') || replyFacts?.tags.includes('double-attack')) {
        reason = `It allows ${replyFacts.san}, which ${replyFacts.phrase}.`;
        tags.push('allows-fork');
      } else if (replyFacts?.tags.includes('wins-material')) {
        reason = `It allows ${replyFacts.san}, which ${replyFacts.phrase}.`;
        tags.push('allows-material');
      }
    }

    if (!reason && (bestFacts?.tags.includes('fork') || bestFacts?.tags.includes('double-attack'))) {
      reason = `You missed ${bestSan}, which ${bestFacts.phrase}.`;
      tags.push('missed-fork');
    } else if (!reason && bestFacts?.tags.includes('wins-material')) {
      reason = `You missed ${bestSan}, which ${bestFacts.phrase}.`;
      tags.push('missed-material');
    }
  }

  if (!reason) {
    reason =
      grade === 'inaccuracy'
        ? 'Not the most accurate move here.'
        : 'This gives away a lot of your winning chances.';
    tags.push('positional');
  }

  const alreadyNamedBest = reason.includes(bestSan);
  const better = alreadyNamedBest
    ? ''
    : ` Better was ${bestSan}${bestFacts?.phrase ? `, which ${bestFacts.phrase}` : ''}.`;
  return { text: `${reason}${better}`, tags };
}
