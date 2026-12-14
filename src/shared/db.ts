import Dexie, { type EntityTable } from 'dexie';
import type { Color } from 'chess.js';
import type { Grade, GradedMove } from './types';

// Local database (IndexedDB) for games, puzzles and stats.
// Used by the background worker and the side panel, which share the extension's storage.

export interface GameRecord {
  id: number;
  source: 'live' | 'review';
  site: 'lichess' | 'chesscom' | 'pgn';
  /** Lichess/Chess.com game id or URL, used to avoid saving the same game twice. */
  externalId: string | null;
  url: string | null;
  date: number;
  userColor: Color;
  white: string;
  black: string;
  result: string;
  pgn: string;
  /** User's accuracy (0-100). */
  accuracy: number | null;
  /** Grade counts for the user's moves. */
  counts: Record<Grade, number>;
  hintsUsed: number;
  moves: GradedMove[];
}

export type NewGame = Omit<GameRecord, 'id'>;

export interface PuzzleRecord {
  id: number;
  fen: string;
  solutionUci: string;
  solutionSan: string;
  /** Why the original move was wrong. */
  explanation: string;
  playedSan: string;
  tags: string[];
  gameId: number | null;
  createdAt: number;
  /** Next time this puzzle should be shown (ms since epoch). */
  due: number;
  intervalDays: number;
  solved: number;
  missed: number;
}

class CoachDatabase extends Dexie {
  games!: EntityTable<GameRecord, 'id'>;
  puzzles!: EntityTable<PuzzleRecord, 'id'>;

  constructor() {
    super('chess-coach');
    this.version(1).stores({
      games: '++id, date, source, site, externalId',
      puzzles: '++id, &fen, due, gameId',
    });
  }
}

export const db = new CoachDatabase();

export function emptyCounts(): Record<Grade, number> {
  return { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
}

/** Saves a game (replacing an earlier copy of the same game) and turns mistakes into puzzles. */
export async function saveGame(game: NewGame, makePuzzles: boolean): Promise<number> {
  let id: number;
  const existing = game.externalId
    ? await db.games.where('externalId').equals(game.externalId).first()
    : undefined;
  if (existing) {
    id = existing.id;
    await db.games.put({ ...game, id });
  } else {
    id = (await db.games.add(game as GameRecord)) as number;
  }

  if (makePuzzles) {
    const mistakes = game.moves.filter(
      (m) => m.color === game.userColor && (m.grade === 'mistake' || m.grade === 'blunder'),
    );
    for (const m of mistakes) {
      const exists = await db.puzzles.where('fen').equals(m.fenBefore).first();
      if (exists) continue;
      await db.puzzles.add({
        fen: m.fenBefore,
        solutionUci: m.bestUci,
        solutionSan: m.bestSan,
        explanation: m.explanation,
        playedSan: m.san,
        tags: m.tags,
        gameId: id,
        createdAt: Date.now(),
        due: Date.now(),
        intervalDays: 0,
        solved: 0,
        missed: 0,
      } as PuzzleRecord);
    }
  }
  return id;
}

const DAY = 24 * 60 * 60 * 1000;

/** Spaced repetition: solved puzzles come back later and later; missed ones come back soon. */
export async function recordPuzzleResult(puzzle: PuzzleRecord, solved: boolean) {
  if (solved) {
    const next = puzzle.intervalDays === 0 ? 1 : Math.round(puzzle.intervalDays * 2.5);
    await db.puzzles.update(puzzle.id, {
      solved: puzzle.solved + 1,
      intervalDays: next,
      due: Date.now() + next * DAY,
    });
  } else {
    await db.puzzles.update(puzzle.id, {
      missed: puzzle.missed + 1,
      intervalDays: 0,
      due: Date.now() + 10 * 60 * 1000,
    });
  }
}

export function countGrades(moves: GradedMove[], color: Color): Record<Grade, number> {
  const counts = emptyCounts();
  for (const m of moves) if (m.color === color) counts[m.grade]++;
  return counts;
}
