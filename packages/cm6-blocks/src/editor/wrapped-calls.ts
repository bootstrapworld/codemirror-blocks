import type { BNode, Slot } from "../model/types";
import type { EditorInternals } from "./internals";
import { asMode, type Mode } from "./mode-state";

type Wrap = {
  act?: {
    action: (...a: never[]) => string;
    target: (...a: never[]) => BNode | null;
    detail?: (...a: never[]) => Record<string, unknown> | undefined;
  };
  blockOnly?: true;
};
const act = (
  action: (...a: never[]) => string,
  target: (...a: never[]) => BNode | null,
  detail?: (...a: never[]) => Record<string, unknown> | undefined
): Wrap => ({ act: { action, target, detail } });
const called = (s: string) => () => s;
const none = (): null => null;
const node = (n: BNode): BNode => n;
const first = (ns: BNode[]): BNode | null => ns[0] ?? null;
const templateName = (n: string) => ({ name: n });
/**
 * The public methods that are more than their implementation, in one table. `act`: the call is recorded in the activity log as an action
 * (`ed.act`): the action's name, the block it is about and its detail, each worked out from the call's arguments. `blockOnly`: the method
 * throws in text mode (the old editor's rule); `inAnyMode` gives the method without that check.
 */
const WRAPS: [keyof EditorInternals, Wrap][] = [
  [
    "insertTemplate",
    act(
      called("template"),
      (_n: string, anchor?: BNode | null) => anchor ?? null,
      templateName
    ),
  ],
  [
    "insertTemplateAt",
    act(
      called("templateAt"),
      (
        _n: string,
        t: { slot: Slot; index: number } | { blank: BNode } | { at: number }
      ) => ("at" in t ? null : "blank" in t ? t.blank : t.slot.owner),
      templateName
    ),
  ],
  [
    "setMode",
    act(called("mode"), none, (mode: Mode | boolean) => ({
      mode: asMode(mode),
    })),
  ],
  [
    "collapse",
    act((_n: BNode, on: boolean) => (on ? "collapse" : "expand"), node),
  ],
  [
    "collapseAll",
    act((on: boolean) => (on ? "collapseAll" : "expandAll"), none),
  ],
  [
    "collapseRoot",
    act((_n: BNode, on: boolean) => (on ? "collapseRoot" : "expandRoot"), node),
  ],
  ["toggleSelect", act(called("toggleSelect"), node)],
  ["clearSelection", act(called("clearSelection"), none)],
  ["insertText", act(called("insertText"), (s: Slot) => s.owner)],
  ["removeNode", act(called("removeNodes"), node)],
  ["removeNodes", act(called("removeNodes"), first)],
  ["replaceText", act(called("replaceText"), node)],
  ["pasteText", act(called("pasteText"), (n: BNode | null) => n)],
  ["pasteTexts", act(called("pasteTexts"), (n: BNode | null) => n)],
  ["replaceWithTexts", act(called("replaceWithTexts"), node)],
  ["moveNodes", act(called("moveNodes"), first)],
  ["moveNode", act(called("moveNodes"), node)],
  ["setComment", act(called("setComment"), node)],
  ["roots", { blockOnly: true }],
  ["focusedNode", { blockOnly: true }],
  ["selection", { blockOnly: true }],
  ["selectedBlocks", { blockOnly: true }],
];

/** what the wrapped calls need of the editor */
export interface WrappedCallsHost {
  ed: Pick<EditorInternals, "act">;
  isBlockMode(): boolean;
}

/**
 * Put the wrapped methods of `WRAPS` in the place of the editor's own. The API entry points that change something are logged as actions of
 * their own when called by a page or a test (inside a key or a mouse handler they are part of that action). Returns the methods that are for
 * block mode only as they were, without the check.
 */
export function wrapCalls(
  host: WrappedCallsHost
): Record<string, () => unknown> {
  const unguarded: Record<string, () => unknown> = {};
  for (const [key, w] of WRAPS) {
    const methods = host.ed as unknown as Record<
      string,
      (...a: unknown[]) => unknown
    >;
    const orig = methods[key];
    if (w.act) {
      const { action, target, detail } = w.act as unknown as {
        action: (...a: unknown[]) => string;
        target: (...a: unknown[]) => BNode | null;
        detail?: (...a: unknown[]) => Record<string, unknown> | undefined;
      };
      const bound = orig.bind(host.ed);
      methods[key] = (...a: unknown[]) =>
        host.ed.act(action(...a), target(...a), detail?.(...a), () =>
          bound(...a)
        );
    }
    if (w.blockOnly) {
      unguarded[key] = orig as () => unknown;
      methods[key] = () => {
        if (!host.isBlockMode())
          throw new Error(`${key}() is only available in block mode`);
        return orig();
      };
    }
  }
  return unguarded;
}
