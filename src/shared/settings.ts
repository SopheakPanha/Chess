// User settings, stored in chrome.storage.sync so they follow the Chrome profile.

export interface Settings {
  /** Engine time per position during bot games and analysis. */
  liveMovetimeMs: number;
  /** Engine time per position when reviewing a whole game. */
  reviewMovetimeMs: number;
  /** Win-% loss at which a move becomes an inaccuracy / mistake / blunder. */
  thresholds: { good: number; inaccuracy: number; mistake: number; blunder: number };
  overlayEnabled: boolean;
  /** Show the engine's best-move arrow on analysis boards (never in games). */
  analysisArrow: boolean;
  /** Turn your mistakes into puzzles automatically. */
  savePuzzles: boolean;
  /** Hints and grades on the sites' own puzzles (they offer hints themselves). */
  puzzleHelp: boolean;
  /** Help shown automatically on each of your turns: nothing, the piece to move, or the move. */
  helpMode: HelpMode;
}

export type HelpMode = 'off' | 'piece' | 'move';
export const HELP_MODES: HelpMode[] = ['off', 'piece', 'move'];

export const DEFAULT_SETTINGS: Settings = {
  liveMovetimeMs: 600,
  reviewMovetimeMs: 400,
  thresholds: { good: 3, inaccuracy: 3, mistake: 8, blunder: 20 },
  overlayEnabled: true,
  analysisArrow: true,
  savePuzzles: true,
  puzzleHelp: true,
  helpMode: 'off',
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get('settings');
  return mergeSettings(stored.settings as Partial<Settings> | undefined);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.sync.set({ settings });
}

export function onSettingsChanged(callback: (settings: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'sync' && changes.settings) {
      callback(mergeSettings(changes.settings.newValue as Partial<Settings> | undefined));
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

function mergeSettings(partial: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    thresholds: { ...DEFAULT_SETTINGS.thresholds, ...partial?.thresholds },
  };
}
