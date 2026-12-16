/** @jest-environment jsdom */
// @ts-nocheck
// PORTED from packages/codemirror-blocks/spec/markText-test.ts: only the imports changed (to ../compat/*); see doc/experiments/cm6-direct-tree.md, ninth round.
// REPLACEMENT: class N: markText has no counterpart (no marks on text ranges in this editor)

import wescheme from "../compat/wescheme";

import { teardown, mountCMB } from "../compat/test-utils";
import { API } from "../compat/test-utils";

describe("The CodeMirrorBlocks Class", function () {
  describe("marks and mode switches,", function () {
    let cmb!: API;

    beforeEach(function () {
      ({ cmb } = mountCMB(wescheme));
      cmb.setValue("11\n12\n(+ 3 4 5)");
      cmb.setBlockMode(true);
    });
    afterEach(teardown);

    it("the selection survives too", function () {
      cmb.setBlockMode(false);
      cmb.setSelection({ line: 1, ch: 0 }, { line: 1, ch: 2 });
      cmb.setBlockMode(true);
      cmb.setBlockMode(false);
      expect(cmb.getSelection()).toBe("12");
    });
  });
});
