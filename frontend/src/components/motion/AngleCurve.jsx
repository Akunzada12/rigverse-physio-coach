import { curvePath, peakOf } from './curves.js';
import { usePrefs } from '../../context/PrefsContext.jsx';

/** A reference movement drawn as its joint angle over one repetition. */
export default function AngleCurve({ values, className = 'h-14 w-full', stroke = 'stroke-teal-600' }) {
  const { t } = usePrefs();
  const a = Math.round(values[0]);
  const b = Math.round(peakOf(values));
  return (
    <svg viewBox="0 0 200 56" preserveAspectRatio="none" role="img" dir="ltr" className={className}
      aria-label={t('Joint angle over one repetition: from {a}° to {b}° and back', { a, b })}>
      <path d={curvePath(values, 200, 56)} fill="none" strokeWidth="2.25" vectorEffect="non-scaling-stroke" strokeLinejoin="round" className={stroke} />
    </svg>
  );
}
