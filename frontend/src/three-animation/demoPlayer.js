// Drives the cartoon: plays the exercise demonstration (or the therapist's recorded reference) and mirrors the
// patient live from camera landmarks.
import { demoPose, poseFromReference, templateProfile } from '../engine/demoPose.js';
import { FilterBank } from '../engine/filters.js';
import { landmarksToPose, poseFromBase, restPose } from '../engine/skeleton.js';

const SIDE_KEYS = { both: ['r', 'l'], right: ['r'], left: ['l'] };

/** The joints to draw attention to for an exercise, on the active side(s). */
export function highlightKeys(config, side) {
  const sides = SIDE_KEYS[side] || SIDE_KEYS.both;
  return (config.highlight || [config.primary]).flatMap((j) => sides.map((s) => `${j}_${s}`));
}

/** A seated exercise keeps the pelvis on the chair unless the movement itself lifts the body (sit to stand: the hip opens a lot). */
export function pelvisOnChair(exercise) {
  if (exercise.posture !== 'seated') return false;
  const hip = exercise.config.demo.motion?.hip;
  return !hip || Math.abs(hip[1] - hip[0]) < 30;
}

export function setupPosture(rig, exercise) {
  rig.setPosture(exercise.posture, poseFromBase(exercise.config.demo.base), { fixedPelvis: pelvisOnChair(exercise) });
}

export class DemoPlayer {
  constructor(rig) {
    this.rig = rig;
    this.mode = 'idle';
    this.t = 0;
    this.paused = false;
    this.mirror = new LiveMirror();
  }

  /**
   * Demonstrate an exercise. `exercise` = {config, posture}; `sequence` = an approved reference's sequence_data
   * (so the cartoon shows exactly what the therapist approved) or null for the analytic template movement.
   */
  playDemo(exercise, side, { sequence = null, loops = 1, speed = 1, onDone = null } = {}) {
    const { config } = exercise;
    Object.assign(this, { mode: 'demo', exercise, config, side, sequence, loops, speed, onDone, t: -0.35, paused: false });
    this.durationMs = sequence?.duration_ms || config.demo.duration_ms;
    setupPosture(this.rig, exercise);
    this.rig.setHighlight(highlightKeys(config, side));
    this._apply(0);
  }

  /** Show the starting posture and wait. */
  showStart(exercise, side) {
    this.mode = 'idle';
    Object.assign(this, { exercise, config: exercise.config, side });
    setupPosture(this.rig, exercise);
    this.rig.setHighlight(highlightKeys(exercise.config, side));
    this._apply(0);
  }

  /** Show the patient's movement live (cartoon = mirror). Feed it with setLive() on every camera frame. */
  startLive(exercise, side) {
    Object.assign(this, { mode: 'live', exercise, config: exercise.config, side });
    this.mirror.reset();
    setupPosture(this.rig, exercise);
    this.rig.setHighlight(highlightKeys(exercise.config, side));
  }

  setLive(worldLandmarks, vis, tSec) {
    if (this.mode === 'live' && worldLandmarks) this.rig.applyPose(this.mirror.update(worldLandmarks, vis, tSec));
  }

  /** Change the body without touching the movement: posture, highlights, position in the timeline and live state carry over. */
  setRig(rig) {
    const pose = this.rig.pose;
    this.rig = rig;
    if (this.exercise) {
      setupPosture(rig, this.exercise);
      rig.setHighlight(highlightKeys(this.config, this.side));
    }
    rig.applyPose(pose);
  }

  /** Position in the current repetition, 0..1. */
  get progress() { return this.mode === 'demo' ? Math.max(0, this.t) % 1 : 0; }

  setPaused(paused) { this.paused = paused; }
  setSpeed(speed) { this.speed = speed; }

  /** Jump to a point of the repetition (0..1), for the timeline. */
  seek(u) {
    if (this.mode !== 'demo') return;
    this.t = Math.max(0, Math.min(0.9999, u));
    this._apply(this.t);
  }

  stop() {
    this.mode = 'idle';
    this.onDone = null;
  }

  _apply(u) {
    if (this.sequence) {
      const n = Object.values(this.sequence.angles)[0].length;
      this.rig.applyPose(poseFromReference(this.config, this.sequence, Math.round(u * (n - 1)), this.side));
    } else {
      this.rig.applyPose(demoPose(this.config, this.side, templateProfile(u, this.config.demo.hold ?? 0.1)));
    }
  }

  /** Advance by dt seconds. */
  update(dt) {
    if (this.mode !== 'demo' || this.paused) return;
    this.t += (dt * this.speed) / (this.durationMs / 1000);
    const cycle = Math.max(0, this.t);
    if (cycle >= this.loops) {
      this._apply(0);
      this.mode = 'idle';
      const cb = this.onDone;
      this.onDone = null;
      if (cb) cb();
      return;
    }
    this._apply(cycle % 1);
  }
}

/** Landmarks -> smoothed pose for the live mirror. */
export class LiveMirror {
  constructor() {
    this.bank = new FilterBank({ minCutoff: 1.2, beta: 0.01 });
    this.reset();
  }
  reset() {
    this.pose = restPose();
    this.yaw = null;
    this.bank.reset();
  }
  update(world, vis, tSec) {
    const raw = landmarksToPose(world, { prev: this.pose, vis, yawHold: this.yaw == null ? null : (this.yaw * Math.PI) / 180 });
    this.yaw = raw.yaw;
    const f = (key, v) => {
      const out = this.bank.filter(key, v, tSec);
      return Number.isFinite(out) ? out : v;
    };
    const out = { angles: {}, planes: {}, trunk_flex: f('tf', raw.trunk_flex), trunk_side: f('ts', raw.trunk_side) };
    for (const [k, v] of Object.entries(raw.angles)) out.angles[k] = f(`a_${k}`, v);
    for (const [k, v] of Object.entries(raw.planes)) out.planes[k] = f(`p_${k}`, v);
    this.pose = out;
    return out;
  }
}
