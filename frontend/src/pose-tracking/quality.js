// Plain-language camera-quality hints ("step back", "more light"...). Pure functions except measureBrightness.
const FACE = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

/** Landmark ids the exercise needs (both sides unless a single side is chosen). */
export function neededLandmarks(tracked, JOINTS) {
  const ids = new Set();
  for (const k of tracked) (JOINTS[k] || []).forEach((i) => ids.add(i));
  return [...ids];
}

/**
 * @param image  33 x [x, y, z, visibility] in normalised image coordinates (or null when nobody was found)
 * @param needed landmark ids that must be visible
 * @returns hint codes: 'no_person' | 'move_into_frame' | 'step_back' | 'step_closer' | 'more_light'
 */
export function frameHints(image, needed, { brightness = null, fullBody = true } = {}) {
  const hints = [];
  if (brightness != null && brightness < 55) hints.push('more_light');
  if (!image) {
    hints.push('no_person');
    return hints;
  }
  const outside = needed.filter((i) => {
    const [x, y, , v] = image[i];
    return v < 0.5 || x < 0.02 || x > 0.98 || y < 0.02 || y > 0.98;
  });
  if (outside.length) hints.push(fullBody ? 'step_back' : 'move_into_frame');
  const body = image.filter((_, i) => !FACE.has(i) && image[i][3] >= 0.5);
  if (body.length >= 6) {
    const ys = body.map((p) => p[1]);
    const height = Math.max(...ys) - Math.min(...ys);
    if (fullBody && height < 0.4 && !outside.length) hints.push('step_closer');
  }
  return hints;
}

const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;

/** Average brightness 0..255 of the current video frame, sampled on a tiny canvas (nothing is stored or sent). */
export function measureBrightness(video) {
  if (!canvas || !video.videoWidth) return null;
  canvas.width = 32;
  canvas.height = 24;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, 32, 24);
  const d = ctx.getImageData(0, 0, 32, 24).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return sum / (d.length / 4);
}

// Body connections for the overlay (MediaPipe indices)
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];

/** Draw the tracked skeleton. `mirror` flips horizontally so the preview behaves like a mirror. */
export function drawSkeleton(ctx, image, { mirror = true, highlight = [] } = {}) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!image) return;
  const px = (i) => [(mirror ? 1 - image[i][0] : image[i][0]) * w, image[i][1] * h];
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(3, w / 120);
  for (const [a, b] of BONES) {
    const ok = image[a][3] >= 0.5 && image[b][3] >= 0.5;
    ctx.strokeStyle = ok ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.25)';
    const [x1, y1] = px(a);
    const [x2, y2] = px(b);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    const ok = image[i][3] >= 0.5;
    const [x, y] = px(i);
    ctx.fillStyle = !ok ? 'rgba(160,160,160,0.6)' : highlight.includes(i) ? '#f5b13d' : '#38aa9c';
    ctx.beginPath();
    ctx.arc(x, y, highlight.includes(i) ? w / 70 : w / 100, 0, Math.PI * 2);
    ctx.fill();
  }
}
