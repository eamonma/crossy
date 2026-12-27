// The server table's proof (docs/design/copy-catalog.md §6, "Web, extension and servers"): the
// first surfaces that ship to the server are the share card's words, the headline numbers it
// shares with the analysis panel, and the title labels; then the pages and the alert the servers
// render for a person (§8). The server reads exactly those and nothing only a client shows, which
// `pnpm typecheck` enforces through the expect-error lines.
import { describe, expect, it } from "vitest";
import { Copy as Server } from "../generated/server";
import { Copy as Web } from "../generated/web";

describe("@crossy/copy/server", () => {
  it("carries the share card's words, the stats it shares with the panel, and the title labels", () => {
    expect(Server.share.card.time).toBe("Active time");
    expect(Server.analysis.stats.sittings({ count: 3 })).toBe("3 sittings");
    expect(Server.common.someone).toBe("Someone");
    expect(Server.share.card.solvedBy).toBe("Solved by");
    expect(
      Server.share.card.byline({ author: "Ana", cols: 15, rows: 15 }),
    ).toBe("by Ana · 15×15");
    expect(Server.share.card.solvers({ count: 1 })).toBe("1 solver");
    expect(Server.share.card.squares({ count: 1225 })).toBe("1,225 squares");
    expect(Server.titles.oneHitWonder.label).toBe("The one-hit wonder");
    expect(Server.titles.saboteur.detail({ count: 1 })).toBe(
      "Typed over 1 square we had right",
    );
  });

  it("says an invitation on a lock screen as the card on home says it", () => {
    const puzzle = { name: "Maya", title: "Tuesday Mini" };
    expect(Server.notifications.started(puzzle)).toBe(
      "Maya started Tuesday Mini",
    );
    expect(Server.notifications.started(puzzle)).toBe(
      Web.crews.invitation.started(puzzle),
    );
    expect(Server.notifications.making({ name: "Maya" })).toBe(
      Web.crews.invitation.making({ name: "Maya" }),
    );
    const crew = { name: "Maya", crew: "Sunday crew" };
    expect(Server.notifications.asked(crew)).toBe(
      Web.crews.invitation.asked(crew),
    );
    expect(Server.notifications.askedUnnamed({ name: "Maya" })).toBe(
      Web.crews.invitation.askedUnnamed({ name: "Maya" }),
    );
    expect(Server.common.someone).toBe(Web.common.someone);
    expect(Server.common.untitledRoom({ cols: 5, rows: 6 })).toBe(
      Web.common.untitledRoom({ cols: 5, rows: 6 }),
    );
  });

  it("says a question about a clue as the apps do", () => {
    for (const direction of ["across", "down"]) {
      const clue = { number: 36, direction };
      expect(Server.notifications.clue.title({ name: "Greg", ...clue })).toBe(
        Web.asking.asked({ names: "Greg", label: Web.solve.clueName(clue) }),
      );
    }
  });

  it("leaves out what only a client shows", () => {
    // @ts-expect-error the panel's loading line is not the server's
    expect(Server.analysis.loading).toBeUndefined();
    // @ts-expect-error the Share card button is the clients'
    expect(Server.share.card.action).toBeUndefined();
    // @ts-expect-error the completed room's chrome never reaches the server
    expect(Server.completion.panelView).toBeUndefined();
    // @ts-expect-error a failed join's sentence is the apps'; the server's invite pages say less
    expect(Server.join.error).toBeUndefined();
    // @ts-expect-error Sign out is never on a page the server renders
    expect(Server.common.signOut).toBeUndefined();
  });

  it("carries the words of the pages and alerts the servers render for a person", () => {
    expect(Server.common.appName).toBe("Crossy");
    expect(Server.common.page.tooManyRequests).toBe(
      "Too many requests. Wait a moment and try again.",
    );
    expect(Server.share.page.description({ company: "solo" })).toBe(
      "Solved on Crossy.",
    );
    expect(Server.share.page.description({ company: "together" })).toBe(
      "Solved together on Crossy.",
    );
    expect(Server.share.page.tabTitle({ title: "Mini" })).toBe("Mini · Crossy");
    expect(Server.join.link.body({ code: "ABCD2345" })).toBe(
      "Open this link on a device with Crossy, or join with the code ABCD2345.",
    );
    expect(Server.completion.solved({ company: "together" })).toBe(
      "Solved together",
    );
    expect(Server.completion.alert.unnamedRoom).toBe(
      "Your crossword is complete",
    );
  });

  it("keeps the server's pages off the apps", () => {
    // @ts-expect-error the share page's words are the server's
    expect(Web.share.page).toBeUndefined();
    // @ts-expect-error the invite link's preview is the server's
    expect(Web.join.link).toBeUndefined();
  });

  it("keeps the link preview's summary parts off web, which never draws that variant", () => {
    // @ts-expect-error share.card.solvers is server only
    expect(Web.share.card.solvers).toBeUndefined();
    expect(Web.share.card.solvedBy).toBe(Server.share.card.solvedBy);
  });
});
