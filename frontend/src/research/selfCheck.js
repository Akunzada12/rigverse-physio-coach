// Software self-check with synthetic movement. It verifies the program, not its accuracy on people:
//  1. the joint angles measured from each character body are compared for every exercise;
//  2. a simulated patient with a known number of repetitions is run through the real repetition counter.
import { demoPose, templateProfile } from '../engine/demoPose.js';
import { RepCounter } from '../engine/repCounter.js';
import { ALL_KEYS, expandJoints, jointAngle, measureJoint, poseToLandmarks } from '../engine/skeleton.js';
import { SyntheticPatient } from '../engine/syntheticPatient.js';
import { CHARACTERS, CHARACTER_IDS } from '../three-animation/proportions.js';

const REPS = 8;
const STEP_MS = 33;

/** Largest difference (degrees) between any two bodies over a whole repetition. */
export function bodyDifference(exercise) {
  const { config } = exercise;
  let worst = 0;
  for (let i = 0; i <= 20; i++) {
    const pose = demoPose(config, config.default_side, templateProfile(i / 20, config.demo.hold ?? 0.1));
    const bodies = CHARACTER_IDS.map((id) => poseToLandmarks(pose, { B: CHARACTERS[id].body }));
    for (const k of ALL_KEYS) {
      const a = bodies.map((lm) => jointAngle(lm, k));
      worst = Math.max(worst, Math.max(...a) - Math.min(...a));
    }
  }
  return worst;
}

/** Repetitions counted when a simulated patient performs exactly REPS of them, with sensor noise. */
export function countedReps(exercise) {
  const { config } = exercise;
  const side = config.default_side;
  const keys = expandJoints([config.primary], side);
  const patient = new SyntheticPatient(config, side, { behavior: 'good', seed: 11 });
  const [from, to] = config.demo.motion[config.primary];
  const counter = new RepCounter({ direction: Math.sign(to - from), refRest: from, refExcursion: Math.abs(to - from), trackedKeys: keys });
  const end = patient._plan(REPS - 1).end + 900; // stop during the rest after the last repetition
  let n = 0;
  for (let t = 0; t < end; t += STEP_MS) {
    const f = patient.frameAt(t);
    const angles = Object.fromEntries(keys.map((k) => [k, measureJoint(f.world, f.vis, k).angle]));
    const signal = keys.reduce((s, k) => s + angles[k], 0) / keys.length;
    if (counter.push({ t, signal, angles, valid: true, vis: 0.96, trunk: 0 })?.type === 'rep') n += 1;
  }
  return n;
}

export const runSelfCheck = (exercises) => exercises.map((ex) => ({ id: ex.id ?? ex.key, exercise: ex, difference: bodyDifference(ex), performed: REPS, counted: countedReps(ex) }));
