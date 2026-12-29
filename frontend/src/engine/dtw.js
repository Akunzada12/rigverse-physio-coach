// Dynamic Time Warping (same algorithm and tie-breaking as ai_engine.dtw.dtw_cost).
/** Mean per-step L1 cost (averaged over dimensions) along the optimal warping path. a, b: arrays of equal-width vectors. */
export function dtwCost(a, b, band = 0.2) {
  const n = a.length;
  const m = b.length;
  if (!n || !m) return Infinity;
  const w = Math.max(Math.trunc(band * Math.max(n, m)), Math.abs(n - m)) + 1;
  const dims = a[0].length;
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity));
  const steps = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  cost[0][0] = 0;
  for (let i = 1; i <= n; i++) {
    const jLo = Math.max(1, i - w);
    const jHi = Math.min(m, i + w);
    for (let j = jLo; j <= jHi; j++) {
      let d = 0;
      for (let k = 0; k < dims; k++) d += Math.abs(a[i - 1][k] - b[j - 1][k]);
      d /= dims;
      let best = cost[i - 1][j - 1];
      let bs = steps[i - 1][j - 1];
      if (cost[i - 1][j] < best) { best = cost[i - 1][j]; bs = steps[i - 1][j]; }
      if (cost[i][j - 1] < best) { best = cost[i][j - 1]; bs = steps[i][j - 1]; }
      cost[i][j] = best + d;
      steps[i][j] = bs + 1;
    }
  }
  return cost[n][m] / Math.max(steps[n][m], 1);
}
