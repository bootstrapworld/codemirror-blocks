/** @jest-environment jsdom */
import { weschemeTable, weschemeEs } from "../src";
import { everyBlockHasASentence } from "../../cm6-blocks/spec/language-checks";

describe("wescheme: sentences", () => {
  everyBlockHasASentence(weschemeTable, weschemeEs);
});
