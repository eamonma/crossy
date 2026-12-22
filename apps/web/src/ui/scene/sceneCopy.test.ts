// The Scene pages' words (copy/arrival.yaml, join.yaml, site.yaml): the ones the signed-out pages
// read, present in the web table, with no eyebrow over any heading and no line under the landing's.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";

describe("the Scene pages' copy", () => {
  it("leads the landing with one line, and nothing over or under it", () => {
    expect(Copy.arrival.welcome.headline).toBe(
      "Bring a crossword and a few friends.",
    );
    // @ts-expect-error no eyebrow over the landing's headline
    expect(Copy.arrival.welcome.kicker).toBeUndefined();
    // @ts-expect-error no label over the landing's sign-in buttons
    expect(Copy.arrival.welcome.start).toBeUndefined();
  });

  it("invites with the room's own words, and offers a guest only where one can watch", () => {
    expect(Copy.join.invite.title).toBe("Solve this one together.");
    expect(Copy.join.invite.body).toBe(
      "Your friends have this puzzle open. Sign in to join them.",
    );
    expect(Copy.join.invite.bodyGuest).toBe(
      "Your friends have this puzzle open. Sign in to join them, or watch as a guest.",
    );
    expect(Copy.join.invite.bodyWithoutCode).toBe(
      "This link opens a room, but there is no invite in the link. Sign in to open the room if you’ve already joined. If you haven’t, ask your friends for the invite link.",
    );
    // @ts-expect-error no eyebrow over the invite's heading
    expect(Copy.join.invite.kicker).toBeUndefined();
  });

  it("names the other device where the email link opened on the wrong one", () => {
    expect(Copy.arrival.confirm.otherDevice.title).toBe(
      "Finish on the other device",
    );
    expect(Copy.arrival.confirm.app.title).toBe("Almost there");
  });

  it("describes the site with the landing's own line", () => {
    expect(Copy.site.description).toBe(
      "Bring a crossword and a few friends. Upload a puzzle, send the link, and solve it together.",
    );
    expect(Copy.site.image.alt).toContain(
      "Bring a crossword and a few friends.",
    );
    expect(Copy.site.image.alt).not.toContain("together, live");
    expect(Copy.site.ios.description).toBe(
      "Crossy for iPhone is in beta. Get it through TestFlight.",
    );
  });

  it("never says the same grid or the same time", () => {
    const pages = [
      Copy.arrival.welcome.headline,
      Copy.join.invite.body,
      Copy.join.invite.bodyGuest,
      Copy.join.invite.bodyWithoutCode,
      Copy.site.description,
      Copy.site.image.alt,
      Copy.site.ios.description,
    ];
    for (const line of pages) expect(line).not.toMatch(/same (grid|time)/);
  });
});
