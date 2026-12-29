import { Link } from 'react-router-dom';
import { usePrefs } from '../context/PrefsContext.jsx';
import { LanguageButton, Logo } from './Layout.jsx';

/** Sign-in and registration: the form on a quiet surface, the coach beside it on the stage colour. */
export default function AuthFrame({ title, intro, children, character = 'standard', note }) {
  const { t } = usePrefs();
  return (
    <div className="min-h-screen bg-navy-950 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,.8fr)]">
      <div className="flex min-h-screen flex-col bg-surface">
        <header className="flex h-20 items-center justify-between gap-3 px-4 sm:px-8">
          <Link to="/" className="rounded-md text-navy-900" aria-label={t('RigVerse home page')}><Logo /></Link>
          <LanguageButton className="btn btn-ghost btn-sm" />
        </header>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-14 pt-4">
          <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
          <p className="mb-7 mt-2 text-body">{intro}</p>
          {children}
        </div>
      </div>
      <aside className="stage sticky top-0 hidden h-screen flex-col justify-end overflow-hidden lg:flex">
        <img src={`/art/${character}.webp`} alt="" width="370" height="780" className="mx-auto min-h-0 flex-1 object-contain object-bottom pt-10" />
        <p className="border-t border-navy-700 bg-navy-950 px-10 py-7 text-lg text-navy-100">{note}</p>
      </aside>
    </div>
  );
}
