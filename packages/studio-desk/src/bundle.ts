// What an app loads: the programs in one file, as `Studio.desk`, `Studio.filler`, `Studio.definitions` and
// `Studio.rules`. Built by `pnpm --filter @crossy/studio-desk bundle` and never committed.
export { createDeskProgram as desk } from "./host/desk";
export { createFillerProgram as filler } from "./host/fillerProgram";
export { createDefinitionsProgram as definitions } from "./host/definitionsProgram";
export { createRulesProgram as rules } from "./host/rulesProgram";
