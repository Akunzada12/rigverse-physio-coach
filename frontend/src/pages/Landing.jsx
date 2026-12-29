import { Suspense, lazy, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { LanguageButton, Logo } from '../components/Layout.jsx';
import AngleCurve from '../components/motion/AngleCurve.jsx';
import CharacterPicker, { CHARACTER_LABEL } from '../components/motion/CharacterPicker.jsx';
import RangeGauge from '../components/motion/RangeGauge.jsx';
import { primaryCurve } from '../components/motion/curves.js';
import { OUTCOME, exName, useTitle } from '../components/ui.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import { PREVIEW_MOVEMENTS } from '../data/previewMovements.js';
import { demoPose } from '../engine/demoPose.js';
import { evaluateRep } from '../engine/evaluator.js';
import { text as message } from '../engine/messages.js';
import { poseToLandmarks } from '../engine/skeleton.js';
import { BONES } from '../pose-tracking/quality.js';

const MovementPlayer = lazy(() => import('../components/motion/MovementPlayer.jsx'));
const ARMS = PREVIEW_MOVEMENTS.find((m) => m.key === 'shoulder_abduction');
const wide = 'mx-auto w-full max-w-6xl px-4 lg:px-8';

/** Three sample repetitions put through the real comparison code, not scripted results. */
const SAMPLES = [
  { id: 'full', label: T('A full repetition'), scale: 1, valid: 1 },
  { id: 'small', label: T('A small repetition'), scale: 0.6, valid: 1 },
  { id: 'hidden', label: T('Arm out of the picture'), scale: 1, valid: 0.45 },
];
function judge({ scale, valid }) {
  const ref = primaryCurve(ARMS);
  const move = ref.map((v) => ref[0] + (v - ref[0]) * scale);
  const both = (c) => ({ shoulder_r: c, shoulder_l: c });
  const keys = ['shoulder_r', 'shoulder_l'];
  return evaluateRep({ angles: both(move), duration_ms: 5000, valid_fraction: valid, mean_visibility: 0.95, trunk_max: 0 },
    { angles: both(ref), duration_ms: 5000 }, { primary: keys, tracked: keys, direction: 1, limits: ARMS.config.limits, tolerance: ARMS.config.tolerance });
}

/** Body points as the pose model reports them, from the same code the simulated camera uses. */
function LandmarkFigure() {
  const { t } = usePrefs();
  const pts = useMemo(() => poseToLandmarks(demoPose(ARMS.config, 'both', 1)).map(([x, y]) => [150 + x * 150, 158 + y * 150]), []);
  return (
    <svg viewBox="0 0 300 320" role="img" aria-label={t('Body points found by the pose model, joined into a skeleton')} className="mx-auto h-auto w-full max-w-sm">
      <g strokeWidth="5" strokeLinecap="round" className="stroke-navy-400">{BONES.map(([a, b]) => <line key={`${a}-${b}`} x1={pts[a][0]} y1={pts[a][1]} x2={pts[b][0]} y2={pts[b][1]} />)}</g>
      <g className="fill-teal-300">{[0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].map((i) => <circle key={i} cx={pts[i][0]} cy={pts[i][1]} r="6.5" />)}</g>
      <g className="fill-none stroke-adjust-400" strokeWidth="3">{[11, 12].map((i) => <circle key={i} cx={pts[i][0]} cy={pts[i][1]} r="13" />)}</g>
    </svg>
  );
}

function Preview() {
  const { t, lang, prefs, update } = usePrefs();
  const [key, setKey] = useState(PREVIEW_MOVEMENTS[0].key);
  const movement = PREVIEW_MOVEMENTS.find((m) => m.key === key);
  const poster = <div className="grid h-[24rem] place-items-end justify-items-center bg-navy-900 sm:h-[30rem]"><img src="/art/standard.webp" alt="" width="370" height="780" className="h-full w-auto object-contain" /></div>;
  return (
    <div>
      <Suspense fallback={poster}>
        <MovementPlayer exercise={movement} character={prefs.character} skeleton stageClass="h-[24rem] sm:h-[30rem]" />
      </Suspense>
      <div className="stage-bar grid gap-4 border-t p-3 sm:grid-cols-[1fr_1.4fr]">
        <div>
          <label className="label" htmlFor="movement">{t('Sample movement')}</label>
          <select id="movement" className="input" value={key} onChange={(e) => setKey(e.target.value)}>
            {PREVIEW_MOVEMENTS.map((m) => <option key={m.key} value={m.key}>{exName(m, lang)}</option>)}
          </select>
        </div>
        <CharacterPicker value={prefs.character} onChange={(character) => update({ character })} />
      </div>
    </div>
  );
}

function Feedback() {
  const { t, lang } = usePrefs();
  const [id, setId] = useState('small');
  const sample = SAMPLES.find((s) => s.id === id);
  const result = useMemo(() => judge(sample), [sample]);
  const o = OUTCOME[result.outcome];
  const say = result.outcome === 'criteria_met' ? message('good', lang) : result.outcome === 'needs_correction' ? ARMS.config.corrections[result.reasons[0]][lang] : message('unable', lang);
  return (
    <div className="stage overflow-hidden rounded-lg">
      <div role="group" aria-label={t('Example repetition')} className="stage-bar flex flex-wrap gap-2 border-b p-3">
        {SAMPLES.map((s) => <button key={s.id} type="button" className="btn btn-stage btn-sm" aria-pressed={s.id === id} onClick={() => setId(s.id)}>{t(s.label)}</button>)}
      </div>
      <div className="p-5 sm:p-7" aria-live="polite">
        <p className={`flex items-center gap-2 text-lg font-bold ${o.stage}`}><Icon name={o.icon} className="h-6 w-6" />{t(o.label)}</p>
        <p className="mt-3 min-h-[4.5rem] text-xl font-semibold leading-snug text-white">{say}</p>
        <div className="mt-4"><RangeGauge rest={10} limits={ARMS.config.limits} peak={result.peak} /></div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { t } = usePrefs();
  useTitle('');
  const angle = Math.round(demoPose(PREVIEW_MOVEMENTS[0].config, 'both', 0.72).angles.shoulder_r);
  const steps = [
    [t('Record'), t('The physiotherapist performs 3 to 5 slow repetitions in front of a webcam.')],
    [t('Review'), t('The cartoon replays the average of those repetitions, with the joint angle drawn below it.')],
    [t('Approve'), t('Nothing reaches a patient until the physiotherapist approves it and sets the allowed range.')],
  ];
  return (
    <div>
      {/* 1. what it is */}
      <div className="stage on-navy">
        <header className={`${wide} flex h-20 items-center justify-between gap-3 text-white`}>
          <Logo />
          <nav aria-label={t('Main')} className="flex items-center gap-2">
            <LanguageButton className="btn btn-sm text-navy-100 hover:bg-navy-800" />
            <Link to="/login" className="btn btn-stage btn-sm">{t('Sign in')}</Link>
          </nav>
        </header>
        <div className={`${wide} grid items-center gap-10 pb-12 pt-4 lg:grid-cols-[1fr_1.1fr] lg:gap-14 lg:pb-16`}>
          <div>
            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl rtl:leading-normal">{t('Practise the movement your physiotherapist recorded')}</h1>
            <p className="mt-5 max-w-lg text-lg text-navy-100">{t('A cartoon coach shows the exercise. Your webcam checks each repetition on your own computer, and you get one clear correction at a time.')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register?role=patient" className="btn btn-stage-primary btn-lg">{t('Join as a patient')}</Link>
              <Link to="/register?role=therapist" className="btn btn-stage btn-lg">{t('Join as a physiotherapist')}</Link>
            </div>
          </div>
          <div className="overflow-hidden rounded-lg border border-navy-700"><Preview /></div>
        </div>
      </div>

      {/* 2. three bodies */}
      <section className="overflow-hidden bg-surface">
        <div className={`${wide} grid gap-8 py-16 lg:grid-cols-[1fr_1.7fr] lg:items-end lg:py-24`}>
          <div className="lg:pb-8">
            <h2 className="text-3xl font-extrabold tracking-tight">{t('Three bodies, one movement')}</h2>
            <p className="mt-4 text-lg text-body">{t('Pick the figure you find easiest to follow. All three use the same joint angles, so the character never changes your result.')}</p>
          </div>
          <ul className="grid grid-cols-3 items-end gap-2">
            {[['standard', 'h-44 sm:h-[19rem]'], ['long', 'h-[13.2rem] sm:h-[22.8rem]'], ['short', 'h-[10.3rem] sm:h-[17.8rem]']].map(([id, h]) => (
              <li key={id} className="text-center">
                <img src={`/art/${id}.webp`} alt="" width="370" height="780" loading="lazy" className={`mx-auto w-full object-contain object-bottom ${h}`} />
                <p className="mt-3 border-t border-line-strong pt-3 font-bold leading-tight">{t(CHARACTER_LABEL[id])}</p>
                <p className="num text-sm text-muted">{t('Shoulder at {n}°', { n: angle })}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 3. where the movement comes from */}
      <section className="border-y border-line">
        <div className={`${wide} py-16 lg:py-24`}>
          <h2 className="max-w-2xl text-3xl font-extrabold tracking-tight">{t('Every exercise starts with a physiotherapist')}</h2>
          <figure className="panel mt-8 p-4 sm:p-6">
            <AngleCurve values={primaryCurve(ARMS)} className="h-36 w-full sm:h-48" />
            <figcaption className="help mt-2">{t('Shoulder angle over one repetition of the sample exercise “arms out to the side”.')}</figcaption>
          </figure>
          <ol className="mt-8 grid gap-6 md:grid-cols-3 md:gap-10">
            {steps.map(([title, body]) => <li key={title}><h3 className="text-lg font-bold">{title}</h3><p className="mt-1 text-body">{body}</p></li>)}
          </ol>
        </div>
      </section>

      {/* 4. the camera */}
      <section className="stage">
        <div className={`${wide} grid items-center gap-10 py-16 lg:grid-cols-2 lg:py-24`}>
          <LandmarkFigure />
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight text-white">{t('Your video never leaves your computer')}</h2>
            <p className="mt-4 text-lg text-navy-100">{t('The pose model runs in your browser. It turns each camera frame into body points, and the picture is then discarded.')}</p>
            <dl className="mt-8 grid gap-6 sm:grid-cols-2">
              <div><dt className="font-bold text-white">{t('Stays with you')}</dt><dd className="mt-1 text-navy-100">{t('Camera video, images and body points.')}</dd></div>
              <div><dt className="font-bold text-white">{t('Saved to your account')}</dt><dd className="mt-1 text-navy-100">{t('Repetition counts, highest joint angle, corrections and how you felt.')}</dd></div>
            </dl>
          </div>
        </div>
      </section>

      {/* 5. feedback */}
      <section className="bg-surface">
        <div className={`${wide} grid items-start gap-10 py-16 lg:grid-cols-[1fr_1.25fr] lg:py-24`}>
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">{t('One correction at a time')}</h2>
            <p className="mt-4 text-lg text-body">{t('Choose an example repetition to see what the coach says. The wording is fixed in advance and the physiotherapist can edit it.')}</p>
            <p className="mt-4 text-body">{t('If the camera cannot see you well enough, the repetition is not counted against you.')}</p>
          </div>
          <Feedback />
        </div>
      </section>

      {/* 6. control */}
      <section className="border-y border-adjust-200 bg-adjust-50">
        <div className={`${wide} grid gap-6 py-14 lg:grid-cols-[1fr_1.5fr] lg:gap-14`}>
          <h2 className="text-3xl font-extrabold tracking-tight">{t('You can stop at any moment')}</h2>
          <p className="text-lg text-adjust-800">{t('Pause, skip an exercise or end the session with one button. If you press “I feel pain”, everything stops, your physiotherapist sees it in your results, and the session never restarts by itself.')}</p>
        </div>
      </section>

      {/* 7. two ways in */}
      <section className={`${wide} grid gap-10 py-16 lg:grid-cols-2 lg:gap-0 lg:py-24`}>
        {[
          [t('For patients'), t('You need the 6-character code from your physiotherapist, a webcam and enough room to stand 2 to 3 metres away from it.'), 'patient', t('Create a patient account'), 'lg:pe-14'],
          [t('For physiotherapists'), t('Record references, build plans with your own limits, and review each patient’s sessions. You need an invitation code from the project team.'), 'therapist', t('Create a physiotherapist account'), 'lg:border-s lg:border-line-strong lg:ps-14'],
        ].map(([title, body, role, action, cls]) => (
          <div key={role} className={cls}>
            <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
            <p className="mt-3 text-lg text-body">{body}</p>
            <Link to={`/register?role=${role}`} className="btn btn-primary mt-6">{action}</Link>
          </div>
        ))}
      </section>

      {/* 8. limits */}
      <section className="border-t border-line bg-surface">
        <div className={`${wide} grid gap-6 py-14 lg:grid-cols-[1fr_1.5fr] lg:gap-14`}>
          <h2 className="text-2xl font-extrabold tracking-tight">{t('What RigVerse is not')}</h2>
          <div className="space-y-3 text-body">
            <p>{t('It is a research prototype for supervised practice, not a medical device. It does not diagnose, treat or replace a physiotherapist.')}</p>
            <p>{t('Its accuracy with real patients has not been validated. The built-in exercises are samples that a physiotherapist must review first.')}</p>
          </div>
        </div>
      </section>
      <footer className="stage">
        <div className={`${wide} flex flex-wrap items-center justify-between gap-4 py-8`}>
          <Logo className="text-white" />
          <p className="text-sm text-navy-200">{t('Final-year project in Computer Science, UET Mardan')}</p>
        </div>
      </footer>
    </div>
  );
}
