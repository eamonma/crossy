// The popover bodies as static markup (react-dom/server runs clean under the node test
// environment; no jsdom): what each surface OFFERS is the contract under test —
// end-game's migration out of Share, the party row's unconditional presence (R3), and the
// check row's gate states (design doc room-actions-control.md §5). Radix state (open
// popovers, dialogs) is not exercised here; the row derivations behind these bodies are
// covered in roomActions.test.ts.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RoomActionsPanel, SharePanel, shareQrMarkup } from "./GameToolbar";
import type { RoomActions, RoomAdmin } from "./GameToolbar";
import { createRoomShareLink } from "../share/solvedShare";
import type { RoomShareLink } from "../share/solvedShare";

const admin: RoomAdmin = {
  apiBase: "https://api.example",
  gameId: "g1",
  bearer: {
    getToken: () => Promise.resolve("t"),
    refresh: () => Promise.resolve(null),
  },
};

function actions(overrides: Partial<RoomActions> = {}): RoomActions {
  return {
    status: "ongoing",
    spectator: false,
    sync: "live",
    emptyCount: 0,
    checkCount: 0,
    onCheckPuzzle: () => true,
    solo: true,
    voteOpen: false,
    ...overrides,
  };
}

describe("the Share popover keeps only invite concerns plus party (design doc R3, §2)", () => {
  it("carries the party row whenever the toolbar wires it: the panel takes no game status, so a completed or abandoned room reaches the projector too (R3)", () => {
    const html = renderToStaticMarkup(
      <SharePanel shareUrl={null} inviteCode={null} onEnterParty={() => {}} />,
    );
    expect(html).toContain(Copy.party.name);
  });

  it("no longer carries End game: it moved to the room-actions popover (§2, R3)", () => {
    const html = renderToStaticMarkup(
      <SharePanel
        shareUrl="https://crossy.party/g/ABCDEFGH"
        inviteCode="ABCDEFGH"
        onEnterParty={() => {}}
      />,
    );
    expect(html).not.toContain(Copy.room.endGame.action);
  });

  it("drops the party row where no toggle exists (no dead rows)", () => {
    const html = renderToStaticMarkup(
      <SharePanel shareUrl={null} inviteCode={null} />,
    );
    expect(html).not.toContain(Copy.party.name);
  });
});

describe("a solved room's Share popover passes on the finished puzzle, not an invite", () => {
  const ROOM = "https://crossy.ing/ABCD2345";
  const SOLVED =
    "https://crossy.ing/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

  function render(link: RoomShareLink | undefined): string {
    return renderToStaticMarkup(
      <SharePanel shareUrl={ROOM} inviteCode="ABCD2345" link={link} />,
    );
  }

  /** The copy field's value and the QR's payload, the two things the panel hands on itself. */
  function handsOn(html: string, url: string): boolean {
    return html.includes(`value="${url}"`) && html.includes(shareQrMarkup(url));
  }

  it("an unsolved room's copy field and QR carry the invite, and invite to join", () => {
    const html = render(undefined);
    expect(handsOn(html, ROOM)).toBe(true);
    expect(html).toContain(Copy.room.share.title);
    expect(html).toContain(Copy.room.share.link);
    expect(html).toContain(Copy.room.share.qrHint);
    expect(html).toContain(Copy.room.share.code);
  });

  it("a solved room's copy field and QR carry the solve's share link", async () => {
    const link = createRoomShareLink(ROOM, () => Promise.resolve(SOLVED));
    await link.url();
    const html = render(link);
    expect(handsOn(html, SOLVED)).toBe(true);
    expect(html).not.toContain(ROOM);
  });

  it("a solved room's panel says what the person gets, the finished puzzle, and never join", async () => {
    const link = createRoomShareLink(ROOM, () => Promise.resolve(SOLVED));
    await link.url();
    const html = render(link);
    expect(html).toContain(Copy.room.share.solved.title);
    expect(html).toContain(Copy.room.share.solved.description);
    expect(html).toContain(Copy.room.share.solved.link);
    expect(html).toContain(Copy.room.share.solved.qr);
    expect(html).toContain(Copy.room.share.solved.qrHint);
    expect(html).not.toMatch(/join|invite/i);
    // The invite code can only invite, so a solved room does not offer it.
    expect(html).not.toContain(Copy.room.share.code);
  });

  it("a solved room whose mint failed falls back to the invite in the copy field and QR", async () => {
    const link = createRoomShareLink(ROOM, () =>
      Promise.reject(new Error("offline")),
    );
    await link.url();
    const html = render(link);
    expect(handsOn(html, ROOM)).toBe(true);
    expect(html).toContain(Copy.room.share.solved.title);
  });

  it("a solved room shows neither link while the share link is minted, and Copy waits", () => {
    const link = createRoomShareLink(ROOM, () => new Promise<string>(() => {}));
    link.warm();
    const html = render(link);
    expect(html).not.toContain(ROOM);
    expect(html).not.toContain(SOLVED);
    expect(html).toContain('disabled=""');
  });
});

describe("the room-actions panel (design doc §5)", () => {
  it("disables the check row below a full grid, with the quiet remaining-cells hint", () => {
    const html = renderToStaticMarkup(
      <RoomActionsPanel
        actions={actions({ emptyCount: 3 })}
        admin={admin}
        hostHere={false}
      />,
    );
    expect(html).toContain(Copy.check.action);
    // The rendered attribute, not the utility classes that merely style the state.
    expect(html).toContain('disabled=""');
    expect(html).toContain(Copy.check.squaresLeft({ count: 3 }));
  });

  it("enables the check row on a full grid: no hint stands", () => {
    const html = renderToStaticMarkup(
      <RoomActionsPanel actions={actions()} admin={admin} hostHere={false} />,
    );
    expect(html).toContain(Copy.check.action);
    expect(html).not.toContain('disabled=""');
    // Neither quiet line (the hint, the checked count) stands.
    expect(html).not.toContain("text-center text-caption text-text-subtle");
  });

  it("names the multiplayer hold control by its visible text, described by its hold (ACCESSIBILITY.md A7)", () => {
    const html = renderToStaticMarkup(
      <RoomActionsPanel
        actions={actions({ solo: false })}
        admin={admin}
        hostHere={false}
      />,
    );
    const hold = /<button[^>]*class="hold-btn[^>]*>/.exec(html)?.[0] ?? "";
    expect(hold).toContain(`aria-label="${Copy.check.action}"`);
    expect(hold).toContain(`aria-description="${Copy.check.hold.tooltip}"`);
    expect(hold).toContain(`title="${Copy.check.hold.tooltip}"`);
    expect(html).toMatch(new RegExp(`</span>${Copy.check.action}</button>`));
  });

  it("shows the neutral checked-count record once checks exist (R10)", () => {
    const html = renderToStaticMarkup(
      <RoomActionsPanel
        actions={actions({ checkCount: 2 })}
        admin={admin}
        hostHere={false}
      />,
    );
    expect(html).toContain(Copy.check.count({ count: 2 }));
  });

  it("host-only End game rides under the separator; a solver never sees it", () => {
    const host = renderToStaticMarkup(
      <RoomActionsPanel actions={actions()} admin={admin} hostHere={true} />,
    );
    const solver = renderToStaticMarkup(
      <RoomActionsPanel actions={actions()} admin={admin} hostHere={false} />,
    );
    expect(host).toContain(Copy.room.endGame.action);
    expect(solver).not.toContain(Copy.room.endGame.action);
  });
});
