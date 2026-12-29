import { useEffect, useRef } from 'react';
import { usePrefs } from '../../context/PrefsContext.jsx';

/** Where on the gauge (0..1) an angle lies, from the starting angle to a little past the far limit. */
export function gaugeScale(rest, limits) {
  const far = Math.abs(limits.extreme_max - rest) > Math.abs(limits.extreme_min - rest) ? limits.extreme_max : limits.extreme_min;
  const end = far + (far - rest) * 0.15;
  return (a) => Math.max(0, Math.min(1, (a - rest) / (end - rest)));
}

/**
 * Live movement range: the marker follows the measured joint angle, the green band is the range the physiotherapist
 * approved. `read()` returns the current angle or NaN; the marker is moved directly so the page does not re-render.
 */
export default function RangeGauge({ rest, limits, read, peak = null }) {
  const { t } = usePrefs();
  const marker = useRef(null);
  const label = useRef(null);
  const at = gaugeScale(rest, limits);
  const [a, b] = [at(limits.extreme_min), at(limits.extreme_max)].sort((x, y) => x - y);
  const none = t('Not visible');
  useEffect(() => {
    if (!read) return undefined;
    const scale = gaugeScale(rest, limits);
    const id = setInterval(() => {
      const v = read();
      const ok = Number.isFinite(v);
      if (marker.current) { marker.current.style.left = `${(ok ? scale(v) : 0) * 100}%`; marker.current.style.opacity = ok ? 1 : 0.25; }
      if (label.current) label.current.textContent = ok ? `${Math.round(v)}°` : none;
    }, 80);
    return () => clearInterval(id);
  }, [read, rest, limits, none]);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-navy-200">{t('Movement range')}</p>
        {read && <p ref={label} className="num text-lg font-bold text-white" />}
      </div>
      <div className="relative my-2 h-5" dir="ltr">
        <div className="absolute inset-x-0 top-1.5 h-2 rounded-full bg-navy-700" />
        <div className="absolute top-1.5 h-2 bg-match-400" style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />
        {peak != null && <span className="absolute top-0 h-5 w-0.5 -translate-x-1/2 bg-navy-200" style={{ left: `${at(peak) * 100}%` }} />}
        {read && <span ref={marker} className="absolute top-0.5 h-4 w-4 -translate-x-1/2 rounded-full border-[3px] border-navy-950 bg-white" />}
      </div>
      <p className="text-sm text-navy-200">{t('Approved range: {a}° to {b}°', { a: limits.extreme_min, b: limits.extreme_max })}{peak != null && <> · {t('last peak {n}°', { n: Math.round(peak) })}</>}</p>
    </div>
  );
}
