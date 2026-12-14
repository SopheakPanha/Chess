import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { db } from '../shared/db';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../shared/settings';
import '../sidepanel/styles.css';
import './options.css';

function Options() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  if (!settings) return null;

  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next).then(() => {
      setSaved(true);
      setTimeout(() => setSaved(false), 1200);
    });
  };
  const setThreshold = (key: keyof Settings['thresholds'], value: number) =>
    update({ thresholds: { ...settings.thresholds, [key]: value } });

  const exportData = async () => {
    const data = {
      exportedAt: new Date().toISOString(),
      settings,
      games: await db.games.toArray(),
      puzzles: await db.puzzles.toArray(),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `chess-coach-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetData = async () => {
    if (!window.confirm('Delete all saved games, puzzles and stats? This cannot be undone.')) return;
    await db.games.clear();
    await db.puzzles.clear();
    window.alert('All data deleted.');
  };

  return (
    <main className="options">
      <header className="panel-header">
        <h1>Chess Coach settings</h1>
        <span className={`saved ${saved ? 'saved-on' : ''}`}>Saved</span>
      </header>

      <section className="card">
        <h2>Engine</h2>
        <Field label="Thinking time per move (bot games, analysis)" hint="Longer is stronger but slower to grade.">
          <select value={settings.liveMovetimeMs} onChange={(e) => update({ liveMovetimeMs: Number(e.target.value) })}>
            {[300, 600, 1000, 2000].map((ms) => (
              <option key={ms} value={ms}>{ms / 1000} s</option>
            ))}
          </select>
        </Field>
        <Field label="Thinking time per position (game review)" hint="A 40-move game has about 80 positions.">
          <select value={settings.reviewMovetimeMs} onChange={(e) => update({ reviewMovetimeMs: Number(e.target.value) })}>
            {[200, 400, 800, 1500].map((ms) => (
              <option key={ms} value={ms}>{ms / 1000} s</option>
            ))}
          </select>
        </Field>
      </section>

      <section className="card">
        <h2>Grading</h2>
        <p className="muted small">How many win-% points a move may lose before it gets each grade.</p>
        {(['inaccuracy', 'mistake', 'blunder'] as const).map((key) => (
          <Field key={key} label={key[0].toUpperCase() + key.slice(1)} hint={`From ${settings.thresholds[key]}% lost`}>
            <input
              type="range"
              min={1}
              max={40}
              value={settings.thresholds[key]}
              onChange={(e) => setThreshold(key, Number(e.target.value))}
            />
          </Field>
        ))}
        <button className="btn btn-quiet" onClick={() => update({ thresholds: DEFAULT_SETTINGS.thresholds })}>
          Reset to defaults
        </button>
      </section>

      <section className="card">
        <h2>Board overlay</h2>
        <Toggle label="Draw grades, hints and arrows on the board" checked={settings.overlayEnabled} onChange={(v) => update({ overlayEnabled: v })} />
        <Toggle label="Show the engine's best move on analysis boards" checked={settings.analysisArrow} onChange={(v) => update({ analysisArrow: v })} />
      </section>

      <section className="card">
        <h2>Fair play</h2>
        <Toggle
          label="Help on site puzzles (hints and grades, no eval bar)"
          checked={settings.puzzleHelp}
          onChange={(v) => update({ puzzleHelp: v })}
        />
        <p className="muted small">Live games against people always stay off, no matter what.</p>
      </section>

      <section className="card">
        <h2>Data</h2>
        <Toggle label="Turn my mistakes into puzzles" checked={settings.savePuzzles} onChange={(v) => update({ savePuzzles: v })} />
        <div className="row">
          <button className="btn" onClick={exportData}>Export everything (JSON)</button>
          <button className="btn danger" onClick={resetData}>Delete all data</button>
        </div>
        <p className="muted small">Everything stays on this computer. Keyboard shortcuts can be changed at chrome://extensions/shortcuts.</p>
      </section>
    </main>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Options />
  </StrictMode>,
);
