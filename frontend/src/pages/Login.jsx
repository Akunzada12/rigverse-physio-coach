import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import AuthFrame from '../components/AuthFrame.jsx';
import { Alert, Field, PasswordInput, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { user, login } = useAuth();
  const { t } = usePrefs();
  const nav = useNavigate();
  const from = useLocation().state?.from || '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [problems, setProblems] = useState({});
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  useTitle(t('Sign in'));
  if (user) return <Navigate to={from} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const p = {};
    if (!EMAIL.test(email.trim())) p.email = t('Enter your email address, for example name@example.com.');
    if (!password) p.password = t('Enter your password.');
    setProblems(p);
    setError('');
    const first = Object.keys(p)[0];
    if (first) { form.current.elements[first].focus(); return; }
    setBusy(true);
    try {
      await login(email.trim(), password);
      nav(from, { replace: true });
    } catch (err) {
      setError(err.status === 429 ? t('Too many attempts. Please wait a minute and try again.') : err.status ? t('Email or password is not correct.') : t('The server could not be reached. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame title={t('Sign in')} intro={t('For patients and physiotherapists.')} note={t('The coach shows the movement. Your physiotherapist decides what it is.')}>
      <form ref={form} onSubmit={submit} noValidate className="space-y-5">
        {error && <Alert kind="error">{error}</Alert>}
        <Field label={t('Email')} htmlFor="email" error={problems.email}>
          <input id="email" name="email" className="input" type="email" autoComplete="username" spellCheck={false} aria-invalid={!!problems.email} aria-describedby={problems.email ? 'email-error' : undefined} value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label={t('Password')} htmlFor="password" error={problems.password}>
          <PasswordInput id="password" name="password" autoComplete="current-password" aria-invalid={!!problems.password} aria-describedby={problems.password ? 'password-error' : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button className="btn btn-primary btn-lg w-full" disabled={busy}>{busy ? t('Signing in…') : t('Sign in')}</button>
      </form>
      <p className="mt-6">{t('New here?')} <Link className="font-bold text-teal-700 underline underline-offset-4" to="/register">{t('Create an account')}</Link></p>
    </AuthFrame>
  );
}
