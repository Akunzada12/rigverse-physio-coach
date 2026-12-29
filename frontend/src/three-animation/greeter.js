// The coach on the sign-in and registration pages. It takes the place of DemoPlayer in a SceneManager (same mode / paused / update / setRig)
// and eases between a few postures chosen by the form:
//   practise  repeats the sample movement          attend   stands and looks at the field being filled in
//   hide      covers its eyes (password)           refuse   shakes its head (wrong password)
//   cheer     raises both arms (signed in)
import { demoPose, templateProfile } from '../engine/demoPose.js';
import { clonePose, limbDir, poseFromBase, restPose, solveFK } from '../engine/skeleton.js';

const RATE = 7; // how quickly a posture is reached, 1/s
const clamp = (v, m) => Math.max(-m, Math.min(m, v));

/** Arm angles that bring both hands in front of the eyes, found for each body because arm and head lengths differ. */
export function coverEyesPose(body) {
  const k = body.headR / 0.16;
  const target = [0.062 * k, body.torso + body.neck + body.headR, body.headR + 0.05];
  const poseOf = ([elev, plane, elbow]) => {
    const p = restPose();
    for (const s of ['r', 'l']) { p.angles[`shoulder_${s}`] = elev; p.planes[`shoulder_${s}`] = plane; p.angles[`elbow_${s}`] = elbow; }
    return p;
  };
  const miss = (x) => { const w = solveFK(poseOf(x), body).wrist_r; return Math.hypot(w[0] - target[0], w[1] - target[1], w[2] - target[2]); };
  let best = [95, 0, 50];
  let d = miss(best);
  for (let step = 24; step > 0.5;) {
    let better = false;
    for (let i = 0; i < 3; i++) {
      for (const dir of [step, -step]) {
        const x = [...best];
        x[i] += dir;
        if (x[0] < 20 || x[0] > 150 || x[1] < -60 || x[1] > 90 || x[2] < 25 || x[2] > 172) continue;
        const dx = miss(x);
        if (dx < d - 1e-6) { best = x; d = dx; better = true; }
      }
    }
    if (!better) step /= 2;
  }
  return poseOf(best);
}

export class Greeter {
  constructor(rig, exercise, { reduceMotion = false, onFrame = null } = {}) {
    Object.assign(this, { exercise, reduceMotion, onFrame, mode: 'live', mood: 'practise', paused: reduceMotion });
    this.t = reduceMotion ? 0.5 : 0; // a still shows the movement, not the resting posture
    this.clock = 0;
    this.since = 0;
    this.gaze = { yaw: 0, pitch: 0 };
    this.head = { yaw: 0, pitch: 0 };
    this.pose = clonePose(poseFromBase(exercise.config.demo.base));
    this.setRig(rig);
    this.update(0);
  }

  setRig(rig) {
    this.rig = rig;
    this.covered = coverEyesPose(rig.body);
    rig.applyPose(this.pose);
  }

  setMood(mood) { if (mood !== this.mood) { this.mood = mood; this.since = 0; } }
  setPaused(paused) { this.paused = paused; }
  /** Where to look, in radians: yaw to the viewer's right, pitch downwards. */
  lookAt(yaw, pitch) { this.gaze = { yaw: clamp(yaw, 0.75), pitch: clamp(pitch, 0.4) }; }

  _target() {
    const { config } = this.exercise;
    if (this.mood === 'practise') return demoPose(config, 'both', templateProfile(this.t % 1, config.demo.hold));
    if (this.mood === 'hide') return this.covered;
    const pose = poseFromBase(config.demo.base);
    if (this.mood === 'cheer') pose.angles.shoulder_r = pose.angles.shoulder_l = 160;
    return pose;
  }

  update(dt) {
    const { mood, reduceMotion } = this;
    this.clock += dt;
    this.since += dt;
    if (mood === 'practise' && !this.paused) this.t += dt / (this.exercise.config.demo.duration_ms / 1000);
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * RATE);
    const to = this._target();
    for (const part of ['angles', 'planes']) for (const j of Object.keys(to[part])) this.pose[part][j] += (to[part][j] - this.pose[part][j]) * k;
    this.rig.applyPose(this.pose);

    const free = mood === 'practise' || mood === 'attend';
    const look = free ? this.gaze : { yaw: 0, pitch: mood === 'hide' ? 0.1 : mood === 'cheer' ? -0.12 : 0.05 };
    this.head.yaw += (look.yaw - this.head.yaw) * k;
    this.head.pitch += (look.pitch - this.head.pitch) * k;
    const shake = mood === 'refuse' && !reduceMotion ? Math.sin(this.since * 13) * 0.42 * Math.exp(-this.since * 1.8) : 0;
    this.rig.head.rotation.set(this.head.pitch, this.head.yaw + shake, 0);
    const blink = !reduceMotion && !this.paused && this.clock % 3.7 > 3.58;
    this.rig.setEyesClosed(mood === 'hide' || blink);
    this.rig.head.updateMatrixWorld(true);
    this.onFrame?.(this);
  }

  /** Arc from "arm down" to the arm's present elevation, around one shoulder, as world points. `to` overrides the end angle. */
  arc(side, radius, to = this.pose.angles[`shoulder_${side}`], steps = 28) {
    const sign = side === 'r' ? 1 : -1;
    const c = this.rig.parts.arm[side].upper.getWorldPosition(this.rig.root.position.clone());
    return Array.from({ length: steps + 1 }, (_, i) => {
      const d = limbDir((to * i) / steps, this.pose.planes[`shoulder_${side}`], sign);
      return [c.x + d[0] * radius, c.y + d[1] * radius, c.z + d[2] * radius];
    });
  }
}
