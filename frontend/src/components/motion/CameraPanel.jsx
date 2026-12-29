import { usePrefs } from '../../context/PrefsContext.jsx';
import { HINT_TEXT } from '../../pose-tracking/hints.js';
import { cameraErrorKey } from '../../pose-tracking/useTracking.js';
import Icon from '../Icon.jsx';
import { Alert } from '../ui.jsx';

/** The camera picture with the detected landmarks drawn on it. Frames stay in this browser. */
export function CameraPreview({ trk, show = true, mirror, simulated, className = 'aspect-[4/3]', children }) {
  const { t } = usePrefs();
  return (
    <div className={`relative overflow-hidden bg-navy-950 ${show ? '' : 'hidden'} ${className}`}>
      <video ref={trk.videoRef} className={`h-full w-full object-cover ${mirror ? '-scale-x-100' : ''} ${simulated ? 'hidden' : ''}`} playsInline muted aria-label={t('Your camera picture')} />
      <canvas ref={trk.overlayRef} className={`absolute inset-0 h-full w-full ${simulated ? 'object-contain' : 'object-cover'}`} aria-hidden />
      {trk.status === 'idle' && <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 p-3 text-center text-navy-200"><Icon name="cameraOff" className="h-8 w-8" /><p>{t('The camera is off.')}</p></div>}
      {trk.status === 'starting' && <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-3 text-center text-navy-100" role="status"><span aria-hidden className="h-6 w-6 animate-spin rounded-full border-2 border-navy-500 border-t-teal-300" /><p>{t('Starting the camera and the pose model…')}</p></div>}
      {simulated && trk.status === 'ready' && <p className="absolute bottom-2 start-2 rounded bg-navy-950 short:bottom-auto short:top-2 px-2 py-0.5 text-sm font-semibold text-navy-50">{t('Simulated person')}</p>}
      {children}
    </div>
  );
}

/** What the camera and the pose model are doing, in words. */
export function TrackingStatus({ trk }) {
  const { t } = usePrefs();
  const lost = trk.hints.includes('no_person');
  const rows = [
    [t('Camera'), { idle: t('Off'), starting: t('Starting…'), ready: t('On'), error: t('Problem') }[trk.status]],
    [t('Tracking'), trk.status !== 'ready' ? '—' : lost ? t('Nobody found') : trk.hints.length ? t('Partly visible') : t('Whole movement visible')],
    [t('Frames per second'), trk.status === 'ready' && trk.fps ? trk.fps : '—'],
    [t('Pose model'), trk.status === 'ready' && trk.info ? (trk.info.source === 'simulated' ? t('Simulated') : `MediaPipe ${trk.info.variant}, ${trk.info.delegate}`) : '—'],
  ];
  return (
    <dl className="num text-sm">
      {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-t border-navy-700 py-1.5 first:border-t-0"><dt className="text-navy-200">{k}</dt><dd className="text-end font-semibold text-white"><bdi>{v}</bdi></dd></div>)}
    </dl>
  );
}

/** Problems with the camera, the one that matters most first. */
export function CameraAdvice({ trk }) {
  const { t } = usePrefs();
  if (trk.error) return <Alert kind="error">{t(cameraErrorKey(trk.error))}</Alert>;
  if (trk.status === 'ready' && trk.hints.length) return <Alert kind="warn">{t(HINT_TEXT[trk.hints[0]])}</Alert>;
  return null;
}
