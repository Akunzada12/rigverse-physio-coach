import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import AngleCurve from '../components/motion/AngleCurve.jsx';
import { CameraAdvice, CameraPreview, TrackingStatus } from '../components/motion/CameraPanel.jsx';
import { isInverted } from '../components/motion/curves.js';
import MovementPlayer from '../components/motion/MovementPlayer.jsx';
import { Alert, LoadError, PageTitle, Section, Spinner, exName, useTitle } from '../components/ui.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { buildReference, fillGaps } from '../engine/referenceBuilder.js';
import { expandJoints, measureJoint } from '../engine/skeleton.js';
import { useTracking } from '../pose-tracking/useTracking.js';
import { api } from '../services/api.js';

const SIDE = { both: T('Both sides together'), left: T('Left side'), right: T('Right side') };
const MAX_SECONDS = 60;
const MIN_VALID = 0.85;

export default function RecordReference() {
  const { id } = useParams();
  const { t, lang, prefs } = usePrefs();
  const nav = useNavigate();
  const [ex, setEx] = useState(null);
  const [error, setError] = useState(null);
  const [source, setSource] = useState('webcam');
  const [side, setSide] = useState('both');
  const [phase, setPhase] = useState('setup'); // setup | countdown | recording | review
  const [count, setCount] = useState(5);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const frames = useRef({});
  const recStart = useRef(0);
  const phaseRef = useRef('setup');
  const keysRef = useRef([]);
  const [saveError, setSaveError] = useState('');
  useTitle(t('Record a demonstration'));
  phaseRef.current = phase;

  useEffect(() => { api.exercise(id).then((e) => { setEx(e); setSide(e.config.default_side); }).catch(setError); }, [id]);

  const keys = ex ? expandJoints([...ex.config.joints, ...(ex.config.secondary || [])], side) : [];
  keysRef.current = keys;
  const primaryKeys = ex ? expandJoints([ex.config.primary], side) : [];

  const onFrame = useCallback((f) => {
    if (phaseRef.current !== 'recording') return;
    for (const k of keysRef.current) {
      let a = NaN;
      if (f.world) {
        const m = measureJoint(f.world, f.vis, k, { verticalFallback: false });
        if (m.vis >= 0.5) a = m.angle;
      }
      (frames.current[k] ||= []).push(a);
    }
    frames.current.__n = (frames.current.__n || 0) + 1;
  }, []);

  const trk = useTracking({ source, deviceId: prefs.camera_device_id, variant: prefs.model_quality, exercise: ex ? { ...ex, config: { ...ex.config, camera_view: ex.config.camera_view } } : null, side, onFrame, mirror: prefs.camera_view !== 'normal', simBehavior: 'good' });

  // `trk` is a new object on every render and the camera re-renders this page every frame, so effects must
  // read it through a ref: depending on it would restart the 1-second countdown timer on every frame.
  const trkRef = useRef(trk);
  trkRef.current = trk;

  // countdown -> recording
  useEffect(() => {
    if (phase !== 'countdown') return undefined;
    if (count <= 0) { frames.current = {}; recStart.current = performance.now(); trkRef.current.getTracker()?.restart?.(); setPhase('recording'); return undefined; }
    const id_ = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(id_);
  }, [phase, count]);

  const analyse = () => {
    const secs = (performance.now() - recStart.current) / 1000;
    const n = frames.current.__n || 0;
    const fps = n / Math.max(secs, 0.1);
    const filled = {};
    let worst = 1;
    for (const k of keysRef.current) {
      const { values, validFraction } = fillGaps(frames.current[k] || []);
      filled[k] = values;
      if (primaryKeys.includes(k)) worst = Math.min(worst, validFraction);
    }
    trkRef.current.stop();
    if (secs < 3 || n < 30) return setResult({ ok: false, reason: 'too_short' });
    if (worst < MIN_VALID) return setResult({ ok: false, reason: 'not_visible' });
    const built = buildReference(filled, fps, primaryKeys);
    setResult(built.ok && isInverted(ex, side, built.sequence_data) ? { ok: false, reason: 'inverted' } : built);
    setPhase('review');
  };
  const analyseRef = useRef(analyse); // always the latest closure (current exercise, side and joints)
  analyseRef.current = analyse;

  const stopRecording = useCallback(() => { if (phaseRef.current === 'recording') { setPhase('review'); analyseRef.current(); } }, []);

  useEffect(() => {
    if (phase !== 'recording') return undefined;
    const id_ = setInterval(() => {
      const s = (performance.now() - recStart.current) / 1000;
      setElapsed(Math.floor(s));
      if (s >= MAX_SECONDS) stopRecording();
    }, 250);
    return () => clearInterval(id_);
  }, [phase, stopRecording]);

  const save = async () => {
    setBusy(true);
    setSaveError('');
    try {
      const note = [source === 'simulated' ? 'Simulated recording (demo only, not a real demonstration).' : '', notes].filter(Boolean).join(' ');
      await api.recordReference({ exercise_id: ex.id, sequence_data: result.sequence_data, notes: note });
      nav(`/exercises/${ex.id}`);
    } catch (e) { setSaveError(String(e.detail || e.message)); setBusy(false); }
  };
  const again = () => { setResult(null); setPhase('setup'); setCount(5); setElapsed(0); };

  if (error) return <LoadError error={error} />;
  if (!ex) return <Spinner />;
  const sim = source === 'simulated';
  const ready = trk.status === 'ready';
  const recording = phase === 'recording';
  const mirror = prefs.camera_view !== 'normal';
  return (
    <div>
      <PageTitle back={`/exercises/${ex.id}`} intro={exName(ex, lang)}>{t('Record a demonstration')}</PageTitle>
      <Alert className="mb-6">{t('Do 3 to 5 slow, clean repetitions of the movement, resting between them, exactly as you want your patients to do it. RigVerse learns the movement from you. Nothing is saved until you review it, and patients only use it after you approve it.')}</Alert>

      {['setup', 'countdown', 'recording'].includes(phase) && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className="stage overflow-hidden rounded-lg" aria-label={t('Camera')}>
            <CameraPreview trk={trk} mirror={mirror} simulated={sim} className="aspect-[4/3]">
              {phase === 'countdown' && <p className="absolute inset-0 grid place-items-center bg-navy-950/60 text-8xl font-extrabold text-white" aria-live="assertive">{count}</p>}
              {recording && <p className="num absolute start-3 top-3 flex items-center gap-2 rounded bg-danger-600 px-3 py-1 font-bold text-white"><Icon name="record" filled className="h-4 w-4" />{elapsed} s</p>}
            </CameraPreview>
            <div className="stage-bar flex min-h-[80px] flex-wrap items-center gap-3 border-t p-3">
              {phase === 'setup' && (
                <>
                  <button type="button" className="btn btn-stage" onClick={trk.start} disabled={trk.status === 'starting'}><Icon name="camera" />{trk.status === 'starting' ? t('Starting…') : ready ? t('Restart camera') : t('Start camera')}</button>
                  <button type="button" className="btn btn-stage-primary" disabled={!ready} onClick={() => { setCount(5); setPhase('countdown'); }}><Icon name="record" filled className="h-4 w-4" />{t('Start recording (5 second countdown)')}</button>
                </>
              )}
              {phase === 'countdown' && <p className="text-lg font-bold text-white">{t('Get into the starting position…')}</p>}
              {recording && <button type="button" className="btn btn-danger btn-lg" onClick={stopRecording}><Icon name="stop" filled />{t('Stop and review')}</button>}
            </div>
          </section>

          <div className="space-y-5">
            <CameraAdvice trk={trk} />
            {phase === 'setup' && (
              <>
                <fieldset className="space-y-2">
                  <legend className="label">{t('Camera type')}</legend>
                  {[['webcam', T('Webcam')], ['phone', T('Phone camera')], ['simulated', T('Simulated camera (demo, no real person)')]].map(([v, label]) => (
                    <label key={v} className={`choice ${source === v ? 'choice-on' : ''}`}>
                      <input type="radio" name="src" checked={source === v} onChange={() => { trk.stop(); setSource(v); }} /> {t(label)}
                    </label>
                  ))}
                </fieldset>
                {sim && <Alert kind="warn">{t('The simulated camera records a made-up person. Use it only to try the screens: the result is labelled as a demo and should never be approved for real patients.')}</Alert>}
                {ex.config.allowed_sides.length > 1 && (
                  <div>
                    <label className="label" htmlFor="side">{t('Which side will you demonstrate?')}</label>
                    <select id="side" className="input" value={side} onChange={(e) => setSide(e.target.value)}>
                      {ex.config.allowed_sides.map((s) => <option key={s} value={s}>{t(SIDE[s])}</option>)}
                    </select>
                  </div>
                )}
              </>
            )}
            <div className="stage rounded-lg p-4"><TrackingStatus trk={trk} /></div>
          </div>
        </div>
      )}

      {result && !result.ok && (
        <section className="space-y-4">
          <Alert kind="warn" title={t('That recording could not be used')}>
            {t({
              too_short: T('The recording was too short. Record for at least a few seconds and do 3 to 5 repetitions.'),
              not_visible: T('Your joints could not be seen for enough of the recording. Step back so your whole body is in view, improve the light, and try again.'),
              inverted: T('The recording began in the middle of the movement, so rest and movement were swapped. Get into the resting position before the countdown ends, then record again.'),
              no_repetitions_found: T('No clear repetitions were found. Make the movement larger and slower, and rest at the start and end of each one.'),
            }[result.reason] || T('Please try again.'))}
          </Alert>
          <button type="button" className="btn btn-primary" onClick={again}>{t('Record again')}</button>
        </section>
      )}

      {result?.ok && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="overflow-hidden rounded-lg"><MovementPlayer exercise={ex} side={side} sequence={result.sequence_data} character={prefs.character} skeleton /></div>
          <Section title={t('Review')}>
            <div className="space-y-4">
              <p className="text-lg font-semibold">{t('{n} repetitions found. Typical length {s} seconds.', { n: result.reps, s: (result.sequence_data.duration_ms / 1000).toFixed(1) })}</p>
              <figure>
                <AngleCurve values={result.sequence_data.angles[primaryKeys[0]]} className="h-24 w-full" />
                <figcaption className="help">{t('Joint angle during one repetition')}</figcaption>
              </figure>
              <p>{t('The cartoon is replaying the average of your repetitions. Does it look like the movement you meant to show?')}</p>
              <div>
                <label className="label" htmlFor="notes">{t('Notes (optional)')}</label>
                <input id="notes" className="input" maxLength={500} autoComplete="off" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              {saveError && <Alert kind="error">{saveError}</Alert>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{t('Save as draft')}</button>
                <button type="button" className="btn btn-secondary" onClick={again}>{t('Record again')}</button>
                <Link className="btn btn-ghost" to={`/exercises/${ex.id}`}>{t('Cancel')}</Link>
              </div>
              <p className="help">{t('A draft is private to you. After saving, open the exercise to approve it.')}</p>
            </div>
          </Section>
        </div>
      )}
    </div>
  );
}
