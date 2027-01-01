// The SPA's path router, kept hand-rolled and small (no react-router): route parsing, link
// builders, and the one navigation primitive the screens share. Paths select the surface:
// `/` (home), `/puzzles` (the library, with `?play=<puzzleId>` as the extension's post-ingest
// play intent, D22), `/new` (create), `/studio`, `/studio/new` and `/studio/<id>` (the Studio, for making crosswords:
// open to a full account, linked for one with the feature), `/crews` and `/crews/<id>`
// (your crews and one of them; `/crews/new` is a crew that is not made yet), `/crews/<id>/puzzles` (what one
// has solved, over the whole screen), `/crew/<token>` (a crew's link, which lets whoever has it join: never
// built here, since only the server's answer holds one), `/slop` (asking Slop for a puzzle) and
// `/slop/<token>` (a waiting room's link, and the waiting room itself), `/game/<id>` (the live game, with
// `?code=` riding along on invite links). Old query-routed URLs (`?game=`, `?puzzles=1`,
// `?create=1`) still parse to the same routes and are canonicalized once via replaceState
// (`canonicalHref`), so invite links in the wild keep working. The dev/smoke overrides
// (`?api=`, `?ws=`, `?token=`) stay query params and are carried across every in-app link.
//
// This module stays in its own file so screen components can depend on the types and builders
// without importing App (which imports them), keeping the dependency graph acyclic (the
// boundary lint forbids cycles).

/** Push a new location (path plus optional query), e.g. `/game/abc?code=X`. `replace` puts it in the
 * place of this one, for a page that turned into another: going back then skips it. */
export type Navigate = (
  to: string,
  how?: { readonly replace?: boolean },
) => void;

/** The parsed surface. `demo` is the dev-only fake-session board behind `?demo=1`; `loupe-lab`
 * is the web word-lens material study behind `?loupe=1`; `endgame-lab` is the endgame surface on
 * synthetic rooms behind `?demo=endgame` (demo/EndgameLab.tsx); `crosstopher-lab` is Crosstopher's
 * bench behind `?demo=crosstopher` (demo/CrosstopherLab.tsx); `party-tv-lab` is the party TV's
 * solve screen on a synthetic room behind `?demo=party-tv` (demo/PartyTvLab.tsx); `flare-lab` is
 * a live room on a synthetic store behind `?demo=flare`, for calling the room (demo/FlareLab.tsx);
 * `around-lab` is a live room to step back from behind `?demo=around` (demo/AroundLab.tsx);
 * `rebus-lab` is the rebus entry's composing directions behind `?demo=rebus` (demo/RebusLab.tsx);
 * `studio-grid-lab` is the Studio's grid behind `?demo=studio-grid`, in development only
 * (demo/StudioGridLab.tsx), and `crew-floor-lab` a crew's page with its solved puzzles laid out, behind
 * `?demo=crew-floor`, in development only (demo/CrewFloorLab.tsx); `asks-lab` is a room to ask people in,
 * behind `?demo=asks`, in development only (demo/AsksLab.tsx); `boards-lab` is a dressed puzzle and how it
 * ends, behind `?demo=boards`, in development only (demo/BoardsLab.tsx).
 * `party` on the
 * game route is the read-only projector screen (`/game/<id>?party=1`), opened on a TV; it is a
 * presentation flag on the same game, not a separate surface, so the game still loads normally.
 * `play` on the puzzles route is the extension's post-ingest play intent (D22): the library
 * puzzle to preselect for room creation, consumed once by the puzzles panel. */
export type Route =
  | { readonly kind: "home" }
  | { readonly kind: "puzzles"; readonly play?: string }
  | {
      readonly kind: "create";
      /** The crew the new game is for. */
      readonly crewId?: string;
      /** The finished room whose people it is for. */
      readonly afterGameId?: string;
      /** The puzzle the page opens on. */
      readonly puzzleId?: string;
    }
  | { readonly kind: "settings" }
  | {
      readonly kind: "studio";
      readonly puzzleId?: string;
      /** The page a new puzzle is started on. */
      readonly starting?: true;
    }
  | {
      readonly kind: "crews";
      readonly crewId?: string;
      /** Its solved puzzles, over the whole screen. */
      readonly laid?: true;
    }
  | { readonly kind: "crew-link"; readonly token: string }
  | { readonly kind: "slop"; readonly crewId?: string }
  | { readonly kind: "slop-link"; readonly token: string }
  | { readonly kind: "game"; readonly gameId: string; readonly party?: boolean }
  | { readonly kind: "auth-confirm" }
  | { readonly kind: "loupe-lab" }
  | { readonly kind: "endgame-lab" }
  | { readonly kind: "crosstopher-lab" }
  | { readonly kind: "party-tv-lab" }
  | { readonly kind: "flare-lab" }
  | { readonly kind: "rebus-lab" }
  | { readonly kind: "studio-grid-lab" }
  | { readonly kind: "around-lab" }
  | { readonly kind: "crew-floor-lab" }
  | { readonly kind: "asks-lab" }
  | { readonly kind: "boards-lab" }
  | { readonly kind: "demo" };

/** The dogfood/dev override params carried across every in-app link. `look` names one of Slop's looks
 * (slop/looks), for whoever has Slop. */
const PRESERVED = ["api", "ws", "token", "look"] as const;

/** Carry only the dev/smoke overrides (api, ws, token, look) across an in-app link. */
export function preservedParams(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams();
  for (const key of PRESERVED) {
    const value = params.get(key);
    if (value !== null) next.set(key, value);
  }
  return next;
}

/** Whether the invite host sent somebody to home because their link names no room
 * (apps/api/src/invite-host/routes.ts). Leaving for home by `homeHref` drops it. */
export function linkUnknown(params: URLSearchParams): boolean {
  return params.get("link") === "unknown";
}

function qs(p: URLSearchParams): string {
  const s = p.toString();
  return s === "" ? "" : `?${s}`;
}

export function homeHref(params: URLSearchParams): string {
  return `/${qs(preservedParams(params))}`;
}

export function puzzlesHref(params: URLSearchParams): string {
  return `/puzzles${qs(preservedParams(params))}`;
}

/** New game, with nothing chosen, or with a crew, the people of a finished room, or a puzzle. */
export function createHref(
  params: URLSearchParams,
  chosen: {
    readonly crewId?: string;
    readonly afterGameId?: string;
    readonly puzzleId?: string;
  } = {},
): string {
  const p = preservedParams(params);
  if (chosen.crewId !== undefined) p.set("crew", chosen.crewId);
  if (chosen.afterGameId !== undefined) p.set("after", chosen.afterGameId);
  if (chosen.puzzleId !== undefined) p.set("puzzle", chosen.puzzleId);
  return `/new${qs(p)}`;
}

export function settingsHref(params: URLSearchParams): string {
  return `/settings${qs(preservedParams(params))}`;
}

/** The Studio's list of puzzles, or one of them. */
export function studioHref(params: URLSearchParams, puzzleId?: string): string {
  const path =
    puzzleId === undefined
      ? "/studio"
      : `/studio/${encodeURIComponent(puzzleId)}`;
  return `${path}${qs(preservedParams(params))}`;
}

/** Where a new puzzle is started in the Studio. A puzzle's own id is never this word. */
const STUDIO_NEW = "new";
export function studioNewHref(params: URLSearchParams): string {
  return studioHref(params, STUDIO_NEW);
}

/** Every crew you are in. */
export function crewsHref(params: URLSearchParams): string {
  return `/crews${qs(preservedParams(params))}`;
}

/** In the place of a crew's id while the crew is not made yet (crews/newCrew.ts). */
export const NEW_CREW = "new";

/** A crew's page. */
export function crewHref(crewId: string, params: URLSearchParams): string {
  return `/crews/${encodeURIComponent(crewId)}${qs(preservedParams(params))}`;
}

/** What a crew has solved, over the whole screen. */
export function crewPuzzlesHref(
  crewId: string,
  params: URLSearchParams,
): string {
  return `/crews/${encodeURIComponent(crewId)}/puzzles${qs(preservedParams(params))}`;
}

/** Where Slop is asked for a puzzle, or for one with a crew. */
export function slopHref(params: URLSearchParams, crewId?: string): string {
  const p = preservedParams(params);
  if (crewId !== undefined) p.set("crew", crewId);
  return `/slop${qs(p)}`;
}

/** A waiting room, by the token of the link the server gave. */
export function waitingRoomHref(
  token: string,
  params: URLSearchParams,
): string {
  return `/slop/${encodeURIComponent(token)}${qs(preservedParams(params))}`;
}

/** A game link: overrides survive, and extras (the invite `code`) ride the query string. */
export function gameHref(
  gameId: string,
  params: URLSearchParams,
  extras?: Record<string, string>,
): string {
  const p = preservedParams(params);
  if (extras !== undefined) {
    for (const [k, v] of Object.entries(extras)) p.set(k, v);
  }
  return `/game/${encodeURIComponent(gameId)}${qs(p)}`;
}

/** The play intent (D22): `/puzzles?play=<puzzleId>`, the URL the extension opens after an
 * ingest. Constructible from a base origin plus the puzzle id alone; the puzzles panel consumes
 * it once (one explicit click creates the room, landing here never does). */
export function playHref(puzzleId: string, params: URLSearchParams): string {
  const p = preservedParams(params);
  p.set("play", puzzleId);
  return `/puzzles${qs(p)}`;
}

/** The projector link: the game URL plus `?party=1`, the read-only screen a host opens on a TV. */
export function partyHref(gameId: string, params: URLSearchParams): string {
  return gameHref(gameId, params, { party: "1" });
}

/** The same game link with the projector flag turned on or off, so a control can toggle party
 * mode without hand-editing the URL. `on` adds `?party=1` (identical to `partyHref`); `off`
 * drops it, landing back on the plain interactive game. Overrides survive either way. */
export function togglePartyHref(
  gameId: string,
  params: URLSearchParams,
  on: boolean,
): string {
  return on ? partyHref(gameId, params) : gameHref(gameId, params);
}

/** The game route with its projector flag read off `?party=1` (present on either the path or a
 * legacy query URL). `party` is only attached when set, so a plain game link stays `{ kind, gameId }`. */
function gameRoute(gameId: string, params: URLSearchParams): Route {
  return params.get("party") !== null
    ? { kind: "game", gameId, party: true }
    : { kind: "game", gameId };
}

/** The puzzles route with its play intent read off `?play=<puzzleId>` (the extension's
 * post-ingest landing, D22). Attached only when non-empty, so a plain library link stays
 * `{ kind: "puzzles" }`. */
function puzzlesRoute(params: URLSearchParams): Route {
  const play = params.get("play");
  return play !== null && play !== ""
    ? { kind: "puzzles", play }
    : { kind: "puzzles" };
}

/** One segment of an address, decoded; null when it is missing or not a valid encoding ("%"). */
function decoded(segment: string | undefined): string | null {
  if (segment === undefined) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * Parse a location into a Route. Legacy query keys win over the path so an old-style URL
 * renders the right surface on the very first paint, before `canonicalHref` cleans the
 * address bar; an unknown path falls back to home rather than a dead end.
 */
export function parseRoute(pathname: string, params: URLSearchParams): Route {
  if (params.get("loupe") !== null) return { kind: "loupe-lab" };
  if (params.get("demo") === "endgame") return { kind: "endgame-lab" };
  if (params.get("demo") === "around") return { kind: "around-lab" };
  if (params.get("demo") === "crosstopher") return { kind: "crosstopher-lab" };
  if (params.get("demo") === "party-tv") return { kind: "party-tv-lab" };
  if (params.get("demo") === "flare") return { kind: "flare-lab" };
  if (params.get("demo") === "rebus") return { kind: "rebus-lab" };
  if (params.get("demo") === "studio-grid") return { kind: "studio-grid-lab" };
  if (params.get("demo") === "crew-floor") return { kind: "crew-floor-lab" };
  if (params.get("demo") === "asks") return { kind: "asks-lab" };
  if (params.get("demo") === "boards") return { kind: "boards-lab" };
  if (params.get("demo") !== null) return { kind: "demo" };
  const legacyGame = params.get("game");
  if (legacyGame !== null && legacyGame !== "") {
    return gameRoute(legacyGame, params);
  }
  if (params.get("create") !== null) return { kind: "create" };
  if (params.get("puzzles") !== null) return puzzlesRoute(params);

  const segments = pathname.split("/").filter((s) => s !== "");
  if (segments[0] === "puzzles") return puzzlesRoute(params);
  if (segments[0] === "new") {
    const crewId = params.get("crew");
    const afterGameId = params.get("after");
    const puzzleId = params.get("puzzle");
    return {
      kind: "create",
      ...(crewId ? { crewId } : {}),
      ...(afterGameId ? { afterGameId } : {}),
      ...(puzzleId ? { puzzleId } : {}),
    };
  }
  if (segments[0] === "settings") return { kind: "settings" };
  if (segments[0] === "studio") {
    const puzzleId = decoded(segments[1]);
    if (puzzleId === STUDIO_NEW) return { kind: "studio", starting: true };
    return puzzleId === null
      ? { kind: "studio" }
      : { kind: "studio", puzzleId };
  }
  if (segments[0] === "crews") {
    const crewId = decoded(segments[1]);
    if (crewId === null) return { kind: "crews" };
    return segments[2] === "puzzles"
      ? { kind: "crews", crewId, laid: true }
      : { kind: "crews", crewId };
  }
  if (segments[0] === "crew")
    return { kind: "crew-link", token: decoded(segments[1]) ?? "" };
  if (segments[0] === "slop") {
    // Unlike a crew's, the address with no token is a page of its own.
    const crewId = params.get("crew");
    return segments[1] === undefined
      ? { kind: "slop", ...(crewId !== null && { crewId }) }
      : { kind: "slop-link", token: decoded(segments[1]) ?? "" };
  }
  // The magic-link landing (`/auth/confirm`): the token_hash and type ride the query string, read
  // in the view. It renders for signed-out and signed-in alike (a link clicked while already signed
  // in still lands here), so it is dispatched before the signed-in gate.
  if (segments[0] === "auth" && segments[1] === "confirm") {
    return { kind: "auth-confirm" };
  }
  if (segments[0] === "game") {
    const gameId = decoded(segments[1]);
    if (gameId !== null) return gameRoute(gameId, params);
  }
  return { kind: "home" };
}

/**
 * The canonical path form for a legacy query-routed location, or null when the location is
 * already canonical. `?game=<id>&code=...` maps to `/game/<id>?code=...` (the code is the
 * join capability and must survive; a legacy `?name=` rides along for pre-API-name links).
 * `?demo=1` and `?loupe=1` are dev surfaces and deliberately keep their query forms.
 */
export function canonicalHref(
  pathname: string,
  params: URLSearchParams,
): string | null {
  void pathname;
  if (params.get("loupe") !== null) return null;
  if (params.get("demo") !== null) return null;
  const game = params.get("game");
  if (game !== null && game !== "") {
    const extras: Record<string, string> = {};
    const code = params.get("code");
    const name = params.get("name");
    if (code !== null) extras["code"] = code;
    if (name !== null) extras["name"] = name;
    // The projector flag survives the one-time redirect, so a legacy `?game=<id>&party=1` link
    // canonicalizes to `/game/<id>?party=1` and still opens the TV screen.
    if (params.get("party") !== null) extras["party"] = "1";
    return gameHref(game, params, extras);
  }
  if (params.get("create") !== null) return createHref(params);
  if (params.get("puzzles") !== null) {
    // The play intent survives the one-time redirect, so a legacy `?puzzles=1&play=<id>` link
    // still lands with its puzzle preselected.
    const play = params.get("play");
    return play !== null && play !== ""
      ? playHref(play, params)
      : puzzlesHref(params);
  }
  return null;
}
