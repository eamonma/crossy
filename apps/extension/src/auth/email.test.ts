// The email attempt: opened by the worker, waiting on one tab, finished by one accepted code. The
// clock, the tabs and the storage are fakes; a torn-down worker is a second EmailSignIn over the
// same storage.
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@crossy/waits";
import { EmailSignIn } from "./email";
import type { EmailSignInDeps } from "./email";
import { EMAIL_PAGE_URL } from "../settings";
import type { StorageAreaLike } from "./store";
import { SESSION_KEY } from "./store";

const EMAIL = "ada@example.com";
const CODE = "12345678";
const TAB = 7;
const HOUR_MS = 60 * 60 * 1000;
const TOKENS = {
  access_token: "access-secret",
  refresh_token: "refresh-secret",
  expires_in: 3600,
  user: { id: "u1", email: EMAIL },
};

function memoryArea() {
  const kept: Record<string, unknown> = {};
  const area: StorageAreaLike = {
    get: async (key) => (key in kept ? { [key]: kept[key] } : {}),
    set: async (items) => void Object.assign(kept, items),
    remove: async (key) => void delete kept[key],
  };
  return { kept, area };
}

function rig(answers: (Response | Error)[] = []) {
  const session = memoryArea();
  const local = memoryArea();
  const clock = { ms: 1_750_000_000_000 };
  const fetchFn = vi.fn<typeof fetch>(async () => {
    const next = answers.shift() ?? Response.json(TOKENS);
    if (next instanceof Error) throw next;
    return next;
  });
  const deps = {
    attempts: session.area,
    sessions: local.area,
    target: async () => ({
      authBaseUrl: "https://auth.test",
      publishableKey: "pk",
    }),
    openTab: vi.fn(async () => TAB as number | undefined),
    showTab: vi.fn(async () => true),
    nowMs: () => clock.ms,
    fetchFn,
    onSignedIn: vi.fn(),
  } satisfies EmailSignInDeps;
  return {
    deps,
    session,
    local,
    clock,
    fetchFn,
    worker: new EmailSignIn(deps),
  };
}

const from = (over: Partial<chrome.runtime.MessageSender> = {}) =>
  ({
    tab: { id: TAB } as chrome.tabs.Tab,
    frameId: 0,
    url: EMAIL_PAGE_URL,
    ...over,
  }) as chrome.runtime.MessageSender;

const refused = (status = 403) =>
  Response.json({ error_code: "otp_expired" }, { status });

describe("the email attempt", () => {
  it("opens the hosted page and signs in with the code that tab hands over", async () => {
    const { worker, deps, local, fetchFn } = rig();
    expect(await worker.start()).toEqual({ ok: true });
    expect(deps.openTab).toHaveBeenCalledExactlyOnceWith(EMAIL_PAGE_URL);
    expect(await worker.awaits(from())).toBe(true);
    expect(await worker.deliver(from(), EMAIL, CODE)).toBe("ok");
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("https://auth.test/auth/v1/verify");
    expect(JSON.parse(String(init?.body))).toEqual({
      type: "email",
      email: EMAIL,
      token: CODE,
    });
    expect(local.kept[SESSION_KEY]).toMatchObject({
      accessToken: "access-secret",
      userId: "u1",
    });
    expect(deps.onSignedIn).toHaveBeenCalledOnce();
  });

  it.each([
    ["another tab", { tab: { id: 8 } as chrome.tabs.Tab }],
    ["no tab", { tab: undefined }],
    ["a frame", { frameId: 3 }],
    ["another page of the site", { url: "https://crossy.party/puzzles" }],
    ["another site", { url: "https://evil.test/auth/ext/email" }],
    ["an unknown address", { url: undefined }],
  ])("refuses a delivery from %s, and stays waiting", async (_, over) => {
    const { worker, fetchFn, local } = rig();
    await worker.start();
    const stranger = from(over as Partial<chrome.runtime.MessageSender>);
    expect(await worker.awaits(stranger)).toBe(false);
    expect(await worker.deliver(stranger, EMAIL, CODE)).toBe("ended");
    expect(fetchFn).not.toHaveBeenCalled();
    expect(local.kept).toEqual({});
    expect(await worker.awaits(from())).toBe(true);
  });

  it("refuses a delivery with nothing waiting", async () => {
    const { worker, fetchFn } = rig();
    expect(await worker.deliver(from(), EMAIL, CODE)).toBe("ended");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refuses a second delivery, after the first or during it", async () => {
    const { worker, fetchFn } = rig();
    await worker.start();
    const both = await Promise.all([
      worker.deliver(from(), EMAIL, CODE),
      worker.deliver(from(), EMAIL, CODE),
    ]);
    expect(both).toEqual(["ok", "ended"]);
    expect(await worker.deliver(from(), EMAIL, CODE)).toBe("ended");
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it("lets a wrong or expired code be tried again without starting over", async () => {
    const { worker, local } = rig([refused(), refused()]);
    await worker.start();
    expect(await worker.deliver(from(), EMAIL, "11111111")).toBe("rejected");
    expect(await worker.deliver(from(), EMAIL, "22222222")).toBe("rejected");
    expect(local.kept).toEqual({});
    expect(await worker.deliver(from(), EMAIL, CODE)).toBe("ok");
  });

  it.each([
    ["no answer", new TypeError("offline"), "network"],
    ["a server error", refused(503), "network"],
    ["a throttle", refused(429), "rate_limited"],
    ["a session of the wrong shape", Response.json({}), "rejected"],
  ])("answers %s and keeps waiting", async (_, answer, result) => {
    const { worker } = rig([answer]);
    await worker.start();
    expect(await worker.deliver(from(), EMAIL, CODE)).toBe(result);
    expect(await worker.awaits(from())).toBe(true);
  });

  it.each([
    [EMAIL, "1234"],
    [EMAIL, "12345678x"],
    [EMAIL, 12345678],
    ["", CODE],
    [`${"a".repeat(400)}@b.co`, CODE],
    [undefined, CODE],
  ])(
    "sends nothing for a malformed hand-over (%j, %j)",
    async (email, code) => {
      const { worker, fetchFn } = rig();
      await worker.start();
      expect(await worker.deliver(from(), email, code)).toBe("rejected");
      expect(fetchFn).not.toHaveBeenCalled();
    },
  );

  it("survives the worker being torn down while the person reads their mail", async () => {
    const { worker, deps } = rig();
    await worker.start();
    const restarted = new EmailSignIn(deps);
    expect(await restarted.awaits(from())).toBe(true);
    expect(await restarted.deliver(from(), EMAIL, CODE)).toBe("ok");
    expect(await new EmailSignIn(deps).awaits(from())).toBe(false);
  });

  it("keeps the tab and the time while it waits, never the address or the code", async () => {
    const { worker, session } = rig([refused()]);
    await worker.start();
    await worker.deliver(from(), EMAIL, CODE);
    expect(Object.values(session.kept)).toEqual([
      { tabId: TAB, startedAtMs: 1_750_000_000_000 },
    ]);
  });

  it("stops waiting after an hour, when the tab closes, and when another sign-in starts", async () => {
    const late = rig();
    await late.worker.start();
    late.clock.ms += HOUR_MS + 1;
    expect(await late.worker.waiting()).toBe(false);
    expect(await late.worker.deliver(from(), EMAIL, CODE)).toBe("ended");

    const closed = rig();
    await closed.worker.start();
    await closed.worker.tabClosed(99);
    expect(await closed.worker.waiting()).toBe(true);
    await closed.worker.tabClosed(TAB);
    expect(await closed.worker.waiting()).toBe(false);

    const replaced = rig();
    await replaced.worker.start();
    await replaced.worker.cancel();
    expect(await replaced.worker.waiting()).toBe(false);
  });

  it("drops, and revokes, a session that arrives after another sign-in took over", async () => {
    const { worker, local, fetchFn, deps } = rig();
    await worker.start();
    fetchFn.mockImplementationOnce(async () => {
      await worker.cancel();
      return Response.json(TOKENS);
    });
    expect(await worker.deliver(from(), EMAIL, CODE)).toBe("ended");
    expect(local.kept).toEqual({});
    expect(fetchFn.mock.lastCall?.[0]).toContain("/logout?scope=local");
    expect(deps.onSignedIn).not.toHaveBeenCalled();
  });

  it("brings back the tab that is waiting when asked again, and opens another if it is gone", async () => {
    const { worker, deps } = rig();
    await worker.start();
    await worker.start();
    expect(deps.openTab).toHaveBeenCalledOnce();
    expect(deps.showTab).toHaveBeenCalledExactlyOnceWith(TAB, EMAIL_PAGE_URL);
    deps.showTab.mockResolvedValueOnce(false);
    await worker.start();
    expect(deps.openTab).toHaveBeenCalledTimes(2);
  });

  it("fails in words when no tab opens, and waits for nothing", async () => {
    const { worker, deps } = rig();
    deps.openTab.mockResolvedValueOnce(undefined);
    expect(await worker.start()).toEqual({ ok: false, reason: "failed" });
    expect(await worker.waiting()).toBe(false);
  });

  it("answers the page only after the tab it opened is on record", async () => {
    const { worker, deps } = rig();
    let opened: (tabId: number) => void = () => {};
    deps.openTab.mockImplementationOnce(
      () => new Promise<number>((resolve) => (opened = resolve)),
    );
    const start = worker.start();
    const asked = worker.awaits(from());
    await waitFor(() => expect(deps.openTab).toHaveBeenCalled());
    opened(TAB);
    await start;
    expect(await asked).toBe(true);
  });
});

describe("what the email attempt logs", () => {
  afterEach(() => vi.restoreAllMocks());

  it("names no address, code or token, whatever happens", async () => {
    const lines: unknown[] = [];
    for (const level of ["log", "info", "warn", "error", "debug"] as const)
      vi.spyOn(console, level).mockImplementation((...a) => lines.push(...a));
    const { worker } = rig([
      refused(),
      refused(429),
      new TypeError(`failed for ${EMAIL} ${CODE}`),
      Response.json({ access_token: "access-secret" }),
    ]);
    await worker.start();
    for (let i = 0; i < 6; i += 1) await worker.deliver(from(), EMAIL, CODE);
    const text = lines.map(String).join("\n");
    expect(text).toContain("[Crossy]");
    expect(text).not.toMatch(/ada@|12345678|access-secret|refresh-secret/);
  });
});
