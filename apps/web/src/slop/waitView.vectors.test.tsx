// @vitest-environment happy-dom
// `waitScreen`'s cases, drawn (vectors/slop/wait.json, `screen`; design/slop/ARCHITECTURE.md section 8).
// The vectors pin what a screen draws; this holds the web to drawing each, with a word for every line and
// a press for everything a person may do.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitScreen } from "@crossy/protocol";
import type { SlopAskShown, WaitScreen } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { show, stubApi } from "../crews/crews.test-util";
import type { Screen } from "../crews/crews.test-util";
import { heard } from "./patterns";
import { sayLine } from "./say";
import { waiting } from "./slop.test-util";
import { WaitView } from "./WaitView";

interface Case {
  readonly name: string;
  readonly given: {
    readonly yours?: boolean;
    readonly gameId?: string;
    readonly ask: Partial<SlopAskShown>;
  };
  readonly then: Partial<WaitScreen>;
}
const { screen: cases } = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, "../../../../vectors/slop/wait.json"),
    "utf-8",
  ),
) as { screen: readonly Case[] };

const { wait: W } = Copy.slop;
/** What is pressed for each thing a person may do. Stopping is all there is once the pattern is done. */
const PRESS: Record<WaitScreen["may"][number], string | null> = {
  start: null,
  stop: W.stop,
  again: W.change,
  keepWords: Copy.slop.ask.show,
  showWords: Copy.slop.ask.show,
};

let page: Screen | null = null;
beforeEach(() => stubApi({}));
afterEach(async () => {
  await page?.close();
  page = null;
  vi.unstubAllGlobals();
});

describe("a waiting room, drawn from the vectors", () => {
  it("has every case", () => expect(cases).toHaveLength(21));

  it.each(cases)("$name", async ({ given, then }) => {
    const wait = waiting(given.ask, {
      host: given.yours === true ? "mara" : "ivo",
      gameId: given.gameId ?? null,
    });
    const may = then.may ?? [];
    page = await show(
      <WaitView
        wait={wait}
        you="mara"
        played={heard(null, wait.ask)}
        act={{ on: "panel", pose: "write" }}
        actions={
          then.open === undefined
            ? {
                pick: () => {},
                leave: () => {},
                change: () => {},
                stop: () => {},
                sameWords: () => {},
                keepWords: () => {},
                busy: false,
              }
            : null
        }
      />,
    );
    const { host } = page;
    const said = host.textContent ?? "";

    // The stage: a board once there is a pattern and never before.
    const board = host.querySelector("[data-testid=slop-pattern]");
    const bill = host.querySelector(".slop-bill")?.textContent?.trim();
    expect(board !== null).toBe(
      then.stage === "tries" || then.stage === "pattern",
    );
    if (then.stage === "words")
      expect(bill).toBe(given.ask.words!.replace(/'/g, "’"));
    if (then.stage === "note") expect(bill).toBe(Copy.slop.line.kept);
    if (then.stage === "asking")
      expect(bill).toBe(
        Copy.slop.line.asked({ name: given.yours === true ? "Mara" : "Ivo" }),
      );

    // The line. Over a pattern the line asks for a square, and what is being done stands at its end.
    expect(said).toContain(
      sayLine(then.line!, {
        wait,
        yours: given.yours ?? false,
        tryNumber: given.ask.tries?.[0]?.n ?? null,
      }),
    );
    // It is with the board, or with the words until there is one, and the reading comes to it first.
    const place = host.querySelector(".slop-stage .board-fit")!;
    expect(place.firstElementChild!.className).toBe("slop-line");
    expect(place.firstElementChild!.textContent).toBe(
      may.includes("start")
        ? W.pick
        : sayLine(then.line!, {
            wait,
            yours: given.yours ?? false,
            tryNumber: given.ask.tries?.[0]?.n ?? null,
          }),
    );
    expect(board?.hasAttribute("data-picks") ?? false).toBe(
      may.includes("start"),
    );

    // What can be pressed, and nothing that cannot.
    const settled = given.ask.mask != null;
    for (const [one, name] of Object.entries(PRESS)) {
      if (name === null) continue;
      const there =
        name === W.change
          ? may.includes("again") || (may.includes("stop") && !settled)
          : name === W.stop
            ? may.includes("stop")
            : may.includes("keepWords") || may.includes("showWords");
      const found =
        page.find(name) ??
        (host.querySelector("[role=switch]") !== null &&
        name === Copy.slop.ask.show
          ? host.querySelector<HTMLElement>("[role=switch]")!
          : undefined);
      expect(found !== undefined, one).toBe(there);
    }
    if (may.includes("keepWords") || may.includes("showWords"))
      expect(
        host.querySelector("[role=switch]")!.getAttribute("aria-checked"),
      ).toBe(String(may.includes("keepWords")));

    // This is the vectors' own reading, so the case above is about what the web drew.
    expect(waitScreen(wait.ask, wait.gameId, given.yours ?? false)).toEqual({
      open: null,
      ...then,
      may: expect.arrayContaining([...may]) as unknown,
    });
  });
});
