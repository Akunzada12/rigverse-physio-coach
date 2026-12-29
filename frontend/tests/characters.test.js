// Changing the character must change only how it looks: never the pose, the measured angles or the comparison.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { demoPose, templateProfile } from '../src/engine/demoPose.js';
import { evaluateRep } from '../src/engine/evaluator.js';
import { ALL_KEYS, jointAngle, landmarksToPose, poseToLandmarks, solveFK, solveRoot } from '../src/engine/skeleton.js';
import { PREVIEW_MOVEMENTS } from '../src/data/previewMovements.js';
import { CartoonRig } from '../src/three-animation/cartoonRig.js';
import { DemoPlayer, setupPosture } from '../src/three-animation/demoPlayer.js';
import { CHARACTERS, CHARACTER_IDS, bodyHeight } from '../src/three-animation/proportions.js';
import templates from './fixtures/templates.json';

const wp = (o) => o.getWorldPosition(new THREE.Vector3()).toArray();

describe('three character bodies', () => {
  it('are really different, and keep the shoulder and hip widths equal', () => {
    const h = CHARACTER_IDS.map((id) => bodyHeight(CHARACTERS[id].body));
    expect(new Set(h.map((x) => x.toFixed(2))).size).toBe(3);
    const head = (id) => CHARACTERS[id].body.headR / bodyHeight(CHARACTERS[id].body);
    expect(head('short')).toBeGreaterThan(1.8 * head('standard'));
    const limb = (id) => CHARACTERS[id].body.thigh / CHARACTERS[id].body.torso;
    expect(limb('long')).toBeGreaterThan(1.2 * limb('standard'));
  });

  it.each(templates.map((t) => [t.key, t]))('%s: joint angles measured from every body are identical', (_k, t) => {
    for (let i = 0; i <= 10; i++) {
      const pose = demoPose(t.config, t.config.default_side, templateProfile(i / 10, t.config.demo.hold));
      const [a, b, c] = CHARACTER_IDS.map((id) => poseToLandmarks(pose, { B: CHARACTERS[id].body }));
      for (const k of ALL_KEYS) {
        expect(jointAngle(b, k)).toBeCloseTo(jointAngle(a, k), 6);
        expect(jointAngle(c, k)).toBeCloseTo(jointAngle(a, k), 6);
      }
    }
  });

  it('the comparison result is the same whichever body performs the movement', () => {
    const t = templates.find((x) => x.key === 'shoulder_abduction');
    const results = CHARACTER_IDS.map((id) => {
      const angles = { shoulder_r: [], shoulder_l: [] };
      for (let i = 0; i < 100; i++) {
        const lm = poseToLandmarks(demoPose(t.config, 'both', templateProfile(i / 99, 0.1), { amplitude: 0.97 }), { B: CHARACTERS[id].body });
        for (const k of Object.keys(angles)) angles[k].push(jointAngle(lm, k));
      }
      return evaluateRep({ angles, duration_ms: 5000, valid_fraction: 1, mean_visibility: 0.95, trunk_max: 0 }, t.sequence_data,
        { primary: ['shoulder_r', 'shoulder_l'], tracked: ['shoulder_r', 'shoulder_l'], limits: t.config.limits, direction: 1 });
    });
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });

  it.each(CHARACTER_IDS)('%s: bones match forward kinematics and the feet stay on the floor', (id) => {
    const rig = new CartoonRig({ character: CHARACTERS[id], stage: 'dark' });
    for (const t of templates) {
      setupPosture(rig, t);
      const pose = demoPose(t.config, t.config.default_side, 1);
      rig.applyPose(pose);
      const fk = solveFK(pose, rig.body);
      const root = rig.seatRoot || solveRoot(pose, rig.body);
      const got = wp(rig.parts.leg.r.foot);
      fk.ankle_r.forEach((v, i) => expect(got[i]).toBeCloseTo(v + root[i], 5));
      if (t.posture === 'standing') expect(Math.min(wp(rig.parts.leg.r.foot)[1], wp(rig.parts.leg.l.foot)[1])).toBeCloseTo(rig.body.ankleH, 6);
    }
  });

  it('swapping the body mid-movement keeps the pose and the place in the timeline', () => {
    const t = templates.find((x) => x.key === 'overhead_reach');
    const player = new DemoPlayer(new CartoonRig());
    player.playDemo(t, 'both', { loops: Infinity });
    player.seek(0.4);
    const pose = player.rig.pose;
    player.setRig(new CartoonRig({ character: CHARACTERS.short }));
    expect(player.rig.pose).toEqual(pose);
    expect(player.progress).toBeCloseTo(0.4, 6);
  });
});

describe('playback controls', () => {
  it('pause holds the pose, speed scales time and seek jumps', () => {
    const t = templates.find((x) => x.key === 'shoulder_abduction');
    const p = new DemoPlayer(new CartoonRig());
    p.playDemo(t, 'both', { loops: Infinity });
    p.seek(0.2);
    p.setPaused(true);
    p.update(1);
    expect(p.progress).toBeCloseTo(0.2, 6);
    p.setPaused(false);
    p.setSpeed(0.5);
    p.update(1); // 1 s at half speed of a 5 s movement = 0.1
    expect(p.progress).toBeCloseTo(0.3, 6);
    p.seek(0.5);
    expect(p.rig.pose.angles.shoulder_r).toBeCloseTo(90, 5);
  });
});

describe('landing page sample movements', () => {
  it('are exact copies of the exercise templates', () => {
    for (const m of PREVIEW_MOVEMENTS) {
      const t = templates.find((x) => x.key === m.key);
      expect(m.posture).toBe(t.posture);
      expect(m.name).toBe(t.name);
      for (const k of Object.keys(m.config)) expect(m.config[k], `${m.key}.${k}`).toEqual(t.config[k]);
    }
  });
});

it('landmarks of a long or short body still turn back into the same angles (live mirror)', () => {
  const t = templates.find((x) => x.key === 'mini_squat');
  const pose = demoPose(t.config, 'both', 1);
  for (const id of CHARACTER_IDS) {
    const back = landmarksToPose(poseToLandmarks(pose, { B: CHARACTERS[id].body }));
    expect(back.angles.knee_r).toBeCloseTo(pose.angles.knee_r, 4);
  }
});
