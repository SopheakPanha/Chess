import { Chess } from 'chess.js';
import { policyFor, type GameContext, type Policy } from '../shared/context';
import { countGrades, type NewGame } from '../shared/db';
import { gameAccuracy, gradeMove } from '../shared/evaluation';
import { uciToSan } from '../shared/chessUtil';
import { hintFor, type HintKind } from '../shared/hints';
import type {
  AnalyzeRequest,
  AnalyzeResponse,
  CoachState,
  CoachStateMessage,
  SaveGameRequest,
} from '../shared/messages';
import { explainMove } from '../shared/patterns';
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings';
import type { Site } from '../shared/sites';
import { GameTracker, type TrackedMove } from '../shared/tracker';
import type { Analysis, GradedMove } from '../shared/types';
import { BoardOverlay } from './overlay';
import type { BoardReader } from './readers/types';

const fenKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const moveKey = (m: { fenBefore: string; uci: string }) => `${fenKey(m.fenBefore)}|${m.uci}`;

/**
 * Runs inside the chess page: reads the board, asks the engine about each
 * position (only where the fair-play guard allows it), grades moves, gives
 * hints and draws on the board.
 */
export class Coach {
  private tracker = new GameTracker();
  private overlay = new BoardOverlay();
  private settings: Settings = DEFAULT_SETTINGS;
  private context: GameContext = { kind: 'unknown', label: '' };
  private board: HTMLElement | null = null;
  private orientation: 'white' | 'black' = 'white';

  private analyses = new Map<string, Analysis>();
  private pending = new Map<string, Promise<Analysis | null>>();
  private grades = new Map<string, GradedMove>();
  private gradeQueue: TrackedMove[] = [];
  private grading = false;

  private hint: { kind: HintKind | null; text: string; square?: string; arrow?: { from: string; to: string } } | null = null;
  private hintFen = '';
  private hintsUsed = 0;
  private lastGraded: GradedMove | null = null;
  private thinking = false;
  private overlayOn = true;
  private path = location.pathname;
  private savedGameKey: string | null = null;
  private sessionStart = Date.now();

  constructor(
    private site: Site,
    private reader: BoardReader,
  ) {}

  get policy(): Policy {
    return policyFor(this.context.kind, this.settings.puzzleHelp);
  }

  private get userColor(): 'w' | 'b' {
    return this.orientation === 'white' ? 'w' : 'b';
  }

  setSettings(settings: Settings) {
    const policyChanged = settings.puzzleHelp !== this.settings.puzzleHelp;
    const helpChanged = settings.helpMode !== this.settings.helpMode;
    this.settings = settings;
    if (policyChanged) this.analyzeCurrent();
    if (policyChanged || helpChanged) {
      this.refreshHint();
      this.broadcast();
    }
    this.overlayOn = settings.overlayEnabled;
    this.overlay.setVisible(this.overlayOn);
    this.redraw();
  }

  toggleOverlay() {
    this.overlayOn = !this.overlayOn;
    this.overlay.setVisible(this.overlayOn);
    this.broadcast();
  }

  /** Called whenever the page changes. Cheap when nothing moved. */
  tick() {
    if (location.pathname !== this.path) this.onNavigate();

    const previousKind = this.context.kind;
    this.context = this.reader.readContext();
    if (previousKind === 'bot' && this.context.kind === 'finished') this.saveSession('game over');
    if (!this.policy.analyze) this.clearCoaching();

    const board = this.reader.findBoard();
    if (!board) {
      if (this.board) {
        this.board = null;
        this.overlay.setBoard(null, this.orientation);
        this.broadcast();
      }
      return;
    }

    const snapshot = this.reader.readSnapshot(board);
    if (!snapshot) return; // pieces still moving; the next mutation will call us again

    if (board !== this.board || snapshot.orientation !== this.orientation) {
      this.board = board;
      this.orientation = snapshot.orientation;
      this.overlay.setBoard(board, this.orientation);
    }

    const event = this.tracker.update(snapshot);
    if (event.kind === 'same') {
      if (previousKind !== this.context.kind) {
        this.analyzeCurrent();
        this.refreshHint();
        this.redraw();
        this.broadcast();
      }
      return;
    }

    this.hint = null;
    if (event.kind === 'moves' && this.policy.grade) {
      for (const move of event.moves) {
        if (this.policy.gradeSides === 'both' || move.color === this.userColor) {
          this.gradeQueue.push(move);
        }
      }
    }
    if (event.kind === 'reset') this.lastGraded = null;

    this.analyzeCurrent();
    this.refreshHint();
    this.processGrades();
    if (this.tracker.isGameOver() && this.context.kind === 'bot') this.saveSession('game over');
    this.redraw();
    this.broadcast();
  }

  // ---------- engine ----------

  private analyzeCurrent() {
    if (!this.policy.analyze) return;
    const fen = this.tracker.fen;
    if (this.tracker.isGameOver()) return;
    if (this.analyses.has(fenKey(fen))) return;
    this.thinking = true;
    this.getAnalysis(fen, 'live').then(() => {
      if (fenKey(this.tracker.fen) === fenKey(fen)) {
        this.thinking = false;
        this.refreshHint();
        this.redraw();
        this.broadcast();
      }
    });
  }

  private getAnalysis(fen: string, priority: 'live' | 'review'): Promise<Analysis | null> {
    const key = fenKey(fen);
    const cached = this.analyses.get(key);
    if (cached) return Promise.resolve(cached);
    const inFlight = this.pending.get(key);
    if (inFlight) return inFlight;

    const request: AnalyzeRequest = {
      target: 'background',
      type: 'ANALYZE',
      fen,
      movetimeMs: this.settings.liveMovetimeMs,
      multipv: 3,
      priority,
    };
    const promise = (chrome.runtime.sendMessage(request) as Promise<AnalyzeResponse>)
      .then((response) => {
        this.pending.delete(key);
        if (response?.ok) {
          this.analyses.set(key, response.analysis);
          return response.analysis;
        }
        // A live search gets cancelled when the position moves on; retry in the queue.
        if (response?.error === 'cancelled' && priority === 'live') {
          return this.needed(fen) ? this.getAnalysis(fen, 'review') : null;
        }
        return null;
      })
      .catch(() => {
        this.pending.delete(key);
        return null;
      });
    this.pending.set(key, promise);
    return promise;
  }

  /** Is this position still needed for grading or display? */
  private needed(fen: string) {
    const key = fenKey(fen);
    return (
      fenKey(this.tracker.fen) === key ||
      this.gradeQueue.some((m) => fenKey(m.fenBefore) === key || fenKey(m.fenAfter) === key)
    );
  }

  // ---------- grading ----------

  private async processGrades() {
    if (this.grading) return;
    this.grading = true;
    try {
      while (this.gradeQueue.length > 0) {
        const move = this.gradeQueue[0];
        if (!this.grades.has(moveKey(move))) {
          const graded = await this.gradeOne(move);
          if (graded) {
            this.grades.set(moveKey(move), graded);
            this.lastGraded = graded;
            this.redraw();
            this.broadcast();
          }
        }
        this.gradeQueue.shift();
      }
    } finally {
      this.grading = false;
    }
  }

  private async gradeOne(move: TrackedMove): Promise<GradedMove | null> {
    const before = await this.getAnalysis(move.fenBefore, 'review');
    if (!before) return null;

    const afterGame = new Chess(move.fenAfter);
    const terminal = afterGame.isCheckmate() ? 'checkmate' : afterGame.isDraw() || afterGame.isStalemate() ? 'draw' : null;
    const playedInLines = before.lines.some((l) => l.pv[0] === move.uci);
    const after = terminal || playedInLines ? null : await this.getAnalysis(move.fenAfter, 'review');

    const result = gradeMove({
      before,
      after,
      playedUci: move.uci,
      terminal,
      thresholds: this.settings.thresholds,
    });
    if (!result) return null;

    const isBad = result.grade !== 'best' && result.grade !== 'good';
    const explanation = explainMove({
      fenBefore: move.fenBefore,
      playedUci: move.uci,
      grade: result.grade,
      before,
      // The opponent's best reply explains bad moves ("it allows ...").
      after: after ?? (isBad && !terminal ? await this.getAnalysis(move.fenAfter, 'review') : null),
      missedWin: result.missedWin,
    });

    return {
      ply: move.ply,
      color: move.color,
      fenBefore: move.fenBefore,
      uci: move.uci,
      san: move.san,
      bestUci: result.bestUci,
      bestSan: uciToSan(move.fenBefore, result.bestUci),
      grade: result.grade,
      winLoss: result.winLoss,
      winAfter: result.winAfter,
      missedWin: result.missedWin,
      explanation: explanation.text,
      tags: explanation.tags,
    };
  }

  // ---------- help ----------

  /**
   * Shows the help the player picked (piece or move) for the current position,
   * on their own turns. Called whenever the position, analysis or help mode changes.
   */
  private refreshHint() {
    const mode = this.settings.helpMode;
    const fen = this.tracker.fen;
    const myTurnOnly = this.context.kind === 'bot' || this.context.kind === 'puzzle';
    if (
      mode === 'off' ||
      !this.policy.hints ||
      this.tracker.isGameOver() ||
      (myTurnOnly && this.tracker.turn !== this.userColor)
    ) {
      this.hint = null;
      return;
    }
    const analysis = this.analyses.get(fenKey(fen));
    if (!analysis) {
      this.hint = { kind: null, text: 'Thinking…' };
      return;
    }
    const hint = hintFor(mode, analysis);
    this.hint = hint;
    if (hint && this.hintFen !== fenKey(fen)) {
      this.hintFen = fenKey(fen);
      this.hintsUsed++; // counted once per position
    }
  }

  // ---------- saving ----------

  private saveSession(reason: string) {
    const moves = this.tracker.moves
      .map((m) => this.grades.get(moveKey(m)))
      .filter((g): g is GradedMove => !!g);
    const mine = moves.filter((m) => m.color === this.userColor);
    if (mine.length < 3) return;

    const gameKey = `${this.site}:${this.reader.gameId() ?? location.pathname}:${this.sessionStart}`;
    if (this.savedGameKey === gameKey) return;
    this.savedGameKey = gameKey;

    const chess = new Chess(this.tracker.startFen);
    for (const m of this.tracker.moves) chess.move(m.san);
    let result = '*';
    if (chess.isCheckmate()) result = chess.turn() === 'w' ? '0-1' : '1-0';
    else if (chess.isDraw()) result = '1/2-1/2';

    const game: NewGame = {
      source: 'live',
      site: this.site,
      externalId: gameKey,
      url: location.href,
      date: Date.now(),
      userColor: this.userColor,
      white: this.userColor === 'w' ? 'You' : 'Bot',
      black: this.userColor === 'b' ? 'You' : 'Bot',
      result,
      pgn: this.tracker.pgn(),
      accuracy: gameAccuracy(mine.map((m) => m.winLoss)),
      counts: countGrades(moves, this.userColor),
      hintsUsed: this.hintsUsed,
      moves,
    };
    const message: SaveGameRequest = { target: 'background', type: 'SAVE_GAME', game };
    chrome.runtime.sendMessage(message).catch(() => {});
    console.log(`[Chess Coach] saved game (${reason})`);
  }

  private onNavigate() {
    if (this.context.kind === 'bot') this.saveSession('left page');
    this.path = location.pathname;
    this.sessionStart = Date.now();
    this.hintsUsed = 0;
    this.lastGraded = null;
    this.gradeQueue = [];
    this.hint = null;
  }

  saveBeforeUnload() {
    if (this.context.kind === 'bot') this.saveSession('page closed');
  }

  private clearCoaching() {
    this.gradeQueue = [];
    this.hint = null;
    this.lastGraded = null;
    this.thinking = false;
  }

  // ---------- output ----------

  private redraw() {
    if (!this.policy.analyze) {
      this.overlay.draw({});
      return;
    }
    const arrows: { from: string; to: string; color: string }[] = [];
    if (this.hint?.arrow) {
      arrows.push({ from: this.hint.arrow.from, to: this.hint.arrow.to, color: '#3d8bfd' });
    } else if (this.context.kind === 'analysis' && this.settings.analysisArrow) {
      const best = this.analyses.get(fenKey(this.tracker.fen))?.lines[0]?.pv[0];
      if (best) arrows.push({ from: best.slice(0, 2), to: best.slice(2, 4), color: '#5fb85a' });
    }

    const last = this.tracker.moves.at(-1);
    const lastGrade = last ? this.grades.get(moveKey(last)) : undefined;
    this.overlay.draw({
      badge: last && lastGrade ? { square: last.uci.slice(2, 4), grade: lastGrade.grade } : null,
      highlight: this.hint?.square ?? null,
      arrows,
    });
  }

  state(): CoachState {
    const policy = this.policy;
    const analysis = policy.showEval ? this.analyses.get(fenKey(this.tracker.fen)) ?? null : null;
    return {
      site: this.site,
      path: location.pathname,
      context: this.context,
      policy,
      boardFound: this.board !== null,
      fen: this.board ? this.tracker.fen : null,
      orientation: this.orientation,
      analysis,
      thinking: policy.analyze && this.thinking,
      moves: this.tracker.moves.map((m) => ({
        ply: m.ply,
        san: m.san,
        color: m.color,
        graded: policy.grade ? this.grades.get(moveKey(m)) ?? null : null,
      })),
      lastGraded: policy.grade ? this.lastGraded : null,
      hint: policy.hints && this.hint ? { kind: this.hint.kind, text: this.hint.text } : null,
      hintsUsed: this.hintsUsed,
      overlayOn: this.overlayOn,
      reviewableGameId: this.context.kind === 'finished' ? this.reader.gameId() : null,
    };
  }

  broadcast() {
    const message: CoachStateMessage = { target: 'panel', type: 'COACH_STATE', state: this.state() };
    chrome.runtime.sendMessage(message).catch(() => {});
  }
}
