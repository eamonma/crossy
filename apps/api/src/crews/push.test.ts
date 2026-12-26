// The API's request to the session to send an invitation (DESIGN.md section 6, D39).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Device, InvitationToSend } from "@crossy/protocol";
import { PUSH_WAIT_MS, createHttpInvitationPush } from "./push";

const INVITATION: InvitationToSend = {
  invitationId: "a1000000-0000-4000-8000-000000000001",
  kind: "crew",
  crewId: "c1000000-0000-4000-8000-000000000001",
  gameId: null,
  askedAt: "2026-12-23T20:00:00.000Z",
  title: "Maya invited you to a crew",
  body: null,
};
const DEVICES: Device[] = [
  { token: "ab".repeat(32), environment: "production" },
  { token: "cd".repeat(32), environment: "sandbox" },
  { token: "fJq3:kR2m_Zb-9", platform: "android" },
];
const session = (answer: () => Promise<Response>) => {
  const fetchImpl = vi.fn<typeof fetch>(answer);
  const push = createHttpInvitationPush({
    baseUrl: "http://session.test/",
    bearer: "secret",
    fetchImpl,
  });
  return { push, fetchImpl };
};
afterEach(() => vi.useRealTimers());

describe("asking the session to send an invitation", () => {
  it("is one request with the invitation, its words and the phones, behind the bearer", async () => {
    const pushed = { sent: 1, failed: 0, dead: [DEVICES[1]!.token] };
    const { push, fetchImpl } = session(async () => Response.json(pushed));
    expect(await push.send(INVITATION, DEVICES)).toEqual(pushed);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("http://session.test/internal/push/invitation");
    expect(init).toMatchObject({
      method: "POST",
      headers: { authorization: "Bearer secret" },
    });
    expect(JSON.parse(init!.body as string)).toEqual({
      ...INVITATION,
      devices: DEVICES,
    });
  });

  it("counts every phone as failed when the session is away, refuses, or is from before this", async () => {
    for (const answer of [
      async () => Promise.reject(new Error("ECONNREFUSED")),
      async () => new Response("no", { status: 503 }),
      // A session that does not know the route answers its health check.
      async () => new Response("ok"),
      async () => Response.json({ ok: true }),
    ])
      expect(await session(answer).push.send(INVITATION, DEVICES)).toEqual({
        sent: 0,
        failed: 3,
        dead: [],
      });
  });

  it("forgets only phones it asked about", async () => {
    const { push } = session(async () =>
      Response.json({ sent: 0, failed: 1, dead: [DEVICES[0]!.token, "ef", 7] }),
    );
    expect((await push.send(INVITATION, DEVICES)).dead).toEqual([
      DEVICES[0]!.token,
    ]);
  });

  it("waits ten seconds and no longer", async () => {
    expect(PUSH_WAIT_MS).toBe(10_000);
    const { push, fetchImpl } = session(async () => Response.json({}));
    await push.send(INVITATION, DEVICES);
    expect(fetchImpl.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal);
  });
});
