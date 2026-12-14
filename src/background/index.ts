import type {
  AnalyzeRequest,
  AnalyzeResponse,
  BackgroundMessage,
  ContentMessage,
  EngineResponse,
  OffscreenMessage,
} from '../shared/messages';
import type { Analysis } from '../shared/types';
import { saveGame } from '../shared/db';
import { HELP_MODES, loadSettings, saveSettings } from '../shared/settings';

// Background service worker: the hub between all parts.
// - opens the side panel from the toolbar icon
// - runs engine requests through the offscreen Stockfish page (with a cache)
// - saves games and puzzles
// - forwards keyboard shortcuts to the active tab

function enableSidePanelOnClick() {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error('[Chess Coach] side panel setup failed', error));
}
chrome.runtime.onInstalled.addListener(enableSidePanelOnClick);
chrome.runtime.onStartup.addListener(enableSidePanelOnClick);

// ---------- offscreen engine page ----------

// Plain files in public/engine, copied as-is in both dev and production builds.
const OFFSCREEN_PATH = 'engine/offscreen.html';
let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreen() {
  const url = chrome.runtime.getURL(OFFSCREEN_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [url],
  });
  if (contexts.length > 0) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_PATH,
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification: 'Runs the Stockfish chess engine in a Web Worker.',
      })
      .finally(() => {
        creatingOffscreen = null;
      });
  }
  await creatingOffscreen;
}

// The engine page connects a long-lived port named "engine" as soon as it loads
// (and reconnects if this worker restarts). All engine traffic goes over it.
let enginePort: chrome.runtime.Port | null = null;
let portWaiters: (() => void)[] = [];
const pendingJobs = new Map<number, (response: EngineResponse) => void>();

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'engine') return;
  enginePort = port;
  port.onMessage.addListener((message: { jobId: number; response: EngineResponse }) => {
    pendingJobs.get(message.jobId)?.(message.response);
    pendingJobs.delete(message.jobId);
  });
  port.onDisconnect.addListener(() => {
    if (enginePort === port) enginePort = null;
    for (const resolve of pendingJobs.values()) resolve({ ok: false, error: 'Engine restarted' });
    pendingJobs.clear();
  });
  portWaiters.splice(0).forEach((wake) => wake());
});

async function getEnginePort(): Promise<chrome.runtime.Port | null> {
  if (enginePort) return enginePort;
  await ensureOffscreen();
  if (!enginePort) {
    await new Promise<void>((resolve) => {
      portWaiters.push(resolve);
      setTimeout(resolve, 10000);
    });
  }
  return enginePort;
}

async function sendToEngine(message: OffscreenMessage): Promise<EngineResponse | undefined> {
  const port = await getEnginePort();
  if (!port) return undefined;
  if (message.type === 'ENGINE_STOP') {
    port.postMessage(message);
    return undefined;
  }
  return new Promise((resolve) => {
    pendingJobs.set(message.jobId, resolve);
    port.postMessage(message);
  });
}

// ---------- engine requests ----------

const CACHE_LIMIT = 500;
const cache = new Map<string, Analysis>();
const liveJobs = new Map<number, number>(); // tabId -> running live job id
let nextJobId = 1;

function cacheKey(fen: string, multipv: number) {
  // Move counters don't change the analysis.
  return `${fen.split(' ').slice(0, 4).join(' ')}|${multipv}`;
}

async function analyze(request: AnalyzeRequest, tabId: number | undefined): Promise<AnalyzeResponse> {
  const key = cacheKey(request.fen, request.multipv);
  const cached = cache.get(key);
  if (cached && cached.movetimeMs >= request.movetimeMs) {
    return { ok: true, analysis: { ...cached, fen: request.fen } };
  }

  const jobId = nextJobId++;

  if (request.priority === 'live' && tabId !== undefined) {
    const previous = liveJobs.get(tabId);
    if (previous !== undefined) {
      sendToEngine({ target: 'offscreen', type: 'ENGINE_STOP', jobId: previous });
    }
    liveJobs.set(tabId, jobId);
  }

  const message: OffscreenMessage = {
    target: 'offscreen',
    type: 'ENGINE_ANALYZE',
    jobId,
    fen: request.fen,
    movetimeMs: request.movetimeMs,
    multipv: request.multipv,
  };
  const response = await sendToEngine(message);

  if (tabId !== undefined && liveJobs.get(tabId) === jobId) liveJobs.delete(tabId);
  if (!response) return { ok: false, error: 'Engine did not answer' };
  if (!response.ok) return response;
  if (response.cancelled) return { ok: false, error: 'cancelled' };

  cache.set(key, response.analysis);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return { ok: true, analysis: response.analysis };
}

chrome.runtime.onMessage.addListener((message: BackgroundMessage, sender, sendResponse) => {
  if (message?.target !== 'background') return false;

  if (message.type === 'ANALYZE') {
    analyze(message, sender.tab?.id)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message.type === 'SAVE_GAME') {
    loadSettings()
      .then((settings) => saveGame(message.game, settings.savePuzzles))
      .then((id) => sendResponse({ ok: true, id }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  return false;
});

// ---------- keyboard shortcuts ----------

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'cycle-help') {
    // Off -> Piece -> Move -> Off. The page and the panel pick up the change from settings.
    const settings = await loadSettings();
    const next = HELP_MODES[(HELP_MODES.indexOf(settings.helpMode) + 1) % HELP_MODES.length];
    await saveSettings({ ...settings, helpMode: next });
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return;
  const message: ContentMessage | null = command === 'toggle-overlay' ? { type: 'TOGGLE_OVERLAY' } : null;
  if (message) chrome.tabs.sendMessage(tab.id, message).catch(() => {});
});
