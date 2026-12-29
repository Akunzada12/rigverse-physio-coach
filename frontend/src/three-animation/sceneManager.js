// A three.js scene with the cartoon instructor. Owns the renderer, camera views, resize handling and the frame loop.
// Frames are only drawn while the canvas is on screen and something in the scene can have changed.
import * as THREE from 'three';
import { color, hex } from '../design/tokens.js';
import { CartoonRig } from './cartoonRig.js';
import { DemoPlayer } from './demoPlayer.js';
import { bodyHeight, characterOf } from './proportions.js';

export const VIEWS = {
  // for a body 1.9 units tall; other bodies scale these. An overhead reach adds more, so the camera sits well back
  front: { pos: [0, 1.15, 4.1], target: [0, 1.0, 0] },
  side: { pos: [4.1, 1.15, 0.0], target: [0, 1.0, 0] },
  three_quarter: { pos: [2.6, 1.55, 3.2], target: [0, 0.98, 0] },
};
const REF_HEIGHT = bodyHeight(characterOf('standard').body);
const GROUND = { light: hex(color.navy[50]), dark: hex(color.navy[900]) };
export const ZOOM = { min: 0.6, max: 1.5 };

export class SceneManager {
  constructor(canvas, { character = 'standard', stage = 'light', transparent = false } = {}) {
    this.canvas = canvas;
    this.stage = stage;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: transparent, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    if (!transparent) this.scene.background = new THREE.Color(GROUND[stage]);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    this.scene.add(new THREE.HemisphereLight(0xffffff, stage === 'dark' ? 0x6d83a0 : 0xcbd6e2, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(2, 4, 3);
    this.scene.add(sun);
    if (stage === 'dark') { // a cool edge separates the figure from the navy ground
      const rim = new THREE.DirectionalLight(0x8fd8ff, 1.1);
      rim.position.set(-3, 2.5, -3);
      this.scene.add(rim);
    }
    this.character = character;
    this.rig = new CartoonRig({ character: characterOf(character), stage });
    this.scene.add(this.rig.group);
    this.player = new DemoPlayer(this.rig);
    this.view = 'front';
    this.viewState = { pos: [...VIEWS.front.pos], target: [...VIEWS.front.target] };
    this.orbit = 0; // radians, manual rotation around the character
    this.zoom = 1;
    this.reduceMotion = false;
    this.running = false;
    this.visible = true;
    this.dirty = true;
    this.clock = new THREE.Clock(false);
    this._drag = null;
    this._bind();
    this.resize();
    this._place(true);
  }

  _bind() {
    const host = this.canvas.parentElement || this.canvas;
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(host);
    this._io = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.dirty = true; });
    this._io.observe(host);
    const el = this.canvas;
    this._down = (e) => { this._drag = { x: e.clientX, orbit: this.orbit }; el.setPointerCapture?.(e.pointerId); };
    this._move = (e) => { if (this._drag) this.rotateTo(this._drag.orbit - (e.clientX - this._drag.x) * 0.008); };
    this._up = () => { this._drag = null; };
    el.addEventListener('pointerdown', this._down);
    el.addEventListener('pointermove', this._move);
    el.addEventListener('pointerup', this._up);
    el.addEventListener('pointercancel', this._up);
  }

  resize() {
    const host = this.canvas.parentElement || this.canvas;
    const w = Math.max(host.clientWidth, 2);
    const h = Math.max(host.clientHeight, 2);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the whole body in view on tall/narrow (phone) layouts
    this.camera.fov = w / h < 0.8 ? 48 : 36;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
    this._renderOnce(); // resizing clears the canvas
  }

  /** Swap the body. The movement, its position in time and the camera stay exactly where they are. */
  setCharacter(id) {
    if (id === this.character) return;
    const old = this.rig;
    this.character = id;
    this.rig = new CartoonRig({ character: characterOf(id), stage: this.stage });
    this.player.setRig(this.rig);
    if (old.skeleton.visible) this.rig.setSkeleton(true);
    this.scene.remove(old.group);
    old.dispose();
    this.scene.add(this.rig.group);
    this.dirty = true;
  }

  setSkeleton(on) { this.rig.setSkeleton(on); this.dirty = true; }

  rotateTo(rad) { this.orbit = rad; this._place(true); this.dirty = true; }
  rotateBy(rad) { this.rotateTo(this.orbit + rad); }
  zoomBy(f) { this.zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, this.zoom * f)); this._place(true); this.dirty = true; }

  /** 'front' | 'side' | 'three_quarter' (animated), then orbit offset is reset. */
  setView(name, { instant = false } = {}) {
    const v = VIEWS[name] || VIEWS.front;
    this.view = name;
    this.orbit = 0;
    this._goal = { pos: [...v.pos], target: [...v.target] };
    this.dirty = true;
    if (instant || this.reduceMotion) this._place(true);
  }

  _place(snap = false) {
    const g = this._goal || VIEWS[this.view];
    const s = this.viewState;
    const k = snap ? 1 : 0.12;
    let moved = 0;
    for (let i = 0; i < 3; i++) {
      const dp = (g.pos[i] - s.pos[i]) * k;
      const dt = (g.target[i] - s.target[i]) * k;
      s.pos[i] += dp;
      s.target[i] += dt;
      moved += Math.abs(dp) + Math.abs(dt);
    }
    if (moved > 1e-4) this.dirty = true;
    const f = Math.max(0.78, bodyHeight(this.rig.body) / REF_HEIGHT); // same framing for every body
    const c = Math.cos(this.orbit);
    const sn = Math.sin(this.orbit);
    const rel = [0, 1, 2].map((i) => ((s.pos[i] - s.target[i]) * f) / this.zoom);
    const ty = s.target[1] * f;
    this.camera.position.set(s.target[0] + rel[0] * c + rel[2] * sn, ty + rel[1], s.target[2] - rel[0] * sn + rel[2] * c);
    this.camera.lookAt(s.target[0], ty, s.target[2]);
  }

  _renderOnce() {
    this.renderer.render(this.scene, this.camera);
  }

  /** Render a single frame (used when the loop is paused and by tests/screenshots). */
  renderNow() {
    this._place(this.reduceMotion);
    this.rig.update(performance.now() / 1000, { reduceMotion: this.reduceMotion });
    this._renderOnce();
    this.dirty = false;
  }

  _animating() {
    const p = this.player;
    return (p.mode === 'demo' && !p.paused) || p.mode === 'live' || (this.rig.highlighted.size > 0 && !this.reduceMotion);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const loop = () => {
      if (!this.running) return;
      this._raf = requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.1);
      this.player.update(dt); // always advances: a session waits for the demonstration to finish
      if (!this.visible) return;
      this._place(this.reduceMotion);
      if (this.dirty || this._animating()) this.renderNow();
    };
    loop();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    this.clock.stop();
  }

  dispose() {
    this.stop();
    this._ro.disconnect();
    this._io.disconnect();
    for (const [ev, fn] of [['pointerdown', this._down], ['pointermove', this._move], ['pointerup', this._up], ['pointercancel', this._up]]) this.canvas.removeEventListener(ev, fn);
    this.rig.dispose();
    this.renderer.dispose();
  }
}
