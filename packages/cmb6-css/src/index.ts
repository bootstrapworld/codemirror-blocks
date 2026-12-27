// (only exports: a bundle that takes the rows and not the table, as that of Sass does, leaves out what is in the other modules)
export { css, cssParser, cssTable } from "./table";
export { cssEs } from "./spanish";
export { semicolonChanges } from "./css-semicolons";
// (what Sass has from CSS: nothing of this needs the parser)
export { styleRows, media } from "./rows";
export { semicolons, type SemicolonRules } from "./semicolons";
export { damaged, explainComment } from "./comments";
export { namedColors } from "./colors";
export { default as styleSheet } from "./css.css";
