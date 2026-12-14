import type { AnalyzeRequest, AnalyzeResponse, ContentMessage, CoachState } from '../shared/messages';
import type { Analysis } from '../shared/types';

/** Asks the background worker's Stockfish to analyze a position. */
export async function analyze(fen: string, movetimeMs: number, multipv = 2): Promise<Analysis> {
  const request: AnalyzeRequest = {
    target: 'background',
    type: 'ANALYZE',
    fen,
    movetimeMs,
    multipv,
    priority: 'review',
  };
  const response = (await chrome.runtime.sendMessage(request)) as AnalyzeResponse;
  if (!response?.ok) throw new Error(response?.error ?? 'Engine did not answer');
  return response.analysis;
}

export async function activeTabId(): Promise<number | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

/** Sends a message to the active tab's content script. Null if there isn't one. */
export async function sendToTab(message: ContentMessage): Promise<CoachState | null> {
  const tabId = await activeTabId();
  if (tabId === null) return null;
  try {
    return (await chrome.tabs.sendMessage(tabId, message)) as CoachState | null;
  } catch {
    return null;
  }
}

// ---------- importing games ----------

export interface ImportedGame {
  id: string;
  site: 'lichess' | 'chesscom' | 'pgn';
  pgn: string;
  white: string;
  black: string;
  date: number;
  url: string | null;
}

/** Accepts a Lichess game URL like https://lichess.org/abcd1234/black, or just the id. */
export function parseLichessId(input: string): string | null {
  const trimmed = input.trim();
  const match = /(?:lichess\.org\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:[/?#].*)?$/.exec(trimmed);
  return match ? match[1] : null;
}

export async function fetchLichessGame(id: string): Promise<ImportedGame> {
  const res = await fetch(`https://lichess.org/game/export/${id}?clocks=false&evals=false`, {
    headers: { Accept: 'application/x-chess-pgn' },
  });
  if (!res.ok) throw new Error(`Lichess said ${res.status}. Check the game link.`);
  const pgn = await res.text();
  return {
    id: `lichess:${id}`,
    site: 'lichess',
    pgn,
    white: header(pgn, 'White') ?? 'White',
    black: header(pgn, 'Black') ?? 'Black',
    date: Date.parse((header(pgn, 'UTCDate') ?? '').replace(/\./g, '-')) || Date.now(),
    url: `https://lichess.org/${id}`,
  };
}

export async function fetchLichessUserGames(username: string, max = 15): Promise<ImportedGame[]> {
  const res = await fetch(
    `https://lichess.org/api/games/user/${encodeURIComponent(username.trim())}?max=${max}&pgnInJson=true&clocks=false&evals=false`,
    { headers: { Accept: 'application/x-ndjson' } },
  );
  if (!res.ok) throw new Error(`Lichess said ${res.status}. Check the username.`);
  const text = await res.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .map((g) => ({
      id: `lichess:${g.id}`,
      site: 'lichess' as const,
      pgn: g.pgn as string,
      white: g.players?.white?.user?.name ?? (g.players?.white?.aiLevel ? `Stockfish ${g.players.white.aiLevel}` : 'White'),
      black: g.players?.black?.user?.name ?? (g.players?.black?.aiLevel ? `Stockfish ${g.players.black.aiLevel}` : 'Black'),
      date: g.createdAt ?? Date.now(),
      url: `https://lichess.org/${g.id}`,
    }));
}

export async function fetchChesscomUserGames(username: string, max = 15): Promise<ImportedGame[]> {
  const user = encodeURIComponent(username.trim().toLowerCase());
  const archivesRes = await fetch(`https://api.chess.com/pub/player/${user}/games/archives`);
  if (!archivesRes.ok) throw new Error(`Chess.com said ${archivesRes.status}. Check the username.`);
  const { archives } = (await archivesRes.json()) as { archives: string[] };
  const games: ImportedGame[] = [];
  for (const url of [...archives].reverse()) {
    const res = await fetch(url);
    if (!res.ok) break;
    const data = (await res.json()) as {
      games: { url: string; pgn?: string; end_time: number; white: { username: string }; black: { username: string }; rules: string }[];
    };
    for (const g of [...data.games].reverse()) {
      if (!g.pgn || g.rules !== 'chess') continue;
      games.push({
        id: `chesscom:${g.url}`,
        site: 'chesscom',
        pgn: g.pgn,
        white: g.white.username,
        black: g.black.username,
        date: g.end_time * 1000,
        url: g.url,
      });
      if (games.length >= max) return games;
    }
  }
  return games;
}

export function header(pgn: string, name: string): string | null {
  const match = new RegExp(`\\[${name} "([^"]*)"\\]`).exec(pgn);
  return match ? match[1] : null;
}
