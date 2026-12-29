import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PREVIEW_MOVEMENTS } from '../src/data/previewMovements.js';
import { CartoonRig } from '../src/three-animation/cartoonRig.js';
import { Greeter } from '../src/three-animation/greeter.js';
import { CHARACTERS, CHARACTER_IDS } from '../src/three-animation/proportions.js';

const reach = PREVIEW_MOVEMENTS.find((m) => m.key === 'shoulder_abduction');
const make = (id = 'standard', opts) => new Greeter(new CartoonRig({ character: CHARACTERS[id], stage: 'dark' }), reach, opts);
const run = (g, seconds) => { for (let i = 0; i < seconds * 60; i++) g.update(1 / 60); };

describe('sign-in coach', () => {
  it.each(CHARACTER_IDS)('%s: hands are in front of the closed eyes while a password is typed', (id) => {
    const g = make(id);
    g.setMood('hide');
    run(g, 2);
    const eye = g.rig.eyes[1].getWorldPosition(new THREE.Vector3());
    const hand = g.rig.limbs.elbow_r[1].getWorldPosition(new THREE.Vector3());
    expect(g.rig.eyes[1].scale.y).toBeLessThan(0.2);
    expect(hand.z).toBeGreaterThan(eye.z);
    expect(Math.hypot(hand.x - eye.x, hand.y - eye.y)).toBeLessThan(0.13);
  });
  it('raises both arms on success and lowers them for the next field', () => {
    const g = make();
    g.setMood('cheer');
    run(g, 1);
    expect(g.pose.angles.shoulder_r).toBeGreaterThan(155);
    g.setMood('attend');
    run(g, 1);
    expect(g.pose.angles.shoulder_l).toBeLessThan(15);
  });
  it('pausing holds the movement', () => {
    const g = make();
    run(g, 1);
    g.setPaused(true);
    const { t } = g;
    run(g, 1);
    expect(g.t).toBe(t);
  });
  it('with reduced motion takes a posture at once and never shakes its head', () => {
    const g = make('standard', { reduceMotion: true });
    expect(g.pose.angles.shoulder_r).toBeCloseTo(90, 5);
    g.setMood('refuse');
    g.update(1 / 60);
    expect(g.pose.angles.shoulder_r).toBeCloseTo(10, 5);
    g.update(0.1);
    expect(g.rig.head.rotation.y).toBe(0);
  });
});
