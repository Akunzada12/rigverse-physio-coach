// The Python engine is the reference implementation; these tests make sure the browser engine computes the same numbers.
import { describe, expect, it } from 'vitest';
import fx from './fixtures/parity.json';
import { dtwCost } from '../src/engine/dtw.js';
import { evaluateRep } from '../src/engine/evaluator.js';
import { angle3, resample } from '../src/engine/math.js';
import { buildReference, segmentReps } from '../src/engine/referenceBuilder.js';

describe('parity with the Python AI engine', () => {
  it('angle3', () => {
    for (const c of fx.angle3) expect(angle3(c.a, c.b, c.c)).toBeCloseTo(c.expected, 9);
  });
  it('resample', () => {
    for (const c of fx.resample) {
      const got = resample(c.series, c.n);
      got.forEach((v, i) => expect(v).toBeCloseTo(c.expected[i], 9));
    }
  });
  it('dtw cost (all band / length / dimension combinations)', () => {
    for (const c of fx.dtw) expect(dtwCost(c.a, c.b, c.band)).toBeCloseTo(c.expected, 9);
  });
  it('offline repetition segmentation', () => {
    for (const c of fx.segment) {
      const { reps, direction } = segmentReps(c.signal);
      expect(direction).toBe(c.direction);
      expect(reps).toEqual(c.reps);
    }
  });
  it('reference building from a recording', () => {
    for (const c of fx.build_reference) {
      const got = buildReference(c.frames, c.fps, c.primary);
      expect(got.ok).toBe(c.expected.ok);
      expect(got.reps).toBe(c.expected.reps);
      expect(got.sequence_data.duration_ms).toBe(c.expected.sequence_data.duration_ms);
      for (const k of Object.keys(c.expected.sequence_data.angles)) {
        got.sequence_data.angles[k].forEach((v, i) => expect(Math.abs(v - c.expected.sequence_data.angles[k][i])).toBeLessThanOrEqual(0.011));
      }
      expect(Math.abs(got.suggested_limits.extreme_min - c.expected.suggested_limits.extreme_min)).toBeLessThanOrEqual(0.11);
      expect(Math.abs(got.suggested_limits.extreme_max - c.expected.suggested_limits.extreme_max)).toBeLessThanOrEqual(0.11);
    }
  });
  it('rep evaluation: same outcome, reasons and numbers for every template x variant', () => {
    expect(fx.evaluate.length).toBeGreaterThanOrEqual(72);
    const outcomes = new Set();
    for (const c of fx.evaluate) {
      const got = evaluateRep(c.rep, c.ref, c.cfg);
      const label = `${c.key}/${c.variant}`;
      expect(got.outcome, label).toBe(c.expected.outcome);
      expect(got.reasons, label).toEqual(c.expected.reasons);
      expect(got.confidence, label).toBeCloseTo(c.expected.confidence, 9);
      if (c.expected.dtw_cost == null) expect(got.dtw_cost, label).toBeNull();
      else {
        expect(got.dtw_cost, label).toBeCloseTo(c.expected.dtw_cost, 3);
        expect(got.peak, label).toBeCloseTo(c.expected.peak, 1);
      }
      outcomes.add(c.expected.outcome);
    }
    expect([...outcomes].sort()).toEqual(['criteria_met', 'needs_correction', 'unable_to_assess']); // fixtures exercise every branch
  });
});
