import { useCallback, useEffect, useState } from 'react';
import { DataSourceSwitch, useDataSource } from '../components/DataSource.jsx';
import ProgressView from '../components/ProgressView.jsx';
import { LoadError, PageTitle, Segmented, Spinner, useTitle } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';
import { api } from '../services/api.js';

export default function Progress() {
  const { user } = useAuth();
  const { t } = usePrefs();
  const [days, setDays] = useState(30);
  const [source, setSource] = useDataSource();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useTitle(t('My progress'));
  const load = useCallback(() => {
    setData(null);
    setError(null);
    let current = true; // an answer that arrives after the choice changed is ignored
    api.progress(user.patient_id, days, source).then((d) => current && setData(d)).catch((e) => current && setError(e));
    return () => { current = false; };
  }, [user.patient_id, days, source]);
  useEffect(load, [load]);
  return (
    <div>
      <PageTitle actions={(
        <>
          <DataSourceSwitch value={source} onChange={setSource} />
          <Segmented label={t('Period')} value={days} onChange={setDays} options={[[7, t('Last 7 days')], [30, t('Last 30 days')], [90, t('Last 90 days')]]} />
        </>
      )}>{t('My progress')}</PageTitle>
      {error && <LoadError error={error} onRetry={load} />}
      {!data && !error ? <Spinner /> : data && <ProgressView data={data} />}
    </div>
  );
}
