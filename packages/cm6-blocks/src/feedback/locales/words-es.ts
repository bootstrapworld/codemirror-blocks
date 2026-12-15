/** the table-level words every Spanish locale shares (how a list is joined, a leaf and a compound block are read) */
import type { Locale } from "../../language/lezer";

export const spanishTableWords: NonNullable<Locale["words"]> = {
  and: " y ",
  unparsed: "texto sin interpretar",
  leaf: (value, label) => `${value}, ${label}`,
  compound: (label, parts) => `${label} con ${parts}`,
};
