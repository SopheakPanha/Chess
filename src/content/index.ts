import { detectSite } from '../shared/sites';
import type { ContentMessage } from '../shared/messages';
import { loadSettings, onSettingsChanged } from '../shared/settings';
import { Coach } from './coach';
import { chesscomReader } from './readers/chesscom';
import { lichessReader } from './readers/lichess';

// Entry point inside Lichess and Chess.com pages.

const site = detectSite(location.href);

if (site) {
  const reader = site === 'lichess' ? lichessReader : chesscomReader;
  const coach = new Coach(site, reader);

  loadSettings().then((settings) => coach.setSettings(settings));
  onSettingsChanged((settings) => coach.setSettings(settings));

  // Re-read the board shortly after the page changes (debounced, so a burst
  // of DOM updates during a piece animation becomes one read).
  let timer: number | undefined;
  const schedule = (delay = 120) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => coach.tick(), delay);
  };
  new MutationObserver(() => schedule()).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'style'],
  });
  // Safety net for changes the observer misses (URL changes, game end banners).
  setInterval(() => schedule(0), 1500);
  schedule(0);

  chrome.runtime.onMessage.addListener((message: ContentMessage, _sender, sendResponse) => {
    switch (message?.type) {
      case 'GET_STATE':
        sendResponse(coach.state());
        return false;
      case 'TOGGLE_OVERLAY':
        coach.toggleOverlay();
        sendResponse(coach.state());
        return false;
    }
    return false;
  });

  window.addEventListener('pagehide', () => coach.saveBeforeUnload());
  console.log('[Chess Coach] ready on', site);
}
