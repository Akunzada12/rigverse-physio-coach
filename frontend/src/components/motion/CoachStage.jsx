import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { usePrefs } from '../../context/PrefsContext.jsx';
import { PREVIEW_MOVEMENTS } from '../../data/previewMovements.js';
import CartoonView from '../../three-animation/CartoonView.jsx';
import { Greeter } from '../../three-animation/greeter.js';
import Icon from '../Icon.jsx';

const ARMS = PREVIEW_MOVEMENTS.find((m) => m.key === 'shoulder_abduction');
const PEAK = ARMS.config.demo.motion.shoulder[1];
const v = new THREE.Vector3();

/** The coach beside the sign-in and registration forms. `mood` is a Greeter mood; `gaze` is a ref to a function returning the screen point to look at, or null. */
export default function CoachStage({ mood, gaze, character }) {
  const { t, prefs } = usePrefs();
  const reduce = prefs.reduce_motion;
  const coach = useRef(null);
  const box = useRef(null);
  const lines = useRef({});
  const [webgl, setWebgl] = useState(true);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(reduce);
  const now = useRef(mood);
  now.current = mood;

  const begin = (sm) => {
    // written straight to the SVG: the page does not re-render while the coach moves
    const draw = (g) => {
      const { clientWidth: w, clientHeight: h } = sm.canvas;
      const flat = (p) => { v.set(...p).project(sm.camera); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; };
      const path = (pts) => `M${pts.map((p) => flat(p).map((n) => n.toFixed(1)).join(' ')).join('L')}`;
      const at = gaze.current?.();
      if (at) {
        const r = box.current.getBoundingClientRect();
        const [hx, hy] = flat(g.rig.head.getWorldPosition(v).toArray());
        g.lookAt(Math.atan((at.x - r.left - hx) / 520), Math.atan((at.y - r.top - hy) / 900));
      } else g.lookAt(0, 0);
      const radius = (g.rig.body.upperArm + g.rig.body.foreArm) * 1.25;
      for (const s of ['r', 'l']) {
        lines.current[`full_${s}`]?.setAttribute('d', path(g.arc(s, radius, PEAK)));
        lines.current[`now_${s}`]?.setAttribute('d', path(g.arc(s, radius)));
      }
      const label = lines.current.label;
      if (label) {
        const [cx, cy] = flat(g.arc('r', 0).at(-1)); // the shoulder
        const [x, y] = flat(g.arc('r', radius).at(-1));
        const out = 1 + 32 / Math.hypot(x - cx, y - cy); // the same gap at every screen size
        label.setAttribute('x', (cx + (x - cx) * out).toFixed(1));
        label.setAttribute('y', (cy + (y - cy) * out).toFixed(1));
        label.textContent = `${Math.round(g.pose.angles.shoulder_r)}°`;
      }
    };
    sm.zoomBy(0.78); // the whole round floor is in the picture
    const g = new Greeter(sm.rig, ARMS, { reduceMotion: reduce, onFrame: draw });
    g.setMood(now.current);
    sm.player = g;
    coach.current = g;
    setReady(true);
  };
  useEffect(() => { coach.current?.setMood(mood); }, [mood]);
  useEffect(() => { if (coach.current) coach.current.reduceMotion = reduce; }, [reduce]);

  if (!webgl) return <img src={`/art/${character}.webp`} alt="" width="370" height="780" className="mx-auto h-full object-contain object-bottom pt-6" />;
  const keep = (k) => (el) => { lines.current[k] = el; };
  const measured = mood === 'practise' || mood === 'cheer';
  return (
    <div className={`h-full w-full transition-opacity duration-700 ${ready ? 'opacity-100' : 'opacity-0'}`}>
      <div ref={box} className="login-scene">
        <CartoonView stage="dark" character={character} reduceMotion={reduce} label={t('The cartoon coach shows the movement')} onReady={begin} onError={() => setWebgl(false)} />
        <svg aria-hidden="true" className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-300 ${measured ? 'opacity-100' : 'opacity-0'}`} fill="none" strokeLinecap="round">
          {['r', 'l'].map((s) => (
            <g key={s}>
              <path ref={keep(`full_${s}`)} className="stroke-navy-600" strokeWidth="2" strokeDasharray="1 8" />
              <path ref={keep(`now_${s}`)} className="stroke-teal-300" strokeWidth="4" />
            </g>
          ))}
          <text ref={keep('label')} direction="ltr" textAnchor="middle" dominantBaseline="middle" className="num fill-white text-lg font-bold" />
        </svg>
      </div>
      <button type="button" className={`btn btn-stage btn-sm absolute end-4 top-4 min-w-[40px] px-2 lg:end-6 lg:top-6 ${mood === 'cheer' ? 'invisible' : ''}`} aria-label={paused ? t('Play the coach') : t('Pause the coach')}
        onClick={() => { coach.current?.setPaused(!paused); setPaused(!paused); }}>
        <Icon name={paused ? 'play' : 'pause'} filled={paused} />
      </button>
    </div>
  );
}
