// The fair-play guard's rules: what the coach may do in each kind of page.

export type ContextKind = 'live' | 'finished' | 'bot' | 'analysis' | 'puzzle' | 'unknown';

export interface GameContext {
  kind: ContextKind;
  /** Short text for the status bar, e.g. "vs Bot" or "Live game". */
  label: string;
}

export interface Policy {
  /** Run the engine on the position at all. */
  analyze: boolean;
  /** Grade moves after they are played. */
  grade: boolean;
  /** Offer tiered hints. */
  hints: boolean;
  /** Show the eval bar and engine lines. */
  showEval: boolean;
  /** Which moves get graded: only the player at the bottom, or both sides. */
  gradeSides: 'mine' | 'both';
  /** Message shown in the panel explaining the current rules. */
  message: string;
}

const OFF = { analyze: false, grade: false, hints: false, showEval: false, gradeSides: 'mine' } as const;

/** Site puzzles with "Help on site puzzles" turned on: hints and grades, but no eval bar. */
export const PUZZLE_HELP: Policy = {
  analyze: true,
  grade: true,
  hints: true,
  showEval: false,
  gradeSides: 'mine',
  message: 'Puzzle: hints and move grades are on. No eval bar, so you still do the thinking.',
};

export function policyFor(kind: ContextKind, puzzleHelp: boolean): Policy {
  return kind === 'puzzle' && puzzleHelp ? PUZZLE_HELP : POLICIES[kind];
}

export const POLICIES: Record<ContextKind, Policy> = {
  live: {
    ...OFF,
    message: 'Live game against a person: the coach is off until the game ends.',
  },
  unknown: {
    ...OFF,
    message: 'Coach is off on this page. Open a bot game, an analysis board or a finished game.',
  },
  puzzle: {
    ...OFF,
    message: 'Coach is off on site puzzles. Turn on "Help on site puzzles" in settings to get hints here.',
  },
  bot: {
    analyze: true,
    grade: true,
    hints: true,
    showEval: true,
    gradeSides: 'mine',
    message: 'Game vs a bot: your moves are graded and hints are on.',
  },
  finished: {
    analyze: true,
    grade: true,
    hints: true,
    showEval: true,
    gradeSides: 'both',
    message: 'Game over: step through the moves here, or run a full review.',
  },
  analysis: {
    analyze: true,
    grade: true,
    hints: true,
    showEval: true,
    gradeSides: 'both',
    message: 'Analysis board: everything is on.',
  },
};
