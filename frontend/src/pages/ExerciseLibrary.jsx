import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AngleCurve from '../components/motion/AngleCurve.jsx';
import { JOINT_LABEL } from '../components/motion/JointAngles.jsx';
import { primaryCurve } from '../components/motion/curves.js';
import { Alert, Badge, Empty, LoadError, PageTitle, Segmented, Spinner, exName, useTitle } from '../components/ui.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';
import { loadAllReferences, referenceState } from '../services/references.js';

const CAT = { upper_body: T('Arms and shoulders'), lower_body: T('Legs and hips'), seated: T('Seated') };
const STATE = { approved: ['good', T('Approved reference')], draft: ['warn', T('Draft to review')], sample: ['neutral', T('Sample only')], none: ['neutral', T('No reference')] };

export default function ExerciseLibrary() {
  const { t, lang } = usePrefs();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(null);
  const [refs, setRefs] = useState({});
  const [error, setError] = useState(null);
  const [problem, setProblem] = useState('');
  const q = params.get('q') || '';
  const cat = params.get('area') || '';
  useTitle(t('Exercise library'));
  const load = useCallback(() => {
    setError(null);
    api.exercises().then((l) => { setList(l); loadAllReferences(l).then(setRefs); }).catch(setError);
  }, []);
  useEffect(load, [load]);
  const filter = (patch) => setParams(Object.fromEntries(Object.entries({ q, area: cat, ...patch }).filter(([, v]) => v)), { replace: true });

  const customise = async (ex) => {
    try {
      const copy = await api.cloneExercise({ template_id: ex.id, name: `${ex.name} (my version)`, name_ur: ex.name_ur });
      nav(`/exercises/${copy.id}`);
    } catch (e) { setProblem(String(e.detail || e.message)); }
  };
  if (error) return <LoadError error={error} onRetry={load} />;
  if (!list) return <Spinner />;
  const shown = list.filter((e) => (!cat || e.category === cat) && `${e.name} ${e.name_ur}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <PageTitle intro={t('Templates are starting points with sample movements, not clinically validated. Review each one, record your own demonstration, and approve it before giving it to a patient.')}>{t('Exercise library')}</PageTitle>
      {problem && <Alert kind="error" className="mb-4">{problem}</Alert>}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[16rem] flex-1">
          <label className="label" htmlFor="q">{t('Search exercises')}</label>
          <input id="q" className="input" type="search" autoComplete="off" value={q} onChange={(e) => filter({ q: e.target.value })} />
        </div>
        <Segmented label={t('Area')} value={cat} onChange={(area) => filter({ area })} options={[['', t('All')], ...Object.entries(CAT).map(([k, v]) => [k, t(v)])]} />
      </div>
      <div className="panel">
        {shown.length === 0 ? <Empty title={t('No exercise matches.')} action={<button type="button" className="btn btn-secondary" onClick={() => setParams({}, { replace: true })}>{t('Clear the filters')}</button>} /> : (
          <ul className="divide-y divide-line">
            {shown.map((ex) => {
              const [kind, label] = STATE[referenceState(refs[ex.id])];
              return (
                <li key={ex.id} className="grid items-center gap-x-5 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1.5fr)_130px_minmax(0,.9fr)_auto]">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold leading-snug"><Link className="text-teal-700 hover:underline" to={`/exercises/${ex.id}`}>{exName(ex, lang)}</Link></h2>
                    <p className="text-sm text-muted">{t(CAT[ex.category] || ex.category)}{ex.category !== 'seated' && <>, {ex.posture === 'seated' ? t('seated') : t('standing')}</>}, {t('camera')} {ex.config.camera_view === 'side' ? t('from the side') : t('from the front')}</p>
                  </div>
                  <div className="hidden md:block"><AngleCurve values={primaryCurve(ex)} className="h-10 w-full" /><p className="text-center text-sm text-muted">{t(JOINT_LABEL[ex.config.primary])}</p></div>
                  <div className="flex flex-wrap gap-1.5">{refs[ex.id] && <Badge kind={kind}>{t(label)}</Badge>}{!ex.is_template && <Badge kind="info">{t('My version')}</Badge>}</div>
                  <div className="flex flex-wrap gap-2 md:justify-end">
                    {ex.is_template && <button type="button" className="btn btn-ghost btn-sm" onClick={() => customise(ex)}>{t('Make my own copy')}</button>}
                    <Link className="btn btn-secondary btn-sm" to={`/studio?exercise=${ex.id}`}>{t('Open in studio')}</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
