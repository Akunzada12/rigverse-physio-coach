// Joint-angle features, forward kinematics for the cartoon body, and retargeting (landmarks -> pose).
//
// Coordinate frames
//  * MediaPipe world landmarks ("MP"): metres, origin at the hip centre, y DOWN, x grows towards the image's right,
//    z is negative towards the camera.
//  * Avatar / three.js frame ("A"): y UP, +x = the patient's RIGHT side, +z = the direction the patient faces
//    (towards the viewer). The conversion is v_A = (-x, -y, -z) of v_MP and v_MP = (-x, -y, -z) of v_A.
//    A patient's right limb therefore appears on the viewer's right: the cartoon acts like a mirror.
//
// Pose = { angles: {shoulder_r.., elbow_.., hip_.., knee_..}  (interior angles, degrees, same definition as JOINTS),
//          planes: {shoulder_r, shoulder_l, hip_r, hip_l}      (0 = forward, 90 = sideways),
//          trunk_flex, trunk_side }                            (degrees; forward / towards the patient's right)
import { DEG, RAD, add, angle3, clamp, len, mid, mul, norm, qConj, qFromAxisAngle, qFromUnitVectors, qMul, qRotate, rotY, sub } from './math.js';

// MediaPipe BlazePose indices: [proximal, joint, distal]; the angle is measured at the joint.
export const JOINTS = {
  shoulder_r: [24, 12, 14], shoulder_l: [23, 11, 13],
  elbow_r: [12, 14, 16], elbow_l: [11, 13, 15],
  hip_r: [12, 24, 26], hip_l: [11, 23, 25],
  knee_r: [24, 26, 28], knee_l: [23, 25, 27],
};
export const TRUNK_LANDMARKS = [11, 12, 23, 24];
export const JOINT_NAMES = ['shoulder', 'elbow', 'hip', 'knee'];
export const ALL_KEYS = Object.keys(JOINTS);

export function expandJoints(names, side = 'both') {
  const sides = { both: ['r', 'l'], right: ['r'], left: ['l'] }[side];
  if (!sides) throw new Error(`unknown side: ${side}`);
  return names.flatMap((n) => sides.map((s) => `${n}_${s}`));
}

export function jointAngle(lm, key) {
  const [i, j, k] = JOINTS[key];
  return angle3(lm[i], lm[j], lm[k]);
}

/** Angle (deg) between the hip-centre -> shoulder-centre axis and vertical (MP frame, y down). */
export function trunkTilt(lm) {
  const v = sub(mid(lm[11], lm[12]), mid(lm[23], lm[24]));
  const n = len(v);
  if (n < 1e-9) return NaN;
  return Math.acos(clamp(-v[1] / n, -1, 1)) * RAD;
}

/** Landmark indices a joint needs for its angle (optionally replacing the hip by a vertical when it is not visible). */
export function requiredLandmarks(key, { verticalFallback = false, vis = null, minVis = 0.5 } = {}) {
  const [i, j, k] = JOINTS[key];
  if (verticalFallback && key.startsWith('shoulder') && vis && vis[i] < minVis) return [j, k];
  return [i, j, k];
}

/** Angle of one joint from MP world landmarks, with a validity flag derived from landmark visibility. */
export function measureJoint(lm, vis, key, { verticalFallback = false, minVis = 0.5 } = {}) {
  const [i, j, k] = JOINTS[key];
  const visOf = (n) => (vis ? vis[n] ?? 0 : 1);
  if (verticalFallback && key.startsWith('shoulder') && visOf(i) < minVis && visOf(j) >= minVis && visOf(k) >= minVis) {
    // proximal point = straight down (+y in MP) from the shoulder: elevation relative to the vertical
    const down = add(lm[j], [0, 1, 0]);
    return { angle: angle3(down, lm[j], lm[k]), vis: Math.min(visOf(j), visOf(k)), fallback: true };
  }
  const v = Math.min(visOf(i), visOf(j), visOf(k));
  const a = v >= minVis ? angle3(lm[i], lm[j], lm[k]) : NaN;
  return { angle: a, vis: v, fallback: false };
}

// ---------------------------------------------------------------------------------------- body model
// Shoulder and hip half-widths are equal and the hips are attached to the trunk frame on purpose: the
// shoulder-hip-elbow / shoulder-hip-knee angles then equal the commanded angles exactly, so
// "pose -> landmarks -> measured angle" round-trips (tested). Proportions are cartoonish.
export const BODY = {
  halfWidth: 0.16, torso: 0.5, neck: 0.16, headR: 0.17,
  upperArm: 0.3, foreArm: 0.27, thigh: 0.42, shank: 0.42, ankleH: 0.07, footLen: 0.2,
};

export function restPose() {
  return {
    angles: { shoulder_r: 10, shoulder_l: 10, elbow_r: 172, elbow_l: 172, hip_r: 178, hip_l: 178, knee_r: 178, knee_l: 178 },
    planes: { shoulder_r: 90, shoulder_l: 90, hip_r: 0, hip_l: 0 },
    trunk_flex: 0, trunk_side: 0,
  };
}

/** Per-joint-name base ({angles:{shoulder,elbow,hip,knee}, shoulder_plane, hip_plane}) -> full left/right pose. */
export function poseFromBase(base) {
  const p = restPose();
  for (const [name, v] of Object.entries(base.angles || {})) {
    p.angles[`${name}_r`] = v;
    p.angles[`${name}_l`] = v;
  }
  if (base.shoulder_plane != null) p.planes.shoulder_r = p.planes.shoulder_l = base.shoulder_plane;
  if (base.hip_plane != null) p.planes.hip_r = p.planes.hip_l = base.hip_plane;
  return p;
}

export const clonePose = (p) => ({ angles: { ...p.angles }, planes: { ...p.planes }, trunk_flex: p.trunk_flex, trunk_side: p.trunk_side });

export function trunkQuat(flexDeg, sideDeg) {
  const f = flexDeg * DEG;
  const s = sideDeg * DEG;
  return qFromUnitVectors([0, 1, 0], norm([Math.sin(s), Math.cos(s) * Math.cos(f), Math.cos(s) * Math.sin(f)]));
}

/** Direction of a limb (A frame, trunk-local) for elevation `elev` from "straight down", in plane `plane`. side: +1 right, -1 left. */
export function limbDir(elevDeg, planeDeg, side) {
  const th = elevDeg * DEG;
  const ps = planeDeg * DEG;
  return [side * Math.sin(th) * Math.sin(ps), -Math.cos(th), Math.sin(th) * Math.cos(ps)];
}

const SIDES = { r: 1, l: -1 };

/** Forward kinematics (A frame, pelvis at the origin). Also returns the world quaternion of every bone. */
export function solveFK(pose, B = BODY) {
  const tq = trunkQuat(pose.trunk_flex || 0, pose.trunk_side || 0);
  const shoulderC = qRotate(tq, [0, B.torso, 0]);
  const out = { trunkQ: tq, pelvis: [0, 0, 0], shoulderC, neck: add(shoulderC, qRotate(tq, [0, B.neck, 0])) };
  out.head = add(shoulderC, qRotate(tq, [0, B.neck + B.headR, 0]));
  for (const [s, sign] of Object.entries(SIDES)) {
    const sh = add(shoulderC, qRotate(tq, [sign * B.halfWidth, 0, 0]));
    const dArm = qRotate(tq, limbDir(pose.angles[`shoulder_${s}`], pose.planes[`shoulder_${s}`], sign));
    const qU = qFromUnitVectors([0, -1, 0], dArm);
    const elbow = add(sh, mul(dArm, B.upperArm));
    const flexE = 180 - pose.angles[`elbow_${s}`];
    const qF = qMul(qU, qFromAxisAngle([1, 0, 0], -flexE * DEG)); // forearm swings forward
    const wrist = add(elbow, mul(qRotate(qF, [0, -1, 0]), B.foreArm));
    const hip = qRotate(tq, [sign * B.halfWidth, 0, 0]); // hips lean with the trunk, so shoulder->hip is exactly the trunk axis
    const dLeg = qRotate(tq, limbDir(180 - pose.angles[`hip_${s}`], pose.planes[`hip_${s}`], sign));
    const qT = qFromUnitVectors([0, -1, 0], dLeg);
    const knee = add(hip, mul(dLeg, B.thigh));
    const flexK = 180 - pose.angles[`knee_${s}`];
    const qS = qMul(qT, qFromAxisAngle([1, 0, 0], flexK * DEG)); // shank swings backward
    const ankle = add(knee, mul(qRotate(qS, [0, -1, 0]), B.shank));
    Object.assign(out, {
      [`shoulder_${s}`]: sh, [`elbow_${s}`]: elbow, [`wrist_${s}`]: wrist, [`hip_${s}`]: hip, [`knee_${s}`]: knee, [`ankle_${s}`]: ankle,
      [`qUpper_${s}`]: qU, [`qFore_${s}`]: qF, [`qThigh_${s}`]: qT, [`qShank_${s}`]: qS,
    });
  }
  return out;
}

/** Where to put the pelvis so the lower of the two ankles rests on the floor, with that ankle planted at z = 0. */
export function solveRoot(pose, B = BODY) {
  const fk = solveFK(pose, B);
  const support = fk.ankle_r[1] <= fk.ankle_l[1] ? fk.ankle_r : fk.ankle_l;
  return [0, B.ankleH - support[1], -support[2]];
}

const toMP = (v) => [-v[0], -v[1], -v[2]];
const fromMP = toMP;
export { toMP, fromMP };

/** The 33 BlazePose landmarks (MP world frame) of a pose, as a camera would see it. `yawDeg` turns the patient. */
export function poseToLandmarks(pose, { yawDeg = 0, B = BODY } = {}) {
  const fk = solveFK(pose, B);
  const A = new Array(33).fill(null).map(() => [0, 0, 0]);
  const fwd = qRotate(fk.trunkQ, [0, 0, 1]);
  const lat = qRotate(fk.trunkQ, [1, 0, 0]);
  A[0] = add(fk.head, mul(fwd, B.headR * 0.9));
  A[2] = add(add(fk.head, mul(fwd, B.headR * 0.8)), add(mul(lat, 0.05), [0, 0.04, 0]));
  A[5] = add(add(fk.head, mul(fwd, B.headR * 0.8)), add(mul(lat, -0.05), [0, 0.04, 0]));
  A[7] = add(fk.head, mul(lat, B.headR));
  A[8] = add(fk.head, mul(lat, -B.headR));
  A[9] = add(fk.head, add(mul(fwd, B.headR * 0.8), [0, -0.05, 0]));
  A[10] = A[9];
  A[1] = A[3] = A[2]; A[4] = A[6] = A[5];
  for (const s of Object.keys(SIDES)) {
    // MediaPipe numbering: odd = the subject's left (11, 13, ...), even = the subject's right (12, 14, ...)
    const idx = (right, left) => (s === 'r' ? right : left);
    A[idx(12, 11)] = fk[`shoulder_${s}`];
    A[idx(14, 13)] = fk[`elbow_${s}`];
    A[idx(16, 15)] = fk[`wrist_${s}`];
    A[idx(24, 23)] = fk[`hip_${s}`];
    A[idx(26, 25)] = fk[`knee_${s}`];
    A[idx(28, 27)] = fk[`ankle_${s}`];
    const handDir = qRotate(fk[`qFore_${s}`], [0, -1, 0]);
    for (const n of [idx(18, 17), idx(20, 19), idx(22, 21)]) A[n] = add(fk[`wrist_${s}`], mul(handDir, 0.07));
    const shankDir = qRotate(fk[`qShank_${s}`], [0, -1, 0]);
    A[idx(30, 29)] = add(fk[`ankle_${s}`], [0, -0.03, -0.04]);
    A[idx(32, 31)] = add(add(fk[`ankle_${s}`], mul(shankDir, 0.02)), [0, -0.04, B.footLen * 0.6]);
  }
  return A.map((v) => toMP(yawDeg ? rotY(v, yawDeg * DEG) : v));
}

// ---------------------------------------------------------------------------------------- retargeting
const THETA_EPS = 20; // below this elevation the plane of a limb is undefined (noise), so the previous plane is kept

/**
 * Landmarks (MP world frame) -> pose, for the live cartoon mirror. `prev` supplies values for limbs that cannot be
 * measured (low visibility, or an undefined plane). The body's turn (yaw) is estimated from the shoulder/hip line and
 * removed, so a patient seen from the side still drives the cartoon in its own body frame.
 */
export function landmarksToPose(lmMP, { prev = null, vis = null, minVis = 0.5, yawHold = null } = {}) {
  const base = prev ? clonePose(prev) : restPose();
  const L = lmMP.map(fromMP);
  const hipsSeen = !vis || (vis[23] >= minVis && vis[24] >= minVis);
  const lat = hipsSeen ? sub(L[24], L[23]) : sub(L[12], L[11]); // patient's left -> right; the hip line does not tilt with a trunk lean
  let yaw = yawHold ?? 0;
  if (Math.hypot(lat[0], lat[2]) > 0.12) yaw = Math.atan2(-lat[2], lat[0]);
  if (Math.abs(yaw) > 100 * DEG) yaw = yawHold ?? 0;
  const R = L.map((v) => rotY(v, -yaw));
  const ok = (...ids) => !vis || ids.every((i) => (vis[i] ?? 0) >= minVis);
  const out = base;
  out.yaw = yaw / DEG;

  if (ok(11, 12, 23, 24)) {
    const u = norm(sub(mid(R[11], R[12]), mid(R[23], R[24])));
    out.trunk_side = Math.asin(clamp(u[0], -1, 1)) * RAD;
    out.trunk_flex = Math.atan2(u[2], u[1]) * RAD;
  }
  const tqInv = qConj(trunkQuat(out.trunk_flex, out.trunk_side));
  for (const [s, sign] of Object.entries(SIDES)) {
    const ids = s === 'r' ? { sh: 12, el: 14, wr: 16, hp: 24, kn: 26, an: 28 } : { sh: 11, el: 13, wr: 15, hp: 23, kn: 25, an: 27 };
    if (ok(ids.sh, ids.el)) {
      const d = qRotate(tqInv, norm(sub(R[ids.el], R[ids.sh])));
      const theta = Math.acos(clamp(-d[1], -1, 1)) * RAD;
      out.angles[`shoulder_${s}`] = theta;
      if (theta > THETA_EPS) out.planes[`shoulder_${s}`] = Math.atan2(sign * d[0], d[2]) * RAD;
    }
    if (ok(ids.sh, ids.el, ids.wr)) out.angles[`elbow_${s}`] = angle3(R[ids.sh], R[ids.el], R[ids.wr]);
    if (ok(ids.hp, ids.kn)) {
      const d = qRotate(tqInv, norm(sub(R[ids.kn], R[ids.hp])));
      const elev = Math.acos(clamp(-d[1], -1, 1)) * RAD;
      out.angles[`hip_${s}`] = 180 - elev;
      if (elev > THETA_EPS) out.planes[`hip_${s}`] = Math.atan2(sign * d[0], d[2]) * RAD;
    }
    if (ok(ids.hp, ids.kn, ids.an)) out.angles[`knee_${s}`] = angle3(R[ids.hp], R[ids.kn], R[ids.an]);
  }
  for (const k of Object.keys(out.angles)) if (!Number.isFinite(out.angles[k])) out.angles[k] = base.angles[k];
  return out;
}
