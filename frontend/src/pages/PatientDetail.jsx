import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DataSourceSwitch, useDataSource } from '../components/DataSource.jsx';
import Icon from '../components/Icon.jsx';
import ProgressView from '../components/ProgressView.jsx';
import { Alert, Badge, Empty, LoadError, PageTitle, Section, Spinner, exName, fmtDate, useTitle } from '../components/ui.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';

const AREA = { upper_body: T('Arms and shoulders'), lower_body: T('Legs and hips'), seated: T('Seated exercises'), other: T('Other / not sure') };
const SIDE = { both: T('both sides'), left: T('left side'), right: T('right side') };
const PLAN = { active: ['good', T('Active')], paused: ['warn', T('Paused')], archived: ['neutral', T('Archived')] };

export default function PatientDetail() {
  const { patientId } = useParams();
  const { t, lang } = usePrefs();
  const [source, setSource] = useDataSource();
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState([]);
  const [error, setError] = useState(null);
  const [problem, setProblem] = useState('');
  useTitle(data?.name);
  const [msg, setMsg] = useState('');
  const load = () => {
    let current = true; // an answer that arrives after the choice changed is ignored
    api.therapistPatient(patientId, source).then((d) => current && setData(d)).catch((e) => current && setError(e));
    api.savedReports(patientId).then((r) => current && setSaved(r)).catch(() => {});
    return () => { current = false; };
  };
  useEffect(load, [patientId, source]);

  const attempt = async (fn) => { setProblem(''); setMsg(''); try { await fn(); load(); } catch (e) { setProblem(String(e.detail || e.message)); } };
  const setStatus = (plan, status) => attempt(() => api.patchPlan(plan.id, { status }));
  const snapshot = () => attempt(async () => { await api.saveReport(patientId, 90, source); setMsg(t('A dated copy of these results was saved.')); });

  if (error) return <LoadError error={error} onRetry={() => { setError(null); load(); }} />;
  if (!data) return <Spinner />;
  const current = data.plans.find((p) => p.status !== 'archived');
  const older = data.plans.filter((p) => p !== current);
  const planRow = (p) => (
    <div key={p.id} className="px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words text-lg font-bold">{p.name} <span className="text-sm font-normal text-muted"><bdi>{fmtDate(p.created_at, lang)}</bdi></span></p>
        <div className="flex items-center gap-2">
          <Badge kind={PLAN[p.status][0]}>{t(PLAN[p.status][1])}</Badge>
          {p.status === 'active' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus(p, 'paused')}>{t('Pause plan')}</button>}
          {p.status === 'paused' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStatus(p, 'active')}>{t('Resume plan')}</button>}
        </div>
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="table num min-w-[520px]">
          <thead><tr>{[t('Exercise'), t('Repetitions'), t('Side'), t('Allowed peak range')].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{p.items.map((it) => <tr key={it.id}><td>{exName(it.exercise, lang)}</td><td>{it.target_repetitions}</td><td>{t(SIDE[it.side])}</td><td><bdi>{it.permitted_limits?.extreme_min}° – {it.permitted_limits?.extreme_max}°</bdi></td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
  return (
    <div className="space-y-6">
      <PageTitle back="/" intro={data.email} actions={(
        <>
          <a className="btn btn-secondary" href={api.reportCsvUrl(patientId, 90, source)}><Icon name="download" />{source === 'simulated' ? t('Download CSV (simulated)') : t('Download CSV')}</a>
          <button type="button" className="btn btn-secondary" onClick={snapshot}>{source === 'simulated' ? t('Save a dated copy (simulated)') : t('Save a dated copy')}</button>
          <Link className="btn btn-primary" to={`/patients/${patientId}/plan`}>{current ? t('Change plan') : t('Create plan')}</Link>
        </>
      )}>{data.name}</PageTitle>
      {msg && <Alert kind="good">{msg}</Alert>}
      {problem && <Alert kind="error">{problem}</Alert>}

      <Section title={t('Exercise plan')} flush>
        {current ? planRow(current) : <Empty title={t('No plan yet')} action={<Link className="btn btn-primary" to={`/patients/${patientId}/plan`}>{t('Create plan')}</Link>}>{t('The patient cannot start a session until you create a plan.')}</Empty>}
        {older.length > 0 && <details className="border-t border-line"><summary className="min-h-[48px] px-4 font-bold text-teal-700 sm:px-5">{t('Earlier plans')} ({older.length})</summary><div className="divide-y divide-line border-t border-line">{older.map(planRow)}</div></details>}
      </Section>

      {data.profile && Object.keys(data.profile).length > 0 && (
        <Section title={t('Written by the patient')}>
          <p>{t('Area')}: <b>{t(AREA[data.profile.rehab_category] || AREA.other)}</b>{data.profile.mobility_aid ? <>, {t('Mobility aid')}: <b>{data.profile.mobility_aid}</b></> : ''}</p>
          {data.profile.functional_notes && <p className="mt-1 whitespace-pre-wrap break-words">{data.profile.functional_notes}</p>}
          <p className="help mt-2">{t('Self-reported context only. It is not a diagnosis, and RigVerse never uses it to choose exercises.')}</p>
        </Section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <h2 className="text-xl font-bold">{t('Results from the last 90 days')}</h2>
        <DataSourceSwitch value={source} onChange={setSource} />
      </div>
      <ProgressView data={data.progress} />

      {saved.length > 0 && (
        <Section title={t('Saved copies')} flush>
          <ul className="divide-y divide-line">{saved.map((r) => <li key={r.id} className="px-4 py-2.5 sm:px-5"><b><bdi>{fmtDate(r.report_date, lang)}</bdi></b> <span className="text-muted">{r.totals.sessions ?? 0} {t('sessions')}, {r.totals.completed_reps ?? 0} {t('good repetitions')}</span>{r.data_source !== 'camera' && <span className="block text-sm text-muted">{r.data_source === 'simulated' ? t('Simulated') : t('Older copy: it may include simulated sessions.')}</span>}</li>)}</ul>
        </Section>
      )}
    </div>
  );
}
