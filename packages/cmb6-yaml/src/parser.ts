import { parser } from "@lezer/yaml";

/** the published parser, which also tells numbers, booleans and null from other words (YAML 1.2's core schema) */
export const yamlParser = parser.configure({ dialect: "coreSchema" });
