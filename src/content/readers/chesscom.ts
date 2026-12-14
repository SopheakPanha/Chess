import type { GameContext } from '../../shared/context';
import type { BoardSnapshot } from '../../shared/tracker';
import { type BoardReader, emptyGrid, gridToPlacement, largest } from './types';

// Chess.com's board is a <wc-chess-board> element. Each piece is a div with
// classes like "piece wp square-52": color+type, then file (1-8) and rank (1-8).
// The last move is shown with two "highlight square-XY" divs.

const FILES = 'abcdefgh';

function squareFromClass(el: Element): string | null {
  for (const cls of el.classList) {
    const match = /^square-(\d)(\d)$/.exec(cls);
    if (match) {
      const file = Number(match[1]);
      const rank = Number(match[2]);
      if (file >= 1 && file <= 8 && rank >= 1 && rank <= 8) return `${FILES[file - 1]}${rank}`;
    }
  }
  return null;
}

export const chesscomReader: BoardReader = {
  findBoard() {
    return largest(document.querySelectorAll<HTMLElement>('wc-chess-board, chess-board'));
  },

  readSnapshot(board) {
    if (board.querySelector('.piece.dragging')) return null;

    const grid = emptyGrid();
    for (const piece of board.querySelectorAll('.piece')) {
      const code = [...piece.classList].find((c) => /^[wb][pnbrqk]$/.test(c));
      const square = squareFromClass(piece);
      if (!code || !square) continue;
      const file = FILES.indexOf(square[0]);
      const rank = Number(square[1]);
      grid[8 - rank][file] = code[0] === 'w' ? code[1].toUpperCase() : code[1];
    }

    const highlights = [...board.querySelectorAll('.highlight')]
      .map(squareFromClass)
      .filter((sq): sq is string => sq !== null);

    const snapshot: BoardSnapshot = {
      placement: gridToPlacement(grid),
      orientation: board.classList.contains('flipped') ? 'black' : 'white',
      // More than two highlights means the user marked squares; don't trust them.
      lastMoveSquares: highlights.length === 2 ? highlights : [],
    };
    return snapshot;
  },

  readContext() {
    return chesscomContext(location.pathname, document);
  },

  gameId() {
    return null;
  },
};

export function chesscomContext(path: string, doc: Document): GameContext {
  if (/^\/(puzzles?|puzzle-rush|puzzle-battle)(\/|$)/.test(path)) return { kind: 'puzzle', label: 'Puzzle' };
  if (/^\/(analysis|explorer|game\/review)(\/|$)/.test(path)) return { kind: 'analysis', label: 'Analysis board' };
  if (/^\/(play\/computer|game\/computer)(\/|$)/.test(path)) return { kind: 'bot', label: 'vs Bot' };

  if (/^\/(game|play\/online|live|daily)(\/|$)/.test(path)) {
    const finished = doc.querySelector(
      '.game-over-modal-content, .game-over-header-component, .game-result-component, [data-cy="game-over-modal"]',
    );
    if (finished) return { kind: 'finished', label: 'Finished game' };
    return { kind: 'live', label: 'Live game' };
  }

  return { kind: 'unknown', label: 'Other page' };
}
