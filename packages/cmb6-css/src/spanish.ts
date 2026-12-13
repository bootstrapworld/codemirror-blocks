/**
 * CSS's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the CSS table, code `es`:
 * `withLocales(cssTable, { es: cssEs })`. Parse errors stay in English.
 */
import { spanishTableWords, type Locale } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });
const rows = (names: string[], label: string) =>
  Object.fromEntries(names.map((n) => [n, L(label)]));

const body = "${body.length|elemento|elementos}";

export const cssEs: Locale = {
  name: "Español",
  nodes: {
    ...rows(
      [
        "TagSelector",
        "NamespacedTagSelector",
        "NestingSelector",
        "UniversalSelector",
        "ClassSelector",
        "IdSelector",
        "PseudoClassSelector",
        "AttributeSelector",
        "ChildSelector",
        "DescendantSelector",
        "SiblingSelector",
      ],
      "selector"
    ),
    ...rows(
      [
        "KeywordQuery",
        "FeatureQuery",
        "BinaryQuery",
        "ComparisonQuery",
        "UnaryQuery",
        "ParenthesizedQuery",
        "SelectorQuery",
        "StyleQuery",
        "CallQuery",
        "PseudoQuery",
      ],
      "condición"
    ),
    PropertyName: L("propiedad"),
    ValueName: L("palabra clave de valor"),
    VariableName: L("variable"),
    NumberLiteral: L("número"),
    StringLiteral: L("cadena"),
    ColorLiteral: L("color"),
    ColorName: L("color"),
    CallLiteral: L("dirección"),
    Callee: L("nombre de función"),
    KeyframeName: L("nombre de animación"),
    NamespaceName: L("nombre de espacio de nombres"),
    KeyframeSelector: L("paso de animación"),
    AtKeyword: L("nombre de regla arroba"),
    Important: L("importante"),
    BinOp: L("operador"),
    Comment: L("comentario"),
    RuleSet: L("regla de estilo", `estilo de \${selectors} con ${body}`),
    Declaration: L("declaración", "poner ${property} en ${value.spaced}"),
    ListDeclaration: L("declaración", "poner ${property} en ${value}"),
    CallExpression: L("llamada a función", "${func} de ${args.spaced}"),
    ListCall: L("llamada a función", "${func} de ${args}"),
    ValueGroup: L("grupo", "${value.spaced}"),
    BinaryExpression: L("operación", "${parts.spaced}"),
    ParenthesizedValue: L("paréntesis", "${parts.spaced} entre paréntesis"),
    MediaStatement: L("regla media", `regla media \${query} con ${body}`),
    SupportsStatement: L(
      "regla supports",
      `regla supports \${query} con ${body}`
    ),
    KeyframesStatement: L(
      "animación",
      "animación ${name} con ${body.length|paso|pasos}"
    ),
    Frame: L("paso de animación", `paso \${selectors} con ${body}`),
    ImportStatement: L(
      "importación",
      "importar ${source}[?query: para ${query}]"
    ),
    CharsetStatement: L("juego de caracteres", "juego de caracteres ${value}"),
    NamespaceStatement: L(
      "espacio de nombres",
      "espacio de nombres ${value.spaced}"
    ),
    AtRule: L(
      "regla arroba",
      `regla \${name}[?query: \${query}][?body: con ${body}]`
    ),
  },
  words: spanishTableWords,
};
