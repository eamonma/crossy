// What keeps a control in its component: no stylesheet rings one by hand, and none restyles a shared one.
import type { Declaration } from "postcss";
import { SYSTEM_DIR, type MetaEntry, type Report } from "./ds-findings";
import type { Target } from "./ds-selectors";

const RING_IN_A_COMPONENT =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

export function focusRing(
  { prop, value }: Declaration,
  aimedAt: readonly Target[],
  report: Report,
): void {
  const none = /^(none|0)$/.test(value);
  if (prop === "outline" && none)
    report(
      "focus-ring",
      `{ ${prop}: ${value} }`,
      `${prop}: ${value} takes the focus ring away. Only the element's own classes may, as they put it back: ${RING_IN_A_COMPONENT}.`,
    );
  const ring = /^outline(-color|-width|-style)?$|^box-shadow$/.test(prop);
  const focus = aimedAt.find((target) => target.focus !== null)?.focus;
  if (ring && !none && focus != null)
    report(
      "focus-ring",
      `${focus} { ${prop} }`,
      `A focus ring written by hand. No stylesheet has one to share yet, so give the element the classes every other control has: ${RING_IN_A_COMPONENT}.`,
    );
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
