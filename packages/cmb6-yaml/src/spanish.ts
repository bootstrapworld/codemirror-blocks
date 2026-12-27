/**
 * YAML's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the YAML table, code `es`:
 * `withLocales(yamlTable, { es: yamlEs })`. Parse errors stay in English.
 */
import type { Locale } from "@bootstrapworld/cm6-blocks";
import { rowWords as L, spanishTableWords } from "@bootstrapworld/cm6-blocks";

const pair = L("par", "${key}: ${value.describe}");
const mapping = (list: string) =>
  L("mapa", `mapa de \${${list}.length|par|pares}`);
const sequence = (list: string) =>
  L("lista", `lista de \${${list}.length|elemento|elementos}`);

export const yamlEs: Locale = {
  name: "Español",
  nodes: {
    Literal: L("texto"),
    QuotedLiteral: L("cadena"),
    BlockLiteral: L("bloque de texto"),
    IntLiteral: L("número"),
    FloatLiteral: L("número"),
    BoolLiteral: L("booleano"),
    NullLiteral: L("nulo"),
    Alias: L("alias"),
    Anchor: L("ancla"),
    Tag: L("etiqueta"),
    Comment: L("comentario"),
    Pair: pair,
    ExplicitPair: pair,
    Item: L("elemento", "elemento[?value: ${value.describe}]"),
    BlockMapping: mapping("entries"),
    BlockSequence: sequence("entries"),
    FlowMapping: mapping("items"),
    FlowSequence: sequence("items"),
    Anchored: L("valor con ancla", "${anchor} ${value.describe}"),
    Tagged: L("valor con etiqueta", "${tag} ${value.describe}"),
    DirectiveEnd: L("inicio de documento"),
    DocEnd: L("fin de documento"),
    Directive: L("directiva"),
  },
  words: spanishTableWords,
};
