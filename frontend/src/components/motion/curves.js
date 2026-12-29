// The primary joint's angle over one repetition, for timelines and small charts.
import { demoPose, templateProfile } from '../../engine/demoPose.js';

export function primaryCurve(exercise, side = 'both', sequence = null) {
  const { config } = exercise;
  const keys = (side === 'left' ? ['l'] : ['r', 'l']).map((s) => `${config.primary}_${s}`);
  if (sequence) {
    const k = keys.find((x) => sequence.angles[x]) || Object.keys(sequence.angles).find((x) => x.startsWith(config.primary));
    if (k) return sequence.angles[k];
  }
  return Array.from({ length: 80 }, (_, i) => demoPose(config, side, templateProfile(i / 79, config.demo.hold ?? 0.1)).angles[keys[0]]);
}

/** The value furthest from the starting angle. */
export function peakOf(curve) {
  return curve.reduce((m, v) => (Math.abs(v - curve[0]) > Math.abs(m - curve[0]) ? v : m), curve[0]);
}

export function curvePath(values, w, h, pad = 4) {
  const lo = Math.min(...values);
  const span = Math.max(Math.max(...values) - lo, 1);
  return values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)} ${(h - pad - ((v - lo) / span) * (h - 2 * pad)).toFixed(1)}`).join('');
}

/** True when a recording starts at the wrong end of the movement: rest and peak are swapped, so it would coach backwards. */
export function isInverted(exercise, side, sequence) {
  const [from, to] = exercise.config.demo.motion[exercise.config.primary];
  const curve = primaryCurve(exercise, side, sequence);
  return Math.sign(peakOf(curve) - curve[0]) === -Math.sign(to - from);
}
