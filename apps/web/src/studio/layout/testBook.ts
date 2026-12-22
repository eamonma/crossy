// The panels as the layout tests know them, so a change to a real panel's size moves no test.
import type { PanelId } from "../contracts";
import { panelBook } from "./format";
import type { PanelFacts } from "./format";

const facts = (
  id: PanelId,
  side: "left" | "right",
  minSize: readonly [number, number],
  idealSize: "narrow" | "wide",
  more: Partial<PanelFacts> = {},
): PanelFacts => ({ id, side, minSize, idealSize, phone: "tab", ...more });
export const BOOK = panelBook([
  facts("grid", "right", [300, 300], "wide"),
  facts("fill", "right", [300, 240], "wide"),
  facts("todo", "left", [168, 160], "narrow"),
  facts("statistics", "right", [220, 180], "narrow", { was: ["figures"] }),
  facts("clues", "right", [360, 240], "wide"),
  facts("problems", "right", [260, 200], "narrow"),
  facts("wordList", "left", [184, 200], "narrow", { phone: "none" }),
  facts("themeEntries", "left", [280, 240], "wide"),
]);
