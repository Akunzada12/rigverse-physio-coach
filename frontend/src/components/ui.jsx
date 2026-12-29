import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { T, usePrefs } from '../context/PrefsContext.jsx';
import Icon from './Icon.jsx';

export function Spinner({ label }) {
  const { t } = usePrefs();
  return (
    <div role="status" className="flex items-center justify-center gap-3 p-12 text-muted">
      <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-teal-600" />
      <span className="font-semibold">{label ?? t('Loading…')}</span>
    </div>
  );
}

const ALERT = {
  info: ['border-navy-200 bg-navy-50 text-navy-800', 'info'],
  warn: ['border-adjust-200 bg-adjust-50 text-adjust-800', 'adjust'],
  error: ['border-danger-200 bg-danger-50 text-danger-800', 'adjust'],
  good: ['border-match-200 bg-match-50 text-match-800', 'match'],
};
export function Alert({ kind = 'info', title, children, className = '' }) {
  const [box, icon] = ALERT[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`flex gap-3 rounded-md border px-4 py-3 ${box} ${className}`}>
      <Icon name={icon} className="mt-0.5 h-5 w-5" />
      <div className="min-w-0 flex-1 break-words">
        {title && <p className="font-bold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

/** A request failed: say so and offer the next step. */
export function LoadError({ error, onRetry }) {
  const { t } = usePrefs();
  return (
    <Alert kind="error" title={t('This page could not be loaded.')}>
      <p>{String(error?.detail || error?.message || error)}</p>
      {onRetry && <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={onRetry}>{t('Try again')}</button>}
    </Alert>
  );
}

export function Field({ label, help, error, children, htmlFor }) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error && <p id={`${htmlFor}-error`} className="mt-1.5 flex gap-1.5 text-sm font-semibold text-danger-600"><Icon name="adjust" className="mt-0.5 h-4 w-4" />{error}</p>}
      {help && <p id={`${htmlFor}-help`} className="help mt-1.5">{help}</p>}
    </div>
  );
}

/** Password box with a show/hide control. */
export function PasswordInput({ id, ...props }) {
  const { t } = usePrefs();
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input id={id} type={shown ? 'text' : 'password'} className="input pe-24" spellCheck={false} autoCapitalize="none" {...props} />
      <button type="button" className="absolute inset-y-1 end-1 flex items-center gap-1.5 rounded px-2.5 text-sm font-bold text-teal-700 hover:bg-teal-50" aria-pressed={shown} aria-controls={id} onClick={() => setShown((v) => !v)}>
        <Icon name={shown ? 'unseen' : 'show'} className="h-4 w-4" />{shown ? t('Hide') : t('Show')}
      </button>
    </div>
  );
}

const BADGE = {
  neutral: 'bg-navy-50 text-navy-700', good: 'bg-match-50 text-match-800', warn: 'bg-adjust-50 text-adjust-800',
  bad: 'bg-danger-50 text-danger-800', info: 'bg-unseen-50 text-unseen-800',
};
export function Badge({ kind = 'neutral', children }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-sm font-bold ${BADGE[kind]}`}>{children}</span>;
}

/** The three assessment results. The wording and icon are fixed so they read the same on every screen. */
export const OUTCOME = {
  criteria_met: { label: T('Matches reference'), icon: 'match', soft: 'bg-match-50 text-match-800', stage: 'text-match-400', solid: 'bg-match-600 text-white', bar: 'bg-match-600' },
  needs_correction: { label: T('Needs correction'), icon: 'adjust', soft: 'bg-adjust-50 text-adjust-800', stage: 'text-adjust-400', solid: 'bg-adjust-600 text-white', bar: 'bg-adjust-400' },
  unable_to_assess: { label: T('Could not assess'), icon: 'unseen', soft: 'bg-unseen-50 text-unseen-800', stage: 'text-unseen-400', solid: 'bg-unseen-600 text-white', bar: 'bg-unseen-400' },
};
export function Outcome({ value, className = '' }) {
  const { t } = usePrefs();
  const o = OUTCOME[value];
  return <span className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-sm font-bold ${o.soft} ${className}`}><Icon name={o.icon} className="h-4 w-4" />{t(o.label)}</span>;
}

/** Counts of the three results as one bar plus the numbers in words. */
export function OutcomeBar({ met, corrected, unseen }) {
  const { t } = usePrefs();
  const parts = [['criteria_met', met], ['needs_correction', corrected], ['unable_to_assess', unseen]];
  const total = met + corrected + unseen;
  if (!total) return <p className="help">{t('No repetitions recorded.')}</p>;
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm" aria-hidden>
        {parts.filter(([, n]) => n > 0).map(([k, n]) => <span key={k} className={OUTCOME[k].bar} style={{ flex: n }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map(([k, n]) => (
          <li key={k} className="flex items-center gap-1.5"><Icon name={OUTCOME[k].icon} className="h-4 w-4 text-muted" />{t(OUTCOME[k].label)} <b className="num"><bdi>{n}</bdi></b></li>
        ))}
      </ul>
    </div>
  );
}

export function PageTitle({ children, back, actions, intro }) {
  const { t } = usePrefs();
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {back && <Link to={back} className="-ms-1.5 mb-1 inline-flex min-h-[32px] items-center gap-1 rounded px-1.5 text-sm font-bold text-teal-700 hover:bg-teal-50"><Icon name="back" className="h-4 w-4" />{t('Back')}</Link>}
        <h1 className="h-page break-words">{children}</h1>
        {intro && <p className="mt-1 max-w-2xl text-body">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, aside, children, className = '', flush = false }) {
  const id = useId();
  return (
    <section className={`panel ${className}`} aria-labelledby={title ? id : undefined}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <h2 id={id} className="h-section">{title}</h2>{aside}
        </div>
      )}
      <div className={flush ? '' : 'panel-body'}>{children}</div>
    </section>
  );
}

/** Nothing here yet: what would appear, and the one thing to do about it. */
export function Empty({ title, children, action }) {
  return (
    <div className="px-4 py-10 text-center">
      <p className="font-bold text-ink">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-muted">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/** A row of plain facts: value first, label under it. */
export function Facts({ items }) {
  return (
    <dl className="panel grid grid-cols-2 divide-line max-lg:[&>*:nth-child(n+3)]:border-t max-lg:[&>*:nth-child(even)]:border-s lg:flex lg:divide-x rtl:lg:divide-x-reverse">
      {items.map(({ label, value, hint }) => (
        <div key={label} className="flex flex-1 flex-col-reverse justify-end border-line px-4 py-4 sm:px-5">
          <dt className="text-sm text-muted">{label}{hint && <span className="block">{hint}</span>}</dt>
          <dd className="num text-3xl font-bold tracking-tight text-ink"><bdi>{value}</bdi></dd>
        </div>
      ))}
    </dl>
  );
}

/** Segmented control for a small set of views. */
export function Segmented({ label, options, value, onChange, stage = false }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={stage ? 'btn btn-stage btn-sm' : `btn btn-sm ${value === v ? 'bg-teal-600 text-white' : 'btn-secondary'}`}>{text}</button>
      ))}
    </div>
  );
}

export function useTitle(title) {
  useEffect(() => { document.title = title ? `${title} · RigVerse` : 'RigVerse'; }, [title]);
}

export const fmtDate = (iso, lang = 'en') => (iso ? new Date(iso).toLocaleDateString(lang === 'ur' ? 'ur-PK' : undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (iso, lang = 'en') => (iso ? new Date(iso).toLocaleString(lang === 'ur' ? 'ur-PK' : undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...(lang === 'ur' ? { hourCycle: 'h23' } : {}) }) : '—');
export const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);

/** Pick the right-language field of an exercise. */
export const exName = (ex, lang) => (lang === 'ur' && ex.name_ur ? ex.name_ur : ex.name);
