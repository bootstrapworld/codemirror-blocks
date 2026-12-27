import { parser } from "@lezer/css";
import { semicolons } from "./semicolons";

/** the declarations of `text` whose value has braces in it, as [from, to] */
function bracedValues(text: string): [number, number][] {
  const out: [number, number][] = [];
  parser.parse(text).iterate({
    enter: (n) => {
      const d = n.name === "BracedValue" ? n.node.parent : null;
      if (d) out.push([d.from, d.to]);
    },
  });
  return out;
}

export const { changes: semicolonChanges, terminator } = semicolons({
  skip: /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?|(?<=url\()[^)"']*/gi,
  isComment: (m) => m.startsWith("/*"),
  bare: /^@(import|charset|namespace|layer)\b/i,
  declaration: /^(--|-)?[\w-]+\s*:/,
  outside: () => false,
  bracedValues,
});
