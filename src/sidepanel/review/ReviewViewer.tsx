import { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import type { GameRecord } from '../../shared/db';
import { GRADE_COLOR, GRADE_LABEL, type Grade } from '../../shared/types';
import Board from '../components/Board';
import GradeBadge from '../components/GradeBadge';
import MoveList from '../components/MoveList';
import { sideAccuracy } from './runReview';

const GRADES: Grade[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

export default function ReviewViewer({ game, onBack }: { game: GameRecord; onBack: () => void }) {
  // Positions after each ply, rebuilt from the PGN.
  const { fens, sans } = useMemo(() => {
    const chess = new Chess();
    chess.loadPgn(game.pgn);
    const history = chess.history({ verbose: true });
    return {
      fens: [history[0]?.before ?? chess.fen(), ...history.map((m) => m.after)],
      sans: history.map((m) => ({ san: m.san, color: m.color })),
    };
  }, [game.pgn]);

  const [ply, setPly] = useState(0);
  // Show the position before the selected move, with the engine's better move.
  const [showBetter, setShowBetter] = useState(false);
  useEffect(() => setShowBetter(false), [ply]);
  const byPly = useMemo(() => new Map(game.moves.map((m) => [m.ply, m])), [game.moves]);
  const current = ply > 0 ? byPly.get(ply) ?? null : null;
  const keyMistakes = game.moves.filter(
    (m) => m.color === game.userColor && (m.grade === 'mistake' || m.grade === 'blunder'),
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setPly((p) => Math.min(p + 1, fens.length - 1));
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(p - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fens.length]);

  const better = showBetter && current && current.grade !== 'best';
  const arrows = better
    ? [
        { from: current.uci.slice(0, 2), to: current.uci.slice(2, 4), color: `${GRADE_COLOR[current.grade]}cc` },
        { from: current.bestUci.slice(0, 2), to: current.bestUci.slice(2, 4), color: 'rgba(95,184,90,0.9)' },
      ]
    : [];
  const highlights: Record<string, string> =
    current && !better
      ? {
          [current.uci.slice(0, 2)]: `${GRADE_COLOR[current.grade]}55`,
          [current.uci.slice(2, 4)]: `${GRADE_COLOR[current.grade]}99`,
        }
      : {};

  const white = sideAccuracy(game.moves, 'w');
  const black = sideAccuracy(game.moves, 'b');

  return (
    <>
      <button className="btn btn-quiet" onClick={onBack}>
        ← All games
      </button>

      <section className="card">
        <h2>
          {game.white} vs {game.black} <span className="muted small">{game.result}</span>
        </h2>
        <div className="accuracy-row">
          <Accuracy label={`White${game.userColor === 'w' ? ' (you)' : ''}`} value={white} />
          <Accuracy label={`Black${game.userColor === 'b' ? ' (you)' : ''}`} value={black} />
        </div>
        <div className="grade-counts">
          {GRADES.map((g) => (
            <span key={g} className="grade-count">
              <GradeBadge grade={g} /> {game.counts[g]} {GRADE_LABEL[g].toLowerCase()}
            </span>
          ))}
        </div>
      </section>

      <Board
        id="review-board"
        fen={better ? fens[ply - 1] : fens[ply]}
        orientation={game.userColor === 'w' ? 'white' : 'black'}
        arrows={arrows}
        highlights={highlights}
      />

      <div className="nav-buttons">
        <button className="btn" onClick={() => setPly(0)}>⏮</button>
        <button className="btn" onClick={() => setPly((p) => Math.max(p - 1, 0))}>◀</button>
        <button className="btn" onClick={() => setPly((p) => Math.min(p + 1, fens.length - 1))}>▶</button>
        <button className="btn" onClick={() => setPly(fens.length - 1)}>⏭</button>
      </div>

      <section className="card">
        {current ? (
          <>
            <div className="lastmove">
              <span className="lastmove-san">
                {Math.ceil(current.ply / 2)}
                {current.color === 'w' ? '.' : '...'} {current.san}
              </span>
              <GradeBadge grade={current.grade} label />
              {current.missedWin && <span className="pill pill-warn">Missed win</span>}
            </div>
            <p className="explanation">{current.explanation}</p>
            {current.grade !== 'best' && (
              <button className="btn" onClick={() => setShowBetter((v) => !v)}>
                {showBetter ? 'Back to the game' : `Show the better move (${current.bestSan})`}
              </button>
            )}
            {better && (
              <p className="muted small">Green: {current.bestSan}. Colored: what was played, {current.san}.</p>
            )}
          </>
        ) : (
          <p className="muted small">
            {ply === 0 ? 'Start position. Use ▶ or the arrow keys to step through.' : 'No grade for this move.'}
          </p>
        )}
      </section>

      {keyMistakes.length > 0 && (
        <section className="card">
          <h2>Your key mistakes</h2>
          <ul className="gamelist">
            {keyMistakes.map((m) => (
              <li key={m.ply}>
                <button className="gamelist-item" onClick={() => setPly(m.ply)}>
                  <span>
                    {Math.ceil(m.ply / 2)}
                    {m.color === 'w' ? '.' : '...'} {m.san} <GradeBadge grade={m.grade} />
                  </span>
                  <span className="muted small">Better: {m.bestSan}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Moves</h2>
        <MoveList
          moves={sans.map((s, i) => ({ ply: i + 1, san: s.san, color: s.color, graded: byPly.get(i + 1) ?? null }))}
          selected={ply}
          onSelect={setPly}
        />
      </section>
    </>
  );
}

function Accuracy({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="accuracy">
      <span className="accuracy-value">{value === null ? '–' : `${Math.round(value)}%`}</span>
      <span className="muted small">{label}</span>
    </div>
  );
}
