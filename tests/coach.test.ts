import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { gradeMove, gameAccuracy, winPercent, formatEval } from '../src/shared/evaluation';
import { hangingPieces, explainMove, moveFacts, pinnedPieces } from '../src/shared/patterns';
import { hintFor } from '../src/shared/hints';
import { GameTracker } from '../src/shared/tracker';
import { DEFAULT_SETTINGS } from '../src/shared/settings';
import type { Analysis } from '../src/shared/types';

const T = DEFAULT_SETTINGS.thresholds;
const an = (fen: string, lines: { cp?: number; mate?: number; pv: string[] }[]): Analysis => ({
  fen, depth: 15, movetimeMs: 500,
  lines: lines.map((l, i) => ({ multipv: i + 1, depth: 15, cp: l.cp ?? null, mate: l.mate ?? null, pv: l.pv })),
});
const placement = (fen: string) => fen.split(' ')[0];

describe('evaluation', () => {
  it('win percent is 50 at equality and symmetric', () => {
    expect(winPercent(0)).toBeCloseTo(50);
    expect(winPercent(300) + winPercent(-300)).toBeCloseTo(100);
  });
  it('grades best, inaccuracy and blunder', () => {
    const fen = new Chess().fen();
    const before = an(fen, [{ cp: 30, pv: ['e2e4'] }, { cp: 20, pv: ['d2d4'] }]);
    expect(gradeMove({ before, after: null, playedUci: 'e2e4', thresholds: T })!.grade).toBe('best');
    expect(gradeMove({ before, after: null, playedUci: 'd2d4', thresholds: T })!.grade).toBe('best');
    const afterBad = an('x w - - 0 1', [{ cp: 600, pv: ['a7a6'] }]);
    expect(gradeMove({ before, after: afterBad, playedUci: 'f2f3', thresholds: T })!.grade).toBe('blunder');
    const afterMeh = an('x w - - 0 1', [{ cp: 40, pv: ['a7a6'] }]);
    expect(gradeMove({ before, after: afterMeh, playedUci: 'a2a3', thresholds: T })!.grade).toBe('inaccuracy');
  });
  it('accuracy and eval text', () => {
    expect(gameAccuracy([0, 0])).toBeGreaterThan(99);
    expect(gameAccuracy([40])!).toBeLessThan(20);
    expect(formatEval(an('8/8/8/8/8/8/8/8 b - - 0 1', [{ cp: 150, pv: ['a1a2'] }]))).toBe('-1.5');
    expect(formatEval(an('8/8/8/8/8/8/8/8 w - - 0 1', [{ mate: 3, pv: ['a1a2'] }]))).toBe('M3');
  });
});

describe('patterns', () => {
  it('finds hanging pieces', () => {
    const chess = new Chess('4k3/8/8/3n4/4P3/8/8/4K3 b - - 0 1');
    expect(hangingPieces(chess, 'b')).toEqual(['d5']);
  });
  it('detects a fork', () => {
    const facts = moveFacts('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7', ['b5c7', 'e8d7', 'c7a8']);
    expect(facts!.tags).toContain('fork');
    expect(facts!.phrase).toBe('forks the king and rook');
  });
  it('detects a pin', () => {
    const chess = new Chess('4k3/4n3/8/8/8/8/8/4RK2 b - - 0 1');
    expect(pinnedPieces(chess, 'b')).toEqual([{ pinned: 'e7', to: 'e8' }]);
  });
  it('explains a missed fork', () => {
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    const before = an(fen, [{ cp: 520, pv: ['b5c7', 'e8d7', 'c7a8'] }]);
    const after = an('x', [{ cp: 0, pv: ['a8a1'] }]);
    const res = gradeMove({ before, after, playedUci: 'e1d2', thresholds: T })!;
    const ex = explainMove({ fenBefore: fen, playedUci: 'e1d2', grade: res.grade, before, after, missedWin: res.missedWin });
    expect(res.grade).toBe('blunder');
    expect(ex.text).toBe('You missed Nc7+, which forks the king and rook.');
    expect(ex.tags).toContain('missed-fork');
  });
  it('explains a move that allows mate', () => {
    const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
    const before = an(fen, [{ mate: 1, pv: ['d1d8'] }]);
    const after = an('6k1/5ppp/8/8/8/8/5PPP/3R1K2 b - - 1 1', [{ cp: -900, pv: ['g8f8'] }]);
    const ex = explainMove({ fenBefore: fen, playedUci: 'g1f1', grade: 'blunder', before, after, missedWin: true });
    expect(ex.text).toBe('You missed a forced mate in 1 starting with Rd8#.');
  });
  it('explains a hanging piece', () => {
    const fen = '4k3/8/8/8/8/2n5/8/3B2K1 w - - 0 1';
    const before = an(fen, [{ cp: 0, pv: ['d1f3'] }]);
    const after = an('x', [{ cp: 300, pv: ['c3e2'] }]);
    const ex = explainMove({ fenBefore: fen, playedUci: 'd1e2', grade: 'blunder', before, after, missedWin: false });
    expect(ex.text.startsWith('Your bishop on e2 can be taken.')).toBe(true);
  });
});

describe('hints', () => {
  it('shows the piece, then the move', () => {
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
    const a = an(fen, [{ cp: 520, pv: ['b5c7', 'e8d7', 'c7a8'] }, { cp: 0, pv: ['e1d2'] }]);
    const piece = hintFor('piece', a)!;
    expect(piece.text).toBe('Move your knight on b5.');
    expect(piece.square).toBe('b5');
    expect(piece.arrow).toBeUndefined();
    const move = hintFor('move', a)!;
    expect(move.text).toBe('Best move: Nc7+, which forks the king and rook.');
    expect(move.arrow).toEqual({ from: 'b5', to: 'c7' });
  });
});

describe('tracker', () => {
  const snap = (fen: string, last: string[] = []) => ({ placement: placement(fen), orientation: 'white' as const, lastMoveSquares: last });
  it('tracks single and double moves, rewinds, and resets', () => {
    const t = new GameTracker();
    const g = new Chess();
    expect(t.update(snap(g.fen())).kind).toBe('same');
    g.move('e4');
    const e1 = t.update(snap(g.fen()));
    expect(e1.kind === 'moves' && e1.moves.map((m) => m.san)).toEqual(['e4']);
    g.move('e5'); g.move('Nf3');
    const e2 = t.update(snap(g.fen()));
    expect(e2.kind === 'moves' && e2.moves.map((m) => m.san)).toEqual(['e5', 'Nf3']);
    g.undo(); g.undo();
    expect(t.update(snap(g.fen())).kind).toBe('rewind');
    expect(t.moves.length).toBe(1);
    const r = t.update(snap('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', ['b8', 'c6']));
    expect(r.kind).toBe('reset');
    expect(t.turn).toBe('w');
    expect(t.fen).toBe('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1');
  });
  it('infers en passant and black to move on reset', () => {
    const t = new GameTracker();
    t.update(snap('rnbqkbnr/pppppppp/8/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 1', ['e2', 'e4']));
    // chess.js drops the e3 square because no black pawn can capture en passant
    expect(t.fen).toBe('rnbqkbnr/pppppppp/8/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 1');
  });
});
