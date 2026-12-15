import { IdMap } from "../src/model/persistent-index";
import { mulberry32 } from "./steps";

describe("IdMap", () => {
  test("set, get, delete, size", () => {
    let m = IdMap.empty;
    expect(m.get(5)).toBeUndefined();
    m = m.set(5, 50).set(0, 1).set(1_000_000, 7).set(5, 51);
    expect(m.size).toBe(3);
    expect(m.get(5)).toBe(51);
    expect(m.get(0)).toBe(1);
    expect(m.get(1_000_000)).toBe(7);
    expect(m.get(6)).toBeUndefined();
    expect(m.get(5_000_000_000)).toBeUndefined();
    m = m.delete(5).delete(5).delete(77);
    expect(m.size).toBe(2);
    expect(m.has(5)).toBe(false);
  });

  test("keys beyond 32 bits, and no negative or fractional ones", () => {
    const m = IdMap.empty.set(2 ** 36 + 3, 9);
    expect(m.get(2 ** 36 + 3)).toBe(9);
    expect(m.get(3)).toBeUndefined();
    expect(() => IdMap.empty.set(-1, 0)).toThrow();
    expect(() => IdMap.empty.set(1.5, 0)).toThrow();
    expect(IdMap.empty.get(-1)).toBeUndefined();
  });

  test("an old map is not changed by the maps made from it, and they share what they did not change", () => {
    const a = IdMap.empty.batch((b) => {
      for (let i = 0; i < 5000; i++) b.set(i * 3, i);
    });
    const b = a
      .set(7, 1)
      .delete(0)
      .batch((x) => x.set(3, 99));
    expect(a.get(7)).toBeUndefined();
    expect(a.get(0)).toBe(0);
    expect(a.get(3)).toBe(1);
    expect(a.size).toBe(5000);
    expect(b.get(7)).toBe(1);
    expect(b.get(0)).toBeUndefined();
    expect(b.get(3)).toBe(99);
    expect(b.size).toBe(5000);
    // (shared: the top-level children that the change did not touch are the same arrays)
    const ka = (a.top as unknown as { kids: unknown[] }).kids;
    const kb = (b.top as unknown as { kids: unknown[] }).kids;
    expect(ka.some((k, i) => k !== undefined && k === kb[i])).toBe(true);
  });

  test.each([1, 2, 3])(
    "random changes agree with a Map, every version kept (seed %i)",
    (seed) => {
      const rnd = mulberry32(seed);
      const versions: { m: IdMap; ref: Map<number, number> }[] = [];
      let m = IdMap.empty;
      let ref = new Map<number, number>();
      for (let i = 0; i < 300; i++) {
        const next = new Map(ref);
        m = m.batch((b) => {
          for (let j = 0; j < 20; j++) {
            const k = Math.floor(rnd() * (rnd() < 0.1 ? 1e7 : 400));
            if (rnd() < 0.35) {
              b.delete(k);
              next.delete(k);
            } else {
              b.set(k, i);
              next.set(k, i);
            }
            expect(b.get(k)).toBe(next.get(k));
          }
        });
        ref = next;
        versions.push({ m, ref });
      }
      for (const v of versions) {
        expect(v.m.size).toBe(v.ref.size);
        const got = new Map<number, number>();
        v.m.forEach((k, x) => got.set(k, x));
        expect(got).toEqual(v.ref);
        for (const [k, x] of v.ref) expect(v.m.get(k)).toBe(x);
      }
    }
  );
});
