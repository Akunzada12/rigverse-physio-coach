// Downloads the MediaPipe Pose Landmarker models into public/models so the app can run without contacting Google.
// This step is optional and never fails the build: if a download is not possible (offline build, blocked network),
// the app falls back at run time to loading the same files from Google's model storage (allowed by the CSP).
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dest = join(root, 'public', 'models');
const VARIANTS = (process.env.POSE_MODELS || 'lite,full').split(',').map((s) => s.trim()).filter(Boolean);
const url = (v) => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${v}/float16/latest/pose_landmarker_${v}.task`;
const MIN_BYTES = 1_000_000; // a real model is several MB; anything smaller is an error page

mkdirSync(dest, { recursive: true });
let fetched = 0;
let failed = 0;
for (const v of VARIANTS) {
  const file = join(dest, `pose_landmarker_${v}.task`);
  if (existsSync(file) && statSync(file).size > MIN_BYTES) {
    console.log(`model ${v}: already present`);
    continue;
  }
  let ok = false;
  for (let attempt = 1; attempt <= 2 && !ok; attempt++) {
    try {
      const res = await fetch(url(v), { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < MIN_BYTES) throw new Error(`unexpectedly small (${buf.length} bytes)`);
      writeFileSync(file, buf);
      console.log(`model ${v}: downloaded (${(buf.length / 1e6).toFixed(1)} MB)`);
      ok = true;
      fetched += 1;
    } catch (e) {
      console.warn(`model ${v}: attempt ${attempt} failed: ${e.message}`);
    }
  }
  if (!ok) failed += 1;
}
if (failed) {
  console.warn(`\n${failed} model(s) could not be downloaded. The build continues; the app will load the model from Google's storage at run time.`);
  console.warn('To bundle it instead, download the .task files (see documentation/DEPLOYMENT.md) into frontend/public/models/ and rebuild.');
}
console.log(`models: ${fetched} downloaded, ${failed} failed`);
