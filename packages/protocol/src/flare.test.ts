// Runs vectors/flare (PROTOCOL.md section 9, the flare). `relay.json` through the codec and
// `stepFlare`, the pure gate the session runs on every `flare`, with the per-user window folded
// here the way the actor folds it; `receive.json` through the codec, what the web and the TV
// decode. Each `then` is exact (vectors/flare/README.md): a key absent from the expected notice
// must be absent from the result.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { GameStatus, Role } from "./board";
import { decodeClientMessage, decodeServerMessage } from "./codec";
import { FLARE_INTERVAL_MS, stepFlare } from "./flare";
import type { FlareNotice, FlareSender } from "./flare";

const here = dirname(fileURLToPath(import.meta.url));
const relayPath = resolve(here, "../../../vectors/flare/relay.json");
const receivePath = resolve(here, "../../../vectors/flare/receive.json");

type Socket =
  | {
      readonly socket: string;
      readonly kind: "member";
      readonly userId: string;
      readonly role: Role;
    }
  | { readonly socket: string; readonly kind: "seat" };

type RelayStep =
  | { readonly drop: true }
  | { readonly notice: FlareNotice; readonly to: readonly string[] };

interface RelayCase {
  readonly name: string;
  readonly intent: string;
  readonly given: {
    readonly grid: {
      readonly cols: number;
      readonly rows: number;
      readonly blocks: readonly number[];
    };
    readonly status: GameStatus;
    readonly sockets: readonly Socket[];
  };
  readonly when: readonly {
    readonly from: string;
    readonly at: number;
    readonly frame: unknown;
  }[];
  readonly then: { readonly steps: readonly RelayStep[] };
}

interface ReceiveCase {
  readonly name: string;
  readonly intent: string;
  readonly frame: unknown;
  readonly then:
    { readonly notice: FlareNotice } | { readonly malformed: true };
}

const relay = JSON.parse(readFileSync(relayPath, "utf8")) as RelayCase[];
const receive = JSON.parse(readFileSync(receivePath, "utf8")) as ReceiveCase[];

describe("vectors/flare/relay.json (PROTOCOL.md §9)", () => {
  it("holds cases, each named once, one step per frame", () => {
    expect(relay.length).toBeGreaterThan(0);
    expect(new Set(relay.map((c) => c.name)).size).toBe(relay.length);
    for (const c of relay) expect(c.then.steps).toHaveLength(c.when.length);
  });

  for (const c of relay) {
    it(c.name, () => {
      const grid = {
        cols: c.given.grid.cols,
        rows: c.given.grid.rows,
        blocks: new Set(c.given.grid.blocks),
      };
      // The actor's window: each user's last relayed flare, in epoch ms.
      const lastAt = new Map<string, number>();
      c.when.forEach((w, i) => {
        const expected = c.then.steps[i]!;
        const from = c.given.sockets.find((s) => s.socket === w.from)!;
        expect(from).toBeDefined();
        const decoded = decodeClientMessage(w.frame);
        if (!decoded.ok || decoded.value.type !== "flare") {
          // A frame the codec refuses is section 11's drop-and-log: it can only be a drop.
          expect(expected).toEqual({ drop: true });
          return;
        }
        const sender: FlareSender =
          from.kind === "seat"
            ? { kind: "seat" }
            : { kind: "member", userId: from.userId, role: from.role };
        const result = stepFlare(decoded.value, {
          status: c.given.status,
          sender,
          grid,
          at: w.at,
          lastAt:
            from.kind === "member" ? (lastAt.get(from.userId) ?? null) : null,
        });
        if ("drop" in expected) {
          expect("drop" in result).toBe(true);
          return;
        }
        expect("notice" in result).toBe(true);
        if (!("notice" in result)) return;
        expect(result.notice).toStrictEqual(expected.notice);
        // The fan-out (rule 6): every socket but the sender's, in the room's order.
        expect(expected.to).toEqual(
          c.given.sockets.map((s) => s.socket).filter((s) => s !== w.from),
        );
        if (from.kind === "member") lastAt.set(from.userId, w.at);
      });
    });
  }
});

describe("vectors/flare/receive.json (PROTOCOL.md §6)", () => {
  it("holds cases, each named once", () => {
    expect(receive.length).toBeGreaterThan(0);
    expect(new Set(receive.map((c) => c.name)).size).toBe(receive.length);
  });

  for (const c of receive) {
    it(c.name, () => {
      const decoded = decodeServerMessage(c.frame);
      if ("malformed" in c.then) {
        expect(decoded.ok).toBe(false);
        if (!decoded.ok) expect(decoded.error.kind).toBe("malformed");
        return;
      }
      expect(decoded.ok).toBe(true);
      if (decoded.ok) expect(decoded.value).toStrictEqual(c.then.notice);
    });
  }
});

describe("§9 flare constants", () => {
  it("§9: one flare per person per 5 seconds", () => {
    expect(FLARE_INTERVAL_MS).toBe(5000);
  });
});
