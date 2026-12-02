/*
 * The key probe (demo only, `?probe`): a small panel that lists the last keydown events the PAGE receives, as the browser delivers them:
 * `key`, `code`, `keyCode`, the modifiers, and whether anything handled the event (`defaultPrevented` once the event has been dispatched).
 * A key that never shows up here is taken by the system or the browser before the page sees it; a key that shows up with `handled: no`
 * reached the page but nothing in the editor answered it. The probe listens in the capture phase and changes nothing.
 */
export function mountKeyProbe(host: HTMLElement = document.body): () => void {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText =
    "position:fixed;right:8px;bottom:8px;z-index:99999;width:360px;max-height:40vh;overflow:auto;" +
    "font:11px/1.35 ui-monospace,monospace;background:rgba(20,20,20,.9);color:#eee;padding:6px 8px;border-radius:6px;pointer-events:none";
  const title = document.createElement("div");
  title.textContent = "key probe: key | code | keyCode | mods | handled";
  title.style.cssText = "opacity:.7;margin-bottom:4px";
  const list = document.createElement("div");
  box.append(title, list);
  host.append(box);
  const rows: HTMLElement[] = [];
  const onKey = (e: KeyboardEvent): void => {
    const mods =
      [
        e.ctrlKey ? "Ctrl" : "",
        e.altKey ? "Alt" : "",
        e.shiftKey ? "Shift" : "",
        e.metaKey ? "Cmd" : "",
      ]
        .filter(Boolean)
        .join("+") || "-";
    const row = document.createElement("div");
    const show = (handled: string): void => {
      row.textContent = `${JSON.stringify(e.key)} | ${e.code} | ${e.keyCode} | ${mods} | ${handled}`;
    };
    show("…");
    // (a bare modifier press is shown too, dimmed: it proves the page sees the modifier)
    if (["Shift", "Control", "Alt", "Meta"].includes(e.key))
      row.style.opacity = ".5";
    list.prepend(row);
    rows.unshift(row);
    while (rows.length > 12) rows.pop()?.remove();
    // (after the editor's handlers ran: the event has been dispatched by then)
    setTimeout(() => show(e.defaultPrevented ? "yes" : "no"), 0);
  };
  document.addEventListener("keydown", onKey, true);
  return () => {
    document.removeEventListener("keydown", onKey, true);
    box.remove();
  };
}
