// The services still being made. Each says so when asked and pretends nothing: no panel in use
// asks one yet.
import type { DefinitionSource, FillPort } from "./contracts";

const notReady = (): Promise<never> =>
  Promise.reject(new Error("autofill is not in this build"));

export const fillNotReady: FillPort = {
  ready: notReady,
  survey: notReady,
  // eslint-disable-next-line require-yield
  async *candidates() {
    await notReady();
  },
  // eslint-disable-next-line require-yield
  async *autofill() {
    await notReady();
  },
  // eslint-disable-next-line require-yield
  async *resume() {
    await notReady();
  },
  // eslint-disable-next-line require-yield
  async *suggestFixes() {
    await notReady();
  },
  // eslint-disable-next-line require-yield
  async *buildAround() {
    await notReady();
  },
  cancel: () => {},
};
export const definitionsNotReady: DefinitionSource = {
  lookup: () => Promise.resolve(null),
};
