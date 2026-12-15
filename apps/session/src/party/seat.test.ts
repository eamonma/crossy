// Screen seats in the session (PROTOCOL.md §12b): the pieces around the vectors. The gate, the
// handshake and the screens count are read from `vectors/party/seat.json` in seat.vectors.test.ts;
// this file pins what needs a clock or is the session's own: the re-read's verdict, the idle grace,
// the handshake limits, a seat socket's requestSync limit, the client IP key and the settle flag.

import { describe, expect, it } from "vitest";
import {
  SEAT_AFTER_END_MS,
  SEAT_HELLO_MAX_PER_MINUTE,
  SEAT_IDLE_GRACE_MS,
} from "@crossy/protocol";
import {
  clientIpKey,
  gateFrame,
  IdleGrace,
  ipLimitKey,
  ScreensFold,
  SeatHandshakeGuard,
  SeatSyncLimiter,
  seatEffectiveExpiryMs,
  seatEntitled,
  seatVerdict,
  type SeatFacts,
} from "./seat";

const T0 = Date.parse("2026-12-15T20:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const HASH = "a".repeat(64);

function facts(over: Partial<SeatFacts> = {}): SeatFacts {
  return {
    seatId: "s1",
    gameId: "g1",
    tokenHash: HASH,
    revoked: false,
    expiresAtMs: T0 + 10 * HOUR,
    pairerJoinedAtMs: T0 - 5 * HOUR,
    completedAtMs: null,
    abandonedAtMs: null,
    pairerIsMember: true,
    pairerKickedAtMs: null,
    ...over,
  };
}

describe("seatEffectiveExpiryMs and seatEntitled (PROTOCOL.md §12b lifetime, entitlement)", () => {
  it("is the row's own expiry until the game ends, then the earlier of it and two hours after the end", () => {
    expect(seatEffectiveExpiryMs(facts())).toBe(T0 + 10 * HOUR);
    expect(seatEffectiveExpiryMs(facts({ completedAtMs: T0 }))).toBe(
      T0 + SEAT_AFTER_END_MS,
    );
    expect(seatEffectiveExpiryMs(facts({ abandonedAtMs: T0 - HOUR }))).toBe(
      T0 - HOUR + SEAT_AFTER_END_MS,
    );
    expect(seatEffectiveExpiryMs(facts({ completedAtMs: T0 + 9 * HOUR }))).toBe(
      T0 + 10 * HOUR,
    );
  });

  it("entitles only a completed game's seat whose pairer was in at completion and has not left since", () => {
    expect(seatEntitled(facts())).toBe(false);
    expect(seatEntitled(facts({ completedAtMs: T0 }))).toBe(true);
    expect(
      seatEntitled(facts({ completedAtMs: T0, pairerJoinedAtMs: T0 })),
    ).toBe(true);
    expect(
      seatEntitled(facts({ completedAtMs: T0, pairerJoinedAtMs: T0 + 1 })),
    ).toBe(false);
    expect(seatEntitled(facts({ abandonedAtMs: T0 }))).toBe(false);
    const gone = { completedAtMs: T0, pairerIsMember: false };
    expect(seatEntitled(facts(gone))).toBe(false);
    expect(seatEntitled(facts({ ...gone, pairerKickedAtMs: T0 }))).toBe(false);
    expect(seatEntitled(facts({ ...gone, pairerKickedAtMs: T0 + 1 }))).toBe(
      true,
    );
  });
});

describe("seatVerdict: the re-read of a connected seat's row (PROTOCOL.md §12b revocation)", () => {
  const unauthorized = {
    close: { type: "error", code: "UNAUTHORIZED", fatal: true },
  };

  it("keeps a live seat and reports its entitlement and effective expiry", () => {
    expect(seatVerdict(facts({ completedAtMs: T0 }), T0, HASH)).toEqual({
      live: { entitled: true, expiresAtMs: T0 + SEAT_AFTER_END_MS },
    });
  });

  it("closes a revoked seat DENIED, before expiry", () => {
    const revoked = facts({ revoked: true, expiresAtMs: T0 });
    expect(seatVerdict(revoked, T0, HASH)).toEqual({
      close: { type: "error", code: "DENIED", fatal: true },
    });
  });

  it("closes an expired seat UNAUTHORIZED, that instant included", () => {
    expect(seatVerdict(facts({ expiresAtMs: T0 }), T0, HASH)).toEqual(
      unauthorized,
    );
    expect(
      seatVerdict(facts({ expiresAtMs: T0 }), T0 - 1, HASH),
    ).toHaveProperty("live");
  });

  it("closes a socket admitted with a token whose hash was since replaced, or a row that is gone, UNAUTHORIZED", () => {
    expect(seatVerdict(facts({ tokenHash: "b".repeat(64) }), T0, HASH)).toEqual(
      unauthorized,
    );
    expect(seatVerdict(facts({ tokenHash: null }), T0, HASH)).toEqual(
      unauthorized,
    );
    expect(seatVerdict(null, T0, HASH)).toEqual(unauthorized);
  });
});

describe("gateFrame: a frame's commandId echoes only when it is a string (PROTOCOL.md §11, §12b)", () => {
  it("omits a commandId that is not a string from ROLE_FORBIDDEN", () => {
    const live = { kind: "seat", standing: "live", entitled: true } as const;
    expect(
      gateFrame(live, { type: "placeLetter", commandId: 7, cell: 0 }),
    ).toEqual({
      reply: { type: "error", code: "ROLE_FORBIDDEN", fatal: false },
    });
  });
});

describe("IdleGrace: seats hold the actor only within the grace after the last member left (PROTOCOL.md §12b passivation)", () => {
  it("counts from the last member's departure, and a member connecting ends it", () => {
    const grace = new IdleGrace(SEAT_IDLE_GRACE_MS);
    grace.memberOpened("g1");
    grace.memberOpened("g1");
    grace.memberClosed("g1", T0);
    expect(grace.endsAt("g1")).toBeNull();
    grace.memberClosed("g1", T0 + HOUR);
    expect(grace.endsAt("g1")).toBe(T0 + HOUR + SEAT_IDLE_GRACE_MS);
    expect(grace.spent("g1", T0 + HOUR + SEAT_IDLE_GRACE_MS - 1)).toBe(false);
    expect(grace.spent("g1", T0 + HOUR + SEAT_IDLE_GRACE_MS)).toBe(true);
    grace.memberOpened("g1");
    expect(grace.spent("g1", T0 + 9 * HOUR)).toBe(false);
    expect(grace.endsAt("g1")).toBeNull();
  });

  it("is never reset by a seat: a seat admitted later leaves the moment where it was", () => {
    const grace = new IdleGrace(SEAT_IDLE_GRACE_MS);
    grace.memberOpened("g1");
    grace.memberClosed("g1", T0);
    grace.seatAdmitted("g1", T0 + HOUR);
    grace.seatAdmitted("g1", T0 + SEAT_IDLE_GRACE_MS - 1);
    expect(grace.endsAt("g1")).toBe(T0 + SEAT_IDLE_GRACE_MS);
    expect(grace.spent("g1", T0 + SEAT_IDLE_GRACE_MS)).toBe(true);
  });

  it("with no member since the process started, counts from the first seat admitted there", () => {
    const grace = new IdleGrace(SEAT_IDLE_GRACE_MS);
    expect(grace.spent("g1", T0)).toBe(false);
    expect(grace.endsAt("g1")).toBeNull();
    grace.seatAdmitted("g1", T0);
    grace.seatAdmitted("g1", T0 + HOUR);
    expect(grace.endsAt("g1")).toBe(T0 + SEAT_IDLE_GRACE_MS);
    expect(grace.spent("g1", T0 + SEAT_IDLE_GRACE_MS)).toBe(true);
    expect(grace.spent("g2", T0 + SEAT_IDLE_GRACE_MS)).toBe(false);
  });
});

describe("IdleGrace.check: what the grace timer does when it fires (PROTOCOL.md §12b passivation)", () => {
  it("closes the seats once the grace is spent, and asks to wait out the rest when a timer fires early", () => {
    const grace = new IdleGrace(SEAT_IDLE_GRACE_MS);
    grace.seatAdmitted("g1", T0);
    const ends = T0 + SEAT_IDLE_GRACE_MS;
    // A timer runs on a monotonic clock and can fire a millisecond before the wall clock reaches
    // its deadline: that is not the end of the grace, so the timer must wait again, not give up.
    expect(grace.check("g1", ends - 1)).toEqual({ wait: 1 });
    expect(grace.check("g1", ends)).toEqual({ close: true });
    expect(grace.check("g1", ends + 5)).toEqual({ close: true });
  });

  it("has nothing to do while a member is connected or no grace runs", () => {
    const grace = new IdleGrace(SEAT_IDLE_GRACE_MS);
    expect(grace.check("g1", T0)).toBeNull();
    grace.memberOpened("g1");
    expect(grace.check("g1", T0 + 9 * HOUR)).toBeNull();
  });
});

describe("SeatHandshakeGuard: the session's handshake limits (PROTOCOL.md §12b rate limits)", () => {
  it("lets a seat shake hands ten times a minute, every attempt counted, then refuses until the window passes", () => {
    const guard = new SeatHandshakeGuard();
    for (let i = 0; i < SEAT_HELLO_MAX_PER_MINUTE; i++) {
      expect(guard.allow("ip", HASH, T0 + i)).toBe(true);
    }
    expect(guard.allow("ip", HASH, T0 + 100)).toBe(false);
    expect(guard.allow("ip", "b".repeat(64), T0 + 100)).toBe(true);
    expect(guard.allow("ip", HASH, T0 + 60_000)).toBe(true);
  });

  it("closes every seat handshake from an address past 20 failed authentications in 10 minutes, valid or not", () => {
    const guard = new SeatHandshakeGuard();
    for (let i = 0; i < 20; i++) {
      expect(guard.allow("bad", null, T0 + i)).toBe(true);
      guard.refusedUnauthorized("bad", T0 + i);
    }
    expect(guard.allow("bad", HASH, T0 + 100)).toBe(false);
    expect(guard.allow("bad", null, T0 + 100)).toBe(false);
    expect(guard.allow("good", HASH, T0 + 100)).toBe(true);
    expect(guard.allow("bad", HASH, T0 + 10 * 60_000)).toBe(true);
  });
});

describe("SeatSyncLimiter: a seat socket's requestSync at most once a second (PROTOCOL.md §12b)", () => {
  it("drops a second requestSync inside the second and allows the next after it", () => {
    const limiter = new SeatSyncLimiter();
    expect(limiter.allow(T0)).toBe(true);
    expect(limiter.allow(T0 + 999)).toBe(false);
    expect(limiter.allow(T0 + 1000)).toBe(true);
  });
});

describe("clientIpKey: the address the edge reports, IPv6 keyed by its /64 (PROTOCOL.md §12b)", () => {
  it("reads CF-Connecting-IP, then the first X-Forwarded-For hop, else one shared bucket", () => {
    expect(
      clientIpKey({
        "cf-connecting-ip": "1.2.3.4",
        "x-forwarded-for": "5.6.7.8",
      }),
    ).toBe("1.2.3.4");
    expect(clientIpKey({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" })).toBe(
      "5.6.7.8",
    );
    expect(clientIpKey({})).toBe("unknown");
  });

  it("folds an IPv6 address to its /64 and an IPv4-mapped one to its IPv4", () => {
    expect(ipLimitKey("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(ipLimitKey("2001:db8:1:2::9")).toBe("2001:db8:1:2::/64");
    expect(ipLimitKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(ipLimitKey("1.2.3.4")).toBe("1.2.3.4");
  });
});

describe("ScreensFold: the settle is armed exactly while a fall waits (PROTOCOL.md §12b)", () => {
  it("reports falling while the live count is below the announced one", () => {
    const fold = ScreensFold.from({ entitled: {}, open: [], screens: 0 });
    fold.apply({ entitle: { seatId: "s1", entitled: true } });
    fold.apply({ open: { socket: "t1", seatId: "s1" } });
    expect(fold.screens).toBe(1);
    expect(fold.falling).toBe(false);
    fold.apply({ close: { socket: "t1" } });
    expect(fold.falling).toBe(true);
    expect(fold.apply({ settle: {} })).toEqual({
      notices: [{ type: "screens", count: 0 }],
      closes: [],
    });
    expect(fold.falling).toBe(false);
  });

  it("ignores the close of a socket it already evicted", () => {
    const fold = ScreensFold.from({
      entitled: { s1: true },
      open: [
        { socket: "t1", seatId: "s1" },
        { socket: "t2", seatId: "s1" },
        { socket: "t3", seatId: "s1" },
      ],
      screens: 1,
    });
    expect(fold.apply({ open: { socket: "t4", seatId: "s1" } }).closes).toEqual(
      [{ socket: "t1", code: 4001 }],
    );
    expect(fold.apply({ close: { socket: "t1" } })).toEqual({
      notices: [],
      closes: [],
    });
    expect(fold.falling).toBe(false);
  });
});
