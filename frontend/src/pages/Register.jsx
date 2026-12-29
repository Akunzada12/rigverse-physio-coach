import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import AuthFrame, { useRefusal, useWelcome } from '../components/AuthFrame.jsx';
import { Alert, Field, PasswordInput, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';
import { EMAIL } from './Login.jsx';

export default function Register() {
  const { user, register } = useAuth();
  const { t } = usePrefs();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const role = params.get('role') === 'therapist' ? 'therapist' : 'patient';
  const [f, setF] = useState({ name: '', email: '', password: '', therapist_code: '', invite_code: '', qualifications: '', consent: false });
  const [error, setError] = useState('');
  const [problems, setProblems] = useState({});
  const [busy, setBusy] = useState(false);
  const [refused, refuse] = useRefusal();
  const [welcome, greet] = useWelcome();
  const form = useRef(null);
  useTitle(t('Create your account'));
  if (user) return <Navigate to="/" replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const wire = (k, help) => ({ id: k, name: k, value: f[k], onChange: set(k), 'aria-invalid': !!problems[k], 'aria-describedby': [problems[k] && `${k}-error`, help && `${k}-help`].filter(Boolean).join(' ') || undefined });

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const p = {};
    if (f.name.trim().length < 2) p.name = t('Enter your full name.');
    if (!EMAIL.test(f.email.trim())) p.email = t('Enter your email address, for example name@example.com.');
    if (f.password.length < 8) p.password = t('Use at least 8 characters.');
    if (role === 'therapist' && !f.invite_code.trim()) p.invite_code = t('Enter the invitation code.');
    if (!f.consent) p.consent = t('Tick this box to continue.');
    setProblems(p);
    setError('');
    const first = Object.keys(p)[0];
    if (first) { form.current.elements[first].focus(); return; }
    setBusy(true);
    try {
      const body = { role, name: f.name.trim(), email: f.email.trim(), password: f.password };
      if (role === 'patient' && f.therapist_code.trim()) body.therapist_code = f.therapist_code.trim().toUpperCase();
      if (role === 'therapist') Object.assign(body, { invite_code: f.invite_code.trim(), qualifications: f.qualifications });
      await register(body, greet);
      nav('/');
    } catch (err) {
      if (err.status >= 400 && err.status < 500 && err.status !== 429) refuse();
      setError(err.status ? String(err.detail || err.message) : t('The server could not be reached. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title={t('Create your account')} intro={t('Choose the account that fits you. It cannot be changed later.')} character={role === 'therapist' ? 'long' : 'short'} refused={refused} welcome={welcome}
      note={role === 'therapist' ? t('Record a movement once. Your patients practise exactly that.') : t('Your camera video stays on your own device.')}>
      <form ref={form} onSubmit={submit} noValidate className="login-fields space-y-5">
        {error && <Alert kind="error">{error}</Alert>}
        <fieldset>
          <legend className="label">{t('I am a…')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[['patient', t('Patient')], ['therapist', t('Physiotherapist')]].map(([v, label]) => (
              <label key={v} className={`choice ${role === v ? 'choice-on' : ''}`}>
                <input type="radio" name="role" value={v} checked={role === v} onChange={() => { setParams({ role: v }, { replace: true }); setProblems({}); }} /> {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t('Full name')} htmlFor="name" error={problems.name}><input className="input" autoComplete="name" {...wire('name')} /></Field>
        <Field label={t('Email')} htmlFor="email" error={problems.email}><input className="input" type="email" autoComplete="username" spellCheck={false} {...wire('email')} /></Field>
        <div data-secret><Field label={t('Password')} htmlFor="password" error={problems.password} help={t('At least 8 characters.')}><PasswordInput maxLength={72} autoComplete="new-password" {...wire('password', true)} /></Field></div>
        {role === 'patient' ? (
          <Field label={t('Physiotherapist code (optional)')} htmlFor="therapist_code" help={t('Ask your physiotherapist for their 6-character code. Entering it lets them see your exercise results and give you a plan. You can remove the link at any time.')}>
            <input className="input uppercase" maxLength={16} autoComplete="off" spellCheck={false} {...wire('therapist_code', true)} />
          </Field>
        ) : (
          <>
            <Field label={t('Invitation code')} htmlFor="invite_code" error={problems.invite_code} help={t('Physiotherapist accounts need the invitation code from whoever runs this system.')}>
              <input className="input" autoComplete="off" spellCheck={false} {...wire('invite_code', true)} />
            </Field>
            <Field label={t('Qualifications (optional)')} htmlFor="qualifications"><input className="input" maxLength={255} autoComplete="off" {...wire('qualifications')} /></Field>
          </>
        )}
        <div>
          <div className="flex items-start gap-3">
            <input id="consent" name="consent" type="checkbox" className="mt-1 h-5 w-5 flex-none" checked={f.consent} onChange={set('consent')} aria-invalid={!!problems.consent} aria-describedby={problems.consent ? 'consent-error' : undefined} />
            <label htmlFor="consent">{t('I understand that my camera video is analysed on my own device and is never uploaded. Only exercise results are stored.')}</label>
          </div>
          {problems.consent && <p id="consent-error" className="mt-1.5 text-sm font-semibold text-danger-600">{problems.consent}</p>}
        </div>
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? t('Creating…') : t('Create account')}</button>
      </form>
      <p className="mt-6">{t('Already registered?')} <Link className="font-bold text-teal-700 underline underline-offset-4" to="/login">{t('Sign in')}</Link></p>
    </AuthFrame>
  );
}
