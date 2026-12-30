import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { Alert, Badge, Facts, Field, LoadError, OutcomeBar, Section, Spinner, exName, fmtDateTime, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';

const steps = (ex, lang) => (ex.instructions[lang]?.length ? ex.instructions[lang] : ex.instructions.en);

export default function PatientHome() {
  const { refresh } = useAuth();
  const { t, lang, prefs } = usePrefs();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [code, setCode] = useState('');
  const [linkMsg, setLinkMsg] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileMsg, setProfileMsg] = useState(''); // '' | saved | failed
  useTitle(t('Home'));

  const load = useCallback(() => {
    setError(null);
    return api.patientDashboard().then((d) => { setData(d); setProfile({ rehab_category: 'other', functional_notes: '', mobility_aid: '', ...d.profile }); }).catch(setError);
  }, []);
  useEffect(() => { load(); }, [load]);

  const link = async (e) => {
    e.preventDefault();
    setLinkMsg('');
    try { await api.linkTherapist(code.trim().toUpperCase()); await refresh(); await load(); setCode(''); } catch (err) { setLinkMsg(String(err.detail || err.message)); }
  };
  const saveProfile = async (e) => {
    e.preventDefault();
    try { await api.updateProfile(profile); setProfileMsg('saved'); } catch { setProfileMsg('failed'); }
  };
  const editProfile = (patch) => { setProfile({ ...profile, ...patch }); setProfileMsg(''); };

  if (error) return <LoadError error={error} onRetry={load} />;
  if (!data) return <Spinner />;
  const plan = data.plan;
  const active = plan?.status === 'active';
  return (
    <div className="space-y-6">
      <section className="stage on-navy overflow-hidden rounded-lg md:grid md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="p-6 sm:p-9">
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">{t('Hello, {name}', { name: data.name })}</h1>
          <p className="mt-2 text-lg text-navy-100">
            {plan ? t('Exercises ready for you: {n}', { n: plan.items.length }) : data.therapist ? t('Your physiotherapist has not set up exercises for you yet.') : t('You are not linked to a physiotherapist yet.')}
          </p>
          {active && <Link to={`/session/${plan.id}`} className="btn btn-stage-primary btn-lg mt-7 min-w-[15rem] text-xl"><Icon name="play" filled />{t('Start exercise')}</Link>}
          {data.therapist && <p className="mt-5 text-navy-200">{t('Your physiotherapist: {name}', { name: data.therapist })}</p>}
        </div>
        <img src={`/art/${prefs.character}.webp`} alt="" width="370" height="780" className="hidden h-72 w-full self-end object-contain object-bottom pt-5 md:block" />
      </section>

      {plan && !active && <Alert kind="warn">{t('This plan is paused. Please contact your physiotherapist.')}</Alert>}

      {!data.therapist && (
        <Section title={t('Link to your physiotherapist')}>
          <form onSubmit={link} className="max-w-lg space-y-4">
            <p>{t('Ask your physiotherapist for their code and enter it below. They will choose your exercises.')}</p>
            <Field label={t('Physiotherapist code')} htmlFor="code" error={linkMsg} help={t('Entering the code lets your physiotherapist see your exercise results. You can remove the link at any time in Privacy.')}>
              <input id="code" name="code" className="input uppercase" required maxLength={16} autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <button className="btn btn-primary">{t('Link')}</button>
          </form>
        </Section>
      )}

      {plan && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <Section title={t('Your exercises')} aside={<Badge kind={active ? 'good' : 'warn'}>{active ? t('Active') : t('Paused')}</Badge>} flush>
            <ol className="divide-y divide-line">
              {plan.items.map((it) => (
                <li key={it.id} className="px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold">{exName(it.exercise, lang)}</h3>
                      <p className="text-body"><bdi>{it.target_repetitions}</bdi> {t('repetitions')}</p>
                    </div>
                    <Link className="btn btn-secondary btn-sm" to={`/studio?exercise=${it.exercise_id}`}><Icon name="play" filled className="h-4 w-4" />{t('See the movement')}</Link>
                  </div>
                  {it.note && <p className="mt-3 border-s-4 border-teal-400 ps-3">{it.note}</p>}
                  <details className="mt-2">
                    <summary className="min-h-[44px] !justify-start font-bold text-teal-700">{t('How to do it')}</summary>
                    <ol className="list-decimal space-y-1.5 pb-1 ps-6">{steps(it.exercise, lang).map((s, i) => <li key={i}>{s}</li>)}</ol>
                  </details>
                </li>
              ))}
            </ol>
          </Section>
          <Section title={t('From your physiotherapist')}>
            {plan.notes ? <p className="whitespace-pre-wrap text-lg">{plan.notes}</p> : <p className="text-muted">{t('No note yet. Notes from your physiotherapist appear here.')}</p>}
          </Section>
        </div>
      )}

      <Facts items={[
        { label: t('Sessions this week'), value: data.stats.sessions_last_7_days },
        { label: t('Sessions in 30 days'), value: data.stats.sessions_30_days },
        { label: t('Repetitions that matched in 30 days'), value: data.stats.completed_reps_30_days },
      ]} />
      {data.recent_sessions.some((s) => s.camera_source === 'simulated') && <p className="help">{t('Simulated sessions are not counted in these numbers.')}</p>}

      <Section title={t('Recent sessions')} aside={data.recent_sessions.length > 0 && <Link to="/progress" className="font-bold text-teal-700 underline underline-offset-4">{t('See all my progress')}</Link>} flush>
        {data.recent_sessions.length === 0 ? <p className="panel-body text-muted">{t('Your sessions appear here after you finish the first one.')}</p> : (
          <ul className="divide-y divide-line">
            {data.recent_sessions.map((s) => (
              <li key={s.id} className="grid gap-3 px-4 py-4 sm:px-5 md:grid-cols-[13rem_minmax(0,1fr)] md:items-center">
                <p><b><bdi>{fmtDateTime(s.date, lang)}</bdi></b>{s.camera_source === 'simulated' && <span className="block text-sm text-muted">{t('Simulated')}</span>}</p>
                <OutcomeBar met={s.completed_reps} corrected={s.corrections} unseen={s.unable_to_assess} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {profile && (
        <details className="panel panel-body">
          <summary className="min-h-[44px] text-lg font-bold">{t('About me (optional)')}</summary>
          <form onSubmit={saveProfile} className="mt-2 max-w-xl space-y-4">
            <p className="help">{t('This is only a note for your physiotherapist. RigVerse never uses it to choose or change your exercises.')}</p>
            <Field label={t('Area of rehabilitation')} htmlFor="cat">
              <select id="cat" className="input" value={profile.rehab_category} onChange={(e) => editProfile({ rehab_category: e.target.value })}>
                <option value="upper_body">{t('Arms and shoulders')}</option><option value="lower_body">{t('Legs and hips')}</option><option value="seated">{t('Seated exercises')}</option><option value="other">{t('Other / not sure')}</option>
              </select>
            </Field>
            <Field label={t('Mobility aid, if any')} htmlFor="aid"><input id="aid" className="input" maxLength={120} autoComplete="off" value={profile.mobility_aid} onChange={(e) => editProfile({ mobility_aid: e.target.value })} /></Field>
            <Field label={t('Anything your physiotherapist should know')} htmlFor="notes"><textarea id="notes" className="input min-h-[96px]" maxLength={1000} value={profile.functional_notes} onChange={(e) => editProfile({ functional_notes: e.target.value })} /></Field>
            <div className="flex items-center gap-3" aria-live="polite">
              <button className="btn btn-secondary">{t('Save')}</button>
              {profileMsg === 'saved' && <span className="font-bold text-match-600">{t('Saved.')}</span>}
              {profileMsg === 'failed' && <span className="font-bold text-danger-600">{t('Not saved. Check your connection and try again.')}</span>}
            </div>
          </form>
        </details>
      )}
    </div>
  );
}
