/*
 * Where each root of the tree starts, as a PERSISTENT sequence of numbers with
 * sums: entry i is the distance from the start of root i-1 to the start of root i (entry 0: the start of root 0), so the start of root i is
 * the sum of the first i+1 entries. An edit inside a root changes one entry (the one of the root after it); a root added or removed is a
 * splice. Both cost O(log n) new tree nodes, and the version before is not touched (it shares everything that did not change).
 *
 * The shape is an AVL tree by position (no keys), each node holding the size, height and sum of its subtree, joined and split by the
 * classic `join`-based algorithms, so that `splice` is split + build + two joins. The design record is stage 2d of
 * doc/experiments/cm6-immutable-tree.md.
 */

interface N {
  readonly l: N | null;
  readonly r: N | null;
  readonly v: number;
  /** height, size, sum of the subtree */
  readonly h: number;
  readonly n: number;
  readonly s: number;
}

const ht = (t: N | null): number => (t ? t.h : 0);
const size = (t: N | null): number => (t ? t.n : 0);
const sum = (t: N | null): number => (t ? t.s : 0);
const mk = (l: N | null, v: number, r: N | null): N => ({
  l,
  r,
  v,
  h: Math.max(ht(l), ht(r)) + 1,
  n: size(l) + size(r) + 1,
  s: sum(l) + sum(r) + v,
});
const rotL = (t: N): N => {
  const r = t.r as N;
  return mk(mk(t.l, t.v, r.l), r.v, r.r);
};
const rotR = (t: N): N => {
  const l = t.l as N;
  return mk(l.l, l.v, mk(l.r, t.v, t.r));
};
function joinRight(l: N, v: number, r: N | null): N {
  const lr = l.r;
  if (ht(lr) <= ht(r) + 1) {
    const t = mk(lr, v, r);
    if (t.h <= ht(l.l) + 1) return mk(l.l, l.v, t);
    return rotL(mk(l.l, l.v, rotR(t)));
  }
  const t = joinRight(lr as N, v, r);
  const t2 = mk(l.l, l.v, t);
  return t.h <= ht(l.l) + 1 ? t2 : rotL(t2);
}
function joinLeft(l: N | null, v: number, r: N): N {
  const rl = r.l;
  if (ht(rl) <= ht(l) + 1) {
    const t = mk(l, v, rl);
    if (t.h <= ht(r.r) + 1) return mk(t, r.v, r.r);
    return rotR(mk(rotL(t), r.v, r.r));
  }
  const t = joinLeft(l, v, rl as N);
  const t2 = mk(t, r.v, r.r);
  return t.h <= ht(r.r) + 1 ? t2 : rotR(t2);
}
function join(l: N | null, v: number, r: N | null): N {
  if (ht(l) > ht(r) + 1) return joinRight(l as N, v, r);
  if (ht(r) > ht(l) + 1) return joinLeft(l, v, r as N);
  return mk(l, v, r);
}
/** the first `i` entries and the rest */
function split(t: N | null, i: number): [N | null, N | null] {
  if (!t) return [null, null];
  const ln = size(t.l);
  if (i <= ln) {
    const [a, b] = split(t.l, i);
    return [a, join(b, t.v, t.r)];
  }
  const [a, b] = split(t.r, i - ln - 1);
  return [join(t.l, t.v, a), b];
}
function splitLast(t: N): [N | null, number] {
  if (!t.r) return [t.l, t.v];
  const [r, v] = splitLast(t.r);
  return [join(t.l, t.v, r), v];
}
function concat(a: N | null, b: N | null): N | null {
  if (!a) return b;
  if (!b) return a;
  const [rest, v] = splitLast(a);
  return join(rest, v, b);
}
function build(vs: readonly number[], lo: number, hi: number): N | null {
  if (lo >= hi) return null;
  const m = (lo + hi) >> 1;
  return mk(build(vs, lo, m), vs[m], build(vs, m + 1, hi));
}

/** An immutable sequence of numbers with prefix sums. `Starts.empty.splice(...)` makes the others; none of them changes. */
export class Starts {
  static readonly empty = new Starts(null);
  /** the starts of roots whose starts are `starts` (ascending): O(n) */
  static of(starts: readonly number[]): Starts {
    const adv: number[] = new Array(starts.length);
    let prev = 0;
    for (let i = 0; i < starts.length; i++) {
      adv[i] = starts[i] - prev;
      prev = starts[i];
    }
    return new Starts(build(adv, 0, adv.length));
  }
  private constructor(private readonly root: N | null) {}
  get length(): number {
    return size(this.root);
  }
  /** the start of root `i` (the sum of the first i+1 entries), O(log n) */
  startOf(i: number): number {
    let t = this.root;
    let acc = 0;
    while (t) {
      const ln = size(t.l);
      if (i < ln) t = t.l;
      else {
        acc += sum(t.l) + t.v;
        if (i === ln) return acc;
        i -= ln + 1;
        t = t.r;
      }
    }
    throw new RangeError("Starts.startOf: out of range");
  }
  /** entry `i`: the distance from the start of root i-1 */
  get(i: number): number {
    let t = this.root;
    while (t) {
      const ln = size(t.l);
      if (i < ln) t = t.l;
      else if (i === ln) return t.v;
      else {
        i -= ln + 1;
        t = t.r;
      }
    }
    throw new RangeError("Starts.get: out of range");
  }
  /** replace `del` entries from `at` by `items`: O(log n + items) */
  splice(at: number, del: number, items: readonly number[]): Starts {
    const [a, rest] = split(this.root, at);
    const [, b] = split(rest, del);
    return new Starts(concat(concat(a, build(items, 0, items.length)), b));
  }
  /** the starts of roots `from` .. `to - 1` (a walk of just that stretch, plus the log n to get there) */
  range(from: number, to: number): number[] {
    const out: number[] = [];
    if (to <= from) return out;
    let acc = from > 0 ? this.startOf(from - 1) : 0;
    let i = 0;
    const visit = (t: N | null): void => {
      if (!t || i >= to) return;
      if (i + size(t) <= from) {
        i += size(t);
        return;
      }
      visit(t.l);
      if (i >= to) return;
      if (i >= from) {
        acc += t.v;
        out.push(acc);
      }
      i++;
      visit(t.r);
    };
    visit(this.root);
    return out;
  }
  /** every start (O(n)): for tests and for a check */
  toArray(): number[] {
    return this.range(0, this.length);
  }
  /** a check of the shape (balance, sizes, heights, sums), for tests: throws */
  check(): void {
    const go = (t: N | null): void => {
      if (!t) return;
      go(t.l);
      go(t.r);
      if (Math.abs(ht(t.l) - ht(t.r)) > 1) throw new Error("unbalanced");
      if (t.h !== Math.max(ht(t.l), ht(t.r)) + 1) throw new Error("height");
      if (t.n !== size(t.l) + size(t.r) + 1) throw new Error("size");
      if (t.s !== sum(t.l) + sum(t.r) + t.v) throw new Error("sum");
    };
    go(this.root);
  }
}
