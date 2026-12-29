// Feedback controller / session state machine.
//
// Safety rules enforced here (and covered by tests):
//  * Exercises run strictly in the physiotherapist's plan order; the engine never adds, removes, reorders or makes an
//    exercise harder, and never changes a limit. Repetitions are only judged against the approved reference.
//  * Corrections are the predefined, therapist-approved messages of the exercise (no generated advice).
//  * A repetition that could not be seen reliably is "unable to assess": it is not counted and not held against the patient.
//  * Pain / "I'm uncomfortable" pauses immediately and directs the patient to their physiotherapist.
//  * The patient can pause, stop, skip an exercise, or ask to see the demonstration again at any time.
import { evaluateRep } from './evaluator.js';
import { FilterBank } from './filters.js';
import { mean } from './math.js';
import { text } from './messages.js';
import { RepCounter } from './repCounter.js';
import { expandJoints, measureJoint, trunkTilt } from './skeleton.js';

export const STATE = Object.freeze({
  IDLE: 'idle', DEMO: 'demo', PERFORM: 'perform', REST: 'rest',
  PAUSED_USER: 'paused_user', PAUSED_UNABLE: 'paused_unable', PAUSED_PAIN: 'paused_pain', DONE: 'done',
});

const LOST_MS = 4000; // no usable pose for this long -> "I can't see you"
const RESUME_GOOD_MS = 1500; // usable pose for this long -> tracking pause ends
const START_HOLD_MS = 600; // start posture must be held this long before counting begins
const CORRECTIONS_BEFORE_DEMO = 2;
const UNABLE_BEFORE_PAUSE = 3;
const MAX_ATTEMPT_FACTOR = 3;
const TRUNK_IDS = [11, 12, 23, 24];

const swapSide = (k) => (k.endsWith('_r') ? `${k.slice(0, -2)}_l` : `${k.slice(0, -2)}_r`);

/** Everything needed to run one plan item, derived from the plan (reference curves, limits, sides). */
export function prepareItem(item) {
  const cfg = item.exercise.config;
  const names = [...new Set([...cfg.joints, ...(cfg.secondary || [])])];
  let tracked = expandJoints(names, item.side);
  let primary = expandJoints([cfg.primary], item.side);
  const angles = { ...item.reference.sequence_data.angles };
  for (const k of tracked) if (!angles[k] && angles[swapSide(k)]) angles[k] = angles[swapSide(k)]; // one-sided recording mirrored
  tracked = tracked.filter((k) => angles[k]);
  primary = primary.filter((k) => angles[k]);
  if (!primary.length) throw new Error(`The approved reference for "${item.exercise.name}" does not contain the joints this plan needs.`);
  const ref = { ...item.reference.sequence_data, angles };
  const curve = ref.angles[primary[0]];
  const rest = (curve[0] + curve[1] + curve[2]) / 3;
  const extreme = curve.reduce((m, v) => (Math.abs(v - rest) > Math.abs(m - rest) ? v : m), rest);
  const direction = extreme >= rest ? 1 : -1;
  const limits = { ...(cfg.limits || {}), ...(item.permitted_limits || {}) };
  return {
    item, cfg, side: item.side, primary, tracked, ref, direction, refRest: rest, refExcursion: Math.abs(extreme - rest),
    evalCfg: {
      primary, tracked, limits, direction,
      tolerance: item.tolerance ?? cfg.tolerance,
      asymmetry_tol: item.asymmetry_tol ?? cfg.asymmetry_tol,
      trunk_tilt_max: cfg.monitor_trunk ? cfg.trunk_tilt_max : null,
    },
    target: item.target_repetitions,
  };
}

export class SessionEngine {
  /** plan: API plan object ({items:[{exercise, reference:{sequence_data}, side, permitted_limits, target_repetitions, ...}]}) */
  constructor(plan, { lang = 'en' } = {}) {
    this.plan = plan;
    this.lang = lang;
    this.items = plan.items.map(prepareItem);
    this.listeners = [];
    this.state = STATE.IDLE;
    this.index = -1;
    this.reps = []; // rep rows for the server
    this.summaries = [];
    this.bank = new FilterBank({ minCutoff: 1.5, beta: 0.02 });
    this.message = null;
    this.clock = 0;
    this.finalStatus = null;
    this.live = { angles: {}, valid: false };
  }

  // ---------------------------------------------------------------- events
  subscribe(fn) {
    this.listeners.push(fn);
    return () => { this.listeners = this.listeners.filter((f) => f !== fn); };
  }
  _emit(type, payload = {}) {
    for (const fn of this.listeners) fn(type, payload, this);
  }
  _say(code, kind = 'info', extra = {}) {
    const t = { en: text(code, 'en'), ur: text(code, 'ur') };
    this.message = { code, kind, text: t, ...extra };
    this._emit('message', this.message);
  }
  _setState(s) {
    this.state = s;
    this._emit('state', { state: s });
  }

  get current() { return this.items[this.index] || null; }

  // ---------------------------------------------------------------- lifecycle
  start() {
    if (this.state !== STATE.IDLE) return;
    this._beginExercise(0);
  }

  _beginExercise(i) {
    if (i >= this.items.length) return this._finish('completed');
    this.index = i;
    const it = this.items[i];
    this.ex = { done: 0, attempted: 0, corrections: 0, unable: 0, assessed: 0, consecCorr: 0, consecUnable: 0, demos: 0, repIndex: 0 };
    this.counter = new RepCounter({ direction: it.direction, refRest: it.refRest, refExcursion: it.refExcursion, trackedKeys: it.tracked });
    this.bank.reset();
    this._emit('exercise', { index: i, item: it });
    this._startDemo(false);
  }

  _startDemo(repeat) {
    this.ex.demos += 1;
    this._setState(STATE.DEMO);
    this._say(repeat ? 'demo_repeat' : 'demo_intro', 'info');
  }

  /** The cartoon finished demonstrating (or the patient skipped the demo). */
  demoFinished() {
    if (this.state !== STATE.DEMO) return;
    this.waiting = true;
    this.startSince = null;
    this.lastValidT = this.clock;
    this.counter.reset();
    this._setState(STATE.PERFORM);
    this._say('get_ready', 'info');
  }

  repeatDemo() {
    if ([STATE.PERFORM, STATE.PAUSED_UNABLE, STATE.PAUSED_USER, STATE.DEMO].includes(this.state) && this.current) this._startDemo(true);
  }

  _freezeRest() {
    if (this.state === STATE.REST) this.restFor = this.restRemaining ?? this.restFor; // the countdown continues after resume
  }

  pause() {
    if (this.state === STATE.PERFORM || this.state === STATE.DEMO || this.state === STATE.REST) {
      this._freezeRest();
      this.resumeTo = this.state;
      this._setState(STATE.PAUSED_USER);
      this._say('paused', 'info');
    }
  }

  /** Continue after a pause. After pain this is the patient's explicit choice; the UI asks them to confirm first. */
  resume() {
    if (![STATE.PAUSED_USER, STATE.PAUSED_UNABLE, STATE.PAUSED_PAIN].includes(this.state)) return;
    const to = this.resumeTo || STATE.PERFORM;
    this._setState(to);
    if (to === STATE.REST) this.restStart = null;
    if (to === STATE.DEMO) this._emit('demo_restart', {});
    if (to === STATE.PERFORM) {
      this.waiting = true;
      this.startSince = null;
      this.lastValidT = this.clock;
      this.counter.reset();
      this._say('get_ready', 'info');
    }
  }

  /** "I'm in pain / uncomfortable": pause at once and send the patient to their physiotherapist. */
  reportPain() {
    if (this.state === STATE.DONE || this.state === STATE.IDLE) return;
    if (this.state !== STATE.PAUSED_PAIN) {
      this._freezeRest();
      this.resumeTo = this.state === STATE.REST || this.state === STATE.DEMO ? this.state : STATE.PERFORM;
    }
    this._setState(STATE.PAUSED_PAIN);
    this._say('pain', 'warn');
    this._emit('pain', { comfort_response: 'pain', assistance_requested: true });
  }

  skipExercise(reason = 'Patient chose to skip') {
    if (!this.current || [STATE.IDLE, STATE.REST, STATE.DONE].includes(this.state)) return;
    this._closeExercise('skipped', reason);
    this._say('exercise_skipped', 'info');
    this._advance();
  }

  stop() {
    if (this.state === STATE.DONE || this.state === STATE.IDLE) return;
    if (this.current && !this.summaries.some((s) => s.exercise_id === this.current.item.exercise_id)) this._closeExercise('incomplete', '');
    this._finish('stopped');
  }

  _closeExercise(status, skipReason = '') {
    const it = this.current;
    if (!it || this.summaries.some((x) => x.exercise_id === it.item.exercise_id)) return;
    this.summaries.push({
      exercise_id: it.item.exercise_id, target_reps: it.target, completed_reps: this.ex.done,
      attempted_reps: this.ex.attempted, correction_count: this.ex.corrections, unable_count: this.ex.unable,
      status, skip_reason: skipReason.slice(0, 160),
    });
    this._emit('exercise_done', { index: this.index, status });
  }

  _advance() {
    if (this.index + 1 >= this.items.length) return this._finish('completed');
    const rest = this.items[this.index].item.rest_seconds ?? 20;
    this.restFor = rest * 1000;
    this.restStart = null;
    this.pendingIndex = this.index + 1;
    this._setState(STATE.REST);
    this._say('rest', 'info');
  }

  skipRest() {
    if (this.state === STATE.REST) this._beginExercise(this.pendingIndex);
  }

  _finish(status) {
    this.finalStatus = status;
    this._setState(STATE.DONE);
    this._say(status === 'completed' ? 'session_done' : 'session_stopped', 'good');
    this._emit('session_done', { status });
  }

  // ---------------------------------------------------------------- time
  tick(t) {
    this.clock = Math.max(this.clock, t);
    if (this.state === STATE.REST) {
      if (this.restStart == null) this.restStart = t;
      this.restRemaining = Math.max(0, this.restFor - (t - this.restStart));
      if (this.restRemaining <= 0) this._beginExercise(this.pendingIndex);
    }
  }

  // ---------------------------------------------------------------- frames
  /** obs: {t (ms), world: 33 landmarks in MediaPipe world coordinates | null, vis: 33 visibilities | null} */
  processFrame(obs) {
    this.tick(obs.t);
    const it = this.current;
    if (!it || this.state === STATE.IDLE || this.state === STATE.DONE) return this.snapshot();
    const frame = this._measure(obs, it);
    this.live = { angles: frame.angles, valid: frame.valid, signal: frame.signal, trunk: frame.trunk };
    if (frame.valid) { this.lastValidT = obs.t; if (!this.validSince) this.validSince = obs.t; } else this.validSince = null;
    if (this.state === STATE.PERFORM) this._perform(frame);
    else if (this.state === STATE.PAUSED_UNABLE && this.pausedBecauseTracking && this.validSince != null && obs.t - this.validSince >= RESUME_GOOD_MS) {
      this._say('tracking_back', 'info');
      this.resume();
    }
    return this.snapshot();
  }

  _measure(obs, it) {
    const t = obs.t / 1000;
    const angles = {};
    let valid = !!obs.world;
    const vis = [];
    for (const k of it.tracked) {
      let a = NaN;
      if (obs.world) {
        const m = measureJoint(obs.world, obs.vis, k, { verticalFallback: !!it.cfg.allow_vertical_fallback });
        a = m.angle;
        vis.push(m.vis);
      }
      angles[k] = this.bank.filter(k, a, t);
      if (!Number.isFinite(angles[k])) valid = false;
    }
    const prim = it.primary.map((k) => angles[k]);
    const signal = valid ? mean(prim) : NaN;
    let trunk = null;
    if (it.cfg.monitor_trunk && obs.world && TRUNK_IDS.every((i) => (obs.vis?.[i] ?? 0) >= 0.5)) {
      trunk = this.bank.filter('__trunk', trunkTilt(obs.world), t);
    }
    return { t: obs.t, signal, angles, valid, vis: vis.length ? Math.min(...vis) : 0, trunk };
  }

  _perform(frame) {
    const it = this.current;
    if (!frame.valid) {
      if (frame.t - this.lastValidT > LOST_MS) return this._pauseTracking('lost_tracking');
      this.counter.push(frame);
      return;
    }
    if (this.waiting) {
      const tol = Math.max(0.25 * Math.max(it.refExcursion, 10), 8);
      if (Math.abs(frame.signal - it.refRest) <= tol) {
        if (this.startSince == null) this.startSince = frame.t;
        if (frame.t - this.startSince >= START_HOLD_MS) {
          this.waiting = false;
          this.counter.setBaseline(frame.signal);
          this._say('ready', 'info');
          this._emit('ready', {});
        }
      } else {
        this.startSince = null;
      }
      return;
    }
    const ev = this.counter.push(frame);
    if (ev?.type === 'rep') this._onRep(ev.rep);
  }

  _pauseTracking(code) {
    this.pausedBecauseTracking = true;
    this.resumeTo = STATE.PERFORM;
    this.validSince = null;
    this._setState(STATE.PAUSED_UNABLE);
    this._say(code, 'warn');
  }

  _onRep(rep) {
    const it = this.current;
    const res = evaluateRep(rep, it.ref, it.evalCfg);
    const ex = this.ex;
    ex.attempted += 1;
    this.reps.push({
      exercise_id: it.item.exercise_id, rep_index: ex.repIndex++, evaluation: res.outcome, reasons: res.reasons,
      confidence: Math.round(res.confidence * 1000) / 1000, dtw_cost: res.dtw_cost, peak_value: res.peak, duration_ms: Math.round(rep.duration_ms),
    });
    this._emit('rep', { result: res, rep, exercise_index: this.index });

    if (res.outcome === 'unable_to_assess') {
      ex.unable += 1;
      ex.consecUnable += 1;
      this._say('unable', 'warn', { tips: text('unable_tips', 'en') });
      if (ex.consecUnable >= UNABLE_BEFORE_PAUSE) {
        ex.consecUnable = 0;
        this.pausedBecauseTracking = true;
        this.resumeTo = STATE.PERFORM;
        this.validSince = null;
        this._setState(STATE.PAUSED_UNABLE);
        this._say('unable_tips', 'warn');
      }
      return;
    }
    ex.consecUnable = 0;
    ex.assessed += 1;
    if (res.outcome === 'criteria_met') {
      ex.done += 1;
      ex.consecCorr = 0;
      if (ex.done >= it.target) {
        this._closeExercise('completed');
        this._say('exercise_done', 'good');
        return this._advance();
      }
      this._say('good', 'good', { done: ex.done, target: it.target });
    } else {
      ex.corrections += 1;
      ex.consecCorr += 1;
      const code = res.reasons[0];
      const msg = it.cfg.corrections?.[code] || { en: text('demo_repeat', 'en'), ur: text('demo_repeat', 'ur') };
      this.message = { code: `correction:${code}`, kind: 'correction', text: { en: msg.en, ur: msg.ur }, reasons: res.reasons };
      this._emit('message', this.message);
    }
    if (ex.assessed >= Math.min(it.target * MAX_ATTEMPT_FACTOR, 40) && ex.done < it.target) {
      this._closeExercise('incomplete');
      this._say('exercise_incomplete', 'info');
      return this._advance();
    }
    if (ex.consecCorr >= CORRECTIONS_BEFORE_DEMO) {
      ex.consecCorr = 0;
      this._startDemo(true);
    }
  }

  // ---------------------------------------------------------------- read-outs
  snapshot() {
    const it = this.current;
    return {
      state: this.state,
      index: this.index,
      total: this.items.length,
      exercise: it ? { id: it.item.exercise_id, name: it.item.exercise.name, name_ur: it.item.exercise.name_ur, side: it.side } : null,
      reps: this.ex && it ? { done: this.ex.done, target: it.target, attempted: this.ex.attempted } : { done: 0, target: 0, attempted: 0 },
      message: this.message,
      waiting: !!this.waiting && this.state === STATE.PERFORM,
      restRemaining: this.state === STATE.REST ? Math.ceil((this.restRemaining ?? this.restFor ?? 0) / 1000) : null,
      trackingOk: this.live.valid,
      finalStatus: this.finalStatus,
    };
  }

  /** What to upload to the server: repetition rows and per-exercise summaries. */
  getResults() {
    return { reps: this.reps, summaries: this.summaries, status: this.finalStatus };
  }
}
