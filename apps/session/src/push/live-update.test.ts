// Every case of vectors/live-activity/android-sent.json: what an Android phone is sent for a decision of the
// push policy (PROTOCOL.md section 12a, "On an Android phone").
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { LiveActivityContentState } from "@crossy/protocol";
import { contentStateJson } from "./emitter";
import { liveUpdate } from "./live-update";
import type { PushDecision } from "./policy";
import {
  CLOCK_PUSH_EXPIRATION_S,
  DISMISS_AFTER_MS,
  INITIAL_POLICY_STATE,
  fold,
} from "./policy";

interface Case {
  readonly name: string;
  readonly given: {
    readonly gameId: string;
    readonly at: string;
    readonly event: PushDecision["event"];
    readonly priority: PushDecision["priority"];
    readonly contentState: LiveActivityContentState;
    readonly alerts?: boolean;
    readonly dismissSeconds?: number;
    readonly expirationSeconds?: number;
  };
  readonly then: {
    readonly priority: "HIGH" | "NORMAL";
    readonly ttlSeconds: number;
    readonly data: Record<string, unknown>;
  };
}
const cases = JSON.parse(
  readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../../../vectors/live-activity/android-sent.json",
    ),
    "utf8",
  ),
) as Case[];

describe("live-activity/android-sent.json", () => {
  it("has 7 cases, each with its own name", () => {
    expect(new Set(cases.map((c) => c.name)).size).toBe(7);
    expect(cases).toHaveLength(7);
  });
  for (const { name, given, then } of cases)
    it(name, () => {
      const decision: PushDecision = {
        event: given.event,
        priority: given.priority,
        contentState: given.contentState,
        audience: { kind: "game" },
        ...(given.alerts === true && {
          alert: { title: "SECRET", body: "SECRET", sound: "default" },
        }),
        ...(given.dismissSeconds !== undefined && {
          dismissMs: given.dismissSeconds * 1000,
        }),
        ...(given.expirationSeconds !== undefined && {
          expirationS: given.expirationSeconds,
        }),
      };
      const { priority, ttlS, data } = liveUpdate(
        decision,
        given.gameId,
        JSON.stringify(contentStateJson(given.contentState)),
        Date.parse(given.at),
      );
      expect({
        priority,
        ttlSeconds: ttlS,
        // The files hold the state as the object it is the text of.
        data: { ...data, state: JSON.parse(data["state"]!) as unknown },
      }).toStrictEqual(then);
      for (const value of Object.values(data))
        expect(value).toBeTypeOf("string");
    });
});

describe("the policy's own numbers are the vectors'", () => {
  it("keeps the clock push an hour, and the last frame five minutes", () => {
    expect(CLOCK_PUSH_EXPIRATION_S).toBe(3600);
    expect(DISMISS_AFTER_MS).toBe(300_000);
  });

  it("INV-6: a solved room's message names neither the room nor anybody", () => {
    const solved: LiveActivityContentState = {
      pucks: [],
      filled: 78,
      total: 78,
      status: "completed",
      completedAt: "2026-12-25T19:59:59.000Z",
    };
    const { decisions } = fold(
      INITIAL_POLICY_STATE,
      { kind: "terminal", roomName: "SECRET room" },
      solved,
      0,
    );
    const { data } = liveUpdate(decisions[0]!, "g", "{}", 0);
    expect(data["event"]).toBe("finish");
    expect(JSON.stringify(data)).not.toContain("SECRET");
    expect(Object.keys(data).sort()).toEqual(
      ["about", "at", "event", "gameId", "state"].sort(),
    );
  });
});
