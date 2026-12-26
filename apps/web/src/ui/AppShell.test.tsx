// The sidebar's recent rooms. Ended rooms are no shelf of their own beside the solved ones: they
// fold into one quiet "N ended rooms" disclosure, the same words the home uses
// (rooms.section.endedCount), while the solved shelves keep their headers.
//
// And its foot: the profile is one plain row, whoever is signed in.
import { Copy } from "@crossy/copy/web";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { IdentitySession } from "../identity";
import { AccountRow, RecentGamesList } from "./AppShell";
import type { GameSummary } from "./homeData";

const NOW = new Date("2026-12-16T12:00:00.000Z");

function game(
  gameId: string,
  over: Partial<Pick<GameSummary, "completedAt" | "abandonedAt">> = {},
): GameSummary {
  return {
    gameId,
    name: gameId,
    role: "host",
    createdAt: "2026-12-01T12:00:00.000Z",
    createdBy: "u",
    memberCount: 1,
    completedAt: null,
    abandonedAt: null,
    lastActivityAt: "2026-12-02T12:00:00.000Z",
    puzzle: { puzzleId: "p", rows: 3, cols: 3, title: null, mask: ["..."] },
    ...over,
  };
}

function render(games: GameSummary[]): string {
  return renderToStaticMarkup(
    <SidebarProvider>
      <TooltipProvider>
        <RecentGamesList
          games={games}
          activeGameId={null}
          onOpen={() => {}}
          now={NOW}
        />
      </TooltipProvider>
    </SidebarProvider>,
  );
}

describe("the sidebar's ended rooms", () => {
  const games = [
    game("Live"),
    game("Solved long ago", { completedAt: "2026-11-01T12:00:00.000Z" }),
    game("Ended one", { abandonedAt: "2026-12-10T12:00:00.000Z" }),
    game("Ended two", { abandonedAt: "2026-12-11T12:00:00.000Z" }),
  ];

  it("fold into the N ended rooms disclosure, not an Ended shelf", () => {
    const html = render(games);
    expect(html).toContain(Copy.rooms.section.endedCount({ count: 2 }));
    expect(html).not.toContain(`>${Copy.rooms.section.ended}<`);
  });

  it("the solved shelf keeps its header", () => {
    expect(render(games)).toContain(`>${Copy.rooms.section.archive}<`);
  });

  it("no ended rooms, no disclosure", () => {
    expect(render(games.slice(0, 2))).not.toContain(
      Copy.rooms.section.endedCount({ count: 0 }),
    );
  });
});

describe("the profile row", () => {
  const person: IdentitySession = {
    userId: "u",
    displayName: "Johnny Crossy",
    isAnonymous: false,
    avatarUrl: null,
  };
  const row = (session: IdentitySession | null): string => {
    const html = renderToStaticMarkup(
      <SidebarProvider>
        <TooltipProvider>
          <AccountRow
            routeKind="home"
            session={session}
            onSignOut={() => {}}
            onSettings={() => {}}
          />
        </TooltipProvider>
      </SidebarProvider>,
    );
    // The first button is the open sidebar's row, the second the rail's picture.
    const buttons = html.match(/<button.*?<\/button>/gs)!;
    expect(buttons).toHaveLength(2);
    return buttons[0]!;
  };
  const words = (html: string): string[] =>
    html
      .replace(/<[^>]*>/g, "\n")
      .split("\n")
      .filter((word) => word !== "");
  const box = (html: string): string => /class="([^"]*)"/.exec(html)![1]!;

  it("is one button: the picture, the name, the menu's icon", () => {
    const html = row(person);
    expect(words(html)).toEqual([
      "J",
      "Johnny Crossy",
      Copy.shell.account.title,
    ]);
    expect(html).toContain('data-slot="avatar"');
    expect(html).toContain("<svg");
    expect(html).toContain('aria-haspopup="menu"');
  });

  it("has no box of its own: the game rows' height and corners, on the sidebar's ground", () => {
    const classes = box(row(person)).split(" ");
    expect(classes).toEqual(expect.arrayContaining(["h-6", "rounded-3"]));
    expect(classes).not.toContain("border");
    expect(classes).not.toContain("bg-panel");
  });

  it("a guest with a name has Guest beside it", () => {
    expect(
      words(row({ ...person, displayName: "Ada", isAnonymous: true })),
    ).toEqual(["A", "Ada", Copy.common.guest, Copy.shell.account.title]);
  });

  it("a guest called Guest is told so once", () => {
    expect(
      words(
        row({ ...person, displayName: Copy.common.guest, isAnonymous: true }),
      ),
    ).toEqual(["G", Copy.common.guest, Copy.shell.account.title]);
  });

  it("keeps its box before anybody is known, and before their name is", () => {
    const settled = box(row(person));
    expect(box(row(null))).toBe(settled);
    expect(words(row(null))).toContain(Copy.shell.account.you);
    expect(box(row({ ...person, displayName: "" }))).toBe(settled);
  });
});
