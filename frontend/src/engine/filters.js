// One-Euro filter (Casiez et al. 2012): smooths jitter at rest, stays responsive during fast movement.
export class OneEuro {
  constructor({ minCutoff = 1.5, beta = 0.02, dCutoff = 1.0 } = {}) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.reset();
  }
  reset() {
    this.x = null;
    this.dx = 0;
    this.t = null;
  }
  static alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  /** x in any unit, tSec in seconds. NaN resets the filter and is passed through (unknown stays unknown). */
  filter(x, tSec) {
    if (!Number.isFinite(x)) {
      this.reset();
      return NaN;
    }
    if (this.x === null || tSec <= this.t) {
      this.x = x;
      this.t = tSec;
      this.dx = 0;
      return x;
    }
    const dt = Math.max(tSec - this.t, 1e-3);
    const rawD = (x - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (rawD - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (x - this.x);
    this.t = tSec;
    return this.x;
  }
}

/** A bank of filters keyed by name. */
export class FilterBank {
  constructor(opts) {
    this.opts = opts;
    this.f = new Map();
  }
  filter(key, x, tSec) {
    if (!this.f.has(key)) this.f.set(key, new OneEuro(this.opts));
    return this.f.get(key).filter(x, tSec);
  }
  reset() {
    this.f.forEach((f) => f.reset());
  }
}
