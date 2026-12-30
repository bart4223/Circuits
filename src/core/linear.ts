/**
 * Solves a·x = b by Gaussian elimination. `a` is row major with n*n entries, both arrays are overwritten.
 * Circuit matrices are mostly zeros, so only the entries that exist are touched, and rows are swapped
 * only when the diagonal is too small (that keeps the zeros). Returns false if there is no unique solution.
 */
export function solveLinear(a: Float64Array, b: Float64Array, n: number): boolean {
  const used = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    let best = k;
    let max = Math.abs(a[k * n + k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(a[i * n + k]);
      if (v > max) { max = v; best = i; }
    }
    if (max < 1e-15) return false;
    if (Math.abs(a[k * n + k]) < max * 1e-3) {
      for (let j = k; j < n; j++) {
        const t = a[k * n + j]; a[k * n + j] = a[best * n + j]; a[best * n + j] = t;
      }
      const t = b[k]; b[k] = b[best]; b[best] = t;
    }
    let count = 0;
    for (let j = k + 1; j < n; j++) if (a[k * n + j] !== 0) used[count++] = j;
    const pivot = a[k * n + k];
    for (let i = k + 1; i < n; i++) {
      const factor = a[i * n + k] / pivot;
      if (factor === 0) continue;
      for (let c = 0; c < count; c++) a[i * n + used[c]] -= factor * a[k * n + used[c]];
      b[i] -= factor * b[k];
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    let sum = b[k];
    for (let j = k + 1; j < n; j++) sum -= a[k * n + j] * b[j];
    b[k] = sum / a[k * n + k];
  }
  return true;
}
