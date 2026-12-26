// The path router's contract: paths select surfaces, legacy query URLs keep working (old
// invite links are in the wild), and the dev/smoke overrides survive every link.
import { describe, expect, it } from "vitest";
import {
  canonicalHref,
  createHref,
  crewHref,
  crewPuzzlesHref,
  crewsHref,
  slopHref,
  waitingRoomHref,
  gameHref,
  homeHref,
  parseRoute,
  partyHref,
  playHref,
  preservedParams,
  puzzlesHref,
  settingsHref,
  studioNewHref,
  togglePartyHref,
} from "./nav";

const p = (search: string): URLSearchParams => new URLSearchParams(search);

describe("parseRoute (paths select the surface)", () => {
  it("opens home for a game address that cannot be decoded", () => {
    expect(parseRoute("/game/%", p(""))).toEqual({ kind: "home" });
    expect(parseRoute("/game/a%2Fb", p(""))).toEqual({
      kind: "game",
      gameId: "a/b",
    });
  });

  it("maps the path routes", () => {
    expect(parseRoute("/", p(""))).toEqual({ kind: "home" });
    expect(parseRoute("/puzzles", p(""))).toEqual({ kind: "puzzles" });
    expect(parseRoute("/new", p(""))).toEqual({ kind: "create" });
    expect(parseRoute("/settings", p(""))).toEqual({ kind: "settings" });
    expect(parseRoute("/studio", p(""))).toEqual({ kind: "studio" });
    expect(parseRoute("/studio/a%2Fb", p(""))).toEqual({
      kind: "studio",
      puzzleId: "a/b",
    });
    expect(parseRoute(studioNewHref(p("")), p(""))).toEqual({
      kind: "studio",
      starting: true,
    });
    // An address that cannot be decoded is the list, never a page that fails to render.
    expect(parseRoute("/studio/%", p(""))).toEqual({ kind: "studio" });
    expect(parseRoute("/game/g-1", p(""))).toEqual({
      kind: "game",
      gameId: "g-1",
    });
    // The magic-link landing: token_hash/type ride the query, read in the view, so the route
    // itself carries no fields.
    expect(parseRoute("/auth/confirm", p("?token_hash=x&type=email"))).toEqual({
      kind: "auth-confirm",
    });
  });

  it("carries the puzzle a new game is for, beside who it is with", () => {
    const href = createHref(p("?api=x"), { puzzleId: "p-1", crewId: "c-1" });
    expect(href).toBe("/new?api=x&crew=c-1&puzzle=p-1");
    expect(parseRoute("/new", p("?crew=c-1&puzzle=p-1"))).toEqual({
      kind: "create",
      crewId: "c-1",
      puzzleId: "p-1",
    });
    expect(parseRoute("/new", p("?puzzle="))).toEqual({ kind: "create" });
    expect(homeHref(p("?puzzle=p-1"))).toBe("/");
  });

  it("carries who a new game is with, and drops it from every other link", () => {
    const href = createHref(p("?api=x"), { crewId: "c-1" });
    expect(href).toBe("/new?api=x&crew=c-1");
    expect(parseRoute("/new", p("?api=x&crew=c-1"))).toEqual({
      kind: "create",
      crewId: "c-1",
    });
    expect(parseRoute("/new", p("?after=g-1"))).toEqual({
      kind: "create",
      afterGameId: "g-1",
    });
    expect(homeHref(p("?crew=c-1&after=g-1"))).toBe("/");
  });

  it("tells a crew's page from its link: one address is safe to show, the other lets people in", () => {
    expect(parseRoute("/crews", p(""))).toEqual({ kind: "crews" });
    expect(parseRoute("/crews/c-1", p(""))).toEqual({
      kind: "crews",
      crewId: "c-1",
    });
    expect(parseRoute("/crews/%", p(""))).toEqual({ kind: "crews" });
    const laid = crewPuzzlesHref("a/b", p("?api=x&crew=y"));
    expect(laid).toBe("/crews/a%2Fb/puzzles?api=x");
    expect(parseRoute("/crews/a%2Fb/puzzles", p("?api=x"))).toEqual({
      kind: "crews",
      crewId: "a/b",
      laid: true,
    });
    expect(parseRoute("/crew/abc", p(""))).toEqual({
      kind: "crew-link",
      token: "abc",
    });
    // No token is a link with a piece missing, and the page says so.
    expect(parseRoute("/crew", p(""))).toEqual({
      kind: "crew-link",
      token: "",
    });
    expect(crewsHref(p(""))).toBe("/crews");
    expect(crewHref("a/b", p("?api=http://a&code=X"))).toBe(
      "/crews/a%2Fb?api=http%3A%2F%2Fa",
    );
  });

  it("tells where a puzzle is asked for from a waiting room's link", () => {
    expect(parseRoute("/slop", p(""))).toEqual({ kind: "slop" });
    expect(parseRoute("/slop/", p(""))).toEqual({ kind: "slop" });
    expect(parseRoute("/slop", p("?crew=c1"))).toEqual({
      kind: "slop",
      crewId: "c1",
    });
    expect(slopHref(p("?api=x"), "c1")).toBe("/slop?api=x&crew=c1");
    expect(parseRoute("/slop/abc", p(""))).toEqual({
      kind: "slop-link",
      token: "abc",
    });
    // Not an encoding: a link that is no link, and the page says so.
    expect(parseRoute("/slop/%", p(""))).toEqual({
      kind: "slop-link",
      token: "",
    });
    expect(slopHref(p("?api=x&code=X"))).toBe("/slop?api=x");
    expect(waitingRoomHref("a-_b", p("?api=x"))).toBe("/slop/a-_b?api=x");
    // A look asked for by name goes along to the waiting room.
    expect(waitingRoomHref("a-_b", p("?look=pileup"))).toBe(
      "/slop/a-_b?look=pileup",
    );
  });

  it("tolerates trailing slashes and falls back to home on unknown paths", () => {
    expect(parseRoute("/puzzles/", p(""))).toEqual({ kind: "puzzles" });
    expect(parseRoute("/game/g-1/", p(""))).toEqual({
      kind: "game",
      gameId: "g-1",
    });
    expect(parseRoute("/nope", p(""))).toEqual({ kind: "home" });
    expect(parseRoute("/game", p(""))).toEqual({ kind: "home" });
  });

  it("parses legacy query-routed URLs to the same surfaces (old links keep working)", () => {
    expect(parseRoute("/", p("?game=g-1&code=ABCD2345"))).toEqual({
      kind: "game",
      gameId: "g-1",
    });
    expect(parseRoute("/", p("?puzzles=1"))).toEqual({ kind: "puzzles" });
    expect(parseRoute("/", p("?create=1"))).toEqual({ kind: "create" });
    expect(parseRoute("/", p("?demo=1"))).toEqual({ kind: "demo" });
    expect(parseRoute("/", p("?loupe=1"))).toEqual({ kind: "loupe-lab" });
    // The endgame's review lab is a value of the demo parameter, so it stays a dev surface.
    expect(parseRoute("/", p("?demo=endgame&room=big"))).toEqual({
      kind: "endgame-lab",
    });
    // So is Crosstopher's bench: him live, and the finish wake on a demo board.
    expect(parseRoute("/", p("?demo=crosstopher"))).toEqual({
      kind: "crosstopher-lab",
    });
    // And the rebus lab: its composing directions on the real board (design/solve/REBUS.md).
    expect(parseRoute("/", p("?demo=rebus&direction=loupe"))).toEqual({
      kind: "rebus-lab",
    });
    expect(parseRoute("/", p("?demo=1"))).toEqual({ kind: "demo" });
    // The endgame's opt-out is not a route: a game link with it is still the game.
    expect(parseRoute("/game/g-1", p("?endgame=0"))).toEqual({
      kind: "game",
      gameId: "g-1",
    });
  });

  it("legacy query keys win over the path, so the first paint is right pre-canonicalization", () => {
    expect(parseRoute("/puzzles", p("?game=g-1"))).toEqual({
      kind: "game",
      gameId: "g-1",
    });
  });

  it("carries the play intent from ?play= on the puzzles route, and only when non-empty", () => {
    expect(parseRoute("/puzzles", p("?play=p-1"))).toEqual({
      kind: "puzzles",
      play: "p-1",
    });
    expect(parseRoute("/", p("?puzzles=1&play=p-1"))).toEqual({
      kind: "puzzles",
      play: "p-1",
    });
    // A plain library link carries no play key, so the existing surface is untouched.
    expect(parseRoute("/puzzles", p(""))).toEqual({ kind: "puzzles" });
    expect(parseRoute("/puzzles", p("?play="))).toEqual({ kind: "puzzles" });
  });

  it("flags the projector screen from ?party=1 on the path or a legacy URL, and only then", () => {
    expect(parseRoute("/game/g-1", p("?party=1"))).toEqual({
      kind: "game",
      gameId: "g-1",
      party: true,
    });
    expect(parseRoute("/", p("?game=g-1&party=1"))).toEqual({
      kind: "game",
      gameId: "g-1",
      party: true,
    });
    // A plain game link carries no party key, so existing surfaces are untouched.
    expect(parseRoute("/game/g-1", p(""))).toEqual({
      kind: "game",
      gameId: "g-1",
    });
  });
});

describe("href builders (dev/smoke overrides survive every in-app link)", () => {
  const overrides = p("?api=http://a&ws=ws://s&token=T&code=SECRET99");

  it("preserves exactly api, ws, and token; never other params", () => {
    const kept = preservedParams(overrides);
    expect([...kept.keys()].sort()).toEqual(["api", "token", "ws"]);
    expect(kept.get("code")).toBeNull();
  });

  it("builds clean links for a real user (no overrides in the URL)", () => {
    expect(homeHref(p(""))).toBe("/");
    expect(puzzlesHref(p(""))).toBe("/puzzles");
    expect(createHref(p(""))).toBe("/new");
    expect(settingsHref(p(""))).toBe("/settings");
    expect(gameHref("g-1", p(""))).toBe("/game/g-1");
  });

  it("carries the dev/smoke overrides on the settings link", () => {
    const url = new URL(settingsHref(overrides), "http://x");
    expect(url.pathname).toBe("/settings");
    expect(url.searchParams.get("api")).toBe("http://a");
    expect(url.searchParams.get("ws")).toBe("ws://s");
    expect(url.searchParams.get("token")).toBe("T");
    expect(url.searchParams.get("code")).toBeNull();
  });

  it("carries the overrides and any extras on a game link", () => {
    const href = gameHref("g-1", overrides, { code: "ABCD2345" });
    const url = new URL(href, "http://x");
    expect(url.pathname).toBe("/game/g-1");
    expect(url.searchParams.get("api")).toBe("http://a");
    expect(url.searchParams.get("ws")).toBe("ws://s");
    expect(url.searchParams.get("token")).toBe("T");
    expect(url.searchParams.get("code")).toBe("ABCD2345");
  });

  it("builds the play intent as /puzzles?play=<id>, origin plus the puzzle id alone (D22)", () => {
    // The shape the extension mints after an ingest: no other inputs needed.
    expect(playHref("p-1", p(""))).toBe("/puzzles?play=p-1");
    const url = new URL(playHref("p-1", overrides), "http://x");
    expect(url.pathname).toBe("/puzzles");
    expect(url.searchParams.get("play")).toBe("p-1");
    expect(url.searchParams.get("token")).toBe("T");
    expect(url.searchParams.get("code")).toBeNull();
    // Round-trips back to the puzzles route with the intent in hand.
    expect(parseRoute(url.pathname, url.searchParams)).toEqual({
      kind: "puzzles",
      play: "p-1",
    });
  });

  it("builds the projector link as the game URL plus party=1", () => {
    const url = new URL(partyHref("g-1", overrides), "http://x");
    expect(url.pathname).toBe("/game/g-1");
    expect(url.searchParams.get("party")).toBe("1");
    expect(url.searchParams.get("token")).toBe("T");
    // Round-trips back to the projector route.
    expect(parseRoute(url.pathname, url.searchParams)).toEqual({
      kind: "game",
      gameId: "g-1",
      party: true,
    });
  });

  it("togglePartyHref adds ?party=1 when on, matching partyHref (a control enters party mode)", () => {
    expect(togglePartyHref("g-1", overrides, true)).toBe(
      partyHref("g-1", overrides),
    );
    const url = new URL(togglePartyHref("g-1", overrides, true), "http://x");
    expect(url.searchParams.get("party")).toBe("1");
    expect(url.searchParams.get("token")).toBe("T");
    // The projector route, so the toggle round-trips into party mode.
    expect(parseRoute(url.pathname, url.searchParams)).toEqual({
      kind: "game",
      gameId: "g-1",
      party: true,
    });
  });

  it("togglePartyHref drops the flag when off, landing on the plain game (the toggle leaves party mode)", () => {
    const url = new URL(togglePartyHref("g-1", overrides, false), "http://x");
    expect(url.pathname).toBe("/game/g-1");
    expect(url.searchParams.get("party")).toBeNull();
    expect(url.searchParams.get("token")).toBe("T");
    // Back to the interactive game route, no party flag.
    expect(parseRoute(url.pathname, url.searchParams)).toEqual({
      kind: "game",
      gameId: "g-1",
    });
  });
});

describe("canonicalHref (one-time redirect of legacy URLs to the path form)", () => {
  it("maps ?game= to /game/<id>, preserving the invite code, legacy name, and overrides", () => {
    const href = canonicalHref(
      "/",
      p("?game=g-1&code=ABCD2345&name=Sunday&api=http://a&token=T"),
    );
    expect(href).not.toBeNull();
    const url = new URL(href!, "http://x");
    expect(url.pathname).toBe("/game/g-1");
    expect(url.searchParams.get("code")).toBe("ABCD2345");
    expect(url.searchParams.get("name")).toBe("Sunday");
    expect(url.searchParams.get("api")).toBe("http://a");
    expect(url.searchParams.get("token")).toBe("T");
    expect(url.searchParams.get("game")).toBeNull();
  });

  it("maps ?puzzles=1 and ?create=1 to their paths", () => {
    expect(canonicalHref("/", p("?puzzles=1"))).toBe("/puzzles");
    expect(canonicalHref("/", p("?create=1"))).toBe("/new");
  });

  it("leaves the loupe lab on its explicit query URL", () => {
    expect(canonicalHref("/", p("?loupe=1"))).toBeNull();
  });

  it("keeps the play intent when canonicalizing a legacy ?puzzles=1 link", () => {
    expect(canonicalHref("/", p("?puzzles=1&play=p-1"))).toBe(
      "/puzzles?play=p-1",
    );
  });

  it("keeps the projector flag when canonicalizing a legacy ?game= link", () => {
    const href = canonicalHref("/", p("?game=g-1&code=ABCD2345&party=1"));
    const url = new URL(href!, "http://x");
    expect(url.pathname).toBe("/game/g-1");
    expect(url.searchParams.get("code")).toBe("ABCD2345");
    expect(url.searchParams.get("party")).toBe("1");
  });

  it("returns null for canonical locations and the demo surface", () => {
    expect(canonicalHref("/", p(""))).toBeNull();
    expect(canonicalHref("/game/g-1", p("?code=ABCD2345"))).toBeNull();
    expect(canonicalHref("/puzzles", p("?api=http://a"))).toBeNull();
    expect(canonicalHref("/", p("?demo=1"))).toBeNull();
  });
});
