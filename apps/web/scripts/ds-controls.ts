// What keeps a control in its component: no stylesheet rings one by hand, and none restyles a shared one.
import type { Declaration } from "postcss";
import { SYSTEM_DIR, type MetaEntry, type Report } from "./ds-findings";
import type { Target } from "./ds-selectors";

/** What to do in place of a ring written by hand, wherever it was written. */
export const RING_BY_HAND =
  "Every control has the focus ring already (components/ui/focus-ring.css). Take this out. If a parent cuts the ring, put it inside with the class focus-inset, or outline-offset: -2px in a stylesheet; a card round a hidden input takes the class focus-host.";
/** What to do in place of `outline: none`. */
export const RING_TAKEN_AWAY =
  "With no ring nobody at a keyboard can see where they are. Take this out. What only a script focuses, a panel or a heading with tabIndex={-1}, takes the class outline-none.";

export function focusRing(
  { prop, value }: Declaration,
  aimedAt: readonly Target[],
  report: Report,
): void {
  const none = /^(none|0)$/.test(value);
  if (prop === "outline" && none)
    report("focus-ring", `{ ${prop}: ${value} }`, RING_TAKEN_AWAY);
  const ring = /^outline(-color|-width|-style)?$|^box-shadow$/.test(prop);
  const focus = aimedAt.find((target) => target.focus !== null)?.focus;
  if (ring && !none && focus != null)
    report("focus-ring", `${focus} { ${prop} }`, RING_BY_HAND);
}

/** What a component owns of itself, as `shadcn/no-restyle` sorts it, and its height. Placing it is the
 * page's: margins, width, and where it stands in a grid or a row. */
const OWNED =
  /^(color$|background|border|fill$|stroke|padding|(row-|column-)?gap$|font|line-height|letter-spacing|text-(decoration|transform|indent|underline|shadow)|box-shadow|opacity|filter|backdrop-filter|transition|animation|(min-|max-)?height$|content$)/;
/** The raw elements that may as well be the part: a stylesheet cannot tell. */
const PART_OF_ELEMENT: Record<string, string> = {
  button: "button",
  input: "input",
};

export function sharedPart(
  { prop }: Declaration,
  aimedAt: readonly Target[],
  metas: readonly MetaEntry[],
  report: Report,
): void {
  if (!OWNED.test(prop)) return;
  for (const { part, element, shown, classes, focus } of aimedAt) {
    // An element with a class of its own is its own, and a ring is the focus ring's finding.
    if (part === null && classes.length > 0) continue;
    if (focus !== null && prop === "box-shadow") continue;
    const slot = part ?? PART_OF_ELEMENT[element ?? ""];
    const meta = slot === undefined ? undefined : partNamed(slot, metas);
    if (meta === undefined) continue;
    const { component } = meta.meta;
    const own =
      part === null ? ` A raw <${element}> gets a class of its own.` : "";
    report(
      "shared-part",
      `${shown} { ${prop} }`,
      `${shown} reaches into <${component}>, which owns its ${prop}. Use a size or a variant of <${component}> (${meta.file}), or add one there.${own}`,
    );
    return;
  }
}

/** The component a slot belongs to: dropdown-menu-item is of dropdown-menu. */
function partNamed(
  slot: string,
  metas: readonly MetaEntry[],
): MetaEntry | undefined {
  const words = slot.split("-");
  for (let n = words.length; n > 0; n--) {
    const file = `${SYSTEM_DIR}${words.slice(0, n).join("-")}.meta.ts`;
    const found = metas.find((entry) => entry.file === file);
    if (found !== undefined) return found;
  }
  return undefined;
}
