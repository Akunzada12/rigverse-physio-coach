import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import MovementPlayer from '../components/motion/MovementPlayer.jsx';
import { Alert, Badge, Field, LoadError, PageTitle, Section, Spinner, fmtDate, useTitle } from '../components/ui.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { FAULT_LABELS } from '../engine/messages.js';
import { api } from '../services/api.js';

const STATUS = { approved: ['good', T('Approved')], draft: ['warn', T('Draft: not approved')], rejected: ['bad', T('Rejected')], template: ['info', T('Sample (not approved)')] };

export default function ExerciseDetail() {
  const { id } = useParams();
  const { t, lang, prefs } = usePrefs();
  const nav = useNavigate();
  const [ex, setEx] = useState(null);
  const [refs, setRefs] = useState([]);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState(null);
  const [previewing, setPreviewing] = useState(null);
  const [problem, setProblem] = useState('');
  useTitle(ex?.name);

  const load = useCallback(async () => {
    try {
      const e = await api.exercise(id);
      setEx(e);
      setForm({
        name: e.name, name_ur: e.name_ur,
        instr_en: e.instructions.en.join('\n'), instr_ur: (e.instructions.ur || []).join('\n'),
        corrections: JSON.parse(JSON.stringify(e.config.corrections || {})),
      });
      setRefs(await api.references(id));
    } catch (err) { setError(err); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  /** null shows the built-in sample movement */
  const play = async (ref) => {
    try { setPreviewing(ref ? await api.reference(ref.id) : null); } catch (e) { setProblem(String(e.detail || e.message)); }
  };

  const decide = async (ref, approve) => {
    setMsg('');
    setProblem('');
    try {
      await api.approveReference(ref.id, approve);
      setMsg(approve ? t('Approved. You can now use it in a plan.') : t('Rejected.'));
      await load();
    } catch (e) { setProblem(String(e.detail || e.message)); }
  };
  const save = async (e) => {
    e.preventDefault();
    setMsg('');
    setProblem('');
    const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
    try {
      await api.patchExercise(id, { name: form.name, name_ur: form.name_ur, instructions: { en: lines(form.instr_en), ur: lines(form.instr_ur) }, corrections: form.corrections });
      setMsg(t('Saved.'));
      await load();
    } catch (err) { setProblem(String(err.detail || err.message)); }
  };
  const customise = async () => {
    try {
      const copy = await api.cloneExercise({ template_id: ex.id, name: `${ex.name} (my version)`, name_ur: ex.name_ur });
      nav(`/exercises/${copy.id}`);
    } catch (e) { setProblem(String(e.detail || e.message)); }
  };

  if (error) return <LoadError error={error} onRetry={load} />;
  if (!ex || !form) return <Spinner />;
  const own = !ex.is_template;
  const setCorr = (code, l, v) => setForm({ ...form, corrections: { ...form.corrections, [code]: { ...form.corrections[code], [l]: v } } });

  return (
    <div className="space-y-6">
      <PageTitle back="/exercises" actions={(
        <>
          {!own && <button type="button" className="btn btn-secondary" onClick={customise}>{t('Make my own copy')}</button>}
          <Link className="btn btn-primary" to={`/exercises/${ex.id}/record`}><Icon name="record" filled className="h-4 w-4" />{t('Record a demonstration')}</Link>
        </>
      )}>{lang === 'ur' && ex.name_ur ? ex.name_ur : ex.name}</PageTitle>
      {msg && <Alert kind="good">{msg}</Alert>}
      {problem && <Alert kind="error">{problem}</Alert>}

      <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section aria-label={t('Movement')}>
          <div className="overflow-hidden rounded-lg"><MovementPlayer exercise={ex} side={ex.config.default_side} sequence={previewing?.sequence_data ?? null} character={prefs.character} skeleton /></div>
          <p className="help mt-2">{previewing ? t('Showing the selected reference exactly as patients will see it.') : t('Showing the built-in sample movement.')}</p>
        </section>

        <Section title={t('Reference movements')} flush>
          <p className="border-b border-line bg-adjust-50 px-4 py-3 text-adjust-800 sm:px-5">{t('Patients are judged only against a reference that you have approved. Approve a reference only if it shows the movement exactly as you want it done.')}</p>
          <ul className="divide-y divide-line">
            {refs.map((r) => {
              const [kind, label] = STATUS[r.approval_status] || ['neutral', r.approval_status];
              return (
                <li key={r.id} className={`px-4 py-4 sm:px-5 ${previewing?.id === r.id ? 'bg-teal-50' : ''}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">{r.source === 'recorded' ? t('Recorded demonstration') : t('Sample')} <span className="font-normal text-muted">v{r.version}, <bdi>{fmtDate(r.created_at, lang)}</bdi></span></p>
                    <Badge kind={kind}>{t(label)}</Badge>
                  </div>
                  {r.notes && <p className="mt-1 break-words text-sm text-muted">{r.notes}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => play(r)}><Icon name="play" filled className="h-4 w-4" />{t('Preview')}</button>
                    {(r.approval_status === 'draft' || r.approval_status === 'template') && <button type="button" className="btn btn-primary btn-sm" onClick={() => decide(r, true)}>{r.approval_status === 'template' ? t('Approve this sample for my patients') : t('Approve')}</button>}
                    {r.approval_status === 'draft' && <button type="button" className="btn btn-danger-quiet btn-sm" onClick={() => decide(r, false)}>{t('Reject')}</button>}
                  </div>
                </li>
              );
            })}
            {refs.length === 0 && <li className="px-4 py-6 text-muted sm:px-5">{t('No reference yet. Record a demonstration.')}</li>}
          </ul>
        </Section>
      </div>

      {own ? (
        <form onSubmit={save} className="panel panel-body space-y-5">
          <h2 className="h-section">{t('Wording the patient sees')}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Name (English)')} htmlFor="n1"><input id="n1" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label={t('Name (Urdu)')} htmlFor="n2"><input id="n2" className="input" dir="rtl" value={form.name_ur} onChange={(e) => setForm({ ...form, name_ur: e.target.value })} /></Field>
            <Field label={t('Steps (English), one per line')} htmlFor="i1"><textarea id="i1" className="input min-h-[140px]" value={form.instr_en} onChange={(e) => setForm({ ...form, instr_en: e.target.value })} /></Field>
            <Field label={t('Steps (Urdu), one per line')} htmlFor="i2"><textarea id="i2" dir="rtl" className="input min-h-[140px]" value={form.instr_ur} onChange={(e) => setForm({ ...form, instr_ur: e.target.value })} /></Field>
          </div>
          <div>
            <h3 className="font-bold">{t('Correction messages')}</h3>
            <p className="help">{t('These are the only correction sentences the coach will say. Nothing is made up by an AI. Keep them short, kind and safe.')}</p>
            <div className="mt-2 space-y-3">
              {Object.keys(form.corrections).map((code) => (
                <div key={code} className="border-t border-line pt-3">
                  <p className="mb-1 text-sm font-bold">{FAULT_LABELS[code]?.[lang] ?? code}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input aria-label={`${code} English`} className="input" maxLength={300} value={form.corrections[code].en || ''} onChange={(e) => setCorr(code, 'en', e.target.value)} />
                    <input aria-label={`${code} Urdu`} className="input" dir="rtl" maxLength={300} value={form.corrections[code].ur || ''} onChange={(e) => setCorr(code, 'ur', e.target.value)} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <button className="btn btn-primary">{t('Save changes')}</button>
        </form>
      ) : (
        <Alert>{t('This is a shared template and is read-only. Make your own copy to change the wording or record your own demonstration.')}</Alert>
      )}
    </div>
  );
}
