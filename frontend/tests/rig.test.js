// The cartoon's bones must end up exactly where the engine's forward kinematics says they are, and the character
// must stand on the floor. This is what makes "demonstration" and "live mirror" trustworthy.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CartoonRig } from '../src/three-animation/cartoonRig.js';
import { DemoPlayer, LiveMirror, highlightKeys, pelvisOnChair, setupPosture } from '../src/three-animation/demoPlayer.js';
import { demoPose, templateProfile } from '../src/engine/demoPose.js';
import { BODY, clonePose, landmarksToPose, poseFromBase, poseToLandmarks, restPose, solveFK, solveRoot } from '../src/engine/skeleton.js';
import templates from './fixtures/templates.json';

const wp = (o) => o.getWorldPosition(new THREE.Vector3());
const near = (v, a, eps = 1e-5) => expect([v.x, v.y, v.z].map((x, i) => Math.abs(x - a[i])).every((d) => d < eps), `${[v.x, v.y, v.z]} vs ${a}`).toBe(true);

function check(rig, pose) {
  rig.applyPose(pose);
  const fk = solveFK(pose);
  const root = rig.seatRoot || solveRoot(pose);
  const at = (p) => [p[0] + root[0], p[1] + root[1], p[2] + root[2]];
  for (const s of ['r', 'l']) {
    near(wp(rig.parts.arm[s].upper), at(fk[`shoulder_${s}`]));
    near(wp(rig.parts.arm[s].elbow), at(fk[`elbow_${s}`]));
    near(wp(rig.parts.leg[s].thigh), at(fk[`hip_${s}`]));
    near(wp(rig.parts.leg[s].knee), at(fk[`knee_${s}`]));
    near(wp(rig.parts.leg[s].foot), at(fk[`ankle_${s}`]));
    // the wrist: the hand mesh sits 0.01 m beyond it along the forearm
    const hand = rig.parts.arm[s].elbow.children.find((c) => c.position.y < -BODY.foreArm + 0.02 && !c.userData.isOutline && c.geometry.type === 'SphereGeometry');
    const wrist = new THREE.Vector3(...at(fk[`wrist_${s}`]));
    const dir = wrist.clone().sub(new THREE.Vector3(...at(fk[`elbow_${s}`]))).normalize();
    expect(wp(hand).distanceTo(wrist.addScaledVector(dir, 0.01))).toBeLessThan(1e-5);
    // feet are flat: the foot's world rotation is the identity
    const q = rig.parts.leg[s].foot.getWorldQuaternion(new THREE.Quaternion());
    expect(Math.abs(q.w)).toBeGreaterThan(1 - 1e-9);
  }
}

describe('cartoon rig', () => {
  const rig = new CartoonRig();

  it('matches forward kinematics for the rest pose and awkward poses', () => {
    rig.setPosture('standing');
    check(rig, restPose());
    const p = restPose();
    Object.assign(p.angles, { shoulder_r: 150, shoulder_l: 95, elbow_r: 90, elbow_l: 120, hip_r: 100, hip_l: 150, knee_r: 70, knee_l: 140 });
    Object.assign(p.planes, { shoulder_r: 30, shoulder_l: 100, hip_r: 20, hip_l: 60 });
    p.trunk_flex = 18;
    p.trunk_side = -12;
    check(rig, p);
  });

  it.each(templates.map((t) => [t.key, t]))('%s: every demonstration frame matches forward kinematics and the feet are on the floor', (_k, t) => {
    setupPosture(rig, t);
    for (let i = 0; i <= 10; i++) {
      const pose = demoPose(t.config, t.config.default_side, templateProfile(i / 10, t.config.demo.hold));
      check(rig, pose);
      const fk = solveFK(pose);
      const root = rig.seatRoot || solveRoot(pose);
      const lowest = Math.min(fk.ankle_r[1], fk.ankle_l[1]) + root[1];
      if (t.posture === 'standing') expect(lowest).toBeCloseTo(BODY.ankleH, 6); // standing: a foot is always on the floor
      else if (pelvisOnChair(t)) expect(lowest).toBeGreaterThanOrEqual(BODY.ankleH - 1e-9); // seated: the foot may lift but never sinks
      else expect(lowest).toBeCloseTo(BODY.ankleH, 6); // sit to stand: feet stay planted
    }
  });

  it('puts a chair under a seated exercise and none under a standing one', () => {
    const seated = templates.find((t) => t.posture === 'seated');
    const standing = templates.find((t) => t.posture === 'standing');
    rig.setPosture(seated.posture, poseFromBase(seated.config.demo.base));
    expect(rig.chair.visible).toBe(true);
    const seatTop = rig.chairParts.seat.position.y + 0.025;
    const pelvisY = solveRoot(poseFromBase(seated.config.demo.base))[1];
    expect(seatTop).toBeLessThan(pelvisY);
    expect(seatTop).toBeGreaterThan(pelvisY - 0.2); // sitting on it, not floating or sunk through it
    rig.setPosture(standing.posture);
    expect(rig.chair.visible).toBe(false);
    expect(rig.seatRoot).toBeNull();
  });

  it('highlights only the joints it is told to, and pulses without NaN', () => {
    rig.setHighlight(['knee_r']);
    expect(rig.markers.knee_r.visible).toBe(true);
    expect(rig.markers.knee_l.visible).toBe(false);
    rig.update(1.3);
    expect(Number.isFinite(rig.markers.knee_r.scale.x)).toBe(true);
    rig.update(1.3, { reduceMotion: true });
    expect(rig.markers.knee_r.scale.x).toBe(1.1); // steady, no pulsing
    rig.setHighlight([]);
    expect(rig.markers.knee_r.visible).toBe(false);
    // the marker sits exactly on the joint
    rig.setPosture('standing');
    rig.applyPose(restPose());
    expect(wp(rig.markers.knee_r).distanceTo(wp(rig.parts.leg.r.knee))).toBeLessThan(1e-9);
    const t = templates.find((x) => x.key === 'shoulder_abduction');
    expect(highlightKeys(t.config, 'right')).toEqual(['shoulder_r']);
    expect(highlightKeys(t.config, 'both').sort()).toEqual(['shoulder_l', 'shoulder_r']);
  });
});

describe('seated posture', () => {
  it('only the exercises that really lift the body let the pelvis leave the chair', () => {
    const fixed = templates.filter((t) => pelvisOnChair(t)).map((t) => t.key).sort();
    expect(fixed).toEqual(['seated_elbow_flexion', 'seated_knee_extension', 'seated_shoulder_abduction', 'seated_shoulder_flexion']);
    const sts = templates.find((t) => t.key === 'sit_to_stand');
    const rig = new CartoonRig();
    setupPosture(rig, sts);
    expect(rig.chair.visible).toBe(true);
    rig.applyPose(demoPose(sts.config, 'both', 0));
    const y0 = wp(rig.parts.leg.r.thigh).y;
    rig.applyPose(demoPose(sts.config, 'both', 1));
    expect(wp(rig.parts.leg.r.thigh).y - y0).toBeGreaterThan(0.2); // the body really rises
  });

  it('keeps the pelvis on the chair while the knee extends', () => {
    const rig = new CartoonRig();
    const t = templates.find((x) => x.key === 'seated_knee_extension');
    setupPosture(rig, t);
    rig.applyPose(demoPose(t.config, 'both', 0));
    const p0 = wp(rig.parts.leg.r.thigh).clone();
    rig.applyPose(demoPose(t.config, 'both', 1));
    expect(wp(rig.parts.leg.r.thigh).distanceTo(p0)).toBeLessThan(1e-9);
    const chairSeatTop = rig.chairParts.seat.position.y + 0.025;
    expect(p0.y - chairSeatTop).toBeGreaterThan(0.05);
    expect(p0.y - chairSeatTop).toBeLessThan(0.15);
  });
});

describe('demo player', () => {
  it('plays a demonstration once, calls back, and returns to the start posture', () => {
    const rig = new CartoonRig();
    const player = new DemoPlayer(rig);
    const t = templates.find((x) => x.key === 'seated_knee_extension');
    let done = 0;
    let moved = 0;
    const start = new CartoonRig();
    start.applyPose(demoPose(t.config, 'both', 0));
    player.playDemo(t, 'both', { onDone: () => done++ });
    for (let i = 0; i < 400 && !done; i++) {
      player.update(1 / 30);
      moved = Math.max(moved, rig.parts.leg.r.knee.quaternion.angleTo(start.parts.leg.r.knee.quaternion));
    }
    expect(moved).toBeGreaterThan(0.5); // the knee really extended during the demonstration
    expect(done).toBe(1);
    expect(player.mode).toBe('idle');
    player.update(1);
    expect(done).toBe(1); // not called twice
    check(rig, demoPose(t.config, 'both', 0));
    expect(rig.parts.leg.r.knee.quaternion.angleTo(start.parts.leg.r.knee.quaternion)).toBeLessThan(1e-6);
  });

  it('plays the approved reference when one is given (what the therapist approved is what is shown)', () => {
    const rig = new CartoonRig();
    const player = new DemoPlayer(rig);
    const t = templates.find((x) => x.key === 'shoulder_abduction');
    const n = 50;
    const curve = Array.from({ length: n }, (_, i) => 10 + 120 * Math.sin((Math.PI * i) / (n - 1))); // reaches 130, more than the template (90)
    const sequence = { angles: { shoulder_r: curve, shoulder_l: curve }, duration_ms: 2000 };
    player.playDemo(t, 'both', { sequence });
    let top = 0;
    for (let i = 0; i < 200; i++) {
      player.update(1 / 30);
      const d = new THREE.Vector3(0, -1, 0).applyQuaternion(rig.parts.arm.r.upper.getWorldQuaternion(new THREE.Quaternion()));
      top = Math.max(top, (Math.acos(-d.y) * 180) / Math.PI);
    }
    expect(top).toBeGreaterThan(125);
  });

  it('uses the side given: a right-side exercise does not move the left limb', () => {
    const rig = new CartoonRig();
    const player = new DemoPlayer(rig);
    const t = templates.find((x) => x.key === 'shoulder_abduction');
    player.playDemo(t, 'right');
    for (let i = 0; i < 130; i++) player.update(1 / 30); // about the top of the movement
    const q = rig.parts.arm.l.upper.quaternion;
    const base = new CartoonRig();
    base.applyPose(poseFromBase(t.config.demo.base));
    expect(q.angleTo(base.parts.arm.l.upper.quaternion)).toBeLessThan(1e-6);
    expect(rig.parts.arm.r.upper.quaternion.angleTo(base.parts.arm.r.upper.quaternion)).toBeGreaterThan(0.3);
  });
});

describe('live mirror', () => {
  it('turns landmarks of a posed body back into the same posed cartoon', () => {
    const mirror = new LiveMirror();
    const rig = new CartoonRig();
    const target = clonePose(restPose());
    Object.assign(target.angles, { shoulder_r: 80, shoulder_l: 80, knee_r: 120, knee_l: 120 });
    target.planes.shoulder_r = target.planes.shoulder_l = 90;
    const lm = poseToLandmarks(target);
    const vis = lm.map(() => 1);
    let pose;
    for (let i = 0; i < 90; i++) pose = mirror.update(lm, vis, i / 30);
    rig.applyPose(pose);
    const want = new CartoonRig();
    want.applyPose(target);
    for (const s of ['r', 'l']) {
      expect(wp(rig.parts.arm[s].elbow).distanceTo(wp(want.parts.arm[s].elbow))).toBeLessThan(0.02);
      expect(wp(rig.parts.leg[s].knee).distanceTo(wp(want.parts.leg[s].knee))).toBeLessThan(0.02);
    }
  });

  it('keeps the last pose when a limb cannot be seen instead of jumping', () => {
    const mirror = new LiveMirror();
    const target = clonePose(restPose());
    target.angles.shoulder_r = 90;
    const lm = poseToLandmarks(target);
    const vis = lm.map(() => 1);
    for (let i = 0; i < 30; i++) mirror.update(lm, vis, i / 30);
    const before = mirror.pose.angles.shoulder_r;
    const hidden = vis.slice();
    hidden[14] = 0.05;
    hidden[12] = 0.05;
    const after = mirror.update(lm, hidden, 1.1).angles.shoulder_r;
    expect(Math.abs(after - before)).toBeLessThan(1);
    expect(Object.values(mirror.pose.angles).every(Number.isFinite)).toBe(true);
  });
});
