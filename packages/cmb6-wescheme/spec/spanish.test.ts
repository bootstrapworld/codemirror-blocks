/** @jest-environment jsdom */
import { createBlockEditor } from "../../cm6-blocks/src/editor/lezer-view";
import { redo, undo } from "@codemirror/commands";
import { spanishEditor } from "@bootstrapworld/cm6-blocks";
import {
  wescheme6,
  weschemeParser,
  weschemeTable as englishTable,
  weschemeEs,
} from "../src";
import { translateError } from "../src/spanish";
import {
  explainError,
  lezerLanguage,
  localized,
  withLocales,
  type BNode as ReadonlyNode,
} from "@bootstrapworld/cm6-blocks";

// (Spanish is a locale of its own: the host adds it)
const weschemeTable = withLocales(englishTable, { es: weschemeEs });
const weschemeSpanish6 = lezerLanguage(
  weschemeParser as never,
  localized(weschemeTable, "es")
);
const say = (text: string): string[] =>
  weschemeSpanish6.parse(text).map((n) => weschemeSpanish6.describe(n));
const shape = (n: ReadonlyNode): string =>
  n.kind +
  (n.value !== undefined ? `:${n.value}` : "") +
  (n.slots.length
    ? `{${n.slots.map((s) => s.nodes.map(shape).join(" ")).join("|")}}`
    : "");

describe("WeScheme in Spanish", () => {
  test("it reads exactly what WeScheme reads", () => {
    const text =
      '(define (f x) (if (< x 1) "a" (* x (f (- x 1)))))\n(cond [(> 1 2) 3] [else 4])\n(let ([a 1]) a)\n\'(1 2) ; hola\n';
    expect(weschemeSpanish6.parse(text).map(shape)).toEqual(
      wescheme6.parse(text).map(shape)
    );
  });

  test("what a screen reader says is in Spanish", () => {
    expect(say("(define (f x y) x)")).toEqual([
      "f: definición de función con 2 argumentos: x y y",
    ]);
    expect(say("(define x 5)")).toEqual(["x: definición de valor"]);
    expect(say("(if a b c)")).toEqual(["si a, entonces b, si no c"]);
    expect(say("(f 1 2)")).toEqual(["una expresión f con 2 entradas"]);
    expect(say("(f 1)")).toEqual(["una expresión f con 1 entrada"]);
    expect(say("5")).toEqual(["5, número"]);
    expect(say("(cond [a 1] [b 2])")[0]).toBe("cond con 2 cláusulas");
    expect(say("(define (f x y z) x)")[0]).toBe(
      "f: definición de función con 3 argumentos: x, y y z"
    );
  });

  test("the English table is untouched", () => {
    expect(englishTable.words).toBeUndefined();
    expect(englishTable.locales).toBeUndefined();
    expect(wescheme6.describe(wescheme6.parse("(define (f x y z) x)")[0])).toBe(
      "f: function definition with 3 arguments: x, y and z"
    );
  });

  test("the errors are in Spanish, and WeScheme's stay English", () => {
    const er = (t: string, table = localized(weschemeTable, "es")) =>
      weschemeSpanish6
        .parse(t)
        .flatMap((n) =>
          n.kind === "error" ? [explainError(table, t, n) ?? ""] : []
        )[0] ?? "";
    expect(er("(define x")).toMatch(
      /^lectura: se esperaba un \) para cerrar \(/
    );
    expect(er('"abc')).toBe(`lectura: se esperaba una comilla de cierre '"'`);
    expect(er("(a]")).toMatch(
      /se esperaba un \) para cerrar \(, pero se encontró un \]/
    );
    expect(er("(define x", weschemeTable)).toMatch(/^read: expected a \)/);
  });

  test("an editor mounts, and says it in Spanish", () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const ed = createBlockEditor(parent, "(define (f x) x)\n", {
      parser: weschemeParser as never,
      table: weschemeTable,
      editorLocales: { es: spanishEditor },
      locale: "es",
    });
    expect(ed.language.describe(ed.roots()[0])).toBe(
      "f: definición de función con 1 argumento: x"
    );
    ed.destroy?.();
  });
});

describe("what the editor says, in Spanish", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const mount = (text: string) => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    return createBlockEditor(parent, text, {
      parser: weschemeParser as never,
      table: weschemeTable,
      editorLocales: { es: spanishEditor },
      locale: "es",
    });
  };
  const key = (el: Element, k: string, mods: KeyboardEventInit = {}) =>
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: k,
        bubbles: true,
        cancelable: true,
        ...mods,
      })
    );

  test("the summary of the program", () => {
    expect(mount("(f 1)\n(define x 2)\n(g 3)\n").said[0]).toBe(
      "En el nivel superior, este programa contiene 2 llamada y 1 definición de valor."
    );
  });

  test("an edit, its undo and redo, and an insertion", () => {
    const ed = mount("(f 1 2)\n");
    const leaf = ed.roots()[0].slots[1].nodes[0];
    ed.focusNode(leaf);
    key(ed.renderer.element(leaf), "Enter");
    const box = ed.view.dom.querySelector(
      "input.blocks-edit"
    ) as HTMLInputElement;
    expect(box.getAttribute("aria-label")).toMatch(
      /^editando .*1.* {2}Use Enter para guardar, y Alt-Q para cancelar$/
    );
    box.value = "9";
    key(box, "Enter");
    expect(ed.said).toContain("se cambió a 9");
    undo(ed.view);
    expect(ed.said[ed.said.length - 1]).toBe("DESHECHO: se cambió a 9");
    redo(ed.view);
    expect(ed.said[ed.said.length - 1]).toBe("REHECHO: se cambió a 9");
  });

  test("a fixed sentence, a mode change, and a sentence that has no translation", () => {
    const ed = mount("(f 1)\n");
    ed.say("Nothing selected");
    expect(ed.said[ed.said.length - 1]).toBe("No hay nada seleccionado");
    ed.say("A sentence that is not in the dictionary");
    expect(ed.said[ed.said.length - 1]).toBe(
      "A sentence that is not in the dictionary"
    );
    ed.setMode("structured");
    jest.advanceTimersByTime(600);
    expect(ed.said[ed.said.length - 1]).toBe("Modo estructurado activado");
  });

  test("reading the structure", () => {
    const ed = mount("(define (f x) (g x))\n");
    const call = ed.roots()[0].slots[2].nodes[0];
    expect(ed.readAncestors(call.slots[1].nodes[0])).toMatch(
      /, dentro de .*, en el nivel \d/
    );
    expect(ed.readChildren(call.slots[1].nodes[0])).toBe("sin hijos");
  });
});

describe("one table, two spoken languages", () => {
  const make = (locale?: string) => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    return createBlockEditor(parent, "(define (f x y) x)\n(g 1)", {
      parser: weschemeParser as never,
      table: weschemeTable,
      editorLocales: { es: spanishEditor },
      locale,
    });
  };
  const labels = (ed: ReturnType<typeof make>): string[] =>
    Array.from(ed.view.contentDOM.querySelectorAll("[role=treeitem]")).map(
      (e) => e.getAttribute("aria-label") ?? ""
    );

  test("the table offers English and Spanish, English first and the default", () => {
    const ed = make();
    expect(ed.locales()).toEqual([
      { code: "en", name: "English" },
      { code: "es", name: "Español" },
    ]);
    expect(ed.locale()).toBe("en");
    expect(labels(ed)[0]).toMatch(/function definition/);
    ed.destroy();
  });

  test("the `locale` option starts the editor in Spanish", () => {
    const ed = make("es");
    expect(ed.locale()).toBe("es");
    expect(labels(ed)[0]).toMatch(/definición de función/);
    ed.destroy();
  });

  test("setLocale says the drawn blocks, the messages and the errors again, and leaves the text and history alone", () => {
    const ed = make();
    const text = ed.view.state.doc.toString();
    const before = ed.view.state.doc;
    expect(ed.setLocale("es")).toBe(true);
    expect(labels(ed)[0]).toMatch(/definición de función con 2 argumentos/);
    expect(ed.msg.and).toBe(" y ");
    expect(ed.view.state.doc).toBe(before);
    expect(ed.view.state.doc.toString()).toBe(text);
    expect(ed.setLocale("en")).toBe(true);
    expect(labels(ed)[0]).toMatch(/function definition with 2 arguments/);
    expect(ed.msg.and).not.toBe(" y ");
    ed.destroy();
  });

  test("an unknown code is refused and changes nothing", () => {
    const ed = make();
    expect(ed.setLocale("fr")).toBe(false);
    expect(ed.locale()).toBe("en");
    expect(labels(ed)[0]).toMatch(/function definition/);
    ed.destroy();
  });

  test("an edit after the switch is said in the new language", () => {
    const ed = make();
    ed.setLocale("es");
    ed.view.dispatch({ changes: { from: 0, to: 0, insert: "(h 1)\n" } });
    expect(labels(ed).some((l) => /llamada|expresión/.test(l))).toBe(true);
    expect(labels(ed).some((l) => /function call|call with/.test(l))).toBe(
      false
    );
    ed.destroy();
  });

  test("the blocks are the same in both languages", () => {
    const en = make("en");
    const es = make("es");
    expect(en.view.state.doc.toString()).toBe(es.view.state.doc.toString());
    expect(en.roots().map(shape)).toEqual(es.roots().map(shape));
    en.destroy();
    es.destroy();
  });
});

describe("each sentence the reader and the bracket check can say has a Spanish one", () => {
  test.each([
    [
      "read: expected a ] to close [",
      "lectura: se esperaba un ] para cerrar [",
    ],
    ["read: unexpected `)'", "lectura: ) inesperado"],
    ["read: expected a closing '|'", "lectura: se esperaba un '|' de cierre"],
    [
      "read: unknown escape sequence \\q in string",
      "lectura: secuencia de escape desconocida \\q en la cadena",
    ],
    [
      "read: no hex digit following \\x in string",
      "lectura: falta un dígito hexadecimal después de \\x en la cadena",
    ],
    [
      "read: Unexpected EOF when reading a multiline comment",
      "lectura: fin de archivo inesperado al leer un comentario de varias líneas",
    ],
    [
      "read: expected a commented-out element for `#;' (found end-of-file)",
      "lectura: se esperaba un elemento comentado para `#;' (se encontró el fin del archivo)",
    ],
    [
      "read: expected an element for quoting ' (found end-of-file)",
      "lectura: se esperaba un elemento para citar ' (se encontró el fin del archivo)",
    ],
    [
      "read: expected an element for quasiquoting ` (found end-of-file)",
      "lectura: se esperaba un elemento para cuasicitar ` (se encontró el fin del archivo)",
    ],
    [
      "read: expected an element for unquoting , (found end-of-file)",
      "lectura: se esperaba un elemento para descitar , (se encontró el fin del archivo)",
    ],
    [
      'Missing "|#" to close the comment at line 1, column 3',
      'Falta "|#" para cerrar el comentario en la línea 1, columna 3',
    ],
    [
      "Missing the closing quote of the string at line 2, column 1",
      "Falta la comilla de cierre de la cadena en la línea 2, columna 1",
    ],
    [
      'Unexpected ")" at line 1, column 2: no bracket is open',
      '")" inesperado en la línea 1, columna 2: no hay ningún paréntesis abierto',
    ],
    [
      'Unexpected "]" at line 1, column 3: ")" is needed to close the "(" at line 1, column 1',
      '"]" inesperado en la línea 1, columna 3: se necesita ")" para cerrar el "(" en la línea 1, columna 1',
    ],
    [
      'Missing ")" to close the "(" at line 1, column 1',
      'Falta ")" para cerrar el "(" en la línea 1, columna 1',
    ],
    ["a sentence it does not know", "a sentence it does not know"],
  ])("%j", (english, spanish) => {
    expect(translateError(english)).toBe(spanish);
  });
});
