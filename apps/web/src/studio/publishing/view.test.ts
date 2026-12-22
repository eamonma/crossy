import { describe, expect, it } from "vitest";
import type { Problem, PublishedEdition, PublishingState } from "../contracts";
import { viewOf } from "./view";
import type { Now } from "./view";

const STATE: PublishingState = {
  editions: [],
  publishing: null,
  withdrawing: false,
  room: { step: "none" },
  print: null,
  stop: null,
  trouble: null,
};
const EDITION: PublishedEdition = {
  number: 1,
  puzzleId: "z",
  revision: 3,
  publishedAt: 0,
  withdrawnAt: null,
};
const LIVE: PublishingState = { ...STATE, editions: [EDITION], print: "a" };
const errors: Problem[] = [{ code: "TITLE_MISSING" }];
const NOW: Now = { errors: [], print: "a", hurdle: null };
const NO_ACCOUNT = { ...NOW, hurdle: "signedOut" } as const;

describe("what Publish shows", () => {
  it("asks for the errors first, then for an account, then for one press", () => {
    const some = { ...NOW, errors, print: null };
    expect(viewOf(STATE, some)).toEqual({ stage: "notReady", errors });
    expect(viewOf(STATE, { ...some, hurdle: "signedOut" }).stage).toBe(
      "notReady",
    );
    expect(viewOf(STATE, NO_ACCOUNT)).toEqual({
      stage: "cannot",
      hurdle: "signedOut",
    });
    expect(viewOf(STATE, NOW)).toEqual({ stage: "ready" });
  });

  it("does not offer a first press before it knows whether there was one", () => {
    const unknown = { ...STATE, editions: null };
    expect(viewOf(unknown, NOW)).toEqual({ stage: "unknown" });
    // Nobody can have published what is in no account.
    expect(viewOf(unknown, NO_ACCOUNT).stage).toBe("cannot");
    // Offline, nothing is known and nothing can be done.
    expect(viewOf(unknown, { ...NOW, hurdle: "offline" }).stage).toBe("cannot");
  });

  it("says published until something people would see has changed", () => {
    expect(viewOf(LIVE, NOW)).toEqual({
      stage: "published",
      edition: EDITION,
    });
    expect(viewOf(LIVE, { ...NOW, print: "b" })).toEqual({
      stage: "changed",
      edition: EDITION,
      errors: [],
    });
    expect(viewOf(LIVE, { errors, print: null, hurdle: null })).toEqual({
      stage: "changed",
      edition: EDITION,
      errors,
    });
    // Not known yet: it claims no change.
    expect(viewOf({ ...LIVE, print: null }, NOW).stage).toBe("published");
  });

  it("a withdrawn puzzle can be published again, once it is ready", () => {
    const gone = {
      ...STATE,
      editions: [
        { ...EDITION, withdrawnAt: 9 },
        { ...EDITION, number: 0 },
      ],
    };
    expect(viewOf(gone, NOW)).toMatchObject({ stage: "withdrawn", errors: [] });
    expect(viewOf(gone, { ...NOW, errors })).toMatchObject({
      stage: "withdrawn",
      errors,
    });
  });

  it("a press under way comes before anything else", () => {
    expect(viewOf({ ...LIVE, publishing: "saving" }, NOW)).toEqual({
      stage: "busy",
      step: "saving",
    });
    expect(viewOf({ ...STATE, publishing: "sent" }, NO_ACCOUNT)).toEqual({
      stage: "busy",
      step: "sent",
    });
  });
});
