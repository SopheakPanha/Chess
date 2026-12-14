import { SITE_NAMES } from '../../shared/sites';
import type { CoachView } from '../useCoachState';

export default function StatusBar({ view }: { view: CoachView }) {
  if (view.kind === 'loading') {
    return <div className="status status-idle">Checking this tab…</div>;
  }

  if (view.kind === 'stale') {
    return (
      <div className="status status-idle">
        The extension was reloaded.
        <span className="hint">Close this panel (X at the top) and open it again from the toolbar icon.</span>
      </div>
    );
  }

  if (view.kind === 'not-chess') {
    return (
      <div className="status status-idle">
        Open a game on Lichess or Chess.com.
        <span className="hint">
          Already there? Press F5 on the chess tab. If you just rebuilt the extension, first click its reload
          icon at chrome://extensions.
        </span>
      </div>
    );
  }

  const { state } = view;
  const policy = state.policy;
  return (
    <div className={`status ${policy.analyze ? 'status-active' : 'status-off'}`}>
      <div className="status-row">
        <span className="dot" />
        <strong>{SITE_NAMES[state.site]}</strong>
        <span className="sep">·</span>
        <span>{state.context.label}</span>
        <span className={`pill ${policy.analyze ? 'pill-on' : 'pill-off'}`}>
          {policy.analyze ? 'Coach on' : 'Coach off'}
        </span>
      </div>
      <span className="hint">{state.boardFound ? policy.message : 'No board found on this page.'}</span>
    </div>
  );
}
