// Small dependency-free math helpers (vectors are plain [x, y, z] arrays, quaternions are [x, y, z, w]).
export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(dot(a, a));
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
export function norm(a) {
  const n = len(a);
  return n < 1e-12 ? [0, 0, 0] : [a[0] / n, a[1] / n, a[2] / n];
}

/** Interior angle ABC in degrees (0..180); NaN when a segment has zero length (unknown, never invented). */
export function angle3(a, b, c) {
  const v1 = sub(a, b);
  const v2 = sub(c, b);
  const n1 = len(v1);
  const n2 = len(v2);
  if (n1 < 1e-9 || n2 < 1e-9) return NaN;
  return Math.acos(clamp(dot(v1, v2) / (n1 * n2), -1, 1)) * RAD;
}

export function median(xs) {
  const s = [...xs].sort((p, q) => p - q);
  const n = s.length;
  if (!n) return NaN;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
export const mean = (xs) => xs.reduce((s, v) => s + v, 0) / (xs.length || 1);

/** Linear resampling of a 1-D series to n points (same behaviour as ai_engine.dtw.resample). */
export function resample(series, n) {
  const m = series.length;
  if (m === 0) return new Array(n).fill(0);
  if (m === 1 || n === 1) return new Array(n).fill(series[0]);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const pos = (i * (m - 1)) / (n - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(lo + 1, m - 1);
    const f = pos - lo;
    out[i] = series[lo] * (1 - f) + series[hi] * f;
  }
  return out;
}

// ---- quaternions ([x, y, z, w]) ------------------------------------------------------------------------
export const Q_IDENTITY = [0, 0, 0, 1];

export function qNormalize(q) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}
export function qFromAxisAngle(axis, rad) {
  const a = norm(axis);
  const s = Math.sin(rad / 2);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(rad / 2)];
}
export function qMul(a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
export const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
export function qRotate(q, v) {
  // v' = q * v * q^-1
  const u = [q[0], q[1], q[2]];
  const t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
}
/** Shortest-arc rotation taking unit vector a to unit vector b. Identical algorithm to THREE.Quaternion.setFromUnitVectors,
 *  so the engine's forward kinematics and the rendered rig agree exactly (including the anti-parallel case). */
export function qFromUnitVectors(a, b) {
  let r = dot(a, b) + 1;
  let q;
  if (r < Number.EPSILON) {
    r = 0;
    q = Math.abs(a[0]) > Math.abs(a[2]) ? [-a[1], a[0], 0, r] : [0, -a[2], a[1], r];
  } else {
    q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], r];
  }
  return qNormalize(q);
}

/** Rotation of v about the vertical (y) axis by `phi` radians. */
export function rotY(v, phi) {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}
