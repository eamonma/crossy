// The commands' words, from the copy catalog (copy/studioControls.yaml), and an entry's name, which
// solving already has.
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import type { EntryView } from "../contracts";

export const words = Copy.studioControls;
/** The words the frame's own commands use. */
export const frame = Copy.studio.actions;
/** "51 Across". */
export const entryName = ({
  number,
  dir,
}: Pick<EntryView, "number" | "dir">): string =>
  Shared.solve.clueName({ number, direction: dir });
