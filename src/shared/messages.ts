import type { Site } from './sites';
import type { GameContext, Policy } from './context';
import type { Analysis, GradedMove } from './types';
import type { NewGame } from './db';
import type { HintKind } from './hints';

// Every message passed between parts of the extension is typed here.
// `target` says who should handle it, because chrome.runtime.sendMessage
// reaches every extension page at once (background, offscreen, side panel).

// ---------- to the background worker ----------

export interface AnalyzeRequest {
  target: 'background';
  type: 'ANALYZE';
  fen: string;
  movetimeMs: number;
  multipv: number;
  /** "live" requests from the same tab cancel each other; "review" requests queue. */
  priority: 'live' | 'review';
}

export interface SaveGameRequest {
  target: 'background';
  type: 'SAVE_GAME';
  game: NewGame;
}

export type BackgroundMessage = AnalyzeRequest | SaveGameRequest;

export type AnalyzeResponse = { ok: true; analysis: Analysis } | { ok: false; error: string };

// ---------- background <-> offscreen engine page (over the "engine" port) ----------

export interface EngineAnalyzeMessage {
  target: 'offscreen';
  type: 'ENGINE_ANALYZE';
  jobId: number;
  fen: string;
  movetimeMs: number;
  multipv: number;
}

export interface EngineStopMessage {
  target: 'offscreen';
  type: 'ENGINE_STOP';
  jobId: number;
}

export type OffscreenMessage = EngineAnalyzeMessage | EngineStopMessage;

export type EngineResponse =
  | { ok: true; analysis: Analysis; cancelled: boolean }
  | { ok: false; error: string };

// ---------- to the content script in a tab ----------

export type ContentMessage =
  | { type: 'GET_STATE' }
  | { type: 'TOGGLE_OVERLAY' };

// ---------- content script -> side panel ----------

export interface CoachState {
  site: Site;
  path: string;
  context: GameContext;
  /** What the fair-play guard allows on this page right now. */
  policy: Policy;
  boardFound: boolean;
  fen: string | null;
  orientation: 'white' | 'black';
  /** Latest engine analysis of the current position (only where allowed). */
  analysis: Analysis | null;
  thinking: boolean;
  moves: { ply: number; san: string; color: 'w' | 'b'; graded: GradedMove | null }[];
  lastGraded: GradedMove | null;
  /** The hint shown for the current position, or a short notice (kind null). */
  hint: { kind: HintKind | null; text: string } | null;
  hintsUsed: number;
  overlayOn: boolean;
  /** Lichess game id when the page is a finished game, for one-click review. */
  reviewableGameId: string | null;
}

export interface CoachStateMessage {
  target: 'panel';
  type: 'COACH_STATE';
  state: CoachState;
}
