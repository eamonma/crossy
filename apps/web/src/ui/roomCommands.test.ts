// The room's commands in the command menu: a second path to the toolbar's room actions, gated
// by the same derivations (showRoomActions, isHost) so the menu never offers what the toolbar
// would not. The menu itself decides nothing about the game.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it, vi } from "vitest";
import { roomCommands } from "./roomCommands";
import type { RoomCommandInput } from "./roomCommands";
import type { Command } from "../commands/types";
import { createRoomShareLink } from "../share/solvedShare";

const INVITE = "https://crossy.ing/ABCDEFGH";
const SOLVED =
  "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function input(overrides: Partial<RoomCommandInput> = {}): RoomCommandInput {
  return {
    heading: "Sunday",
    actions: {
      status: "ongoing",
      spectator: false,
      sync: "live",
      emptyCount: 0,
      solo: true,
      voteOpen: false,
    },
    hostHere: false,
    canEnd: true,
    link: createRoomShareLink(INVITE, undefined),
    inviteCode: "ABCDEFGH",
    canSystemShare: true,
    on: {
      confirmCheck: () => {},
      proposeCheck: () => {},
      endGame: () => {},
      copy: () => {},
      share: () => {},
      party: () => {},
    },
    ...overrides,
  };
}

function shown(commands: readonly Command[]): string[] {
  return commands.filter((c) => c.when !== false).map((c) => c.id);
}

function find(commands: readonly Command[], id: string): Command {
  const found = commands.find((c) => c.id === id);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
}

describe("End game in the command menu", () => {
  it("is offered to the host of an ongoing room", () => {
    expect(shown(roomCommands(input({ hostHere: true })))).toContain(
      "room.endGame",
    );
  });

  it("is never offered to anyone but the host", () => {
    expect(shown(roomCommands(input({ hostHere: false })))).not.toContain(
      "room.endGame",
    );
  });

  it("is gone once the room is over, as the toolbar's is (R4)", () => {
    for (const status of ["completed", "abandoned"] as const) {
      const commands = roomCommands(
        input({
          hostHere: true,
          actions: { ...input().actions!, status },
        }),
      );
      expect(shown(commands)).not.toContain("room.endGame");
    }
  });

  it("runs the toolbar's confirmation, never the end itself", () => {
    const endGame = vi.fn();
    const commands = roomCommands(
      input({ hostHere: true, on: { ...input().on, endGame } }),
    );
    const end = find(commands, "room.endGame");
    expect(end.label).toBe(Copy.room.endGame.action);
    if ("run" in end && end.run !== undefined) end.run();
    expect(endGame).toHaveBeenCalledOnce();
  });
});

describe("Check puzzle in the command menu", () => {
  it("is hidden from spectators", () => {
    const commands = roomCommands(
      input({ actions: { ...input().actions!, spectator: true } }),
    );
    expect(shown(commands)).not.toContain("room.check");
  });

  it("waits for the first welcome, as the toolbar's trigger does", () => {
    const commands = roomCommands(
      input({ actions: { ...input().actions!, sync: "connecting" } }),
    );
    expect(shown(commands)).not.toContain("room.check");
  });

  it("is absent where the toolbar carries no room actions", () => {
    expect(shown(roomCommands(input({ actions: null })))).not.toContain(
      "room.check",
    );
  });

  it("stands disabled with the squares left while the grid has holes", () => {
    const check = find(
      roomCommands(input({ actions: { ...input().actions!, emptyCount: 3 } })),
      "room.check",
    );
    expect(check.disabled).toBe(true);
    expect(check.hint).toBe(Copy.check.squaresLeft({ count: 3 }));
  });

  it("rests while a check vote is open", () => {
    const commands = roomCommands(
      input({ actions: { ...input().actions!, voteOpen: true } }),
    );
    expect(shown(commands)).not.toContain("room.check");
  });

  it("opens the confirmation when solo and proposes the vote in company", () => {
    const confirmCheck = vi.fn();
    const proposeCheck = vi.fn();
    const on = { ...input().on, confirmCheck, proposeCheck };

    const solo = find(roomCommands(input({ on })), "room.check");
    if ("run" in solo && solo.run !== undefined) solo.run();
    expect(confirmCheck).toHaveBeenCalledOnce();
    expect(proposeCheck).not.toHaveBeenCalled();

    const company = find(
      roomCommands(
        input({ on, actions: { ...input().actions!, solo: false } }),
      ),
      "room.check",
    );
    if ("run" in company && company.run !== undefined) company.run();
    expect(proposeCheck).toHaveBeenCalledOnce();
  });
});

/** Run a command and let the link it waits on land. */
async function runAndSettle(c: Command): Promise<void> {
  if ("run" in c && c.run !== undefined) c.run();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("sharing in the command menu", () => {
  it("copies the invite link and the code, each only when known", async () => {
    const copy = vi.fn();
    const commands = roomCommands(input({ on: { ...input().on, copy } }));
    await runAndSettle(find(commands, "room.copyLink"));
    await runAndSettle(find(commands, "room.copyCode"));
    expect(copy.mock.calls).toEqual([
      [INVITE, "inviteLink"],
      ["ABCDEFGH", "inviteCode"],
    ]);

    const none = roomCommands(input({ link: null, inviteCode: null }));
    expect(shown(none)).not.toContain("room.copyLink");
    expect(shown(none)).not.toContain("room.copyCode");
    expect(shown(none)).not.toContain("room.share");
  });

  it("warms the share link when the menu opens, so Copy and Share… keep their user activation", () => {
    let mints = 0;
    const link = createRoomShareLink(INVITE, () => {
      mints += 1;
      return Promise.resolve(SOLVED);
    });
    const commands = roomCommands(input({ link }));
    expect(mints).toBe(0);
    find(commands, "room.share").prepare?.();
    find(commands, "room.copyLink").prepare?.();
    expect(mints).toBe(1);
  });

  it("an unsolved room's Share… sends the invite link", async () => {
    const share = vi.fn();
    await runAndSettle(
      find(roomCommands(input({ on: { ...input().on, share } })), "room.share"),
    );
    expect(share.mock.calls).toEqual([[INVITE]]);
  });

  it("a solved room's Share… sends the solve's share link, not the invite", async () => {
    const share = vi.fn();
    const link = createRoomShareLink(INVITE, () => Promise.resolve(SOLVED));
    await runAndSettle(
      find(
        roomCommands(input({ link, on: { ...input().on, share } })),
        "room.share",
      ),
    );
    expect(share.mock.calls).toEqual([[SOLVED]]);
  });

  it("a solved room's copy row copies the solve's share link and is named for it, with no invite code row", async () => {
    const copy = vi.fn();
    const link = createRoomShareLink(INVITE, () => Promise.resolve(SOLVED));
    const commands = roomCommands(input({ link, on: { ...input().on, copy } }));
    const copyLink = find(commands, "room.copyLink");
    expect(copyLink.label).toBe(Copy.share.link.copy);
    expect(copyLink.label).not.toMatch(/invite|join/i);
    expect(shown(commands)).not.toContain("room.copyCode");
    await runAndSettle(copyLink);
    // Named "link", not "shareLink": if the mint fails the row passes on the invite instead.
    expect(copy.mock.calls).toEqual([[SOLVED, "link"]]);
  });

  it("a solved room whose mint fails shares and copies the invite link", async () => {
    const copy = vi.fn();
    const share = vi.fn();
    const link = createRoomShareLink(INVITE, () =>
      Promise.reject(new Error("offline")),
    );
    const commands = roomCommands(
      input({ link, on: { ...input().on, copy, share } }),
    );
    await runAndSettle(find(commands, "room.share"));
    await runAndSettle(find(commands, "room.copyLink"));
    expect(share.mock.calls).toEqual([[INVITE]]);
    expect(copy.mock.calls).toEqual([[INVITE, "link"]]);
  });

  it("offers Share… only where the system share exists", () => {
    expect(shown(roomCommands(input()))).toContain("room.share");
    expect(shown(roomCommands(input({ canSystemShare: false })))).not.toContain(
      "room.share",
    );
  });

  it("offers party mode where the toolbar wires it, in any status (R3)", () => {
    const commands = roomCommands(
      input({ actions: { ...input().actions!, status: "completed" } }),
    );
    expect(shown(commands)).toContain("room.party");
    expect(
      shown(roomCommands(input({ on: { ...input().on, party: undefined } }))),
    ).not.toContain("room.party");
  });

  it("offers Show on a TV in Party mode's place where the room can be shown on one", () => {
    const showOnTv = vi.fn();
    const commands = roomCommands(input({ on: { ...input().on, showOnTv } }));
    expect(shown(commands)).not.toContain("room.party");
    const tv = find(commands, "room.showOnTv");
    expect(tv.label).toBe(Copy.remote.tv.show);
    tv.run?.();
    expect(showOnTv).toHaveBeenCalledOnce();
    // Whoever looks for Party mode finds the dialog that offers it.
    for (const word of Copy.command.game.partyKeywords.split(" "))
      expect(tv.keywords).toContain(word);
    expect(shown(roomCommands(input()))).not.toContain("room.showOnTv");
  });

  it("finds the invite rows by the obvious words, and reveal finds nothing", () => {
    const commands = roomCommands(input({ hostHere: true }));
    const haystack = (c: Command): string =>
      [c.label, ...(c.keywords ?? [])].join(" ").toLowerCase();
    for (const word of ["invite", "link"])
      expect(haystack(find(commands, "room.copyLink"))).toContain(word);
    expect(haystack(find(commands, "room.copyCode"))).toContain("code");
    for (const c of commands) expect(haystack(c)).not.toContain("reveal");
  });
});

describe("the game group", () => {
  it("heads every room command with the room's name, ahead of the app's groups", () => {
    for (const c of roomCommands(input({ hostHere: true }))) {
      expect(c.group.heading).toBe("Sunday");
      expect(c.group.rank).toBe(0);
    }
  });
});
