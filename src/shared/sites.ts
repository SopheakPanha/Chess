// Which chess site a page belongs to. Every site-specific part of the
// extension (board readers, fair-play rules) keys off this.
export type Site = 'lichess' | 'chesscom';

export const SITE_NAMES: Record<Site, string> = {
  lichess: 'Lichess',
  chesscom: 'Chess.com',
};

export function detectSite(url: string): Site | null {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  if (host === 'lichess.org') return 'lichess';
  if (host === 'www.chess.com' || host === 'chess.com') return 'chesscom';
  return null;
}
