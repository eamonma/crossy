// An ending, a call at a time (design/slop/ARCHITECTURE.md section 2a): three ideas, the best one staged, and
// staged again by somebody who has seen stills of it. Nothing here can fail a puzzle: a step that gives nothing
// leaves what there was, and with nothing there is no ending.
import { spell } from "@crossy/definitions";
import { linePasses } from "@crossy/protocol";
import type { Show } from "@crossy/protocol/stage";
import { faultsOf, readShow } from "@crossy/stage";
import { callerFor } from "../caller";
import type { Caller } from "../caller";
import { Halt } from "../halt";
import type { ModelCall, StillsPort, Tools } from "../ports";
import { isObject, listOf, textOf } from "../reply";
import type { Reply } from "../reply";
import { againUser, DIRECT, IDEAS, ideasUser, stageUser } from "./prompts";
import type { EndingStep } from "../work";
import type { Subject } from "./subject";
import type { EndingWork, Idea } from "./work";

export interface EndingTools extends Pick<Tools, "model" | "clock" | "limits"> {
  readonly stills: StillsPort;
}

const IDEAS_KEPT = 3;
/** Fewer than this is a show that somebody broke off. */
const FEWEST_EVENTS = 4;

/** Whether the grid has these letters, each square used once. Spaces and points are no letters. */
function isInGrid(line: string, rows: readonly string[]): boolean {
  const left = [...rows.join("")];
  return [...spell(line)].every((letter) => {
    const at = left.indexOf(letter);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  });
}

/** The ideas that can be staged, as they were given. A line its letters spell is held to what a title is. */
export function readIdeas(
  reply: Reply,
  { rows, unsaid }: Pick<Subject, "rows" | "unsaid">,
): readonly Idea[] {
  return listOf(reply["payoffs"])
    .flatMap((one): Idea[] => {
      if (!isObject(one)) return [];
      const idea = {
        name: textOf(one["name"]),
        because: textOf(one["because"]),
        happens: textOf(one["happens"]),
        spells: textOf(one["spells"]),
      };
      const spells = idea.spells;
      const isSound =
        spells === "" ||
        (linePasses("title", spells, unsaid) && isInGrid(spells, rows));
      return idea.happens !== "" && isSound ? [idea] : [];
    })
    .slice(0, IDEAS_KEPT);
}

const isStaged = (show: Show | null): show is Show =>
  show !== null && show.events.length >= FEWEST_EVENTS;

const RUN: Readonly<
  Record<
    EndingStep,
    (
      subject: Subject,
      work: EndingWork,
      tools: { readonly call: Caller; readonly stills: StillsPort },
    ) => Promise<Partial<EndingWork>>
  >
> = {
  async ideas(subject, _, { call }) {
    const ideas = await call(
      {
        ...{ task: "ideas", model: "main", effort: "medium" },
        ...{ system: IDEAS, user: ideasUser(subject) },
      },
      (reply) =>
        listOf(reply["payoffs"]).length === 0
          ? null
          : readIdeas(reply, subject),
    );
    return ideas.length === 0
      ? { next: "done", missed: "noIdeaCanBeStaged" }
      : { next: "stage", ideas };
  },
  async stage(subject, { ideas }, { call }) {
    return {
      next: "again",
      ...(await direct(call, {
        task: "stage",
        user: stageUser(subject, ideas[0]!),
      })),
    };
  },
  async again(subject, { ideas, staged, show }, { call, stills }) {
    const picture = await stills.draw(show!, subject.rows);
    // Without a look at it there is nothing to put right.
    if (picture === null) return { next: "done", missed: "noStills" };
    const faults = faultsOf(staged, subject.rows);
    const again = await direct(call, {
      task: "again",
      user: againUser(subject, ideas[0]!, staged, faults),
      pictures: [picture],
    });
    return { next: "done", show: again.show };
  },
};

const direct = (
  call: Caller,
  asked: Pick<ModelCall, "task" | "user" | "pictures">,
): Promise<Pick<EndingWork, "staged"> & { readonly show: Show }> =>
  call(
    { ...asked, model: "main", effort: "medium", system: DIRECT },
    (reply) => {
      const show = readShow(reply);
      return isStaged(show) ? { staged: reply, show } : null;
    },
  );

/** Does the next step. Work that is done comes back as it was. */
export async function runEndingStep(
  subject: Subject,
  work: EndingWork,
  { stills, ...tools }: EndingTools,
): Promise<EndingWork> {
  const step = work.next;
  if (step === "done") return work;
  const from = tools.clock();
  const { call, records } = callerFor(step, tools, {
    usd: work.calls.reduce((sum, { usd }) => sum + usd, 0),
    ms: work.clock.reduce((sum, { ms }) => sum + ms, 0),
  });
  let got: Partial<EndingWork>;
  try {
    got = await RUN[step](subject, work, { call, stills });
  } catch (error) {
    if (!(error instanceof Halt)) throw error;
    // The first show stands when the second cannot be had.
    got = { next: "done", missed: error.because };
  }
  return {
    ...work,
    missed: null,
    ...got,
    calls: [...work.calls, ...records],
    clock: [...work.clock, { step, ms: Math.round(tools.clock() - from) }],
  };
}
