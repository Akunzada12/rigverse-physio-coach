// Therapist-recorded reference learning (port of ai_engine/repetitions.py + reference_learning.py).
import { resample } from './math.js';
import { median } from './math.js';

export const N_POINTS = 100;
const MAX_EXTEND = 20;

export function smooth(x, k = 5) {
  const n = x.length;
  const h = Math.floor(k / 2);
  return x.map((_, i) => {
    const lo = Math.max(0, i - h);
    const hi = Math.min(n, i + h + 1);
    let s = 0;
    for (let j = lo; j < hi; j++) s += x[j];
    return s / (hi - lo);
  });
}

/** Offline repetition segmentation. Returns {reps:[{start, peak, end}], direction}. Each rep runs rest -> rest. */
export function segmentReps(signal, { restFrames = 10, minExcursion = 10, startFrac = 0.15, peakFrac = 0.6 } = {}) {
  const x = smooth(signal, 5);
  if (x.length < 10) return { reps: [], direction: 1 };
  const rest = median(x.slice(0, Math.max(3, Math.min(restFrames, x.length))));
  const dev = x.map((v) => v - rest);
  const direction = Math.max(...dev) >= -Math.min(...dev) ? 1 : -1;
  const norm = dev.map((d) => d * direction);
  const sorted = [...norm].sort((a, b) => a - b);
  const exc = sorted[Math.trunc(0.98 * (sorted.length - 1))];
  if (exc < minExcursion) return { reps: [], direction };
  const reps = [];
  const n = norm.length;
  const lo = startFrac * exc;
  const hi = peakFrac * exc;
  const settle = Math.max(0.03 * exc, 1.5);
  let prevEnd = 0;
  let i = 0;
  while (i < n) {
    if (norm[i] > lo) {
      let j = i;
      let pk = i;
      while (j < n && norm[j] > lo) {
        if (norm[j] > norm[pk]) pk = j;
        j++;
      }
      if (norm[pk] >= hi) {
        let s = i;
        while (s > prevEnd && i - s < MAX_EXTEND && norm[s - 1] > settle && norm[s - 1] <= norm[s] + 0.5) s--;
        let e = Math.min(j, n - 1);
        while (e < n - 1 && e - j < MAX_EXTEND && norm[e + 1] > settle && norm[e + 1] <= norm[e] + 0.5) e++;
        reps.push({ start: s, peak: pk, end: e });
        prevEnd = e;
        i = e + 1;
      } else {
        i = j + 1;
      }
    } else {
      i++;
    }
  }
  return { reps, direction };
}

/** Per-joint {rest, extreme, min, max, excursion}; rest is read from both ends because a reference runs rest -> rest. */
export function summarizeSequences(seq) {
  const out = {};
  for (const [key, values] of Object.entries(seq.angles || {})) {
    if (!values.length) continue;
    const rest = median([...values.slice(0, 3), ...values.slice(-3)]);
    let extreme = values[0];
    for (const v of values) if (Math.abs(v - rest) > Math.abs(extreme - rest)) extreme = v;
    const r2 = (v) => Math.round(v * 100) / 100;
    out[key] = { rest: r2(rest), extreme: r2(extreme), min: r2(Math.min(...values)), max: r2(Math.max(...values)), excursion: r2(Math.abs(extreme - rest)) };
  }
  return out;
}

/**
 * frames: {angleKey: [value per frame]}; primary: keys of the primary joint(s); fps: capture rate.
 * Returns {ok, reason?, sequence_data, suggested_limits, reps}; the physiotherapist reviews and approves it.
 */
export function buildReference(frames, fps, primary, suggestMargin = 0.15) {
  const keys = Object.keys(frames);
  if (!keys.length || !primary.length) return { ok: false, reason: 'no_data' };
  const prim = primary.filter((k) => frames[k]).map((k) => smooth(frames[k], 5));
  if (!prim.length) return { ok: false, reason: 'primary_missing' };
  const signal = prim[0].map((_, i) => prim.reduce((s, v) => s + v[i], 0) / prim.length);
  const { reps, direction } = segmentReps(signal);
  if (!reps.length) return { ok: false, reason: 'no_repetitions_found' };
  const curves = Object.fromEntries(keys.map((k) => [k, []]));
  const peaks = [];
  const durations = [];
  for (const r of reps) {
    for (const k of keys) curves[k].push(resample(smooth(frames[k], 5).slice(r.start, r.end + 1), N_POINTS));
    const seg = signal.slice(r.start, r.end + 1);
    peaks.push(direction > 0 ? Math.max(...seg) : Math.min(...seg));
    durations.push(((r.end - r.start) / fps) * 1000);
  }
  const angles = {};
  for (const k of keys) angles[k] = Array.from({ length: N_POINTS }, (_, i) => Math.round(median(curves[k].map((c) => c[i])) * 100) / 100);
  const peak = median(peaks);
  const seq = { n: N_POINTS, angles, duration_ms: Math.round(median(durations)), n_reps: reps.length, fps, source: 'recorded', direction };
  seq.summary = summarizeSequences(seq);
  const [a, b] = [peak * (1 - suggestMargin), peak * (1 + suggestMargin)].sort((p, q) => p - q);
  return { ok: true, sequence_data: seq, reps: reps.length, suggested_limits: { extreme_min: Math.round(a * 10) / 10, extreme_max: Math.round(b * 10) / 10 } };
}

/**
 * Recording helper: replace frames where a joint could not be measured (NaN) by the last good value (or the next one at
 * the start). Returns {values, validFraction}; the caller refuses recordings with too many gaps.
 */
export function fillGaps(values) {
  const ok = values.filter(Number.isFinite).length;
  if (!ok) return { values: values.slice(), validFraction: 0 };
  let last = values.find(Number.isFinite);
  const out = values.map((v) => {
    if (Number.isFinite(v)) last = v;
    return last;
  });
  return { values: out, validFraction: ok / values.length };
}
