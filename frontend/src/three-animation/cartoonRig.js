// The cartoon instructor: a procedural, toon-shaded character built from primitives (no external model files).
// Bones are driven by the engine's forward kinematics (src/engine/skeleton.js), so the demonstration, the therapist's
// recorded reference and the live mirror all use one and the same mapping from angles to a posture.
import * as THREE from 'three';
import { qConj, qMul } from '../engine/math.js';
import { BODY, restPose, solveFK, solveRoot } from '../engine/skeleton.js';
import { CHARACTERS } from './proportions.js';

const SIDES = { r: 1, l: -1 };
const q = (a) => new THREE.Quaternion(a[0], a[1], a[2], a[3]);

export const STAGES = {
  light: { floor: 0xe6ebf0, ring: 0xc3ccd6, shadow: 0x13202f, shadowOpacity: 0.16, chair: 0xb98f63, outline: 0x1a2633, highlight: 0xe39a1c, bone: 0x0d7268 },
  dark: { floor: 0x1b2f46, ring: 0x35506e, shadow: 0x000000, shadowOpacity: 0.36, chair: 0xb98f63, outline: 0x07101b, highlight: 0xf5b13d, bone: 0x8df0e0 },
};

let GRADIENT = null;
function gradient() {
  if (!GRADIENT) {
    GRADIENT = new THREE.DataTexture(new Uint8Array([120, 190, 235, 255]), 4, 1, THREE.RedFormat);
    GRADIENT.minFilter = GRADIENT.magFilter = THREE.NearestFilter;
    GRADIENT.needsUpdate = true;
  }
  return GRADIENT;
}
const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: gradient() });

/** A mesh with an inverted-hull outline (the classic cartoon edge). */
function part(geometry, material, { outline = 1.08, outlineMat = null } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  if (outline && outlineMat) {
    const o = new THREE.Mesh(geometry, outlineMat);
    o.scale.setScalar(outline);
    o.userData.isOutline = true;
    mesh.add(o);
  }
  return mesh;
}
const capsule = (r, length) => new THREE.CapsuleGeometry(r, Math.max(length - 2 * r, 0.001), 6, 14);

const SKELETON_JOINTS = ['r', 'l'].flatMap((s) => ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'].map((j) => `${j}_${s}`));
const SKELETON = [['shoulder_r', 'shoulder_l'], ['hip_r', 'hip_l'], ['pelvis', 'neck'], ['neck', 'head'],
  ...['r', 'l'].flatMap((s) => [['shoulder', 'elbow'], ['elbow', 'wrist'], ['hip', 'knee'], ['knee', 'ankle']].map(([a, b]) => [`${a}_${s}`, `${b}_${s}`]))];

export class CartoonRig {
  /** `character`: one of proportions.js CHARACTERS (body + look). `stage`: 'light' | 'dark' surroundings. */
  constructor({ character = CHARACTERS.standard, stage = 'light' } = {}) {
    this.body = character.body;
    this.look = character.look;
    this.stage = STAGES[stage] || STAGES.light;
    this.group = new THREE.Group(); // add this to a scene
    this.root = new THREE.Group(); // = pelvis position (solved so the lowest foot is on the floor)
    this.trunk = new THREE.Group(); // rotates with the trunk lean; shoulders AND hips are attached to it
    this.group.add(this.root);
    this.root.add(this.trunk);
    this.limbs = {}; // joint key -> meshes (kept for tests/tinting)
    this.markers = {}; // joint key -> glowing ball drawn at the joint
    this.parts = { arm: {}, leg: {} };
    this.highlighted = new Set();
    this.seatRoot = null; // seated: the pelvis stays on the chair; only the limbs move
    this.disposables = [];
    this.outlineMat = new THREE.MeshBasicMaterial({ color: this.stage.outline, side: THREE.BackSide });
    this.disposables.push(this.outlineMat);
    this._build();
    this._buildEnvironment();
    this._buildSkeleton();
    this.applyPose(restPose());
  }

  _part(geometry, material, opts = {}) {
    return part(geometry, material, { ...opts, outlineMat: this.outlineMat });
  }

  _mat(color) {
    const m = toon(color);
    this.disposables.push(m);
    return m;
  }

  _build() {
    const { skin, hair, shirt, pants, shoes, trim, hairStyle } = this.look;
    const B = this.body;
    const W = B.halfWidth / BODY.halfWidth; // chest and hips follow the shoulder width
    // torso + pelvis
    const torso = this._part(capsule(0.2 * W, B.torso + 0.14), this._mat(shirt));
    torso.scale.set(1.0, 1, 0.72);
    torso.position.set(0, B.torso / 2, 0);
    this.trunk.add(torso);
    const pelvis = this._part(new THREE.SphereGeometry(0.2 * W, 18, 14), this._mat(pants));
    pelvis.scale.set(1.0, 0.7, 0.78);
    this.trunk.add(pelvis);
    // neck + head
    const neck = this._part(new THREE.CylinderGeometry(0.06, 0.07, B.neck, 12), this._mat(skin), { outline: 1.12 });
    neck.position.set(0, B.torso + B.neck / 2 - 0.02, 0);
    this.trunk.add(neck);
    const head = new THREE.Group();
    head.position.set(0, B.torso + B.neck + B.headR - 0.02, 0);
    this.trunk.add(head);
    head.add(this._part(new THREE.SphereGeometry(B.headR, 28, 20), this._mat(skin)));
    const cap = this._part(new THREE.SphereGeometry(B.headR * 1.04, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), this._mat(hair), { outline: 1.05 });
    cap.rotation.x = -0.35;
    head.add(cap);
    // the face scales with the head, so the big-headed body keeps the same expression
    const k = B.headR / BODY.headR;
    const skinMat = this._mat(skin);
    const hairMat = this._mat(hair);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const dark = new THREE.MeshBasicMaterial({ color: 0x1b1b1b });
    this.disposables.push(white, dark);
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03 * k, 14, 12), white);
      eye.scale.set(0.9, 1.15, 0.6);
      eye.position.set(sx * 0.062 * k, 0.012 * k, B.headR * 0.9);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.018 * k, 12, 10), dark);
      pupil.position.set(-sx * 0.003 * k, -0.002 * k, 0.018 * k);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0055 * k, 8, 6), white);
      glint.position.set(0.006 * k, 0.007 * k, 0.034 * k);
      eye.add(pupil, glint);
      head.add(eye);
      this.eyes.push(eye);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.007 * k, 0.034 * k, 4, 8), hairMat);
      brow.rotation.z = Math.PI / 2 + sx * 0.12;
      brow.position.set(sx * 0.064 * k, 0.064 * k, B.headR * 0.93);
      head.add(brow);
      const ear = this._part(new THREE.SphereGeometry(0.034 * k, 12, 10), skinMat, { outline: 1.14 });
      ear.scale.set(0.6, 1, 0.8);
      ear.position.set(sx * B.headR * 0.99, -0.006 * k, 0);
      head.add(ear);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.017 * k, 12, 10), skinMat);
    nose.position.set(0, -0.022 * k, B.headR * 1.0);
    head.add(nose);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.036 * k, 0.006 * k, 6, 18, Math.PI * 0.8), dark);
    mouth.rotation.z = Math.PI * 1.1;
    mouth.position.set(0, -0.054 * k, B.headR * 0.94);
    head.add(mouth);
    if (hairStyle === 'bun') {
      const bun = this._part(new THREE.SphereGeometry(0.075 * k, 14, 12), hairMat);
      bun.position.set(0, B.headR * 1.05, -B.headR * 0.45);
      head.add(bun);
    } else if (hairStyle === 'tuft') {
      for (const [x, r2, tilt] of [[-0.05, 0.05, 0.5], [0, 0.06, 0], [0.05, 0.05, -0.5]]) {
        const tuft = this._part(new THREE.ConeGeometry(r2 * 0.62 * k, r2 * 1.5 * k, 10), hairMat);
        tuft.position.set(x * k, B.headR * 1.08, 0.01 * k);
        tuft.rotation.z = tilt;
        head.add(tuft);
      }
    }
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.018, 8, 22), this._mat(trim));
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, B.torso + 0.052, 0);
    this.trunk.add(collar);
    this.head = head;

    for (const [s, sign] of Object.entries(SIDES)) {
      // ---- arm: shoulder joint (child of trunk) -> upper arm -> elbow -> forearm -> hand
      const shoulder = new THREE.Group();
      shoulder.position.set(sign * B.halfWidth, B.torso, 0);
      this.trunk.add(shoulder);
      const ball = this._part(new THREE.SphereGeometry(0.075, 14, 12), this._mat(shirt));
      shoulder.add(ball);
      const upper = new THREE.Group();
      shoulder.add(upper);
      const um = this._part(capsule(0.058, B.upperArm + 0.04), this._mat(shirt));
      um.position.y = -B.upperArm / 2;
      upper.add(um);
      const elbow = new THREE.Group();
      elbow.position.y = -B.upperArm;
      upper.add(elbow);
      const fm = this._part(capsule(0.05, B.foreArm + 0.03), this._mat(skin));
      fm.position.y = -B.foreArm / 2;
      elbow.add(fm);
      const hand = this._part(new THREE.SphereGeometry(0.062, 14, 12), this._mat(skin));
      hand.position.y = -B.foreArm - 0.01;
      elbow.add(hand);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.035, 4, 8), hand.material);
      thumb.position.set(-sign * 0.045, -0.002, 0.036);
      thumb.rotation.z = sign * 0.5;
      hand.add(thumb);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.012, 8, 18), this._mat(trim));
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -B.upperArm + 0.045;
      upper.add(cuff);
      this.parts.arm[s] = { upper, elbow };
      this._marker(`shoulder_${s}`, upper);
      this._marker(`elbow_${s}`, elbow);
      this.limbs[`shoulder_${s}`] = [um, ball];
      this.limbs[`elbow_${s}`] = [fm, hand];

      // ---- leg: hip joint (child of trunk) -> thigh -> knee -> shank -> foot
      const hip = new THREE.Group();
      hip.position.set(sign * B.halfWidth, 0, 0);
      this.trunk.add(hip);
      const thigh = new THREE.Group();
      hip.add(thigh);
      const tm = this._part(capsule(0.085, B.thigh + 0.05), this._mat(pants));
      tm.position.y = -B.thigh / 2;
      thigh.add(tm);
      const knee = new THREE.Group();
      knee.position.y = -B.thigh;
      thigh.add(knee);
      const sm = this._part(capsule(0.07, B.shank + 0.04), this._mat(pants));
      sm.position.y = -B.shank / 2;
      knee.add(sm);
      const foot = new THREE.Group(); // counter-rotated each frame so the foot stays flat in the world
      foot.position.y = -B.shank;
      knee.add(foot);
      const shoe = this._part(capsule(0.06, B.footLen), this._mat(shoes));
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.0, B.footLen * 0.28);
      shoe.scale.set(1.15, 1, 0.8);
      foot.add(shoe);
      this.parts.leg[s] = { thigh, knee, foot };
      this._marker(`hip_${s}`, thigh);
      this._marker(`knee_${s}`, knee);
      this.limbs[`hip_${s}`] = [tm];
      this.limbs[`knee_${s}`] = [sm];
    }
  }

  _marker(key, parent) {
    const mat = new THREE.MeshBasicMaterial({ color: this.stage.highlight, transparent: true, opacity: 0.5, depthTest: false });
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.066, 20, 14), mat);
    m.renderOrder = 10;
    m.visible = false;
    parent.add(m);
    this.markers[key] = m;
    this.disposables.push(mat);
  }

  _buildEnvironment() {
    const floorMat = new THREE.MeshToonMaterial({ color: this.stage.floor, gradientMap: gradient() });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.5, 56), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.002;
    this.group.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.46, 1.5, 56), new THREE.MeshBasicMaterial({ color: this.stage.ring, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    this.group.add(ring);
    const shadowMat = new THREE.MeshBasicMaterial({ color: this.stage.shadow, transparent: true, opacity: this.stage.shadowOpacity, depthWrite: false });
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.36, 28), shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.001;
    this.group.add(this.shadow);
    this.disposables.push(floorMat, shadowMat, ring.material);

    const wood = this._mat(this.stage.chair);
    this.chair = new THREE.Group();
    const seat = this._part(new THREE.BoxGeometry(0.46, 0.05, 0.46), wood, { outline: 1.04 });
    const back = this._part(new THREE.BoxGeometry(0.46, 0.5, 0.04), wood, { outline: 1.04 });
    this.chair.add(seat, back);
    this.chairParts = { seat, back };
    for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) {
      const leg = this._part(new THREE.BoxGeometry(0.035, 1, 0.035), wood, { outline: 1.1 });
      leg.userData.chairLeg = [x, z];
      this.chair.add(leg);
    }
    this.chair.visible = false;
    this.group.add(this.chair);
  }

  /** Bone lines and joint dots drawn over the character: the same skeleton the comparison uses. Hidden by default. */
  _buildSkeleton() {
    const mat = new THREE.LineBasicMaterial({ color: this.stage.bone, depthTest: false, transparent: true });
    const dots = new THREE.PointsMaterial({ color: this.stage.bone, size: 0.06, depthTest: false, transparent: true });
    this.disposables.push(mat, dots);
    const buf = (n) => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.skeleton = new THREE.Group();
    this.skeletonLines = new THREE.LineSegments(buf(SKELETON.length * 2), mat);
    this.skeletonDots = new THREE.Points(buf(SKELETON_JOINTS.length), dots);
    this.skeleton.add(this.skeletonLines, this.skeletonDots);
    this.skeleton.visible = false;
    this.skeletonLines.renderOrder = this.skeletonDots.renderOrder = 20;
    this.skeletonLines.frustumCulled = this.skeletonDots.frustumCulled = false;
    this.group.add(this.skeleton);
  }

  setSkeleton(on) {
    this.skeleton.visible = !!on;
    this.group.traverse((o) => { // the body turns translucent so the bones can be read
      if (!o.material || o.material === this.skeletonLines.material || o.material === this.skeletonDots.material || !o.material.isMeshToonMaterial) return;
      if (!this.trunk.getObjectById(o.id)) return;
      o.material.transparent = !!on;
      o.material.opacity = on ? 0.38 : 1;
      o.material.needsUpdate = true;
    });
    this.outlineMat.visible = !on;
    if (this.pose) this.applyPose(this.pose);
  }

  _updateSkeleton(fk, root) {
    if (!this.skeleton.visible) return;
    const put = (attr, i, p) => attr.setXYZ(i, p[0] + root[0], p[1] + root[1], p[2] + root[2]);
    const lines = this.skeletonLines.geometry.attributes.position;
    SKELETON.forEach(([a, b], i) => { put(lines, i * 2, fk[a]); put(lines, i * 2 + 1, fk[b]); });
    lines.needsUpdate = true;
    const dots = this.skeletonDots.geometry.attributes.position;
    SKELETON_JOINTS.forEach((j, i) => put(dots, i, fk[j]));
    dots.needsUpdate = true;
  }

  /** Show the chair under the pelvis (seated exercises); `basePose` is the posture at the start of the exercise. */
  setPosture(posture, basePose = restPose(), { fixedPelvis = posture === 'seated' } = {}) {
    this.chair.visible = posture === 'seated';
    this.seatRoot = this.chair.visible && fixedPelvis ? solveRoot(basePose, this.body) : null; // null: the pelvis follows the planted foot (e.g. sit to stand)
    const root = solveRoot(basePose, this.body);
    if (!this.chair.visible) return;
    const seatTop = root[1] - 0.105;
    this.chairParts.seat.position.set(0, seatTop - 0.025, root[2] + 0.03);
    this.chairParts.back.position.set(0, seatTop + 0.26, root[2] - 0.2);
    for (const c of this.chair.children) {
      if (c.userData.chairLeg) {
        c.scale.y = seatTop - 0.05;
        c.position.set(c.userData.chairLeg[0], (seatTop - 0.05) / 2, root[2] + 0.03 + c.userData.chairLeg[1]);
      }
    }
  }

  /** Pose the character (see engine/skeleton.js for the pose format). */
  applyPose(pose) {
    this.pose = pose;
    const fk = solveFK(pose, this.body);
    const root = this.seatRoot || solveRoot(pose, this.body);
    this.root.position.set(root[0], root[1], root[2]);
    this.trunk.quaternion.copy(q(fk.trunkQ));
    const trunkInv = qConj(fk.trunkQ);
    for (const s of Object.keys(SIDES)) {
      this.parts.arm[s].upper.quaternion.copy(q(qMul(trunkInv, fk[`qUpper_${s}`])));
      this.parts.arm[s].elbow.quaternion.copy(q(qMul(qConj(fk[`qUpper_${s}`]), fk[`qFore_${s}`])));
      this.parts.leg[s].thigh.quaternion.copy(q(qMul(trunkInv, fk[`qThigh_${s}`])));
      this.parts.leg[s].knee.quaternion.copy(q(qMul(qConj(fk[`qThigh_${s}`]), fk[`qShank_${s}`])));
      this.parts.leg[s].foot.quaternion.copy(q(qConj(fk[`qShank_${s}`]))); // flat on the floor in world space
    }
    this.shadow.position.set(0, 0.001, this.seatRoot ? root[2] + 0.3 : root[2]);
    this._updateSkeleton(fk, root);
    this.group.updateMatrixWorld(true);
  }

  setEyesClosed(closed) { for (const eye of this.eyes) eye.scale.y = closed ? 0.12 : 1.15; }

  /** Joints to draw attention to (e.g. ['shoulder_r', 'shoulder_l']); a glowing ball pulses at each until cleared. */
  setHighlight(keys = []) {
    this.highlighted = new Set(keys);
    for (const [key, m] of Object.entries(this.markers)) {
      m.visible = this.highlighted.has(key);
      m.scale.setScalar(1);
    }
  }

  /** Call every frame (seconds). With reduced motion the markers are steady instead of pulsing. */
  update(timeSec, { reduceMotion = false } = {}) {
    for (const key of this.highlighted) {
      this.markers[key].scale.setScalar(reduceMotion ? 1.1 : 1 + 0.25 * Math.sin(timeSec * 5));
    }
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
    this.disposables.forEach((m) => m.dispose());
  }
}
