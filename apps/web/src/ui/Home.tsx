// The signed-in content surfaces inside the shell (AppShell owns the sidebar and chrome). One
// idea runs through both: a crossword's black-square pattern is its face. The API ships that
// pattern as a solution-free `mask` (PROTOCOL section 12) on every list row, and the Silhouette
// component renders it small in the board's own ink-on-paper tokens.
//
// `/` is the shelf: the rooms you're in as physical objects, cards whose material is the puzzle's
// silhouette, the serif welcome above and the one gold New game action beside it. Each card
// carries the room name, the human facts (players, your role, when it started), and its
// completion state (the base branch's `completedAt`); finished rooms gather in a trailing, quiet
// "Solved" shelf so the live rooms stay up top. Newest first throughout.
//
// `/puzzles` is the hybrid gallery: the few most recent uploads as larger silhouette cards, the
// deeper archive as the existing tight index rows below (date-led, byline, size). Every entry
// starts a fresh game (POST /games), the replay-without-reupload path. The /new dropzone is a
// separate decision and is not absorbed here. `?play=<puzzleId>` is the extension's post-ingest
// play intent (D22): the named puzzle leads the library preselected, one explicit click starts
// the room, and the param is consumed once (playIntent.ts) so a refresh never re-fires it.
//
// Titles and authors come off the API where ingestion parsed them; nothing here invents a
// lifecycle status, because status is session-owned and the API reports only completion
// (DESIGN.md section 9). Both reads are solution-free (INV-6). Fetch shapes and the pure
// formatters live in homeData; the silhouette is the artwork, typography does the rest.
import { Fragment, useEffect, useState } from "react";
import { PlusIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import type { IdentitySession } from "../identity";
import { cx, CapsLabel, Divider } from "./primitives";
import { Silhouette } from "./Silhouette";
import { lostKind } from "./arrivals/arrivals";
import { LostPlinth } from "./arrivals/LostPlinth";
import { QuietAlcove } from "./arrivals/QuietAlcove";
import { useResource } from "./useResource";
import type { Resource } from "./useResource";
import { resolvePlayIntent, strippedPlaySearch } from "./playIntent";
import {
  readRoomsShelf,
  readSkeletonCount,
  writeRoomsShelf,
  writeSkeletonCount,
} from "./skeletonCount";
import {
  featureLabels,
  fetchPuzzles,
  gameTitle,
  geometry,
  isAbandoned,
  isCompleted,
  lastTouched,
  partitionRooms,
  puzzleTitle,
  relativeTime,
  roomState,
  sortByActivity,
  startGameFromPuzzle,
  type GameSummary,
  type PuzzleSummary,
  type Bearer,
} from "./homeData";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";

export type HomeSurface = "games" | "puzzles";

export function Home({
  surface,
  playIntent = null,
  apiBase,
  bearer,
  session,
  games,
  reloadGames,
  onOpenGame,
  onStartGame,
  onCreate,
}: {
  surface: HomeSurface;
  /** The pending play intent (`?play=<puzzleId>`, D22): the library puzzle to preselect for
   * room creation. Consumed once by the puzzles panel; null on a plain library visit. */
  playIntent?: string | null;
  apiBase: string;
  bearer: Bearer;
  session: IdentitySession | null;
  /** The games read is shared with the sidebar (one GET /games, owned by the Router). */
  games: Resource<GameSummary[]>;
  reloadGames: () => void;
  onOpenGame: (gameId: string) => void;
  /** A fresh game just created from a puzzle row: open it, carrying its invite code. */
  onStartGame: (gameId: string, code: string) => void;
  onCreate: () => void;
}) {
  return (
    <div className="h-full min-w-0 p-4 md:p-3 md:pl-0">
      <div className="flex h-full flex-col overflow-hidden rounded-3 border border-border-strong bg-panel shadow-sm">
        {/* The sidebar toggle, anchored in the panel's top-left so a collapse never slides it
            out from under the cursor. Desktop only; the phone header owns the sheet trigger. */}
        <div className="hidden shrink-0 px-3 pt-2 md:block">
          <SidebarTrigger className="text-text-subtle hover:text-text" />
        </div>
        <div className="min-h-0 flex-1">
          {surface === "games" ? (
            <GamesPanel
              state={games}
              reload={reloadGames}
              session={session}
              onOpen={onOpenGame}
              onCreate={onCreate}
            />
          ) : (
            <PuzzlesPanel
              playIntent={playIntent}
              apiBase={apiBase}
              bearer={bearer}
              onNewGame={onStartGame}
              onCreate={onCreate}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/* ---- Panel scaffolding ---- */

function PanelShell({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="h-full overflow-y-auto pb-4">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 md:pt-2">
        <div className="min-w-0">
          <h1 className="m-0 font-display text-title text-text">{title}</h1>
          {subtitle !== undefined && (
            <p className="mt-1 text-ui text-text-muted">{subtitle}</p>
          )}
        </div>
        {action}
      </div>
      <Divider className="mt-3" />
      {children}
    </div>
  );
}

/** The shelf under a panel's header: the loaded lists and their loading state share it. */
const SHELF = "flex flex-col gap-8 px-4 pt-4";

/** A list's first load is one busy region carrying the list's loading line; the bars inside
 * are hidden from assistive tech (docs/design/loading.md). */
function busyRegion(label: string) {
  return { role: "status", "aria-busy": true, "aria-label": label } as const;
}

/**
 * A list's first load (docs/design/loading.md): the loaded list's own shelf and grid at true
 * geometry, holding `count` loading cards, so the list lands where the cards already stand.
 * A count of 0 (the list was empty last visit) reserves nothing: the empty state lands.
 */
function ShelfLoading({
  label,
  grid,
  count,
  card,
}: {
  label: string;
  grid: string;
  count: number;
  card: () => React.ReactNode;
}) {
  return (
    <div {...busyRegion(label)} className={SHELF}>
      {count > 0 && (
        <div className={grid}>
          {Array.from({ length: count }, (_, i) => (
            <Fragment key={i}>{card()}</Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

/** A list that won't load: the Lost Plinth in the panel (docs/design/brand.md, 2026-12-14). */
function PanelError({
  label,
  retryLabel,
  onRetry,
}: {
  label: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  const offline =
    typeof navigator !== "undefined" && navigator.onLine === false;
  return (
    <LostPlinth
      kind={lostKind({ retryable: true, offline })}
      title={label}
      body={offline ? Copy.common.errors.network : undefined}
      retry={{ label: retryLabel, onClick: onRetry }}
    />
  );
}

function PanelEmpty({
  sentence,
  actionLabel,
  onAction,
}: {
  sentence: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <p className="max-w-[24rem] text-body text-text-muted">{sentence}</p>
      <Button variant="default" onClick={onAction}>
        <PlusIcon />
        {actionLabel}
      </Button>
    </div>
  );
}

/* ---- Home: your games ---- */

/** The named welcome with graceful fallbacks; guests get the plain form. */
function welcome(session: IdentitySession | null): string {
  const name = session?.displayName.trim();
  if (
    session === null ||
    session.isAnonymous ||
    name === undefined ||
    name === ""
  ) {
    return Copy.rooms.welcome;
  }
  return Copy.rooms.welcomeNamed({ name });
}

function GamesPanel({
  state,
  reload,
  session,
  onOpen,
  onCreate,
}: {
  state: Resource<GameSummary[]>;
  reload: () => void;
  session: IdentitySession | null;
  onOpen: (gameId: string) => void;
  onCreate: () => void;
}) {
  // Remember the shelf's shape (per section) for the next first load, zero included.
  useEffect(() => {
    if (state.phase !== "ready") return;
    const { live, solved, ended } = partitionRooms(state.data);
    writeRoomsShelf({
      live: live.length,
      solved: solved.length,
      ended: ended.length,
    });
  }, [state]);
  const empty = state.phase === "ready" && state.data.length === 0;
  return (
    <PanelShell
      title={welcome(session)}
      subtitle={Copy.rooms.hint}
      // An empty list puts New game under him instead: one primary on the page.
      action={
        empty ? undefined : (
          <Button variant="default" onClick={onCreate}>
            <PlusIcon />
            {Copy.shell.nav.newGame}
          </Button>
        )
      }
    >
      {state.phase === "loading" && <RoomsLoading />}
      {state.phase === "error" && (
        <PanelError
          label={Copy.rooms.loadFailed}
          retryLabel={Copy.rooms.retry}
          onRetry={reload}
        />
      )}
      {state.phase === "ready" &&
        (state.data.length === 0 ? (
          <QuietAlcove onStart={onCreate} />
        ) : (
          <GamesList games={state.data} onOpen={onOpen} />
        ))}
    </PanelShell>
  );
}

/** The room card's frame, shared by RoomCard and RoomCardLoading so the two cannot drift. */
const roomCard = {
  frame:
    "flex w-full flex-col overflow-hidden rounded-4 border border-border bg-panel text-left",
  face: "block border-b border-border bg-sand-2 p-4",
  art: "mx-auto h-auto w-full max-w-[8rem]",
  body: "flex min-w-0 flex-col gap-1 px-4 py-3",
  name: "text-3 font-medium",
  facts: "text-1",
};

/** The room grid's columns: one on a phone, more as the panel widens. */
const ROOM_GRID =
  "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

/**
 * One room as a physical object: the puzzle's silhouette is the card's material, the name and
 * facts sit beside it. The whole card opens the game. A completed room reads quietly done, the
 * silhouette dimmed and a small "Solved" caption in place of the started line, no loud badge. A
 * host-ended room reads the same quiet way, its caption "Ended" instead: both terminal, both out
 * of the live flow, distinguished only by the caption and their trailing section.
 */
function RoomCard({
  game,
  now,
  onOpen,
}: {
  game: GameSummary;
  now: Date;
  onOpen: (gameId: string) => void;
}) {
  const title = gameTitle(game);
  const done = isCompleted(game);
  const ended = isAbandoned(game);
  // Both terminal states dim the silhouette and drop the activity line; the two are mutually
  // exclusive (PROTOCOL §12), so at most one is true.
  const terminal = done || ended;
  const players = game.memberCount;
  return (
    <button
      type="button"
      onClick={() => onOpen(game.gameId)}
      aria-label={Copy.rooms.card.label({ title, state: roomState(game) })}
      data-testid="room-card"
      className={cx(
        roomCard.frame,
        "group transition-colors hover:border-border-strong focus-visible:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
      )}
    >
      {/* The silhouette fills the card's top: the face you recognize before the name. */}
      <span className={roomCard.face}>
        <Silhouette
          mask={game.puzzle.mask}
          muted={terminal}
          className={roomCard.art}
        />
      </span>
      <span className={roomCard.body}>
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={cx("min-w-0 flex-1 truncate text-text", roomCard.name)}
          >
            {title}
          </span>
          {game.role !== "host" && (
            <Badge variant="neutral" className="shrink-0 capitalize">
              {Copy.rooms.card.role({ role: game.role })}
            </Badge>
          )}
        </span>
        <span className={cx(roomCard.facts, "text-text-muted")}>
          {done ? (
            <span className="text-text-subtle">
              {Copy.rooms.card.solved({ players })}
            </span>
          ) : ended ? (
            <span className="text-text-subtle">
              {Copy.rooms.card.ended({ players })}
            </span>
          ) : game.lastActivityAt !== null ? (
            // A played game reads by when it was last touched, the activity the list orders on.
            Copy.rooms.card.active({
              players,
              time: relativeTime(lastTouched(game), now),
            })
          ) : (
            // Never played: fall back to when the room was created.
            Copy.rooms.card.started({
              players,
              time: relativeTime(game.createdAt, now),
            })
          )}
        </span>
      </span>
    </button>
  );
}

/** A room card before its room arrives: the same frame, a sand square where the silhouette
 * will sit (the mask is unknown, so square), a bar per line. Not a button, not focusable. */
function RoomCardLoading() {
  return (
    <div className={roomCard.frame} data-testid="room-card">
      <div className={roomCard.face}>
        <Skeleton className={cx(roomCard.art, "aspect-square")} />
      </div>
      <div className={roomCard.body}>
        <SkeletonText className={roomCard.name} bar="w-3/5" />
        <SkeletonText className={roomCard.facts} bar="w-2/5" />
      </div>
    </div>
  );
}

/** `count` loading room cards in the room grid, or nothing for an empty section. */
function RoomGridLoading({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className={ROOM_GRID}>
      {Array.from({ length: count }, (_, i) => (
        <RoomCardLoading key={i} />
      ))}
    </div>
  );
}

/** The rooms shelf's first load, in last visit's shape: live cards, then the Solved and Ended
 * sections with their real labels, capped (skeletonCount). Read once, when loading begins. */
function RoomsLoading() {
  const [plan] = useState(readRoomsShelf);
  return (
    <RoomShelf
      {...busyRegion(Copy.rooms.loading)}
      live={<RoomGridLoading count={plan.live} />}
      solved={plan.solved > 0 && <RoomGridLoading count={plan.solved} />}
      ended={plan.ended > 0 && <RoomGridLoading count={plan.ended} />}
    />
  );
}

/** A responsive gallery of room cards: one column on a phone, more as the panel widens. */
function RoomGrid({
  games,
  now,
  onOpen,
}: {
  games: readonly GameSummary[];
  now: Date;
  onOpen: (gameId: string) => void;
}) {
  return (
    <div className={ROOM_GRID}>
      {games.map((g) => (
        <RoomCard key={g.gameId} game={g} now={now} onOpen={onOpen} />
      ))}
    </div>
  );
}

/**
 * The rooms shelf's frame, shared by GamesList and RoomsLoading so the two cannot drift: the
 * live grid, then a labelled Solved section, then a labelled Ended section. A section passed
 * `false` renders nothing, its label included.
 */
function RoomShelf({
  live,
  solved,
  ended,
  ...props
}: Omit<React.ComponentProps<"div">, "className" | "children"> & {
  live: React.ReactNode;
  solved: React.ReactNode;
  ended: React.ReactNode;
}) {
  return (
    <div {...props} className={SHELF}>
      {live}
      {solved !== false && (
        <ShelfSection label={Copy.rooms.section.solved}>{solved}</ShelfSection>
      )}
      {ended !== false && (
        <ShelfSection label={Copy.rooms.section.ended}>{ended}</ShelfSection>
      )}
    </div>
  );
}

/** One trailing shelf section: its caps label over its grid. */
function ShelfSection({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <CapsLabel className="text-text-subtle">{label}</CapsLabel>
      {children}
    </section>
  );
}

/**
 * The shelf: live rooms first as silhouette cards, then a trailing "Solved" section, then an
 * "Ended" section for host-ended rooms, each gathering its terminal rooms so the shelf reads calm
 * and current at the top. Ordering inside each group is most-recently-active first (sortByActivity),
 * the same order the API sends, so the room you last touched leads. An empty group renders no
 * section, so an all-live shelf carries no trailing headers.
 */
function GamesList({
  games,
  onOpen,
}: {
  games: readonly GameSummary[];
  onOpen: (gameId: string) => void;
}) {
  const now = new Date();
  const { live, solved, ended } = partitionRooms(sortByActivity(games));
  return (
    <RoomShelf
      live={
        live.length > 0 && <RoomGrid games={live} now={now} onOpen={onOpen} />
      }
      solved={
        solved.length > 0 && (
          <RoomGrid games={solved} now={now} onOpen={onOpen} />
        )
      }
      ended={
        ended.length > 0 && <RoomGrid games={ended} now={now} onOpen={onOpen} />
      }
    />
  );
}

/* ---- Puzzles: the library ---- */

function PuzzlesPanel({
  playIntent,
  apiBase,
  bearer,
  onNewGame,
  onCreate,
}: {
  /** The pending play intent's puzzle id (D22), or null on a plain library visit. */
  playIntent: string | null;
  apiBase: string;
  bearer: Bearer;
  onNewGame: (gameId: string, code: string) => void;
  onCreate: () => void;
}) {
  const [starting, setStarting] = useState<string | null>(null);
  // The intent is consumed into state at mount and the `?play=` param is stripped below, so a
  // refresh or a copied address never reopens the flow; dismissing it clears the state copy.
  const [intent, setIntent] = useState(playIntent);
  const [state, reload] = useResource<PuzzleSummary[]>(
    () => fetchPuzzles(apiBase, bearer),
    [apiBase, bearer],
  );

  useEffect(() => {
    const cleaned = strippedPlaySearch(window.location.search);
    if (cleaned === null) return;
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${cleaned}`,
    );
  }, []);

  const resolution = resolvePlayIntent(intent, state);

  // Remember the library's size for the next first load, zero included.
  useEffect(() => {
    if (state.phase === "ready")
      writeSkeletonCount("puzzles", state.data.length);
  }, [state]);

  async function start(p: PuzzleSummary): Promise<void> {
    setStarting(p.puzzleId);
    try {
      const { gameId, inviteCode } = await startGameFromPuzzle(
        apiBase,
        bearer,
        p.puzzleId,
      );
      onNewGame(gameId, inviteCode);
    } catch {
      // Stay on the list and let the row's button recover; a toast would be noise here.
      setStarting(null);
    }
  }

  return (
    <PanelShell title={Copy.shell.nav.puzzles} subtitle={Copy.puzzles.hint}>
      {state.phase === "loading" && <PuzzlesLoading />}
      {state.phase === "error" && (
        <PanelError
          label={Copy.puzzles.loadFailed}
          retryLabel={Copy.puzzles.retry}
          onRetry={reload}
        />
      )}
      {resolution.kind === "found" && (
        <PlayIntentLead
          puzzle={resolution.puzzle}
          starting={starting === resolution.puzzle.puzzleId}
          onStart={start}
          onDismiss={() => setIntent(null)}
        />
      )}
      {resolution.kind === "unknown" && (
        <PlayIntentMiss onDismiss={() => setIntent(null)} />
      )}
      {state.phase === "ready" &&
        (state.data.length === 0 ? (
          <PanelEmpty
            sentence={Copy.puzzles.empty}
            actionLabel={Copy.shell.nav.newGame}
            onAction={onCreate}
          />
        ) : (
          <PuzzlesLibrary
            puzzles={state.data}
            starting={starting}
            onStart={start}
          />
        ))}
    </PanelShell>
  );
}

/**
 * The play intent's landing (D22): the extension ingests, opens `/puzzles?play=<id>`, and the
 * named puzzle waits here preselected above the library. The one action is the same New game
 * click every row has; landing on the URL never creates anything by itself.
 */
function PlayIntentLead({
  puzzle,
  starting,
  onStart,
  onDismiss,
}: {
  puzzle: PuzzleSummary;
  starting: boolean;
  onStart: (p: PuzzleSummary) => void;
  onDismiss: () => void;
}) {
  const features = featureLabels(puzzle.features);
  const facts = [
    ...(puzzle.author !== null && puzzle.author.trim() !== ""
      ? [puzzle.author]
      : []),
    geometry(puzzle.cols, puzzle.rows),
    ...(features.length > 0 ? [features.join(" · ")] : []),
  ].join(" · ");
  return (
    <section className="flex flex-col gap-3 px-4 pt-4">
      <CapsLabel className="text-text-subtle">
        {Copy.puzzles.intent.kicker}
      </CapsLabel>
      <div className="flex flex-wrap items-center gap-4 rounded-4 border border-border bg-panel px-4 py-3">
        <Silhouette mask={puzzle.mask} className="h-auto w-14 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-body font-medium text-text">
            {puzzleTitle(puzzle)}
          </div>
          <div className="mt-0.5 truncate text-caption text-text-muted">
            {facts}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onDismiss}>
            {Copy.puzzles.intent.dismiss}
          </Button>
          <Button
            variant="default"
            size="sm"
            disabled={starting}
            onClick={() => onStart(puzzle)}
          >
            {starting ? Copy.puzzles.starting : Copy.puzzles.start}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** The intent named a puzzle this account does not have (foreign, deleted, or a stale link):
 * say so calmly above the library and leave everything else usable. */
function PlayIntentMiss({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-3 border border-border bg-sand-2 px-4 py-3">
      <p className="m-0 text-ui text-text-muted">
        {Copy.puzzles.intent.missing}
      </p>
      <Button variant="ghost" size="sm" onClick={onDismiss}>
        {Copy.puzzles.intent.missingDismiss}
      </Button>
    </div>
  );
}

function Th({
  children,
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      className={cx(
        "border-b border-border-strong px-4 py-2 text-left text-caption font-medium text-text-muted",
        className,
      )}
    >
      {children}
    </th>
  );
}

/** How many recent uploads lead the library as larger silhouette cards; the rest is the index. */
const GALLERY_COUNT = 4;

/** The gallery's columns. */
const GALLERY_GRID = "grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4";

/** Gallery cards drawn while the library loads: last visit's count, never past the gallery. */
const PUZZLES_SKELETON = { cap: GALLERY_COUNT, fallback: 3 };

/** The puzzle card's frame, shared by PuzzleCard and PuzzleCardLoading so the two cannot drift. */
const puzzleCard = {
  frame:
    "flex flex-col overflow-hidden rounded-4 border border-border bg-panel",
  face: "border-b border-border bg-sand-2 p-4",
  art: "mx-auto h-auto w-full max-w-[9rem]",
  body: "flex min-w-0 flex-1 flex-col gap-1 px-4 py-3",
  name: "text-3 font-medium",
  byline: "text-1",
  facts: "mt-0.5 text-1",
  action: "px-4 pb-4",
};

/**
 * One recent upload as a larger silhouette card. The face leads; the parsed title, the byline,
 * and size sit beneath; the one action starts a fresh game. Same behavior as an index row, given
 * the gallery's larger frame.
 */
function PuzzleCard({
  puzzle,
  starting,
  onStart,
}: {
  puzzle: PuzzleSummary;
  starting: boolean;
  onStart: (p: PuzzleSummary) => void;
}) {
  const features = featureLabels(puzzle.features);
  return (
    <div className={puzzleCard.frame}>
      <div className={puzzleCard.face}>
        <Silhouette mask={puzzle.mask} className={puzzleCard.art} />
      </div>
      <div className={puzzleCard.body}>
        <div className={cx("truncate text-text", puzzleCard.name)}>
          {puzzleTitle(puzzle)}
        </div>
        {puzzle.author !== null && puzzle.author.trim() !== "" && (
          <div className={cx("truncate text-text-muted", puzzleCard.byline)}>
            {puzzle.author}
          </div>
        )}
        <div
          className={cx(
            "flex items-center gap-2 text-text-subtle",
            puzzleCard.facts,
          )}
        >
          <span className="font-mono tabular-nums">
            {geometry(puzzle.cols, puzzle.rows)}
          </span>
          {features.length > 0 && <span aria-hidden>·</span>}
          {features.length > 0 && <span>{features.join(" · ")}</span>}
        </div>
      </div>
      <div className={puzzleCard.action}>
        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          disabled={starting}
          onClick={() => onStart(puzzle)}
        >
          {starting ? Copy.puzzles.starting : Copy.puzzles.start}
        </Button>
      </div>
    </div>
  );
}

/** A gallery card before its puzzle arrives: the same frame, a sand square at the silhouette's
 * footprint, a bar per line (title, byline, size), and a block where the Start button stands.
 * Not a button, not focusable. */
function PuzzleCardLoading() {
  return (
    <div className={puzzleCard.frame}>
      <div className={puzzleCard.face}>
        <Skeleton className={cx(puzzleCard.art, "aspect-square")} />
      </div>
      <div className={puzzleCard.body}>
        <SkeletonText className={puzzleCard.name} bar="w-3/4" />
        <SkeletonText className={puzzleCard.byline} bar="w-1/2" />
        <SkeletonText className={puzzleCard.facts} bar="w-1/4" />
      </div>
      <div className={puzzleCard.action}>
        {/* Button size="sm"'s footprint (button.tsx): 1.5rem tall, the recipe's radius-2. */}
        <Skeleton className="h-[1.5rem] w-full" />
      </div>
    </div>
  );
}

/** The library's first load: gallery cards only, since the index follows past GALLERY_COUNT
 * and never shows without them. The count is read once, when loading begins. */
function PuzzlesLoading() {
  const [count] = useState(() =>
    readSkeletonCount("puzzles", PUZZLES_SKELETON),
  );
  return (
    <ShelfLoading
      label={Copy.puzzles.loading}
      grid={GALLERY_GRID}
      count={count}
      card={() => <PuzzleCardLoading />}
    />
  );
}

/**
 * The library, the hybrid gallery: the most recent uploads lead as larger silhouette cards, then
 * the deeper archive follows as the tight index (date-led, byline, size). Desktop is a columned
 * table, mobile stacks each row so it never clips. Every entry's one action starts a fresh game.
 * When there are only a few uploads, they are all gallery cards and the index simply does not
 * render, so a small library reads as a clean wall of faces rather than a table of one row.
 */
function PuzzlesLibrary({
  puzzles,
  starting,
  onStart,
}: {
  puzzles: readonly PuzzleSummary[];
  starting: string | null;
  onStart: (p: PuzzleSummary) => void;
}) {
  const gallery = puzzles.slice(0, GALLERY_COUNT);
  const archive = puzzles.slice(GALLERY_COUNT);
  return (
    <div className={SHELF}>
      <div className={GALLERY_GRID}>
        {gallery.map((p) => (
          <PuzzleCard
            key={p.puzzleId}
            puzzle={p}
            starting={starting === p.puzzleId}
            onStart={onStart}
          />
        ))}
      </div>
      {archive.length > 0 && (
        <section className="flex flex-col gap-3">
          <CapsLabel className="text-text-subtle">
            {Copy.puzzles.archive}
          </CapsLabel>
          <PuzzlesIndex
            puzzles={archive}
            starting={starting}
            onStart={onStart}
          />
        </section>
      )}
    </div>
  );
}

/**
 * The deeper archive as tight index rows: desktop a columned table led by the parsed title and
 * author, mobile a stacked list so a row never clips. Unchanged behavior from the prior uploads
 * table; every row's one action starts a fresh game from that puzzle.
 */
function PuzzlesIndex({
  puzzles,
  starting,
  onStart,
}: {
  puzzles: readonly PuzzleSummary[];
  starting: string | null;
  onStart: (p: PuzzleSummary) => void;
}) {
  const now = new Date();
  return (
    <>
      <table className="hidden w-full border-collapse text-ui md:table">
        <thead>
          <tr>
            <Th>{Copy.puzzles.column.puzzle}</Th>
            <Th>{Copy.puzzles.column.size}</Th>
            <Th>{Copy.puzzles.column.features}</Th>
            <Th>{Copy.puzzles.column.uploaded}</Th>
            <Th className="text-right">
              <span className="sr-only">{Copy.puzzles.column.start}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {puzzles.map((p) => {
            const features = featureLabels(p.features);
            return (
              <tr
                key={p.puzzleId}
                className="border-b border-border last:border-0"
              >
                {/* w-2/5 + max-w-0 gives the title real room and still truncates overflow. */}
                <td className="w-2/5 max-w-0 px-4 py-2">
                  <div className="truncate font-medium text-text">
                    {puzzleTitle(p)}
                  </div>
                  {p.author !== null && p.author.trim() !== "" && (
                    <div className="mt-0.5 truncate text-caption text-text-muted">
                      {p.author}
                    </div>
                  )}
                </td>
                <td className="px-4 py-2 font-mono text-text tabular-nums whitespace-nowrap">
                  {geometry(p.cols, p.rows)}
                </td>
                <td className="px-4 py-2">
                  {features.length === 0 ? (
                    <span className="text-text-subtle">
                      {Copy.puzzles.feature.none}
                    </span>
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      {features.map((f) => (
                        <Badge key={f} variant="gold">
                          {f}
                        </Badge>
                      ))}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2 whitespace-nowrap text-text-muted">
                  {relativeTime(p.createdAt, now)}
                </td>
                <td className="px-4 py-2 text-right">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={starting === p.puzzleId}
                    onClick={() => onStart(p)}
                  >
                    {starting === p.puzzleId
                      ? Copy.puzzles.starting
                      : Copy.puzzles.start}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <ul className="m-0 list-none p-0 md:hidden">
        {puzzles.map((p) => {
          const features = featureLabels(p.features);
          const meta = [
            geometry(p.cols, p.rows),
            ...(features.length > 0 ? [features.join(" · ")] : []),
            relativeTime(p.createdAt, now),
          ].join(" · ");
          return (
            <li
              key={p.puzzleId}
              className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-text">
                  {puzzleTitle(p)}
                </div>
                <div className="mt-0.5 truncate text-caption text-text-muted">
                  {p.author !== null && p.author.trim() !== ""
                    ? `${p.author} · ${meta}`
                    : meta}
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={starting === p.puzzleId}
                onClick={() => onStart(p)}
              >
                {starting === p.puzzleId
                  ? Copy.puzzles.starting
                  : Copy.puzzles.start}
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
