// The signed-in shell: one sidebar around one content frame, the claude.ai shape on the v2
// language. Pinned on top: the wordmark (home), New game (the one accent action), Search (the
// command menu, its chord at the trailing edge), Puzzles (the library) and, for an account that has it,
// Studio. The middle is the account's crews, if it has any (crews/SidebarCrews.tsx), over the
// recent-games list off GET /games: live games
// first, ordered by when they were last touched (COALESCE(lastActivityAt, createdAt), the
// same coalesce rule the shelf uses), a small muted check ahead of any finished one; then a
// collapsed "Solved" disclosure gathers the finished games out of the main flow (completedAt
// present, read from the session-owned game_state under the API's read grant, DESIGN.md
// section 9), so the recents read current. The profile, a plain row, holds the bottom.
//
// Collapse model: shadcn's Sidebar gives the icon rail, cmd+B, and the mobile Sheet; this
// shell controls `open` (railRest.ts). In a room the rail rests collapsed to its icon strip
// whatever the stored choice, so the board keeps the room and the room's bar leads with back;
// ⌘B or Show sidebar opens it for a look until the person leaves the room, without touching the
// stored choice. Beside a puzzle open in the Studio it rests the same way, and opens over the puzzle
// (OverPuzzle.tsx). Everywhere else an explicit toggle wins and persists in localStorage next to
// the theme choice. On phones there is no rail: home surfaces get a slim header that
// opens the sheet, and the game stays full-bleed with its own back affordance.
//
// Motion: an explicit toggle animates, everything else snaps. The shell arms the CSS
// choreography (styles.css, "Sidebar collapse/expand choreography") by setting
// data-animate on the provider inside the toggle handler, and drops it during render
// whenever the route changes, so a route-driven default flip (home -> game) and first
// paint land instantly. The choreography itself: leaving content dissolves at once, the
// rail glides with every icon holding still inside it, arriving content reveals once
// there is room.
// The brand block and profile row below are shaped for that: the mark, the trigger, and
// the avatar are single persistent elements (focus survives a toggle), and wide content
// is pinned to the expanded width so nothing reflows or re-truncates mid-flight.
import { initialOf } from "@crossy/protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ExitIcon,
  GearIcon,
  HamburgerMenuIcon,
  MoonIcon,
  SunIcon,
} from "@radix-ui/react-icons";
import { SquareIcon } from "./SquareIcon";
import { Copy } from "@crossy/copy/web";
import type { Identity, IdentitySession } from "../identity";
import type { Navigate, Route } from "../nav";
import {
  createHref,
  crewHref,
  crewsHref,
  gameHref,
  homeHref,
  puzzlesHref,
  settingsHref,
  slopHref,
  studioHref,
} from "../nav";
import { Divider, Logo } from "./primitives";
import { OnStageProvider, useStageTaken } from "./arrivals/onStage";
import { cn } from "@/lib/utils";
import { useRoomClock } from "./useRoomClock";
import { useTheme } from "./useTheme";
import { useFeature } from "@/hooks/useFeature";
import type { Resource } from "./useResource";
import {
  compactTime,
  gameTitle,
  isCompleted,
  sidebarShelves,
  lastTouched,
  recentsRestingRows,
  roomState,
} from "./homeData";
import { readSkeletonCount, writeSkeletonCount } from "./skeletonCount";
import { overPuzzle, railOpen, railRests } from "./railRest";
import { OverPuzzle } from "./OverPuzzle";
import { accountMenuEntries } from "./accountMenu";
import type { SidebarPref } from "./railRest";
import { DeluxeCard } from "../plan/DeluxeCard";
import { usePlan } from "../plan/PlanProvider";
import { showsPlan } from "../plan/PlanSection";
import { SidebarCrews } from "../crews/SidebarCrews";
import { useCrewsDesk } from "../crews/desk";
import { StayingToast } from "../crews/StayingToast";
import { HeaderWaiting, SidebarWaiting } from "../crews/WaitingCount";
import { ShortcutsOpener } from "../shortcuts/opener";
import { shellCommands } from "./shellCommands";
import { CommandMenu } from "../commands/CommandMenu";
import { CommandMenuEntry } from "../commands/CommandMenuEntry";
import { useCommandMenu, useCommands } from "../commands/CommandMenuProvider";
import { ShortcutsDialog } from "../shortcuts/ShortcutsDialog";
import { SHELL_CHORDS } from "../shortcuts/chords";
import { useChord } from "../shortcuts/useChord";
import { isMacPlatform } from "../commands/hotkey";
import type { GameSummary } from "./homeData";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

/** Sidebar preference, stored only on an explicit toggle (localStorage, like the theme). */
const SIDEBAR_PREF_KEY = "crossy-sidebar";

function storedPref(): SidebarPref | null {
  try {
    const v = window.localStorage.getItem(SIDEBAR_PREF_KEY);
    return v === "expanded" || v === "collapsed" ? v : null;
  } catch {
    return null;
  }
}

export function AppShell({
  route,
  params,
  navigate,
  identity,
  games,
  reloadGames,
  children,
}: {
  route: Route;
  params: URLSearchParams;
  navigate: Navigate;
  identity: Identity;
  /** The recents read (GET /games) is owned by the Router and shared with the home panel. */
  games: Resource<GameSummary[]>;
  reloadGames: () => void;
  children: React.ReactNode;
}) {
  // Where the rail does not rest, the user's explicit toggle (any run) wins, expanded without one.
  // In a room, and beside an open puzzle, it rests collapsed; a toggle there opens it for a look (`peek`) until that changes.
  const [pref, setPref] = useState<SidebarPref | null>(() => storedPref());
  const [peek, setPeek] = useState(false);
  const open = railOpen({ route, pref, peek });

  // Animate only the explicit toggle. onOpenChange fires for exactly those (trigger,
  // cmd+B); a route-driven default flip changes `open` without it. Dropping the flag
  // during the same render that sees a new route (the render-phase adjustment pattern)
  // guarantees the disarm and the width change reach the DOM in one commit, so the
  // browser never paints an armed transition around a navigation.
  const [animate, setAnimate] = useState(false);
  const routeKey =
    route.kind === "game"
      ? `game:${route.gameId}`
      : route.kind === "studio"
        ? `studio:${route.puzzleId ?? ""}`
        : route.kind === "crews"
          ? `crews:${route.crewId ?? ""}`
          : route.kind;
  const [lastRouteKey, setLastRouteKey] = useState(routeKey);
  if (routeKey !== lastRouteKey) {
    setLastRouteKey(routeKey);
    if (animate) setAnimate(false);
    // Every room, and every puzzle, opens with the rail at rest.
    if (peek) setPeek(false);
  }

  const rests = railRests(route);
  const onOpenChange = useCallback(
    (next: boolean) => {
      setAnimate(true);
      if (rests) {
        setPeek(next);
        return;
      }
      const value: SidebarPref = next ? "expanded" : "collapsed";
      setPref(value);
      try {
        window.localStorage.setItem(SIDEBAR_PREF_KEY, value);
      } catch {
        // Private mode or blocked storage: keep the in-memory choice, skip persistence.
      }
    },
    [rests],
  );

  const activeGameId = route.kind === "game" ? route.gameId : null;
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const studio = useFeature(identity, "studio");
  const slop = useFeature(identity, "slop");
  const over = overPuzzle(route);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);

  return (
    <SidebarProvider
      open={open}
      onOpenChange={onOpenChange}
      data-animate={animate ? "true" : undefined}
      data-over={over || undefined}
      className="h-dvh overflow-hidden"
    >
      <TooltipProvider delayDuration={150}>
        {/* A page that shows him takes the stage, and the chrome's mark steps aside. */}
        <OnStageProvider>
          <CrossySidebar
            route={route}
            studio={studio}
            slop={slop}
            params={params}
            navigate={navigate}
            session={identity.getSession()}
            games={games}
            onReloadGames={reloadGames}
            activeGameId={activeGameId}
            onSignOut={() => void identity.signOut()}
          />
          <ShellCommands
            route={route}
            studio={studio}
            slop={slop}
            params={params}
            navigate={navigate}
            games={games}
            activeGameId={activeGameId}
            onShortcuts={openShortcuts}
            onLeave={closeShortcuts}
          />
          <CommandMenu />
          {over && <OverPuzzle />}
          {/* The Studio has a list of its own over an open puzzle, on the same key. */}
          {!over && (
            <ShortcutsDialog
              open={shortcutsOpen}
              onOpenChange={setShortcutsOpen}
              hrefFor={(section) => `${settingsHref(params)}#${section}`}
              onLink={(section) => {
                navigate(settingsHref(params));
                // Settings renders on this navigation; land on the section once it has.
                requestAnimationFrame(() =>
                  document.getElementById(section)?.scrollIntoView(),
                );
              }}
            />
          )}
          <SidebarInset className="h-dvh min-h-0 overflow-hidden">
            {!rests && (
              <MobileHeader onHome={() => navigate(homeHref(params))} />
            )}
            {/* The room's own panel opens the shortcuts dialog too (GameToolbar's you door). */}
            <ShortcutsOpener value={openShortcuts}>
              <div className="min-h-0 min-w-0 flex-1">{children}</div>
            </ShortcutsOpener>
            <StayingToast onHome={() => navigate(homeHref(params))} />
            <DeluxeCard
              hidden={
                over ||
                route.kind === "game" ||
                route.kind === "slop-link" ||
                route.kind === "settings"
              }
            />
          </SidebarInset>
        </OnStageProvider>
      </TooltipProvider>
    </SidebarProvider>
  );
}

/** The shell's command menu rows (shellCommands.tsx), live wherever the shell is: the sidebar's
 * places, crews and rooms, the sidebar toggle and the theme, and the key that opens Settings. Inside the
 * provider, for the sidebar's state. */
function ShellCommands({
  route,
  studio,
  slop,
  params,
  navigate,
  games,
  activeGameId,
  onShortcuts,
  onLeave,
}: {
  route: Route;
  /** The account has the Studio. */
  studio: boolean;
  /** The account has Slop. */
  slop: boolean;
  params: URLSearchParams;
  navigate: Navigate;
  games: Resource<GameSummary[]>;
  activeGameId: string | null;
  onShortcuts: () => void;
  /** A key pressed over the shortcuts list goes to another page: close the list. */
  onLeave: () => void;
}) {
  const { open, toggleSidebar, setOpenMobile } = useSidebar();
  const { setOpen: setMenuOpen } = useCommandMenu();
  const { preference, setPreference } = useTheme();
  // The desk is a new object each render; what the rows need of it is not.
  const desk = useCrewsDesk();
  const you = desk?.you ?? null;
  const crews = desk?.crews ?? null;
  const now = useRoomClock();
  const mac = useMemo(
    () =>
      typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent),
    [],
  );
  const openSettings = useCallback(
    () => navigate(settingsHref(params)),
    [navigate, params],
  );
  useChord(SHELL_CHORDS.settings, () => {
    if (route.kind === "settings") return;
    // The key works over whatever the shell has open, and none of it belongs over Settings.
    onLeave();
    setMenuOpen(false);
    setOpenMobile(false);
    openSettings();
  });
  const commands = useMemo(
    () =>
      shellCommands({
        routeKind: route.kind,
        studio,
        slop,
        crews: you === null || crews === null ? null : { you, all: crews },
        activeCrewId: route.kind === "crews" ? (route.crewId ?? null) : null,
        overPuzzle: overPuzzle(route),
        activeGameId,
        games,
        now,
        sidebarOpen: open,
        mac,
        theme: preference,
        on: {
          home: () => navigate(homeHref(params)),
          puzzles: () => navigate(puzzlesHref(params)),
          newGame: () => navigate(createHref(params)),
          settings: openSettings,
          studio: () => navigate(studioHref(params)),
          slop: () => navigate(slopHref(params)),
          crew: (crewId) => navigate(crewHref(crewId, params)),
          allCrews: () => navigate(crewsHref(params)),
          room: (gameId) => navigate(gameHref(gameId, params)),
          toggleSidebar,
          theme: setPreference,
          shortcuts: onShortcuts,
        },
      }),
    [
      route,
      studio,
      slop,
      you,
      crews,
      activeGameId,
      games,
      now,
      open,
      mac,
      preference,
      navigate,
      params,
      openSettings,
      toggleSidebar,
      setPreference,
      onShortcuts,
    ],
  );
  useCommands(commands);
  return null;
}

/** The phone header for home surfaces: wordmark plus the sheet trigger. The game screen and an open
 * puzzle deliberately have no counterpart; each stays full-bleed and its bar leads back. */
function MobileHeader({ onHome }: { onHome: () => void }) {
  const { toggleSidebar } = useSidebar();
  const onStage = useStageTaken();
  return (
    <div className="px-4 pt-4 md:hidden">
      <div className="flex h-12 items-center justify-between rounded-3 border border-border bg-panel px-3">
        <button
          type="button"
          onClick={onHome}
          className="inline-flex items-center rounded-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          aria-label={Copy.shell.home}
        >
          <Logo mark={!onStage} />
        </button>
        <div className="flex items-center gap-1">
          <HeaderWaiting onHome={onHome} />
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleSidebar}
            aria-label={Copy.shell.sidebar.openMenu}
          >
            <HamburgerMenuIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}

function CrossySidebar({
  route,
  studio,
  slop,
  params,
  navigate,
  session,
  games,
  onReloadGames,
  activeGameId,
  onSignOut,
}: {
  route: Route;
  /** The account has the Studio. */
  studio: boolean;
  /** The account has Slop. */
  slop: boolean;
  params: URLSearchParams;
  navigate: Navigate;
  session: IdentitySession | null;
  games: Resource<GameSummary[]>;
  onReloadGames: () => void;
  activeGameId: string | null;
  onSignOut: () => void;
}) {
  const { setOpenMobile } = useSidebar();
  const go = useCallback(
    (to: string) => {
      setOpenMobile(false);
      navigate(to);
    },
    [setOpenMobile, navigate],
  );
  const now = useRoomClock();
  const onStage = useStageTaken();
  // Known already, it is there from the first paint. The one time it is heard of later, the first
  // visit in this browser, its row opens and what is under it slides.
  const [studioAtFirst] = useState(studio);
  const [slopAtFirst] = useState(slop);

  return (
    <Sidebar collapsible="icon">
      {/* One gutter in both states: px-2 (8px) either side of a 32px column is the 48px
          rail exactly, so every icon below sits on the rail's center line whether the rail
          is open or closed, and nothing inside the sidebar moves while it glides. The rail
          only uncovers or clips what is already in place. */}
      <SidebarHeader className="gap-3 px-2 py-3">
        {/* The brand block: the mark, with the wordmark dissolving in place as the rail
            narrows. The mark is one element across both states, so keyboard focus survives
            a toggle. The sidebar toggle itself lives in the content panel (never the rail),
            so nothing reflows under the cursor when the rail collapses. Mark 24, inset 4
            into the 32 column and 8 into the 40-tall block, so it is centered on the rail.
            The block clips the wordmark at the narrowing rail's edge. */}
        <div className="relative h-[40px] overflow-x-clip">
          <button
            type="button"
            onClick={() => go(homeHref(params))}
            className={cn(
              "absolute top-2 left-1 inline-flex items-center rounded-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
              // With him on the page the block is the wordmark alone, so the narrow rail,
              // where the wordmark tucks away, holds nothing to see or to reach.
              onStage && "group-data-[collapsible=icon]:invisible",
            )}
            aria-label={Copy.shell.home}
          >
            {!onStage && <Logo withName={false} />}
            {/* The wordmark half of the Logo lockup (primitives.tsx), split out so it can
                dissolve while the mark holds still. It never changes size or place: at rail
                width it leaves the flow (absolute at the same spot, the flex parent still
                centering it), so the button, and its focus ring, shrink to the mark while
                the word fades where it stands. Type recipe kept in sync with Logo: display
                serif, semibold, 18px (24 * 0.75), 6px gap. */}
            <span
              className={cn(
                "sidebar-dissolve ml-1.5 font-display text-[18px] leading-none font-semibold tracking-[-0.00625em] whitespace-nowrap group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:left-full group-data-[collapsible=icon]:opacity-0",
                onStage && "ml-0",
              )}
            >
              {Copy.common.appName}
            </span>
          </button>
        </div>
        <SidebarMenu className="gap-1">
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={Copy.shell.nav.newGame}
              onClick={() => go(createHref(params))}
              isActive={route.kind === "create"}
              aria-current={route.kind === "create" ? "page" : undefined}
              className="text-gold-11 hover:bg-gold-3 hover:text-gold-12 active:bg-gold-3 active:text-gold-12"
            >
              <SquareIcon name="new" />
              <span>{Copy.shell.nav.newGame}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <CommandMenuEntry />
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={Copy.shell.nav.puzzles}
              onClick={() => go(puzzlesHref(params))}
              isActive={route.kind === "puzzles"}
              aria-current={route.kind === "puzzles" ? "page" : undefined}
              variant="muted"
            >
              <SquareIcon name="puzzles" />
              <span>{Copy.shell.nav.puzzles}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {slop && (
            <SidebarMenuItem data-arrives={!slopAtFirst || undefined}>
              <SidebarMenuButton
                tooltip={Copy.slop.name}
                onClick={() => go(slopHref(params))}
                isActive={route.kind === "slop-link"}
                aria-current={route.kind === "slop-link" ? "true" : undefined}
                variant="muted"
              >
                <SquareIcon name="slop" />
                <span>{Copy.slop.name}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {studio && (
            <SidebarMenuItem data-arrives={!studioAtFirst || undefined}>
              <SidebarMenuButton
                tooltip={Copy.shell.nav.studio}
                onClick={() => go(studioHref(params))}
                isActive={route.kind === "studio"}
                // Over an open puzzle it leads to the list of them.
                aria-current={
                  route.kind !== "studio"
                    ? undefined
                    : overPuzzle(route)
                      ? "true"
                      : "page"
                }
                variant="muted"
              >
                <SquareIcon name="studio" />
                <span>{Copy.shell.nav.studio}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarWaiting onHome={() => go(homeHref(params))} />
        </SidebarMenu>
      </SidebarHeader>

      {/* The dashed rule only earns its place by separating the nav from the recents below
          it; at rail width the recents dissolve, so the rule dissolves with them (same clock)
          and returns on expand, rather than hanging under the icons with nothing to divide. */}
      <div className="sidebar-dissolve px-2 group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:opacity-0">
        <Divider />
      </div>

      {/* Recents make no sense at rail width, so the group dissolves with the rail (the
          content block itself keeps its flex-1 so the profile stays pinned to the foot);
          the icons above stay as the persistent affordances. The group is pinned to the
          expanded width (not w-full) and clipped by SidebarContent, so its rows never
          reflow or re-truncate while the rail moves; visibility rides the fade so the
          rows leave the tab order exactly as `hidden` had them. */}
      <SidebarContent>
        <SidebarGroup className="sidebar-dissolve w-(--sidebar-width) p-2 group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:opacity-0">
          <SidebarGroupContent>
            <SidebarCrews
              activeCrewId={
                route.kind === "crews" ? (route.crewId ?? null) : null
              }
              allActive={route.kind === "crews" && route.crewId === undefined}
              onOpen={(crewId) => go(crewHref(crewId, params))}
              onAll={() => go(crewsHref(params))}
            />
            <RecentGames
              games={games}
              onReload={onReloadGames}
              activeGameId={activeGameId}
              onOpen={(gameId) => go(gameHref(gameId, params))}
              now={now}
            />
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* overflow-hidden clips the pinned-width profile row at the rail edge mid-flight. */}
      <SidebarFooter className="overflow-hidden">
        <AccountRow
          routeKind={route.kind}
          session={session}
          onSignOut={onSignOut}
          onSettings={() => go(settingsHref(params))}
        />
      </SidebarFooter>
    </Sidebar>
  );
}

function RecentGames({
  games,
  onReload,
  activeGameId,
  onOpen,
  now,
}: {
  games: Resource<GameSummary[]>;
  onReload: () => void;
  activeGameId: string | null;
  onOpen: (gameId: string) => void;
  now: Date;
}) {
  // Remember how many rows the list stood at rest, for the next first load (zero included).
  useEffect(() => {
    if (games.phase === "ready")
      writeSkeletonCount("recents", recentsRestingRows(games.data, now));
  }, [games, now]);
  if (games.phase === "loading") return <RecentGamesLoading />;
  if (games.phase === "error") {
    return (
      <div className="flex flex-col items-start gap-1.5 px-2 py-1.5">
        <span className="text-caption text-text-subtle">
          {Copy.rooms.loadFailed}
        </span>
        <Button type="button" variant="quietLink" onClick={onReload}>
          {Copy.rooms.retry}
        </Button>
      </div>
    );
  }
  if (games.data.length === 0) {
    return (
      <p className="m-0 px-2 py-1.5 text-caption text-text-subtle">
        {Copy.rooms.sidebar.empty}
      </p>
    );
  }
  return (
    <RecentGamesList
      games={games.data}
      activeGameId={activeGameId}
      onOpen={onOpen}
      now={now}
    />
  );
}

/** Recents rows drawn while the list loads: last visit's count, at most what a laptop-height
 * sidebar shows without scrolling. */
const RECENTS_SKELETON = { cap: 12, fallback: 4 };

/** The recents' first load: menu-row skeletons in the ready list's own menu, as many as the
 * list stood at rest last visit. The count is read once, when loading begins. */
function RecentGamesLoading() {
  const [count] = useState(() =>
    readSkeletonCount("recents", RECENTS_SKELETON),
  );
  return (
    <SidebarMenu
      className="gap-0.5"
      aria-busy="true"
      aria-label={Copy.rooms.loading}
    >
      {Array.from({ length: count }, (_, i) => (
        <SidebarMenuItem key={i}>
          <SidebarMenuSkeleton />
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

/**
 * The ready sidebar list: live games first, ordered by the coalesce rule (sortByActivity), then the
 * collapsed solved shelves (Recently solved, Earlier solves), then one quiet "N ended rooms"
 * disclosure for host-ended games (no Ended shelf beside the solved ones), each gathering its
 * terminal games out of the main flow so the recents read current. A game is classified by its
 * mutually exclusive terminal timestamps (PROTOCOL §12): completed into Solved, abandoned into
 * Ended, neither stays live. Each disclosure defaults collapsed but opens when the active game
 * (the aria-current row) is inside it, so a terminal game a person is inside never vanishes; a
 * manual toggle wins after that. An empty group renders no disclosure at all (the shelf's
 * no-empty-header rule).
 */
export function RecentGamesList({
  games,
  activeGameId,
  onOpen,
  now,
}: {
  games: readonly GameSummary[];
  activeGameId: string | null;
  onOpen: (gameId: string) => void;
  now: Date;
}) {
  const { live, recent, archive, ended, reveal } = sidebarShelves(games, now);
  return (
    <SidebarMenu className="gap-0.5">
      {live.map((g) => (
        <RecentGameRow
          key={g.gameId}
          game={g}
          active={g.gameId === activeGameId}
          showCheck
          onOpen={onOpen}
          now={now}
        />
      ))}

      <CollapsedShelf
        label={Copy.rooms.section.recent}
        reveal={reveal}
        games={recent}
        activeGameId={activeGameId}
        onOpen={onOpen}
        now={now}
      />
      <CollapsedShelf
        label={Copy.rooms.section.archive}
        games={archive}
        activeGameId={activeGameId}
        onOpen={onOpen}
        now={now}
      />
      <CollapsedShelf
        label={Copy.rooms.section.endedCount({ count: ended.length })}
        quiet
        games={ended}
        activeGameId={activeGameId}
        onOpen={onOpen}
        now={now}
      />
    </SidebarMenu>
  );
}

/**
 * Terminal groups open for fresh solves or whenever the active game moves
 * into it (so an aria-current row is never invisible); the shell persists across navigation, so
 * this tracks the transition, not just mount. The effect only ever opens; a manual collapse
 * afterwards stands until the active game changes into the shelf again. Renders nothing when the
 * group is empty (the no-empty-header rule). The per-row check icon is redundant inside a labeled
 * section, so rows here drop it (showCheck={false}); row content is otherwise identical.
 */
function CollapsedShelf({
  reveal = null,
  label,
  quiet = false,
  games,
  activeGameId,
  onOpen,
  now,
}: {
  reveal?: string | null;
  label: string;
  /** The ended rooms' disclosure: the label is the whole sentence, counted ("2 ended rooms"),
   * in sentence case and the muted caption, so it reads as a fold, not a shelf. */
  quiet?: boolean;
  games: readonly GameSummary[];
  activeGameId: string | null;
  onOpen: (gameId: string) => void;
  now: Date;
}) {
  const activeInside = games.some((g) => g.gameId === activeGameId);
  const [expanded, setExpanded] = useState(activeInside || !!reveal);
  useEffect(() => {
    if (reveal) setExpanded(true);
  }, [reveal]);
  useEffect(() => {
    if (activeInside) setExpanded(true);
  }, [activeInside, activeGameId]);

  if (games.length === 0) return null;
  return (
    <>
      <SidebarMenuItem>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className={cn(
            "flex w-full items-center gap-1.5 px-2 py-1.5 text-caption text-text-subtle hover:text-text-muted",
            !quiet && "font-semibold uppercase tracking-[var(--tracking-caps)]",
          )}
        >
          {expanded ? (
            <ChevronDownIcon className="size-3.5 shrink-0" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0" />
          )}
          <span>{label}</span>
          {!quiet && (
            <span aria-hidden className="font-mono tabular-nums">
              · {games.length}
            </span>
          )}
        </button>
      </SidebarMenuItem>
      {expanded &&
        games.map((g) => (
          <RecentGameRow
            key={g.gameId}
            game={g}
            active={g.gameId === activeGameId}
            showCheck={false}
            onOpen={onOpen}
            now={now}
          />
        ))}
    </>
  );
}

/** One recent-game row. `showCheck` carries the muted completion check only where it is not
 * already implied by a labeled section (live rows keep it; rows inside the Solved section drop
 * it). Row content is otherwise identical in both places. */
function RecentGameRow({
  game,
  active,
  showCheck,
  onOpen,
  now,
}: {
  game: GameSummary;
  active: boolean;
  showCheck: boolean;
  onOpen: (gameId: string) => void;
  now: Date;
}) {
  const title = gameTitle(game);
  const done = isCompleted(game);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        onClick={() => onOpen(game.gameId)}
        isActive={active}
        aria-current={active ? "page" : undefined}
        title={Copy.rooms.sidebar.row({ title, state: roomState(game) })}
        className="font-normal text-text-muted data-active:font-normal"
      >
        {done && showCheck && (
          <CheckIcon
            aria-label={Copy.rooms.sidebar.solvedMark}
            className="size-3.5 shrink-0 text-text-subtle"
          />
        )}
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className="shrink-0 font-mono text-caption tabular-nums text-text-subtle">
          {compactTime(lastTouched(game), now)}
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** The account menu items, shared by the full row and the rail's avatar-only trigger. In a room
 * the theme toggle stands down (accountMenu.ts): the rail's avatar is room chrome there.
 * Personal concerns only: party mode moved to the game toolbar's Share popover (owner ruling,
 * docs/design/room-actions-control.md R3 — the projector is the room's reach, not an account
 * setting). */
function AccountMenu({
  routeKind,
  onSignOut,
  onSettings,
}: {
  routeKind: Route["kind"];
  onSignOut: () => void;
  onSettings: () => void;
}) {
  const { theme, toggle } = useTheme();
  const entries = accountMenuEntries(routeKind);
  const plan = usePlan();
  // Only its owner reads this, and in a room nobody reads anything of a plan.
  const deluxe =
    routeKind !== "game" && showsPlan(plan) && plan.usage?.plan === "deluxe";
  return (
    <>
      <DropdownMenuLabel className="text-text-muted">
        {Copy.shell.account.title}
      </DropdownMenuLabel>
      <DropdownMenuItem onClick={onSettings}>
        <GearIcon />
        {Copy.settings.title}
        {deluxe && (
          <span className="ml-auto text-text-subtle">
            {Copy.plan.name.deluxe}
          </span>
        )}
      </DropdownMenuItem>
      {entries.includes("theme") && (
        <DropdownMenuItem onClick={toggle}>
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          {theme === "dark"
            ? Copy.shell.theme.toLight
            : Copy.shell.theme.toDark}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={onSignOut}>
        <ExitIcon />
        {Copy.common.signOut}
      </DropdownMenuItem>
    </>
  );
}

/** The profile at the sidebar's foot: one plain row on its ground, the game rows' height, left edge and
 * hover, and the whole of it opens the account menu. At rail width it condenses to the picture, which
 * opens the same menu. The two are stacked, centred on one line, and crossfade on the dissolve/reveal
 * clocks; the row is pinned to its expanded width so its text never reflows while the rail moves, and
 * the footer clips it at the rail edge. */
export function AccountRow({
  routeKind,
  session,
  onSignOut,
  onSettings,
}: {
  routeKind: Route["kind"];
  session: IdentitySession | null;
  onSignOut: () => void;
  onSettings: () => void;
}) {
  const name = session?.displayName ?? Copy.shell.account.you;
  // A guest with no name is already called Guest.
  const guest = session?.isAnonymous === true && name !== Copy.common.guest;
  const initial = initialOf(name) || "·";
  const avatarUrl = session?.avatarUrl;
  const avatar = (className?: string) => (
    <Avatar size="sm" className={className} aria-hidden>
      {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
      <AvatarFallback className="bg-gold-4 text-gold-11">
        {initial}
      </AvatarFallback>
    </Avatar>
  );
  return (
    <div className="relative">
      {/* Pinned width: the footer gutter is px-2, so the row is the sidebar width minus 16px in
          every state. */}
      <div className="sidebar-dissolve w-[calc(var(--sidebar-width)-16px)] group-data-[collapsible=icon]:invisible group-data-[collapsible=icon]:opacity-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton title={name} className="[&_svg]:size-3.5">
              {avatar("data-[size=sm]:size-[1.25rem]")}
              <span className="min-w-0 truncate">{name}</span>
              {guest && (
                <span className="shrink-0 text-caption font-normal text-text-subtle">
                  {Copy.common.guest}
                </span>
              )}
              <HamburgerMenuIcon className="ml-auto text-text-muted group-hover/menu-button:text-text group-data-open/menu-button:text-text" />
              <span className="sr-only">{Copy.shell.account.title}</span>
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <AccountMenu
              routeKind={routeKind}
              onSignOut={onSignOut}
              onSettings={onSettings}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {/* The rail's picture: on the row's centre line, centered in the rail's 32px column (48 minus
          the px-2 gutters), the same column in both states. */}
      <div className="sidebar-reveal invisible absolute inset-y-0 left-0 flex w-6 items-center justify-center opacity-0 group-data-[collapsible=icon]:visible group-data-[collapsible=icon]:opacity-100">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={Copy.shell.account.title}
              className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              {avatar()}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="end" className="w-52">
            <AccountMenu
              routeKind={routeKind}
              onSignOut={onSignOut}
              onSettings={onSettings}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
