/** the range of the first occurrence of `src` in the editor's text */
export function find(ed: any, src: string): { from: number; to: number } {
  const t: string = ed.view.state.doc.toString();
  const from = t.indexOf(src);
  if (from < 0) throw new Error("no " + JSON.stringify(src));
  return { from, to: from + src.length };
}
