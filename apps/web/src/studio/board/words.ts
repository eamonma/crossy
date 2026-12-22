// The board's words, from the copy catalog (copy/studioGrid.yaml), and an entry's name, which solving
// already has.
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";

export const words = Copy.studioGrid;
export const entryName = Shared.solve.clueName;
