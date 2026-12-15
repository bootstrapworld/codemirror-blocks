/*
 * The editor's two faces. The editor's own code (the interaction layer, the search) works on `raw`, whose methods take what they are given
 * as it is: that code keeps ids, not nodes, and under `detectStale` a node of an old state that it passes is refused, which is how a place
 * that kept a node is found. A page or a test calls the public copy: the same methods, each taking the current version of the nodes and
 * slots it is given (a caller may hold one across an edit, and every edit makes new copies of the blocks it changes).
 */
import { allowStale } from "../model/stale";
import type { BNode, Slot } from "../model/types";

/** `x` with every node and slot in it (in arrays and plain objects too) replaced by its version in the current state (`current`) */
const fresh = (x: unknown, current: (n: BNode) => BNode | null): unknown => {
  if (!x || typeof x !== "object") return x;
  if (Array.isArray(x)) {
    let any = false;
    const out = x.map((y) => {
      const z = fresh(y, current);
      if (z !== y) any = true;
      return z;
    });
    return any ? out : x;
  }
  const o = x as Record<string, unknown>;
  if (typeof o.id === "number" && Array.isArray(o.slots) && "kind" in o)
    return current(o as unknown as BNode) ?? x;
  if (
    typeof o.name === "string" &&
    Array.isArray(o.nodes) &&
    o.owner &&
    "kind" in o
  ) {
    const sl = o as unknown as Slot;
    const owner = current(sl.owner);
    return owner && owner !== sl.owner
      ? (owner.slots.find((q) => q.name === sl.name) ?? x)
      : x;
  }
  if (Object.getPrototypeOf(o) !== Object.prototype) return x;
  let out: Record<string, unknown> | null = null;
  for (const k of Object.keys(o)) {
    const z = fresh(o[k], current);
    if (z !== o[k]) (out ??= { ...o })[k] = z;
  }
  return out ?? x;
};

/**
 * The public copy of `raw`: each method takes the current version of the nodes and slots it is given; `destroy` is the same; the plain
 * properties and the `say` hook are forwarded, so that what a page sets (an announcer, a test's listener) is what the editor's own code
 * says through.
 */
export function publicCopy<T extends object>(
  raw: T,
  current: (n: BNode) => BNode | null
): T {
  const whole = {} as T;
  const own = raw as unknown as Record<PropertyKey, unknown>;
  for (const name of Reflect.ownKeys(raw)) {
    const desc = Object.getOwnPropertyDescriptor(
      raw,
      name
    ) as PropertyDescriptor;
    if ("value" in desc && typeof desc.value === "function" && name !== "say") {
      const f = desc.value as (...x: unknown[]) => unknown;
      Object.defineProperty(whole, name, {
        ...desc,
        value:
          name === "destroy"
            ? f
            : (...a: unknown[]) =>
                f.apply(
                  raw,
                  allowStale(() => a.map((x) => fresh(x, current)))
                ),
      });
    } else if ("value" in desc) {
      Object.defineProperty(whole, name, {
        get: () => own[name],
        set: (v) => {
          own[name] = v;
        },
        enumerable: desc.enumerable,
        configurable: true,
      });
    } else Object.defineProperty(whole, name, desc);
  }
  return whole;
}
