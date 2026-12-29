/*
 * The help dialog (Shift-Ctrl-/): the keys of `keys.ts` in a table, in a modal box next to the editor. Escape or the button
 * closes it and the focus goes back to where it was. The old editor's dialog is the same list ("Keyboard Shortcuts").
 */
import type { UiWords } from "../feedback/messages";
import { DEFAULT_KEYS, KEYS, writeKey } from "../input/keys";
import { modalOpen, trapTab } from "./modal";

export interface Help {
  close(): void;
}

export function openHelp(
  host: HTMLElement,
  mac: boolean,
  done: () => void,
  { t: say, lang }: UiWords
): Help {
  const doc = host.ownerDocument;
  const box = doc.createElement("div");
  box.className = "blocks-help";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", say("Keyboard Shortcuts"));
  if (lang) box.lang = lang;
  box.tabIndex = -1;
  const h = doc.createElement("h2");
  h.tabIndex = -1;
  h.textContent = say("Keyboard Shortcuts");
  box.appendChild(h);
  const table = doc.createElement("table");
  table.className = "shortcuts";
  const body = doc.createElement("tbody");
  for (const k of KEYS) {
    if (!k.keys.length) continue; // (only in the shared table below)
    const tr = doc.createElement("tr");
    const what = doc.createElement("td");
    what.textContent = say(k.description);
    const keys = doc.createElement("td");
    for (const key of k.keys) {
      const kbd = doc.createElement("kbd");
      kbd.textContent = writeKey(key, mac);
      if (keys.firstChild) keys.append(" "); // (else two keys are read as one word)
      keys.appendChild(kbd);
    }
    tr.append(what, keys);
    body.appendChild(tr);
  }
  table.appendChild(body);
  box.appendChild(table);
  // the keys both modes share (one table of defaults, listed once), then the keys of structured mode alone
  const section = (
    title: string,
    cls: string,
    rows: { description: string; mac: string; other: string }[]
  ): void => {
    const h3 = doc.createElement("h3");
    h3.textContent = say(title);
    const t = doc.createElement("table");
    t.className = "shortcuts " + cls;
    const tb = doc.createElement("tbody");
    for (const k of rows) {
      const tr = doc.createElement("tr");
      const what = doc.createElement("td");
      what.textContent = say(k.description);
      const keys = doc.createElement("td");
      const kbd = doc.createElement("kbd");
      kbd.textContent = (mac ? k.mac : k.other).replace(/Arrow/g, "");
      keys.appendChild(kbd);
      tr.append(what, keys);
      tb.appendChild(tr);
    }
    t.appendChild(tb);
    box.append(h3, t);
  };
  section("Block and structured mode", "shared-shortcuts", DEFAULT_KEYS);
  const close = doc.createElement("button");
  close.textContent = say("Close");
  close.className = "closeDialog";
  box.appendChild(close);
  let open = true;
  let release = (): void => {};
  const finish = (): void => {
    if (!open) return;
    open = false;
    release(); // (the page is shown again before the focus goes back to it)
    box.remove();
    done();
  };
  close.addEventListener("click", finish);
  box.addEventListener("keydown", (e) => {
    e.stopPropagation();
    trapTab(box, e);
    if (e.key === "Escape") {
      e.preventDefault();
      finish();
    }
  });
  host.appendChild(box);
  release = modalOpen(box, finish);
  // (not the button: it is below all the keys, and the list would open at its end)
  h.focus();
  return { close: finish };
}
