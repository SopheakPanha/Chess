import { formatEval, whiteCp, winPercent } from '../../shared/evaluation';
import type { Analysis } from '../../shared/types';

/** Horizontal bar: the white part grows as White's winning chances grow. */
export default function EvalBar({ analysis, thinking }: { analysis: Analysis | null; thinking: boolean }) {
  const cp = analysis ? whiteCp(analysis) : null;
  const white = cp === null ? 50 : winPercent(cp);
  return (
    <div className="evalbar" title="Evaluation from White's point of view">
      <div className="evalbar-track">
        <div className="evalbar-white" style={{ width: `${white}%` }} />
      </div>
      <span className="evalbar-text">
        {analysis ? formatEval(analysis) : '–'}
        {analysis && <span className="muted"> · depth {analysis.depth}</span>}
        {thinking && <span className="muted"> · thinking…</span>}
      </span>
    </div>
  );
}
