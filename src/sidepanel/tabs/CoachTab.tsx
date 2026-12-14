import { useState } from 'react';
import { formatEval } from '../../shared/evaluation';
import { pvToSan } from '../../shared/chessUtil';
import { saveSettings, type HelpMode, type Settings } from '../../shared/settings';
import type { CoachState } from '../../shared/messages';
import { GRADE_LABEL } from '../../shared/types';
import { sendToTab } from '../api';
import EvalBar from '../components/EvalBar';
import GradeBadge from '../components/GradeBadge';
import MoveList from '../components/MoveList';
import type { CoachView } from '../useCoachState';

export default function CoachTab({
  view,
  onState,
  onReviewGame,
  settings,
}: {
  view: CoachView;
  settings: Settings;
  onState: (state: CoachState | null) => void;
  onReviewGame: (lichessId: string, color: 'w' | 'b') => void;
}) {
  const [selectedPly, setSelectedPly] = useState<number | null>(null);
  if (view.kind !== 'ready') return null;
  const { state } = view;
  const policy = state.policy;

  const setHelp = (helpMode: HelpMode) => saveSettings({ ...settings, helpMode });
  const toggleOverlay = async () => onState(await sendToTab({ type: 'TOGGLE_OVERLAY' }));

  const selected = state.moves.find((m) => m.ply === selectedPly)?.graded ?? null;
  const shown = selected ?? state.lastGraded;

  return (
    <>
      {state.reviewableGameId && (
        <button
          className="btn btn-primary"
          onClick={() => onReviewGame(state.reviewableGameId!, state.orientation === 'white' ? 'w' : 'b')}
        >
          Review this whole game
        </button>
      )}

      {policy.showEval && <EvalBar analysis={state.analysis} thinking={state.thinking} />}

      {policy.grade && (
        <section className="card">
          <h2>{selected ? `Move ${Math.ceil(selected.ply / 2)}` : 'Last move'}</h2>
          {shown ? (
            <>
              <div className="lastmove">
                <span className="lastmove-san">{shown.san}</span>
                <GradeBadge grade={shown.grade} label />
                {shown.missedWin && <span className="pill pill-warn">Missed win</span>}
              </div>
              <p className="explanation">{shown.explanation}</p>
              {shown.grade !== 'best' && <p className="muted small">Engine's choice: {shown.bestSan}</p>}
            </>
          ) : (
            <p className="muted small">
              {state.moves.length ? 'Grading…' : 'Make a move and it will be graded here.'}
            </p>
          )}
        </section>
      )}

      {policy.hints && (
        <section className="card">
          <div className="card-head">
            <h2>Help</h2>
            <span className="muted small">Alt+H switches</span>
          </div>
          <div className="help-switch" role="radiogroup" aria-label="Help">
            {HELP_OPTIONS.map((option) => (
              <button
                key={option.mode}
                role="radio"
                aria-checked={settings.helpMode === option.mode}
                className={settings.helpMode === option.mode ? 'on' : ''}
                onClick={() => setHelp(option.mode)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className={state.hint ? 'hint-text' : 'muted small'}>
            {state.hint?.text ?? HELP_OPTIONS.find((o) => o.mode === settings.helpMode)!.description}
          </p>
        </section>
      )}

      {state.context.kind === 'analysis' && state.analysis && state.analysis.lines.length > 0 && (
        <section className="card">
          <h2>Engine lines</h2>
          <ol className="lines">
            {state.analysis.lines.map((line) => (
              <li key={line.multipv}>
                <span className="line-eval">
                  {formatEval({ ...state.analysis!, lines: [line] })}
                </span>
                {pvToSan(state.analysis!.fen, line.pv, 8).join(' ')}
              </li>
            ))}
          </ol>
        </section>
      )}

      {policy.grade && (
        <section className="card">
          <div className="card-head">
            <h2>Moves</h2>
            <span className="muted small">{summary(state)}</span>
          </div>
          <MoveList moves={state.moves} selected={selectedPly} onSelect={(ply) => setSelectedPly(ply === selectedPly ? null : ply)} />
        </section>
      )}

      {policy.analyze && (
        <button className="btn btn-quiet" onClick={toggleOverlay}>
          {state.overlayOn ? 'Hide board overlay (Alt+O)' : 'Show board overlay (Alt+O)'}
        </button>
      )}
    </>
  );
}

const HELP_OPTIONS: { mode: HelpMode; label: string; description: string }[] = [
  { mode: 'off', label: 'Off', description: 'No help: you find the moves yourself.' },
  { mode: 'piece', label: 'Piece', description: 'On your turn, the piece to move is highlighted.' },
  { mode: 'move', label: 'Move', description: 'On your turn, the best move is shown as an arrow.' },
];

function summary(state: CoachState): string {
  const graded = state.moves.map((m) => m.graded).filter((g) => g !== null);
  if (graded.length === 0) return '';
  const bad = graded.filter((g) => g.grade === 'mistake' || g.grade === 'blunder').length;
  return `${graded.length} graded · ${bad} ${bad === 1 ? GRADE_LABEL.mistake.toLowerCase() : 'mistakes'}`;
}
