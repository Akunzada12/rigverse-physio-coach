import { expect, it } from 'vitest';
import { runSelfCheck } from '../src/research/selfCheck.js';
import templates from './fixtures/templates.json';

it('self-check: bodies agree and the simulated repetitions are all counted, for every template', () => {
  for (const r of runSelfCheck(templates)) {
    expect(r.difference, r.id).toBeLessThan(1e-6);
    expect(r.counted, String(r.exercise.key)).toBe(r.performed);
  }
});
