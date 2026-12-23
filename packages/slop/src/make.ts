// The whole, a step at a time. Whoever runs it saves what each step gives back, and can start again from
// there (design/slop/ARCHITECTURE.md section 1).
import { callerFor } from "./caller";
import { Halt } from "./halt";
import type { Tools } from "./ports";
import { RUN } from "./steps";
import { NEW_WORK, ran, spent, STEPS } from "./work";
import type { Asked, Step, Work } from "./work";

const isStep = (next: Work["next"]): next is Step =>
  (STEPS as readonly string[]).includes(next);

/** Does the next step of `work`. Work that has ended comes back as it was. */
export async function runStep(
  asked: Asked,
  work: Work,
  tools: Tools,
): Promise<Work> {
  const step = work.next;
  if (!isStep(step)) return work;
  const from = tools.clock();
  const { call, records } = callerFor(step, tools, {
    usd: spent(work),
    ms: ran(work),
  });
  const done = async (): Promise<Partial<Work> | Halt> => {
    try {
      return await RUN[step](asked, work, { ...tools, call });
    } catch (error) {
      if (error instanceof Halt) return error;
      throw error;
    }
  };
  const got = await done();
  const next: Work = {
    ...work,
    ...(got instanceof Halt ? got.kept : got),
    calls: [...work.calls, ...records],
    clock: [...work.clock, { step, ms: Math.round(tools.clock() - from) }],
  };
  if (!(got instanceof Halt)) return next;
  // The model itself would not read the words: to the person who typed them that is a refusal.
  if (step === "words" && got.because === "modelRefused")
    return { ...next, next: "refused" };
  return {
    ...next,
    next: "failed",
    failure: { why: got.why, at: step, because: got.because },
  };
}

export async function make(
  asked: Asked,
  tools: Tools,
  {
    from = NEW_WORK,
    save,
  }: { from?: Work; save?: (work: Work) => void | Promise<void> } = {},
): Promise<Work> {
  let work = from;
  while (isStep(work.next)) {
    work = await runStep(asked, work, tools);
    await save?.(work);
  }
  return work;
}
