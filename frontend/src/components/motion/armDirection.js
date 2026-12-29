// Which way the arms point: a description for the patient. It is NOT part of the repetition result, which uses joint
// angles, trunk lean, left/right difference, speed and shape only (engine/evaluator.js).
import { T } from '../../context/PrefsContext.jsx';

export const DIRECTION = { forward: T('Forward'), side: T('To the side'), back: T('Backward'), down: T('Down') };
const RAISED = 30; // below this elevation an arm hangs down and its direction means nothing

/** planeDeg: 0 = straight ahead, 90 = out to the side (see engine/skeleton.js). */
export function directionOf(planeDeg, elevationDeg) {
  if (!(elevationDeg >= RAISED)) return 'down';
  const p = Math.abs(planeDeg);
  return p < 45 ? 'forward' : p <= 135 ? 'side' : 'back';
}

/** {want, now, ok} for an exercise that raises the arms, otherwise null. `pose` is the live mirror's pose. */
export function armDirection(exercise, side, pose) {
  const motion = exercise.config.demo.motion.shoulder;
  if (!motion || !pose) return null;
  const want = directionOf(exercise.config.demo.base.shoulder_plane ?? 90, Math.max(...motion));
  const sides = { both: ['r', 'l'], right: ['r'], left: ['l'] }[side];
  const seen = sides.map((s) => directionOf(pose.planes[`shoulder_${s}`], pose.angles[`shoulder_${s}`]));
  const now = seen.find((d) => d !== want && d !== 'down') || seen[0];
  return { want, now, ok: now === want || now === 'down' };
}
