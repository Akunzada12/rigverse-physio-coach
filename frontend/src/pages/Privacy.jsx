import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Field, PageTitle, PasswordInput, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';

export default function Privacy() {
  const { user, refresh, logout } = useAuth();
  const { t } = usePrefs();
  const nav = useNavigate();
  const [confirming, setConfirming] = useState('');
  useTitle(t('Privacy'));
  const [consents, setConsents] = useState([]);
  const [msg, setMsg] = useState(null);
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');

  const load = () => api.consents().then((c) => setConsents(c.current)).catch(() => {});
  useEffect(() => { load(); }, []);
  const granted = (type) => consents.find((c) => c.consent_type === type)?.granted;

  const fail = (e) => setMsg({ kind: 'error', text: String(e.detail || e.message) });
  const exportData = async () => {
    let data;
    try { data = await api.exportData(); } catch (e) { fail(e); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my-rigverse-data.json';
    a.click();
    URL.revokeObjectURL(url);
  };
  const unlink = async () => {
    setConfirming('');
    try { await api.unlinkTherapist(); await refresh(); setMsg({ kind: 'good', text: t('Your physiotherapist can no longer see your results.') }); load(); } catch (e) { fail(e); }
  };
  const del = async (e) => {
    e.preventDefault();
    setError('');
    try { await api.deleteAccount(pw); await logout(); nav('/login'); } catch (err) { setError(String(err.detail || err.message)); }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageTitle>{t('Privacy')}</PageTitle>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <section className="panel panel-body space-y-2">
        <h2 className="h-section">{t('What happens to my camera video?')}</h2>
        <p>{t('Your camera picture is analysed inside this browser, on your own device. It is never uploaded, recorded or stored. The pose model that finds your joints runs locally.')}</p>
        <h2 className="pt-2 h-section">{t('What is stored?')}</h2>
        <ul className="list-disc space-y-1 ps-6">
          <li>{t('Your account (name, email, a scrambled form of your password).')}</li>
          <li>{t('For each exercise: how many repetitions you did, how many needed a correction, how many could not be checked, and the highest joint angle reached.')}</li>
          <li>{t('Your comfort check-ins (fine, a little uncomfortable, pain) and any note you add.')}</li>
          <li>{t('Your settings, such as language and text size.')}</li>
        </ul>
        <p className="help">{t('No images, no video and no audio are stored. RigVerse is not a medical device and does not diagnose or treat.')}</p>
      </section>

      {user.role === 'patient' && (
        <section className="panel panel-body space-y-3">
          <h2 className="h-section">{t('Sharing with my physiotherapist')}</h2>
          {user.linked_therapist ? (
            <>
              <p>{t('Linked to: {name}. They can see your exercise results and comfort check-ins.', { name: user.linked_therapist })}</p>
              {confirming === 'unlink' ? (
                <div className="rounded-md border border-adjust-200 bg-adjust-50 p-4" role="alertdialog" aria-label={t('Stop sharing and unlink')}>
                  <p className="font-bold">{t('Stop sharing? Your physiotherapist loses access to your results.')}</p>
                  <div className="mt-3 flex gap-2"><button type="button" className="btn btn-danger" onClick={unlink}>{t('Yes, stop sharing')}</button><button type="button" className="btn btn-secondary" onClick={() => setConfirming('')}>{t('Cancel')}</button></div>
                </div>
              ) : <button type="button" className="btn btn-secondary" onClick={() => setConfirming('unlink')}>{t('Stop sharing and unlink')}</button>}
            </>
          ) : <p>{t('You are not linked to a physiotherapist, so nobody else can see your results.')}</p>}
          <p className="help">{t('Consent on record')}: {granted('share_with_therapist') === undefined ? t('none yet') : granted('share_with_therapist') ? t('sharing allowed') : t('sharing withdrawn')}</p>
        </section>
      )}

      <section className="panel panel-body space-y-3">
        <h2 className="h-section">{t('My data')}</h2>
        <button type="button" className="btn btn-secondary" onClick={exportData}>{t('Download everything stored about me')}</button>
      </section>

      <form onSubmit={del} className="panel panel-body space-y-3 border-danger-200">
        <h2 className="h-section text-danger-800">{t('Delete my account')}</h2>
        {user.role === 'therapist' ? (
          <>
            <p>{t('Your login stops working, and your name and email are removed. This cannot be undone.')}</p>
            <p>{t('If you have patients or have made plans, your patients keep their exercise history. They are unlinked from you and their plans are paused until another physiotherapist takes over.')}</p>
            <p>{t('If you have no patients and no plans, the account is deleted completely.')}</p>
          </>
        ) : <p>{t('This permanently deletes your account and all your exercise history. It cannot be undone.')}</p>}
        {error && <Alert kind="error">{error}</Alert>}
        <Field label={t('Type your password to confirm')} htmlFor="delpw"><PasswordInput id="delpw" name="delpw" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <button className="btn btn-danger">{t('Delete my account')}</button>
      </form>
    </div>
  );
}
