import { firstIndex } from "../src/model/first-index";

describe("firstIndex", () => {
  const a = [1, 3, 3, 5, 9];
  const from = (x: number): number => firstIndex(a.length, (i) => a[i] >= x);

  test("the first index that the test holds for", () => {
    expect(from(0)).toBe(0);
    expect(from(1)).toBe(0);
    expect(from(3)).toBe(1); // (the first of two)
    expect(from(4)).toBe(3);
    expect(from(9)).toBe(4);
  });

  test("the length when it holds for none, and for an empty list", () => {
    expect(from(10)).toBe(5);
    expect(firstIndex(0, () => true)).toBe(0);
  });

  test("agrees with a search from the start, and asks few times", () => {
    for (let n = 0; n < 40; n++)
      for (let k = 0; k <= n; k++) {
        let asked = 0;
        const at = firstIndex(n, (i) => {
          asked++;
          expect(i).toBeLessThan(n);
          return i >= k;
        });
        expect(at).toBe(k);
        expect(asked).toBeLessThanOrEqual(Math.ceil(Math.log2(n + 1)));
      }
  });
});
