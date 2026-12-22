import { WidgetType } from "@codemirror/view";
import type { Decoration } from "@codemirror/view";
import { Renderer } from "./render";
import { BNode } from "../model/types";

/** the editor's counter this widget adds to */
interface Counters {
  widgetsBuilt: number;
}

/**
 * The widget of a drawn root: one replace decoration per root, whose DOM is the renderer's element for that root (the renderer owns and
 * patches the element; the widget only hands it to CodeMirror).
 */
export class RootWidget extends WidgetType {
  constructor(
    readonly node: BNode,
    readonly renderer: Renderer,
    private counters?: Counters
  ) {
    super();
  }
  eq(other: RootWidget): boolean {
    // (a block that an edit copied is the same block: it has the same id and the same element)
    return other.node.id === this.node.id;
  }
  toDOM(): HTMLElement {
    if (this.counters) this.counters.widgetsBuilt++;
    // (the node a widget holds can be an old copy of its block: an element that is to be made is made from the current one)
    const el = this.renderer.has(this.node)
      ? this.renderer.element(this.node)
      : this.renderer.element(this.renderer.live(this.node));
    this.renderer.watch?.(el);
    return el;
  }
  /** our element is already right (the renderer patched it); true only for OUR element */
  updateDOM(dom: HTMLElement): boolean {
    return (
      this.renderer.has(this.node) && this.renderer.element(this.node) === dom
    );
  }
  ignoreEvent(): boolean {
    return true;
  }
  /** what CodeMirror's height map holds for this root while it is not drawn: without it a root counts as one line of text, 5 to 6 times too low */
  get estimatedHeight(): number {
    return this.renderer.estimate ? this.renderer.estimate(this.node) : -1;
  }
  destroy(dom: HTMLElement): void {
    /* the renderer owns the element. CodeMirror builds the new widget of the same node (which takes the same element, and watches it) before it
       destroys the old one: the element is let go only if it is not in the page when the update is over */
    queueMicrotask(() => {
      if (!dom.isConnected) this.renderer.unwatch?.(dom);
    });
  }
}

/** the root that the decoration `d` draws */
export const widgetNode = (d: Decoration): BNode =>
  (d.spec.widget as RootWidget).node;
