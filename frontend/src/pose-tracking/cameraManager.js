// Camera access. Video frames stay in the browser: they are shown in a <video> element and read by the pose model
// locally. Nothing in this file (or the app) uploads video or images.
export class CameraError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // insecure | unsupported | denied | none | busy | other
  }
}

export function cameraSupport() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return { ok: false, code: 'unsupported' };
  if (!window.isSecureContext) return { ok: false, code: 'insecure' };
  return { ok: true };
}

/** Cameras the browser knows about. Labels are empty until the person has granted camera permission once. */
export async function listCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
}

/**
 * Open a camera. `deviceId` picks a specific one (e.g. an iPhone offered as a camera by macOS / Chrome, or a USB webcam);
 * otherwise `facing` is 'user' (front, the default for a laptop or a phone propped up) or 'environment' (rear).
 */
export async function openCamera({ deviceId = '', facing = 'user', width = 640, height = 480 } = {}) {
  const support = cameraSupport();
  if (!support.ok) throw new CameraError(support.code, support.code === 'insecure' ? 'The camera needs HTTPS (or localhost).' : 'This browser cannot use a camera.');
  const base = { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 30, max: 30 } };
  const attempts = [
    deviceId ? { ...base, deviceId: { exact: deviceId } } : { ...base, facingMode: { ideal: facing } },
    { ...base, facingMode: { ideal: facing } }, // the saved camera is gone: fall back to the default one
    true,
  ];
  let last;
  for (const video of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video, audio: false });
    } catch (e) {
      last = e;
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') break; // asking again will not help
    }
  }
  const code = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'none', DevicesNotFoundError: 'none', NotReadableError: 'busy', TrackStartError: 'busy' }[last?.name] || 'other';
  throw new CameraError(code, last?.message || 'The camera could not be opened.');
}

export function stopStream(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

/** Wait until a <video> has frames. */
export function videoReady(video, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 2 && video.videoWidth) return resolve();
    const t = setTimeout(() => reject(new CameraError('other', 'The camera did not start.')), timeoutMs);
    video.addEventListener('loadeddata', () => { clearTimeout(t); resolve(); }, { once: true });
  });
}
