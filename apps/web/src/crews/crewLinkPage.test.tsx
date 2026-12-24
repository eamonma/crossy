// @vitest-environment happy-dom
// The page behind a crew's link (PROTOCOL.md section 12d, "The link"): every answer the API can give,
// for someone signed out, a guest and an account, and what is asked of the server for each.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrewLinkView } from "@crossy/protocol";
import { App } from "../App";
import { createMockIdentity } from "../identity";
import type { Identity } from "../identity";
import { crew, maya, show, stubApi } from "./crews.test-util";
import type { Answers, Screen } from "./crews.test-util";

const TOKEN = "Zk3_9-abcdefghijklmnop";
const READ = `GET /crews/link/${TOKEN}`;
const VIEW: CrewLinkView = {
  name: "Sunday crew",
  people: [
    { name: "Maya Lindqvist", slot: 0 },
    { name: "Theo", slot: 1 },
  ],
  full: false,
};
const CONFIG = {
  supabaseUrl: "",
  supabasePublishableKey: "",
  apiBase: "https://api.test",
  guestsEnabled: true,
  turnstileSiteKey: "k",
};
const GUEST = createMockIdentity({
  initialSession: {
    userId: "g",
    displayName: "Guest",
    isAnonymous: true,
    avatarUrl: null,
  },
});

let screen: Screen | null = null;
afterEach(async () => {
  await screen?.close();
  screen = null;
  vi.unstubAllGlobals();
});
async function openLink(
  identity: Identity,
  answers: Answers,
  token = TOKEN,
): Promise<{ page: Screen; calls: string[] }> {
  const { calls } = stubApi(answers);
  window.history.replaceState({}, "", `/crew/${token}`);
  screen = await show(<App config={CONFIG} identity={identity} />);
  return { page: screen, calls };
}
const signedOut = () => createMockIdentity();
const refused = (status: number, error: string) => ({
  status,
  json: { error, message: "" },
});

describe("a crew's link, opened", () => {
  it("signed out: who is in it by name, a gold chair, and that signing in does not join", async () => {
    const { page, calls } = await openLink(signedOut(), {
      [READ]: { json: VIEW },
    });
    expect(page.text()).toContain("You’re invited to a crew.");
    expect(page.text()).toContain("Sunday crew is Maya Lindqvist and Theo.");
    expect(page.text()).toContain("Sign in to join the crew.");
    expect(page.find("Continue with Apple")).toBeDefined();
    // A guest seat is no use to a crew, so none is offered.
    expect(page.text()).not.toContain("Watch as a guest");
    expect(page.find("Join crew")).toBeUndefined();
    expect(page.host.querySelectorAll('[data-chair="yours"]')).toHaveLength(1);
    expect(calls).toEqual([READ]);
  });

  it("on an iPhone the link can go to the app, and nowhere else is there one to go to", async () => {
    for (const [agent, has] of [
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)", true],
      ["Mozilla/5.0 (X11; Linux x86_64)", false],
    ] as const) {
      vi.stubGlobal("navigator", { ...navigator, userAgent: agent });
      const { page } = await openLink(signedOut(), { [READ]: { json: VIEW } });
      const link = page.host.querySelector(`a[href="crossy://crew/${TOKEN}"]`);
      expect(link !== null).toBe(has);
      // The address holds the token, so nothing about the press is recorded.
      if (has) expect(link!.closest(".ph-no-capture")).not.toBeNull();
      await page.close();
    }
  });

  it("as a guest: why an account is needed", async () => {
    const { page } = await openLink(GUEST, { [READ]: { json: VIEW } });
    expect(page.text()).toContain("You’re using Crossy as a guest.");
    expect(page.find("Continue with Apple")).toBeDefined();
  });

  it("after signing in on the page: Join, and nothing joined yet", async () => {
    const identity = signedOut();
    const { page, calls } = await openLink(identity, {
      [READ]: { json: VIEW },
    });
    await page.press("Continue with Apple");
    expect(page.find("Join crew")).toBeDefined();
    expect(calls.filter((call) => call.startsWith("POST"))).toEqual([]);
  });

  it("joins, hears that crews are on now, and opens the crew", async () => {
    // Crews were off for this account until it was in one.
    const identity = createMockIdentity({
      features: ["crews"],
      initialSession: {
        userId: "maya",
        displayName: "Maya",
        isAnonymous: false,
        avatarUrl: null,
      },
    });
    let sent: unknown;
    const { page, calls } = await openLink(identity, {
      [READ]: { json: VIEW },
      "POST /crews/join": (body) => {
        sent = body;
        return { json: { crewId: "c1" } };
      },
      "GET /crews": { json: { crews: [crew()] } },
      "GET /games": { json: { games: [] } },
      "GET /crews/c1": {
        json: { crew: crew(), link: "x", games: [], nextBefore: null },
      },
    });
    await page.press("Join crew");
    expect(sent).toEqual({ token: TOKEN });
    expect(window.location.pathname).toBe("/crews/c1");
    expect(calls).toContain("GET /crews/c1");
    expect(page.host.querySelector("h1")?.textContent).toBe("Sunday crew");
  });

  it("with every chair taken: no gold chair, and still a way in for someone who has one", async () => {
    const { page } = await openLink(maya(), {
      [READ]: { json: { ...VIEW, full: true } },
      "POST /crews/join": refused(422, "CREW_FULL"),
    });
    expect(page.text()).toContain("This crew is full.");
    expect(page.host.querySelector('[data-chair="yours"]')).toBeNull();
    await page.press("Open crew page");
    expect(page.text()).toContain("This crew is full.");
  });

  it.each([
    [410, "CREW_LINK_REPLACED", "This link no longer works."],
    [404, "CREW_LINK_NOT_FOUND", "This crew link doesn’t work."],
  ])("answered %i %s: says so, with one way on", async (status, code, says) => {
    const { page } = await openLink(signedOut(), {
      [READ]: refused(status, code),
    });
    expect(page.text()).toContain(says);
    expect(page.find("Go to Crossy")).toBeDefined();
    expect(page.find("Continue with Apple")).toBeUndefined();
  });

  it("refused to someone removed from the crew, once they press Join", async () => {
    const { page } = await openLink(maya(), {
      [READ]: { json: VIEW },
      "POST /crews/join": refused(403, "DENIED"),
    });
    await page.press("Join crew");
    expect(page.text()).toContain("You can’t join this crew.");
  });

  it("refused to someone in twenty crews, where they pressed", async () => {
    const { page } = await openLink(maya(), {
      [READ]: { json: VIEW },
      "POST /crews/join": refused(422, "CREW_LIMIT"),
    });
    await page.press("Join crew");
    expect(page.text()).toContain("You’re in 20 crews");
    expect(page.find("Join crew")).toBeDefined();
  });

  it("tries again when the server could not be reached", async () => {
    let up = false;
    const { page } = await openLink(signedOut(), {
      [READ]: () => (up ? { json: VIEW } : { status: 503, json: {} }),
    });
    expect(page.text()).toContain("The crew link didn’t load.");
    up = true;
    await page.press("Try again");
    expect(page.text()).toContain("You’re invited to a crew.");
  });

  it("does not send an address that could not be a link", async () => {
    const { page, calls } = await openLink(signedOut(), {}, "half-a-tok");
    expect(page.text()).toContain("This crew link doesn’t work.");
    expect(calls).toEqual([]);
  });

  it("never prints its own address", async () => {
    const { page } = await openLink(signedOut(), { [READ]: { json: VIEW } });
    expect(document.documentElement.outerHTML).not.toContain(TOKEN);
    expect(page.text()).not.toContain("/crew/");
  });
});
