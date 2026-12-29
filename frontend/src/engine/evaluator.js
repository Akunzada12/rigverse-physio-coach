// Confidence-aware repetition evaluation. Port of ai_engine/evaluator.py (the two are cross-checked by parity tests).
// Outcomes: criteria_met | needs_correction | unable_to_assess. The tool never says a movement is "correct" or "wrong":
// it reports whether the physiotherapist-approved criteria were met by what the camera could detect.
import { dtwCost } from './dtw.js';
import { resample } from './math.js';

export const M = 50;
export const MIN_VALID_FRACTION = 0.8;
export const MIN_MEAN_VISIBILITY = 0.6;
export const SECONDARY_SCALE = 30;
export const PRIMARY_FLOOR = 8;
export const REASON_ORDER = ['range_high', 'range_low', 'trunk_lean', 'asymmetry', 'too_fast', 'shape'];

function shapeVectors(series, keys, primary) {
  const cols = keys.map((k) => {
    const s = resample(series[k], M);
    const rest = (s[0] + s[1] + s[2]) / 3;
    const exc = primary.includes(k) ? Math.max(Math.max(...s.map((v) => Math.abs(v - rest))), PRIMARY_FLOOR) : SECONDARY_SCALE;
    return s.map((v) => (v - rest) / exc);
  });
  return Array.from({ length: M }, (_, i) => cols.map((c) => c[i]));
}

/**
 * rep = {duration_ms, angles:{key:[..]}, valid_fraction, mean_visibility, trunk_max}
 * ref = sequence_data ({angles, duration_ms});  cfg = {primary:[keys], tracked:[keys], limits:{extreme_min, extreme_max},
 *       tolerance, direction (+1 angle rises / -1 falls), asymmetry_tol, trunk_tilt_max}
 */
export function evaluateRep(rep, ref, cfg) {
  const confidence = rep.valid_fraction * rep.mean_visibility;
  if (rep.valid_fraction < MIN_VALID_FRACTION || rep.mean_visibility < MIN_MEAN_VISIBILITY) {
    return { outcome: 'unable_to_assess', reasons: ['low_confidence'], confidence, dtw_cost: null, peak: null };
  }
  const { primary, tracked } = cfg;
  const direction = cfg.direction ?? 1;
  const ext = (xs) => (direction > 0 ? Math.max(...xs) : Math.min(...xs));
  const peaks = primary.map((k) => ext(rep.angles[k]));
  const peak = peaks.reduce((s, v) => s + v, 0) / peaks.length;
  const reasons = [];
  const lo = cfg.limits?.extreme_min;
  const hi = cfg.limits?.extreme_max;
  if (lo != null && hi != null) {
    if (direction > 0) {
      if (peak < lo) reasons.push('range_low');
      else if (peak > hi) reasons.push('range_high');
    } else if (peak > hi) reasons.push('range_low');
    else if (peak < lo) reasons.push('range_high');
  }
  const cost = dtwCost(shapeVectors(rep.angles, tracked, primary), shapeVectors(ref.angles, tracked, primary), 0.2);
  if (cost > (cfg.tolerance ?? 0.22)) reasons.push('shape');
  if (rep.duration_ms < 0.5 * (ref.duration_ms || 0)) reasons.push('too_fast');
  if (cfg.asymmetry_tol != null && primary.length > 1 && Math.max(...peaks) - Math.min(...peaks) > cfg.asymmetry_tol) reasons.push('asymmetry');
  if (cfg.trunk_tilt_max != null && rep.trunk_max != null && rep.trunk_max > cfg.trunk_tilt_max) reasons.push('trunk_lean');
  reasons.sort((p, q) => REASON_ORDER.indexOf(p) - REASON_ORDER.indexOf(q));
  return {
    outcome: reasons.length ? 'needs_correction' : 'criteria_met',
    reasons,
    confidence,
    dtw_cost: Math.round(cost * 1e4) / 1e4,
    peak: Math.round(peak * 100) / 100,
  };
}
