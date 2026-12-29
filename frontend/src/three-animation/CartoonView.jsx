import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { SceneManager } from './sceneManager.js';

/**
 * <CartoonView ref> -- the cartoon instructor. The ref exposes the SceneManager (`ref.current.scene.player.playDemo(...)`).
 * WebGL needs hardware or software rendering; if it is unavailable the parent shows a fallback (onError).
 * Changing `character`, `view` or `skeleton` updates the running scene; it never restarts the movement.
 */
const CartoonView = forwardRef(function CartoonView({ view = 'front', character = 'standard', stage = 'light', skeleton = false, reduceMotion = false, label, onError, onReady, className = '' }, ref) {
  const canvasRef = useRef(null);
  const mgr = useRef(null);
  const ready = useRef(onReady);
  ready.current = onReady;

  useImperativeHandle(ref, () => ({
    get scene() { return mgr.current; },
  }), []);

  useEffect(() => {
    let m;
    try {
      m = new SceneManager(canvasRef.current, { character, stage });
    } catch (e) {
      onError?.(e);
      return undefined;
    }
    mgr.current = m;
    m.reduceMotion = reduceMotion;
    m.setView(view, { instant: true });
    if (skeleton) m.setSkeleton(true);
    m.start();
    ready.current?.(m);
    return () => { m.dispose(); mgr.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mgr.current) return;
    mgr.current.reduceMotion = reduceMotion;
    mgr.current.setView(view);
  }, [view, reduceMotion]);
  useEffect(() => { mgr.current?.setCharacter(character); }, [character]);
  useEffect(() => { if (mgr.current && mgr.current.rig.skeleton.visible !== skeleton) mgr.current.setSkeleton(skeleton); }, [skeleton]);

  return (
    <div className={`relative h-full w-full ${className}`}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="block h-full w-full cursor-grab touch-pan-y active:cursor-grabbing" />
    </div>
  );
});

export default CartoonView;
