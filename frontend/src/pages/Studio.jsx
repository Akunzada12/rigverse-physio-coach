import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { CameraAdvice, CameraPreview, TrackingStatus } from '../components/motion/CameraPanel.jsx';
import CharacterPicker from '../components/motion/CharacterPicker.jsx';
import JointAngles from '../components/motion/JointAngles.jsx';
import MovementPlayer from '../components/motion/MovementPlayer.jsx';
import { Alert, Empty, LoadError, Segmented, Spinner, exName, fmtDate, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { ALL_KEYS, measureJoint } from '../engine/skeleton.js';
import { useTracking } from '../pose-tracking/useTracking.js';
import { api } from '../services/api.js';

const STATUS = { approved: T('Approved'), draft: T('Draft: not approved'), rejected: T('Rejected'), template: T('Sample (not approved)') };
const SIDE = { both: T('Both sides'), left: T('Left'), right: T('Right') };

/** Physiotherapists see the whole library; patients see the exercises and approved references of their own plan. */
async function loadMovements(role) {
  if (role === 'therapist') return (await api.exercises()).map((exercise) => ({ exercise }));
  const { plan } = await api.patientDashboard();
  if (!plan) return [];
  return (await api.planDetail(plan.id)).items.map((it) => ({ exercise: it.exercise, side: it.side, reference: it.reference }));
}

export default function Studio() {
  const { user } = useAuth();
  const { t, lang, prefs, update } = usePrefs();
  const therapist = user.role === 'therapist';
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [refs, setRefs] = useState([]);
  const [reference, setReference] = useState(null); // with sequence_data
  const [side, setSide] = useState('both');
  const [mode, setMode] = useState('reference'); // reference | camera
  const [source, setSource] = useState('webcam');
  const [note, setNote] = useState(null); // {kind, text}
  const player = useRef(null);
  const measured = useRef({});
  useTitle(t('Motion studio'));

  const load = useCallback(() => { setError(null); loadMovements(user.role).then(setList).catch(setError); }, [user.role]);
  useEffect(load, [load]);

  const wanted = Number(params.get('exercise'));
  const wantedRef = Number(params.get('reference')) || null;
  const item = list?.find((m) => m.exercise.id === wanted) ?? list?.[0] ?? null;
  const exercise = item?.exercise ?? null;
  const choose = (exId, refId) => setParams(refId ? { exercise: exId, reference: refId } : { exercise: exId }, { replace: true });

  const loadRefs = useCallback(async (exId) => { const r = await api.references(exId); setRefs(r); return r; }, []);
  useEffect(() => {
    if (!item) return undefined;
    let live = true;
    setSide(item.side || item.exercise.config.default_side);
    setReference(item.reference || null);
    setRefs([]);
    if (!therapist) return undefined;
    (async () => {
      try {
        const all = await api.references(item.exercise.id);
        if (!live) return;
        setRefs(all);
        const pick = all.find((r) => r.id === wantedRef) || all.find((r) => r.approval_status === 'approved') || all[0];
        const full = pick ? await api.reference(pick.id) : null;
        if (live) setReference(full);
      } catch (e) { if (live) setNote({ kind: 'error', text: String(e.detail || e.message) }); }
    })();
    return () => { live = false; };
  }, [item, therapist, wantedRef]);

  const onFrame = useCallback((f) => {
    measured.current = f.world ? Object.fromEntries(ALL_KEYS.map((k) => [k, measureJoint(f.world, f.vis, k).angle])) : {};
    player.current?.scene?.player.setLive(f.world, f.vis, f.t / 1000);
  }, []);
  const mirror = prefs.camera_view !== 'normal';
  const trk = useTracking({ source, deviceId: prefs.camera_device_id, variant: prefs.model_quality, exercise, side, onFrame, mirror });
  const camera = mode === 'camera';
  const live = camera && trk.status === 'ready';
  useEffect(() => { if (live) trk.getTracker()?.setExercise?.(exercise.config, side); }, [exercise, side]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = useCallback(() => (live ? measured.current : player.current?.scene?.rig.pose?.angles), [live]);
  const sequence = useMemo(() => reference?.sequence_data ?? null, [reference]);

  const leaveCamera = () => { trk.stop(); setMode('reference'); };
  const decide = async (approve) => {
    setNote(null);
    try {
      const done = await api.approveReference(reference.id, approve);
      await loadRefs(exercise.id);
      choose(exercise.id, done.id);
      setNote({ kind: 'good', text: approve ? t('Approved. You can now use it in a plan.') : t('Rejected.') });
    } catch (e) { setNote({ kind: 'error', text: String(e.detail || e.message) }); }
  };

  if (error) return <div className="p-6"><LoadError error={error} onRetry={load} /></div>;
  if (!list) return <Spinner />;
  if (!exercise) return <Empty title={t('No movements to show yet.')} action={<Link className="btn btn-primary" to="/">{t('Back to home')}</Link>}>{t('Your exercises appear here when your physiotherapist gives you a plan.')}</Empty>;

  const status = reference?.approval_status;
  return (
    <div className="stage min-h-full lg:min-h-[calc(100vh-0px)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy-700 px-4 py-3 lg:px-5">
        <h1 className="text-xl font-bold text-white">{therapist ? t('Motion studio') : t('See the movements')}</h1>
        <Segmented stage label={t('What the cartoon follows')} value={mode} onChange={(m) => (m === 'camera' ? setMode(m) : leaveCamera())}
          options={[['reference', t('Reference movement')], ['camera', t('My camera')]]} />
      </div>

      <div className="grid xl:grid-cols-[264px_minmax(0,1fr)_304px]">
        {/* movement and character */}
        <div className="order-2 space-y-5 border-navy-700 p-4 max-xl:border-t xl:order-1 xl:border-e">
          <div>
            <label className="label" htmlFor="st-ex">{t('Exercise')}</label>
            <select id="st-ex" className="input" value={exercise.id} onChange={(e) => { setNote(null); choose(e.target.value); }}>
              {list.map((m) => <option key={m.exercise.id} value={m.exercise.id}>{exName(m.exercise, lang)}</option>)}
            </select>
          </div>
          {therapist && refs.length > 0 && (
            <div>
              <label className="label" htmlFor="st-ref">{t('Reference')}</label>
              <select id="st-ref" className="input" value={reference?.id ?? ''} onChange={(e) => { setNote(null); choose(exercise.id, e.target.value); }}>
                {refs.map((r) => <option key={r.id} value={r.id}>{`v${r.version}, ${t(STATUS[r.approval_status])}`}</option>)}
              </select>
            </div>
          )}
          {therapist && exercise.config.allowed_sides.length > 1 && (
            <div>
              <p className="label">{t('Side')}</p>
              <Segmented stage label={t('Side')} value={side} onChange={setSide} options={exercise.config.allowed_sides.map((s) => [s, t(SIDE[s])])} />
            </div>
          )}
          <CharacterPicker value={prefs.character} onChange={(character) => update({ character })} />
          <p className="help">{t('The character changes the look only. Joint angles and results stay the same.')}</p>
        </div>

        {/* stage */}
        <div className="order-1 min-w-0 xl:order-2">
          <MovementPlayer ref={player} exercise={exercise} side={side} sequence={sequence} character={prefs.character} live={live} skeleton
            stageClass="h-[52vh] min-h-[320px] xl:h-[calc(100vh-15.5rem)]"
            overlay={(live || reference) && <p className="pointer-events-none absolute start-4 top-4 max-w-[70%] rounded bg-navy-950 px-2.5 py-1 text-sm font-semibold text-navy-50">{live ? t('Following your camera') : status === 'approved' ? t('Approved reference') : status === 'draft' ? t('Draft: not approved') : t('Sample movement, not approved')}</p>} />
        </div>

        {/* camera, angles, approval */}
        <div className="order-3 space-y-5 border-navy-700 p-4 max-xl:border-t xl:border-s">
          {note && <Alert kind={note.kind}>{note.text}</Alert>}
          {camera && (
            <section aria-label={t('Camera')} className="space-y-3">
              <CameraPreview trk={trk} mirror={mirror} simulated={source === 'simulated'} className="aspect-[4/3] rounded-md" />
              <CameraAdvice trk={trk} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-stage-primary btn-sm flex-1" onClick={trk.status === 'ready' ? trk.stop : trk.start} disabled={trk.status === 'starting'}>
                  {trk.status === 'starting' ? t('Starting…') : trk.status === 'ready' ? t('Turn camera off') : t('Start camera')}
                </button>
              </div>
              <Segmented stage label={t('Camera type')} value={source} onChange={(s) => { trk.stop(); setSource(s); }} options={[['webcam', t('Webcam')], ['simulated', t('Simulated')]]} />
              <TrackingStatus trk={trk} />
              <p className="help">{t('Your video stays on this device. It is analysed here and is never uploaded or saved.')}</p>
            </section>
          )}
          <section>
            <h2 className="mb-1 font-bold text-white">{t('Joint angles')}</h2>
            <JointAngles exercise={exercise} side={side} sequence={sequence} read={read} />
          </section>
          {therapist && !camera && (
            <section className="space-y-3 border-t border-navy-700 pt-4">
              <h2 className="font-bold text-white">{t('Reference approval')}</h2>
              {reference && <p className="text-sm text-navy-200">{t(STATUS[status] || status)}, <bdi>{fmtDate(reference.approved_at || reference.created_at, lang)}</bdi>{reference.notes ? `. ${reference.notes}` : ''}</p>}
              {(status === 'draft' || status === 'template') && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-stage-primary btn-sm" onClick={() => decide(true)}><Icon name="check" className="h-4 w-4" />{status === 'template' ? t('Approve this sample for my patients') : t('Approve')}</button>
                  {status === 'draft' && <button type="button" className="btn btn-stage btn-sm" onClick={() => decide(false)}>{t('Reject')}</button>}
                </div>
              )}
              <Link className="btn btn-stage btn-sm" to={`/exercises/${exercise.id}/record`}><Icon name="record" filled className="h-4 w-4 text-danger-400" />{t('Record a demonstration')}</Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
