// Where a panel would land, in words: for the label on the place and for a screen reader.
import { Copy } from "@crossy/copy/studio";
import type { PanelId } from "../contracts";
import type { DockTarget } from "./format";

const words = Copy.studio.move;

export function placeInWords(
  target: DockTarget,
  titleOf: (id: PanelId) => string,
): string {
  if (target.kind === "edge")
    return target.side === "left" ? words.farLeft : words.farRight;
  const panel = target.ref === "grid" ? words.theGrid : titleOf(target.ref);
  if (target.kind === "tab") return words.tabWith({ panel });
  if (target.kind === "row")
    return target.side === "above"
      ? words.above({ panel })
      : words.below({ panel });
  return target.side === "left"
    ? words.leftOf({ panel })
    : words.rightOf({ panel });
}
