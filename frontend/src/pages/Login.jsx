import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import AuthFrame, { useRefusal, useWelcome } from '../components/AuthFrame.jsx';
import { Alert, Field, PasswordInput, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { T, usePrefs } from '../context/PrefsContext.jsx';

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { user, login } = useAuth();
  const { t, prefs } = usePrefs();
  const nav = useNavigate();
  const from = useLocation().state?.from || '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [problems, setProblems] = useState({});
  const [busy, setBusy] = useState(false);
  const [refused, refuse] = useRefusal();
  const [welcome, greet] = useWelcome();
  const form = useRef(null);
  useTitle(t('Sign in'));
  if (user) return <Navigate to={from} replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const p = {};
    if (!EMAIL.test(email.trim())) p.email = T('Enter your email address, for example name@example.com.');
    if (!password) p.password = T('Enter your password.');
    setProblems(p);
    setError('');
    const first = Object.keys(p)[0];
    if (first) { form.current.elements[first].focus(); return; }
    setBusy(true);
    try {
      await login(email.trim(), password, greet);
      nav(from, { replace: true });
    } catch (err) {
      if (err.status === 401) { refuse(); form.current?.elements.password.focus(); }
      setError(err.status === 429 ? T('Too many attempts. Please wait a minute and try again.') : err.status ? T('Email or password is not correct.') : T('The server could not be reached. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title={t('Sign in')} intro={t('For patients and physiotherapists.')} character={prefs.character} refused={refused} welcome={welcome}
      note={t('The coach shows the movement. Your physiotherapist decides what it is.')}>
      <form ref={form} onSubmit={submit} noValidate className="login-fields space-y-5">
        {error && <Alert kind="error">{t(error)}</Alert>}
        <Field label={t('Email')} htmlFor="email" error={problems.email && t(problems.email)}>
          <input id="email" name="email" className="input min-h-[52px]" type="email" autoComplete="username" spellCheck={false} aria-invalid={!!problems.email} aria-describedby={problems.email ? 'email-error' : undefined} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <div data-secret>
          <Field label={t('Password')} htmlFor="password" error={problems.password && t(problems.password)}>
            <PasswordInput id="password" name="password" className="input min-h-[52px] pe-24" autoComplete="current-password" aria-invalid={!!problems.password} aria-describedby={problems.password ? 'password-error' : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? t('Signing in…') : t('Sign in')}</button>
      </form>
      <p className="mt-6">{t('New here?')} <Link className="font-bold text-teal-700 underline underline-offset-4" to="/register">{t('Create an account')}</Link></p>
    </AuthFrame>
  );
}
