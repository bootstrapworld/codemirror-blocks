import { Starts } from "../src/model/persistent-starts";

/** a seeded generator, so a failure can be run again */
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const sums = (adv: number[]): number[] => {
  let a = 0;
  return adv.map((v) => (a += v));
};

describe("Starts (the persistent starts of the roots)", () => {
  test("of / startOf / get / toArray", () => {
    const s = Starts.of([3, 10, 10, 25]);
    expect(s.length).toBe(4);
    expect([0, 1, 2, 3].map((i) => s.startOf(i))).toEqual([3, 10, 10, 25]);
    expect([0, 1, 2, 3].map((i) => s.get(i))).toEqual([3, 7, 0, 15]);
    expect(s.toArray()).toEqual([3, 10, 10, 25]);
    expect(Starts.empty.length).toBe(0);
    expect(() => s.startOf(4)).toThrow();
  });

  test("splice against an array, every version kept", () => {
    const rand = rng(7);
    let adv: number[] = [];
    let s = Starts.empty;
    const versions: { s: Starts; adv: number[] }[] = [];
    for (let round = 0; round < 600; round++) {
      const at = Math.floor(rand() * (adv.length + 1));
      const del = Math.floor(rand() * Math.min(4, adv.length - at + 1));
      const items = Array.from({ length: Math.floor(rand() * 5) }, () =>
        Math.floor(rand() * 20)
      );
      s = s.splice(at, del, items);
      adv = [...adv.slice(0, at), ...items, ...adv.slice(at + del)];
      s.check();
      expect(s.length).toBe(adv.length);
      versions.push({ s, adv });
      if (round % 25 === 0) {
        const want = sums(adv);
        expect(s.toArray()).toEqual(want);
        for (let i = 0; i < adv.length; i += 1 + Math.floor(rand() * 7)) {
          expect(s.startOf(i)).toBe(want[i]);
          expect(s.get(i)).toBe(adv[i]);
        }
      }
    }
    // a version is never changed by the ones made from it
    for (const v of versions.filter((_, i) => i % 40 === 0))
      expect(v.s.toArray()).toEqual(sums(v.adv));
  });

  test("a big sequence stays shallow, and a one-entry change shares nearly all of it", () => {
    const n = 5000;
    const s = Starts.of(Array.from({ length: n }, (_, i) => i * 3));
    s.check();
    const t = s.splice(2500, 1, [9]);
    t.check();
    expect(t.length).toBe(n);
    expect(t.startOf(n - 1)).toBe(s.startOf(n - 1) + 9 - 3);
    expect(s.startOf(2500)).toBe(7500);
    expect(t.range(2498, 2503)).toEqual(
      s.range(2498, 2503).map((x, i) => (i < 2 ? x : x + 6))
    );
  });

  test("range", () => {
    const adv = [4, 0, 2, 9, 1, 1, 7];
    const s = Starts.empty.splice(0, 0, adv);
    const want = sums(adv);
    for (let a = 0; a <= adv.length; a++)
      for (let b = a; b <= adv.length; b++)
        expect(s.range(a, b)).toEqual(want.slice(a, b));
  });
});
