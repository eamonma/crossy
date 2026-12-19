// The transient reaction model's behaviors (ROADMAP Phase 7 Wave 7.3), named by the PROTOCOL.md
// section or the Wave 7.3 rule they defend. Fake timers drive the decay clock and the rate-cap
// window; the model uses Date.now + setTimeout, both faked here, so the two stay in lockstep.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BURST_MS,
  BURST_PARTICLES_MAX,
  REACTION_DECAY_MS,
  ReactionModel,
} from "./reactionModel";

interface Sent {
  emoji: string;
  cell: number;
}

function makeModel(self = "me") {
  const sent: Sent[] = [];
  const model = new ReactionModel({
    send: (emoji, cell) => sent.push({ emoji, cell }),
    selfUserId: () => self,
  });
  return { model, sent };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("reaction model (PROTOCOL.md §9, Wave 7.3)", () => {
  it("local echo: a sent reaction lands at once, attributed to self, and rides the wire (§6)", () => {
    const { model, sent } = makeModel("me");
    const fired = model.send("🎉", 5);
    expect(fired).toBe(true);
    // The server never echoes to the sender (§6), so the client shows its own sticker itself.
    expect(sent).toEqual([{ emoji: "🎉", cell: 5 }]);
    expect(model.entries).toHaveLength(1);
    expect(model.entries[0]).toMatchObject({
      userId: "me",
      emoji: "🎉",
      cell: 5,
      pulse: 0,
    });
  });

  it("expiry: a sticker is gone exactly at REACTION_DECAY_MS (Wave 7.3 decay)", () => {
    const { model } = makeModel();
    model.send("🎉", 3);
    expect(model.entries).toHaveLength(1);
    vi.advanceTimersByTime(REACTION_DECAY_MS - 1);
    expect(model.entries).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(model.entries).toHaveLength(0);
  });

  it("coalescing: a sender's repeat of the same emoji+cell bumps pulse and refreshes the timer, no second sprite (§9)", () => {
    const { model } = makeModel();
    model.send("🎉", 3);
    vi.advanceTimersByTime(3000);
    model.send("🎉", 3); // coalesces onto the live sprite
    expect(model.entries).toHaveLength(1);
    expect(model.entries[0]?.pulse).toBe(1);
    // The original would have decayed at 5000; the refresh pushes it to 3000 + 5000 = 8000.
    vi.advanceTimersByTime(REACTION_DECAY_MS - 1); // 7999
    expect(model.entries).toHaveLength(1);
    vi.advanceTimersByTime(1); // 8000
    expect(model.entries).toHaveLength(0);
  });

  it("coalesce is per sender: the same emoji+cell from two users are two sprites (§9)", () => {
    const { model } = makeModel("me");
    model.send("🎉", 4);
    model.receive({ userId: "u2", emoji: "🎉", cell: 4 });
    expect(model.entries).toHaveLength(2);
  });

  it("receive-any: an incoming emoji outside the send set still renders and never sends (§9)", () => {
    const { model, sent } = makeModel();
    model.receive({ userId: "u2", emoji: "🔥", cell: 8 });
    expect(model.entries).toHaveLength(1);
    expect(model.entries[0]).toMatchObject({
      userId: "u2",
      emoji: "🔥",
      cell: 8,
    });
    expect(sent).toHaveLength(0);
  });

  it("client rate cap: at most 5 sends fire in a 1s window; the 6th is dropped locally with no frame (§9)", () => {
    const { model, sent } = makeModel();
    for (let cell = 0; cell < 5; cell += 1) {
      expect(model.send("🎉", cell)).toBe(true);
    }
    // The 6th within the window does not fire and lands no sticker: a silent local drop.
    expect(model.send("🎉", 99)).toBe(false);
    expect(sent).toHaveLength(5);
    expect(model.entries.map((e) => e.cell)).not.toContain(99);
  });

  it("the rate-cap window slides: a send resumes once a second has passed (§9)", () => {
    const { model, sent } = makeModel();
    for (let cell = 0; cell < 5; cell += 1) model.send("🎉", cell);
    expect(model.send("🎉", 5)).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(model.send("🎉", 6)).toBe(true);
    expect(sent).toHaveLength(6);
  });

  it("an inbound reaction never counts against the local send cap (§9)", () => {
    const { model } = makeModel();
    for (let i = 0; i < 10; i += 1) {
      model.receive({ userId: "u2", emoji: "🎉", cell: i });
    }
    for (let i = 0; i < 5; i += 1) {
      expect(model.send("🎉", 100 + i)).toBe(true);
    }
  });

  it("dispose clears pending decay timers and the sprite list (teardown)", () => {
    const { model } = makeModel();
    model.send("🎉", 1);
    model.dispose();
    expect(model.entries).toHaveLength(0);
    // No timer survives to fire after teardown.
    vi.advanceTimersByTime(REACTION_DECAY_MS * 2);
    expect(model.entries).toHaveLength(0);
  });
});

describe("reaction model, staged for a screen (PROTOCOL.md §9 render guidance)", () => {
  function receiver(
    over: Partial<ConstructorParameters<typeof ReactionModel>[0]>,
  ) {
    const sent: Sent[] = [];
    const model = new ReactionModel({
      send: (emoji, cell) => sent.push({ emoji, cell }),
      selfUserId: () => null,
      ...over,
    });
    return { model, sent };
  }

  it("§9: a longer life stands for exactly decayMs", () => {
    const { model } = receiver({ decayMs: 7000 });
    model.receive({ userId: "u2", emoji: "🔥", cell: 3 });
    vi.advanceTimersByTime(6999);
    expect(model.entries).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(model.entries).toHaveLength(0);
  });

  it("§9: coalescing by emoji folds one person's repeat on another cell into one sticker, moved to the newest cell", () => {
    const { model } = receiver({ coalesce: "emoji" });
    model.receive({ userId: "u2", emoji: "🔥", cell: 3 });
    const key = model.entries[0]!.key;
    model.receive({ userId: "u2", emoji: "🔥", cell: 9 });
    expect(model.entries).toEqual([
      expect.objectContaining({ key, cell: 9, pulse: 1, leaving: false }),
    ]);
    // Another emoji, or another person, is another sticker.
    model.receive({ userId: "u2", emoji: "🐐", cell: 9 });
    model.receive({ userId: "u3", emoji: "🔥", cell: 9 });
    expect(model.entries).toHaveLength(3);
  });

  it("§9: past the cap the oldest standing sticker leaves early, fading over leaveMs, and never more stand than the cap", () => {
    const { model } = receiver({ cap: 3, leaveMs: 400 });
    for (let i = 0; i < 4; i += 1) {
      model.receive({ userId: `u${i}`, emoji: "🔥", cell: i });
      vi.advanceTimersByTime(10);
    }
    const standing = () => model.entries.filter((e) => !e.leaving);
    expect(standing().map((e) => e.cell)).toEqual([1, 2, 3]);
    expect(model.entries.find((e) => e.leaving)?.cell).toBe(0);
    vi.advanceTimersByTime(400);
    expect(model.entries.map((e) => e.cell)).toEqual([1, 2, 3]);
  });

  it("§9: a repeat of a sticker on its way out lands a fresh one rather than reviving it", () => {
    const { model } = receiver({ cap: 1, leaveMs: 400 });
    model.receive({ userId: "u1", emoji: "🔥", cell: 0 });
    model.receive({ userId: "u2", emoji: "🔥", cell: 1 });
    model.receive({ userId: "u1", emoji: "🔥", cell: 0 });
    const standing = model.entries.filter((e) => !e.leaving);
    expect(standing).toEqual([
      expect.objectContaining({ userId: "u1", cell: 0, pulse: 0 }),
    ]);
  });

  it("the phone's defaults are unchanged: the same emoji on another cell is a second sticker, none leaving", () => {
    const { model } = receiver({});
    model.receive({ userId: "u2", emoji: "🔥", cell: 3 });
    model.receive({ userId: "u2", emoji: "🔥", cell: 9 });
    expect(model.entries.map((e) => [e.cell, e.leaving])).toEqual([
      [3, false],
      [9, false],
    ]);
  });
});

describe("the finish spam's count (PROTOCOL.md §9; D34)", () => {
  function counted(self = "me") {
    const sent: { emoji: string; cell: number; count: number | undefined }[] =
      [];
    const model = new ReactionModel({
      send: (emoji, cell, count) => sent.push({ emoji, cell, count }),
      selfUserId: () => self,
    });
    return { model, sent };
  }

  it("sends a count only above 1, so a tap's frame is unchanged", () => {
    const { model, sent } = counted();
    model.send("🔥", 3);
    model.send("🔥", 3, 1);
    model.send("🔥", 3, 7);
    expect(sent).toEqual([
      { emoji: "🔥", cell: 3, count: undefined },
      { emoji: "🔥", cell: 3, count: undefined },
      { emoji: "🔥", cell: 3, count: 7 },
    ]);
  });

  it("keeps one sticker per sender and square, and its total counts every sticker it stands for", () => {
    const { model } = counted();
    model.send("🔥", 3);
    model.receive({ userId: "u2", emoji: "🔥", cell: 3, count: 5 });
    model.receive({ userId: "u2", emoji: "🔥", cell: 3, count: 8 });
    expect(model.entries.map((e) => [e.userId, e.total])).toEqual([
      ["me", 1],
      ["u2", 13],
    ]);
  });

  it("a count above 1 also rises as a burst that clears within BURST_MS", () => {
    const { model } = counted();
    model.receive({ userId: "u2", emoji: "🔥", cell: 3, count: 6 });
    model.send("🐐", 4);
    expect(model.bursts).toHaveLength(1);
    expect(model.bursts[0]).toMatchObject({ emoji: "🔥", cell: 3, count: 6 });
    vi.advanceTimersByTime(BURST_MS);
    expect(model.bursts).toHaveLength(0);
    // The sticker under it stands its own life.
    expect(model.entries).toHaveLength(2);
  });

  it("never holds more than BURST_PARTICLES_MAX particles in flight: the oldest bursts give way", () => {
    const { model } = counted();
    for (let i = 0; i < 20; i++) {
      model.receive({ userId: `u${i}`, emoji: "🔥", cell: i, count: 20 });
      vi.advanceTimersByTime(10);
    }
    const particles = model.bursts.reduce((n, b) => n + b.particles, 0);
    expect(particles).toBeLessThanOrEqual(BURST_PARTICLES_MAX);
    expect(model.bursts.at(-1)?.cell).toBe(19);
  });
});
