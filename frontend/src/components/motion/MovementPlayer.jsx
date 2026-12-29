import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { usePrefs } from '../../context/PrefsContext.jsx';
import CartoonView from '../../three-animation/CartoonView.jsx';
import Icon from '../Icon.jsx';
import { Alert, Segmented } from '../ui.jsx';
import { curvePath, peakOf, primaryCurve } from './curves.js';

function ToolButton({ icon, label, onClick, pressed }) {
  return (
    <button type="button" className="btn btn-stage btn-sm min-w-[40px] px-2" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}><Icon name={icon} /></button>
  );
}

/** Viewpoint controls: everything that dragging does is also a button. */
export function StageTools({ scene, view, onView, skeleton, onSkeleton }) {
  const { t } = usePrefs();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Segmented stage label={t('Camera angle on the cartoon')} value={view} onChange={onView} options={[['front', t('Front')], ['side', t('Side')], ['three_quarter', t('Angle')]]} />
      <div className="flex gap-1">
        <ToolButton icon="rotateL" label={t('Turn left')} onClick={() => scene()?.rotateBy(-0.35)} />
        <ToolButton icon="rotateR" label={t('Turn right')} onClick={() => scene()?.rotateBy(0.35)} />
        <ToolButton icon="zoomOut" label={t('Zoom out')} onClick={() => scene()?.zoomBy(1 / 1.15)} />
        <ToolButton icon="zoomIn" label={t('Zoom in')} onClick={() => scene()?.zoomBy(1.15)} />
        {onSkeleton && <ToolButton icon="bones" label={t('Show the skeleton')} pressed={skeleton} onClick={() => onSkeleton(!skeleton)} />}
      </div>
    </div>
  );
}

/**
 * The cartoon performing one exercise in a loop, with a timeline.
 *   sequence: an approved/recorded reference (sequence_data), or null for the built-in sample movement
 *   live:     the cartoon mirrors camera frames instead (push them with ref.current.scene.player.setLive)
 */
const MovementPlayer = forwardRef(function MovementPlayer({ exercise, side = 'both', sequence = null, character = 'standard', live = false, skeleton: skeletonAllowed = false, stageClass = 'aspect-[4/3]', overlay = null }, ref) {
  const { t, prefs } = usePrefs();
  const cartoon = useRef(null);
  const slider = useRef(null);
  const head = useRef(null);
  const clock = useRef(null);
  const defaultView = exercise.config.camera_view === 'side' ? 'side' : 'front';
  const [view, setView] = useState(defaultView);
  const [skeleton, setSkeleton] = useState(false);
  const [paused, setPaused] = useState(prefs.reduce_motion);
  const [speed, setSpeed] = useState(1);
  const [webgl, setWebgl] = useState(true);
  const state = useRef({});
  state.current = { paused, speed };
  const scene = useCallback(() => cartoon.current?.scene, []);
  useImperativeHandle(ref, () => ({ get scene() { return cartoon.current?.scene; } }), []);

  const curve = useMemo(() => primaryCurve(exercise, side, sequence), [exercise, side, sequence]);
  const seconds = (sequence?.duration_ms || exercise.config.demo.duration_ms) / 1000;

  const begin = useCallback(() => {
    const sm = scene();
    if (!sm) return;
    if (live) { sm.player.startLive(exercise, side); return; }
    sm.player.playDemo(exercise, side, { sequence, loops: Infinity, speed: state.current.speed });
    sm.player.setPaused(state.current.paused);
    if (state.current.paused) sm.player.seek(0.5); // a still that shows the movement, not the resting pose
    sm.dirty = true;
  }, [scene, exercise, side, sequence, live]);
  useEffect(() => { begin(); }, [begin]);
  useEffect(() => { setView(defaultView); }, [defaultView]);

  // the playhead is moved directly: the page does not re-render while the cartoon plays
  useEffect(() => {
    if (live) return undefined;
    const id = setInterval(() => {
      const p = scene()?.player.progress ?? 0;
      if (slider.current && document.activeElement !== slider.current) slider.current.value = String(p);
      if (head.current) head.current.style.left = `${p * 100}%`;
      if (clock.current) clock.current.textContent = `${(p * seconds).toFixed(1)} / ${seconds.toFixed(1)} s`;
    }, 60);
    return () => clearInterval(id);
  }, [live, scene, seconds]);

  const toggle = () => { const n = !paused; setPaused(n); scene()?.player.setPaused(n); };
  const seek = (v) => { const sm = scene(); if (!sm) return; setPaused(true); sm.player.setPaused(true); sm.player.seek(Number(v)); sm.dirty = true; };
  const reset = () => { const sm = scene(); if (!sm) return; sm.player.seek(0); sm.setView(view); sm.zoom = 1; sm.dirty = true; };
  const changeSpeed = (v) => { setSpeed(v); scene()?.player.setSpeed(v); };

  return (
    <div className="stage flex min-h-0 flex-col">
      <div className={`relative min-h-0 ${stageClass}`}>
        {webgl
          ? <CartoonView ref={cartoon} stage="dark" view={view} character={character} skeleton={skeleton} reduceMotion={prefs.reduce_motion} label={t('The cartoon coach shows the movement')} onReady={begin} onError={() => setWebgl(false)} />
          : <div className="p-4"><Alert kind="warn" title={t('3D view is not available on this device')}>{t('Follow the written steps below instead.')}</Alert></div>}
        {overlay}
      </div>
      <div className="stage-bar space-y-3 border-t p-3">
        {!live && (
          <div className="flex items-center gap-3">
            <button type="button" className="btn btn-stage-primary min-w-[48px] px-3" onClick={toggle} aria-label={paused ? t('Play') : t('Pause')}><Icon name={paused ? 'play' : 'pause'} filled={paused} /></button>
            <div className="relative min-w-0 flex-1" dir="ltr">
              <svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none h-9 w-full">
                <path d={curvePath(curve, 200, 40)} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" className="stroke-teal-300" />
              </svg>
              <span ref={head} aria-hidden className="pointer-events-none absolute top-0 h-9 w-0.5 -translate-x-1/2 bg-adjust-400" />
              <input ref={slider} type="range" min="0" max="0.999" step="0.01" defaultValue="0" className="scrub block" aria-label={t('Position in the movement')} onChange={(e) => seek(e.target.value)} />
            </div>
            <span className="num hidden w-24 text-end text-sm text-navy-200 sm:block" dir="ltr" ref={clock} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <StageTools scene={scene} view={view} onView={setView} skeleton={skeleton} onSkeleton={skeletonAllowed ? setSkeleton : null} />
          {!live && (
            <div className="flex flex-wrap items-center gap-2">
              <Segmented stage label={t('Speed')} value={speed} onChange={changeSpeed} options={[[0.5, '0.5×'], [1, '1×'], [1.5, '1.5×']]} />
              <button type="button" className="btn btn-stage btn-sm" onClick={reset}><Icon name="reset" className="h-4 w-4" />{t('Reset')}</button>
            </div>
          )}
        </div>
        <p className="sr-only">{t('Peak angle of this movement: {n}°', { n: Math.round(peakOf(curve)) })}</p>
      </div>
    </div>
  );
});
export default MovementPlayer;
