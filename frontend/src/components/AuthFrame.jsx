import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePrefs } from '../context/PrefsContext.jsx';
import { LanguageButton, Logo } from './Layout.jsx';

// three.js is large: the form is usable before the coach arrives
const CoachStage = lazy(() => import('./motion/CoachStage.jsx'));

/** How long the coach greets someone before the signed-in pages take over. */
export const WELCOME_MS = 1500;

/** The point of a field to look at: the end of the typed text, or the middle of a tick box. */
function pointOf(el) {
  const r = el.getBoundingClientRect();
  const y = r.top + r.height / 2;
  if (el.type === 'radio' || el.type === 'checkbox') return { x: r.left + r.width / 2, y };
  const typed = Math.min(el.value.length * 9 + 12, r.width);
  return { x: document.documentElement.dir === 'rtl' ? r.right - typed : r.left + typed, y };
}

/**
 * Sign-in and registration: the form on a quiet surface, the coach reacting to it on the stage.
 *   refused: the server turned the form down (the coach shakes its head)
 *   welcome: the person's name once they are in, otherwise null
 * Wrap a password field in `data-secret` and the coach covers its eyes while it is in use.
 */
export default function AuthFrame({ title, intro, children, character, note, refused = false, welcome = null }) {
  const { t } = usePrefs();
  const [use, setUse] = useState(null); // what is being filled in: 'secret' | 'field' | null
  const gaze = useRef(null); // () => screen point, asked for on every frame because the page may scroll
  const done = welcome !== null;

  // the coach looks at the mouse until a field is in use
  useEffect(() => {
    if (use) return undefined;
    gaze.current = null;
    const follow = (e) => { if (e.pointerType === 'mouse') gaze.current = () => ({ x: e.clientX, y: e.clientY }); };
    window.addEventListener('pointermove', follow);
    return () => window.removeEventListener('pointermove', follow);
  }, [use]);

  // on a phone the coach is above the form, out of sight for someone who has just pressed the button of a long one
  useEffect(() => {
    if (done && !window.matchMedia('(min-width: 1024px)').matches) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [done]);

  const enter = ({ target }) => {
    if (target.closest('[data-secret]')) setUse('secret');
    else if (target.matches('input')) { gaze.current = () => pointOf(target); setUse('field'); } else setUse(null);
  };
  const leave = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setUse(null); };
  const mood = done ? 'cheer' : refused ? 'refuse' : use === 'secret' ? 'hide' : use === 'field' ? 'attend' : 'practise';

  return (
    <div className={`login bg-navy-900 ${done ? 'login-done' : ''}`}>
      <section className="login-form bg-surface text-ink">
        <header className="flex h-16 items-center justify-between gap-3 px-4 sm:px-8 lg:h-20">
          <Link to="/" className="rounded-md text-navy-900" aria-label={t('RigVerse home page')}><Logo /></Link>
          <LanguageButton className="btn btn-ghost btn-sm" />
        </header>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-10 pt-4 lg:pb-20" onFocus={enter} onBlur={leave}>
          <div className="animate-rise">
            <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
            <p className="mb-7 mt-2 text-body">{intro}</p>
          </div>
          {children}
        </div>
      </section>
      <aside className="login-coach stage">
        <div className="min-h-0 flex-1"><Suspense fallback={null}><CoachStage mood={mood} gaze={gaze} character={character} /></Suspense></div>
        <div className="pointer-events-none relative flex items-center justify-center px-6 pb-4 text-center lg:min-h-[8.5rem] lg:px-10 lg:pb-10">
          {/* only the greeting is announced; the other lines are commentary on what the coach is doing */}
          <p role="status" className={done ? 'animate-rise text-3xl font-extrabold tracking-tight text-white' : 'sr-only'}>{done && t('Welcome, {name}', { name: welcome })}</p>
          {!done && (
            <p key={mood === 'hide' ? 'hide' : note} className="max-w-md animate-enter text-base font-semibold text-navy-100 lg:text-xl">
              {mood === 'hide' ? t('The coach is not looking.') : note}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}

/** `[refused, refuse]`: refuse() makes the coach shake its head once. */
export function useRefusal() {
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (!refused) return undefined;
    const id = setTimeout(() => setRefused(false), 1300);
    return () => clearTimeout(id);
  }, [refused]);
  return [refused, () => setRefused(true)];
}

/** `[welcome, greet]`: await greet(me) shows the greeting, without a wait when motion is reduced. */
export function useWelcome() {
  const { prefs } = usePrefs();
  const [welcome, setWelcome] = useState(null);
  const greet = (me) => {
    setWelcome(me.name);
    return prefs.reduce_motion ? undefined : new Promise((next) => { setTimeout(next, WELCOME_MS); });
  };
  return [welcome, greet];
}
