// A filler that knows one run and plays it back at the pace it ran, whatever it is asked.
import type {
  BuildProgress,
  BuildResult,
  FillPort,
  FillProgress,
  FillResult,
} from "../../contracts";
import type { RecordedRun } from "../recorded/format";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function* playBack<P>(
  run: RecordedRun,
  requestId: string,
  slower: number,
  cancelled: () => boolean,
): AsyncGenerator<P> {
  let from = 0;
  for (const [i, { at, chunk }] of run.chunks.entries()) {
    if (at > from) await wait((at - from) * slower);
    from = at;
    if (cancelled()) {
      yield {
        ...run.result,
        requestId,
        ending: "stopped",
        ...("squares" in run.result && { squares: [], filled: 0 }),
        ...("pattern" in run.result && { pattern: null, places: null }),
      } as P;
      return;
    }
    const last = i === run.chunks.length - 1;
    yield (
      last
        ? { ...run.result, requestId, trace: chunk }
        : {
            type: "progress",
            requestId,
            filled: 0,
            entries: 0,
            trying: [],
            hardest: [],
            arrangements: 0,
            patterns: 0,
            ms: at,
            trace: chunk,
          }
    ) as P;
  }
}

export function recordedPort(
  run: RecordedRun,
  slower: number,
  /** Answers everything but a search. */
  rest: FillPort,
): FillPort {
  const stopped = new Set<string>();
  const play = <P>(id: string) =>
    playBack<P>(run, id, slower, () => stopped.has(id));
  return {
    ...rest,
    autofill: ({ requestId }) => play<FillProgress | FillResult>(requestId),
    buildAround: ({ requestId }) =>
      play<BuildProgress | BuildResult>(requestId),
    cancel: (id) => void stopped.add(id),
  };
}
