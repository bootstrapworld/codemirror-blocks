/** The first index in [0, n) that `is` holds for, `n` if there is none. `is` holds for every index after the first it holds for: a binary search. */
export function firstIndex(n: number, is: (i: number) => boolean): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (is(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
