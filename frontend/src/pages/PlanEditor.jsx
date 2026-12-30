import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Alert, Empty, Field, LoadError, PageTitle, Spinner, exName, fmtDate, useTitle } from '../components/ui.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';
import { addOnce, hasExercise, isRepeated } from '../services/planItems.js';

const SIDE = { both: T('Both sides'), left: T('Left'), right: T('Right') };
const TOLERANCE = [['', T('Standard')], ['0.15', T('Strict')], ['0.3', T('Relaxed')]];

export default function PlanEditor() {
  const { patientId } = useParams();
  const { t, lang } = usePrefs();
  const nav = useNavigate();
  const [patient, setPatient] = useState(null);
  const [library, setLibrary] = useState(null);
  const [refsByEx, setRefsByEx] = useState({});
  const [items, setItems] = useState([]);
  const [name, setName] = useState('Home exercise plan');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [repeated, setRepeated] = useState(null); // the exercise somebody tried to add twice
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [dirty, setDirty] = useState(false);
  useTitle(t('Exercise plan'));
  useEffect(() => { // closing the tab with an unsaved plan asks first
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    (async () => {
      try {
        const [p, ex] = await Promise.all([api.therapistPatient(patientId), api.exercises()]);
        setPatient(p);
        setLibrary(ex);
        const cur = p.plans.find((x) => x.status !== 'archived');
        if (cur) {
          setName(cur.name);
          setNotes(cur.notes || '');
          const map = {};
          for (const it of cur.items) map[it.exercise_id] = await loadRefs(it.exercise_id);
          setRefsByEx(map);
          setItems(cur.items.map((it) => ({
            exercise_id: it.exercise_id, reference_id: it.reference_id, target_repetitions: it.target_repetitions, side: it.side,
            extreme_min: it.permitted_limits?.extreme_min ?? '', extreme_max: it.permitted_limits?.extreme_max ?? '',
            tolerance: it.tolerance == null ? '' : String(it.tolerance), rest_seconds: it.rest_seconds, note: it.note || '',
          })));
        }
      } catch (e) { setLoadError(e); }
    })();
  }, [patientId]);

  async function loadRefs(exId) {
    const all = await api.references(exId);
    return all.filter((r) => r.approval_status === 'approved');
  }
  const exOf = (id) => library?.find((e) => e.id === id);

  const add = async (ex) => {
    if (hasExercise(items, ex.id)) { setRepeated(ex); return; }
    setRepeated(null);
    let refs;
    try { refs = refsByEx[ex.id] ?? await loadRefs(ex.id); } catch (e) { setError(String(e.detail || e.message)); return; }
    setDirty(true);
    setRefsByEx((m) => ({ ...m, [ex.id]: refs }));
    setItems((list) => addOnce(list, {
      exercise_id: ex.id, reference_id: refs[0]?.id ?? '', target_repetitions: ex.config.default_reps ?? 8, side: ex.config.default_side,
      extreme_min: ex.config.limits.extreme_min, extreme_max: ex.config.limits.extreme_max, tolerance: '', rest_seconds: ex.config.rest_seconds ?? 20, note: '',
    }));
  };
  const change = (i, patch) => { setDirty(true); setItems((l) => l.map((it, k) => (k === i ? { ...it, ...patch } : it))); };
  const move = (i, d) => { setDirty(true); setItems((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; }); };
  const remove = (i) => { setDirty(true); setRepeated(null); setItems((l) => l.filter((_, k) => k !== i)); };

  /** Suggest the permitted range from the approved reference: its peak ± 15 %. The physiotherapist decides. */
  const suggest = (i) => {
    const it = items[i];
    const ex = exOf(it.exercise_id);
    const ref = refsByEx[it.exercise_id]?.find((r) => r.id === Number(it.reference_id));
    const prim = Object.keys(ref?.joint_angles || {}).find((k) => k.startsWith(ex.config.primary));
    const peak = prim ? ref.joint_angles[prim].extreme : null;
    if (peak == null) return;
    change(i, { extreme_min: Math.round(peak * 0.85), extreme_max: Math.round(peak * 1.15) });
  };

  const problems = items.map((it, i) => {
    if (isRepeated(items, i)) return t('This exercise is already in the plan above. Remove one of them.');
    if (!it.reference_id) return t('Choose an approved reference.');
    if (Number(it.extreme_min) >= Number(it.extreme_max)) return t('The lowest allowed angle must be below the highest.');
    return '';
  });
  const valid = items.length > 0 && problems.every((p) => !p);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.createPlan({
        patient_id: Number(patientId), name, notes,
        items: items.map((it) => ({
          exercise_id: it.exercise_id, reference_id: Number(it.reference_id), target_repetitions: Number(it.target_repetitions), side: it.side,
          permitted_limits: { extreme_min: Number(it.extreme_min), extreme_max: Number(it.extreme_max) },
          tolerance: it.tolerance === '' ? null : Number(it.tolerance), rest_seconds: Number(it.rest_seconds), note: it.note,
        })),
      });
      nav(`/patients/${patientId}`);
    } catch (err) { setError(String(err.detail || err.message)); setBusy(false); }
  };

  if (loadError) return <LoadError error={loadError} />;
  if (!patient || !library) return <Spinner />;
  return (
    <form onSubmit={submit} className="space-y-6">
      <PageTitle back={`/patients/${patientId}`}>{t('Exercise plan for {name}', { name: patient.name })}</PageTitle>
      <Alert>{t('The patient will do exactly these exercises, in this order, within these limits. RigVerse never adds exercises, changes your limits or makes anything harder. Saving a new plan replaces the current one.')}</Alert>
      {error && <Alert kind="error">{error}</Alert>}

      <section className="panel panel-body grid gap-3 sm:grid-cols-2">
        <Field label={t('Plan name')} htmlFor="pn"><input id="pn" className="input" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('Note for the patient (optional)')} htmlFor="pnotes"><input id="pnotes" className="input" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></Field>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.4fr]">
        <section className="panel panel-body">
          <h2 className="mb-2 h-section">{t('Add an exercise')}</h2>
          {repeated && (
            <Alert kind="warn" className="mb-3" title={t('{name} is already in this plan.', { name: exName(repeated, lang) })}>
              {repeated.config.allowed_sides?.includes('both') === false
                ? t('Each exercise can be added once. To train the other side too, make your own copy of the exercise and add the copy.')
                : t('Each exercise can be added once. Change its repetitions or side in the plan. To train left and right, choose “Both sides”.')}
            </Alert>
          )}
          <ul className="max-h-[32rem] space-y-2 overflow-y-auto">
            {library.map((ex) => (
              <li key={ex.id} className="flex items-center justify-between gap-2 rounded-md border border-line p-2">
                <span>{exName(ex, lang)}{ex.is_template ? '' : ` · ${t('My version')}`}</span>
                <button type="button" className="btn btn-secondary btn-sm" aria-label={t('Add {name}', { name: exName(ex, lang) })} onClick={() => add(ex)}><Icon name="plus" className="h-4 w-4" />{t('Add')}</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="h-section">{t('In this plan')} ({items.length})</h2>
          {items.length === 0 && <div className="panel"><Empty title={t('Add at least one exercise.')} /></div>}
          {items.map((it, i) => {
            const ex = exOf(it.exercise_id);
            const refs = refsByEx[it.exercise_id] || [];
            return (
              <div key={i} className="panel panel-body space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="h-section">{i + 1}. {ex ? exName(ex, lang) : `#${it.exercise_id}`}</h3>
                  <div className="flex gap-1">
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={t('Move up')} onClick={() => move(i, -1)} disabled={i === 0}><Icon name="up" className="h-4 w-4" /></button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label={t('Move down')} onClick={() => move(i, 1)} disabled={i === items.length - 1}><Icon name="down" className="h-4 w-4" /></button>
                    <button type="button" className="btn btn-ghost btn-sm text-danger-600" onClick={() => remove(i)}>{t('Remove')}</button>
                  </div>
                </div>
                {refs.length === 0 ? (
                  <Alert kind="warn">{t('This exercise has no approved reference yet.')} <Link className="font-bold underline" to={`/exercises/${it.exercise_id}`}>{t('Approve one first')}</Link></Alert>
                ) : (
                  <Field label={t('Approved reference')} htmlFor={`ref${i}`}>
                    <select id={`ref${i}`} className="input" value={it.reference_id} onChange={(e) => change(i, { reference_id: e.target.value })}>
                      {refs.map((r) => <option key={r.id} value={r.id}>v{r.version} · {r.source === 'recorded' ? t('recorded demonstration') : t('approved sample')} · {fmtDate(r.approved_at || r.created_at, lang)}</option>)}
                    </select>
                  </Field>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label={t('Repetitions')} htmlFor={`r${i}`}><input id={`r${i}`} className="input" type="number" min="1" max="30" value={it.target_repetitions} onChange={(e) => change(i, { target_repetitions: e.target.value })} /></Field>
                  <Field label={t('Side')} htmlFor={`s${i}`}>
                    <select id={`s${i}`} className="input" value={it.side} onChange={(e) => change(i, { side: e.target.value })}>
                      {(ex?.config.allowed_sides || ['both']).map((s) => <option key={s} value={s}>{t(SIDE[s])}</option>)}
                    </select>
                  </Field>
                  <Field label={t('Rest after (seconds)')} htmlFor={`rest${i}`}><input id={`rest${i}`} className="input" type="number" min="0" max="300" value={it.rest_seconds} onChange={(e) => change(i, { rest_seconds: e.target.value })} /></Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label={t('Lowest allowed peak angle (°)')} htmlFor={`mn${i}`}><input id={`mn${i}`} className="input" type="number" value={it.extreme_min} onChange={(e) => change(i, { extreme_min: e.target.value })} /></Field>
                  <Field label={t('Highest allowed peak angle (°)')} htmlFor={`mx${i}`}><input id={`mx${i}`} className="input" type="number" value={it.extreme_max} onChange={(e) => change(i, { extreme_max: e.target.value })} /></Field>
                  <Field label={t('Strictness of the movement shape')} htmlFor={`tol${i}`}>
                    <select id={`tol${i}`} className="input" value={it.tolerance} onChange={(e) => change(i, { tolerance: e.target.value })}>{TOLERANCE.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>
                  </Field>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => suggest(i)} disabled={!refs.length}>{t('Suggest range from the reference (±15%)')}</button>
                  <p className="help">{t('The patient’s peak must stay inside this range. You decide: the suggestion is only a starting point.')}</p>
                </div>
                <Field label={t('Note to the patient for this exercise (optional)')} htmlFor={`note${i}`}><input id={`note${i}`} className="input" maxLength={500} value={it.note} onChange={(e) => change(i, { note: e.target.value })} /></Field>
                {problems[i] && <Alert kind="error">{problems[i]}</Alert>}
              </div>
            );
          })}
        </section>
      </div>
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-4 py-3 lg:-mx-8 lg:px-8">
        <button className="btn btn-primary text-lg" disabled={!valid || busy}>{busy ? t('Saving…') : t('Save plan for the patient')}</button>
        <Link className="btn btn-ghost" to={`/patients/${patientId}`}>{t('Cancel')}</Link>
      </div>
    </form>
  );
}
