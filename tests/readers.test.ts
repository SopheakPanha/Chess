// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { lichessContext, lichessGameId, lichessReader } from '../src/content/readers/lichess';
import { chesscomContext, chesscomReader } from '../src/content/readers/chesscom';

// Fixtures follow the structure of the real Lichess (Chessground) and Chess.com boards.
const SIZE = 64;
function cgPiece(cls: string, sq: string, flipped = false) {
  const f = 'abcdefgh'.indexOf(sq[0]); const r = Number(sq[1]);
  const x = (flipped ? 7 - f : f) * SIZE; const y = (flipped ? r - 1 : 8 - r) * SIZE;
  return `<piece class="${cls}" style="transform: translate(${x}px, ${y}px);"></piece>`;
}
function cgSquare(cls: string, sq: string, flipped = false) {
  return cgPiece(cls, sq, flipped).replace('<piece', '<square').replace('</piece>', '</square>');
}
function lichessBoard(pieces: [string, string][], last: string[] = [], flipped = false) {
  return `<div class="cg-wrap orientation-${flipped ? 'black' : 'white'}"><cg-container style="width: ${SIZE * 8}px; height: ${SIZE * 8}px;"><cg-board>
    ${last.map((s) => cgSquare('last-move', s, flipped)).join('')}
    ${pieces.map(([c, s]) => cgPiece(c, s, flipped)).join('')}
  </cg-board></cg-container></div>`;
}
const AFTER_E4: [string, string][] = [
  ['white rook', 'a1'], ['white knight', 'b1'], ['white bishop', 'c1'], ['white queen', 'd1'], ['white king', 'e1'], ['white bishop', 'f1'], ['white knight', 'g1'], ['white rook', 'h1'],
  ...'abcdfgh'.split('').map((f) => ['white pawn', `${f}2`] as [string, string]), ['white pawn', 'e4'],
  ...'abcdefgh'.split('').map((f) => ['black pawn', `${f}7`] as [string, string]),
  ['black rook', 'a8'], ['black knight', 'b8'], ['black bishop', 'c8'], ['black queen', 'd8'], ['black king', 'e8'], ['black bishop', 'f8'], ['black knight', 'g8'], ['black rook', 'h8'],
];
const AFTER_E4_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';

describe('lichess reader', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('reads pieces and last move (white at bottom)', () => {
    document.body.innerHTML = lichessBoard(AFTER_E4, ['e2', 'e4']);
    const board = lichessReader.findBoard()!;
    const snap = lichessReader.readSnapshot(board)!;
    expect(snap.placement).toBe(AFTER_E4_PLACEMENT);
    expect(snap.orientation).toBe('white');
    expect(snap.lastMoveSquares.sort()).toEqual(['e2', 'e4']);
  });
  it('reads a flipped board', () => {
    document.body.innerHTML = lichessBoard(AFTER_E4, ['e2', 'e4'], true);
    const snap = lichessReader.readSnapshot(lichessReader.findBoard()!)!;
    expect(snap.placement).toBe(AFTER_E4_PLACEMENT);
    expect(snap.orientation).toBe('black');
  });
  it('waits while a piece is mid-animation', () => {
    document.body.innerHTML = lichessBoard([['white king', 'e1']]).replace('translate(256px, 448px)', 'translate(230px, 448px)');
    expect(lichessReader.readSnapshot(lichessReader.findBoard()!)).toBeNull();
  });
  it('detects page kinds', () => {
    const doc = document;
    expect(lichessContext('/training/XLjMj', doc).kind).toBe('puzzle');
    expect(lichessContext('/analysis', doc).kind).toBe('analysis');
    expect(lichessContext('/tv', doc).kind).toBe('unknown');
    document.body.innerHTML = '<div class="ruser-top ruser"><a class="user-link">Stockfish level 3</a></div>';
    expect(lichessContext('/abcd1234', doc).kind).toBe('bot');
    document.body.innerHTML = '<div class="ruser-top ruser"><span class="utitle">BOT</span> maia1</div>';
    expect(lichessContext('/abcd1234/black', doc).kind).toBe('bot');
    document.body.innerHTML = '<div class="ruser-top ruser">Magnus</div>';
    expect(lichessContext('/abcd1234', doc).kind).toBe('live');
    document.body.innerHTML = '<div class="ruser-top ruser">Magnus</div><div class="result-wrap">1-0</div>';
    expect(lichessContext('/abcd1234efgh', doc).kind).toBe('finished');
    expect(lichessGameId('/abcd1234efgh')).toBe('abcd1234');
    expect(lichessGameId('/training')).toBeNull();
    expect(lichessGameId('/game/Th6bCSjl')).toBe('Th6bCSjl');
    // Recognized by layout even with an unexpected address
    document.body.innerHTML = '<main class="round"><div class="round__app"><div class="ruser-top ruser user-link">Stockfish level 5</div></div></main>';
    expect(lichessContext('/some/new/url', doc).kind).toBe('bot');
  });
});

describe('chess.com reader', () => {
  it('reads pieces, highlights and flip', () => {
    const files = 'abcdefgh';
    const sq = (s: string) => `${files.indexOf(s[0]) + 1}${s[1]}`;
    const code = (c: string) => (c.startsWith('white') ? 'w' : 'b') + ({ pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' } as Record<string, string>)[c.split(' ')[1]];
    document.body.innerHTML = `<wc-chess-board class="board flipped" id="board-single">
      <div class="highlight square-52"></div><div class="highlight square-54"></div>
      ${AFTER_E4.map(([c, s], i) => i % 2 ? `<div class="piece ${code(c)} square-${sq(s)}"></div>` : `<div class="piece square-${sq(s)} ${code(c)}"></div>`).join('')}
    </wc-chess-board>`;
    const snap = chesscomReader.readSnapshot(chesscomReader.findBoard()!)!;
    expect(snap.placement).toBe(AFTER_E4_PLACEMENT);
    expect(snap.orientation).toBe('black');
    expect(snap.lastMoveSquares.sort()).toEqual(['e2', 'e4']);
  });
  it('detects page kinds', () => {
    document.body.innerHTML = '';
    expect(chesscomContext('/play/computer', document).kind).toBe('bot');
    expect(chesscomContext('/analysis', document).kind).toBe('analysis');
    expect(chesscomContext('/puzzles/rated', document).kind).toBe('puzzle');
    expect(chesscomContext('/game/live/123456', document).kind).toBe('live');
    document.body.innerHTML = '<div class="game-over-modal-content">You won</div>';
    expect(chesscomContext('/game/live/123456', document).kind).toBe('finished');
    expect(chesscomContext('/home', document).kind).toBe('unknown');
  });
});
