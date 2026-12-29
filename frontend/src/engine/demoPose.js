// Pose of an exercise demonstration at a given progress, shared by the cartoon instructor and the simulated patient.
import { clonePose, poseFromBase } from './skeleton.js';

function smoothstep(x) {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

/** 0 -> 1 -> (hold) -> 0 over t in [0, 1]. Same profile as ai_engine.reference_learning.template_profile. */
export function templateProfile(t, hold = 0.1) {
  const a = (1 - hold) / 2;
  if (t < a) return smoothstep(t / a);
  if (t < a + hold) return 1;
  return smoothstep((1 - t) / a);
}

/**
 * Pose for `config.demo` at progress p (0 = start position, 1 = the end of the movement).
 * side: 'both' | 'left' | 'right' -- only the active side(s) move, the other stays at the base posture.
 * opts.amplitude scales how far the movement goes; opts.asymmetry scales the right side only.
 */
export function demoPose(config, side, p, opts = {}) {
  const { amplitude = 1, rightScale = 1 } = opts;
  const demo = config.demo;
  const pose = poseFromBase(demo.base);
  const active = { both: ['r', 'l'], right: ['r'], left: ['l'] }[side] || ['r', 'l'];
  for (const [joint, [from, to]] of Object.entries(demo.motion)) {
    for (const s of active) {
      const k = amplitude * (s === 'r' ? rightScale : 1);
      pose.angles[`${joint}_${s}`] = from + (to - from) * p * k;
    }
  }
  const tf = demo.extras?.trunk_flex;
  if (tf) pose.trunk_flex = tf.scale * (tf.shape === 'bump' ? Math.sin(Math.PI * Math.min(1, p)) : p);
  return pose;
}

/** Pose of a recorded/approved reference curve at index i: the base posture with the tracked joints taken from the curve. */
export function poseFromReference(config, sequence, i, side = 'both') {
  const pose = clonePose(poseFromBase(config.demo.base));
  const active = { both: ['r', 'l'], right: ['r'], left: ['l'] }[side] || ['r', 'l'];
  for (const [key, curve] of Object.entries(sequence.angles)) {
    const idx = Math.max(0, Math.min(curve.length - 1, i));
    if (key in pose.angles && active.includes(key.slice(-1))) pose.angles[key] = curve[idx];
  }
  const tf = config.demo.extras?.trunk_flex;
  if (tf) {
    const prim = sequence.angles[Object.keys(sequence.angles).find((k) => k.startsWith(config.primary))];
    if (prim) {
      const rest = prim[0];
      const ext = prim.reduce((m, v) => (Math.abs(v - rest) > Math.abs(m - rest) ? v : m), rest);
      const p = ext === rest ? 0 : Math.max(0, Math.min(1, (prim[Math.max(0, Math.min(prim.length - 1, i))] - rest) / (ext - rest)));
      pose.trunk_flex = tf.scale * (tf.shape === 'bump' ? Math.sin(Math.PI * p) : p);
    }
  }
  return pose;
}
