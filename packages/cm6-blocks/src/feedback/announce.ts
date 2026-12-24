import type { EditorState, Transaction } from "@codemirror/state";
import type { Messages } from "./messages";

/**
 * The editor's announcements: a live region beside the editor (the old editor's announcer: assertive, atomic). `words` turns a message
 * into the words said (the editor's phrasebook, in the editor's locale).
 */
export function createAnnouncer(
  parent: HTMLElement | ShadowRoot,
  words: (raw: string) => string
) {
  const said: string[] = [];
  const region = parent.ownerDocument.createElement("div");
  region.className = "blocks-announcer";
  region.setAttribute("aria-live", "assertive");
  region.setAttribute("aria-atomic", "true");
  parent.appendChild(region);
  let sayTimer: ReturnType<typeof setTimeout> | undefined;
  /** an announcement that waits, and goes if anything else is said or the focus moves first ("Use enter to edit" 1.25 s after a literal got focus) */
  let queued: ReturnType<typeof setTimeout> | undefined;
  const unqueue = (): void => {
    if (queued) clearTimeout(queued);
    queued = undefined;
  };
  function sayLater(text: string, ms: number): void {
    unqueue();
    queued = setTimeout(() => {
      queued = undefined;
      say(text);
    }, ms);
  }
  function say(raw: string): void {
    const text = words(raw);
    unqueue();
    said.push(text);
    if (said.length > 50) said.shift();
    region.textContent = "";
    if (sayTimer) clearTimeout(sayTimer);
    // (written a moment after it was cleared, as the old editor does, so that the same words twice are announced twice)
    sayTimer = setTimeout(() => {
      region.textContent = text;
    }, 50);
  }
  return {
    /** the last 50 things said, oldest first */
    said,
    say,
    sayLater,
    /** the language of what is said, for the screen reader's voice */
    setLang(code: string): void {
      region.lang = code;
    },
    /** drop the announcement that waits, if there is one */
    unqueue,
    destroy(): void {
      if (sayTimer) clearTimeout(sayTimer);
      unqueue();
      region.remove();
    },
  };
}

/** the words of an edit, as the old editor says them: "inserted x", "changed x", "deleted x" (one for each change, joined by "and") */
export function describeChange(
  t: Transaction,
  before: EditorState,
  msg: Messages
): string {
  const out: string[] = [];
  const short = (x: string): string => {
    const w = x.replace(/\s+/g, " ").replace(/^[,;\s]+|[,;\s]+$/g, "");
    return w.length > 40 ? w.slice(0, 39) + "..." : w;
  };
  t.changes.iterChanges((fa, ta, _fb, _tb, ins) => {
    const gone = before.doc.sliceString(fa, ta);
    const put = ins.toString();
    if (!short(put)) out.push(msg.deleted(short(gone)));
    else
      out.push(
        short(gone) ? msg.changed(short(put)) : msg.inserted(short(put))
      );
  });
  return out.slice(0, 3).join(msg.and);
}
