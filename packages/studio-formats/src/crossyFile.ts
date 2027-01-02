// Crossy's own file: the whole document, with everything that is the maker's alone. Its name is for people,
// and what is in it says what it is.
import type { StudioDocument } from "@crossy/protocol/studio";

/** The first thing in the file. The document has a schema version of its own. */
export const CROSSY_FILE = "crossy-studio-1";

export const writeCrossyFile = (document: StudioDocument): string =>
  JSON.stringify({ file: CROSSY_FILE, document });
