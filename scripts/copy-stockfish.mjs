// Copies the Stockfish engine files from node_modules into public/stockfish,
// so Vite ships them with the extension. Runs automatically before dev/build.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const sourceDir = join('node_modules', 'stockfish', 'bin');
const targetDir = join('public', 'stockfish');

if (!existsSync(sourceDir)) {
  console.error('Stockfish not found. Run "npm install" first.');
  process.exit(1);
}

// The "lite single-threaded" build: ~1.8 MB, needs no special page headers.
const files = readdirSync(sourceDir).filter((name) => /-lite-single\.(js|wasm)$/.test(name));
if (files.length < 2) {
  console.error('Could not find the lite single-threaded Stockfish files in', sourceDir);
  process.exit(1);
}

mkdirSync(targetDir, { recursive: true });
for (const name of files) {
  // Fixed names so the code does not depend on the Stockfish version number.
  const target = name.endsWith('.wasm') ? 'stockfish.wasm' : 'stockfish.js';
  copyFileSync(join(sourceDir, name), join(targetDir, target));
}
console.log(`Copied Stockfish (${files.join(', ')}) to ${targetDir}`);
