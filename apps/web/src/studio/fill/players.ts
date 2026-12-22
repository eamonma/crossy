// What draws a trace reads it with these (contracts/autofill.ts, `TraceLog`). They are pure: a
// state, moved on a record at a time.
export {
  BuildCode,
  BuildTracePlayer,
  GaveUp,
  nextRecord,
  TraceCode,
  TracePlayer,
} from "@crossy/fill";
export type { BuildTraceOpen, TraceOpen } from "@crossy/fill";
