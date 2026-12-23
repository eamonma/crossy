// What draws a trace reads it with these (contracts/autofill.ts, `TraceLog`). They are pure: a
// state, moved on a record at a time.
export {
  BuildCode,
  BuildHistory,
  BuildTracePlayer,
  copyState,
  GaveUp,
  nextRecord,
  TraceCode,
  TraceHistory,
  TracePlayer,
} from "@crossy/fill";
export type {
  BuildState,
  BuildStep,
  BuildTraceOpen,
  Decision,
  Held,
  SlotHistory,
  TraceOpen,
  TraceState,
  TraceStep,
} from "@crossy/fill";
