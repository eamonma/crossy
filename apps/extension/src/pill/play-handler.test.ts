// The worker holds no user gesture and a content script cannot call
// permissions.request, so the play handler only ever checks the grant. The first
// test wires containsOrigins to a stubbed chrome whose request records calls,
// proving the pre-check branch answers without one (the settings.test.ts model).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Envelope } from "../envelope";
import { playIntentUrl } from "../settings";
import { handlePlayRequest } from "./play-handler";
import type { PlayDeps } from "./play-handler";

const ENVELOPE: Envelope = { format: "guardian", document: { some: "doc" } };

function deps(overrides: Partial<PlayDeps> = {}): PlayDeps {
  return {
    apiBaseUrl: "https://rest.crossy.party",
    containsOrigins: () => Promise.resolve(true),
    freshAccessToken: () => Promise.resolve({ ok: true, accessToken: "at" }),
    withPictures: (envelope) => Promise.resolve(envelope),
    mayAskFor: () => Promise.resolve(false),
    postPuzzle: () => Promise.resolve({ ok: true, puzzleId: "p_1" }),
    playUrl: playIntentUrl,
    openTab: () => Promise.resolve(),
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("handlePlayRequest", () => {
  it("answers no_permission from the contains pre-check alone; permissions.request is never called", async () => {
    const requestCalls: unknown[] = [];
    vi.stubGlobal("chrome", {
      permissions: {
        contains: () => Promise.resolve(false),
        request: (arg: unknown) => {
          requestCalls.push(arg);
          return Promise.resolve(true);
        },
      },
    });
    const reply = await handlePlayRequest(
      ENVELOPE,
      deps({
        containsOrigins: (origins) =>
          chrome.permissions.contains({ origins: [...origins] }),
        freshAccessToken: () => {
          throw new Error("must not reach auth without the grant");
        },
      }),
    );
    expect(reply).toEqual({ ok: false, reason: "no_permission" });
    expect(requestCalls).toEqual([]);
  });

  it("checks the API base's origin pattern, ports folded like every grant", async () => {
    let seen: readonly string[] = [];
    await handlePlayRequest(
      ENVELOPE,
      deps({
        apiBaseUrl: "http://localhost:3000",
        containsOrigins: (origins) => {
          seen = origins;
          return Promise.resolve(true);
        },
      }),
    );
    expect(seen).toEqual(["http://localhost/*"]);
  });

  it("sends what the puzzle's pictures could be added to, and reads none before it is signed in", async () => {
    const pictures = [{ place: "board", data: "AAAA" }] as const;
    const sent: Envelope[] = [];
    const withPictures = vi.fn((envelope: Envelope) =>
      Promise.resolve({ ...envelope, pictures }),
    );
    const postPuzzle: PlayDeps["postPuzzle"] = (_base, _token, envelope) => {
      sent.push(envelope);
      return Promise.resolve({ ok: true, puzzleId: "p_1" });
    };
    const signedOut = () =>
      Promise.resolve({ ok: false, reason: "signed_out" } as const);
    await handlePlayRequest(
      ENVELOPE,
      deps({ withPictures, postPuzzle, freshAccessToken: signedOut }),
    );
    expect(withPictures).not.toHaveBeenCalled();
    await handlePlayRequest(ENVELOPE, deps({ withPictures, postPuzzle }));
    expect(sent).toEqual([{ ...ENVELOPE, pictures }]);
  });

  describe("a picture on a host of its own", () => {
    const named: Envelope = {
      format: "nyt",
      document: {
        body: [{ overlays: { beforeStart: 1, afterSolve: 2 } }],
        assets: [
          { uri: "https://page.example/a" },
          { uri: "https://host.example/b" },
        ],
      },
    };
    const read = (...places: ("board" | "ending")[]) =>
      vi.fn((envelope: Envelope) =>
        Promise.resolve({
          ...envelope,
          pictures: places.map((place) => ({ place, data: "AAAA" })),
        }),
      );
    const post = () =>
      vi.fn<PlayDeps["postPuzzle"]>(() =>
        Promise.resolve({ ok: true, puzzleId: "p_1" }),
      );

    it("goes to the popup, which can ask for the host, and adds nothing yet", async () => {
      const [postPuzzle, mayAskFor] = [
        post(),
        vi.fn(() => Promise.resolve(true)),
      ];
      const reply = await handlePlayRequest(
        named,
        deps({ withPictures: read("board"), postPuzzle, mayAskFor }),
      );
      expect(reply).toEqual({ ok: false, reason: "no_permission" });
      // Only the one that could not be read is asked about.
      expect(mayAskFor.mock.calls).toEqual([[["https://host.example"]]]);
      expect(postPuzzle).not.toHaveBeenCalled();
    });

    it("goes on without the picture where there is nothing to ask for: the host is allowed, or was refused", async () => {
      const postPuzzle = post();
      const reply = await handlePlayRequest(
        named,
        deps({ withPictures: read("board"), postPuzzle }),
      );
      expect(reply).toEqual({ ok: true });
      expect(postPuzzle).toHaveBeenCalledOnce();
    });

    it("asks about nothing when every picture was read", async () => {
      const mayAskFor = vi.fn(() => Promise.resolve(true));
      const reply = await handlePlayRequest(
        named,
        deps({ withPictures: read("board", "ending"), mayAskFor }),
      );
      expect(reply).toEqual({ ok: true });
      expect(mayAskFor).not.toHaveBeenCalled();
    });
  });

  it("relays signed_out so the pill defers to the popup", async () => {
    const reply = await handlePlayRequest(
      ENVELOPE,
      deps({
        freshAccessToken: () =>
          Promise.resolve({ ok: false, reason: "signed_out" }),
      }),
    );
    expect(reply).toEqual({ ok: false, reason: "signed_out" });
  });

  it("maps a token refresh network failure to a retryable network reply", async () => {
    const reply = await handlePlayRequest(
      ENVELOPE,
      deps({
        freshAccessToken: () =>
          Promise.resolve({ ok: false, reason: "network" }),
      }),
    );
    expect(reply).toEqual({ ok: false, reason: "network" });
  });

  it("passes a named rejection on as its code alone; the pill owns the words (PROTOCOL.md section 12)", async () => {
    const reply = await handlePlayRequest(
      ENVELOPE,
      deps({
        postPuzzle: () =>
          Promise.resolve({ ok: false, code: "UNSOLVABLE_CELL" }),
      }),
    );
    expect(reply).toEqual({
      ok: false,
      reason: "rejected",
      code: "UNSOLVABLE_CELL",
    });
  });

  it("answers a retryable network reply when the POST throws", async () => {
    const reply = await handlePlayRequest(
      ENVELOPE,
      deps({
        postPuzzle: () => Promise.reject(new TypeError("fetch failed")),
      }),
    );
    expect(reply).toEqual({ ok: false, reason: "network" });
  });

  it("opens the play intent for the ingested puzzle, envelope crossed verbatim (D21)", async () => {
    const opened: string[] = [];
    let posted: Envelope | null = null;
    const reply = await handlePlayRequest(
      ENVELOPE,
      deps({
        postPuzzle: (_base, _token, envelope) => {
          posted = envelope;
          return Promise.resolve({ ok: true, puzzleId: "p_9" });
        },
        openTab: (url) => {
          opened.push(url);
          return Promise.resolve();
        },
      }),
    );
    expect(reply).toEqual({ ok: true });
    expect(opened).toEqual(["https://crossy.party/puzzles?play=p_9"]);
    expect(posted).toBe(ENVELOPE);
  });
});
