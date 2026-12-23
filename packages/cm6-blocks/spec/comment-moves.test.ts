/** @jest-environment jsdom */
/*
 * Blocks and comments moved in a list with commas and comments: the commas stay between the blocks, wherever the comments come (see
 * `comment-before-comma.test.ts`).
 */
import {
  PROGRAMS,
  type Part,
  choices,
  commentList,
  listOf,
} from "./comment-lists";
import { make } from "./helpers";

test.each(PROGRAMS)(
  "%s: %j, one or two of them moved to any place",
  (...program) => {
    const [lang, source] = program;
    const { parts, expectList } = commentList(program);
    const ed = make(lang, source);
    for (const moved of choices(parts).filter((m) => m.length <= 2))
      for (let index = 0; index <= parts.length; index++) {
        const slot = listOf(ed);
        ed.moveNodes(
          slot.nodes.filter((_, i) => moved.includes(parts[i])),
          { slot, index }
        );
        const rest = (of: Part[]) => of.filter((p) => !moved.includes(p));
        expectList(ed, [
          ...rest(parts.slice(0, index)),
          ...moved,
          ...rest(parts.slice(index)),
        ]);
      }
  },
  60_000
);
