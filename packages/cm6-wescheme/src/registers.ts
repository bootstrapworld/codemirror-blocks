/*
 * Two more ways to say WeScheme in English. A locale need not be another language: it can be another register, for another reader.
 * `weschemePlt` talks as a graduate course in programming languages does (abstraction, application, binding, guard);
 * `weschemeClassroom` talks as an eighth grade math class does (function, input, "stands for", question and answer).
 * Both are named exports of their own, so a bundle that does not import them does not carry them:
 * `withLocales(weschemeTable, { "en-x-plt": weschemePlt, "en-x-class": weschemeClassroom })`.
 * (The editor's own words, and parse errors, stay as in plain English.)
 */
import type { Locale } from "@bootstrapworld/cm6-blocks";

type Words = NonNullable<Locale["nodes"]>[string];
const w = (label: string, describe?: string): Words =>
  describe === undefined ? { label } : { label, describe };

const article = (label: string): string =>
  (/^[aeiou]/i.test(label) && !/^(uni|use|one)/i.test(label) ? "an " : "a ") +
  label;

const words: Locale["words"] = {
  and: " and ",
  unparsed: "unparsed text",
  leaf: (value, label) => `${value}, ${article(label)}`,
  compound: (label, parts) => `${label} with ${parts}`,
};

const same = (names: string[], said: Words): Record<string, Words> =>
  Object.fromEntries(names.map((n) => [n, said]));

export const weschemePlt: Locale = {
  name: "English (programming languages)",
  words,
  nodes: {
    Blank: w("hole"),
    Symbol: w("identifier"),
    Number: w("numeric literal"),
    String: w("string literal"),
    Boolean: w("Boolean literal"),
    Char: w("character literal"),
    Quote: w("quotation"),
    Quasiquote: w("quasiquotation"),
    Unquote: w("unquotation"),
    UnquoteSplicing: w("splicing unquotation"),
    Vector: w("vector literal"),
    ...same(["LineComment", "BlockComment", "DatumComment"], w("comment")),
    ParenList: w(
      "application",
      "application of ${func} to ${args.length|operand|operands}"
    ),
    DefineValue: w("top-level binding", "${name}: top-level binding"),
    DefineFunction: w(
      "procedure definition",
      "${name}: recursive binding of a procedure over ${params.describe}"
    ),
    ...same(
      ["DefineParams", "ParamList"],
      w(
        "formal parameters",
        "${items.length|formal parameter|formal parameters}: ${items.and}"
      )
    ),
    DefineStruct: w(
      "record type definition",
      "${name}: record type with ${fields.describe}"
    ),
    DefineValues: w(
      "multiple-value binding",
      "bind ${names.describe} to the values of ${value}"
    ),
    ...same(
      ["Lambda", "LambdaGreek"],
      w("lambda abstraction", "lambda abstraction over ${params}, body ${body}")
    ),
    Let: w(
      "parallel let",
      "let, binding ${bindings} in parallel, body ${body}"
    ),
    LetStar: w(
      "sequential let",
      "let star, binding ${bindings} in sequence, body ${body}"
    ),
    Letrec: w(
      "recursive let",
      "letrec, binding ${bindings} mutually recursively, body ${body}"
    ),
    BindingList: w("bindings", "${items.length|binding|bindings}"),
    Binding: w("binding", "${name} bound to ${value}"),
    Local: w("local scope", "local scope with ${defs}, body ${body}"),
    DefList: w(
      "internal definitions",
      "${items.length|definition|definitions}"
    ),
    Cond: w(
      "multi-way conditional",
      "multi-way conditional with ${clauses.length|guarded clause|guarded clauses}"
    ),
    Clause: w("guarded clause", "clause guarded by ${test}"),
    Case: w(
      "case dispatch",
      "case dispatch on ${expr} with ${clauses.length|arm|arms}"
    ),
    CaseClause: w("dispatch arm", "arm matching ${datums}"),
    DatumList: w("data", "${items.length|datum|data}"),
    If: w(
      "conditional",
      "conditional with predicate ${test}, consequent ${then}, alternative ${else}"
    ),
    Begin: w(
      "sequence",
      "sequence of ${body.length|expression|expressions}, evaluated for effect"
    ),
    And: w(
      "short-circuit conjunction",
      "short-circuit conjunction of ${args.length|operand|operands}"
    ),
    Or: w(
      "short-circuit disjunction",
      "short-circuit disjunction of ${args.length|operand|operands}"
    ),
    When: w("one-armed conditional", "one-armed conditional on ${test}"),
    Unless: w(
      "negated one-armed conditional",
      "one-armed conditional on the negation of ${test}"
    ),
    Require: w("module import", "import module ${items}"),
    Provide: w("module export", "export ${items}"),
  },
};

export const weschemeClassroom: Locale = {
  name: "English (math class)",
  words,
  nodes: {
    Blank: w("blank to fill in"),
    Symbol: w("name"),
    Number: w("number"),
    String: w("piece of text"),
    Boolean: w("true or false value"),
    Char: w("single letter or symbol"),
    Quote: w("quoted item"),
    Quasiquote: w("quoted item with gaps"),
    Unquote: w("gap in a quoted item"),
    UnquoteSplicing: w("gap that takes a list"),
    Vector: w("numbered list"),
    ...same(["LineComment", "BlockComment", "DatumComment"], w("note")),
    ParenList: w(
      "function use",
      "use the function ${func} on ${args.length|input|inputs}"
    ),
    DefineValue: w("variable", "${name}: a name that stands for a value"),
    DefineFunction: w(
      "function",
      "${name}: a function that takes ${params.describe}"
    ),
    ...same(
      ["DefineParams", "ParamList"],
      w("inputs", "${items.length|input|inputs}: ${items.and}")
    ),
    DefineStruct: w(
      "new kind of data",
      "${name}: a new kind of data with ${fields.describe}"
    ),
    DefineValues: w(
      "several variables",
      "name ${names.describe} from ${value}"
    ),
    ...same(
      ["Lambda", "LambdaGreek"],
      w(
        "function with no name",
        "a function with no name that takes ${params} and gives back ${body}"
      )
    ),
    Let: w("temporary names", "using ${bindings}, work out ${body}"),
    LetStar: w(
      "temporary names in order",
      "using ${bindings} one at a time, work out ${body}"
    ),
    Letrec: w(
      "temporary names that can use each other",
      "using ${bindings} that can use each other, work out ${body}"
    ),
    BindingList: w("temporary names", "${items.length|name|names}"),
    Binding: w("temporary name", "${name} stands for ${value}"),
    Local: w("helpers", "with helpers ${defs}, work out ${body}"),
    DefList: w("helper definitions", "${items.length|helper|helpers}"),
    Cond: w(
      "piecewise rule",
      "a piecewise rule with ${clauses.length|case|cases}"
    ),
    Clause: w("case", "the case when ${test}"),
    Case: w(
      "matching rule",
      "match ${expr} against ${clauses.length|case|cases}"
    ),
    CaseClause: w("case", "the case for ${datums}"),
    DatumList: w("choices", "${items.length|choice|choices}"),
    If: w(
      "if",
      "if ${test} is true, the answer is ${then}, otherwise it is ${else}"
    ),
    Begin: w("steps", "do ${body.length|step|steps} in order"),
    And: w("and", "are all of these ${args.length|condition|conditions} true"),
    Or: w("or", "is any of these ${args.length|condition|conditions} true"),
    When: w("only if", "only if ${test}"),
    Unless: w("only if not", "only if not ${test}"),
    Require: w("load a library", "load the library ${items}"),
    Provide: w("share", "share ${items} with other programs"),
  },
};
