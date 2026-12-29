// Dev tool: `npx vite`, open /tools/render-art.html, then call window.renderArt(options) -> PNG data URL (transparent).
import { demoPose } from '../src/engine/demoPose.js';
import { PREVIEW_MOVEMENTS } from '../src/data/previewMovements.js';
import { setupPosture } from '../src/three-animation/demoPlayer.js';
import { SceneManager } from '../src/three-animation/sceneManager.js';

window.renderArt = ({ character = 'standard', movement = 'overhead_reach', p = 0.66, w = 720, h = 840, view = 'front', zoom = 1, orbit = 0, y = 0, stage = 'dark' }) => {
  const host = document.getElementById('h');
  host.innerHTML = '<canvas></canvas>';
  Object.assign(host.style, { width: `${w}px`, height: `${h}px` });
  const sm = new SceneManager(host.firstChild, { character, stage, transparent: true });
  const ex = PREVIEW_MOVEMENTS.find((m) => m.key === movement);
  setupPosture(sm.rig, ex);
  sm.rig.applyPose(demoPose(ex.config, 'both', p));
  sm.rig.group.children.filter((o) => o.geometry?.type === 'RingGeometry' || (o.geometry?.type === 'CircleGeometry' && o !== sm.rig.shadow)).forEach((o) => { o.visible = false; });
  sm.reduceMotion = true;
  sm.setView(view, { instant: true });
  sm.zoom = zoom;
  sm.rotateTo(orbit);
  sm.camera.position.y += y;
  sm._renderOnce();
  // crop to the figure, so that images scaled by body height compare correctly
  const full = document.createElement('canvas');
  full.width = host.firstChild.width; full.height = host.firstChild.height;
  const g = full.getContext('2d');
  g.drawImage(host.firstChild, 0, 0);
  const { data } = g.getImageData(0, 0, full.width, full.height);
  let [x0, y0, x1, y1] = [full.width, full.height, 0, 0];
  for (let i = 3, n = 0; i < data.length; i += 4, n++) if (data[i] > 150) { const x = n % full.width; const yy = (n / full.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, yy); y1 = Math.max(y1, yy); }
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(full, -x0, -y0);
  const url = out.toDataURL('image/webp', 0.9);
  sm.dispose();
  return url;
};

/** One opaque 640x480 frame, used to build a fake webcam video of the character for browser tests. */
window.renderFilm = ({ movement, p, character = 'standard' }) => {
  const host = document.getElementById('h');
  host.innerHTML = '<canvas></canvas>';
  Object.assign(host.style, { width: '640px', height: '480px' });
  const sm = new SceneManager(host.firstChild, { character, stage: 'light', transparent: true });
  const ex = PREVIEW_MOVEMENTS.find((m) => m.key === movement);
  setupPosture(sm.rig, ex);
  sm.rig.applyPose(demoPose(ex.config, 'both', p));
  sm.reduceMotion = true;
  sm.setView('front', { instant: true });
  sm._renderOnce();
  const out = document.createElement('canvas');
  out.width = 640; out.height = 480;
  const g = out.getContext('2d');
  g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, 640, 480);
  g.drawImage(host.firstChild, 0, 0, 640, 480);
  sm.dispose();
  return out.toDataURL('image/jpeg', 0.9);
};
