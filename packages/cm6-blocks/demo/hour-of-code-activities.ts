// The content and the checks of the hour-of-code playground (see hour-of-code.ts). Kept free of the DOM so the steps can be tested on their own.
import { schemeParser, schemeTable } from "@bootstrapworld/cmb6-scheme";
import type { BlockTable } from "../src/language/lezer";

/** A small subset of Scheme, with only the blocks the activities use. */
export const hourOfCodeTable: BlockTable = {
  ...schemeTable,
  templates: {
    call: schemeTable.templates!.call,
    "if-else": schemeTable.templates!["if-else"],
    variable: schemeTable.templates!.variable,
    number: schemeTable.templates!.number,
    string: schemeTable.templates!.string,
    boolean: schemeTable.templates!.boolean,
  },
};

export interface Activity {
  /** what the step is called in the list */
  title: string;
  /** what the person is asked to do */
  prompt: string;
  /** a nudge for someone who is stuck */
  hint: string;
  /** the program the step starts from; `...` is a blank in the blocks */
  starter: string;
  /** a program that passes the check (used by the tests, and by "show me" if a page wants one) */
  solution: string;
  /** the calls, by the function's name, the program must have */
  calls: string[];
}

export const ACTIVITIES: Activity[] = [
  {
    title: "A first circle",
    prompt:
      "Change the gold blank into a number, so the circle has a size. Then check your work.",
    hint: "A number such as 40 goes in the blank.",
    starter: "(circle ...)\n",
    solution: "(circle 40)\n",
    calls: ["circle"],
  },
  {
    title: "A square",
    prompt:
      "Change the blank into a number, so the square has a size. Then check your work.",
    hint: "Try a number between 20 and 80.",
    starter: "(square ...)\n",
    solution: "(square 60)\n",
    calls: ["square"],
  },
  {
    title: "Two shapes",
    prompt: "Draw both a circle and a square. Give each one its own size.",
    hint: "Fill in the blank in each line.",
    starter: "(circle ...)\n(square ...)\n",
    solution: "(circle 30)\n(square 50)\n",
    calls: ["circle", "square"],
  },
  {
    title: "Make a choice",
    prompt:
      "The if block chooses one of two shapes. Fill in its test with #t (true) or #f (false), then check your work.",
    hint: "Only two things can go in a test: #t or #f.",
    starter: "(if ...\n    (circle 20)\n    (square 20))\n",
    solution: "(if #t (circle 20) (square 20))\n",
    calls: ["if", "circle", "square"],
  },
  {
    title: "Name a size",
    prompt:
      "Define a size once, then use it in the circle. Fill in the blank with a number.",
    hint: "(define size 40) gives the name size the value 40.",
    starter: "(define size ...)\n(circle size)\n",
    solution: "(define size 40)\n(circle size)\n",
    calls: ["define", "circle"],
  },
  {
    title: "Use it twice",
    prompt:
      "Define the size once, then use the same name in both shapes. Fill in the blank.",
    hint: "The name size is used in both calls.",
    starter: "(define size ...)\n(circle size)\n(square size)\n",
    solution: "(define size 40)\n(circle size)\n(square size)\n",
    calls: ["define", "circle", "square"],
  },
];

export interface Scan {
  /** the name of the function of each call, as it is written */
  calls: Set<string>;
  /** how many `...` blanks are left */
  blanks: number;
  /** how many places the parser marks as errors */
  errors: number;
}

/** what the parser sees in a program: its calls, its blanks and its errors */
export function scanProgram(text: string): Scan {
  const scan: Scan = { calls: new Set(), blanks: 0, errors: 0 };
  schemeParser.parse(text).iterate({
    enter(node) {
      if (node.type.isError) scan.errors++;
      if (node.name === "ParenList" || node.name === "BracketList") {
        const first = node.node.getChild("ListContent")?.getChild("Datum");
        if (first && !first.getChild("List")) {
          scan.calls.add(text.slice(first.from, first.to));
        }
      }
      if (node.name === "Symbol" && text.slice(node.from, node.to) === "...")
        scan.blanks++;
    },
  });
  return scan;
}

export interface CheckResult {
  ok: boolean;
  /** what is still wrong, in the order to fix it */
  problems: string[];
}

/** whether `text` meets the activity: it parses, has no blanks left, and calls what the activity asks for */
export function checkActivity(activity: Activity, text: string): CheckResult {
  const scan = scanProgram(text);
  const problems: string[] = [];
  if (scan.errors)
    problems.push(
      "There is a typo or a missing bracket. Fix it, then check again."
    );
  if (scan.blanks) problems.push("Fill in the gold blanks.");
  for (const call of activity.calls)
    if (!scan.calls.has(call))
      problems.push(`Use the ${call} block in your program.`);
  return { ok: problems.length === 0, problems };
}
