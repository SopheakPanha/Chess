import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, loadSettings, onSettingsChanged, type Settings } from '../shared/settings';
import StatusBar from './components/StatusBar';
import CoachTab from './tabs/CoachTab';
import PuzzlesTab from './tabs/PuzzlesTab';
import ReviewTab, { type ReviewRequest } from './tabs/ReviewTab';
import StatsTab from './tabs/StatsTab';
import { useCoachState } from './useCoachState';

type Tab = 'coach' | 'review' | 'puzzles' | 'stats';
const TABS: { id: Tab; label: string }[] = [
  { id: 'coach', label: 'Coach' },
  { id: 'review', label: 'Review' },
  { id: 'puzzles', label: 'Puzzles' },
  { id: 'stats', label: 'Stats' },
];

export default function App() {
  const [view, setState] = useCoachState();
  const [tab, setTab] = useState<Tab>('coach');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [reviewRequest, setReviewRequest] = useState<ReviewRequest | null>(null);

  useEffect(() => {
    loadSettings().then(setSettings);
    return onSettingsChanged(setSettings);
  }, []);

  return (
    <main className="panel">
      <header className="panel-header">
        <h1>Chess Coach</h1>
        <button className="icon-btn" title="Settings" onClick={() => chrome.runtime.openOptionsPage()}>
          ⚙
        </button>
      </header>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'tab tab-on' : 'tab'} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'coach' && (
        <>
          <StatusBar view={view} />
          <CoachTab
            view={view}
            settings={settings}
            onState={setState}
            onReviewGame={(lichessId, color) => {
              setReviewRequest({ lichessId, color });
              setTab('review');
            }}
          />
        </>
      )}
      {tab === 'review' && (
        <ReviewTab settings={settings} request={reviewRequest} onRequestHandled={() => setReviewRequest(null)} />
      )}
      {tab === 'puzzles' && <PuzzlesTab />}
      {tab === 'stats' && <StatsTab />}
    </main>
  );
}
