import { Chess, type Color, type Move } from 'chess.js';
import {
  START_PLACEMENT,
  fenFromPlacement,
  isValidFen,
  moveToUci,
  opposite,
  placementOf,
} from './chessUtil';

/** What a board reader saw on the page at one moment. */
export interface BoardSnapshot {
  /** Piece placement, the first field of a FEN. */
  placement: string;
  orientation: 'white' | 'black';
  /** Squares the site highlights as the last move (order not guaranteed). */
  lastMoveSquares: string[];
}

export interface TrackedMove {
  ply: number;
  color: Color;
  fenBefore: string;
  fenAfter: string;
  uci: string;
  san: string;
}

export type TrackerEvent =
  | { kind: 'same' }
  | { kind: 'moves'; moves: TrackedMove[] }
  /** Went back to an earlier position of the same game (takeback, stepping back). */
  | { kind: 'rewind'; fen: string }
  | { kind: 'reset'; fen: string };

/**
 * Keeps one trusted copy of the game. Each new board snapshot is matched to
 * the legal move (or pair of moves) that produces it. If nothing matches,
 * the game is rebuilt from the snapshot.
 */
export class GameTracker {
  private chess = new Chess();
  readonly moves: TrackedMove[] = [];
  startFen = this.chess.fen();

  get fen(): string {
    return this.chess.fen();
  }

  get turn(): Color {
    return this.chess.turn();
  }

  isGameOver(): boolean {
    return this.chess.isGameOver();
  }

  terminal(): 'checkmate' | 'draw' | null {
    if (this.chess.isCheckmate()) return 'checkmate';
    if (this.chess.isDraw() || this.chess.isStalemate()) return 'draw';
    return null;
  }

  pgn(): string {
    const game = new Chess(this.startFen);
    for (const m of this.moves) game.move(m.san);
    return game.pgn();
  }

  update(snapshot: BoardSnapshot): TrackerEvent {
    if (snapshot.placement === placementOf(this.chess.fen())) return { kind: 'same' };

    const single = this.findMoves(snapshot.placement, 1);
    if (single) return { kind: 'moves', moves: single.map((m) => this.record(m)) };

    const double = this.findMoves(snapshot.placement, 2);
    if (double) return { kind: 'moves', moves: double.map((m) => this.record(m)) };

    const earlier = this.findEarlier(snapshot.placement);
    if (earlier >= 0) {
      this.moves.length = earlier;
      this.chess.load(earlier === 0 ? this.startFen : this.moves[earlier - 1].fenAfter);
      return { kind: 'rewind', fen: this.chess.fen() };
    }

    const fen = this.reset(snapshot);
    return { kind: 'reset', fen };
  }

  /** Index into `moves` of an earlier position with this placement, or -1. */
  private findEarlier(placement: string): number {
    if (placementOf(this.startFen) === placement) return 0;
    for (let i = this.moves.length - 1; i >= 1; i--) {
      if (placementOf(this.moves[i - 1].fenAfter) === placement) return i;
    }
    return -1;
  }

  /** Searches 1 or 2 plies ahead for moves that produce `placement`. */
  private findMoves(placement: string, depth: 1 | 2): Move[] | null {
    const first = this.chess.moves({ verbose: true });
    for (const a of first) {
      this.chess.move(a);
      if (depth === 1) {
        const hit = placementOf(this.chess.fen()) === placement;
        this.chess.undo();
        if (hit) return [a];
        continue;
      }
      for (const b of this.chess.moves({ verbose: true })) {
        this.chess.move(b);
        const hit = placementOf(this.chess.fen()) === placement;
        this.chess.undo();
        if (hit) {
          this.chess.undo();
          return [a, b];
        }
      }
      this.chess.undo();
    }
    return null;
  }

  private record(move: Move): TrackedMove {
    const fenBefore = this.chess.fen();
    const played = this.chess.move(move);
    const tracked: TrackedMove = {
      ply: this.moves.length + 1,
      color: played.color,
      fenBefore,
      fenAfter: this.chess.fen(),
      uci: moveToUci(played),
      san: played.san,
    };
    this.moves.push(tracked);
    return tracked;
  }

  private reset(snapshot: BoardSnapshot): string {
    const placement = snapshot.placement;
    let turn: Color = 'w';
    let lastMove: { from?: string; to?: string } | null = null;

    if (placement === START_PLACEMENT) {
      turn = 'w';
    } else if (snapshot.lastMoveSquares.length === 2) {
      const probe = new Chess();
      const board = fenFromPlacement(placement, 'w', null);
      try {
        probe.load(board, { skipValidation: true });
      } catch {
        // fall through with defaults
      }
      const [s1, s2] = snapshot.lastMoveSquares;
      const p1 = probe.get(s1 as never);
      const p2 = probe.get(s2 as never);
      const toSq = p1 && !p2 ? s1 : p2 && !p1 ? s2 : p2 ? s2 : s1;
      const fromSq = toSq === s1 ? s2 : s1;
      const mover = probe.get(toSq as never);
      if (mover) turn = opposite(mover.color);
      lastMove = { from: fromSq, to: toSq };
    } else {
      // No hint about whose turn it is: assume the player at the bottom is to move.
      turn = snapshot.orientation === 'white' ? 'w' : 'b';
    }

    let fen = fenFromPlacement(placement, turn, lastMove);
    if (!isValidFen(fen)) fen = fenFromPlacement(placement, opposite(turn), null);
    if (!isValidFen(fen)) fen = fenFromPlacement(placement, turn, null);

    try {
      this.chess.load(fen);
    } catch {
      this.chess.load(fen, { skipValidation: true });
    }
    this.moves.length = 0;
    this.startFen = this.chess.fen();
    return this.startFen;
  }
}
