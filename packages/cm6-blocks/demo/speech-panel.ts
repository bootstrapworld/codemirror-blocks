/*
 * The speech panel (demo only): the latest thing a screen reader is GIVEN, with or without one running: the name and state of
 * the element that got the focus, or the text last written into a live region (the editor's announcements). A screen reader words roles and
 * positions in its own way, and may drop or reorder some of this: the panel shows the page's side. It only listens, and fades away 10 s after the latest thing.
 */
export function mountSpeechPanel(host: HTMLElement = document.body): void {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.className = "speech-panel";
  box.style.cssText =
    "position:fixed;left:8px;bottom:8px;z-index:99999;pointer-events:none;width:440px;max-width:calc(100vw - 36px);max-height:40vh;overflow:auto;white-space:pre-wrap;" +
    "font:12px/1.4 system-ui,sans-serif;background:rgba(20,20,20,.92);color:#eee;padding:6px 10px;border-radius:6px";
  const title = document.createElement("div");
  title.textContent = "speech";
  title.style.cssText = "opacity:.7;margin-bottom:4px";
  const said = document.createElement("div");
  box.append(title, said);
  host.append(box);
  // (out of the way until there is something to show, and again 10 s after the latest thing)
  box.style.opacity = "0";
  box.style.visibility = "hidden";
  box.style.transition = "opacity 0.6s, visibility 0s 0.6s";
  let timer = 0;
  const appear = (): void => {
    clearTimeout(timer);
    box.style.transition = "none";
    box.style.opacity = "1";
    box.style.visibility = "visible";
    timer = window.setTimeout(() => {
      box.style.transition = "opacity 0.6s, visibility 0s 0.6s";
      box.style.opacity = "0";
      box.style.visibility = "hidden";
    }, 10000);
  };

  /** white: the focused element; yellow: an announcement */
  const show = (kind: "focus" | "announcement", text: string): void => {
    said.dataset.kind = kind;
    said.textContent = text;
    said.style.color = kind === "focus" ? "#fff" : "#ffd479";
    appear();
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
      show("focus", nameOf(e) + (state ? `  [${state}]` : ""));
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
      if (text) show("announcement", text);
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
  });
}
