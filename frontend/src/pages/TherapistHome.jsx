import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Badge, Empty, Facts, LoadError, PageTitle, Section, Spinner, exName, fmtDate, fmtDateTime, useTitle } from '../components/ui.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';
import { loadAllReferences } from '../services/references.js';

export default function TherapistHome() {
  const { t, lang } = usePrefs();
  const [data, setData] = useState(null);
  const [refs, setRefs] = useState(null); // {exercises, byId}
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  useTitle(t('Patients'));
  const load = useCallback(() => {
    setError(null);
    api.therapistDashboard().then(setData).catch(setError);
    api.exercises().then(async (exercises) => setRefs({ exercises, byId: await loadAllReferences(exercises) })).catch(() => setRefs({ exercises: [], byId: {} }));
  }, []);
  useEffect(load, [load]);
  if (error) return <LoadError error={error} onRetry={load} />;
  if (!data) return <Spinner />;

  const copy = async () => { try { await navigator.clipboard.writeText(data.therapist_code); setCopied(true); } catch { /* clipboard blocked: the code is on screen */ } };
  const flagged = data.patients.filter((p) => p.attention.length);
  const drafts = refs ? refs.exercises.flatMap((ex) => (refs.byId[ex.id] || []).filter((r) => r.approval_status === 'draft').map((r) => ({ ex, r }))) : [];
  const approved = refs ? refs.exercises.filter((ex) => (refs.byId[ex.id] || []).some((r) => r.approval_status === 'approved')).length : 0;

  return (
    <div>
      <PageTitle intro={t('Hello, {name}', { name: data.name })} actions={<Link className="btn btn-secondary" to="/studio"><Icon name="studio" />{t('Open the motion studio')}</Link>}>{t('Your patients')}</PageTitle>

      {flagged.length > 0 && (
        <section className="mb-6 rounded-lg border border-adjust-400 bg-adjust-50" aria-labelledby="attention">
          <h2 id="attention" className="flex items-center gap-2 px-4 pt-4 text-lg font-bold text-adjust-800 sm:px-5"><Icon name="adjust" />{t('Needs your attention')}</h2>
          <ul className="divide-y divide-adjust-200 px-4 pb-1 sm:px-5">
            {flagged.flatMap((p) => p.attention.map((a, i) => (
              <li key={`${p.patient_id}-${i}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                <span className="min-w-0 break-words"><b>{p.name}</b> {a.comfort === 'pain' ? t('reported pain') : t('asked for help')}, <bdi>{fmtDate(a.date, lang)}</bdi>{a.note ? `. ${a.note}` : ''}</span>
                <Link className="font-bold text-adjust-800 underline underline-offset-4" to={`/patients/${p.patient_id}`}>{t('Review the patient')}</Link>
              </li>
            )))}
          </ul>
        </section>
      )}

      <Facts items={[
        { label: t('Patients'), value: data.patients.length },
        { label: t('Active plans'), value: data.patients.filter((p) => p.plan?.status === 'active').length },
        { label: t('Sessions in 14 days'), value: data.patients.reduce((s, p) => s + p.sessions_last_14_days, 0) },
        { label: t('Exercises with an approved reference'), value: refs ? `${approved} / ${refs.exercises.length}` : '…' },
      ]} />

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Section title={t('Patient overview')} flush>
          {data.patients.length === 0 ? (
            <Empty title={t('No patients linked yet.')}>{t('Give your code to a patient. They appear here as soon as they enter it.')}</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {data.patients.map((p) => (
                <li key={p.patient_id} className="grid gap-x-5 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_auto] md:items-center">
                  <div className="min-w-0">
                    <Link className="text-lg font-bold text-teal-700 hover:underline" to={`/patients/${p.patient_id}`}>{p.name}</Link>
                    <p className="truncate text-sm text-muted">{p.email}</p>
                  </div>
                  <div className="min-w-0 text-sm">
                    {p.plan ? <p className="flex flex-wrap items-center gap-2"><b className="break-words">{p.plan.name}</b><Badge kind={p.plan.status === 'active' ? 'good' : 'warn'}>{p.plan.status === 'active' ? t('Active') : t('Paused')}</Badge></p> : <Badge kind="warn">{t('No plan yet')}</Badge>}
                    <p className="mt-1 text-muted">{t('Last session')}: <bdi>{fmtDateTime(p.last_session, lang)}</bdi></p>
                  </div>
                  <Link className="btn btn-secondary btn-sm" to={`/patients/${p.patient_id}/plan`}>{p.plan ? t('Change plan') : t('Create plan')}</Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-1">
          <Section title={t('Your code for patients')}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-2xl font-extrabold tracking-[.16em]" translate="no" dir="ltr" aria-label={data.therapist_code.split('').join(' ')}>{data.therapist_code}</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copy}><Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" /><span aria-live="polite">{copied ? t('Copied') : t('Copy code')}</span></button>
            </div>
            <p className="help mt-3">{t('A patient who enters this code on registration is linked to you and can be given a plan.')}</p>
          </Section>
          <Section title={t('References to review')} flush>
            {!refs ? <Spinner /> : drafts.length === 0 ? (
              <p className="panel-body text-muted">{t('Nothing is waiting. A demonstration you record appears here until you approve or reject it.')}</p>
            ) : (
              <ul className="divide-y divide-line">
                {drafts.map(({ ex, r }) => (
                  <li key={r.id}><Link to={`/studio?exercise=${ex.id}&reference=${r.id}`} className="block px-4 py-3 hover:bg-teal-50 sm:px-5"><b className="text-teal-700">{exName(ex, lang)}</b><span className="block text-sm text-muted">{t('Recorded demonstration')}, <bdi>{fmtDate(r.created_at, lang)}</bdi></span></Link></li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
