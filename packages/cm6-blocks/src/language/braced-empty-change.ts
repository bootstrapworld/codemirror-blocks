/*
 * Where a block written into an EMPTY list goes (`BlockTable.emptyChange`) in a language whose functions are `name(...) { ... }` (Java, C#),
 * when not before the closing bracket of its owner: a method ends with the `}` of its body, and its parameters go in the `()` before that.
 */
import type { ReadonlySlot, TextChange } from "../model/types";

/** what differs between such languages */
export interface BracedRules {
  /** its comments and strings: made blanks, so that no bracket in them counts */
  skip: RegExp;
  /** the kind of block that can be written with no `()` at all, and gets them with its first argument (a Java enum constant) */
  bare: string;
  /** the kinds of block that take ` = value` (default: every one that has a `value` slot, but `return`) */
  initialized?: string[];
}

export const bracedEmptyChange =
  (rules: BracedRules) =>
  (
    slot: ReadonlySlot,
    text: string,
    snippet: string
  ): TextChange | undefined => {
    const o = slot.owner;
    const at = (pos: number, insert: string): TextChange => ({
      from: pos,
      to: pos,
      insert,
    });
    switch (slot.name) {
      case "params":
      case "args":
      case "parts": {
        // (the first `(` after what the earlier slots hold: not one of an annotation or attribute before the name)
        let start = o.from;
        for (const s of o.slots) {
          if (s === slot) break;
          for (const n of s.nodes) start = Math.max(start, n.to);
        }
        const code = text.replace(rules.skip, (m) => m.replace(/[^\n]/g, "_"));
        const open = code.indexOf("(", start);
        if (open < 0 || open >= o.to) {
          return o.kind === rules.bare ? at(start, `(${snippet})`) : undefined;
        }
        // (the header of a `for (;;)` takes it before its first `;`)
        // (and a `(` that is never closed, in text that does not parse, takes it right after itself)
        const close = code.indexOf(")", open);
        return at(
          slot.name === "parts" || close < 0 ? open + 1 : close,
          snippet
        );
      }
      case "modifiers":
        return at(o.from, snippet + " ");
      case "value":
        if (o.kind === "return") return at(o.to - 1, " " + snippet);
        if (rules.initialized && !rules.initialized.includes(o.kind))
          return undefined;
        return at(o.to, " = " + snippet);
      case "else":
        return at(o.to, " else " + snippet);
      default:
        return undefined;
    }
  };
