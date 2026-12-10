/**
 * JSON's blocks in Spanish (what each block is called and what a screen reader says of it), as a `Locale` of the JSON table, code `es`:
 * `withLocales(jsonTable, { es: jsonEs })`. Parse errors stay in English.
 */
import type { Locale } from "@bootstrapworld/cm6-blocks";
import { spanishTableWords } from "@bootstrapworld/cm6-blocks";

const L = (label: string, describe?: string) => ({ label, describe });

export const jsonEs: Locale = {
  name: "Español",
  nodes: {
    Number: L("número"),
    String: L("cadena"),
    True: L("booleano"),
    False: L("booleano"),
    Null: L("nulo"),
    PropertyName: L("nombre de propiedad"),
    Object: L("objeto", "objeto con ${body.length|propiedad|propiedades}"),
    Array: L("arreglo", "arreglo de ${body.length|elemento|elementos}"),
    Property: L("propiedad", "${name}: ${value.describe}"),
  },
  words: spanishTableWords,
};
