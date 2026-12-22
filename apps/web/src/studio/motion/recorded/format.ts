// A run kept in a file: what autofill sent, and when. The numbers are written seven bits at a time,
// low bits first, then as base64, so a run of thousands of steps is one short line.
import type {
  BuildResult,
  BuildTraceChunk,
  FillResult,
  TraceChunk,
} from "../../contracts";

export interface RecordedRun {
  /** The grid it was asked about, a string a row. For a build, an empty one. */
  readonly pattern: readonly string[];
  readonly themeEntries: readonly string[];
  /** When each chunk came, in milliseconds from the start. */
  readonly chunks: readonly {
    readonly at: number;
    readonly chunk: TraceChunk | BuildTraceChunk;
  }[];
  readonly result: FillResult | BuildResult;
}

interface PackedChunk {
  at: number;
  open?: unknown;
  records: string;
  words?: string;
  fill?: PackedChunk;
}
export interface PackedRun {
  pattern: string[];
  themeEntries: string[];
  chunks: PackedChunk[];
  result: unknown;
}

export function packNumbers(numbers: Int32Array): string {
  const bytes: number[] = [];
  for (const n of numbers) {
    // One is added so that -1, the only number below nought, is nought.
    let rest = n + 1;
    while (rest > 127) {
      bytes.push((rest & 127) | 128);
      rest >>>= 7;
    }
    bytes.push(rest);
  }
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

export function unpackNumbers(packed: string): Int32Array {
  const text = atob(packed);
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (let i = 0; i < text.length; i++) {
    const byte = text.charCodeAt(i);
    value |= (byte & 127) << shift;
    shift += 7;
    if (byte > 127) continue;
    out.push(value - 1);
    value = shift = 0;
  }
  return Int32Array.from(out);
}

const packChunk = (
  at: number,
  chunk: TraceChunk | BuildTraceChunk,
): PackedChunk => ({
  at,
  ...(chunk.open !== undefined && { open: chunk.open }),
  records: packNumbers(chunk.records),
  ...("words" in chunk && { words: chunk.words.join(" ") }),
  ...("fill" in chunk &&
    chunk.fill !== undefined && { fill: packChunk(at, chunk.fill) }),
});

function unpackChunk(packed: PackedChunk): TraceChunk | BuildTraceChunk {
  return {
    ...(packed.open !== undefined && { open: packed.open }),
    records: unpackNumbers(packed.records),
    ...(packed.words !== undefined && {
      words: packed.words === "" ? [] : packed.words.split(" "),
    }),
    ...(packed.fill !== undefined && { fill: unpackChunk(packed.fill) }),
  } as TraceChunk | BuildTraceChunk;
}

export const packRun = (run: RecordedRun): PackedRun => ({
  pattern: [...run.pattern],
  themeEntries: [...run.themeEntries],
  chunks: run.chunks.map(({ at, chunk }) => packChunk(at, chunk)),
  result: run.result,
});

export const unpackRun = (packed: PackedRun): RecordedRun => ({
  pattern: packed.pattern,
  themeEntries: packed.themeEntries,
  chunks: packed.chunks.map((c) => ({ at: c.at, chunk: unpackChunk(c) })),
  result: packed.result as RecordedRun["result"],
});
