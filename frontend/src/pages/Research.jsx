import { useCallback, useEffect, useState } from 'react';
import { DataSourceSwitch, useDataSource } from '../components/DataSource.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Empty, Facts, LoadError, OutcomeBar, PageTitle, Section, Spinner, exName, useTitle } from '../components/ui.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { runSelfCheck } from '../research/selfCheck.js';
import { TARGETS } from '../research/targets.js';
import { api } from '../services/api.js';

/** What the project set out to measure. `read` returns the stored measurement; without it the study has not been done. */
const MEASURES = [
  { key: 'jointAngleError', name: T('Joint-angle error'), how: T('Needs the same movement measured with a goniometer or motion capture.') },
  { key: 'repetitionAccuracy', name: T('Repetition counting accuracy'), how: T('Needs a person counting the repetitions while the app counts them.') },
  { key: 'trackingFps', name: T('Tracking frames per second'), how: T('Shown live in the motion studio and in sessions. It is not stored yet.') },
  { key: 'timing', name: T('Movement timing'), how: T('Length of a repetition divided by the length of the approved reference.'), read: (d) => d.duration_ratio, unit: '×' },
  { key: 'dtwCost', name: T('DTW comparison cost'), how: T('Shape difference from the approved reference. 0 means the same shape.'), read: (d) => d.dtw_cost, unit: '' },
  { key: 'verdictAgreement', name: T('Agreement with the physiotherapist'), how: T('Needs a physiotherapist to judge the same repetitions without seeing the app’s result.') },
  { key: 'characterComparison', name: T('Comparison of the three characters'), how: T('Needs participants to practise with each character. New sessions store the character used; older sessions have none.') },
  { key: 'clarity', name: T('Feedback clarity and usability'), how: T('Needs a questionnaire filled in by participants.') },
];

/** Median and middle half on a common scale; the number of repetitions is always shown with it. */
function Spread({ value, max, unit }) {
  const { t } = usePrefs();
  const x = (v) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div>
      <div className="relative h-5" dir="ltr" aria-hidden>
        <span className="absolute inset-x-0 top-[9px] h-px bg-line-strong" />
        <span className="absolute top-1 h-3 rounded-sm bg-teal-200" style={{ left: x(value.q1), width: `calc(${x(value.q3)} - ${x(value.q1)})`, minWidth: '3px' }} />
        <span className="absolute top-0 h-5 w-[3px] -translate-x-1/2 bg-teal-700" style={{ left: x(value.median) }} />
      </div>
      <p className="num text-sm"><b><bdi>{value.median}{unit}</bdi></b> <span className="text-muted">{t('middle half {a} to {b}, {n} repetitions', { a: value.q1, b: value.q3, n: value.n })}</span></p>
    </div>
  );
}

function SelfCheck() {
  const { t, lang } = usePrefs();
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const templates = (await api.exercises()).filter((e) => e.is_template);
      await new Promise((r) => { setTimeout(r, 30); }); // let the button repaint first
      setRows(runSelfCheck(templates));
    } catch { setFailed(true); }
    setBusy(false);
  };
  return (
    <Section title={t('Software self-check')} aside={<button type="button" className="btn btn-secondary btn-sm" onClick={run} disabled={busy}>{busy ? t('Checking…') : rows ? t('Run again') : t('Run the check')}</button>} flush>
      <p className="panel-body max-w-3xl text-body">{t('Runs now in this browser with computer-generated movement. It checks that all three characters give the same joint angles and that known repetitions are counted. It says nothing about accuracy with real people.')}</p>
      {failed && <Alert kind="error" className="m-4">{t('The check could not run. Reload the page and try again.')}</Alert>}
      {rows && (
        <div className="overflow-x-auto border-t border-line">
          <table className="table num min-w-[560px]">
            <thead><tr><th scope="col">{t('Exercise')}</th><th scope="col">{t('Largest difference between characters')}</th><th scope="col">{t('Repetitions counted')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}><td>{exName(r.exercise, lang)}</td><td><bdi>{r.difference.toFixed(3)}°</bdi></td><td><span className="inline-flex items-center gap-1.5"><Icon name={r.counted === r.performed ? 'match' : 'adjust'} className={`h-4 w-4 ${r.counted === r.performed ? 'text-match-600' : 'text-adjust-600'}`} />{t('{a} of {b}', { a: r.counted, b: r.performed })}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export default function Research() {
  const { t, lang } = usePrefs();
  const [source, setSource] = useDataSource();
  const [all, setAll] = useState(null);
  const [error, setError] = useState(null);
  useTitle(t('Research'));
  const load = useCallback(() => { setError(null); api.researchSummary().then(setAll).catch(setError); }, []);
  useEffect(load, [load]);
  if (error) return <LoadError error={error} onRetry={load} />;
  if (!all) return <Spinner />;
  const d = all[source];
  const any = d.repetitions > 0;
  const maxOf = (k) => Math.max(...d.exercises.map((e) => e[k]?.q3 ?? 0), d[k]?.q3 ?? 0) * 1.15 || 1;
  return (
    <div className="space-y-6">
      <PageTitle intro={t('Measurements stored from the sessions of your own patients.')}
        actions={(
          <>
            <DataSourceSwitch value={source} onChange={setSource} />
            {any
              ? <a className="btn btn-secondary" href={api.researchCsvUrl(source)}><Icon name="download" />{source === 'simulated' ? t('Download repetitions CSV (simulated)') : t('Download repetitions CSV')}</a>
              : <button type="button" className="btn btn-secondary" disabled><Icon name="download" />{t('Download repetitions CSV')}</button>}
          </>
        )}>{t('Research')}</PageTitle>
      {source === 'simulated' && <Alert kind="warn" title={t('Not experimental results')}>{t('These numbers come from demo data and the simulated camera. Do not report them as findings.')}</Alert>}

      {any && <p className="help max-w-3xl">{t('The CSV file has one row for each repetition. Patients appear as a number, without name or email. Keep the file private: it is still health data.')}</p>}

      {!any ? (
        <div className="panel"><Empty title={source === 'camera' ? t('No real-camera sessions yet.') : t('No simulated sessions yet.')}>{t('Results appear here after a linked patient finishes a session with a webcam.')}</Empty></div>
      ) : (
        <>
          <Facts items={[{ label: t('Patients'), value: d.patients }, { label: t('Sessions'), value: d.sessions }, { label: t('Repetitions'), value: d.repetitions }]} />
          <Section title={t('How repetitions were judged')}><OutcomeBar met={d.criteria_met} corrected={d.needs_correction} unseen={d.unable_to_assess} /></Section>
          <Section title={t('By exercise')} flush>
            <div className="overflow-x-auto">
              <table className="table min-w-[860px]">
                <thead><tr><th scope="col">{t('Exercise')}</th><th scope="col">{t('DTW comparison cost')}</th><th scope="col">{t('Difference from the reference peak')}</th><th scope="col">{t('Length compared with the reference')}</th></tr></thead>
                <tbody>
                  {d.exercises.map((e) => (
                    <tr key={e.exercise_id}>
                      <td className="max-w-[14rem] font-bold">{exName(e, lang)}</td>
                      {[['dtw_cost', ''], ['peak_difference_deg', '°'], ['duration_ratio', '×']].map(([k, unit]) => <td key={k} className="min-w-[13rem]">{e[k] ? <Spread value={e[k]} max={maxOf(k)} unit={unit} /> : <span className="text-muted">{t('Not measured')}</span>}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="help border-t border-line px-4 py-3 sm:px-5">{t('The line marks the median and the box the middle half of the repetitions. Repetitions that could not be assessed are left out. The difference from the reference peak describes the patient’s movement; it is not the measuring error of the camera.')}</p>
          </Section>
        </>
      )}

      <Section title={t('Evaluation plan')} flush>
        <div className="overflow-x-auto">
          <table className="table min-w-[680px]">
            <thead><tr><th scope="col">{t('Measurement')}</th><th scope="col">{t('Proposed target')}</th><th scope="col">{t('Measured with real cameras')}</th></tr></thead>
            <tbody>
              {MEASURES.map((m) => {
                const v = m.read?.(all.camera);
                return (
                  <tr key={m.key}>
                    <td><b>{t(m.name)}</b><span className="mt-0.5 block max-w-md text-muted">{t(m.how)}</span></td>
                    <td>{TARGETS[m.key] ? <bdi>{TARGETS[m.key]}</bdi> : <span className="text-muted">{t('Not entered')}</span>}</td>
                    <td className="num">{v ? <><b><bdi>{v.median}{m.unit}</bdi></b> <span className="text-muted">{t('median of {n}', { n: v.n })}</span></> : <span className="text-muted">{t('No data collected')}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
      <SelfCheck />
    </div>
  );
}
