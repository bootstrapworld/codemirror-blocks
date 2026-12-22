/** @jest-environment jsdom */
// How SQL's grammar and table behave in the editor: what is a block, what is an error, and what an edit writes.
import * as fs from "fs";
import * as path from "path";
import { buildParserFile } from "@lezer/generator";
import { sqlParser, sqlTable } from "../src";
import { drawn } from "../../cm6-blocks/spec/draw";
import { type EditorInternals } from "../../cm6-blocks/src/editor/lezer-view";
import { checkBlockEditor } from "../../cm6-blocks/src/editor/check";
import { lezerLanguage } from "../../cm6-blocks/src/language/lezer";
import { fillTemplate } from "../../cm6-blocks/src/language/writing";
import type { BNode } from "../../cm6-blocks/src/model/types";

const OPTIONS = { parser: sqlParser as never, table: sqlTable };
const language = lezerLanguage(sqlParser as never, sqlTable);

const edit = (text: string): EditorInternals => drawn(OPTIONS, text).ed;
const textOf = (ed: EditorInternals): string => ed.view.state.doc.toString();
const slot = (n: BNode, name: string) => n.slots.find((s) => s.name === name)!;
const ok = (ed: EditorInternals) => expect(checkBlockEditor(ed)).toEqual([]);
const shape = (n: BNode): string =>
  n.slots.length
    ? `${n.kind}(${n.slots.flatMap((s) => s.nodes.map(shape)).join(" ")})`
    : n.value!;
const said = (text: string): string =>
  language.describe(language.parse(text)[0]);

describe("the grammar", () => {
  test("parser.ts is what sql.grammar says (`npm run grammar`)", () => {
    const dir = path.join(__dirname, "..", "src");
    const built = buildParserFile(
      fs.readFileSync(path.join(dir, "sql.grammar"), "utf8"),
      { fileName: "sql.grammar", typeScript: true }
    );
    const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");
    expect(read("parser.ts")).toBe(built.parser);
    expect(read("parser.terms.ts")).toBe(built.terms);
  });
});

describe("what is a block", () => {
  test.each([
    ["SELECT * FROM t;", "query(clause(*) clause(t))"],
    [
      "select distinct a, b as c from t x",
      "query(clause(distinct a alias(b c)) clause(alias(t x)))",
    ],
    [
      "SELECT a FROM t LEFT JOIN u ON t.id = u.id",
      "query(clause(a) clause(t) join(u binary(t.id = u.id)))",
    ],
    [
      "select a from t where b between 1 and 2 and c is not null",
      "query(clause(a) clause(t) clause(binary(between(b between 1 2) and test(c is not null))))",
    ],
    [
      "INSERT INTO t (a) VALUES (1), (2);",
      "insert(t column-list(a) clause(row(1) row(2)))",
    ],
    [
      "UPDATE t SET a = a + 1 WHERE b IN (1, 2);",
      "update(t clause(assignment(a binary(a + 1))) clause(test(b IN row(1 2))))",
    ],
    ["DELETE FROM t;", "delete(t)"],
    [
      "SELECT a BETWEEN NULL AND true",
      "query(clause(between(a BETWEEN NULL true)))",
    ],
    [
      "CREATE TABLE p (id INTEGER PRIMARY KEY, n VARCHAR(9) NOT NULL);",
      "create-table(p column(id INTEGER PRIMARY KEY) column(n VARCHAR(9) NOT NULL))",
    ],
    ["drop table if exists p", "drop-table(if exists p)"],
    ["-- hi\nSELECT count(*)", "-- hi query(clause(call(count *)))"],
  ])("%j", (text, expected) => {
    expect(language.parse(text).map(shape).join(" ")).toBe(expected);
  });

  test("a keyword is read in any case, and a few words are keywords only where one stands", () => {
    expect(language.parse("sElEcT key, set FrOm t").map(shape)).toEqual([
      "query(clause(key set) clause(t))",
    ]);
  });
});

describe("errors", () => {
  test.each([
    "SELECT",
    "SELECT a FROM",
    "SELECT a, FROM t",
    "SELECT a WHERE b FROM t",
    "SELECT a FROM t SELECT b FROM u;",
    "SELECT 'abc",
    "VALUES (1)",
  ])("%j is no block text", (text) => {
    const ed = edit(text);
    ed.setMode("text");
    expect(ed.setMode("blocks")).toBeTruthy();
  });

  test.each(["", "\n", "-- c\n", ";\n", "SELECT 1; -- c\nSELECT 2"])(
    "%j has nothing wrong with it",
    (text) => {
      expect(edit(text).modeProblem()).toBeNull();
    }
  );
});

describe("edits", () => {
  const clauses = (n: BNode): BNode[] => slot(n, "clauses").nodes;

  test("a statement written after one with no ; gives it one", () => {
    const ed = edit("SELECT a FROM t");
    ed.insertAt(textOf(ed).length, "DELETE FROM t;");
    expect(textOf(ed)).toBe("SELECT a FROM t;\nDELETE FROM t;");
    ok(ed);
  });

  test("a statement keeps its ; when it moves", () => {
    const ed = edit("SELECT 1;\nSELECT 2");
    const second = ed.roots()[1];
    ed.moveNode(second, { slot: ed.slotOfNode(second)!, index: 0 });
    expect(textOf(ed)).toContain("SELECT 2;");
    expect(textOf(ed).indexOf("SELECT 2")).toBe(0);
    expect(ed.modeProblem()).toBeNull();
    ok(ed);
  });

  test("a list item joins its line, and its comma goes with it", () => {
    const ed = edit("SELECT a, b FROM t;");
    const columns = () => slot(clauses(ed.roots()[0])[0], "columns");
    ed.insertText(columns(), 2, "c");
    expect(textOf(ed)).toBe("SELECT a, b, c FROM t;");
    ed.removeNode(columns().nodes[0]);
    expect(textOf(ed)).toBe("SELECT b, c FROM t;");
    ok(ed);
  });

  test("a clause is removed whole", () => {
    const ed = edit("select a from t where b > 1 order by a;");
    ed.removeNode(clauses(ed.roots()[0])[2]);
    expect(textOf(ed)).toBe("select a from t order by a;");
    ok(ed);
  });

  test("the last column leaves a blank", () => {
    const ed = edit("SELECT a FROM t;");
    ed.removeNode(slot(clauses(ed.roots()[0])[0], "columns").nodes[0]);
    expect(textOf(ed)).toBe("SELECT ___ FROM t;");
    ok(ed);
  });

  test("a comment is written with --", () => {
    const ed = edit("SELECT a FROM t;");
    ed.setComment(ed.roots()[0], "all of them");
    expect(textOf(ed)).toBe("-- all of them\nSELECT a FROM t;");
    ok(ed);
  });

  test("each template is a block of its kind", () => {
    const around: Record<string, (s: string) => string> = {
      where: (s) => `SELECT a FROM t ${s}`,
      "order-by": (s) => `SELECT a FROM t ${s}`,
      comparison: (s) => `SELECT ${s}`,
      call: (s) => `SELECT ${s}`,
    };
    const find = (n: BNode, kind: string): boolean =>
      n.kind === kind ||
      n.slots.some((s) => s.nodes.some((k) => find(k, kind)));
    for (const [name, t] of Object.entries(sqlTable.templates!)) {
      const source = fillTemplate(sqlTable, name).text;
      const nodes = language.parse((around[name] ?? ((s) => s))(source));
      expect([name, find(nodes[0], t.kind)]).toEqual([name, true]);
    }
  });

  test("what is said of a statement", () => {
    expect(
      said("select name, age from students where age > 12 order by age desc")
    ).toBe(
      "query: select name and age, from students, where age > 12, order by age desc"
    );
  });
});
