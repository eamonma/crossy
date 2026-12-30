// Plays a scenario of vectors/studio/desk against the two programs an app runs, as an app would: it
// carries their messages, keeps their timers and tells the time. The machine's own clock is never read,
// so a scenario comes out the same every time and in every JavaScript engine.
import type { StudioDocument } from "@crossy/protocol/studio";
import type {
  Ask,
  DeskOutside,
  DeskProgram,
  OpenOptions,
  Press,
} from "../host/desk";
import type { FillerOutside, FillerProgram } from "../host/fillerProgram";

export interface Programs {
  desk(outside: DeskOutside): DeskProgram;
  filler(outside: FillerOutside): FillerProgram;
}

export interface Given extends Partial<
  Omit<OpenOptions, "id" | "document" | "history">
> {
  /** Theme entries, written as a maker would. */
  readonly theme?: readonly string[];
  /** The whole word list, with scores. Left out: it never comes. */
  readonly words?: Readonly<Record<string, number>>;
}
export interface Step {
  readonly press?: Press;
  /** Press the button with this label beside what is said. */
  readonly way?: string;
  /** What a maker has written so far of a new theme entry, for `then` to read about. */
  readonly written?: string;
  /** Let the filler answer, and the timers run, until there is nothing more to come. */
  readonly wait?: true;
  readonly then?: Readonly<Record<string, unknown>>;
}
export interface Scenario {
  readonly name: string;
  readonly given: Given;
  readonly script: readonly Step[];
}

/** Between two presses: too long for them to be one step. */
const PRESS_MS = 2000;
/** A timer this long is for something that never came, and does not run. */
const LONG_MS = 1000;
const DAY = Date.parse("2026-12-30T12:00:00Z");

export async function playScenario(
  { given, script }: Scenario,
  document: StudioDocument,
  programs: Programs,
  /** What `then` says of what there is to read now. */
  check: (
    read: Readonly<Record<string, unknown>>,
    then: Readonly<Record<string, unknown>>,
    at: number,
  ) => void,
): Promise<void> {
  const { theme = [], words, ...options } = given;
  let ids = 0;
  let presses = 0;
  let ticks = 0;
  const toFiller: string[] = [];
  const toDesk: (() => void)[] = [];
  const later: (() => void)[] = [];
  /** A clock that goes on a little each time it is read. */
  const elapsed = (): number => (ticks += 1) / 100;
  const filler = programs.filler({
    send: (text) => toDesk.push(() => desk.hear("filler", text)),
    elapsed,
    later: (run) => later.push(run),
  });
  if (words !== undefined) filler.loadWords(JSON.stringify(words));
  const desk = programs.desk({
    tell(what, text) {
      if (what === "filler") toFiller.push(text);
      if (what === "after") {
        const { id, ms } = JSON.parse(text) as { id: number; ms: number };
        if (ms < LONG_MS) toDesk.push(() => desk.hear("time", String(id)));
      }
      if (what === "define")
        toDesk.push(() =>
          desk.hear(
            "definition",
            JSON.stringify({ letters: text, definition: null }),
          ),
        );
    },
    now: () => DAY + presses * PRESS_MS,
    elapsed,
    newId: () => `id-${++ids}`,
    newSeed: () => 1,
  });
  const read = (ask: Ask): Record<string, unknown> =>
    JSON.parse(desk.read(JSON.stringify(ask))) as Record<string, unknown>;

  async function settle(): Promise<void> {
    for (let quiet = 0; quiet < 3;) {
      // What has been promised is done before anything more is heard.
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
      const [message, answer, turn] = [
        toFiller.shift(),
        toDesk.shift(),
        later.shift(),
      ];
      if (message !== undefined) filler.hear(message);
      answer?.();
      turn?.();
      const isQuiet =
        message === undefined && answer === undefined && turn === undefined;
      quiet = isQuiet ? quiet + 1 : 0;
    }
  }
  function press(one: Press): unknown {
    presses += 1;
    return JSON.parse(desk.press(JSON.stringify(one)));
  }

  const opened = JSON.parse(
    desk.open(JSON.stringify({ ...options, id: "scenario", document })),
  ) as { ok: boolean };
  if (!opened.ok) throw new Error("the scenario's puzzle does not open");
  for (const answer of theme) press({ do: "addTheme", answer });
  await settle();
  let pressed: unknown = null;
  for (const [at, step] of script.entries()) {
    if (step.press !== undefined) pressed = press(step.press);
    if (step.way !== undefined) {
      const says = read({ parts: ["says"] })["says"] as readonly {
        readonly key: string;
        readonly way: string | null;
      }[];
      const said = says.find(({ way }) => way === step.way);
      if (said === undefined)
        throw new Error(`step ${at}: no ${step.way} beside what is said`);
      pressed = press({ do: "way", key: said.key });
    }
    if (step.wait === true) await settle();
    if (step.then === undefined) continue;
    const { commands } = step.then as { commands?: Record<string, unknown> };
    const now = read({
      ...(commands !== undefined && { commands: Object.keys(commands) }),
      ...(step.written !== undefined && { written: step.written }),
    });
    check(
      {
        ...now,
        pressed,
        document: JSON.parse(desk.document()),
        ...(commands !== undefined && {
          // A command that does not belong where the maker is reads as null.
          commands: Object.fromEntries(
            Object.keys(commands).map((id) => [
              id,
              (now["commands"] as readonly { id: string }[]).find(
                (row) => row.id === id,
              ) ?? null,
            ]),
          ),
        }),
      },
      step.then,
      at,
    );
  }
  desk.close();
}
