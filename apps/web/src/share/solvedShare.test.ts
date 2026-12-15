// The Share popover's one link, which Copy, the QR code and Share… all read: the room's invite
// while the room is playing, the solve's public share link once it is solved, so whoever gets it is
// not invited into a finished game. The invite link's preview is fixed generic copy ("You're
// invited") and never reads board state (PROTOCOL.md §12, Invite links), so the fix is which link
// goes out, not what the preview says.
import { describe, expect, it } from "vitest";
import { createRoomShareLink } from "./solvedShare";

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

describe("the share popover's link", () => {
  it("is the room's invite link while the room is unsolved, at once and with no mint", async () => {
    const link = createRoomShareLink(ROOM, undefined);
    expect(link.solved).toBe(false);
    expect(link.current()).toBe(ROOM);
    link.warm();
    expect(await link.url()).toBe(ROOM);
  });

  it("is the solve's share link once the room is solved", async () => {
    const { mint } = counter(() => Promise.resolve(SOLVED));
    const link = createRoomShareLink(ROOM, mint);
    expect(link.solved).toBe(true);
    expect(await link.url()).toBe(SOLVED);
    expect(link.current()).toBe(SOLVED);
  });

  it("shows no link while the first mint is in flight, so Copy and the QR never hold the invite first", () => {
    const link = createRoomShareLink(ROOM, () => new Promise<string>(() => {}));
    link.warm();
    expect(link.current()).toBeNull();
  });

  it("tells its readers when the link lands", async () => {
    const { mint } = counter(() => Promise.resolve(SOLVED));
    const link = createRoomShareLink(ROOM, mint);
    const seen: (string | null)[] = [];
    const stop = link.subscribe(() => seen.push(link.current()));
    await link.url();
    stop();
    expect(seen).toEqual([SOLVED]);
  });

  it("mints once: warming on open, copying and sharing later share one request", async () => {
    const { calls, mint } = counter(() => Promise.resolve(SOLVED));
    const link = createRoomShareLink(ROOM, mint);
    link.warm();
    link.warm();
    expect(await link.url()).toBe(SOLVED);
    expect(await link.url()).toBe(SOLVED);
    expect(calls.n).toBe(1);
  });

  it("falls back to the room's invite link when the mint fails", async () => {
    const { mint } = counter(() => Promise.reject(new Error("offline")));
    const link = createRoomShareLink(ROOM, mint);
    expect(await link.url()).toBe(ROOM);
    expect(link.current()).toBe(ROOM);
  });

  it("tries the mint again after a failure, keeping the invite in view meanwhile", async () => {
    let fail = true;
    let release: (url: string) => void = () => {};
    const { calls, mint } = counter(() =>
      fail
        ? Promise.reject(new Error("offline"))
        : new Promise<string>((resolve) => {
            release = resolve;
          }),
    );
    const link = createRoomShareLink(ROOM, mint);
    expect(await link.url()).toBe(ROOM);
    fail = false;
    const next = link.url();
    expect(link.current()).toBe(ROOM);
    release(SOLVED);
    expect(await next).toBe(SOLVED);
    expect(link.current()).toBe(SOLVED);
    expect(calls.n).toBe(2);
  });
});
