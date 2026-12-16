// The home's room card names the room, its people and its age. It never names the person's own
// seat: no role badge, and "Spectator" is never a visible word (copy/rooms.yaml bans it). The
// spoken label says the room and whether it is solved or ended, which is what a tap opens.
import { Copy } from "@crossy/copy/web";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoomCard } from "./Home";
import type { GameSummary, Role } from "./homeData";

const NOW = new Date("2026-12-16T12:00:00.000Z");

function game(role: Role, terminal: "live" | "solved" | "ended"): GameSummary {
  return {
    gameId: `g-${role}-${terminal}`,
    name: "Saturday",
    role,
    createdAt: "2026-12-15T12:00:00.000Z",
    createdBy: "u-wren",
    memberCount: 2,
    members: [
      { userId: "u-wren", name: "Wren", avatarUrl: null, role: "host" },
      { userId: "u-idris", name: "Idris", avatarUrl: null, role },
    ],
    inviteCode: "ABCDEFGH",
    completedAt: terminal === "solved" ? "2026-12-16T11:00:00.000Z" : null,
    abandonedAt: terminal === "ended" ? "2026-12-16T11:00:00.000Z" : null,
    lastActivityAt: "2026-12-16T10:00:00.000Z",
    puzzle: {
      puzzleId: "p",
      rows: 3,
      cols: 3,
      title: "Saturday",
      mask: ["...", ".#.", "..."],
    },
  };
}

/** The card's visible words: tags and attribute values dropped. */
function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}

describe("a room card shows no seat", () => {
  const roles: Role[] = ["host", "solver", "spectator"];
  const kinds = [
    ["live", "live"],
    ["row", "live"],
    ["row", "ended"],
    ["recent", "solved"],
  ] as const;
  for (const role of roles)
    for (const [kind, terminal] of kinds)
      it(`${role}, ${kind} card of a ${terminal} room`, () => {
        const html = renderToStaticMarkup(
          <RoomCard
            game={game(role, terminal)}
            now={NOW}
            onOpen={() => {}}
            selfId="u-idris"
            kind={kind}
          />,
        );
        const text = visibleText(html);
        expect(text).toContain("Saturday");
        for (const seat of ["Host", "Solver", "Spectator", "Player"])
          expect(text, seat).not.toMatch(new RegExp(`\\b${seat}\\b`));
        // Not in the spoken label either: the label is the room and its state.
        expect(html.toLowerCase()).not.toContain("spectator");
      });

  it("the spoken label is the room and its state", () => {
    const html = renderToStaticMarkup(
      <RoomCard
        game={game("spectator", "ended")}
        now={NOW}
        onOpen={() => {}}
        selfId="u-idris"
        kind="row"
      />,
    );
    expect(html).toContain(
      `aria-label="${Copy.rooms.card.label({ title: "Saturday", state: "ended" })}"`,
    );
  });
});
