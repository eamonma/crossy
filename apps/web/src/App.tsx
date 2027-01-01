// Client routing (SPA): a small hand-rolled history-API router (nav.ts) selects the surface
// by path. `/` is the signed-in home (the sidebar shell) or the landing hero when signed out;
// `/puzzles` is the library; `/new` is the create flow; `/game/<id>` is the live game (invite
// links carry `?code=`). Legacy query-routed URLs (`?game=`, `?puzzles=1`, `?create=1`) parse
// to the same surfaces and are canonicalized once via replaceState, so old invite links keep
// working; `?demo=1` keeps the fake-session boards for hacking, `?loupe=1` mounts the
// word-lens material lab and `?demo=endgame` the endgame's review lab. The `?api=`/`?ws=`/`?token=`
// overrides (smoke and dogfood) stay query params on any route. Navigation is pushState so
// the app never full-reloads between screens, and the identity session survives.
import { initialOf } from "@crossy/protocol";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Grid } from "@crossy/engine";
import { boardById, boards } from "./domain/boards";
import {
  useDelayedFlag,
  RECONNECT_OVERLAY_GRACE_MS,
} from "./hooks/useDelayedFlag";
import type { Clue } from "./domain/types";
import { createFakeSession, SELF_USER_ID } from "./demo/fakeSession";
import type { FakeSession } from "./demo/fakeSession";
import { MosaicDemo } from "./demo/MosaicDemo";
import { WordLoupeLab } from "./demo/WordLoupeLab";
import { EndgameLab } from "./demo/EndgameLab";
import {
  cellClick,
  clueClick,
  initialSelection,
  keyEffect,
} from "@crossy/typing";
import { isPlainKey } from "./input/plainKey";
import type { Selection } from "@crossy/typing";
import { CrosswordGrid } from "./ui/CrosswordGrid";
import type { FlashEntry } from "./ui/CrosswordGrid";
import { boardColor, boardPresence } from "./ui/boardPresence";
import { useReactions } from "./reactions/useReactions";
import { usePersonalReactionSet } from "./reactions/useReactionSet";
import { ReactionTray } from "./reactions/ReactionTray";
import { ReactionHud } from "./reactions/ReactionHud";
import { ReactionStickers } from "./reactions/ReactionStickers";
import { CompletionOverlay } from "./ui/Completion";
import { CompletedMosaic, useCompletionBloomEdge } from "./ui/CompletedMosaic";
import { MosaicSelectLayer } from "./ui/MosaicSelectLayer";
import { showsWordLoupe } from "./ui/wordLoupe";
import type { StackMember } from "./ui/primitives";
import { SettingsStrip } from "./ui/SettingsStrip";
import { AuthBar } from "./ui/AuthBar";
import { Landing } from "./ui/Landing";
import { Home } from "./ui/Home";
import type { OlderRooms } from "./ui/Home";
import { AppShell } from "./ui/AppShell";
import { PageBoundary } from "./ui/PageBoundary";
import { PageFrame } from "./ui/PagePanel";
import { overPuzzle } from "./ui/railRest";
import { CreateGame } from "./ui/CreateGame";
import { Settings } from "./ui/Settings";
import { AuthConfirm } from "./ui/AuthConfirm";
import { DisplayNameOnboarding } from "./ui/DisplayNameOnboarding";
import { Copy } from "@crossy/copy/web";
import { useBearer, useResource } from "./ui/useResource";
import type { Resource } from "./ui/useResource";
import { ROOMS_PAGE, fetchGames, roomState } from "./ui/homeData";
import type { GameSummary, Rooms } from "./ui/homeData";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "./ui/useTheme";
import { NavPrefsProvider, useNavPrefs } from "./ui/useNavPrefs";
import { LiveApp, WontOpen } from "./LiveApp";
import { CommandMenuProvider } from "./commands/CommandMenuProvider";
import type { AppConfig } from "./config/config";
import type { Identity } from "./identity";
import type { Navigate } from "./nav";
import {
  canonicalHref,
  createHref,
  crewHref,
  crewPuzzlesHref,
  crewsHref,
  gameHref,
  homeHref,
  linkUnknown,
  parseRoute,
  waitingRoomHref,
} from "./nav";
import { CrewLinkPage } from "./crews/CrewLinkPage";
import { CrewsRoute } from "./crews/CrewsRoute";
import { CrewsDeskProvider } from "./crews/desk";
import { InvitationsProvider } from "./crews/InvitationsProvider";
import type { Headed } from "./crews/InvitationsProvider";
import { useFeature } from "./hooks/useFeature";
import { useReturns } from "./hooks/useReturns";
import { PlanProvider } from "./plan/PlanProvider";
import type { Arrival } from "./slop/arrival";
import { HomeSlop } from "./slop/HomeSlop";
import { slopApi } from "./slop/api";
import { comeIn } from "./slop/comeIn";
import { latelyIn } from "./slop/lately";

// Crosstopher's bench loads only behind `?demo=crosstopher`, and him with it.
const CrosstopherLab = lazy(() => import("./demo/CrosstopherLab"));
// The party TV's solve screen on a synthetic room, behind `?demo=party-tv`.
const PartyTvLab = lazy(() => import("./demo/PartyTvLab"));
// A live room on a synthetic store, for calling the room, behind `?demo=flare`.
const FlareLab = lazy(() => import("./demo/FlareLab"));
// A live room on a synthetic store, for stepping back to everyone round it, behind `?demo=around`.
const AroundLab = lazy(() => import("./demo/AroundLab"));
// The rebus entry's composing directions on the real board, behind `?demo=rebus`.
const RebusLab = lazy(() => import("./demo/RebusLab"));
// The Studio's grid on its own, behind `?demo=studio-grid`. Development only: a production build
// drops the branch and the chunk with it.
const StudioGridLab = import.meta.env.DEV
  ? lazy(() => import("./demo/StudioGridLab"))
  : null;
// A crew's page with its solved puzzles laid out, behind `?demo=crew-floor`. Development only.
const CrewFloorLab = import.meta.env.DEV
  ? lazy(() => import("./demo/CrewFloorLab"))
  : null;
// Asking one person about a clue on a synthetic room, behind `?demo=asks`. Development only.
const AsksLab = import.meta.env.DEV
  ? lazy(() => import("./demo/AsksLab"))
  : null;
// A dressed puzzle and how it ends, on a synthetic room, behind `?demo=boards`. Development only.
const BoardsLab = import.meta.env.DEV
  ? lazy(() => import("./demo/BoardsLab"))
  : null;

// The Studio, for making crosswords, at `/studio`. It loads only when opened, so the solving product
// never downloads it. The shell links to it for an account that has the feature.
const Studio = lazy(() => import("./studio/Studio"));

// Slop, which makes crosswords from a few typed words: asking at `/slop`, and a waiting room at its link,
// `/slop/<token>`. It loads only when opened, its art with it.
const Slop = lazy(() => import("./slop/SlopPages"));

type Theme = "light" | "dark";

/**
 * The root: the theme, navigation-prefs and command menu providers around the router. A real
 * game (`/game/<id>`) drives the live session service; the live path is what the M1 smoke
 * exercises with two real browsers. The menu itself mounts only in the signed-in shell. The one
 * Toaster mounts here, beside everything, so any surface can raise a toast.
 */
export function App({
  config,
  identity,
}: {
  config: AppConfig;
  identity: Identity;
}) {
  return (
    <ThemeProvider>
      <NavPrefsProvider>
        <PageBoundary>
          <CommandMenuProvider>
            <Router config={config} identity={identity} />
          </CommandMenuProvider>
        </PageBoundary>
        <Toaster />
      </NavPrefsProvider>
    </ThemeProvider>
  );
}

interface Loc {
  pathname: string;
  search: string;
}

/**
 * Read the current location, canonicalizing a legacy query-routed URL (`?game=`, `?puzzles=1`,
 * `?create=1`) to its path form via replaceState FIRST, so the app only ever renders against
 * stable params. Doing this before state lands (not in an effect) matters: an effect-time
 * rewrite would change the params object under a mounted LiveApp and churn its WebSocket.
 * The rewrite is idempotent, so StrictMode's double initializer invoke is harmless.
 */
function readLocation(): Loc {
  if (typeof window === "undefined") return { pathname: "/", search: "" };
  const { pathname, search } = window.location;
  const canonical = canonicalHref(pathname, new URLSearchParams(search));
  if (canonical !== null) window.history.replaceState({}, "", canonical);
  return {
    pathname: window.location.pathname,
    search: window.location.search,
  };
}

function Router({
  config,
  identity,
}: {
  config: AppConfig;
  identity: Identity;
}) {
  const [loc, setLoc] = useState<Loc>(() => readLocation());
  // Re-render when the identity session changes so the root flips between the landing and the
  // home the instant a sign-in or sign-out lands (getSession is read synchronously below).
  const [, bumpAuth] = useState(0);
  useEffect(() => identity.onChange(() => bumpAuth((t) => t + 1)), [identity]);

  useEffect(() => {
    const onPop = (): void => setLoc(readLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback<Navigate>((to, how) => {
    const url = to === "" ? "/" : to;
    if (how?.replace === true) window.history.replaceState({}, "", url);
    else window.history.pushState({}, "", url);
    setLoc(readLocation());
    window.scrollTo(0, 0);
  }, []);

  // A crew's solved puzzles over the whole screen. The way out is the browser's own way back when that is how
  // they were come to, so going in and out leaves nothing behind to go back through.
  const laidFromCrew = useRef(false);

  const params = useMemo(() => new URLSearchParams(loc.search), [loc.search]);
  const route = useMemo(
    () => parseRoute(loc.pathname, params),
    [loc.pathname, params],
  );

  // A signed-in session (or the `?token=` dogfood override) gets the sidebar shell; everyone
  // else keeps the landing hero and the standalone gates exactly as before.
  const signedIn =
    identity.getSession() !== null || params.get("token") !== null;

  // The Studio is for a full account, with the feature or without it.
  const account = identity.getSession();
  const studioOpens = account !== null && !account.isAnonymous;

  // A waiting room's address is the page behind its link until this browser is in the room, and then the
  // room. Coming in or going out changes nothing about the address, so it asks to be looked at again.
  const slopOn = useFeature(identity, "slop");
  const [, moved] = useState(0);
  const onMoved = useCallback(() => moved((n) => n + 1), []);
  const waitingIn =
    route.kind === "slop-link" && account !== null
      ? latelyIn(account.userId).find((room) => room.token === route.token)
      : undefined;
  // The room a waiting room just became, which opens where the waiting room stood.
  const [arrival, setArrival] = useState<Arrival | null>(null);
  // Once: coming back to the room later is an ordinary visit.
  if (
    arrival !== null &&
    !(route.kind === "game" && route.gameId === arrival.gameId)
  )
    setArrival(null);
  // The clue somebody asked about, for the room it opens (design/solve/ASKING.md A18). Once, the same.
  const [headed, setHeaded] = useState<{
    readonly gameId: string;
    readonly clue: Headed;
  } | null>(null);
  if (
    headed !== null &&
    !(route.kind === "game" && route.gameId === headed.gameId)
  )
    setHeaded(null);

  // The recents read (GET /games) backs both the sidebar and the home panel, so it lives
  // here and is fetched once. It re-reads on every surface change (routeEpoch) so a game
  // created or joined a moment ago shows up without a manual refresh, and on coming back to the
  // page (returns), so one finished meanwhile does; as far down as somebody has asked to see.
  const apiBase = params.get("api") ?? config.apiBase;
  const bearer = useBearer(identity, params.get("token"));
  const routeEpoch =
    route.kind === "game"
      ? `game:${route.gameId}`
      : route.kind === "crews"
        ? `crews:${route.crewId ?? ""}`
        : route.kind;
  const returns = useReturns();
  const [roomsAsked, setRoomsAsked] = useState(ROOMS_PAGE);
  const [rooms, reloadGames] = useResource<Rooms>(
    // Asking someone to sign in to the Studio takes no sidebar, and no rooms to list. Nor does the page
    // behind a crew's link, or a waiting room's, or where a puzzle is asked for.
    signedIn &&
      route.kind !== "crew-link" &&
      !(route.kind === "slop" && slopOn) &&
      (route.kind !== "slop-link" || waitingIn !== undefined) &&
      (route.kind !== "studio" || studioOpens)
      ? () => fetchGames(apiBase, bearer, roomsAsked)
      : null,
    [apiBase, bearer, routeEpoch, signedIn, returns, roomsAsked],
  );
  const games = useMemo<Resource<GameSummary[]>>(
    () =>
      rooms.phase === "ready" ? { ...rooms, data: rooms.data.games } : rooms,
    [rooms],
  );
  // Where somebody could ask the reader about a clue. Not known while there are older rooms to read.
  const solving = useMemo(
    () =>
      rooms.phase === "ready" && !rooms.data.more
        ? rooms.data.games
            .filter((game) => roomState(game) === "live")
            .map((game) => game.gameId)
        : null,
    [rooms],
  );
  const olderRooms: OlderRooms | null =
    rooms.phase === "ready" && rooms.data.more
      ? {
          state:
            roomsAsked === rooms.data.asked
              ? "rest"
              : rooms.stale === true
                ? "failed"
                : "reading",
          show: () => {
            setRoomsAsked(rooms.data.asked + ROOMS_PAGE);
            reloadGames();
          },
        }
      : null;

  // A room that won't open, handed up by a LiveApp in the shell: the Lost Plinth page takes the
  // shell's place for this location, and any navigation (a new `loc`) lets it go. Try again lets
  // it go too: the LiveApp mounts afresh and reads the room from the top.
  const [wontOpen, setWontOpen] = useState<{
    at: Loc;
    message: string;
    retry: boolean;
  } | null>(null);
  const onWontOpen = useCallback(
    (message: string, retry: boolean) =>
      setWontOpen({ at: loc, message, retry }),
    [loc],
  );

  if (route.kind === "demo") {
    return <DemoApp config={config} identity={identity} />;
  }

  if (route.kind === "loupe-lab") {
    return <WordLoupeLab />;
  }

  if (route.kind === "endgame-lab") {
    return <EndgameLab params={params} />;
  }

  if (route.kind === "party-tv-lab") {
    return (
      <Suspense fallback={null}>
        <PartyTvLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "flare-lab") {
    return (
      <Suspense fallback={null}>
        <FlareLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "around-lab") {
    return (
      <Suspense fallback={null}>
        <AroundLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "rebus-lab") {
    return (
      <Suspense fallback={null}>
        <RebusLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "studio-grid-lab" && StudioGridLab !== null) {
    return (
      <Suspense fallback={null}>
        <StudioGridLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "crew-floor-lab" && CrewFloorLab !== null) {
    return (
      <Suspense fallback={null}>
        <CrewFloorLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "asks-lab" && AsksLab !== null) {
    return (
      <Suspense fallback={null}>
        <AsksLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "boards-lab" && BoardsLab !== null) {
    return (
      <Suspense fallback={null}>
        <BoardsLab params={params} />
      </Suspense>
    );
  }

  if (route.kind === "crosstopher-lab") {
    return (
      <Suspense fallback={null}>
        <CrosstopherLab params={params} />
      </Suspense>
    );
  }

  // The magic-link landing owns its own full-viewport chrome (like the landing) and must render
  // for signed-out and signed-in arrivals alike, so it is dispatched before the signed-in gate. It
  // reads token_hash/type off the query and, on a verified session, navigates home itself.
  if (route.kind === "auth-confirm") {
    return (
      <AuthConfirm
        identity={identity}
        config={config}
        params={params}
        navigate={navigate}
      />
    );
  }

  // The page behind a crew's link stands on its own for everyone, signed in or not: most who open one
  // have never been here, and signing in comes back to it.
  if (route.kind === "crew-link") {
    return (
      <CrewLinkPage
        token={route.token}
        identity={identity}
        config={config}
        apiBase={apiBase}
        bearer={bearer}
        onCrew={(crewId) => navigate(crewHref(crewId, params))}
        onHome={() => navigate(homeHref(params))}
      />
    );
  }

  const toLaid = (crewId: string, open: boolean): void => {
    if (open) {
      laidFromCrew.current = true;
      navigate(crewPuzzlesHref(crewId, params));
    } else if (laidFromCrew.current) window.history.back();
    else navigate(crewHref(crewId, params), { replace: true });
  };

  // A puzzle still being made for a crew, by the id its invitation has. It resolves once the page is
  // going there, so the button that was pressed stays down until then.
  const toWait = async (waitingRoomId: string): Promise<string | null> => {
    if (account === null) return null;
    const came = await comeIn(
      slopApi(apiBase, bearer),
      account.userId,
      waitingRoomId,
    );
    if ("refused" in came) return came.refused;
    navigate(
      "token" in came
        ? waitingRoomHref(came.token, params)
        : gameHref(came.gameId, params),
    );
    return null;
  };

  const planned = (children: React.ReactNode): React.ReactNode => (
    <PlanProvider
      identity={identity}
      apiBase={apiBase}
      bearer={bearer}
      epoch={routeEpoch}
    >
      {children}
    </PlanProvider>
  );
  const shell = (children: React.ReactNode): React.ReactNode =>
    planned(
      <CrewsDeskProvider
        identity={identity}
        apiBase={apiBase}
        bearer={bearer}
        epoch={`${routeEpoch} ${returns}`}
      >
        <InvitationsProvider
          you={account?.userId ?? null}
          guest={account === null || account.isAnonymous}
          apiBase={apiBase}
          bearer={bearer}
          open={route.kind === "game" ? route.gameId : null}
          rooms={solving}
          epoch={routeEpoch}
          board={
            route.kind === "game" ||
            route.kind === "slop-link" ||
            overPuzzle(route)
          }
          onRoom={(gameId) => navigate(gameHref(gameId, params))}
          onCrew={(crewId) => navigate(crewHref(crewId, params))}
          onWait={toWait}
          onAsked={(gameId, clue) => {
            setHeaded({ gameId, clue });
            navigate(gameHref(gameId, params));
          }}
        >
          <AppShell
            route={route}
            params={params}
            navigate={navigate}
            identity={identity}
            games={games}
            reloadGames={reloadGames}
          >
            {children}
          </AppShell>
          {/* Display-name onboarding: a portal Dialog that opens over the shell when GET /me reports
          a nameless permanent account (needsName), and closes once a name lands. It self-manages
          the trigger off the identity session (INV-11: only on a real session), so it rides every
          signed-in shell surface (home, settings, a game in the shell) and never the projector or
          the signed-out gates. The `?token=` dogfood override has no /me identity, so it no-ops. */}
          {params.get("token") === null && (
            <DisplayNameOnboarding identity={identity} />
          )}
        </InvitationsProvider>
      </CrewsDeskProvider>,
    );

  const slop = (
    at: React.ComponentProps<typeof Slop>["at"],
    fallback: React.ReactNode,
  ): React.ReactNode => (
    <Suspense fallback={fallback}>
      <Slop
        at={at}
        identity={identity}
        config={config}
        apiBase={apiBase}
        bearer={bearer}
        asked={slopOn ? params.get("look") : null}
        // In the place of the page it came from: going back leaves, and never bounces off a page that
        // leads straight here again.
        onRoom={(token) =>
          navigate(waitingRoomHref(token, params), { replace: true })
        }
        onGame={(gameId) =>
          navigate(gameHref(gameId, params), { replace: true })
        }
        onArrive={(next) => {
          setArrival(next);
          navigate(gameHref(next.gameId, params), { replace: true });
        }}
        onMoved={onMoved}
        onHome={() => navigate(homeHref(params))}
      />
    </Suspense>
  );
  if (route.kind === "slop-link")
    return waitingIn === undefined
      ? slop({ page: "link", token: route.token }, null)
      : shell(slop({ page: "wait", roomId: waitingIn.roomId }, <PageFrame />));
  // For an account without Slop the address is like any that is not there, which is home.
  if (route.kind === "slop" && slopOn)
    return planned(
      <CrewsDeskProvider
        identity={identity}
        apiBase={apiBase}
        bearer={bearer}
        epoch={routeEpoch}
      >
        {slop(
          { page: "ask", crewId: route.crewId ?? null },
          <div className="min-h-dvh bg-slop-wall" aria-busy />,
        )}
      </CrewsDeskProvider>,
    );

  if (route.kind === "game") {
    // The projector screen (`?party=1`) owns the whole viewport: no sidebar shell, so nothing on
    // the wall implies interactivity. Otherwise the game renders in the shell when signed in.
    const party = route.party === true;
    if (signedIn && !party && wontOpen?.at === loc) {
      return (
        <WontOpen
          message={wontOpen.message}
          params={params}
          navigate={navigate}
          onRetry={wontOpen.retry ? () => setWontOpen(null) : undefined}
        />
      );
    }
    const live = (
      <LiveApp
        key={route.gameId}
        gameId={route.gameId}
        params={params}
        config={config}
        identity={identity}
        navigate={navigate}
        inShell={signedIn && !party}
        onWontOpen={onWontOpen}
        party={party}
        arrival={arrival?.gameId === route.gameId ? arrival : undefined}
        headed={headed?.gameId === route.gameId ? headed.clue : undefined}
      />
    );
    return signedIn && !party ? shell(live) : live;
  }

  if (route.kind === "studio") {
    // Signing in comes back to this address, a puzzle's own included. The page is as private as what is
    // behind it, so a search engine lists neither.
    if (!studioOpens)
      return (
        <>
          <meta name="robots" content="noindex" />
          <Landing identity={identity} config={config} />
        </>
      );
    return shell(
      <Suspense
        // The page's frame stands while its code comes.
        fallback={overPuzzle(route) ? null : <PageFrame />}
      >
        <Studio
          puzzleId={route.puzzleId}
          starting={route.starting}
          params={params}
          navigate={navigate}
          server={{ identity, apiBase }}
        />
      </Suspense>,
    );
  }

  if (route.kind === "create") {
    const create = (
      <CreateGame
        config={config}
        identity={identity}
        navigate={navigate}
        params={params}
        inShell={signedIn}
        // What the address chooses is chosen once: another address is another page.
        key={[route.crewId, route.afterGameId, route.puzzleId].join()}
        crewId={route.crewId}
        afterGameId={route.afterGameId}
        puzzleId={route.puzzleId}
        games={games}
      />
    );
    return signedIn ? shell(create) : create;
  }

  if (route.kind === "settings" && signedIn) {
    return shell(
      <Settings
        identity={identity}
        config={config}
        apiBase={apiBase}
        bearer={bearer}
        navigate={navigate}
        params={params}
      />,
    );
  }

  if (route.kind === "crews" && signedIn) {
    return shell(
      <CrewsRoute
        crewId={route.crewId}
        laid={route.laid === true}
        identity={identity}
        onCrew={(crewId) => navigate(crewHref(crewId, params))}
        onKept={(crewId) =>
          navigate(crewHref(crewId, params), { replace: true })
        }
        onLaid={toLaid}
        onRoom={(gameId) => navigate(gameHref(gameId, params))}
        onWait={toWait}
        onHome={() => navigate(homeHref(params))}
        onStart={(crewId) => navigate(createHref(params, { crewId }))}
      />,
    );
  }

  if (route.kind === "home" && linkUnknown(params)) {
    return (
      <WontOpen
        message={Copy.join.error.notFound}
        params={params}
        navigate={navigate}
      />
    );
  }

  if (!signedIn) {
    return <Landing identity={identity} config={config} />;
  }

  return shell(
    <Home
      surface={route.kind === "puzzles" ? "puzzles" : "games"}
      // The extension's post-ingest play intent (D22): `/puzzles?play=<id>` preselects that
      // library puzzle for room creation. Signed out, this branch is never reached (the landing
      // renders instead) and the OAuth redirect preserves the path and query, so the intent
      // fires after sign-in.
      playIntent={route.kind === "puzzles" ? (route.play ?? null) : null}
      apiBase={apiBase}
      bearer={bearer}
      session={identity.getSession()}
      games={games}
      olderRooms={olderRooms}
      reloadGames={reloadGames}
      onOpenGame={(gameId) => navigate(gameHref(gameId, params))}
      onNewGame={(puzzleId) => navigate(createHref(params, { puzzleId }))}
      onCreate={() => navigate(createHref(params))}
      onCrew={(crewId) => navigate(crewHref(crewId, params))}
      onAllCrews={() => navigate(crewsHref(params))}
      making={
        <HomeSlop
          identity={identity}
          apiBase={apiBase}
          bearer={bearer}
          onRoom={(token) => navigate(waitingRoomHref(token, params))}
          onGame={(gameId) => navigate(gameHref(gameId, params))}
          onReady={reloadGames}
        />
      }
    />,
  );
}

function gridOf(boardId: string): Grid {
  const p = boardById(boardId).puzzle;
  return { cols: p.cols, rows: p.rows, blocks: p.blocks };
}

function activeClue(
  clues: readonly Clue[],
  selection: Selection,
): Clue | undefined {
  return clues.find(
    (c) =>
      c.direction === selection.direction && c.cells.includes(selection.cell),
  );
}

/**
 * The demo boards behind `?demo=1`: the real GameStore and engine navigation on fake data.
 * Deliberately left plain (the design pass targets the product surfaces); it stays here so the
 * store, overlay, and reconnect paths can be hacked on without a live session.
 */
function DemoApp({
  config,
  identity,
}: {
  config: AppConfig;
  identity: Identity;
}) {
  const [boardId, setBoardId] = useState(() => {
    const board = boards[0];
    if (!board) throw new Error("no boards defined");
    return board.id;
  });
  const [session, setSession] = useState<FakeSession>(() =>
    createFakeSession(boardById(boardId)),
  );
  const [selection, setSelection] = useState<Selection>(() =>
    initialSelection(gridOf(boardId)),
  );
  const [theme, setTheme] = useState<Theme>(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light",
  );
  const [flashes, setFlashes] = useState<ReadonlyMap<number, FlashEntry>>(
    new Map(),
  );
  const [dismissedCompletion, setDismissedCompletion] = useState(false);
  // Personal navigation prefs (settings slice 1): the demo board honors the same client-local
  // choice as the live game so the two input routes never drift.
  const { prefs: navPrefs } = useNavPrefs();
  const flashNonce = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);

  const store = session.store;
  const version = useSyncExternalStore(store.subscribe, store.getVersion);
  // The same grace as the live surfaces: the pill renders only after a non-live sync state has held
  // past the window, so the demo's fake drop must outlast it (fakeSession RECONNECT_DELAY_MS) to stay
  // demonstrable. `connecting` is the pre-first-welcome state and shows no pill.
  const showReconnectPill = useDelayedFlag(
    store.sync === "resyncing" || store.sync === "reconnecting",
    RECONNECT_OVERLAY_GRACE_MS,
  );
  // Reactions on the demo board (Wave 7.3): the same hook the live game uses, so send + local echo
  // + receive-any + the leader HUD run without a backend. The "Teammate reacts" button below drives
  // the receive path through the fake session. The set resolves from the identity session like the
  // live game (Wave 8.4); with no backend and no personal set that is the default five.
  const reactionSet = usePersonalReactionSet(identity);
  const reactions = useReactions(store, reactionSet);

  const board = boardById(boardId);
  const puzzle = board.puzzle;
  const grid = useMemo(() => gridOf(boardId), [boardId]);
  const frozen = store.status !== "ongoing";
  const boardCompleted = store.status === "completed";
  // Edge-trigger the bloom on a finish seen live, latched on this persistent DemoApp (the mosaic
  // mounts only once completed). "Reset board" unmounts and remounts the session-scoped surface
  // via a fresh key path, so the arc re-arms on the next completion; a reload straight onto a
  // completed demo would land on the settled wash, matching the live rule.
  const bloomOnCompletion = useCompletionBloomEdge(
    store.status,
    store.sync === "live",
  );

  // The settled signal off the mosaic, gating the word loupe exactly as LiveApp does
  // (showsWordLoupe): the glass belongs to the settled record, never the reveal arc.
  const [mosaicSettled, setMosaicSettled] = useState(false);

  // "Reset board" re-arms the completion overlay, so the demo can replay it.
  useEffect(() => {
    if (store.status === "ongoing") setDismissedCompletion(false);
  }, [store.status]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);
  const isDark = theme === "dark";

  useEffect(() => {
    gridRef.current?.focus();
  }, []);

  useEffect(() => () => session.dispose(), [session]);

  useEffect(
    () =>
      store.subscribeFlash(({ cell, by }) => {
        const color = boardColor(store.participants, by, isDark);
        flashNonce.current += 1;
        const nonce = flashNonce.current;
        setFlashes((prev) => new Map(prev).set(cell, { color, nonce }));
      }),
    [store, isDark],
  );

  const onFlashEnd = useCallback((cell: number, nonce: number) => {
    setFlashes((prev) => {
      if (prev.get(cell)?.nonce !== nonce) return prev;
      const next = new Map(prev);
      next.delete(cell);
      return next;
    });
  }, []);

  const fills = useMemo(() => {
    void version;
    const map = new Map<number, string>();
    for (let cell = 0; cell < puzzle.cols * puzzle.rows; cell += 1) {
      const value = store.renderValue(cell);
      if (value !== null) map.set(cell, value);
    }
    return map;
  }, [store, version, puzzle]);

  const filled = useMemo(() => new Set(fills.keys()), [fills]);

  const presence = useMemo(() => {
    void version;
    return boardPresence(
      store.cursors.values(),
      store.participants,
      store.selfUserId ?? SELF_USER_ID,
      isDark,
    );
  }, [store, version, isDark]);

  // The completion overlay's roster, the LiveApp mapping on the fake session's
  // participants, so "Complete game" exercises the real celebration surface here.
  const members: StackMember[] = useMemo(() => {
    void version;
    return store.participants.map((p) => ({
      userId: p.userId,
      name: p.displayName,
      initial: initialOf(p.displayName),
      avatarUrl: p.avatarUrl,
      color: p.color,
      connected: p.connected,
      role: p.role,
    }));
  }, [store, version]);

  // Mosaic-only roster augmentation, demo surface only: the demo boards are pre-seeded with cells
  // whose last writer is the synthetic "seed" id (fakeSession seedCells), which is not a real
  // participant. Giving it a house-gold color lets the demo's last-writer bloom actually paint the
  // solved board, so the `?demo=1` preview shows real color. This never touches the overlay's own
  // `members` (its avatar stack stays the real participants); it feeds only the mosaic's roster.
  const mosaicMembers: StackMember[] = useMemo(
    () => [
      ...members,
      {
        userId: "seed",
        name: "Seed",
        initial: "S",
        avatarUrl: null,
        color: "#b9a88d", // gold-8, the house warm midpoint (celebrationPalette's anchor)
        connected: false,
        role: "solver",
      },
    ],
    [members],
  );

  function switchBoard(id: string): void {
    session.dispose();
    setSession(createFakeSession(boardById(id)));
    setBoardId(id);
    setSelection(initialSelection(gridOf(id)));
    setFlashes(new Map());
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>): void {
    if (!isPlainKey(e)) return;
    // Reaction keys first (leader HUD, mapped fire, `?`/`!` direct keys, captured held repeats);
    // an unmapped key inside the HUD falls through to the letter handler below (Wave 7.3).
    if (reactions.handleKeyDown(e.key, selection.cell, e.repeat)) {
      e.preventDefault();
      return;
    }
    const effect = keyEffect(
      { grid, filled, selection, frozen, prefs: navPrefs },
      e.key,
      e.shiftKey,
    );
    if (effect === null) return;
    e.preventDefault();
    for (const mutation of effect.mutations) {
      if (mutation.type === "placeLetter") {
        store.placeLetter(
          mutation.cell,
          mutation.value,
          undefined,
          mutation.pencil === true,
        );
      } else {
        store.clearCell(mutation.cell);
      }
    }
    setSelection(effect.selection);
  }

  function onCellClick(cell: number): void {
    gridRef.current?.focus();
    const next = cellClick(grid, selection, cell);
    if (next !== null) setSelection(next);
  }

  const allClues: Clue[] = [...puzzle.acrossClues, ...puzzle.downClues];
  const clue = activeClue(allClues, selection);
  const clueCells = clue
    ? clue.cells.map((c) => fills.get(c) ?? "·").join("")
    : "";

  return (
    <div className="mx-auto max-w-[900px] px-5 pt-5 pb-9">
      <header className="flex items-baseline justify-between gap-3 flex-wrap mb-4">
        <div>
          <h1 className="text-lead font-bold m-0">Crossy demo boards</h1>
          <p className="mt-1 text-ui text-text-muted">
            The real store and engine navigation on fake data. The product lives
            at the root; this stays behind <code className="mx-1">?demo=1</code>
            .
          </p>
        </div>
        <AuthBar identity={identity} config={config} />
      </header>

      <SettingsStrip
        boardId={boardId}
        boards={boards.map((b) => ({ id: b.id, label: b.label }))}
        onBoard={switchBoard}
        theme={theme}
        onTheme={setTheme}
      />

      <div className="flex items-center flex-wrap gap-3 my-4">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => session.scribble(selection.cell)}
          >
            Teammate scribble
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => session.gapEvent(selection.cell)}
          >
            Lose an event
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => session.dropConnection()}
          >
            Drop connection
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => session.teammateReact()}
          >
            Teammate reacts
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => session.completeGame()}
          >
            Complete game
          </Button>
          <Button variant="secondary" size="sm" onClick={() => session.reset()}>
            Reset board
          </Button>
        </div>
        <span className="ml-auto text-ui text-text-muted tabular-nums">
          {store.status} / seq {store.seq} / {store.sync}
        </span>
      </div>

      <div
        className="flex items-center gap-2 px-3 py-2 rounded-3 bg-blue-3 mb-2 text-lead min-h-5"
        aria-live="polite"
      >
        {clue ? (
          <>
            <button
              type="button"
              className="font-bold text-text-accent hover:underline"
              onClick={() => {
                gridRef.current?.focus();
                setSelection(clueClick(clue));
              }}
            >
              {clue.number} {clue.direction.toUpperCase()}
            </button>
            <span className="tracking-[0.3em] tabular-nums text-text-muted">
              {clueCells}
            </span>
          </>
        ) : (
          <span className="text-text-subtle">No word on this axis</span>
        )}
      </div>

      <div
        className="min-h-7 flex justify-center items-center mb-1"
        aria-live="polite"
      >
        {showReconnectPill && (
          <span className="inline-block px-3 py-0.5 rounded-full border border-border bg-panel text-text-muted text-caption font-semibold">
            {store.sync === "resyncing" ? "Resyncing..." : "Reconnecting..."}
          </span>
        )}
      </div>

      {boardCompleted ? (
        // The same shared completed-state treatment LiveApp mounts: the contribution mosaic in
        // place of the interactive grid, so `?demo=1` is a faithful, screenshottable preview of the
        // live bloom. The demo has no backend, so no `source`: the owner map is last-writer only,
        // resolved through mosaicMembers (which colors the seeded cells so the preview paints).
        <div
          className="board-wrap relative outline-none max-w-[620px] mx-auto"
          aria-label="Solved crossword grid"
          ref={gridRef}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => reactions.handleKeyUp(e.key)}
        >
          <CompletedMosaic
            store={store}
            puzzle={puzzle}
            letters={fills}
            members={mosaicMembers}
            bloom={bloomOnCompletion}
            onSettledChange={setMosaicSettled}
          />
          {/* The same selection and aim layer LiveApp mounts, so `?demo=1` proves the completed
              board is selectable without a live room: click a cell, the word loupe and fixed focus
              move, and the tray and `/` HUD anchor there (§9). The demo's onCellClick focuses this
              wrapper (gridRef), so keyboard aim survives a click; the grid and mosaic never mount
              at once here (the ternary), so they share the one ref safely. The loupe visual waits
              for the settled record (showsWordLoupe, the iOS/Android parity); the demo has no
              replay, so the second argument is simply false. */}
          <MosaicSelectLayer
            grid={grid}
            selectedCell={selection.cell}
            direction={selection.direction}
            onSelect={onCellClick}
            showsLoupe={showsWordLoupe(mosaicSettled, false)}
          />
          {/* Reactions stay legal in any game status (§9): stickers paint over the mosaic
              exactly as over the live grid, the same treatment LiveApp mounts. */}
          <ReactionStickers
            cols={puzzle.cols}
            rows={puzzle.rows}
            blocks={puzzle.blocks}
            reactions={reactions.entries}
          />
          {reactions.hudOpen && reactions.hudCell !== null && (
            <ReactionHud
              cols={puzzle.cols}
              rows={puzzle.rows}
              cell={reactions.hudCell}
              options={reactionSet.options}
              onReact={reactions.sendFromHud}
            />
          )}
        </div>
      ) : (
        <div
          className="board-wrap relative outline-none max-w-[620px] mx-auto"
          ref={gridRef}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => reactions.handleKeyUp(e.key)}
          aria-label="Crossword grid. Arrow keys move, letters fill, Tab jumps clues."
        >
          <CrosswordGrid
            puzzle={puzzle}
            fills={fills}
            selection={selection}
            presence={presence}
            flashes={flashes}
            onCellClick={onCellClick}
            onFlashEnd={onFlashEnd}
          />
          {/* The sticker layer, an HTML overlay above the SVG (the settle-pop fix). */}
          <ReactionStickers
            cols={puzzle.cols}
            rows={puzzle.rows}
            blocks={puzzle.blocks}
            reactions={reactions.entries}
          />
          {reactions.hudOpen && reactions.hudCell !== null && (
            <ReactionHud
              cols={puzzle.cols}
              rows={puzzle.rows}
              cell={reactions.hudCell}
              options={reactionSet.options}
              onReact={reactions.sendFromHud}
            />
          )}
        </div>
      )}
      {/* The tray stands in every game status (post-completion celebration is intended, §9). */}
      <div className="mt-3 flex justify-center">
        <ReactionTray
          options={reactionSet.options}
          onReact={(emoji) => reactions.send(emoji, selection.cell)}
        />
      </div>

      {store.status === "completed" && !dismissedCompletion && (
        // The completion card, layered over the mosaic board above exactly as in LiveApp: the
        // solved board is now the contribution mosaic (CompletedMosaic, the board swap above), so
        // dismissing this overlay leaves the player on the settled wash. The confetti and the
        // summary card are unchanged; the bloom happens on the board layer beneath. The full static
        // dial and plate still live below (MosaicDemo) for reviewing the frames in isolation.
        <CompletionOverlay
          stats={store.stats}
          fallbackSeconds={0}
          title={board.label}
          members={members}
          selfId={store.selfUserId ?? SELF_USER_ID}
          shareUrl={null}
          onDismiss={() => setDismissedCompletion(true)}
          onHome={() => window.location.assign("/")}
        />
      )}

      <MosaicDemo />
    </div>
  );
}
