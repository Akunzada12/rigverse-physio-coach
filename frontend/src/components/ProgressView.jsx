import { BarController, BarElement, CategoryScale, Chart, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { useEffect, useRef, useState } from 'react';
import { usePrefs } from '../context/PrefsContext.jsx';
import { color, series } from '../design/tokens.js';
import { Alert, Badge, Empty, Facts, OutcomeBar, Section, fmtDate, fmtDateTime, pct } from './ui.jsx';

Chart.register(BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend);

// series colours come from the design tokens; line charts also use a different marker shape per series
const [MAIN, SECOND] = series;

Chart.defaults.font.family = '"Manrope Variable", system-ui, sans-serif';
Chart.defaults.color = color.muted;
Chart.defaults.plugins.tooltip.backgroundColor = color.navy[900];
Chart.defaults.plugins.tooltip.padding = 10;
Chart.defaults.plugins.tooltip.cornerRadius = 6;
Chart.defaults.plugins.legend.labels.usePointStyle = true;
Chart.defaults.elements.bar.borderRadius = 3;
Chart.defaults.elements.bar.borderSkipped = false;
Chart.defaults.scale.grid.color = color.line;

function useChart(build, deps) {
  const ref = useRef(null);
  const { prefs } = usePrefs();
  useEffect(() => {
    if (!ref.current) return undefined;
    const cfg = build();
    cfg.options = { ...cfg.options, animation: prefs.reduce_motion ? false : { duration: 350 } };
    const chart = new Chart(ref.current, cfg);
    return () => chart.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, prefs.reduce_motion]);
  return ref;
}

function ChartBox({ title, label, children, table }) {
  const { t } = usePrefs();
  return (
    <Section title={title}>
      <div className="h-64" role="img" aria-label={label}>{children}</div>
      {table && (
        <details className="mt-3">
          <summary className="min-h-[44px] !justify-start text-sm font-bold text-teal-700">{t('Show as a table')}</summary>
          <div className="mt-2 overflow-x-auto">{table}</div>
        </details>
      )}
    </Section>
  );
}

/** Progress for a patient: shown to the patient and (with the same numbers) to their physiotherapist. */
export default function ProgressView({ data }) {
  const { t, lang } = usePrefs();
  const [all, setAll] = useState(false);
  const weekly = data.weekly;
  const exercises = data.exercises;
  const trendEx = exercises.filter((e) => e.peak_trend.length > 1);

  const weeklyRef = useChart(() => ({
    type: 'bar',
    data: { labels: weekly.map((w) => w.week), datasets: [{ label: t('Good repetitions'), data: weekly.map((w) => w.completed_reps), backgroundColor: MAIN }, { label: t('Sessions'), data: weekly.map((w) => w.sessions), backgroundColor: SECOND }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
  }), [weekly, lang]);

  const rateRef = useChart(() => ({
    type: 'bar',
    data: { labels: exercises.map((e) => (lang === 'ur' && e.name_ur ? e.name_ur : e.name)), datasets: [{ label: t('Criteria met (of the repetitions that could be checked)'), data: exercises.map((e) => (e.criteria_met_rate == null ? 0 : Math.round(e.criteria_met_rate * 100))), backgroundColor: MAIN }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, scales: { x: { min: 0, max: 100, ticks: { callback: (v) => `${v}%` } } } },
  }), [exercises, lang]);

  const palette = series;
  const shapes = ['circle', 'rect', 'triangle', 'rectRot', 'cross', 'star'];
  const dates = [...new Set(trendEx.flatMap((e) => e.peak_trend.map((p) => p.date)))].sort();
  const trendRef = useChart(() => ({
    type: 'line',
    data: {
      labels: dates.map((d) => new Date(d).toLocaleDateString(lang === 'ur' ? 'ur-PK' : undefined, { day: 'numeric', month: 'short' })),
      datasets: trendEx.map((e, i) => ({
        label: lang === 'ur' && e.name_ur ? e.name_ur : e.name, borderColor: palette[i % 6], backgroundColor: palette[i % 6], pointStyle: shapes[i % 6], pointRadius: 5, spanGaps: true, tension: 0.2,
        data: dates.map((d) => e.peak_trend.find((p) => p.date === d)?.avg_peak ?? null),
      })),
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { title: { display: true, text: t('Average peak angle') } } } },
  }), [trendEx, lang]);

  const tot = data.totals;
  const nameOf = (e) => (lang === 'ur' && e.name_ur ? e.name_ur : e.name);
  const history = [...data.sessions].reverse();
  const shown = all ? history : history.slice(0, 8);
  const met = exercises.reduce((n, e) => n + e.reps_met, 0);
  const corrected = exercises.reduce((n, e) => n + e.reps_needing_correction, 0);
  const unseen = exercises.reduce((n, e) => n + e.reps_unable_to_assess, 0);
  const simulated = data.data_source === 'simulated';
  if (tot.sessions === 0) return <div className="panel"><Empty title={simulated ? t('No simulated sessions yet.') : t('No real-camera sessions yet.')}>{simulated ? t('Charts and results appear after the first session.') : t('Charts and results appear after the first session. Sessions made with the demo camera are under “Simulated”.')}</Empty></div>;
  return (
    <div className="space-y-6">
      {simulated && <Alert kind="warn" title={t('Simulated data')}>{t('These results come from the demo camera, not from a real person.')}</Alert>}
      <Facts items={[
        { label: t('Sessions'), value: tot.sessions, hint: `${tot.completed_sessions} ${t('finished')}` },
        { label: t('Minutes exercised'), value: tot.total_minutes },
        { label: t('Repetitions attempted'), value: tot.attempted_reps },
        { label: t('Pain reports'), value: data.comfort.pain },
      ]} />

      <Section title={t('How the repetitions went')}><OutcomeBar met={met} corrected={corrected} unseen={unseen} /><p className="help mt-3">{t('Repetitions that could not be seen well enough are listed separately. They are never counted as mistakes.')}</p></Section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ChartBox title={t('Each week')} label={t('Bar chart of good repetitions and sessions each week')}
          table={<Table head={[t('Week'), t('Sessions'), t('Good repetitions')]} rows={weekly.map((w) => [w.week, w.sessions, w.completed_reps])} />}>
          <canvas ref={weeklyRef} />
        </ChartBox>
        <ChartBox title={t('Movements that met the approved reference')} label={t('Bar chart of the share of repetitions that met the criteria, per exercise')}
          table={<Table head={[t('Exercise'), t('Met'), t('Needed correction'), t('Could not be checked'), t('Criteria met')]} rows={exercises.map((e) => [nameOf(e), e.reps_met, e.reps_needing_correction, e.reps_unable_to_assess, pct(e.criteria_met_rate)])} />}>
          <canvas ref={rateRef} />
        </ChartBox>
        {trendEx.length > 0 && (
          <ChartBox title={t('Movement range over time')} label={t('Line chart of the average peak joint angle per day, per exercise')}
            table={<Table head={[t('Exercise'), t('Date'), t('Average peak angle')]} rows={trendEx.flatMap((e) => e.peak_trend.map((p) => [nameOf(e), fmtDate(p.date, lang), `${p.avg_peak}°`]))} />}>
            <canvas ref={trendRef} />
          </ChartBox>
        )}
        <Section title={t('Comfort check-ins')}>
          <dl className="num">
            {[[t('I feel fine'), data.comfort.ok], [t('A little uncomfortable'), data.comfort.mild_discomfort], [t('I have pain'), data.comfort.pain]].map(([k, v]) => <div key={k} className="flex justify-between border-b border-line py-2 last:border-0"><dt>{k}</dt><dd className="font-bold">{v}</dd></div>)}
          </dl>
          {data.recent_checkins.filter((c) => c.comfort !== 'ok').slice(0, 4).map((c, i) => (
            <p key={i} className="help mt-2 break-words"><bdi>{fmtDate(c.date, lang)}</bdi>, {c.comfort === 'pain' ? t('pain') : t('discomfort')}{c.note ? `: ${c.note}` : ''}</p>
          ))}
        </Section>
      </div>

      <Section title={t('Session history')} flush>
        <div className="overflow-x-auto">
          <table className="table num min-w-[680px]">
            <thead><tr>{[t('Date'), t('Matches reference'), t('Needs correction'), t('Could not assess'), t('Minutes'), t('Camera')].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.id}>
                  <td><b><bdi>{fmtDateTime(x.date, lang)}</bdi></b>{x.status !== 'completed' && <span className="ms-2"><Badge kind="warn">{x.status === 'stopped' ? t('Stopped early') : t('Not finished')}</Badge></span>}</td>
                  <td>{x.completed_reps}</td><td>{x.corrections}</td><td>{x.unable_to_assess}</td><td>{Math.round(x.duration_seconds / 60)}</td>
                  <td>{x.camera_source === 'simulated' ? t('Simulated') : x.camera_source === 'phone' ? t('Phone camera') : t('Webcam')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {history.length > 8 && <div className="border-t border-line p-3"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll((v) => !v)}>{all ? t('Show fewer') : t('Show all {n} sessions', { n: history.length })}</button></div>}
      </Section>
    </div>
  );
}

function Table({ head, rows }) {
  return (
    <table className="table num min-w-[420px]">
      <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}
