import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { CameraAdvice, CameraPreview } from '../components/motion/CameraPanel.jsx';
import CharacterPicker from '../components/motion/CharacterPicker.jsx';
import { StageTools } from '../components/motion/MovementPlayer.jsx';
import RangeGauge from '../components/motion/RangeGauge.jsx';
import { Alert, Badge, LoadError, OUTCOME, OutcomeBar, PageTitle, Section, Spinner, exName, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { DIRECTION, armDirection } from '../components/motion/armDirection.js';
import { FAULT_LABELS, text as msgText } from '../engine/messages.js';
import { STATE, SessionEngine } from '../engine/sessionEngine.js';
import { cameraErrorKey, useTracking } from '../pose-tracking/useTracking.js';
import { api } from '../services/api.js';
import CartoonView from '../three-animation/CartoonView.jsx';
import { characterIdOf } from '../three-animation/proportions.js';
import { Voice, VoiceCommands, recognitionAvailable } from '../voice-assistant/voice.js';

const COMFORT = [['ok', T('I feel fine')], ['mild_discomfort', T('A little uncomfortable')], ['pain', T('I have pain')]];
const SOURCE_LABEL = { webcam: T('Webcam'), phone: T('Phone camera'), simulated: T('Simulated camera (demo, no real person)') };

const SIDE_TEXT = { both: T('both sides'), left: T('left side'), right: T('right side') };
const page = 'mx-auto max-w-6xl px-4 py-6 sm:py-8 lg:px-8';

export default function Session() {
  const { planId } = useParams();
  const { user } = useAuth();
  const { t, lang, prefs, update } = usePrefs();
  const nav = useNavigate();
  const [plan, setPlan] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [stage, setStage] = useState('setup'); // setup | running | summary
  const [source, setSource] = useState('webcam');
  const [comfort, setComfort] = useState('');
  const [painReport, setPainReport] = useState(''); // '' | saving | saved | failed: was the pre-session pain answer sent to the server?
  const painSent = useRef(false);
  const [startError, setStartError] = useState('');
  const [snap, setSnap] = useState(null);
  const [reps, setReps] = useState([]); // every judged repetition: {index, outcome, reasons, peak, dtw, ms}
  const [confirm, setConfirm] = useState(''); // 'skip' | 'stop' | 'pain-continue'
  const [view, setView] = useState('front');
  const [skeleton, setSkeleton] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [webgl, setWebgl] = useState(true);
  const [voiceNote, setVoiceNote] = useState('');
  const [postComfort, setPostComfort] = useState('');
  const [summary, setSummary] = useState(null);
  const [clock, setClock] = useState(0);

  const engineRef = useRef(null);
  const cartoon = useRef(null);
  const sessionId = useRef(null);
  const startedAt = useRef(0);
  const voice = useRef(null);
  const commands = useRef(null);
  const stageRef = useRef('setup');
  const langRef = useRef(lang);
  langRef.current = lang;
  stageRef.current = stage;

  useEffect(() => {
    api.planDetail(planId).then(setPlan).catch(setLoadError);
  }, [planId]);
  useTitle(t('Exercise session'));

  const curItem = plan?.items[Math.max(0, snap?.index ?? 0)] ?? null; // the exercise being done (decides which landmarks must be visible)
  const curExercise = curItem?.exercise ?? null;
  const curSide = curItem?.side ?? 'both';

  // ---------------------------------------------------------------- voice
  useEffect(() => {
    voice.current = new Voice();
    return () => voice.current?.cancel();
  }, []);
  useEffect(() => {
    if (!voice.current) return;
    voice.current.enabled = prefs.voice_guidance;
    if (!prefs.voice_guidance) voice.current.cancel();
    const check = () => setVoiceNote(prefs.voice_guidance && voice.current && !voice.current.hasVoice(lang) ? t('No voice for this language is installed on this device, so messages are shown as text only.') : '');
    check();
    const id = setTimeout(check, 800); // voices load a moment after the page does
    return () => clearTimeout(id);
  }, [prefs.voice_guidance, lang, t]);

  // ---------------------------------------------------------------- tracking
  const onFrame = useCallback((frame) => {
    const engine = engineRef.current;
    if (!engine || stageRef.current !== 'running') return;
    engine.processFrame({ t: frame.t, world: frame.world, vis: frame.vis });
    cartoon.current?.scene?.player.setLive(frame.world, frame.vis, frame.t / 1000);
  }, []);

  const trk = useTracking({
    source, deviceId: prefs.camera_device_id, variant: prefs.model_quality, exercise: curExercise, side: curSide,
    onFrame, mirror: prefs.camera_view !== 'normal',
  });

  // ---------------------------------------------------------------- engine wiring
  const speakMessage = useCallback((m) => {
    if (!m) return;
    const l = langRef.current;
    voice.current?.speak(m.text[l] || m.text.en, l);
  }, []);

  // One save at a time: the last exercise and the end of the session both save, and two at once collide on the server.
  const saving = useRef(Promise.resolve());
  const persist = useCallback(() => {
    saving.current = saving.current.then(async () => {
      if (!sessionId.current || !engineRef.current) return false;
      try { await api.saveResults(sessionId.current, engineRef.current.getResults()); return true; } catch { return false; /* retried at the next exercise / the end */ }
    });
    return saving.current;
  }, []);

  const wire = useCallback((engine) => {
    const scene = () => cartoon.current?.scene;
    const refreshSnap = () => setSnap(engine.snapshot());
    engine.subscribe((type, payload) => {
      const it = engine.current;
      if (type === 'exercise') {
        setView(it.cfg.camera_view === 'side' ? 'side' : 'front');
        scene()?.player.showStart(it.item.exercise, it.side);
        trk.getTracker()?.setExercise?.(it.cfg, it.side);
      }
      if (type === 'state') {
        const sm = scene();
        if (payload.state === STATE.DEMO && it) {
          if (sm) sm.player.playDemo(it.item.exercise, it.side, { sequence: it.ref, onDone: () => engine.demoFinished() });
          else setTimeout(() => engine.demoFinished(), 4000); // no 3D available: the written steps are shown instead
        } else if (payload.state === STATE.PERFORM && it) {
          sm?.player.startLive(it.item.exercise, it.side);
          trk.getTracker()?.restart?.();
        } else if (payload.state === STATE.PAUSED_USER || payload.state === STATE.PAUSED_PAIN) {
          if (sm?.player.mode === 'demo') sm.player.stop();
        }
        setConfirm('');
      }
      if (type === 'message') speakMessage(payload);
      if (type === 'rep') setReps((r) => [...r, { index: payload.exercise_index, outcome: payload.result.outcome, reasons: payload.result.reasons, peak: payload.result.peak, ms: payload.rep.duration_ms }]);
      if (type === 'pain') api.checkin(sessionId.current, { stage: 'during', comfort_response: 'pain', assistance_requested: true }).catch(() => {});
      // save as we go: a closed tab or a flat battery must not lose repetitions already counted
      if (type === 'rep' || type === 'pain' || type === 'exercise_done') persist();
      if (type === 'session_done') finish(engine, payload.status);
      refreshSnap();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist, speakMessage]);

  const finish = useCallback(async (engine, status) => {
    commands.current?.stop();
    voice.current?.cancel();
    let saved = await persist();
    const seconds = Math.max(0, Math.round((performance.now() - startedAt.current) / 1000));
    if (saved) try { await api.finishSession(sessionId.current, { status, duration_seconds: seconds }); } catch { saved = false; }
    setSummary({ results: engine.getResults(), seconds, status, saved });
    setStage('summary');
    trk.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist]);

  // refresh the read-out a few times a second (frames arrive faster than the screen needs)
  useEffect(() => {
    if (stage !== 'running') return undefined;
    const id = setInterval(() => { setSnap(engineRef.current?.snapshot() ?? null); setClock(Math.round((performance.now() - startedAt.current) / 1000)); }, 250);
    return () => clearInterval(id);
  }, [stage]);

  // keep the screen awake during a session
  useEffect(() => {
    if (stage !== 'running' || !navigator.wakeLock) return undefined;
    let lock;
    navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release?.().catch(() => {}); };
  }, [stage]);

  // closing the tab mid-session: send what we have (the server keeps the latest copy of each exercise)
  useEffect(() => {
    const onHide = () => {
      if (stageRef.current === 'running' && sessionId.current && engineRef.current) {
        navigator.sendBeacon?.(`/api/sessions/${sessionId.current}/results`, new Blob([JSON.stringify(engineRef.current.getResults())], { type: 'application/json' }));
      }
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  // ---------------------------------------------------------------- start
  /** A patient who answers "I have pain" does not exercise, but the physiotherapist must still hear about it. */
  const chooseComfort = async (v) => {
    setComfort(v);
    if (v !== 'pain' || painSent.current || !plan) return;
    painSent.current = true;
    setPainReport('saving');
    try {
      const s = await api.startSession(plan.id, source, characterIdOf(prefs.character));
      await api.checkin(s.id, { stage: 'pre', comfort_response: 'pain', assistance_requested: true });
      await api.finishSession(s.id, { status: 'stopped', duration_seconds: 0 });
      setPainReport('saved');
    } catch {
      painSent.current = false; // selecting it again retries
      setPainReport('failed');
    }
  };

  const begin = async () => {
    setStartError('');
    try {
      if (comfort === 'pain') return;
      if (source === 'simulated' && trk.status !== 'ready') await trk.start(); // needs no permission, so it starts by itself
      const engine = new SessionEngine(plan, { lang });
      engineRef.current = engine;
      wire(engine);
      const s = await api.startSession(plan.id, source, characterIdOf(prefs.character));
      sessionId.current = s.id;
      api.checkin(s.id, { stage: 'pre', comfort_response: comfort, assistance_requested: false }).catch(() => {});
      startedAt.current = performance.now();
      setStage('running');
      setSummary(null);
      setReps([]);
      // let the 3D scene mount, then begin
      setTimeout(() => engine.start(), 300);
      if (prefs.voice_commands && recognitionAvailable()) {
        commands.current = new VoiceCommands({
          lang,
          onCommand: (c) => {
            if (c === 'pain') engine.reportPain();
            else if (c === 'pause') engine.pause();
            else if (c === 'resume' && engine.state !== STATE.PAUSED_PAIN) engine.resume();
            else if (c === 'repeat') engine.repeatDemo();
            else if (c === 'stop') engine.stop();
          },
        });
        commands.current.start();
      }
    } catch (e) {
      setStartError(String(e.detail || e.message));
    }
  };

  useEffect(() => () => { commands.current?.stop(); }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [stage]);

  // ---------------------------------------------------------------- render
  if (loadError) return <div className={page}><LoadError error={loadError} /></div>;
  if (!plan) return <Spinner />;
  if (user?.role !== 'patient') return <Alert kind="warn">{t('Only patients can run a session.')}</Alert>;

  const retrySave = async () => {
    const ok = await persist();
    if (!ok) return;
    try { await api.finishSession(sessionId.current, { status: summary.status, duration_seconds: summary.seconds }); setSummary({ ...summary, saved: true }); } catch { /* still offered */ }
  };
  if (stage === 'summary') return <div className={page}><Summary simulated={source === 'simulated'} summary={summary} plan={plan} sessionId={sessionId.current} post={postComfort} setPost={setPostComfort} onRetry={retrySave} /></div>;

  const mirror = prefs.camera_view !== 'normal';
  const simulated = source === 'simulated';
  if (stage === 'setup') {
    const ready = trk.status === 'ready';
    const canBegin = (simulated || ready) && comfort && comfort !== 'pain';
    const missing = !simulated && !ready ? t('Start the camera first.') : !comfort ? t('Tell us how you feel first.') : '';
    return (
      <div className={page}>
        <PageTitle back="/" intro={plan.name}>{t('Get ready')}</PageTitle>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="space-y-6">
            <Section title={t('1. Camera')}>
              <div className="space-y-4">
                <fieldset>
                  <legend className="sr-only">{t('Camera type')}</legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {Object.entries(SOURCE_LABEL).map(([v, label]) => (
                      <label key={v} className={`choice ${source === v ? 'choice-on' : ''}`}>
                        <input type="radio" name="source" value={v} checked={source === v} onChange={() => { trk.stop(); setSource(v); }} /> {t(label)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {source === 'phone' && <Alert>{t('To use a phone: open this same page on the phone (it must be a secure https address) and sign in there, or pick your phone as the camera in the list below if your computer offers it.')}</Alert>}
                {simulated && <Alert kind="warn">{t('The simulated camera shows a made-up person for trying the app. No real movement is checked and the session is saved as a simulation.')}</Alert>}
                {!simulated && trk.cameras.length > 1 && (
                  <div>
                    <label className="label" htmlFor="cam">{t('Which camera?')}</label>
                    <select id="cam" className="input" value={prefs.camera_device_id} onChange={(e) => { trk.stop(); update({ camera_device_id: e.target.value }); }}>
                      <option value="">{t('Default')}</option>
                      {trk.cameras.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </div>
                )}
                <CameraPreview trk={trk} mirror={mirror} simulated={simulated} className="aspect-video rounded-md" />
                <CameraAdvice trk={trk} />
                {ready && trk.hints.length === 0 && <Alert kind="good">{t('Good. I can see you.')}</Alert>}
                <button type="button" className={`btn ${ready ? 'btn-secondary' : 'btn-primary'}`} onClick={trk.start} disabled={trk.status === 'starting'}>
                  <Icon name="camera" />{trk.status === 'starting' ? t('Starting…') : ready ? t('Restart camera') : t('Start camera')}
                </button>
                <ul className="list-disc space-y-1 ps-5 text-body">
                  <li>{t('Place the camera at about waist height, 2 to 3 metres away.')}</li>
                  <li>{t('Make sure your whole body is in the picture.')}</li>
                  <li>{t('Turn on a light, or face a window.')}</li>
                </ul>
                <p className="help">{t('Your video stays on this device. It is analysed here and is never uploaded or saved.')}</p>
              </div>
            </Section>

            <Section title={t('2. How do you feel right now?')}>
              <div className="space-y-4">
                <ComfortChoice name="comfort" value={comfort} onChange={chooseComfort} />
                {comfort === 'pain' && <Alert kind="warn" title={t('Please do not exercise today.')}>{t('Tell your physiotherapist about the pain before you continue.')}{' '}{painReport === 'saved' && t('This has been noted for them.')}{painReport === 'saving' && t('Saving…')}{painReport === 'failed' && t('We could not send this to your physiotherapist, so please contact them yourself.')}</Alert>}
                {comfort === 'pain' && <p className="help">{t('Nothing is lost: your plan is still here for another day.')}</p>}
                {comfort === 'mild_discomfort' && <Alert>{t('You can go gently. Stop at any time with the red button, and tell your physiotherapist afterwards.')}</Alert>}
              </div>
            </Section>

            {startError && <Alert kind="error">{startError}</Alert>}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn btn-primary btn-lg min-w-[14rem]" disabled={!canBegin} aria-describedby={missing ? 'begin-help' : undefined} onClick={begin}>{t('Begin session')}</button>
              <Link className="btn btn-ghost" to="/">{t('Not now')}</Link>
              {missing && <p id="begin-help" className="text-muted">{missing}</p>}
            </div>
          </div>

          <div className="space-y-6 lg:sticky lg:top-24">
            <Section title={t('Today’s exercises')} flush>
              <ol className="divide-y divide-line">
                {plan.items.map((it) => (
                  <li key={it.id} className="px-4 py-3 sm:px-5"><b>{exName(it.exercise, lang)}</b><span className="block text-muted"><bdi>{it.target_repetitions}</bdi> {t('repetitions')}, {t(SIDE_TEXT[it.side])}</span></li>
                ))}
              </ol>
              <p className="help border-t border-line px-4 py-3 sm:px-5">{t('Your physiotherapist chose these exercises. RigVerse will never change them or make them harder.')}</p>
            </Section>
            <div className="stage rounded-lg p-4"><CharacterPicker value={prefs.character} onChange={(character) => update({ character })} /></div>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ running
  const engine = engineRef.current;
  const s = snap || engine?.snapshot();
  const ex = s?.exercise;
  const it = engine?.current;
  const msg = s?.message;
  const msgText_ = msg ? (msg.code === 'unable' ? `${msg.text[lang]} ${msgText('unable_tips', lang)}` : msg.text[lang] || msg.text.en) : '';
  const st = s?.state;
  const paused = st === STATE.PAUSED_USER || st === STATE.PAUSED_UNABLE;
  const pain = st === STATE.PAUSED_PAIN;
  const stateLabel = {
    [STATE.DEMO]: t('Watch the cartoon'), [STATE.PERFORM]: s?.waiting ? t('Get into the starting position') : t('Your turn'), [STATE.REST]: t('Rest'),
    [STATE.PAUSED_USER]: t('Paused'), [STATE.PAUSED_UNABLE]: t('Paused: I cannot see you'), [STATE.PAUSED_PAIN]: t('Stopped'),
  }[st] || '';
  const mine = reps.filter((r) => r.index === s?.index);
  const last = mine[mine.length - 1] || null;
  // the result belongs to the message only while the message is about that repetition
  const verdict = last && (msg?.kind === 'correction' || msg?.code === 'good' || msg?.code === 'unable') ? OUTCOME[last.outcome] : null;
  const captions = prefs.captions || !prefs.voice_guidance;

  return (
    <div className="stage flex min-h-[calc(100vh-4rem)] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-b border-navy-700 px-4 py-3 short:py-1 lg:px-6">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-white sm:text-2xl">{ex ? exName(ex, lang) : ''}</h1>
          <p className="text-sm text-navy-200">{t('Exercise {n} of {total}', { n: (s?.index ?? 0) + 1, total: s?.total ?? plan.items.length })}{simulated && `, ${t('Simulated')}`}</p>
        </div>
        <div className="flex items-center gap-4">
          <p className="rounded bg-navy-700 px-3 py-1.5 font-bold text-white" role="status">{stateLabel}</p>
          <p className="num text-navy-200" dir="ltr"><span className="sr-only">{t('Time')} </span>{Math.floor(clock / 60)}:{String(clock % 60).padStart(2, '0')}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section aria-label={t('Cartoon coach')} className="min-w-0 border-e border-navy-700">
          <div className="relative h-[27vh] min-h-[190px] sm:h-[38vh] sm:min-h-[240px] short:!h-[34vh] short:!min-h-[140px]">
            {webgl ? (
              <CartoonView ref={cartoon} stage="dark" view={view} character={prefs.character} skeleton={skeleton} reduceMotion={prefs.reduce_motion} label={t('The cartoon coach shows the movement')} onError={() => setWebgl(false)} />
            ) : (
              <div className="p-4"><Alert kind="warn" title={t('3D view is not available on this device')}>{t('Follow the written steps below instead.')}</Alert></div>
            )}
            {st === STATE.REST && s?.restRemaining != null && (
              <div className="absolute inset-0 grid place-content-center justify-items-center bg-navy-950/85">
                <p className="num text-7xl font-extrabold text-white" role="timer">{s.restRemaining}</p>
                <p className="mt-1 text-navy-100">{t('seconds of rest')}</p>
              </div>
            )}
          </div>
          <div className="stage-bar hidden border-t px-3 py-2 sm:block short:!hidden"><StageTools scene={() => cartoon.current?.scene} view={view} onView={setView} skeleton={skeleton} onSkeleton={setSkeleton} /></div>
        </section>

        <section aria-label={t('Camera')} className="relative min-w-0">
          <CameraPreview trk={trk} show={showPreview} mirror={mirror} simulated={simulated} className="h-[27vh] min-h-[190px] sm:h-[38vh] sm:min-h-[240px] short:!h-[34vh] short:!min-h-[140px]">
            {trk.status === 'error' && <div className="absolute inset-x-3 top-3"><CameraAdvice trk={trk} /><button type="button" className="btn btn-stage-primary btn-sm mt-2" onClick={trk.start}>{t('Restart camera')}</button></div>}
            {st === STATE.PERFORM && trk.status === 'ready' && trk.hints.some((h) => h !== 'no_person') && <div className="absolute inset-x-3 top-3"><CameraAdvice trk={{ ...trk, hints: trk.hints.filter((h) => h !== 'no_person') }} /></div>}
          </CameraPreview>
          {!showPreview && <p className="grid h-[27vh] min-h-[190px] place-items-center p-3 text-center text-navy-100 max-sm:text-sm sm:h-[38vh] sm:min-h-[240px] short:!h-[34vh] short:!min-h-[140px]">{t('The picture is hidden but the camera is still being analysed on this device.')}</p>}
          <div className="stage-bar flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t px-3 py-2 short:absolute short:inset-x-0 short:bottom-0 short:border-0 short:!bg-transparent short:py-1">
            <p className="num text-sm text-navy-100">{s?.trackingOk ? t('Tracking you') : t('Not tracking')}{trk.fps ? <>, <bdi>{trk.fps} fps</bdi></> : null}</p>
            <button type="button" className="btn btn-stage btn-sm" onClick={() => setShowPreview((v) => !v)}><Icon name={showPreview ? 'unseen' : 'show'} className="h-4 w-4" />{showPreview ? t('Hide picture') : t('Show picture')}</button>
          </div>
        </section>
      </div>

      {pain ? (
        <PainPanel onStop={() => engine.stop()} onContinue={() => setConfirm('pain-continue')} confirming={confirm === 'pain-continue'} onConfirm={() => engine.resume()} onCancel={() => setConfirm('')} />
      ) : (
        <>
          <div className="grid gap-x-8 gap-y-5 border-t border-navy-700 px-4 py-5 short:py-2 md:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)] lg:px-6">
            <div className="max-md:flex max-md:items-baseline max-md:gap-3" aria-live="polite">
              <p className="num text-6xl font-extrabold leading-none text-white" dir="ltr"><span key={s?.reps.done ?? 0} className="inline-block animate-tick">{s?.reps.done ?? 0}</span><span className="text-3xl font-bold text-navy-200"> / {s?.reps.target ?? 0}</span></p>
              <p className="mt-1 text-navy-200">{t('Repetitions')}</p>
            </div>
            <div className="min-w-0">
              {captions && (
                <div aria-live="assertive" className="min-h-[5.5rem] short:min-h-[4rem]">
                  {verdict && <p className={`mb-1 flex items-center gap-2 font-bold ${verdict.stage}`}><Icon name={verdict.icon} />{t(verdict.label)}</p>}
                  <p key={msgText_} className="animate-enter text-xl font-bold leading-snug text-white sm:text-2xl sm:leading-snug">{msgText_}</p>
                </div>
              )}
              {!captions && verdict && <p className={`flex items-center gap-2 text-xl font-bold ${verdict.stage}`}><Icon name={verdict.icon} />{t(verdict.label)}</p>}
              {voiceNote && <p className="help mt-1">{voiceNote}</p>}
              {mine.length > 0 && (
                <ol className="mt-3 flex flex-wrap gap-1" aria-label={t('Results so far')}>
                  {mine.map((r, i) => <li key={i} title={`${t(OUTCOME[r.outcome].label)}${r.reasons.length ? `: ${r.reasons.map((x) => FAULT_LABELS[x]?.[lang] ?? x).join(', ')}` : ''}`} className={`grid h-7 w-7 place-items-center rounded-sm bg-navy-800 ${OUTCOME[r.outcome].stage}`}><Icon name={OUTCOME[r.outcome].icon} className="h-4 w-4" /><span className="sr-only">{t(OUTCOME[r.outcome].label)}</span></li>)}
                </ol>
              )}
            </div>
            {it && <LiveChecks item={it} engine={engine} last={last} mirrorPose={() => cartoon.current?.scene?.player.mirror.pose} />}
          </div>
          {it && (
            <details className="border-t border-navy-700 px-4 lg:px-6">
              <summary className="min-h-[48px] font-bold text-navy-50">{t('Written steps')}</summary>
              <ol className="list-decimal space-y-1.5 pb-5 ps-6 text-lg">
                {(it.item.exercise.instructions[lang] || it.item.exercise.instructions.en).map((line, i) => <li key={i}>{line}</li>)}
              </ol>
            </details>
          )}
          <div className="stage-bar sticky bottom-0 z-20 mt-auto border-t p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] lg:px-6">
            {confirm === 'skip' || confirm === 'stop' ? (
              <div className="flex flex-wrap items-center gap-3" role="alertdialog" aria-label={confirm === 'skip' ? t('Skip this exercise?') : t('End the session?')}>
                <p className="text-lg font-bold text-white">{confirm === 'skip' ? t('Skip this exercise?') : t('End the session?')}</p>
                <button type="button" autoFocus className="btn btn-stage-primary" onClick={() => (confirm === 'skip' ? engine.skipExercise() : engine.stop())}>{confirm === 'skip' ? t('Yes, skip') : t('Yes, end')}</button>
                <button type="button" className="btn btn-stage" onClick={() => setConfirm('')}>{t('No')}</button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {paused ? <button type="button" className="btn btn-stage-primary" onClick={() => engine.resume()}><Icon name="play" filled />{t('Continue')}</button> : <button type="button" className="btn btn-stage" onClick={() => engine.pause()} disabled={st === STATE.IDLE}><Icon name="pause" />{t('Pause')}</button>}
                {st === STATE.REST && <button type="button" className="btn btn-stage" onClick={() => engine.skipRest()}>{t('End the rest')}</button>}
                <button type="button" className="btn btn-stage" onClick={() => engine.repeatDemo()} disabled={st === STATE.REST || st === STATE.DEMO}>{t('Show demo again')}</button>
                <button type="button" className="btn btn-stage" onClick={() => setConfirm('skip')} disabled={st === STATE.REST}>{t("I can't do this one")}</button>
                <button type="button" className="btn btn-stage" onClick={() => setConfirm('stop')}>{t('Stop session')}</button>
                <button type="button" className="btn btn-danger ms-auto min-h-[52px] px-5 text-lg max-sm:w-full" onClick={() => engine.reportPain()}><Icon name="stop" filled />{t('I feel pain')}</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ComfortChoice({ name, value, onChange }) {
  const { t } = usePrefs();
  return (
    <fieldset>
      <legend className="sr-only">{t('How do you feel right now?')}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {COMFORT.map(([v, label]) => (
          <label key={v} className={`choice ${value === v ? 'choice-on' : ''}`}><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} /> {t(label)}</label>
        ))}
      </div>
    </fieldset>
  );
}

/** Range, timing, posture and arm direction while the patient moves. It reads the engine and never changes a result. */
function LiveChecks({ item, engine, last, mirrorPose }) {
  const { t } = usePrefs();
  const [now, setNow] = useState({ trunk: null, arms: null });
  const performing = engine.state === STATE.PERFORM;
  const poseRef = useRef(mirrorPose);
  poseRef.current = mirrorPose;
  useEffect(() => {
    if (!performing) { setNow({ trunk: null, arms: null }); return undefined; }
    const id = setInterval(() => {
      const ok = engine.live.valid;
      setNow({ trunk: ok ? engine.live.trunk : null, arms: ok ? armDirection(item.item.exercise, item.side, poseRef.current()) : null });
    }, 300);
    return () => clearInterval(id);
  }, [performing, engine, item]);
  const read = useCallback(() => {
    if (engine.state !== STATE.PERFORM || !engine.live.valid) return NaN;
    const v = item.primary.map((k) => engine.live.angles[k]);
    return v.reduce((a, b) => a + b, 0) / v.length;
  }, [engine, item]);
  const max = item.evalCfg.trunk_tilt_max;
  const ref = item.ref.duration_ms;
  const longest = Math.max(ref, last?.ms ?? 0);
  const row = (label, text, ok) => (
    <div className="flex justify-between gap-3 border-t border-navy-700 py-1.5"><dt className="text-navy-200">{label}</dt><dd className={`flex items-center gap-1.5 text-end font-semibold ${ok === false ? 'text-adjust-400' : 'text-white'}`}>{ok === false && <Icon name="adjust" className="h-4 w-4" />}{text}</dd></div>
  );
  return (
    <div className="min-w-0 space-y-3">
      <RangeGauge rest={item.refRest} limits={item.evalCfg.limits} read={read} peak={last?.peak ?? null} />
      <dl className="num text-sm">
        <div className="border-t border-navy-700 py-2">
          <dt className="flex justify-between gap-3 text-navy-200"><span>{t('Last repetition')}</span><b className="text-white">{last ? t('{s} s', { s: (last.ms / 1000).toFixed(1) }) : '—'}</b></dt>
          <dd className="mt-1.5 space-y-1" aria-hidden dir="ltr">
            <span className="block h-1.5 rounded-full bg-white" style={{ width: `${((last?.ms ?? 0) / longest) * 100}%` }} />
            <span className="block h-1.5 rounded-full bg-teal-400" style={{ width: `${(ref / longest) * 100}%` }} />
          </dd>
          <dd className="mt-1 flex justify-between gap-3 text-navy-200"><span>{t('Reference')}</span><span>{t('{s} s', { s: (ref / 1000).toFixed(1) })}</span></dd>
        </div>
        {max != null && row(t('Posture'), now.trunk == null ? '—' : now.trunk > max ? t('Leaning') : t('Upright'), now.trunk == null ? undefined : now.trunk <= max)}
        {item.item.exercise.config.demo.motion.shoulder && row(t('Arm direction'), now.arms ? t(DIRECTION[now.arms.now]) : '—', now.arms?.ok)}
      </dl>
    </div>
  );
}

function PainPanel({ onStop, onContinue, confirming, onConfirm, onCancel }) {
  const { t } = usePrefs();
  const box = useRef(null);
  useEffect(() => { box.current?.focus(); box.current?.scrollIntoView?.({ block: 'end' }); }, []);
  return (
    <div ref={box} tabIndex={-1} className="border-t-4 border-danger-600 bg-danger-50 px-4 py-7 text-ink outline-none lg:px-6" role="alertdialog" aria-labelledby="pain-title" aria-describedby="pain-text">
      <h2 id="pain-title" className="text-2xl font-extrabold text-danger-800 sm:text-3xl">{t('Please stop. Tell your physiotherapist about the pain.')}</h2>
      <p id="pain-text" className="mt-2 text-lg">{t('They have been notified in your results. The exercise will not carry on by itself.')}</p>
      {confirming ? (
        <div className="mt-5">
          <p className="font-bold">{t('Only continue if your physiotherapist or you are sure it is safe. Continue?')}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" onClick={onCancel}>{t('No')}</button>
            <button type="button" className="btn btn-secondary" onClick={onConfirm}>{t('Yes, continue')}</button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary btn-lg" onClick={onStop}>{t('End the session')}</button>
          <button type="button" className="btn btn-secondary btn-lg" onClick={onContinue}>{t('The pain has passed, continue')}</button>
        </div>
      )}
    </div>
  );
}

const ROW_STATUS = { completed: ['good', T('Completed')], skipped: ['neutral', T('Skipped')], incomplete: ['warn', T('Not finished')] };

function Summary({ simulated, summary, plan, sessionId, post, setPost, onRetry }) {
  const { t, lang } = usePrefs();
  const [sent, setSent] = useState(''); // '' | saved | failed
  const byEx = useMemo(() => Object.fromEntries(plan.items.map((i) => [i.exercise_id, i.exercise])), [plan]);
  const send = async (v) => {
    setPost(v);
    setSent('');
    try { await api.checkin(sessionId, { stage: 'post', comfort_response: v, assistance_requested: v === 'pain' }); setSent('saved'); } catch { setSent('failed'); }
  };
  const rows = summary?.results.summaries ?? [];
  const done = summary?.status === 'completed';
  const all = done && rows.every((r) => r.status === 'completed');
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageTitle intro={<>{done ? t('You finished today’s session.') : t('You ended the session early. That is fine.')} {t('Time')}: <bdi>{Math.max(1, Math.round((summary?.seconds ?? 0) / 60))}</bdi> {t('min')}.</>}>{all ? t('Well done!') : t('Session ended')}</PageTitle>
      {summary && !summary.saved && (
        <Alert kind="error" title={t('Your results are not saved yet.')}>
          <p>{t('Keep this page open, check your connection and try again.')}</p>
          <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={onRetry}>{t('Save my results')}</button>
        </Alert>
      )}
      <Section title={t('Your repetitions')} flush>
        {rows.length === 0 && <p className="panel-body">{t('No exercises were finished this time.')}</p>}
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.exercise_id} className="space-y-3 px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-lg font-bold">{byEx[r.exercise_id] ? exName(byEx[r.exercise_id], lang) : `#${r.exercise_id}`} <span className="num font-normal text-muted"><bdi>{r.completed_reps} / {r.target_reps}</bdi></span></p>
                <Badge kind={ROW_STATUS[r.status][0]}>{t(ROW_STATUS[r.status][1])}</Badge>
              </div>
              <OutcomeBar met={r.completed_reps} corrected={r.correction_count} unseen={r.unable_count} />
            </li>
          ))}
        </ul>
        <p className="help border-t border-line px-4 py-3 sm:px-5">{t('Repetitions that could not be seen are never counted against you.')}</p>
      </Section>
      <Section title={t('How do you feel now?')}>
        <div className="space-y-4">
          <ComfortChoice name="post" value={post} onChange={send} />
          {post === 'pain' && sent === 'saved' && <Alert kind="warn">{t('Please tell your physiotherapist about the pain. It has been noted in your results.')}</Alert>}
          {post && post !== 'pain' && sent === 'saved' && <Alert kind="good">{t('Thank you. Saved.')}</Alert>}
          {sent === 'failed' && <Alert kind="error">{post === 'pain' ? t('We could not send this to your physiotherapist, so please contact them yourself.') : t('Not saved. Check your connection and try again.')}</Alert>}
        </div>
      </Section>
      <div className="flex flex-wrap gap-3">
        <Link className="btn btn-primary" to="/">{t('Back to home')}</Link>
        <Link className="btn btn-secondary" to={simulated ? '/progress?data=simulated' : '/progress'}>{t('See my progress')}</Link>
      </div>
    </div>
  );
}
