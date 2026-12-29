import { useCallback, useEffect, useRef, useState } from 'react';
import { T } from '../context/PrefsContext.jsx';
import { JOINTS } from '../engine/skeleton.js';
import { CameraError, listCameras, openCamera, stopStream, videoReady } from './cameraManager.js';
import { PoseTracker } from './poseTracker.js';
import { drawSkeleton, frameHints, measureBrightness } from './quality.js';
import { SyntheticTracker } from './syntheticTracker.js';

/**
 * Camera + pose model + overlay in one hook.
 *   source: 'webcam' | 'phone' | 'simulated'  (a phone is used as a camera either by opening the app on the phone itself,
 *           or by choosing it as the camera in the browser; both are plain camera streams)
 * onFrame({t, world, vis, image}) is called for every analysed frame; t is milliseconds since start; world is null when
 * nobody was found. The video itself never leaves this hook (it is only drawn to <video> and read by the model).
 */
export function useTracking({ source, deviceId = '', facing = 'user', variant = 'lite', exercise = null, side = 'both', onFrame, mirror = true, simBehavior = 'mixed' }) {
  const videoEl = useRef(null);
  const overlayRef = useRef(null);
  const trackerRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(0);
  const frameCb = useRef(onFrame);
  const hintState = useRef({ at: 0, brightness: null });
  const [status, setStatus] = useState('idle'); // idle | starting | ready | error
  const [error, setError] = useState(null);
  const [hints, setHints] = useState([]);
  const [info, setInfo] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [fps, setFps] = useState(0);
  // callback ref: when the <video> element is re-created (setup screen -> session screen) the running stream is re-attached
  const videoRef = useCallback((el) => {
    videoEl.current = el;
    if (el && streamRef.current) {
      el.srcObject = streamRef.current;
      el.muted = true;
      el.play?.().catch(() => {});
    }
  }, []);
  frameCb.current = onFrame;
  const optsRef = useRef({});
  optsRef.current = { exercise, side, mirror };

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    trackerRef.current?.close();
    trackerRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoEl.current) videoEl.current.srcObject = null;
    setStatus('idle');
    setHints([]);
  }, []);

  const start = useCallback(async () => {
    stop();
    setStatus('starting');
    setError(null);
    try {
      let tracker;
      if (source === 'simulated') {
        tracker = new SyntheticTracker(optsRef.current.exercise.config, optsRef.current.side, { behavior: simBehavior });
      } else {
        const stream = await openCamera({ deviceId, facing: source === 'phone' ? 'environment' : facing });
        streamRef.current = stream;
        const video = videoEl.current;
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play();
        await videoReady(video);
        setCameras(await listCameras()); // labels are available now that permission was granted
        tracker = await PoseTracker.create({ variant });
      }
      trackerRef.current = tracker;
      setInfo(tracker.info);
      setStatus('ready');

      const t0 = performance.now();
      let frames = 0;
      let fpsAt = t0;
      let lastVideoTime = -1;
      const needed = () => {
        const cfg = optsRef.current.exercise?.config;
        if (!cfg) return [11, 12, 23, 24];
        const sides = { both: ['r', 'l'], right: ['r'], left: ['l'] }[optsRef.current.side] || ['r', 'l'];
        const ids = new Set();
        for (const j of [...cfg.joints, ...(cfg.secondary || [])]) for (const s of sides) (JOINTS[`${j}_${s}`] || []).forEach((i) => ids.add(i));
        return [...ids];
      };
      const loop = () => {
        rafRef.current = requestAnimationFrame(loop);
        const video = videoEl.current;
        const now = performance.now();
        if (source !== 'simulated') {
          if (!video || video.readyState < 2 || video.currentTime === lastVideoTime) return; // no new camera frame yet
          lastVideoTime = video.currentTime;
        } else if (now - (loop.last || 0) < 33) {
          return;
        }
        loop.last = now;
        let res = null;
        try {
          res = trackerRef.current.detect(video, now);
        } catch (e) {
          setError(e);
          setStatus('error');
          cancelAnimationFrame(rafRef.current);
          return;
        }
        const frame = { t: now - t0, world: res?.world ?? null, vis: res?.vis ?? null, image: res?.image ?? null };
        frameCb.current?.(frame);

        const canvas = overlayRef.current;
        if (canvas) {
          const w = source === 'simulated' ? 320 : video.videoWidth || 320;
          const h = source === 'simulated' ? 240 : video.videoHeight || 240;
          if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
          drawSkeleton(canvas.getContext('2d'), frame.image, { mirror: optsRef.current.mirror });
        }
        frames += 1;
        if (now - fpsAt > 1000) { setFps(Math.round((frames * 1000) / (now - fpsAt))); frames = 0; fpsAt = now; }
        if (now - hintState.current.at > 700) {
          hintState.current.at = now;
          const b = source === 'simulated' ? 150 : measureBrightness(video);
          const ids = needed();
          setHints(frameHints(frame.image, ids, { brightness: b, fullBody: ids.some((i) => i >= 23) })); // legs involved: the whole body must fit
        }
      };
      loop();

      // the camera was unplugged or taken by another app
      streamRef.current?.getVideoTracks().forEach((tr) => tr.addEventListener('ended', () => {
        setError(new CameraError('busy', 'The camera stopped.'));
        setStatus('error');
        cancelAnimationFrame(rafRef.current);
      }));
    } catch (e) {
      stop();
      setError(e);
      setStatus('error');
    }
  }, [source, deviceId, facing, variant, simBehavior, stop]);

  useEffect(() => () => stop(), [stop]);

  return { videoRef, overlayRef, status, error, hints, info, cameras, fps, start, stop, getTracker: () => trackerRef.current };
}

/** Plain-language text for a camera error code. */
export function cameraErrorKey(err) {
  const code = err?.code;
  if (code === 'insecure') return T('The camera needs a secure (HTTPS) address. Ask whoever set this up to enable HTTPS, or use localhost.');
  if (code === 'unsupported') return T('This browser cannot use a camera. Try the latest Chrome, Edge, Firefox or Safari.');
  if (code === 'denied') return T('Camera permission was refused. Allow the camera for this site in your browser settings, then try again.');
  if (code === 'none') return T('No camera was found. Connect one, or use the simulated camera to try the app.');
  if (code === 'busy') return T('The camera is being used by another app. Close it and try again.');
  return T('The camera or the pose model could not start. Check your connection and try again.');
}
