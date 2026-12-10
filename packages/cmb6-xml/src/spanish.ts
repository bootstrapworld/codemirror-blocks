/**
 * XML's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the XML table, code `es`:
 * `withLocales(xmlTable, { es: xmlEs })`. Parse errors stay in English.
 */
import type { Locale } from "@bootstrapworld/cm6-blocks";
import { spanishTableWords } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });

export const xmlEs: Locale = {
  name: "Español",
  nodes: {
    Element: L(
      "elemento",
      "elemento ${name}[?attributes:, ${attributes.length|atributo|atributos}][?body:, ${body.length|hijo|hijos}]"
    ),
    EmptyElement: L(
      "elemento vacío",
      "elemento vacío ${name}[?attributes:, ${attributes.length|atributo|atributos}]"
    ),
    TagName: L("nombre de etiqueta"),
    Attribute: L("atributo", "atributo ${name}, ${value}"),
    AttributeName: L("nombre de atributo"),
    AttributeValue: L("valor de atributo"),
    Text: L("texto"),
    Cdata: L("datos de caracteres"),
    Comment: L("comentario"),
    DoctypeDecl: L("doctype"),
    ProcessingInst: L("instrucción de procesamiento"),
  },
  words: spanishTableWords,
};
