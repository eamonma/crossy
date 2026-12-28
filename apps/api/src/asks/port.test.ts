// The API's request to the session to tell somebody they were asked (DESIGN.md section 6, D45). The session
// reads exactly this body: apps/session/src/push/ask.test.ts, "the API's request, read". What a request that
// fails comes to is crews/push.test.ts's, whose request this is.
import { expect, it, vi } from "vitest";
import type { Device } from "@crossy/protocol";
import { createHttpAskCarrier } from "./port";

const DEVICES: Device[] = [{ token: "fJq3:kR2m_Zb-9", platform: "android" }];

it("is one request for the room, with who asked whom, the clue, its words and the phones", async () => {
  const pushed = { told: false, sent: 1, failed: 0, dead: [] };
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json(pushed));
  const carrier = createHttpAskCarrier({
    baseUrl: "http://session.test/",
    bearer: "secret",
    fetchImpl,
  });
  const ask = {
    userId: "a1000000-0000-4000-8000-000000000002",
    by: "a1000000-0000-4000-8000-000000000001",
    clue: { number: 36, direction: "down" },
    askedAt: "2026-12-27T20:00:00.000Z",
    title: "Greg asked you about 36 Down",
    body: "Sharp turn",
    sounds: true,
    wasFilled: true,
  } as const;
  const gameId = "b1000000-0000-4000-8000-000000000001";
  expect(await carrier.tell({ gameId, ...ask }, DEVICES)).toEqual({
    sent: 1,
    failed: 0,
    dead: [],
  });
  const [url, init] = fetchImpl.mock.calls[0]!;
  expect(url).toBe(`http://session.test/internal/games/${gameId}/asked`);
  expect(init).toMatchObject({
    method: "POST",
    headers: { authorization: "Bearer secret" },
  });
  expect(JSON.parse(init!.body as string)).toEqual({
    ...ask,
    devices: DEVICES,
  });
});
