import { useCallback, useEffect, useState } from 'react';
import type { CoachState, CoachStateMessage } from '../shared/messages';
import { activeTabId, sendToTab } from './api';

export type CoachView =
  | { kind: 'loading' }
  | { kind: 'not-chess' }
  /** The extension was reloaded while this panel stayed open. */
  | { kind: 'stale' }
  | { kind: 'ready'; state: CoachState };

/** Live view of the coach running in the active tab. */
export function useCoachState(): [CoachView, (state: CoachState | null) => void] {
  const [view, setView] = useState<CoachView>({ kind: 'loading' });

  const apply = useCallback((state: CoachState | null) => {
    setView(state ? { kind: 'ready', state } : { kind: 'not-chess' });
  }, []);

  const refresh = useCallback(async () => {
    // After an extension reload, an already-open panel loses its connection.
    if (!chrome.runtime?.id) {
      setView({ kind: 'stale' });
      return;
    }
    apply(await sendToTab({ type: 'GET_STATE' }));
  }, [apply]);

  useEffect(() => {
    refresh();
    const onActivated = () => refresh();
    const onUpdated = (_tabId: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (info.status === 'complete') refresh();
    };
    const onMessage = (message: CoachStateMessage, sender: chrome.runtime.MessageSender) => {
      if (message?.target !== 'panel' || message.type !== 'COACH_STATE') return;
      activeTabId().then((id) => {
        if (id !== null && sender.tab?.id === id) apply(message.state);
      });
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.runtime.onMessage.addListener(onMessage);
    // Keep checking, so the panel connects as soon as the page's script is ready.
    const poll = setInterval(refresh, 2000);
    return () => {
      clearInterval(poll);
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.runtime.onMessage.removeListener(onMessage);
    };
  }, [apply, refresh]);

  return [view, apply];
}
