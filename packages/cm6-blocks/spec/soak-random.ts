/** the draws of the soak runner and of the program generators of the language packages */
export type Rnd = () => number;
export const pick = <T>(rnd: Rnd, a: readonly T[]): T =>
  a[Math.floor(rnd() * a.length)];
export const int = (rnd: Rnd, lo: number, hi: number): number =>
  lo + Math.floor(rnd() * (hi - lo + 1));
/** the names the generated programs use */
export const NAMES = [
  "x",
  "y",
  "f",
  "g",
  "h",
  "total",
  "n",
  "acc",
  "lst",
  "fact",
];
