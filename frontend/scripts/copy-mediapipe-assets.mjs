// Copies MediaPipe's WebAssembly runtime from node_modules into public/mediapipe/wasm so the app serves it itself
// (no third-party CDN is needed at run time, which keeps the Content-Security-Policy strict).
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dest = join(root, 'public', 'mediapipe', 'wasm');

if (!existsSync(src)) {
  console.error('MediaPipe is not installed. Run "npm ci" first.');
  process.exit(1);
}
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log(`MediaPipe runtime copied: ${readdirSync(dest).join(', ')}`);
