// The clue field's page side: styled runs to elements and back, and the selection as character
// offsets. The field is a contenteditable, so a browser may leave any markup in it; reading keeps
// the text and the styles a clue can have, and drops everything else.
import { mergeRuns } from "@crossy/clues";
import type { TextPart, TextStyle } from "@crossy/clues";

const TAG: Record<TextStyle, string> = {
  b: "b",
  i: "i",
  sub: "sub",
  sup: "sup",
};
const STYLE: Readonly<Record<string, TextStyle>> = {
  B: "b",
  STRONG: "b",
  I: "i",
  EM: "i",
  CITE: "i",
  SUB: "sub",
  SUP: "sup",
};
const SKIP = new Set(["STYLE", "SCRIPT", "TITLE", "META"]);

export function writeRuns(field: HTMLElement, runs: readonly TextPart[]): void {
  const page = field.ownerDocument;
  field.replaceChildren(
    ...runs.map((run) =>
      (run.s ?? []).reduceRight<Node>((inner, style) => {
        const element = page.createElement(TAG[style]);
        element.append(inner);
        return element;
      }, page.createTextNode(run.t)),
    ),
  );
}

/** The styled text in an element. A line break is a space: a clue is one line of text. */
export function readRuns(root: Node): TextPart[] {
  const runs: TextPart[] = [];
  const walk = (node: Node, styles: readonly TextStyle[]): void => {
    if (node.nodeType === 3) {
      const t = (node.nodeValue ?? "").replace(/\s/g, " ");
      runs.push({ t, s: [...styles] });
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11)
      return;
    if (SKIP.has(node.nodeName)) return;
    if (node.nodeName === "BR") {
      // The lone <br> a browser leaves in an emptied field is not a space.
      if (node.nextSibling !== null) runs.push({ t: " " });
      return;
    }
    const style = STYLE[node.nodeName];
    const inner =
      style === undefined || styles.includes(style)
        ? styles
        : [...styles, style];
    node.childNodes.forEach((child) => walk(child, inner));
  };
  walk(root, []);
  return mergeRuns(runs);
}

export const textOfRuns = (runs: readonly TextPart[]): string =>
  runs.map((run) => run.t).join("");

/** The selection inside the field, as offsets into its text. Null when it is elsewhere. */
export function readSelection(
  field: HTMLElement,
): readonly [number, number] | null {
  const selection = field.ownerDocument.getSelection();
  if (selection === null || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!field.contains(range.commonAncestorContainer)) return null;
  const offset = (node: Node, at: number): number => {
    const before = field.ownerDocument.createRange();
    before.selectNodeContents(field);
    before.setEnd(node, at);
    return before.toString().length;
  };
  return [
    offset(range.startContainer, range.startOffset),
    offset(range.endContainer, range.endOffset),
  ];
}

export function writeSelection(
  field: HTMLElement,
  from: number,
  to: number,
): void {
  const texts: Text[] = [];
  const collect = (node: Node): void => {
    if (node.nodeType === 3) texts.push(node as Text);
    else node.childNodes.forEach(collect);
  };
  collect(field);
  const locate = (offset: number): readonly [Node, number] => {
    let left = offset;
    for (const text of texts) {
      if (left <= text.length) return [text, left];
      left -= text.length;
    }
    const last = texts.at(-1);
    return last === undefined ? [field, 0] : [last, last.length];
  };
  const range = field.ownerDocument.createRange();
  range.setStart(...(locate(from) as [Node, number]));
  range.setEnd(...(locate(to) as [Node, number]));
  const selection = field.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** What was pasted, as text. Italics are kept: a clue pasted from a document names its films the
 * way it did there. Everything else about the source's look is left behind. */
export function readPasted(html: string, plain: string): TextPart[] {
  if (html === "") return [{ t: plain.replace(/\s+/g, " ") }];
  const page = new DOMParser().parseFromString(html, "text/html");
  return mergeRuns(
    readRuns(page.body).map((run) => ({
      t: run.t.replace(/\s+/g, " "),
      s: (run.s ?? []).filter((style) => style === "i"),
    })),
  );
}
