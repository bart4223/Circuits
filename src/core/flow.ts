/**
 * The current in every wire. The solver only knows nets, in which all connected pins are one point.
 * Here the wires of a net are taken apart again: pins joined inside a module (the strips of a breadboard)
 * are one node, every wire is a small resistor of the same size, and what the elements feed into the pins
 * has to find its way through them.
 */
export class Flow {
  private readonly node: Int32Array;
  private readonly ends: [number, number][];
  /** The nodes of every group that wires hold together. */
  private readonly groups: number[][] = [];
  private readonly place: Int32Array;

  /** `joined` are pins that are connected without a wire, `wires` the pins at the ends of every wire. */
  constructor(pins: number, joined: number[][], wires: [number, number][]) {
    const parent = Array.from({ length: pins }, (_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (const [first, ...others] of joined) for (const other of others) parent[find(other)] = find(first);
    this.node = Int32Array.from({ length: pins }, (_, i) => find(i));
    this.ends = wires.map(([a, b]) => [this.node[a], this.node[b]]);
    const linked = new Map<number, number[]>();
    for (const [a, b] of this.ends) {
      linked.set(a, [...(linked.get(a) ?? []), b]);
      linked.set(b, [...(linked.get(b) ?? []), a]);
    }
    this.place = new Int32Array(pins).fill(-1);
    for (const start of linked.keys()) {
      if (this.place[start] >= 0) continue;
      const group = [start];
      this.place[start] = 0;
      for (const from of group) {
        for (const to of linked.get(from)!) {
          if (this.place[to] >= 0) continue;
          this.place[to] = group.length;
          group.push(to);
        }
      }
      this.groups.push(group);
    }
  }

  /** `into` is what flows out of every pin into the wiring; the result is positive from the first end of a wire. */
  currents(into: ArrayLike<number>): number[] {
    const sum = new Float64Array(this.node.length);
    for (let i = 0; i < into.length; i++) sum[this.node[i]] += into[i];
    const level = new Float64Array(this.node.length);
    for (const group of this.groups) {
      // the first node of a group is held at 0, the others are unknown
      const n = group.length - 1;
      const a = Array.from({ length: n }, () => new Float64Array(n + 1));
      for (let i = 0; i < n; i++) a[i][n] = sum[group[i + 1]];
      for (const [p, q] of this.ends) {
        if (p === q || group[this.place[p]] !== p) continue;
        const [i, j] = [this.place[p] - 1, this.place[q] - 1];
        if (i >= 0) a[i][i] += 1;
        if (j >= 0) a[j][j] += 1;
        if (i >= 0 && j >= 0) {
          a[i][j] -= 1;
          a[j][i] -= 1;
        }
      }
      for (let k = 0; k < n; k++) {
        for (let i = k + 1; i < n; i++) {
          const factor = a[i][k] / a[k][k];
          if (factor) for (let j = k; j <= n; j++) a[i][j] -= factor * a[k][j];
        }
      }
      for (let i = n - 1; i >= 0; i--) {
        let value = a[i][n];
        for (let j = i + 1; j < n; j++) value -= a[i][j] * level[group[j + 1]];
        level[group[i + 1]] = value / a[i][i];
      }
    }
    return this.ends.map(([p, q]) => level[p] - level[q]);
  }
}
