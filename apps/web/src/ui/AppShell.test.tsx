// The sidebar's recent rooms. Ended rooms are no shelf of their own beside the solved ones: they
// fold into one quiet "N ended rooms" disclosure, the same words the home uses
// (rooms.section.endedCount), while the solved shelves keep their headers.
import { Copy } from "@crossy/copy/web";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RecentGamesList } from "./AppShell";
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
