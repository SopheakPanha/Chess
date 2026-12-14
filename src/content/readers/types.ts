import type { GameContext } from '../../shared/context';
import type { BoardSnapshot } from '../../shared/tracker';

/** One per site. Adding a new site means writing one of these. */
export interface BoardReader {
  /** The board element on the page (the biggest one, if there are several). */
  findBoard(): HTMLElement | null;
  /** Reads pieces, orientation and last-move squares. null while pieces are moving. */
  readSnapshot(board: HTMLElement): BoardSnapshot | null;
  /** What kind of game is on screen, for the fair-play guard. */
  readContext(): GameContext;
  /** Lichess game id when the page shows one of its games. */
  gameId(): string | null;
}

/** Turns an 8x8 grid (rank 8 first) into the placement field of a FEN. */
export function gridToPlacement(grid: (string | null)[][]): string {
  return grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (cell) {
          if (empty) out += empty;
          out += cell;
          empty = 0;
        } else empty++;
      }
      return out + (empty ? empty : '');
    })
    .join('/');
}

export function emptyGrid(): (string | null)[][] {
  return Array.from({ length: 8 }, () => Array<string | null>(8).fill(null));
}

/** Picks the largest element, so mini-boards in sidebars are ignored. */
export function largest<T extends Element>(elements: Iterable<T>): T | null {
  let best: T | null = null;
  let bestArea = -1;
  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area > bestArea) {
      best = el;
      bestArea = area;
    }
  }
  return best;
}
