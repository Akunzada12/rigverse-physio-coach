import { useCallback, useEffect, useState } from 'react';
import ProgressView from '../components/ProgressView.jsx';
import { LoadError, PageTitle, Segmented, Spinner, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';

export default function Progress() {
  const { user } = useAuth();
  const { t } = usePrefs();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useTitle(t('My progress'));
  const load = useCallback(() => {
    setData(null);
    setError(null);
    api.progress(user.patient_id, days).then(setData).catch(setError);
  }, [user.patient_id, days]);
  useEffect(load, [load]);
  return (
    <div>
      <PageTitle actions={(
        <Segmented label={t('Period')} value={days} onChange={setDays} options={[[7, t('Last 7 days')], [30, t('Last 30 days')], [90, t('Last 90 days')]]} />
      )}>{t('My progress')}</PageTitle>
      {error && <LoadError error={error} onRetry={load} />}
      {!data && !error ? <Spinner /> : data && <ProgressView data={data} />}
    </div>
  );
}
