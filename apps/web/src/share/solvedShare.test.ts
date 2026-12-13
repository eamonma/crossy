// The Share… row's link: the room's invite while the room is playing, the solve's public share
// link once it is solved, so whoever opens it is not invited into a finished game. The invite
// link's preview is fixed generic copy ("You're invited") and never reads board state
// (PROTOCOL.md §12, Invite links), so the fix is which link goes out, not what the preview says.
import { describe, expect, it } from "vitest";
import { createSystemShareTarget } from "./solvedShare";

const ROOM = "https://crossy.ing/ABCD2345";
const SOLVED =
  "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function counter(result: () => Promise<string>) {
  const calls = { n: 0 };
  const mint = () => {
    calls.n += 1;
    return result();
  };
  return { calls, mint };
}

describe("the Share… row's link", () => {
  it("is the room's invite link while the room is unsolved (no mint is offered)", async () => {
    const target = createSystemShareTarget(ROOM, undefined);
    target.warm();
    expect(await target.url()).toBe(ROOM);
  });

  it("is the solve's share link once the room is solved", async () => {
    const { mint } = counter(() => Promise.resolve(SOLVED));
    const target = createSystemShareTarget(ROOM, mint);
    expect(await target.url()).toBe(SOLVED);
  });

  it("mints once: warming on open and tapping later share one request", async () => {
    const { calls, mint } = counter(() => Promise.resolve(SOLVED));
    const target = createSystemShareTarget(ROOM, mint);
    target.warm();
    target.warm();
    expect(await target.url()).toBe(SOLVED);
    expect(await target.url()).toBe(SOLVED);
    expect(calls.n).toBe(1);
  });

  it("falls back to the room's invite link when the mint fails", async () => {
    const { mint } = counter(() => Promise.reject(new Error("offline")));
    const target = createSystemShareTarget(ROOM, mint);
    expect(await target.url()).toBe(ROOM);
  });

  it("tries the mint again on the next tap after a failure", async () => {
    let fail = true;
    const { calls, mint } = counter(() =>
      fail ? Promise.reject(new Error("offline")) : Promise.resolve(SOLVED),
    );
    const target = createSystemShareTarget(ROOM, mint);
    expect(await target.url()).toBe(ROOM);
    fail = false;
    expect(await target.url()).toBe(SOLVED);
    expect(calls.n).toBe(2);
  });
});
