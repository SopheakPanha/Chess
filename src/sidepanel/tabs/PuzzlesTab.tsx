import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Chess } from 'chess.js';
import { db, recordPuzzleResult, type PuzzleRecord } from '../../shared/db';
import Board from '../components/Board';

type Status = 'solving' | 'solved' | 'missed';

/** Your own mistakes, served back as puzzles with spaced repetition. */
export default function PuzzlesTab() {
  const total = useLiveQuery(() => db.puzzles.count(), []) ?? 0;
  const dueCount = useLiveQuery(() => db.puzzles.where('due').belowOrEqual(Date.now()).count(), []) ?? 0;
  const [puzzle, setPuzzle] = useState<PuzzleRecord | null>(null);
  const [fen, setFen] = useState('');
  const [status, setStatus] = useState<Status>('solving');
  const [tries, setTries] = useState(0);
  const [practiceAll, setPracticeAll] = useState(false);

  const loadNext = async (skipId?: number) => {
    const now = Date.now();
    let next = await db.puzzles.where('due').belowOrEqual(now).filter((p) => p.id !== skipId).first();
    if (!next && practiceAll) {
      const all = await db.puzzles.filter((p) => p.id !== skipId).toArray();
      next = all[Math.floor(Math.random() * all.length)];
    }
    setPuzzle(next ?? null);
    setFen(next?.fen ?? '');
    setStatus('solving');
    setTries(0);
  };

  useEffect(() => {
    loadNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [practiceAll]);

  if (!puzzle) {
    return (
      <section className="card">
        <h2>Puzzles from your mistakes</h2>
        {total === 0 ? (
          <p className="muted small">
            No puzzles yet. Every mistake or blunder in a reviewed game or a bot game becomes a puzzle here.
          </p>
        ) : (
          <>
            <p className="muted small">
              Nothing due right now. You have {total} puzzle{total === 1 ? '' : 's'}; they come back on a schedule.
            </p>
            <button className="btn" onClick={() => setPracticeAll(true)}>
              Practice anyway
            </button>
          </>
        )}
      </section>
    );
  }

  const toMove = new Chess(puzzle.fen).turn();

  const onMove = (from: string, to: string): boolean => {
    if (status !== 'solving') return false;
    const chess = new Chess(fen);
    let move;
    try {
      move = chess.move({ from, to, promotion: 'q' });
    } catch {
      return false;
    }
    const uci = from + to + (move.promotion ?? '');
    const correct = uci === puzzle.solutionUci || (uci.slice(0, 4) === puzzle.solutionUci.slice(0, 4));
    if (correct || chess.isCheckmate()) {
      setFen(chess.fen());
      setStatus('solved');
      recordPuzzleResult(puzzle, tries === 0);
      return true;
    }
    setTries((t) => t + 1);
    if (tries + 1 >= 2) {
      setStatus('missed');
      recordPuzzleResult(puzzle, false);
    }
    return false;
  };

  const showSolution = status === 'missed';
  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>{toMove === 'w' ? 'White' : 'Black'} to move</h2>
          <span className="muted small">{dueCount} due · {total} total</span>
        </div>
        <p className="muted small">
          {status === 'solving' &&
            (tries === 0 ? `In your game you played ${puzzle.playedSan}. Find the better move.` : 'Not that one. One more try.')}
          {status === 'solved' && (tries === 0 ? 'Correct! ' : 'Got it on the second try. ')}
          {status === 'missed' && `The answer was ${puzzle.solutionSan}. `}
        </p>
        {status !== 'solving' && <p className="explanation">{puzzle.explanation}</p>}
      </section>

      <Board
        id="puzzle-board"
        fen={fen}
        orientation={toMove === 'w' ? 'white' : 'black'}
        onMove={status === 'solving' ? onMove : undefined}
        arrows={
          showSolution
            ? [{ from: puzzle.solutionUci.slice(0, 2), to: puzzle.solutionUci.slice(2, 4), color: 'rgba(95,184,90,0.85)' }]
            : []
        }
      />

      <div className="nav-buttons">
        {status === 'solving' ? (
          <button
            className="btn btn-quiet"
            onClick={() => {
              setStatus('missed');
              recordPuzzleResult(puzzle, false);
            }}
          >
            Show answer
          </button>
        ) : (
          <button className="btn btn-primary" onClick={() => loadNext(puzzle.id)}>
            Next puzzle
          </button>
        )}
      </div>
    </>
  );
}
