/** @jest-environment jsdom */
import wescheme from "./compat/wescheme";
import { teardown, mountCMB, getMountedCMB } from "./compat/test-utils";
import { drag, getNodeLabeled } from "./compat/dnd";

afterEach(teardown);

describe("a drag let go outside the editor (the option onDropOutside)", () => {
  const outside = () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    return el;
  };
  const mountWith = (take: jest.Mock) => {
    const mounted = mountCMB(wescheme);
    (getMountedCMB()!.ed.options as { onDropOutside?: unknown }).onDropOutside =
      take;
    return mounted;
  };

  it("hands the page the source text of the dragged block, and leaves the block where it is", () => {
    const take = jest.fn();
    const { cmb } = mountWith(take);
    cmb.setValue(`(f x y)\n(g z)`);
    drag(getNodeLabeled(/a f expression /)).dropOnto(outside());
    expect(take).toHaveBeenCalledTimes(1);
    expect(take.mock.calls[0][0].text).toBe("(f x y)");
    expect(cmb.getValue()).toBe("(f x y)\n(g z)");
  });
  it("gives the text of a block inside another", () => {
    const take = jest.fn();
    const { cmb } = mountWith(take);
    cmb.setValue(`(f (g x) y)`);
    drag(getNodeLabeled(/a g expression /)).dropOnto(outside());
    expect(take.mock.calls[0][0].text).toBe("(g x)");
    expect(cmb.getValue()).toBe("(f (g x) y)");
  });
  it("is not called for a drop over the editor, or a cancelled drag", () => {
    const take = jest.fn();
    const { cmb } = mountWith(take);
    cmb.setValue(`(f x y)`);
    const dragging = drag(getNodeLabeled(/^x\b/));
    dragging.dragOver(outside());
    dragging.cancel();
    expect(take).not.toHaveBeenCalled();
  });
  it("does nothing without the option", () => {
    const { cmb } = mountCMB(wescheme);
    cmb.setValue(`(f x y)`);
    drag(getNodeLabeled(/^x\b/)).dropOnto(outside());
    expect(cmb.getValue()).toBe("(f x y)");
  });
});
