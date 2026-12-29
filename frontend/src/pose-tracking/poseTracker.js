// MediaPipe Pose Landmarker running in the browser (WebAssembly, optionally GPU). Returns "world" landmarks in metres,
// which are what the evaluation uses (angles are far less sensitive to camera distance than pixel coordinates).
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/?$/, '/');
const REMOTE = (v) => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${v}/float16/latest/pose_landmarker_${v}.task`;

export const MODEL_VARIANTS = ['lite', 'full'];

export class PoseTracker {
  constructor(landmarker, info) {
    this.landmarker = landmarker;
    this.info = info; // {variant, source: 'local' | 'remote', delegate}
    this.lastTs = 0;
  }

  /** Loads the model from this app first (shipped at build time) and only falls back to Google's CDN if it is missing. */
  static async create({ variant = 'lite', onStatus = () => {} } = {}) {
    onStatus('loading_model');
    const vision = await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
    const sources = [[`${BASE}models/pose_landmarker_${variant}.task`, 'local'], [REMOTE(variant), 'remote']];
    let lastError;
    for (const [path, source] of sources) {
      for (const delegate of ['GPU', 'CPU']) {
        try {
          const landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: path, delegate },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
          return new PoseTracker(landmarker, { variant, source, delegate });
        } catch (e) {
          lastError = e;
        }
      }
    }
    throw lastError || new Error('The pose model could not be loaded.');
  }

  /** @returns null (nobody found) or {world: [[x,y,z]*33], vis: number[33], image: [[x,y,z,vis]*33]} */
  detect(video, nowMs = performance.now()) {
    const ts = Math.max(nowMs, this.lastTs + 1); // MediaPipe needs strictly increasing timestamps
    this.lastTs = ts;
    const res = this.landmarker.detectForVideo(video, ts);
    const w = res.worldLandmarks?.[0];
    const im = res.landmarks?.[0];
    if (!w || !im) return null;
    return {
      world: w.map((p) => [p.x, p.y, p.z]),
      vis: w.map((p) => p.visibility ?? 0),
      image: im.map((p) => [p.x, p.y, p.z, p.visibility ?? 0]),
    };
  }

  close() {
    this.landmarker?.close();
  }
}
