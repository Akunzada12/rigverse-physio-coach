// End-to-end tests of the browser engine: simulated patient -> landmarks -> angles -> repetitions -> feedback.
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../src/engine/messages.js';
import { STATE, SessionEngine } from '../src/engine/sessionEngine.js';
import { SyntheticPatient } from '../src/engine/syntheticPatient.js';
import templates from './fixtures/templates.json';

const byKey = Object.fromEntries(templates.map((t) => [t.key, t]));

function makePlan(specs) {
  return {
    id: 1,
    items: specs.map(([key, o = {}], i) => {
      const t = byKey[key];
      return {
        id: i + 1, position: i, exercise_id: t.id, reference_id: 100 + t.id,
        exercise: { id: t.id, key: t.key, name: t.name, name_ur: t.name_ur, category: t.category, posture: t.posture, instructions: t.instructions, config: t.config },
        reference: { approval_status: 'approved', sequence_data: t.sequence_data },
        target_repetitions: o.target ?? 4, side: o.side ?? t.config.default_side, permitted_limits: { ...t.config.limits, ...(o.limits || {}) },
        tolerance: null, asymmetry_tol: null, rest_seconds: o.rest ?? 0, note: '',
      };
    }),
  };
}

/** Feed frames (30 fps) from `patient` into the engine until it is done or `stop(engine, t)` is true. */
function drive(engine, patient, { fps = 30, maxMs = 240000, stop = null, onFrame = null, autoDemo = true } = {}) {
  const dt = 1000 / fps;
  for (let t = 0; t < maxMs; t += dt) {
    const f = onFrame ? onFrame(t, patient) : patient.frameAt(t);
    engine.processFrame(f ? { t, world: f.world, vis: f.vis } : { t, world: null, vis: null });
    if (autoDemo && engine.state === STATE.DEMO) engine.demoFinished();
    if (engine.state === STATE.DONE || (stop && stop(engine, t))) return t;
  }
  return maxMs;
}
const events = (engine) => {
  const log = [];
  engine.subscribe((type, payload) => log.push({ type, payload }));
  return log;
};

describe('every shipped exercise, performed well by a noisy simulated patient', () => {
  for (const t of templates) {
    it(`${t.key}: reaches its repetition target with at most one false correction`, () => {
      const engine = new SessionEngine(makePlan([[t.key, { target: 4 }]]));
      const log = events(engine);
      engine.start();
      drive(engine, new SyntheticPatient(t.config, t.config.default_side, { behavior: 'good', seed: 3 }));
      const r = engine.getResults();
      expect(engine.state).toBe(STATE.DONE);
      expect(r.summaries).toHaveLength(1);
      expect(r.summaries[0]).toMatchObject({ completed_reps: 4, status: 'completed' });
      expect(r.summaries[0].correction_count, JSON.stringify(r.reps.map((x) => x.reasons))).toBeLessThanOrEqual(1);
      expect(r.summaries[0].unable_count).toBe(0);
      expect(log.some((e) => e.type === 'pain')).toBe(false);
    });
  }
});

describe('detecting what the patient does', () => {
  const key = 'seated_shoulder_abduction';
  const cfg = byKey[key].config;

  it('each kind of defect is reported with the right reason (mixed session)', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 12 }]]));
    engine.start();
    drive(engine, new SyntheticPatient(cfg, 'both', { behavior: 'mixed', seed: 5 }), { stop: (e) => e.reps.length >= 11 });
    const rows = engine.getResults().reps;
    expect(rows).toHaveLength(11);
    const expected = [
      ['criteria_met', null], ['criteria_met', null], ['needs_correction', 'range_low'], ['criteria_met', null], ['needs_correction', 'too_fast'],
      ['criteria_met', null], ['unable_to_assess', 'low_confidence'], ['criteria_met', null], ['needs_correction', 'asymmetry'],
      ['criteria_met', null], ['needs_correction', 'trunk_lean'],
    ];
    rows.forEach((row, i) => {
      expect(row.evaluation, `rep ${i} ${JSON.stringify(row)}`).toBe(expected[i][0]);
      if (expected[i][1]) expect(row.reasons, `rep ${i}`).toContain(expected[i][1]);
      else expect(row.reasons).toEqual([]);
    });
  });

  it('"unable to assess" repetitions are never counted as done or as corrections', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 4 }]]));
    const log = events(engine);
    engine.start();
    drive(engine, new SyntheticPatient(cfg, 'both', { behavior: 'occluded', seed: 2 }), { stop: (e) => e.state === STATE.PAUSED_UNABLE });
    expect(engine.state).toBe(STATE.PAUSED_UNABLE);
    expect(engine.ex).toMatchObject({ done: 0, corrections: 0, unable: 3 });
    expect(engine.getResults().reps.every((r) => r.evaluation === 'unable_to_assess')).toBe(true);
    expect(log.some((e) => e.type === 'message' && e.payload.code === 'unable_tips')).toBe(true);
  });

  it('repeated corrections replay the demonstration and use only the therapist-approved message', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 4 }]]));
    const log = events(engine);
    engine.start();
    drive(engine, new SyntheticPatient(cfg, 'both', { behavior: 'low_range', seed: 4 }));
    const r = engine.getResults();
    expect(r.summaries[0]).toMatchObject({ status: 'incomplete', completed_reps: 0, correction_count: 12 }); // 3 x target assessed attempts, then stop
    expect(engine.ex.demos).toBeGreaterThanOrEqual(6); // initial demo + one replay per two corrections
    const msgs = log.filter((e) => e.type === 'message' && e.payload.kind === 'correction').map((e) => e.payload.text);
    expect(msgs.length).toBe(12);
    for (const m of msgs) expect(m).toEqual(cfg.corrections.range_low);
  });

  it('a one-sided movement in a two-sided plan is flagged as asymmetric, and a one-sided plan accepts it', () => {
    const both = new SessionEngine(makePlan([[key, { target: 3, side: 'both' }]]));
    both.start();
    drive(both, new SyntheticPatient(cfg, 'right', { behavior: 'good', seed: 8 }), { stop: (e) => e.reps.length >= 2 });
    expect(both.getResults().reps.every((r) => r.reasons.includes('asymmetry'))).toBe(true);
    const right = new SessionEngine(makePlan([[key, { target: 3, side: 'right' }]]));
    right.start();
    drive(right, new SyntheticPatient(cfg, 'right', { behavior: 'good', seed: 8 }));
    expect(right.getResults().summaries[0]).toMatchObject({ completed_reps: 3, status: 'completed' });
  });

  it('turning the patient 35 degrees away from the camera does not change the verdict (angles are rotation-invariant)', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 3 }]]));
    engine.start();
    drive(engine, new SyntheticPatient(cfg, 'both', { behavior: 'good', seed: 9, yawDeg: 35 }));
    expect(engine.getResults().summaries[0]).toMatchObject({ completed_reps: 3, status: 'completed' });
  });

  it('a limit set by the physiotherapist for this patient is respected', () => {
    // the demonstrated movement peaks at about 90 degrees; this patient is only approved up to 60
    const engine = new SessionEngine(makePlan([[key, { target: 3, limits: { extreme_min: 40, extreme_max: 60 } }]]));
    engine.start();
    drive(engine, new SyntheticPatient(cfg, 'both', { behavior: 'good', seed: 1 }), { stop: (e) => e.reps.length >= 2 });
    expect(engine.getResults().reps.every((r) => r.reasons.includes('range_high'))).toBe(true);
  });
});

describe('safety and control', () => {
  const key = 'seated_shoulder_abduction';
  const cfg = byKey[key].config;

  it('pain pauses at once, tells the physiotherapist, and nothing is counted until the patient chooses to continue', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 4 }]]));
    const log = events(engine);
    engine.start();
    const patient = new SyntheticPatient(cfg, 'both', { behavior: 'good', seed: 3 });
    drive(engine, patient, { stop: (e) => !e.waiting && e.state === STATE.PERFORM });
    engine.reportPain();
    expect(engine.state).toBe(STATE.PAUSED_PAIN);
    expect(log.find((e) => e.type === 'pain').payload).toEqual({ comfort_response: 'pain', assistance_requested: true });
    expect(engine.message.text.en).toBe(MESSAGES.pain.en);
    const before = engine.reps.length;
    for (let t = 20000; t < 45000; t += 33) engine.processFrame({ t, world: patient.frameAt(t - 20000 + 2600).world, vis: patient.frameAt(t - 20000 + 2600).vis });
    expect(engine.reps.length).toBe(before); // good movement during a pain pause is ignored
    expect(engine.state).toBe(STATE.PAUSED_PAIN); // no automatic resume after pain
    engine.stop();
    expect(engine.state).toBe(STATE.DONE);
    expect(engine.getResults()).toMatchObject({ status: 'stopped' });
    expect(engine.getResults().summaries[0].status).toBe('incomplete');
  });

  it('losing the patient pauses, and seeing them again for a moment resumes', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 4 }]]));
    engine.start();
    const patient = new SyntheticPatient(cfg, 'both', { behavior: 'good', seed: 3 });
    const gone = (t) => (t > 1500 && t < 8000 ? null : patient.frameAt(t));
    drive(engine, patient, { onFrame: gone, stop: (e) => e.state === STATE.PAUSED_UNABLE });
    expect(engine.state).toBe(STATE.PAUSED_UNABLE);
    expect(engine.message.code).toBe('lost_tracking');
    drive(engine, patient, { onFrame: (t) => patient.frameAt(t), maxMs: 20000, stop: (e) => e.state === STATE.PERFORM });
    expect(engine.state).toBe(STATE.PERFORM);
  });

  it('runs exercises in plan order, never alters the plan, and rests between exercises', () => {
    const plan = makePlan([['seated_shoulder_abduction', { target: 2, rest: 1 }], ['seated_knee_extension', { target: 2 }]]);
    const frozen = JSON.stringify(plan);
    const engine = new SessionEngine(plan);
    const log = events(engine);
    engine.start();
    let patient = new SyntheticPatient(byKey.seated_shoulder_abduction.config, 'both', { seed: 6 });
    let phase = 0;
    for (let t = 0; t < 200000 && engine.state !== STATE.DONE; t += 33) {
      if (engine.index === 1 && phase === 0) { // the patient starts the second exercise: new movement, new clock
        phase = t; patient = new SyntheticPatient(byKey.seated_knee_extension.config, byKey.seated_knee_extension.config.default_side, { seed: 7 });
      }
      const f = patient.frameAt(phase ? t - phase : t);
      engine.processFrame({ t, world: f.world, vis: f.vis });
      if (engine.state === STATE.DEMO) engine.demoFinished();
    }
    const r = engine.getResults();
    expect(r.summaries.map((s) => s.exercise_id)).toEqual([byKey.seated_shoulder_abduction.id, byKey.seated_knee_extension.id]);
    expect(r.summaries.every((s) => s.status === 'completed' && s.completed_reps === 2)).toBe(true);
    expect(log.some((e) => e.type === 'state' && e.payload.state === STATE.REST)).toBe(true);
    expect(JSON.stringify(plan)).toBe(frozen); // the engine never changes what the physiotherapist prescribed
  });

  it('skipping an exercise is recorded with its reason and moves on; stopping keeps what was done', () => {
    const engine = new SessionEngine(makePlan([['seated_shoulder_abduction', { target: 3 }], ['seated_elbow_flexion', { target: 3 }]]));
    engine.start();
    engine.skipExercise("It hurts to lift that high");
    expect(engine.getResults().summaries[0]).toMatchObject({ status: 'skipped', skip_reason: 'It hurts to lift that high', completed_reps: 0 });
    expect([STATE.REST, STATE.DEMO]).toContain(engine.state);
    engine.skipRest();
    expect(engine.index).toBe(1);
    engine.stop();
    expect(engine.getResults().summaries.map((s) => s.status)).toEqual(['skipped', 'incomplete']);
    engine.skipExercise('x'); // no-ops once finished
    expect(engine.getResults().summaries).toHaveLength(2);
  });

  it('pause freezes processing; resume asks the patient to get ready again', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 4 }]]));
    engine.start();
    const patient = new SyntheticPatient(cfg, 'both', { seed: 3 });
    drive(engine, patient, { stop: (e) => !e.waiting && e.state === STATE.PERFORM });
    engine.pause();
    expect(engine.state).toBe(STATE.PAUSED_USER);
    const n = engine.reps.length;
    for (let t = 30000; t < 60000; t += 33) engine.processFrame({ t, world: patient.frameAt(t - 30000 + 2600).world, vis: patient.frameAt(t - 30000 + 2600).vis });
    expect(engine.reps.length).toBe(n);
    engine.resume();
    expect(engine.state).toBe(STATE.PERFORM);
    expect(engine.snapshot().waiting).toBe(true);
  });

  it('every message the engine shows is predefined (generic catalogue or the exercise\'s approved corrections)', () => {
    const engine = new SessionEngine(makePlan([[key, { target: 12 }]]));
    const log = events(engine);
    engine.start();
    drive(engine, new SyntheticPatient(cfg, 'both', { behavior: 'mixed', seed: 5 }), { stop: (e) => e.reps.length >= 11 });
    const allowed = new Set([...Object.values(MESSAGES).map((m) => m.en), ...Object.values(cfg.corrections).map((m) => m.en)]);
    const shown = log.filter((e) => e.type === 'message').map((e) => e.payload.text.en);
    expect(shown.length).toBeGreaterThan(10);
    for (const m of shown) expect(allowed.has(m), m).toBe(true);
  });

  it('refuses a plan whose approved reference does not contain the joints it needs', () => {
    const plan = makePlan([[key, {}]]);
    plan.items[0].reference.sequence_data = { ...plan.items[0].reference.sequence_data, angles: { elbow_r: [1, 2, 3] } };
    expect(() => new SessionEngine(plan)).toThrow(/does not contain/);
  });
});
