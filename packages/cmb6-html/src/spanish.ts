/**
 * HTML's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the HTML table, code `es`:
 * `withLocales(htmlTable, { es: htmlEs })`. Parse errors stay in English.
 */
import type { Locale } from "@bootstrapworld/cm6-blocks";
import { spanishTableWords } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });

export const htmlEs: Locale = {
  name: "Español",
  nodes: {
    Element: L(
      "elemento",
      "elemento ${name}[?attributes:, ${attributes.length|atributo|atributos}][?body:, ${body.length|hijo|hijos}]"
    ),
    VoidElement: L(
      "elemento vacío",
      "elemento vacío ${name}[?attributes:, ${attributes.length|atributo|atributos}]"
    ),
    TagName: L("nombre de etiqueta"),
    Attribute: L("atributo", "atributo ${name}[?value:, ${value}]"),
    AttributeName: L("nombre de atributo"),
    AttributeValue: L("valor de atributo"),
    UnquotedAttributeValue: L("valor de atributo"),
    Text: L("texto"),
    Comment: L("comentario"),
    DoctypeDecl: L("doctype"),
    ProcessingInst: L("instrucción de procesamiento"),
  },
  words: spanishTableWords,
};
