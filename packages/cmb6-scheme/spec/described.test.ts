/** @jest-environment jsdom */
import { schemeTable, schemeEs } from "../src";
import { everyBlockHasASentence } from "../../cm6-blocks/spec/language-checks";

describe("scheme: sentences", () => {
  everyBlockHasASentence(schemeTable, schemeEs);
});
