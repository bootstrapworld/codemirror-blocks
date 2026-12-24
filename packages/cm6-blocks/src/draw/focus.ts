/*
 * Where the focus is, and what is under a point, for an editor that may be in a shadow root. The document answers with the root's host for
 * everything in the root (`activeElement`, `elementFromPoint`), so the editor's code asks here and never there.
 */

/**
 * The element that has the focus, as it is seen from the tree `near` is in (the page, or a shadow root, open or closed): an element of that
 * tree, or else what the page says, which is its body when nothing has the focus. In the plain page this is `document.activeElement`.
 */
export function focusedElement(near: Element): Element | null {
  // (an element that is in no page has a root without an `activeElement`)
  const root = near.getRootNode() as Partial<DocumentOrShadowRoot>;
  return root.activeElement ?? near.ownerDocument.activeElement;
}

/** the same, but an element inside another shadow root is found there, where `focusedElement` stops at that root's host (an open root: a closed one shows nothing) */
export function innermostFocused(near: Element): Element | null {
  let a = focusedElement(near);
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
  return a;
}

/**
 * The trees `el` is in: its own (the page, or a shadow root), and those of the hosts around it, out to the page. To hear what happens around
 * `el`, listen in all of them: an event names a host for anything inside its root (so one that names a host of `el` is for the tree further
 * in to judge), and a move of the focus is heard only in the trees it crosses.
 */
export function treesOf(el: Element): { trees: Set<Node>; hosts: Element[] } {
  const trees = new Set<Node>();
  const hosts: Element[] = [];
  let at: Element | undefined = el;
  while (at) {
    const root = at.getRootNode();
    trees.add(root);
    at = (root as Partial<ShadowRoot>).host;
    if (at) hosts.push(at);
  }
  trees.add(el.ownerDocument);
  return { trees, hosts };
}

/**
 * The topmost element at a point of the window, as it is seen from the tree `near` is in: an element of that tree or of one around it (one
 * of the page that lies over the editor, or beside it). In the plain page this is `document.elementFromPoint`.
 */
export function elementAt(near: Element, x: number, y: number): Element | null {
  const { hosts } = treesOf(near);
  let el = near.ownerDocument.elementFromPoint(x, y);
  // (from the page inwards, one root at a time: a root asked about a point outside it answers differently in each browser)
  for (let i = hosts.length - 1; i >= 0 && el === hosts[i]; i--) {
    const root = (i > 0 ? hosts[i - 1] : near).getRootNode() as ShadowRoot;
    const inside = root.elementFromPoint(x, y);
    if (inside?.getRootNode() !== root) break; // (it is on the host, beside what is in it)
    el = inside;
  }
  return el;
}
