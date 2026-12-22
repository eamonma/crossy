import buildEleven from "./buildEleven.json";
import buildFifteen from "./buildFifteen.json";
import fifteen from "./fifteen.json";
import { unpackRun } from "./format";
import type { PackedRun, RecordedRun } from "./format";
import small from "./small.json";
import twentyOne from "./twentyOne.json";

const RUNS = { small, fifteen, twentyOne, buildEleven, buildFifteen };
export type RunName = keyof typeof RUNS;

export const recordedRun = (name: RunName): RecordedRun =>
  unpackRun(RUNS[name] as unknown as PackedRun);
