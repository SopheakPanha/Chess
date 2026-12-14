import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.config.ts';

export default defineConfig({
  plugins: [react(), crx({ manifest })],
  server: {
    // Always use port 5173 (the extension's dev build expects it). If it's taken,
    // fail loudly instead of quietly moving to another port.
    port: 5173,
    strictPort: true,
    // Lets the extension reload itself while `npm run dev` is running.
    cors: { origin: [/chrome-extension:\/\//] },
  },
});
