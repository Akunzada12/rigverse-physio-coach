import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { demoPose, templateProfile } from '../src/engine/demoPose.js';
import { qFromUnitVectors, qRotate } from '../src/engine/math.js';
import { buildReference, fillGaps } from '../src/engine/referenceBuilder.js';
import { ALL_KEYS, BODY, JOINTS, jointAngle, landmarksToPose, measureJoint, poseToLandmarks, restPose, solveFK, solveRoot, toMP, trunkTilt } from '../src/engine/skeleton.js';
import templates from './fixtures/templates.json';

function randomPose(rnd) {
  const p = restPose();
  for (const s of ['r', 'l']) {
    p.angles[`shoulder_${s}`] = 5 + rnd() * 165;
    p.angles[`elbow_${s}`] = 40 + rnd() * 135;
    p.angles[`hip_${s}`] = 70 + rnd() * 108;
    p.angles[`knee_${s}`] = 60 + rnd() * 118;
    p.planes[`shoulder_${s}`] = rnd() * 120 - 10;
    p.planes[`hip_${s}`] = rnd() * 40 - 5;
  }
  p.trunk_flex = rnd() * 30 - 5;
  p.trunk_side = rnd() * 24 - 12;
  return p;
}
const lcg = (seed) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

describe('quaternion helpers match three.js', () => {
  it('qFromUnitVectors == THREE.Quaternion.setFromUnitVectors, including anti-parallel vectors', () => {
    const rnd = lcg(5);
    const dirs = [[0, -1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1], [-1, 0, 0]];
    for (let i = 0; i < 40; i++) dirs.push(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().toArray());
    for (const b of dirs) {
      const a = [0, -1, 0];
      const mine = qFromUnitVectors(a, b);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...a), new THREE.Vector3(...b));
      expect(mine[0]).toBeCloseTo(q.x, 12); expect(mine[1]).toBeCloseTo(q.y, 12);
      expect(mine[2]).toBeCloseTo(q.z, 12); expect(mine[3]).toBeCloseTo(q.w, 12);
      const v = qRotate(mine, a);
      v.forEach((c, k) => expect(c).toBeCloseTo(b[k], 9));
    }
  });
});

describe('forward kinematics <-> landmarks', () => {
  it('commanded interior angles are reproduced exactly by the landmarks (random poses, trunk lean, yaw)', () => {
    const rnd = lcg(11);
    for (let n = 0; n < 60; n++) {
      const pose = randomPose(rnd);
      const yaw = n % 2 ? 0 : rnd() * 160 - 80;
      const lm = poseToLandmarks(pose, { yawDeg: yaw });
      for (const k of ALL_KEYS) expect(jointAngle(lm, k), `${k} #${n}`).toBeCloseTo(pose.angles[k], 6);
    }
  });

  it('patient right = MediaPipe landmark 12 at negative world x, avatar right at +x; forward = +z avatar = negative MP z', () => {
    const pose = restPose();
    const lm = poseToLandmarks(pose);
    expect(lm[12][0]).toBeLessThan(0);
    expect(lm[11][0]).toBeGreaterThan(0);
    const fk = solveFK(pose);
    expect(fk.shoulder_r[0]).toBeGreaterThan(0);
    pose.angles.shoulder_r = 90; pose.planes.shoulder_r = 0; // right arm raised forward
    const fk2 = solveFK(pose);
    expect(fk2.wrist_r[2]).toBeGreaterThan(0.4);
    expect(poseToLandmarks(pose)[16][2]).toBeLessThan(-0.4); // towards the camera
    expect(toMP(toMP([1, 2, 3]))).toEqual([1, 2, 3]);
  });

  it('limbs have the configured lengths and bend the anatomical way (elbow forward, knee backward)', () => {
    const pose = restPose();
    pose.angles.elbow_r = 90; pose.angles.knee_r = 90;
    const fk = solveFK(pose);
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    expect(d(fk.shoulder_r, fk.elbow_r)).toBeCloseTo(BODY.upperArm, 9);
    expect(d(fk.elbow_r, fk.wrist_r)).toBeCloseTo(BODY.foreArm, 9);
    expect(d(fk.hip_r, fk.knee_r)).toBeCloseTo(BODY.thigh, 9);
    expect(fk.wrist_r[2] - fk.elbow_r[2]).toBeGreaterThan(0.2); // forearm swings forward
    expect(fk.ankle_r[2] - fk.knee_r[2]).toBeLessThan(-0.2); // shank swings backward
  });

  it('trunk tilt from landmarks equals the commanded lean', () => {
    const p = restPose();
    expect(trunkTilt(poseToLandmarks(p))).toBeCloseTo(0, 6);
    p.trunk_side = 20;
    expect(trunkTilt(poseToLandmarks(p))).toBeCloseTo(20, 6);
    p.trunk_side = 0; p.trunk_flex = 12;
    expect(trunkTilt(poseToLandmarks(p))).toBeCloseTo(12, 6);
  });

  it('JOINTS indices are consistent with MediaPipe numbering', () => {
    expect(JOINTS.shoulder_r).toEqual([24, 12, 14]);
    expect(JOINTS.knee_l).toEqual([23, 25, 27]);
  });
});

describe('retargeting (live cartoon mirror)', () => {
  it('recovers the pose from landmarks, also when the patient is turned (single-axis trunk lean: exact)', () => {
    const rnd = lcg(3);
    for (let n = 0; n < 40; n++) {
      const pose = randomPose(rnd);
      if (n % 2) pose.trunk_side = 0; else pose.trunk_flex = 0; // one lean axis at a time
      for (const s of ['r', 'l']) {
        pose.planes[`shoulder_${s}`] = 20 + rnd() * 70;
        pose.planes[`hip_${s}`] = rnd() * 60;
        pose.angles[`shoulder_${s}`] = 30 + rnd() * 120;
        pose.angles[`hip_${s}`] = 90 + rnd() * 60; // thigh elevation >= 30 deg, so its swing plane is observable
      }
      const yaw = rnd() * 100 - 50;
      const got = landmarksToPose(poseToLandmarks(pose, { yawDeg: yaw }));
      for (const k of ALL_KEYS) expect(got.angles[k], `${k} #${n}`).toBeCloseTo(pose.angles[k], 5);
      for (const k of Object.keys(pose.planes)) expect(got.planes[k], `${k} #${n}`).toBeCloseTo(pose.planes[k], 4);
      expect(got.trunk_flex).toBeCloseTo(pose.trunk_flex, 5);
      expect(got.trunk_side).toBeCloseTo(pose.trunk_side, 5);
      expect(got.yaw).toBeCloseTo(yaw, 3);
    }
  });

  it('a trunk leaning in two directions at once is recovered to within a few degrees (swing/twist ambiguity)', () => {
    const pose = restPose();
    pose.trunk_flex = 15; pose.trunk_side = 12;
    pose.angles.shoulder_r = 80; pose.planes.shoulder_r = 60;
    const got = landmarksToPose(poseToLandmarks(pose, { yawDeg: 20 }));
    expect(Math.abs(got.yaw - 20)).toBeLessThan(4);
    expect(Math.abs(got.angles.shoulder_r - 80)).toBeLessThan(1e-6); // angles are rotation-invariant, so still exact
    expect(Math.abs(got.planes.shoulder_r - 60)).toBeLessThan(5);
  });

  it('keeps the previous value for limbs that cannot be seen', () => {
    const pose = restPose();
    pose.angles.shoulder_r = 120;
    const lm = poseToLandmarks(pose);
    const vis = new Array(33).fill(0.95);
    vis[14] = 0.1; // right elbow hidden
    const prev = restPose();
    prev.angles.shoulder_r = 77;
    expect(landmarksToPose(lm, { prev, vis }).angles.shoulder_r).toBe(77);
    expect(landmarksToPose(lm, { prev, vis: new Array(33).fill(0.95) }).angles.shoulder_r).toBeCloseTo(120, 5);
  });
});

describe('demo poses and ground contact', () => {
  const cfgOf = (key) => templates.find((t) => t.key === key).config;
  it('the demonstrated peak is the configured movement; only the active side moves', () => {
    const cfg = cfgOf('seated_shoulder_abduction');
    const [from, to] = cfg.demo.motion.shoulder;
    expect(demoPose(cfg, 'both', 0).angles.shoulder_r).toBeCloseTo(from, 9);
    expect(demoPose(cfg, 'both', 1).angles.shoulder_l).toBeCloseTo(to, 9);
    const right = demoPose(cfg, 'right', 1);
    expect(right.angles.shoulder_r).toBeCloseTo(to, 9);
    expect(right.angles.shoulder_l).toBeCloseTo(from, 9);
    expect(templateProfile(0)).toBe(0); expect(templateProfile(0.5)).toBe(1); expect(templateProfile(1)).toBeCloseTo(0, 12);
  });

  it('standing: feet on the floor; seated: thighs horizontal and still grounded', () => {
    const stand = restPose();
    stand.angles.hip_r = stand.angles.hip_l = stand.angles.knee_r = stand.angles.knee_l = 180; // fully straight legs
    const rootS = solveRoot(stand);
    expect(rootS[1]).toBeCloseTo(BODY.thigh + BODY.shank + BODY.ankleH, 9);
    const seated = demoPose(cfgOf('seated_shoulder_abduction'), 'both', 0);
    const fk = solveFK(seated);
    expect(fk.knee_r[1]).toBeCloseTo(0, 6); // thigh horizontal
    expect(fk.knee_r[2]).toBeCloseTo(BODY.thigh, 6);
    const root = solveRoot(seated);
    expect(root[1] + fk.ankle_r[1]).toBeCloseTo(BODY.ankleH, 9);
    // every template's whole motion keeps the lowest ankle on the floor and never sinks a joint below it
    for (const t of templates) for (const p of [0, 0.25, 0.5, 1]) {
      const pose = demoPose(t.config, t.config.default_side, p);
      const r = solveRoot(pose);
      const f = solveFK(pose);
      const lowest = Math.min(f.ankle_r[1], f.ankle_l[1]) + r[1];
      expect(lowest, `${t.key} @${p}`).toBeCloseTo(BODY.ankleH, 9);
      expect(f.knee_r[1] + r[1], `${t.key} knee @${p}`).toBeGreaterThan(0);
    }
  });
});

describe('recording a reference from camera frames', () => {
  it('fillGaps carries the last good value and reports the share of valid frames', () => {
    const r = fillGaps([NaN, NaN, 10, 12, NaN, NaN, 20]);
    expect(r.values).toEqual([10, 10, 10, 12, 12, 12, 20]);
    expect(r.validFraction).toBeCloseTo(3 / 7);
    expect(fillGaps([NaN, NaN]).validFraction).toBe(0);
  });

  it('three repetitions measured from landmarks become a reference with the right shape and range', () => {
    const t = templates.find((x) => x.key === 'shoulder_abduction');
    const fps = 30;
    const frames = { shoulder_r: [], shoulder_l: [] };
    const rep = 4000;
    for (let ms = 0; ms < 1000 + 3 * (rep + 1200); ms += 1000 / fps) {
      const phase = ms - 1000;
      const k = phase < 0 ? -1 : Math.floor(phase / (rep + 1200));
      const inRep = k >= 0 && phase - k * (rep + 1200) <= rep;
      const p = inRep ? templateProfile((phase - k * (rep + 1200)) / rep, 0.1) : 0;
      const lm = poseToLandmarks(demoPose(t.config, 'both', p));
      for (const key of Object.keys(frames)) frames[key].push(measureJoint(lm, null, key).angle);
    }
    const out = buildReference(frames, fps, ['shoulder_r', 'shoulder_l']);
    expect(out.ok).toBe(true);
    expect(out.reps).toBe(3);
    const peak = Math.max(...out.sequence_data.angles.shoulder_r);
    expect(peak).toBeGreaterThan(80);
    expect(peak).toBeLessThan(100);
    // each repetition lasted 4000 ms; the detected movement excludes the almost-still ends of the smooth start/stop
    expect(out.sequence_data.duration_ms).toBeGreaterThan(3300);
    expect(out.sequence_data.duration_ms).toBeLessThan(4300);
  });

  it('refuses a recording with no repetitions in it', () => {
    const flat = { shoulder_r: new Array(200).fill(12), shoulder_l: new Array(200).fill(12) };
    expect(buildReference(flat, 30, ['shoulder_r']).ok).toBe(false);
  });
});
