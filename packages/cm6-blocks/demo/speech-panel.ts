/*
 * The speech panel (demo only, `?showSpeech`): a list of what a screen reader is GIVEN, with or without one running: the name and state of
 * each element that gets the focus, and each text written into a live region (the editor's announcements). A screen reader words roles and
 * positions in its own way, and may drop or reorder some of this: the panel shows the page's side. It only listens.
 */
export function mountSpeechPanel(host: HTMLElement = document.body): void {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.className = "speech-panel";
  box.style.cssText =
    "position:fixed;left:8px;bottom:8px;z-index:99999;width:440px;max-height:40vh;overflow:auto;" +
    "font:12px/1.4 system-ui,sans-serif;background:rgba(20,20,20,.92);color:#eee;padding:6px 10px;border-radius:6px";
  const title = document.createElement("div");
  title.textContent = "speech: newest first (focus / announcement)";
  title.style.cssText = "opacity:.7;margin-bottom:4px";
  const list = document.createElement("div");
  box.append(title, list);
  host.append(box);

  const add = (kind: "focus" | "announcement", text: string): void => {
    const row = document.createElement("div");
    row.dataset.kind = kind;
    row.textContent = text;
    row.style.cssText = `border-top:1px solid #444;padding:2px 0;color:${kind === "focus" ? "#fff" : "#ffd479"}`;
    list.prepend(row);
    while (list.childElementCount > 40) list.lastElementChild!.remove();
  };

  const nameOf = (e: Element): string => {
    const by = e
      .getAttribute("aria-labelledby")
      ?.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    // (a field with no name of its own is said by what it holds)
    const field =
      e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement
        ? `text field: ${e.value}`
        : "";
    return (
      by ||
      e.getAttribute("aria-label") ||
      e.getAttribute("title") ||
      field ||
      (e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 200)
    );
  };
  const stateOf = (e: Element): string => {
    const a = (n: string): string | null => e.getAttribute(`aria-${n}`);
    return [
      a("expanded") && (a("expanded") === "true" ? "expanded" : "collapsed"),
      a("selected") === "true" && "selected",
      a("level") && `level ${a("level")}`,
      a("posinset") && `${a("posinset")} of ${a("setsize") ?? "?"}`,
    ]
      .filter(Boolean)
      .join(", ");
  };
  document.addEventListener(
    "focusin",
    (ev) => {
      const e = ev.target as Element;
      if (box.contains(e)) return;
      const state = stateOf(e);
      add("focus", nameOf(e) + (state ? `  [${state}]` : ""));
    },
    true
  );

  new MutationObserver((records) => {
    const regions = new Set<Element>();
    for (const r of records) {
      const at =
        r.target instanceof Element ? r.target : r.target.parentElement;
      const region = at?.closest(
        "[aria-live]:not([aria-live=off]), [role=alert], [role=status]"
      );
      if (region && !box.contains(region)) regions.add(region);
    }
    for (const region of regions) {
      const text = (region.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) add("announcement", text);
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
}
