import {
  bracedEmptyChange,
  type BlockTable,
  type Slot,
} from "@bootstrapworld/cm6-blocks";
import { skip } from "./changes";

const braced = bracedEmptyChange({
  skip,
  // (`new Foo` can be without them)
  bare: "new",
  initialized: ["variable", "constant", "parameter"],
});

type Change = ReturnType<NonNullable<BlockTable["emptyChange"]>>;
const at = (pos: number, insert: string): Change => ({
  from: pos,
  to: pos,
  insert,
});

/** where a block written into an EMPTY list goes, when not before the closing bracket of its owner */
export const emptyChange: NonNullable<BlockTable["emptyChange"]> = (
  slot,
  text,
  snippet
) => {
  const { kind, from, to, slots } = slot.owner;
  const code = text.slice(0, to).replace(skip, (m) => m.replace(/[^\n]/g, "_"));
  /** the end of the blocks of the slots before this one */
  const start = slots
    .slice(0, slots.indexOf(slot as (typeof slots)[number]))
    .flatMap((s) => s.nodes)
    .reduce((end, n) => Math.max(end, n.to), from);
  /** before the `;` that ends the block, if it has one */
  const last = code[to - 1] === ";" ? to - 1 : to;
  switch (slot.name) {
    case "type":
      if (kind === "parameter" || kind === "property" || kind === "constant") {
        const sign = code.slice(start, to).search(/[&$.]|\w+\s*=/);
        return at(start + Math.max(0, sign), snippet + " ");
      }
      if (kind === "type-definition") return at(start, `: ${snippet}`);
      return at(afterParams(slot, code), `: ${snippet}`);
    case "uses":
      return at(
        afterParams(slot, code),
        ` use ${/^\(/.test(snippet) ? snippet : `(${snippet})`}`
      );
    case "args":
      if (kind === "anonymous-class") {
        const word = /\bclass\b/i.exec(code.slice(start, to))!;
        const end = start + word.index + word[0].length;
        if (!/^\s*\(/.test(code.slice(end))) return at(end, `(${snippet})`);
      }
      return braced(slot, text, snippet);
    case "body": {
      if (kind !== "case") return undefined;
      const colon = start + Math.max(0, code.slice(start, to).search(/[:;]/));
      return at(colon + 1, " " + snippet);
    }
    case "value":
      if (/^(return|jump|yield|enum-case)$/.test(kind))
        return at(last, (kind === "enum-case" ? " = " : " ") + snippet);
      return braced(slot, text, snippet);
    default:
      return braced(slot, text, snippet);
  }
};

/** after the `)` of the parameters, and of the `use` of a closure */
function afterParams(slot: Slot, code: string): number {
  const { from, to, slots } = slot.owner;
  const nodes = (name: string) =>
    slots.find((s) => s.name === name)?.nodes ?? [];
  const uses = nodes("uses");
  const before = uses.length ? uses : nodes("params");
  const named = [...nodes("modifiers"), ...nodes("name")];
  const start = before.length
    ? before[before.length - 1].to
    : code.indexOf("(", Math.max(from, ...named.map((n) => n.to)));
  const close = code.indexOf(")", start);
  return close < 0 ? to : close + 1;
}
