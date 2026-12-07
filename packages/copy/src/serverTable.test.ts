// The server table's proof (docs/design/copy-catalog.md §6, "Web, extension and servers"): the
// first surfaces that ship to the server are the share card's words, the headline numbers it
// shares with the analysis panel, and the title labels. The server reads exactly those and
// nothing only a client shows, which `pnpm typecheck` enforces through the expect-error lines.
import { describe, expect, it } from "vitest";
import { Copy as Server } from "../generated/server";
import { Copy as Web } from "../generated/web";

describe("@crossy/copy/server", () => {
  it("carries the share card's words, the stats it shares with the panel, and the title labels", () => {
    expect(Server.analysis.stats.time).toBe("Active time");
    expect(Server.analysis.stats.sittings({ count: 3 })).toBe("3 sittings");
    expect(Server.analysis.unknownSolver).toBe("A solver");
    expect(Server.share.card.solvedBy).toBe("Solved by");
    expect(
      Server.share.card.byline({ author: "Ana", cols: 15, rows: 15 }),
    ).toBe("by Ana · 15×15");
    expect(Server.share.card.solvers({ count: 1 })).toBe("1 solver");
    expect(Server.share.card.squares({ count: 1225 })).toBe("1,225 squares");
    expect(Server.titles.oneHitWonder.label).toBe("The one-hit wonder");
    expect(Server.titles.saboteur.detail({ count: 1 })).toBe(
      "Overwrote 1 correct square",
    );
  });

  it("leaves out what only a client shows", () => {
    // @ts-expect-error the panel's loading line is not the server's
    expect(Server.analysis.loading).toBeUndefined();
    // @ts-expect-error the Share card button is the clients'
    expect(Server.share.card.action).toBeUndefined();
    // @ts-expect-error the completed room's chrome never reaches the server
    expect(Server.completion).toBeUndefined();
  });

  it("keeps the link preview's summary parts off web, which never draws that variant", () => {
    // @ts-expect-error share.card.solvers is server only
    expect(Web.share.card.solvers).toBeUndefined();
    expect(Web.share.card.solvedBy).toBe(Server.share.card.solvedBy);
  });
});
