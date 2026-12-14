import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

// The extension's manifest. CRXJS turns this into dist/manifest.json at build time.
export default defineManifest((env) => ({
  manifest_version: 3,
  name: 'Chess Coach',
  version: pkg.version,
  description: pkg.description,
  icons: {
    16: 'icons/icon16.png',
    32: 'icons/icon32.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
  action: {
    default_title: 'Open Chess Coach',
    default_icon: {
      16: 'icons/icon16.png',
      32: 'icons/icon32.png',
    },
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },
  options_page: 'src/options/index.html',
  content_scripts: [
    {
      matches: ['https://lichess.org/*', 'https://www.chess.com/*'],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
    },
  ],
  commands: {
    'cycle-help': {
      suggested_key: { default: 'Alt+H' },
      description: 'Switch help: Off, Piece, Move',
    },
    'toggle-overlay': {
      suggested_key: { default: 'Alt+O' },
      description: 'Show or hide the board overlay',
    },
    _execute_action: {
      suggested_key: { default: 'Alt+S' },
      description: 'Open the Chess Coach side panel',
    },
  },
  permissions: ['sidePanel', 'storage', 'offscreen'],
  // Lets the side panel import your games from the Lichess and Chess.com public APIs.
  host_permissions: ['https://lichess.org/*', 'https://api.chess.com/*'],
  content_security_policy: {
    // Stockfish is WebAssembly, which extension pages may only run with this flag.
    // With `npm run dev` the background script also loads from Vite's local server.
    extension_pages:
      env.command === 'serve'
        ? "script-src 'self' 'wasm-unsafe-eval' http://localhost:5173; object-src 'self'"
        : "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
  },
}));
