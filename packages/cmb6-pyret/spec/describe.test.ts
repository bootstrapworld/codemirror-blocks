/** @jest-environment jsdom */
import { pyret } from "../src";
import type { BNode } from "@bootstrapworld/cm6-blocks";

const all = (n: BNode, out: string[] = []): string[] => {
  out.push(pyret.describe(n));
  for (const s of n.slots) for (const c of s.nodes) all(c, out);
  return out;
};
const said = (text: string) => pyret.parse(text).flatMap((n) => all(n));

describe("what Pyret blocks say of themselves", () => {
  test("a typed name reads as the name and its type", () => {
    expect(said("fun f(x :: Number): x end")).toContain("x, a Number");
    expect(said("fun f(x): x end")).toContain("x");
  });
  test("documentation", () => {
    expect(
      said('fun f(x):\n  doc: "the identity function"\n  x\nend')
    ).toContain("documentation: the identity function");
  });
  test("a branch is a branch, its statements are counted", () => {
    const s = said("if a: 1 else: 2 end");
    expect(s).toContain("else branch");
    expect(s).toContain("1 statement");
    expect(s.join("|")).not.toMatch(/with \d+ body/);
  });
});
