import type { GameContext } from '../../shared/context';
import type { BoardSnapshot } from '../../shared/tracker';
import { type BoardReader, emptyGrid, gridToPlacement, largest } from './types';

// Lichess draws its board with Chessground:
//   <div class="cg-wrap orientation-white"> <cg-container> <cg-board>
//     <square class="last-move" style="transform: translate(x, y)">
//     <piece class="white knight" style="transform: translate(x, y)">
// Positions are pixel offsets in multiples of one square's size.

const ROLE: Record<string, string> = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
};

const FILES = 'abcdefgh';

function translate(el: HTMLElement): [number, number] | null {
  const match = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

function squareSize(board: HTMLElement): number {
  const width = board.getBoundingClientRect().width;
  if (width > 0) return width / 8;
  // No layout (tests): fall back to the container's inline width.
  const container = board.closest('cg-container') as HTMLElement | null;
  const styled = parseFloat(container?.style.width ?? '');
  return styled > 0 ? styled / 8 : 0;
}

/** Converts a pixel offset into a square name like "e4". */
function toSquare(x: number, y: number, size: number, flipped: boolean): string | null {
  const col = x / size;
  const row = y / size;
  const c = Math.round(col);
  const r = Math.round(row);
  if (Math.abs(col - c) > 0.15 || Math.abs(row - r) > 0.15) return null; // mid-animation
  if (c < 0 || c > 7 || r < 0 || r > 7) return null;
  const file = flipped ? 7 - c : c;
  const rank = flipped ? r + 1 : 8 - r;
  return `${FILES[file]}${rank}`;
}

export const lichessReader: BoardReader = {
  findBoard() {
    return largest(document.querySelectorAll<HTMLElement>('cg-board'));
  },

  readSnapshot(board) {
    const wrap = board.closest('.cg-wrap');
    const flipped = wrap?.classList.contains('orientation-black') ?? false;
    const size = squareSize(board);
    if (!size) return null;

    // A piece is being dragged or animated: wait for it to land.
    if (board.querySelector('piece.dragging, piece.anim')) return null;

    const grid = emptyGrid();
    for (const piece of board.querySelectorAll<HTMLElement>('piece')) {
      if (piece.classList.contains('ghost') || piece.classList.contains('fading')) continue;
      const color = piece.classList.contains('white') ? 'w' : piece.classList.contains('black') ? 'b' : null;
      const role = [...piece.classList].map((c) => ROLE[c]).find(Boolean);
      const pos = translate(piece);
      if (!color || !role || !pos) continue;
      const square = toSquare(pos[0], pos[1], size, flipped);
      if (!square) return null;
      const file = FILES.indexOf(square[0]);
      const rank = Number(square[1]);
      grid[8 - rank][file] = color === 'w' ? role.toUpperCase() : role;
    }

    const lastMoveSquares: string[] = [];
    for (const sq of board.querySelectorAll<HTMLElement>('square.last-move')) {
      const pos = translate(sq);
      const name = pos && toSquare(pos[0], pos[1], size, flipped);
      if (name) lastMoveSquares.push(name);
    }

    const snapshot: BoardSnapshot = {
      placement: gridToPlacement(grid),
      orientation: flipped ? 'black' : 'white',
      lastMoveSquares,
    };
    return snapshot;
  },

  readContext() {
    return lichessContext(location.pathname, document);
  },

  gameId() {
    return lichessGameId(location.pathname);
  },
};

/** Lichess game pages look like /abcdefgh, /abcdefgh/black, /abcdefgh1234 or /game/abcdefgh. */
export function lichessGameId(path: string): string | null {
  const match = /^\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?\/?$/.exec(path);
  if (!match) return null;
  // Game ids are random letters and digits; site pages like /training or /analysis
  // are all lowercase letters, so require at least one digit or capital.
  return /[0-9A-Z]/.test(match[1]) ? match[1] : null;
}

export function lichessContext(path: string, doc: Document): GameContext {
  if (/^\/(training|streak|storm|racer)(\/|$)/.test(path)) return { kind: 'puzzle', label: 'Puzzle' };
  if (/^\/(analysis|study|editor)(\/|$)/.test(path)) return { kind: 'analysis', label: 'Analysis board' };
  if (/^\/practice(\/|$)/.test(path)) return { kind: 'bot', label: 'Practice vs computer' };

  // A game page has Lichess's round layout, whatever its address looks like.
  const isGamePage = lichessGameId(path) !== null || doc.querySelector('main.round, .round__app') !== null;
  if (isGamePage) {
    // A finished game shows its result in the move list.
    const finished = doc.querySelector('.result-wrap, .rcontrols .follow-up');
    if (finished) return { kind: 'finished', label: 'Finished game' };

    // Lichess's own AI is named "Stockfish level N"; bot accounts carry a BOT title.
    const players = [...doc.querySelectorAll('.ruser, .ruser-top, .ruser-bottom, .game__meta__players')]
      .map((el) => el.textContent ?? '')
      .join(' ');
    if (/Stockfish level \d|A\.I\. level \d/i.test(players) || /\bBOT\b/.test(players)) {
      return { kind: 'bot', label: 'vs Bot' };
    }

    return { kind: 'live', label: 'Live game' };
  }

  return { kind: 'unknown', label: 'Other page' };
}
