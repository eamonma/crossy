// What an app loads: both programs in one file, as `Studio.desk` and `Studio.filler`. Built by
// `pnpm --filter @crossy/studio-desk bundle` and never committed.
export { createDeskProgram as desk } from "./host/desk";
export { createFillerProgram as filler } from "./host/fillerProgram";
