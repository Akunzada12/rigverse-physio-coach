import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import Icon from './Icon.jsx';

const NAV = {
  therapist: [['/', T('Patients'), 'people'], ['/exercises', T('Exercise library'), 'library'], ['/studio', T('Motion studio'), 'studio'], ['/research', T('Research'), 'research']],
  patient: [['/', T('Home'), 'home'], ['/progress', T('My progress'), 'research'], ['/studio', T('See the movements'), 'studio']],
};
const ACCOUNT = [['/settings', T('Settings'), 'settings'], ['/privacy', T('Privacy'), 'privacy']];

/** The mark: a figure whose raised arm sweeps the measured angle. */
export function Logo({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-xl font-extrabold tracking-tight ${className}`} translate="no">
      <svg viewBox="0 0 32 32" aria-hidden="true" className="h-8 w-8 flex-none" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 13.5 26 7a12 12 0 0 1 1.8 9.8z" fill="#6fc7bb" />
        <circle cx="16" cy="6" r="3.4" fill="currentColor" />
        <path d="M16 13.5V20l-4.5 8M16 20l4.5 8M16 13.5 6.5 18M16 13.5 26 7" stroke="currentColor" strokeWidth="2.8" />
      </svg>
      RigVerse
    </span>
  );
}

export function LanguageButton({ className = 'nav-link' }) {
  const { lang, update } = usePrefs();
  return (
    <button type="button" className={className} lang={lang === 'en' ? 'ur' : 'en'} onClick={() => update({ language: lang === 'en' ? 'ur' : 'en' })} aria-label={lang === 'en' ? 'Switch to Urdu' : 'Switch to English'}>
      <Icon name="language" />{lang === 'en' ? 'اردو' : 'English'}
    </button>
  );
}

export function Disclaimer({ className = '' }) {
  const { t } = usePrefs();
  return <p className={className}>{t('RigVerse helps you practise the exercises your physiotherapist chose. It does not diagnose, treat or replace your physiotherapist. Stop and tell them if you feel pain.')}</p>;
}

function Links({ items, onNavigate }) {
  const { t } = usePrefs();
  return items.map(([to, label, icon]) => (
    <NavLink key={to} to={to} end={to === '/'} className="nav-link whitespace-nowrap" onClick={onNavigate}><Icon name={icon} />{t(label)}</NavLink>
  ));
}

function SignOut() {
  const { logout } = useAuth();
  const { t } = usePrefs();
  const nav = useNavigate();
  return <button type="button" className="nav-link w-full" onClick={async () => { await logout(); nav('/login'); }}><Icon name="signout" />{t('Sign out')}</button>;
}

export default function Layout() {
  const { user } = useAuth();
  const { t } = usePrefs();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const menuBtn = useRef(null);

  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); menuBtn.current?.focus(); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  const items = NAV[user?.role] || [];
  const bare = !user; // landing, sign in and registration bring their own full-width layout
  const immersive = pathname.startsWith('/studio') || pathname.startsWith('/session');
  const skip = <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-3 focus:font-bold focus:shadow-float">{t('Skip to content')}</a>;

  if (bare) return <>{skip}<main id="main" tabIndex={-1} className="outline-none"><Outlet /></main></>;

  const sidebar = user.role === 'therapist';
  return (
    <div className={`min-h-screen ${sidebar ? 'lg:grid lg:grid-cols-[232px_minmax(0,1fr)]' : ''}`}>
      {skip}
      {sidebar && (
        <aside className="sticky top-0 hidden h-screen flex-col border-e border-line bg-surface p-3 lg:flex">
          <Link to="/" className="mb-5 rounded-md px-2 py-2 text-navy-900"><Logo /></Link>
          <nav aria-label={t('Main')} className="flex flex-1 flex-col gap-1">
            <Links items={items} />
            <div className="mt-auto space-y-1 border-t border-line pt-3">
              <Links items={ACCOUNT} />
              <LanguageButton className="nav-link w-full" />
              <SignOut />
              <p className="truncate px-3 pt-2 text-sm text-muted">{user.name}</p>
            </div>
          </nav>
        </aside>
      )}
      <div className="flex min-h-screen min-w-0 flex-col">
        <header className={`sticky top-0 z-40 border-b border-line bg-surface ${sidebar ? 'lg:hidden' : ''}`}>
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 lg:px-8">
            <Link to="/" className="rounded-md text-navy-900"><Logo /></Link>
            {!sidebar && (
              <nav aria-label={t('Main')} className="hidden items-center lg:flex"><Links items={[...items, ...ACCOUNT]} /><LanguageButton /><SignOut /></nav>
            )}
            <button ref={menuBtn} type="button" className="btn btn-secondary btn-sm lg:hidden" aria-expanded={open} aria-controls="menu" onClick={() => setOpen((v) => !v)}>
              <Icon name={open ? 'close' : 'menu'} />{t('Menu')}
            </button>
          </div>
          {open && (
            <nav id="menu" aria-label={t('Menu')} className="max-h-[calc(100vh-4rem)] space-y-1 overflow-y-auto overscroll-contain border-t border-line bg-surface p-3 shadow-float lg:hidden">
              <Links items={[...items, ...ACCOUNT]} onNavigate={() => setOpen(false)} /><LanguageButton className="nav-link w-full" /><SignOut />
            </nav>
          )}
        </header>
        <main id="main" tabIndex={-1} className={`w-full flex-1 outline-none ${immersive ? '' : 'mx-auto max-w-6xl px-4 py-6 sm:py-8 lg:px-8'}`}>
          <Outlet />
        </main>
        {!immersive && <footer className="border-t border-line py-5"><Disclaimer className="mx-auto max-w-6xl px-4 text-sm text-muted lg:px-8" /></footer>}
      </div>
    </div>
  );
}
