/**
 * Sass's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the Sass table, code `es`:
 * `withLocales(sassTable, { es: sassEs })`. Those that Sass has from CSS are said as there. Parse errors stay in English.
 */
import {
  rowWords as L,
  rows,
  spanishTableWords,
  type Locale,
} from "@bootstrapworld/cm6-blocks";
import { cssEs } from "@bootstrapworld/cmb6-css";

const body = "${body.length|elemento|elementos}";
const given = "[?args: con ${args}]";
const set = L("variable con una lista", "poner ${property} en ${value}");
const css = cssEs.nodes!;

export const sassEs: Locale = {
  name: "Español",
  nodes: {
    ...css,
    ...rows(
      ["SuffixedSelector", "PlaceholderSelector", "SelectorInterpolation"],
      L("selector")
    ),
    ...rows(["ParenthesizedSelector", "RootQuery", "Layer"], L("condición")),
    SassVariableName: L("variable"),
    NamespacedVariable: L("variable"),
    Interpolation: L("valor insertado"),
    MixinName: L("nombre de mixin"),
    Prefix: L("prefijo"),
    Star: L("sin prefijo"),
    ModuleName: L("nombre de módulo"),
    LogicOp: L("operador"),
    LineComment: L("comentario"),
    ...rows(["Default", "Global", "Optional"], L("indicador")),
    UnaryExpression: L("operación unaria", "${op} ${value}"),
    ListValue: L("lista", "lista de ${parts.length|elemento|elementos}"),
    Map: L("mapa", "mapa con ${entries.length|entrada|entradas}"),
    MapEntry: L("entrada", "${key} a ${value.spaced}"),
    Argument: L("argumento con nombre", "${name} es ${value.spaced}"),
    SpreadArgument: L("argumentos restantes", "cada uno de ${value.spaced}"),
    NestedDeclaration: L(
      "propiedades anidadas",
      `propiedades de \${property}: ${body}`
    ),
    SetDeclaration: L("variable", "poner ${property} en ${value.spaced}"),
    ListSetDeclaration: set,
    IncludeStatement: L("uso de mixin", `incluir \${name}${given}`),
    IncludeBlock: L(
      "uso de mixin",
      `incluir \${name}${given}, alrededor de ${body}`
    ),
    IncludeUsing: L(
      "uso de mixin",
      `incluir \${name}${given}, usando \${params}, alrededor de ${body}`
    ),
    ContentStatement: L("contenido", `el contenido${given}`),
    MixinStatement: L(
      "mixin",
      `mixin \${name}[?params: con \${params.length|parámetro|parámetros}]: ${body}`
    ),
    FunctionStatement: L(
      "función",
      `función \${name} con \${params.length|parámetro|parámetros}: ${body}`
    ),
    ImportList: L("importación", "importar ${sources}"),
    ...rows(
      ["@-webkit-keyframes", "@-moz-keyframes", "@-o-keyframes"],
      css.KeyframesStatement
    ),
    UseStatement: L(
      "uso de módulo",
      "usar ${source}[?alias: como ${alias}][?with: con ${with}]"
    ),
    ForwardStatement: L(
      "reenvío",
      "reenviar ${source}[?alias: como ${alias}][?names:, ${names.length|nombre|nombres}][?with: con ${with}]"
    ),
    ExtendStatement: L("extensión", "extender ${selectors}[?flag: ${flag}]"),
    RootStatement: L(
      "regla at-root",
      `en la raíz[?selectors:, estilo de \${selectors}] con ${body}`
    ),
    ScopeStatement: L(
      "regla scope",
      `ámbito[?query: \${query.joined| hasta |}] con ${body}`
    ),
    IfStatement: L("si", `si \${test}: ${body}[?rest:, \${rest.describe}]`),
    ElseIf: L("si no, si", `si no, si \${test}: ${body}`),
    Else: L("si no", `si no: ${body}`),
    ForStatement: L(
      "bucle for",
      `para \${var} desde \${from} hasta \${to}: ${body}`
    ),
    EachStatement: L(
      "bucle for-each",
      `para cada \${vars.and} en \${value}: ${body}`
    ),
    WhileStatement: L("bucle while", `mientras \${test}: ${body}`),
    debug: L("depuración", "depurar ${value}"),
    warn: L("advertencia", "advertir ${value}"),
    error: L("error", "error ${value}"),
    return: L("devolver", "devolver ${value}"),
  },
  words: spanishTableWords,
};
