// The popover bodies as static markup (react-dom/server runs clean under the node test
// environment; no jsdom): what each surface OFFERS is the contract under test —
// end-game's migration out of Share, the party row's unconditional presence (R3), and the
// check row's gate states (design doc room-actions-control.md §5). Radix state (open
// popovers, dialogs) is not exercised here; the row derivations behind these bodies are
// covered in roomActions.test.ts.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ClockPanel,
  GameToolbar,
  GameToolbarSkeleton,
  MePanel,
  PeoplePanel,
  RoomPanel,
  SharePanel,
  shareQrMarkup,
} from "./GameToolbar";
import type { RoomActions, RoomAdmin } from "./GameToolbar";
import type { StackMember } from "./primitives";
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

describe("the clock's door: the game (design doc §5)", () => {
  it("disables the check row below a full grid, with the quiet remaining-cells hint", () => {
    const html = renderToStaticMarkup(
      <ClockPanel
        timer="12:36"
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
      <ClockPanel
        timer="12:36"
        actions={actions()}
        admin={admin}
        hostHere={false}
      />,
    );
    expect(html).toContain(Copy.check.action);
    expect(html).not.toContain('disabled=""');
    // Neither quiet line (the hint, the checked count) stands.
    expect(html).not.toContain("text-center text-caption text-text-subtle");
  });

  it("names the multiplayer hold control by its visible text, described by its hold (ACCESSIBILITY.md A7)", () => {
    const html = renderToStaticMarkup(
      <ClockPanel
        timer="12:36"
        actions={actions({ solo: false })}
        admin={admin}
        hostHere={false}
      />,
    );
    const hold = /<button[^>]*class="hold-btn[^>]*>/.exec(html)?.[0] ?? "";
    expect(hold).toContain(`aria-label="${Copy.check.action}"`);
    expect(hold).toContain(`aria-description="${Copy.check.hold.tooltip}"`);
    expect(hold).toContain(`title="${Copy.check.hold.tooltip}"`);
  });

  it("says Hold beside Check puzzle only where a press is not enough, and never aloud", () => {
    const panel = (over: Partial<RoomActions>): string =>
      renderToStaticMarkup(
        <ClockPanel
          timer="12:36"
          actions={actions(over)}
          admin={admin}
          hostHere={false}
        />,
      );
    const cue = new RegExp(`aria-hidden="true"[^>]*>${Copy.check.hold.cue}<`);
    expect(panel({ solo: false })).toMatch(cue);
    // Alone a press asks to confirm. Before the board is full, what is missing is said instead.
    for (const over of [{ solo: true }, { solo: false, emptyCount: 3 }])
      expect(panel(over)).not.toContain(`>${Copy.check.hold.cue}<`);
  });

  it("shows the neutral checked-count record once checks exist (R10)", () => {
    const html = renderToStaticMarkup(
      <ClockPanel
        timer="12:36"
        actions={actions({ checkCount: 2 })}
        admin={admin}
        hostHere={false}
      />,
    );
    expect(html).toContain(Copy.check.count({ count: 2 }));
  });

  it("host-only End game rides under the separator; a solver never sees it", () => {
    const host = renderToStaticMarkup(
      <ClockPanel
        timer="12:36"
        actions={actions()}
        admin={admin}
        hostHere={true}
      />,
    );
    const solver = renderToStaticMarkup(
      <ClockPanel
        timer="12:36"
        actions={actions()}
        admin={admin}
        hostHere={false}
      />,
    );
    expect(host).toContain(Copy.room.endGame.action);
    expect(solver).not.toContain(Copy.room.endGame.action);
  });
});

// The bar itself, four doors (the room's name, the clock, the group, you) and the phase slot.
const ROOM_LINK = "https://crossy.ing/ABCD2345";
const BAR_PARTS = new Set([
  "back",
  "room-name",
  "clock",
  "presence",
  "phase",
  "self",
]);

function person(
  userId: string,
  overrides: Partial<StackMember> = {},
): StackMember {
  return {
    userId,
    name: `${userId} Person`,
    initial: userId.charAt(0),
    avatarUrl: null,
    color: "#000003",
    connected: true,
    role: "solver",
    ...overrides,
  };
}

const HOST = person("hana", { role: "host" });
const SELF = person("me");
const ANA = person("ana");
const LEO = person("leo", { connected: false });

function bar({
  members = [HOST, SELF, ANA, LEO],
  selfId = "me",
  elapsedSeconds = 600,
  ...rest
}: {
  members?: readonly StackMember[];
  selfId?: string | null;
  elapsedSeconds?: number;
  roomActions?: RoomActions;
  pencil?: { on: boolean; onToggle: () => void } | null;
  keys?: { on: boolean; onToggle: () => void } | null;
} = {}): string {
  return renderToStaticMarkup(
    <GameToolbar
      title="Sunday Mini"
      timer="12:36"
      members={members}
      selfId={selfId}
      shareUrl={ROOM_LINK}
      inviteCode="ABCD2345"
      admin={admin}
      roomActions={rest.roomActions ?? actions({ solo: false })}
      pencil={rest.pencil}
      keys={rest.keys}
      elapsedSeconds={elapsedSeconds}
      onBack={() => {}}
    />,
  );
}

function partsOf(html: string): string[] {
  return [...html.matchAll(/data-part="([a-z-]+)"/g)]
    .map((m) => m[1]!)
    .filter((p) => BAR_PARTS.has(p));
}

/** The markup of the element carrying `data-part="<part>"`, to its first closing button. */
function partHtml(html: string, part: string): string {
  const at = html.indexOf(`data-part="${part}"`);
  if (at < 0) return "";
  return html.slice(html.lastIndexOf("<", at), html.indexOf("</button>", at));
}

describe("the room bar: four doors and a phase slot", () => {
  it("reads back, the room's name, the clock, the group, the phase slot, then you at the far right", () => {
    expect(partsOf(bar())).toEqual([
      "back",
      "room-name",
      "clock",
      "presence",
      "phase",
      "self",
    ]);
  });

  it("back is the bar's first control: no sidebar trigger and no theme toggle in a room", () => {
    const html = bar();
    const first = /<button[^>]*>/.exec(html)?.[0] ?? "";
    expect(first).toContain(`aria-label="${Copy.room.back}"`);
    expect(html).not.toContain('data-sidebar="trigger"');
    expect(html).not.toContain(Copy.shell.theme.toDark);
    expect(html).not.toContain(Copy.shell.theme.toLight);
  });

  it("while the room fills the slot reads Invite", () => {
    const html = bar({ elapsedSeconds: 20 });
    expect(partHtml(html, "phase")).toContain(Copy.room.phase.invite);
  });

  it("mid-solve the slot is a quiet share, icon only", () => {
    const slot = partHtml(bar(), "phase");
    expect(slot).toContain(`aria-label="${Copy.room.share.action}"`);
    expect(slot).toContain('data-variant="ghost"');
  });

  it("once solved the slot reads Share the solve", () => {
    const html = bar({ roomActions: actions({ status: "completed" }) });
    expect(partHtml(html, "phase")).toContain(Copy.room.phase.shareSolve);
  });

  it("once ended the slot is gone", () => {
    const html = bar({ roomActions: actions({ status: "abandoned" }) });
    expect(partsOf(html)).not.toContain("phase");
    expect(partsOf(html)).toContain("self");
  });

  it("a spectator keeps every door; the group still opens for them", () => {
    const html = bar({
      members: [HOST, person("me", { role: "spectator" }), ANA],
      roomActions: actions({ spectator: true }),
    });
    expect(partsOf(html)).toEqual([
      "back",
      "room-name",
      "clock",
      "presence",
      "phase",
      "self",
    ]);
  });

  it("alone in the room there is no group to open", () => {
    const html = bar({ members: [SELF], roomActions: actions({ solo: true }) });
    expect(partsOf(html)).toEqual([
      "back",
      "room-name",
      "clock",
      "phase",
      "self",
    ]);
  });

  it("you are a square, everyone else is round, and you are not in the group", () => {
    const html = bar();
    const self = partHtml(html, "self");
    const group = partHtml(html, "presence");
    expect(self).toContain('data-shape="square"');
    expect(self).not.toContain('data-shape="round"');
    expect(group).toContain('data-shape="round"');
    expect(group).not.toContain('data-shape="square"');
    // Three others: Hana, Ana and Leo (away, a solver); never you.
    expect(group.match(/data-shape="round"/g)).toHaveLength(3);
  });

  it("every bar control carries the 44px hit area without growing the 36px row", () => {
    const html = bar();
    for (const part of ["room-name", "clock", "presence", "phase", "self"]) {
      const open = /<[a-z]+[^>]*>/.exec(partHtml(html, part))?.[0] ?? "";
      expect(open, part).toContain("hit-target-y");
    }
    expect(/<button[^>]*>/.exec(html)?.[0]).toContain("hit-target-y");
  });

  it("the group opens for every member, not only the host", () => {
    const html = bar();
    expect(partHtml(html, "presence")).toContain('aria-haspopup="dialog"');
  });
});

describe("the doors' panels", () => {
  it("the room's name opens the facts, Invite and party mode", () => {
    const html = renderToStaticMarkup(
      <RoomPanel
        title="Sunday Mini"
        author="Ana Ramos"
        status="ongoing"
        checkCount={2}
        timer="12:36"
        shareUrl={ROOM_LINK}
        inviteCode="ABCD2345"
        link={undefined}
        onEnterParty={() => {}}
      />,
    );
    expect(html).toContain("Sunday Mini");
    expect(html).toContain(Copy.room.facts.byline({ author: "Ana Ramos" }));
    expect(html).toContain(Copy.check.count({ count: 2 }));
    expect(html).toContain(Copy.room.menu.invite);
    expect(html).toContain(Copy.party.name);
  });

  it("an ended room's name offers no invite", () => {
    const html = renderToStaticMarkup(
      <RoomPanel
        title="Sunday Mini"
        author={null}
        status="abandoned"
        checkCount={0}
        timer="12:36"
        shareUrl={ROOM_LINK}
        inviteCode="ABCD2345"
        link={undefined}
        onEnterParty={() => {}}
      />,
    );
    expect(html).toContain(Copy.room.ended);
    expect(html).not.toContain(Copy.room.menu.invite);
  });

  it("the clock's door shows a spectator the facts only", () => {
    const html = renderToStaticMarkup(
      <ClockPanel
        timer="12:36"
        actions={actions({ spectator: true })}
        admin={admin}
        hostHere={true}
      />,
    );
    expect(html).toContain("12:36");
    expect(html).not.toContain(Copy.check.action);
    expect(html).not.toContain(Copy.room.endGame.action);
  });

  it("End game is quiet in the clock's door; the red lives only in its confirm", () => {
    const html = renderToStaticMarkup(
      <ClockPanel
        timer="12:36"
        actions={actions()}
        admin={admin}
        hostHere={true}
      />,
    );
    const end = /<button[^>]*>(?=[^<]*End game)/.exec(html)?.[0] ?? "";
    expect(end).toContain('data-variant="ghost"');
    expect(html).not.toContain('data-variant="destructive"');
  });

  it("the people panel draws you as a square, everyone else round; Go to only where a cursor stands; Remove for the host only", () => {
    const render = (hostHere: boolean) =>
      renderToStaticMarkup(
        <PeoplePanel
          members={[HOST, SELF, ANA, LEO]}
          selfId="me"
          isDark={false}
          hostHere={hostHere}
          goToTargets={new Set(["ana"])}
          onGoTo={() => {}}
          onRemove={() => {}}
        />,
      );
    const solver = render(false);
    expect(solver.match(/data-shape="square"/g)).toHaveLength(1);
    expect(solver.match(/data-shape="round"/g)).toHaveLength(3);
    expect(solver).toContain(Copy.room.you);
    expect(
      solver.match(new RegExp(`>${Copy.room.roster.goTo}<`, "g")),
    ).toHaveLength(1);
    expect(solver).not.toContain(Copy.room.roster.remove.action);
    const host = render(true);
    // Everyone but you.
    expect(
      host.match(new RegExp(`>${Copy.room.roster.remove.action}<`, "g")),
    ).toHaveLength(3);
  });

  it("your panel: your name and colour, solving settings, keyboard shortcuts, settings; no theme", () => {
    const html = renderToStaticMarkup(
      <MePanel
        self={SELF}
        isDark={false}
        spectator={false}
        onShortcuts={() => {}}
        onSettings={() => {}}
      />,
    );
    expect(html).toContain(SELF.name);
    expect(html).toContain('data-shape="square"');
    expect(html).toContain(Copy.settings.solving.skipFilled.title);
    expect(html).toContain(Copy.settings.solving.backspace.title);
    expect(html).toContain(Copy.keyboard.title);
    expect(html).toContain(Copy.settings.title);
    expect(html).not.toContain(Copy.settings.appearance.title);
    expect(html).not.toContain(Copy.settings.appearance.dark);
  });

  it("no door carries a stub: nothing the room cannot do today is offered", () => {
    const html = [
      bar(),
      renderToStaticMarkup(
        <RoomPanel
          title="Sunday Mini"
          author={null}
          status="ongoing"
          checkCount={0}
          timer="12:36"
          shareUrl={ROOM_LINK}
          inviteCode="ABCD2345"
          link={undefined}
          onEnterParty={() => {}}
        />,
      ),
      renderToStaticMarkup(
        <ClockPanel
          timer="12:36"
          actions={actions()}
          admin={admin}
          hostHere={true}
        />,
      ),
      renderToStaticMarkup(
        <PeoplePanel
          members={[HOST, SELF, ANA]}
          selfId="me"
          isDark={false}
          hostHere={true}
          goToTargets={new Set(["ana"])}
          onGoTo={() => {}}
          onRemove={() => {}}
        />,
      ),
      renderToStaticMarkup(
        <MePanel
          self={SELF}
          isDark={false}
          spectator={false}
          onShortcuts={() => {}}
          onSettings={() => {}}
        />,
      ),
    ].join("");
    expect(html).not.toMatch(
      /not built|on a tv|next puzzle|notifications|follow|point at|reveal|give us one|leave room/i,
    );
  });
});

// The bar holds still from the loading shell to a finished room (e2e/src/roomLayout.spec.ts): the
// right-hand cluster's three holds (the group, the phase slot, you) stand at fixed widths from the
// first frame, filled or not, and the clock's mark sits in a box of one size whatever it shows,
// so nothing arriving at connect or at the finish moves anything already drawn.
function holds(html: string): string[] {
  return [...html.matchAll(/<[a-z]+[^>]*data-hold="([a-z]+)"[^>]*>/g)].map(
    (m) => m[0].replace(/\sdata-part="[^"]*"/, ""),
  );
}

function markBox(html: string): string {
  return /<span[^>]*data-part="clock-mark"[^>]*>/.exec(html)?.[0] ?? "";
}

describe("the bar reserves its right-hand cluster from the loading shell on", () => {
  const shell = renderToStaticMarkup(<GameToolbarSkeleton />);
  const connecting = bar({
    members: [],
    selfId: "me",
    roomActions: actions({ sync: "connecting" }),
  });
  const connected = bar();
  const solved = bar({ roomActions: actions({ status: "completed" }) });
  const ended = bar({ roomActions: actions({ status: "abandoned" }) });
  const alone = bar({ members: [SELF], roomActions: actions({ solo: true }) });

  const pencilOn = bar({ pencil: { on: true, onToggle: () => {} } });

  it("holds the group, the phase slot, pencil and you, in that order, in every state", () => {
    for (const html of [
      shell,
      connecting,
      connected,
      solved,
      ended,
      alone,
      pencilOn,
    ]) {
      expect(
        [...html.matchAll(/data-hold="([a-z]+)"/g)].map((m) => m[1]),
      ).toEqual(["group", "phase", "pencil", "self"]);
    }
  });

  it("each hold has one fixed size, the same in the shell, connecting, connected, solved and ended", () => {
    const first = holds(shell);
    for (const html of [
      connecting,
      connected,
      solved,
      ended,
      alone,
      pencilOn,
    ]) {
      expect(holds(html)).toEqual(first);
    }
    for (const h of first) expect(h).toMatch(/\bw-\[|\bsize-/);
    expect(first.join(" ")).not.toMatch(/min-w|max-w/);
  });

  it("the clock's mark sits in one box whether it is a dot, a grey dot, a check or nothing", () => {
    const box = markBox(connected);
    expect(box).toContain("size-3.5");
    for (const html of [connecting, solved, ended]) {
      expect(markBox(html)).toEqual(box);
    }
  });

  it("the clock rides beside the room's name and the cluster takes the slack, so a growing clock moves nothing", () => {
    // The clock comes straight after the name; the cluster pushes itself to the far end.
    const order = partsOf(connected);
    expect(order.slice(0, 3)).toEqual(["back", "room-name", "clock"]);
    const cluster =
      /<div[^>]*data-part="doors"[^>]*>/.exec(connected)?.[0] ?? "";
    expect(cluster).toContain("ml-auto");
    expect(cluster).toContain("shrink-0");
    // The name never grows to fill the row, so the clock's start is the name's end.
    const name =
      /<div[^>]*data-part="name-hold"[^>]*>/.exec(connected)?.[0] ?? "";
    expect(name).not.toContain("flex-1");
  });

  it("the shell draws the same cluster markers the bar does", () => {
    expect(shell).toContain('data-part="doors"');
    expect(holds(shell)).toEqual(holds(connected));
  });
});

describe("the pencil toggle sits beside your square (D33)", () => {
  const toggle = (html: string) => partHtml(html, "pencil");

  it("is a toggle with a label from copy and aria-pressed that follows the mode", () => {
    const off = toggle(bar({ pencil: { on: false, onToggle: () => {} } }));
    const on = toggle(bar({ pencil: { on: true, onToggle: () => {} } }));
    expect(off).toContain(`aria-label="${Copy.solve.pencil.name}"`);
    expect(off).toContain('aria-pressed="false"');
    expect(on).toContain('aria-pressed="true"');
  });

  it("wears graphite when on, and only then", () => {
    expect(toggle(bar({ pencil: { on: true, onToggle: () => {} } }))).toContain(
      "pencil-on",
    );
    expect(
      toggle(bar({ pencil: { on: false, onToggle: () => {} } })),
    ).not.toContain("pencil-on");
  });

  it("is absent where the room passes no pencil (a spectator, a finished room), its hold kept", () => {
    const html = bar({ pencil: null });
    expect(toggle(html)).toBe("");
    expect(html).toContain('data-hold="pencil"');
  });
});

describe("the keys button stands before pencil (design/solve/FRAME.md W8)", () => {
  const pencil = { on: false, onToggle: () => {} };
  const keys = (on: boolean) => ({ on, onToggle: () => {} });
  const button = (html: string) => partHtml(html, "keys");

  it("says what a press does", () => {
    const away = button(bar({ pencil, keys: keys(false) }));
    expect(away).toContain(`aria-label="${Copy.solve.keys.show}"`);
    // The label is the whole of it: with a pressed state too, it would be heard as "Hide keys, pressed".
    expect(away).not.toContain("aria-pressed");
    const there = button(bar({ pencil, keys: keys(true) }));
    expect(there).toContain(`aria-label="${Copy.solve.keys.hide}"`);
    expect(there).not.toContain("aria-pressed");
  });

  it("is absent unless the room passes it, and holds no place in the bar", () => {
    expect(button(bar({ pencil }))).toBe("");
    expect(holds(bar({ pencil, keys: keys(true) }))).toEqual(
      holds(bar({ pencil })),
    );
  });
});
