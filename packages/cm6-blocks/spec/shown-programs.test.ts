/** @jest-environment jsdom */
/*
 * Every block of the programs of e2e/shown (every form of every language) is deleted: what is left has to parse, and where a blank is left, the
 * block's text put into it gives the program back. The places where a delete is refused, and where it leaves a parse error, are listed, so that
 * none is added.
 */
import * as fs from "fs";
import * as path from "path";
import { undo } from "@codemirror/commands";
import { checkBlockEditor } from "../src/editor/check";
import type { EditorInternals } from "../src/editor/lezer-view";
import { lezerLanguage } from "../src/language/lezer";
import { walk } from "../src/model/doc";
import type { BNode } from "../src/model/types";
import { all, make, text } from "./helpers";
import { keysProbe } from "./keys-probe";
import { LANGUAGES } from "./languages";

const DIR = path.join(__dirname, "../e2e/shown");

/**
 * the places (the row of the owner, and the slot) where a block cannot go: whatever goes with it or is left there, words around it would be in no
 * block (model/loose-words.ts), so the editor says so and keeps the block
 */
const REFUSED: Record<string, string[]> = {
  // (only a real value can stand there: with `*`, `is` or `0` as the blank, every one of them would be a hole)
  pyret: ["Provide.what", "Test.op", "TupleGet.index"],
};
/**
 * the places where a delete leaves a parse error: no rule of the table covers them and no repair will do (model/checked-removal.ts), but what is
 * left is all in blocks
 */
const LEAVES_ERROR: Record<string, string[]> = {
  cpp: [
    "CompoundLiteralExpression.value",
    "ConstrainedTemplate.params",
    "FunctionDefinition.body",
    "InitDeclarator.value",
    "ReferenceFunction.body",
    "TemplateDeclaration.params",
  ],
  csharp: ["SwitchArm.pattern"],
  css: ["AtRule.name", "NamespaceStatement.value"],
  go: ["ParameterizedExpr.types"],
  java: ["MethodInvocation.object"],
  javascript: ["ExportFrom.items", "ExportFrom.source", "ImportBare.source"],
  python: ["Branch.head", "WithStatement.items"],
  sass: ["AtRule.name"],
  rust: ["FieldDeclarationList.fields", "GenericFunction.types"],
  sql: ["InExpression.parts"],
  // (the `---` after a `%YAML 1.2`)
  yaml: ["program."],
};
/**
 * the places where the block is not the same one when it is put back into the blank it left (`friend int f();` leaves `friend ___;`, where the
 * blank is a type and the `;` is not its own)
 */
const DIFFERS: Record<string, string[]> = { cpp: ["FriendDeclaration.item"] };

/** where a block is: the index of its root, then a slot and an index in it for each block on the way down */
function pathOf(ed: EditorInternals, b: BNode): number[] {
  const out: number[] = [];
  for (let n = b; ; n = n.parent!) {
    const p = n.parent && n.parent.kind !== "program" ? n.parent : null;
    out.unshift(p ? n.slot!.nodes.indexOf(n) : ed.roots().indexOf(n));
    if (!p) return out;
    out.unshift(p.slots.indexOf(n.slot!));
  }
}

/** the blank at `at`, if there is one */
function blankAt(ed: EditorInternals, at: number[]): BNode | undefined {
  let n: BNode | undefined = ed.roots()[at[0]];
  for (let k = 1; n && k < at.length; k += 2)
    n = n.slots[at[k]]?.nodes[at[k + 1]];
  return n && ed.isBlank(n) ? n : undefined;
}

test.each(LANGUAGES.map((l) => [l.id, l] as const))("%s", (id, l) => {
  const language = lezerLanguage(l.parser as never, l.table);
  /** the shape of a program's blocks; null: it does not parse */
  const shape = (source: string): string | null => {
    let out = "";
    let damage = false;
    for (const r of language.parse(source))
      walk(r, (b) => {
        if (b.kind === "error" || b.errored) damage = true;
        out += `${b.rowKey ?? b.kind}(${b.slots.map((s) => s.nodes.length).join()})`;
      });
    return damage ? null : out;
  };
  /** (one block of each row, with the same rows beside it in the same parts filled, is enough) */
  const done = new Set<string>();
  const refused = new Set<string>();
  const broken = new Set<string>();
  const differs = new Set<string>();
  const programs = fs
    .readFileSync(path.join(DIR, `${id}.txt`), "utf8")
    .replace(/\n$/, "")
    .split("\n%%\n");
  for (const program of programs) {
    const want = shape(program);
    expect([program, want]).not.toEqual([program, null]);
    const ed = make(id, program);
    const count = all(ed).length;
    // (0, but for a few that the language's own grammar has no rule for)
    const errors = ed.errorCount(ed.view.state);
    for (let i = 0; i < count; i++) {
      if (text(ed) !== program)
        ed.view.dispatch({
          changes: { from: 0, to: ed.view.state.doc.length, insert: program },
        });
      const b = all(ed)[i];
      if (b.kind === "comment" || b.kind === "blank" || ed.whyStays([b]))
        continue;
      const place = `${b.parent?.rowKey ?? "program"}.${b.slot?.name ?? ""}`;
      const own = program.slice(b.from, b.to);
      const beside = b.slot?.nodes ?? ed.roots();
      const nth = beside.indexOf(b);
      const near = [beside[nth - 1], b, beside[nth + 1]].map((k) => k?.rowKey);
      const filled = b.parent?.slots.map((q) => Math.min(q.nodes.length, 2));
      const one = [place, ...near, filled].join(" ");
      if (done.has(one)) continue;
      done.add(one);
      const at = pathOf(ed, b);
      ed.removeNodes([b]);
      expect([place, program, checkBlockEditor(ed)]).toEqual([
        place,
        program,
        [],
      ]);
      const left = text(ed);
      if (left === program) {
        if (ed.said[ed.said.length - 1]?.includes("in no block"))
          refused.add(place);
        continue;
      }
      const parses = !!errors || !ed.errorCount(ed.view.state);
      if (!parses || shape(left) === null) {
        broken.add(place);
        // (what is left has a block for each of its words, and the delete can be undone)
        expect([place, left, keysProbe(ed, false).loose]).toEqual([
          place,
          left,
          0,
        ]);
        undo(ed.view);
        expect(text(ed)).toBe(program);
        continue;
      }
      const blank = blankAt(ed, at);
      // (the text of a Python body starts with the `:` that the blank keeps)
      if (!blank || own.startsWith(":")) continue;
      ed.replaceText(blank, own);
      if (shape(text(ed)) !== want) differs.add(place);
    }
    ed.destroy();
  }
  expect([...refused].sort()).toEqual(REFUSED[id] ?? []);
  expect([...broken].sort()).toEqual(LEAVES_ERROR[id] ?? []);
  expect([...differs].sort()).toEqual(DIFFERS[id] ?? []);
});
