/**
 * Solves a·x = b for the matrices of a circuit. Which entries can be non-zero is known before and stays,
 * so the order of elimination and every single operation are planned once and then only replayed.
 * There is no search for pivots: the matrices here are symmetric with a dominant diagonal.
 */
export interface Plan {
  size: number;
  /** Positions in the row-major matrix that can be non-zero, including those that fill up while solving. */
  used: Int32Array;
  order: Int32Array;
  /** Per eliminated unknown: the end of its rows in `rows`. */
  ends: Int32Array;
  rows: Int32Array;
}

/** `pairs` are the unknowns that are coupled, for example the two nets of a resistor. */
export function plan(size: number, pairs: [number, number][]): Plan {
  const neighbours = Array.from({ length: size }, () => new Set<number>());
  for (const [p, q] of pairs) {
    if (p === q) continue;
    neighbours[p].add(q);
    neighbours[q].add(p);
  }
  const used: number[] = [];
  for (let i = 0; i < size; i++) {
    used.push(i * size + i);
    for (const j of neighbours[i]) used.push(i * size + j);
  }
  const order = new Int32Array(size);
  const ends = new Int32Array(size);
  const rows: number[] = [];
  const open = new Set(Array.from({ length: size }, (_, i) => i));
  for (let step = 0; step < size; step++) {
    // the unknown with the fewest neighbours first, that creates the fewest new entries
    let k = -1;
    for (const i of open) if (k < 0 || neighbours[i].size < neighbours[k].size) k = i;
    open.delete(k);
    order[step] = k;
    const linked = [...neighbours[k]];
    for (const i of linked) {
      rows.push(i);
      neighbours[i].delete(k);
      for (const j of linked) {
        if (i === j || neighbours[i].has(j)) continue;
        neighbours[i].add(j);
        used.push(i * size + j);
      }
    }
    ends[step] = rows.length;
  }
  return { size, used: Int32Array.from(used), order, ends, rows: Int32Array.from(rows) };
}

/** `a` is row major with size*size entries, `b` becomes the result. Both are overwritten. */
export function solvePlanned({ size, order, ends, rows }: Plan, a: Float64Array, b: Float64Array): void {
  let start = 0;
  for (let step = 0; step < size; step++) {
    const k = order[step];
    const end = ends[step];
    const pivot = a[k * size + k];
    for (let r = start; r < end; r++) {
      const i = rows[r];
      const factor = a[i * size + k] / pivot;
      if (factor === 0) continue;
      for (let c = start; c < end; c++) a[i * size + rows[c]] -= factor * a[k * size + rows[c]];
      b[i] -= factor * b[k];
    }
    start = end;
  }
  for (let step = size - 1; step >= 0; step--) {
    const k = order[step];
    let sum = b[k];
    for (let c = step ? ends[step - 1] : 0; c < ends[step]; c++) sum -= a[k * size + rows[c]] * b[rows[c]];
    b[k] = sum / a[k * size + k];
  }
}
