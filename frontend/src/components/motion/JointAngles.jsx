import { useEffect, useMemo, useState } from 'react';
import { T, usePrefs } from '../../context/PrefsContext.jsx';
import { demoPose } from '../../engine/demoPose.js';
import { JOINT_NAMES } from '../../engine/skeleton.js';
import { peakOf } from './curves.js';

export const JOINT_LABEL = { shoulder: T('Shoulder'), elbow: T('Elbow'), hip: T('Hip'), knee: T('Knee') };

/** Angle of every joint now, next to the furthest angle of the reference. `read()` returns {joint_side: degrees | NaN}. */
export default function JointAngles({ exercise, side, sequence, read }) {
  const { t } = usePrefs();
  const [now, setNow] = useState({});
  useEffect(() => {
    const id = setInterval(() => {
      const a = read() || {};
      setNow(Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Number.isFinite(v) ? Math.round(v) : null])));
    }, 140);
    return () => clearInterval(id);
  }, [read]);
  const peak = useMemo(() => {
    const end = demoPose(exercise.config, side, 1).angles;
    return (k) => Math.round(sequence?.angles[k] ? peakOf(sequence.angles[k]) : end[k]);
  }, [exercise, side, sequence]);
  const primary = exercise.config.primary;
  return (
    <table className="num w-full text-sm">
      <caption className="sr-only">{t('Joint angles in degrees')}</caption>
      <thead>
        <tr className="text-navy-200">
          <th scope="col" className="py-1.5 text-start font-semibold">{t('Joint')}</th>
          <th scope="col" className="py-1.5 text-end font-semibold">{t('Now')}</th>
          <th scope="col" className="py-1.5 text-end font-semibold">{t('Reference peak')}</th>
        </tr>
      </thead>
      <tbody>
        {JOINT_NAMES.flatMap((j) => ['r', 'l'].map((s) => {
          const k = `${j}_${s}`;
          return (
            <tr key={k} className={`border-t border-navy-700 ${j === primary ? 'font-bold text-white' : 'text-navy-200'}`}>
              <th scope="row" className="py-1.5 text-start font-[inherit]">{t(JOINT_LABEL[j])} <span className="font-normal text-navy-200">{s === 'r' ? t('right') : t('left')}</span></th>
              <td className="py-1.5 text-end">{now[k] == null ? <span className="font-normal">{t('Not visible')}</span> : `${now[k]}°`}</td>
              <td className="py-1.5 text-end">{peak(k)}°</td>
            </tr>
          );
        }))}
      </tbody>
    </table>
  );
}
