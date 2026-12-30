import { useSearchParams } from 'react-router-dom';
import { Segmented } from './ui.jsx';
import { usePrefs } from '../context/PrefsContext.jsx';

/** Real camera data is the default. The choice is kept in the address, so a reload or a shared link shows the same data. */
export function useDataSource() {
  const [params, setParams] = useSearchParams();
  const source = params.get('data') === 'simulated' ? 'simulated' : 'camera';
  return [source, (v) => setParams(v === 'camera' ? {} : { data: v }, { replace: true })];
}

export function DataSourceSwitch({ value, onChange }) {
  const { t } = usePrefs();
  return <Segmented label={t('Data source')} value={value} onChange={onChange} options={[['camera', t('Real camera')], ['simulated', t('Simulated')]]} />;
}
