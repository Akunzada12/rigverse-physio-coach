// A simulated patient: performs an exercise through forward kinematics, with optional defects and sensor noise.
// Used for the in-app "simulated camera" demo mode and for headless end-to-end tests. It is NOT real data.
import { demoPose, templateProfile } from './demoPose.js';
import { poseToLandmarks } from './skeleton.js';

export const BEHAVIORS = ['good', 'low_range', 'too_fast', 'occluded', 'asymmetric', 'trunk_lean', 'mixed'];
const MIXED = ['good', 'good', 'low_range', 'good', 'too_fast', 'good', 'occluded', 'good', 'asymmetric', 'good', 'trunk_lean'];

function mulberry32(a) {
  return function rnd() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rnd) {
  const u = Math.max(rnd(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
}

export class SyntheticPatient {
  /** config: the exercise config; side: both|left|right; behavior: see BEHAVIORS. Times are in milliseconds. */
  constructor(config, side, { behavior = 'good', seed = 1, noiseM = 0.006, tempo = 1, restMs = 1800, leadMs = 2500, yawDeg = 0 } = {}) {
    Object.assign(this, { config, side, behavior, seed, noiseM, tempo, restMs, leadMs, yawDeg });
    this.plans = [];
  }

  _plan(k) {
    while (this.plans.length <= k) {
      const i = this.plans.length;
      const rnd = mulberry32(this.seed * 7919 + i * 104729);
      const kind = this.behavior === 'mixed' ? MIXED[i % MIXED.length] : this.behavior;
      const base = this.config.demo.duration_ms / this.tempo;
      const plan = { kind, amp: 1 + gauss(rnd) * 0.03, dur: base * (1 + gauss(rnd) * 0.05), rightScale: 1, trunkSide: 0, occlude: false };
      if (kind === 'low_range') plan.amp = 0.5 + gauss(rnd) * 0.03;
      if (kind === 'too_fast') plan.dur = base / 3.2;
      if (kind === 'asymmetric') plan.rightScale = 0.45;
      if (kind === 'trunk_lean') plan.trunkSide = 26;
      if (kind === 'occluded') plan.occlude = true;
      const prevEnd = i ? this.plans[i - 1].end : 0;
      plan.start = i ? prevEnd + this.restMs : this.leadMs;
      plan.end = plan.start + plan.dur;
      this.plans.push(plan);
    }
    return this.plans[k];
  }

  _planAt(t) {
    for (let k = 0; k < 400; k++) {
      const p = this._plan(k);
      if (t < p.start) return null;
      if (t <= p.end) return p;
    }
    return null;
  }

  /** One camera frame at time t (ms): world landmarks (MediaPipe frame), per-landmark visibility, image landmarks. */
  frameAt(t) {
    const plan = this._planAt(t);
    let pose;
    let vis = 0.96;
    if (plan) {
      const u = (t - plan.start) / (plan.end - plan.start);
      const p = templateProfile(u, this.config.demo.hold ?? 0.1);
      pose = demoPose(this.config, this.side, p, { amplitude: plan.amp, rightScale: plan.rightScale });
      pose.trunk_side = plan.trunkSide * p;
      if (plan.occlude && u > 0.3 && u < 0.85) vis = 0.12;
    } else {
      pose = demoPose(this.config, this.side, 0);
    }
    const world = poseToLandmarks(pose, { yawDeg: this.yawDeg });
    const rnd = mulberry32(this.seed * 31 + Math.round(t / 10));
    const noisy = world.map((v) => v.map((c) => c + gauss(rnd) * this.noiseM));
    const visArr = new Array(33).fill(vis);
    const image = noisy.map((v, i) => [0.5 + 0.55 * v[0], 0.52 + 0.45 * v[1], v[2], visArr[i]]);
    return { t, world: noisy, vis: visArr, image };
  }
}
