/** @jest-environment jsdom */
// The first half of the languages: see spec/fuzz.ts.
import { largePrograms } from "./fuzz";
import { LANGS } from "./steps";

const names = Object.keys(LANGS);
const half = Math.ceil(names.length / 2);
largePrograms(names.slice(0, half));
