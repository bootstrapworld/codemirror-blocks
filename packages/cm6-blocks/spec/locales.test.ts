/** @jest-environment jsdom */
// Several spoken languages on one table: `locales`, `localized`, `withLocales`, the editor's `locale` option and `setLocale`.
import { localesOf, localized, withLocales, type Locale } from "../src/lezer";
import { javascriptTable } from "../src/lang-javascript";
import { englishMessages } from "../src/messages";
import { make } from "./helpers";

const fr: Locale = {
  name: "Français",
  nodes: {
    CallExpression: {
      label: "appel",
      describe: "appel de ${func} avec ${args.length|argument|arguments}",
    },
  },
  messages: {
    nothing: "rien",
    phrases: { "Moved up": "Déplacé vers le haut" },
  },
};
const table = withLocales(javascriptTable, { fr });

describe("the table", () => {
  test("withLocales adds locales and leaves the table alone", () => {
    expect(javascriptTable.locales).toBeUndefined();
    expect(Object.keys(table.locales ?? {})).toEqual(["fr"]);
    expect(
      withLocales(table, { de: { name: "Deutsch" } }).locales
    ).toHaveProperty("fr");
  });
  test("localesOf lists the base language first", () => {
    expect(localesOf(javascriptTable)).toEqual([
      { code: "en", name: "English" },
    ]);
    expect(localesOf(table)).toEqual([
      { code: "en", name: "English" },
      { code: "fr", name: "Français" },
    ]);
    expect(
      localesOf({ ...table, baseLocale: { code: "ja", name: "日本語" } })[0]
        .code
    ).toBe("ja");
  });
  test("localized gives the locale's words over the table's, row by row", () => {
    const t = localized(table, "fr");
    expect(t.nodes.CallExpression.label).toBe("appel");
    // (a row the locale does not mention, and what in a row it does not give, are the table's)
    expect(t.nodes.CallExpression.kind).toBe(
      javascriptTable.nodes.CallExpression.kind
    );
    expect(t.nodes.ArrayExpression).toBe(javascriptTable.nodes.ArrayExpression);
    expect(t.messages?.nothing).toBe("rien");
  });
  test("an unknown code, or none, is the table itself", () => {
    expect(localized(table, "xx")).toBe(table);
    expect(localized(table)).toBe(table);
    expect(localized(table, "en")).toBe(table);
  });
  test("defaultLocale is used when no code is given", () => {
    expect(
      localized({ ...table, defaultLocale: "fr" }).nodes.CallExpression.label
    ).toBe("appel");
  });
});

describe("the editor", () => {
  const src = "f(1);\n";
  const first = (ed: ReturnType<typeof make>): string =>
    Array.from(ed.view.contentDOM.querySelectorAll("[role=treeitem]"))
      .map((e) => e.getAttribute("aria-label"))
      .join(" | ");

  test("starts in English, offers the table's locales, and refuses what it has not", () => {
    const ed = make("javascript", src, { table });
    expect(ed.locale()).toBe("en");
    expect(ed.locales().map((l) => l.code)).toEqual(["en", "fr"]);
    expect(ed.setLocale("de")).toBe(false);
    expect(ed.locale()).toBe("en");
    expect(ed.msg.nothing).toBe(englishMessages.nothing);
  });
  test("the locale option, and a code the table lacks falls back to the table's own words", () => {
    expect(make("javascript", src, { table, locale: "fr" }).locale()).toBe(
      "fr"
    );
    expect(make("javascript", src, { table, locale: "zz" }).locale()).toBe(
      "en"
    );
  });
  test("setLocale changes what is said, both ways, and not the program", () => {
    const ed = make("javascript", src, { table });
    const en = first(ed);
    const doc = ed.view.state.doc;
    expect(ed.setLocale("fr")).toBe(true);
    expect(first(ed)).not.toBe(en);
    expect(ed.msg.nothing).toBe("rien");
    expect(ed.say).toBeDefined();
    expect(ed.view.state.doc).toBe(doc);
    expect(ed.setLocale("en")).toBe(true);
    expect(first(ed)).toBe(en);
    expect(ed.msg.nothing).toBe(englishMessages.nothing);
  });
  test("the English messages object is never changed by a switch", () => {
    const ed = make("javascript", src, { table });
    ed.setLocale("fr");
    ed.setLocale("en");
    expect(englishMessages.nothing).toBe("nothing");
  });
  test("phrases of the locale are said through `say`", () => {
    const ed = make("javascript", src, { table, locale: "fr" });
    ed.say("Moved up");
    expect(ed.said[ed.said.length - 1]).toBe("Déplacé vers le haut");
  });
});
