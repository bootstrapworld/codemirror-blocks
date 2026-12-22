/*
 * What a language package writes its table with: the rows and slots that most tables are made of, and the words of a row in a locale.
 */
import type { BlockRow } from "./lezer";

type SlotRow = NonNullable<BlockRow["slots"]>[number];

/** a row whose source text is its value; `dataType`: what kind of value (drawn and said by it) */
export const leaf = (
  kind: string,
  label: string,
  dataType?: string
): BlockRow => ({
  kind,
  label,
  leaf: true,
  ...(dataType ? { dataType } : {}),
});

/** a slot that holds any number of blocks (`take`: see `BlockRow.slots`) */
export const list = (name: string, take: string[] | "*"): SlotRow => ({
  name,
  kind: "list",
  take,
});

/** a slot that holds one block, or the table's blank */
export const one = (name: string, take: string[] | "*"): SlotRow => ({
  name,
  kind: "one",
  take,
});

/** the same row (or, in a locale, the same words) for each of these node types */
export const rows = <T>(names: string[], row: T): Record<string, T> =>
  Object.fromEntries(names.map((n) => [n, row]));

/** the words of a row in a locale: what the block is called, and how it is said (`Locale.nodes`) */
export const rowWords = (
  label: string,
  describe?: string
): { label: string; describe: string | undefined } => ({ label, describe });
