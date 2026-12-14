import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { Color } from 'chess.js';
import { db, saveGame, type GameRecord } from '../../shared/db';
import type { Settings } from '../../shared/settings';
import {
  fetchChesscomUserGames,
  fetchLichessGame,
  fetchLichessUserGames,
  header,
  parseLichessId,
  type ImportedGame,
} from '../api';
import { runReview, type ReviewProgress } from '../review/runReview';
import ReviewViewer from '../review/ReviewViewer';

type Source = 'lichess-user' | 'chesscom-user' | 'lichess-game' | 'pgn';

export interface ReviewRequest {
  lichessId: string;
  color: Color;
}

export default function ReviewTab({
  settings,
  request,
  onRequestHandled,
}: {
  settings: Settings;
  request: ReviewRequest | null;
  onRequestHandled: () => void;
}) {
  const games = useLiveQuery(() => db.games.orderBy('date').reverse().limit(50).toArray(), []);
  const [openId, setOpenId] = useState<number | null>(null);
  const [source, setSource] = useState<Source>('lichess-user');
  const [input, setInput] = useState('');
  const [pgnColor, setPgnColor] = useState<Color>('w');
  const [found, setFound] = useState<ImportedGame[] | null>(null);
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  const cancelled = useRef(false);

  const review = async (game: ImportedGame, color: Color) => {
    setError('');
    setProgress({ done: 0, total: 1 });
    cancelled.current = false;
    try {
      const record = await runReview(game, color, settings, setProgress, () => cancelled.current);
      const id = await saveGame(record, settings.savePuzzles);
      setOpenId(id);
      setFound(null);
    } catch (e) {
      if ((e as Error).message !== 'cancelled') setError((e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  // "Review this whole game" from the Coach tab.
  useEffect(() => {
    if (!request) return;
    onRequestHandled();
    fetchLichessGame(request.lichessId)
      .then((game) => review(game, request.color))
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const search = async () => {
    setError('');
    setBusy(true);
    setFound(null);
    try {
      if (source === 'lichess-user') {
        setUsername(input.trim());
        setFound(await fetchLichessUserGames(input));
      } else if (source === 'chesscom-user') {
        setUsername(input.trim());
        setFound(await fetchChesscomUserGames(input));
      } else if (source === 'lichess-game') {
        const id = parseLichessId(input);
        if (!id) throw new Error("That doesn't look like a Lichess game link.");
        await review(await fetchLichessGame(id), pgnColor);
      } else {
        const pgn = input.trim();
        if (!pgn) throw new Error('Paste a PGN first.');
        await review(
          {
            id: `pgn:${hash(pgn)}`,
            site: 'pgn',
            pgn,
            white: header(pgn, 'White') ?? 'White',
            black: header(pgn, 'Black') ?? 'Black',
            date: Date.now(),
            url: null,
          },
          pgnColor,
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const open = games?.find((g) => g.id === openId);
  if (open) return <ReviewViewer game={open} onBack={() => setOpenId(null)} />;

  if (progress) {
    return (
      <section className="card">
        <h2>Reviewing…</h2>
        <div className="progress">
          <div className="progress-fill" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
        </div>
        <p className="muted small">
          Position {progress.done} of {progress.total}. About{' '}
          {Math.ceil(((progress.total - progress.done) * settings.reviewMovetimeMs) / 1000)} s left.
        </p>
        <button className="btn btn-quiet" onClick={() => (cancelled.current = true)}>
          Cancel
        </button>
      </section>
    );
  }

  const colorPicker = (
    <div className="segmented">
      <span className="muted small">I played</span>
      {(['w', 'b'] as const).map((c) => (
        <button key={c} className={pgnColor === c ? 'on' : ''} onClick={() => setPgnColor(c)}>
          {c === 'w' ? 'White' : 'Black'}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <section className="card">
        <h2>Review a game</h2>
        <select value={source} onChange={(e) => { setSource(e.target.value as Source); setFound(null); setInput(''); }}>
          <option value="lichess-user">My recent Lichess games</option>
          <option value="chesscom-user">My recent Chess.com games</option>
          <option value="lichess-game">A Lichess game link</option>
          <option value="pgn">Paste a PGN</option>
        </select>
        {source === 'pgn' ? (
          <textarea rows={5} value={input} onChange={(e) => setInput(e.target.value)} placeholder="[Event ...] 1. e4 e5 2. Nf3 ..." />
        ) : (
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && search()}
            placeholder={source === 'lichess-game' ? 'https://lichess.org/abcd1234' : 'Username'}
          />
        )}
        {(source === 'pgn' || source === 'lichess-game') && colorPicker}
        <button className="btn btn-primary" onClick={search} disabled={busy || !input.trim()}>
          {busy ? 'Loading…' : source.endsWith('user') ? 'Find games' : 'Review'}
        </button>
        {error && <p className="error">{error}</p>}
      </section>

      {found && (
        <section className="card">
          <h2>Pick a game</h2>
          {found.length === 0 && <p className="muted small">No games found.</p>}
          <ul className="gamelist">
            {found.map((g) => {
              const color: Color = g.black.toLowerCase() === username.toLowerCase() ? 'b' : 'w';
              return (
                <li key={g.id}>
                  <button className="gamelist-item" onClick={() => review(g, color)}>
                    <span>
                      {g.white} vs {g.black}
                    </span>
                    <span className="muted small">
                      {header(g.pgn, 'Result') ?? ''} · {new Date(g.date).toLocaleDateString()}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Your games</h2>
        {!games?.length && <p className="muted small">Games you review or play against bots show up here.</p>}
        <ul className="gamelist">
          {games?.map((g) => <SavedGameItem key={g.id} game={g} onOpen={() => setOpenId(g.id)} />)}
        </ul>
      </section>
    </>
  );
}

function SavedGameItem({ game, onOpen }: { game: GameRecord; onOpen: () => void }) {
  return (
    <li>
      <button className="gamelist-item" onClick={onOpen}>
        <span>
          {game.white} vs {game.black} <span className="muted small">{game.result}</span>
        </span>
        <span className="muted small">
          {game.accuracy !== null ? `${Math.round(game.accuracy)}% accuracy · ` : ''}
          {game.counts.blunder} blunders · {new Date(game.date).toLocaleDateString()}
          {game.source === 'live' ? ' · played here' : ''}
        </span>
      </button>
    </li>
  );
}

function hash(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
