// "Simulated camera": a made-up patient performing the exercise, for trying the app without a camera and for tests.
// It is clearly labelled as simulated in the UI and in saved sessions (camera_source = 'simulated').
import { SyntheticPatient } from '../engine/syntheticPatient.js';

export class SyntheticTracker {
  constructor(config, side, opts = {}) {
    this.opts = { behavior: 'mixed', seed: 7, leadMs: 1500, ...opts };
    this.info = { variant: 'simulated', source: 'simulated', delegate: 'none' };
    this.setExercise(config, side);
  }

  /** Switch to another exercise (the simulated patient starts from rest again). */
  setExercise(config, side) {
    this.patient = new SyntheticPatient(config, side, this.opts);
    this.startedAt = null;
  }

  /** Start the simulated patient's timeline from now (called when the real session starts waiting for movement). */
  restart() {
    this.startedAt = null;
  }

  /** nowMs from performance.now(); the simulation clock starts on the first call. */
  detect(_video, nowMs = performance.now()) {
    if (this.startedAt == null) this.startedAt = nowMs;
    return this.patient.frameAt(nowMs - this.startedAt);
  }

  close() {}
}
