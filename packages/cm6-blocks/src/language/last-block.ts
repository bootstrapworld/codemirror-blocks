/*
 * What is left of a list that cannot be empty, where it depends on the text around it (`required` of a slot in a `BlockTable`).
 */
import { DEFAULT_BLANK } from "./lezer";

export type Left = (text: string, from: number, to: number) => string | false;

/** the parameter of a lambda that is written without parentheses: `v => 1` leaves `() => 1`; with them, they are there already */
export const bareParameter =
  (arrow: string): Left =>
  (text, _from, to) =>
    text.slice(to).trimStart().startsWith(arrow) && "()";

/** the sizes of a new array: with its values after it, it needs none */
export const arraySizes: Left = (text, _from, to) =>
  text.slice(to).trimStart().startsWith("{") ? "[]" : `[${DEFAULT_BLANK}]`;
