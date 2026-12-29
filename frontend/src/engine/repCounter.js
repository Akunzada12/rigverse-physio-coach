// Online repetition detector: REST -> MOVING -> complete, with hysteresis and a pre-roll so each repetition runs
// rest -> rest. Thresholds are fractions of the REFERENCE excursion (not of what the patient does), so a patient who
// moves much less than approved is still counted as an attempt (and then flagged by the range check).
import { median } from './math.js';

const PRE_FRAMES = 8;
const REST_WINDOW = 8;

export class RepCounter {
  constructor({ direction = 1, refRest, refExcursion, trackedKeys, maxRepMs = 20000, startFrac = 0.15, endFrac = 0.08, attemptFrac = 0.3 }) {
    const E = Math.max(refExcursion, 10);
    Object.assign(this, { direction, trackedKeys, maxRepMs, E });
    this.startThr = Math.max(startFrac * E, 4);
    this.endThr = Math.max(endFrac * E, 2.5);
    this.attemptThr = Math.max(attemptFrac * E, 6);
    this.baseline = refRest;
    this.reset();
  }

  reset() {
    this.state = 'rest';
    this.pre = [];
    this.buf = [];
    this.restWin = [];
    this.peak = 0;
  }

  setBaseline(v) {
    if (Number.isFinite(v)) this.baseline = v;
    this.reset();
  }

  /** Deviation of a signal value from the rest level, in the direction of the exercise (positive = moving). */
  deviation(signal) {
    return (signal - this.baseline) * this.direction;
  }

  /** frame: {t (ms), signal, angles:{key}, valid, vis, trunk}. Returns null | {type:'rep', rep, peak} | {type:'discard', reason}. */
  push(frame) {
    const usable = frame.valid && Number.isFinite(frame.signal);
    if (!usable) {
      if (this.state === 'moving') this.buf.push(frame);
      else this._pre(frame);
      return null;
    }
    const dev = this.deviation(frame.signal);
    if (this.state === 'rest') {
      this.restWin.push(frame.signal);
      if (this.restWin.length > REST_WINDOW) this.restWin.shift();
      if (dev < this.startThr) {
        if (this.restWin.length >= 6 && Math.max(...this.restWin) - Math.min(...this.restWin) < 2.5) this.baseline = median(this.restWin);
        this._pre(frame);
        return null;
      }
      this.state = 'moving';
      this.buf = [...this.pre, frame];
      this.pre = [];
      this.peak = dev;
      return null;
    }
    this.buf.push(frame);
    this.peak = Math.max(this.peak, dev);
    if (dev < this.endThr) {
      const accepted = this.peak >= this.attemptThr;
      const rep = accepted ? this._build() : null;
      const peak = this.peak;
      this.state = 'rest';
      this.buf = [];
      this.restWin = [];
      return accepted ? { type: 'rep', rep, peak } : { type: 'discard', reason: 'small_movement' };
    }
    if (frame.t - this.buf[0].t > this.maxRepMs) {
      this.state = 'rest';
      this.buf = [];
      this.restWin = [];
      return { type: 'discard', reason: 'timeout' };
    }
    return null;
  }

  _pre(frame) {
    this.pre.push(frame);
    if (this.pre.length > PRE_FRAMES) this.pre.shift();
  }

  _build() {
    const frames = this.buf;
    const angles = {};
    for (const k of this.trackedKeys) {
      const col = frames.map((f) => f.angles?.[k]);
      // frames where tracking dropped hold the nearest valid value (forward, then backward fill); they are
      // reported through valid_fraction rather than silently trusted
      let last = NaN;
      for (let i = 0; i < col.length; i++) { if (Number.isFinite(col[i])) last = col[i]; else col[i] = last; }
      let next = NaN;
      for (let i = col.length - 1; i >= 0; i--) { if (Number.isFinite(col[i])) next = col[i]; else col[i] = next; }
      angles[k] = col;
    }
    const valid = frames.filter((f) => f.valid);
    const trunks = frames.map((f) => f.trunk).filter(Number.isFinite);
    return {
      duration_ms: frames[frames.length - 1].t - frames[0].t,
      angles,
      valid_fraction: valid.length / frames.length,
      mean_visibility: valid.length ? valid.reduce((s, f) => s + f.vis, 0) / valid.length : 0,
      trunk_max: trunks.length ? Math.max(...trunks) : null,
      frames: frames.length,
    };
  }
}
