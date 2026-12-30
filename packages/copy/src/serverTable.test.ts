// The server table's proof (docs/design/copy-catalog.md §6, "Web, extension and servers"): the
// first surfaces that ship to the server are the words on and under a shared picture and the title
// labels; then the pages and the alert the servers
// render for a person (§8). The server reads exactly those and nothing only a client shows, which
// `pnpm typecheck` enforces through the expect-error lines.
import { describe, expect, it } from "vitest";
import { Copy as Server } from "../generated/server";
import { Copy as Web } from "../generated/web";

describe("@crossy/copy/server", () => {
  it("carries what a shared picture says and the title labels", () => {
    expect(Server.share.card.untitled({ cols: 15, rows: 15 })).toBe(
      "15 × 15 crossword",
    );
    expect(Server.common.someone).toBe("Someone");
    expect(Server.titles.oneHitWonder.label).toBe("The one-hit wonder");
    expect(Server.titles.saboteur.detail({ count: 1 })).toBe(
      "Typed over 1 square we had right",
    );
  });

  it("says how long a puzzle took as a crew's own record does", () => {
    const { brief, hoursMinutes } = Web.crews.time;
    const { time } = Server.share;
    expect(time.underMinute).toBe(brief.underMinute);
    expect(time.minutes({ count: 41 })).toBe(brief.minutes({ count: 41 }));
    expect(time.hours({ count: 2 })).toBe(brief.hours({ count: 2 }));
    const both = { hours: "1 hr", minutes: "20 min" };
    expect(time.hoursMinutes(both)).toBe(hoursMinutes(both));
  });

  it("counts people who were the same thing with the ceremony's own number words", () => {
    for (let n = 2; n <= 9; n += 1)
      expect(Server.share.kinds.numeral({ digit: `d${n}` })).toBe(
        Web.endgame.numeral({ digit: `d${n}` }),
      );
  });

  it("calls one person of a kind what every screen calls them", () => {
    for (const [kind, { name }] of Object.entries(Server.personality))
      expect(
        Server.share.kinds[kind as keyof typeof Server.personality]({
          count: 1,
          amount: "",
        }),
      ).toBe(name);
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
    // @ts-expect-error nothing of the panel is the server's
    expect(Server.analysis).toBeUndefined();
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

  it("keeps what a link says under its picture off web", () => {
    // @ts-expect-error what everyone was like, in a sentence, is the link preview's
    expect(Web.share.kinds).toBeUndefined();
  });
});
