import { colorForUser, initialOf } from "@crossy/protocol";
import { Link2Icon, PlayIcon } from "@radix-ui/react-icons";
import { SquareIcon } from "./SquareIcon";
import { buildShareUrl } from "../domain/invite";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTheme } from "./useTheme";
import { useRoomClock } from "./useRoomClock";
import { RoomJoin } from "./RoomJoin";
import { copyWithToast } from "./copyToast";
import { Face, SelfSquare } from "./roomFaces";
import { identityColor } from "./identityRoster";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { HomeAsks } from "../asks/HomeAsks";
import { useHomeAsks } from "../asks/useHomeAsks";
import { Copy } from "@crossy/copy/web";
import type { IdentitySession } from "../identity";
import { cx, CapsLabel } from "./primitives";
import { LIST_ROW, LIST_ROW_ART, LIST_ROW_NAME } from "./listRow";
import { PageFrame, PanelShell } from "./PagePanel";
import { PanelError } from "./PanelError";
import { Silhouette } from "./Silhouette";
import { ErrorLine } from "./ErrorLine";
import { QuietAlcove } from "./arrivals/QuietAlcove";
import type { Resource } from "./useResource";
import { usePuzzles } from "../newGame/usePuzzles";
import { resolvePlayIntent, strippedPlaySearch } from "./playIntent";
import {
  readRoomsShelf,
  readSkeletonCount,
  writeRoomsShelf,
  writeSkeletonCount,
} from "./skeletonCount";
import {
  ROOMS_PAGE,
  featureLabels,
  gameTitle,
  geometry,
  canCopyInvite,
  compactTime,
  membersOf,
  lastTouched,
  homeShelves,
  puzzleTitle,
  relativeTime,
  roomState,
  type GameSummary,
  type PuzzleSummary,
  type Bearer,
} from "./homeData";
import { useCrewsDesk } from "../crews/desk";
import { HomeCrews } from "../crews/HomeCrews";
import {
  CrewNotices,
  InvitationBand,
  PassedInvitations,
  useStandAtHome,
} from "../crews/HomeInvitations";
import { useWaiting } from "../crews/InvitationsProvider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";

export type HomeSurface = "games" | "puzzles";

/** The way to rooms older than the ones shown. */
export interface OlderRooms {
  readonly state: "rest" | "reading" | "failed";
  readonly show: () => void;
}

export function Home({
  surface,
  playIntent = null,
  apiBase,
  bearer,
  session,
  games,
  olderRooms = null,
  reloadGames,
  onOpenGame,
  onNewGame,
  onCreate,
  onCrew,
  onAllCrews,
  making,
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
  /** Null when every room is shown. */
  olderRooms?: OlderRooms | null;
  reloadGames: () => void;
  onOpenGame: (gameId: string) => void;
  /** To New game, with a puzzle from the library chosen. */
  onNewGame: (puzzleId: string) => void;
  onCreate: () => void;
  onCrew: (crewId: string) => void;
  onAllCrews: () => void;
  /** Into a room somebody asked the reader in, on the clue. */
  /** The card of a puzzle being made, or nothing (slop/HomeSlop.tsx). */
  making?: React.ReactNode;
}) {
  return (
    <PageFrame>
      {surface === "games" ? (
        <GamesPanel
          apiBase={apiBase}
          bearer={bearer}
          state={games}
          older={olderRooms}
          reload={reloadGames}
          session={session}
          onOpen={onOpenGame}
          onCreate={onCreate}
          onCrew={onCrew}
          onAllCrews={onAllCrews}
          making={making}
        />
      ) : (
        <PuzzlesPanel
          playIntent={playIntent}
          apiBase={apiBase}
          bearer={bearer}
          onNewGame={onNewGame}
          onCreate={onCreate}
        />
      )}
    </PageFrame>
  );
}

/* ---- Panel scaffolding ---- */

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
        <SquareIcon name="new" />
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
  apiBase,
  bearer,
  state,
  older,
  reload,
  session,
  onOpen,
  onCreate,
  onCrew,
  onAllCrews,
  making,
}: {
  apiBase: string;
  bearer: Bearer;
  state: Resource<GameSummary[]>;
  older: OlderRooms | null;
  reload: () => void;
  session: IdentitySession | null;
  onOpen: (gameId: string) => void;
  onCreate: () => void;
  onCrew: (crewId: string) => void;
  onAllCrews: () => void;
  making: React.ReactNode;
}) {
  const empty = state.phase === "ready" && state.data.length === 0;
  const desk = useCrewsDesk();
  const crews = desk !== null && (
    <div className="flex flex-col gap-3 px-3 pt-3 md:px-5 md:pt-4">
      <CrewNotices />
      <HomeCrews desk={desk} onOpen={onCrew} onAll={onAllCrews} />
    </div>
  );
  // An empty home is about its first room, unless there are already people to solve with.
  const crewsLead =
    !empty || (desk?.crews.phase === "ready" && desk.crews.data.length > 0);
  const page = useRef<HTMLDivElement>(null);
  useStandAtHome(page);
  // Rooms somebody asked the reader in, which are drawn here and not again below.
  const asks = useHomeAsks(page);
  const askedIn = useMemo(
    () => new Set(asks.rooms.map((room) => room.gameId)),
    [asks.rooms],
  );
  const games = useMemo(
    () =>
      state.phase === "ready"
        ? state.data.filter((game) => !askedIn.has(game.gameId))
        : null,
    [state, askedIn],
  );
  // Join is the page's one gold button while something waits.
  const waits = useWaiting().invitations > 0;
  return (
    <PanelShell
      title={welcome(session)}
      page={page}
      top={<InvitationBand />}
      action={
        <div className="flex flex-wrap gap-2">
          <RoomJoin apiBase={apiBase} bearer={bearer} onOpen={onOpen} />
          {!empty && (
            <Button
              size="lg"
              variant={waits ? "secondary" : "default"}
              onClick={onCreate}
            >
              <SquareIcon name="new" />
              {Copy.shell.nav.newGame}
            </Button>
          )}
        </div>
      }
    >
      {asks.rooms.length > 0 && (
        <div className="px-3 pt-3 md:px-5 md:pt-4">
          <HomeAsks asks={asks} />
        </div>
      )}
      <div className="slop-home px-3 pt-3 empty:hidden md:px-5 md:pt-4">
        {making}
      </div>
      {/* The rooms below are what there was: the older ones say so by their own button. */}
      {state.phase === "ready" &&
        state.stale === true &&
        older?.state !== "failed" && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pt-3 md:px-5 md:pt-4">
            <ErrorLine>{Copy.rooms.loadFailed}</ErrorLine>
            <Button variant="quietLink" onClick={reload}>
              {Copy.rooms.retry}
            </Button>
          </div>
        )}
      {crewsLead && crews}
      {state.phase === "error" && (
        <PanelError
          label={Copy.rooms.loadFailed}
          retryLabel={Copy.rooms.retry}
          onRetry={reload}
        />
      )}
      {empty
        ? asks.rooms.length === 0 && <QuietAlcove onStart={onCreate} />
        : state.phase !== "error" && (
            <GamesList
              games={games}
              selfId={session?.userId}
              onOpen={onOpen}
              older={older}
            />
          )}
      {!crewsLead && crews}
      {desk !== null && (
        <div className="px-3 pt-2 md:px-5">
          <PassedInvitations />
        </div>
      )}
    </PanelShell>
  );
}

type CardProps = {
  game: GameSummary;
  now: Date;
  onOpen: (id: string) => void;
  selfId: string | undefined;
};

/** The people with a seat in a room, as faces, or as the bar of their colours under a solved one. */
function RoomPeople({
  game,
  selfId,
  bar = false,
}: {
  game: GameSummary;
  selfId: string | undefined;
  bar?: boolean;
}) {
  const dark = useTheme().theme === "dark";
  const members = membersOf(game);
  if (!members.length) return null;
  if (bar)
    return (
      <span className="flex h-0.75 overflow-hidden rounded-full">
        {members.map((m) => (
          <span
            key={m.userId}
            className="flex-1"
            style={{ background: identityColor(colorForUser(m.userId), dark) }}
          />
        ))}
      </span>
    );
  return (
    <span
      className="flex shrink-0 items-center -space-x-1"
      title={members.map((m) => m.name).join(", ")}
    >
      {members.slice(0, 4).map((m) => {
        const member = {
          ...m,
          initial: initialOf(m.name),
          connected: true,
          color: colorForUser(m.userId),
        };
        return m.userId === selfId ? (
          <SelfSquare key={m.userId} member={member} isDark={dark} />
        ) : (
          <Face key={m.userId} member={member} isDark={dark} ring />
        );
      })}
      {members.length > 4 && (
        <span className="pl-2 text-caption">+{members.length - 4}</span>
      )}
    </span>
  );
}

function roomAge(iso: string, now: Date) {
  const time = compactTime(iso, now);
  return time === Copy.rooms.sidebar.age.now
    ? time
    : Copy.rooms.card.ago({ time });
}

/** One room's card on the home shelf. It names the room, its people and its age, never the
 * person's own seat: no role badge, and no "Spectator" anywhere (Home.test.tsx). */
export function RoomCard({
  game,
  now,
  onOpen,
  selfId,
  kind,
}: { kind: "live" | "recent" | "row" } & CardProps) {
  const title = gameTitle(game);
  const people = <RoomPeople game={game} selfId={selfId} />;
  const link = canCopyInvite(game)
    ? buildShareUrl({ code: game.inviteCode ?? null })
    : null;
  const age = compactTime(
    game.completedAt ?? game.abandonedAt ?? lastTouched(game),
    now,
  );
  const label = Copy.rooms.card.label({ title, state: roomState(game) });
  const props = {
    "data-testid": "room-card",
    onClick: () => onOpen(game.gameId),
  };
  const name = <span className={LIST_ROW_NAME}>{title}</span>;
  if (kind === "recent" && game.completedAt) {
    const time = Copy.rooms.card.finished({
      time: roomAge(game.completedAt, now),
    });
    return (
      <button
        {...props}
        aria-label={[title, time, Copy.rooms.card.replay].join(", ")}
        className={RECENT}
      >
        <span className="flex items-center gap-3">
          <span className="flex w-16 shrink-0 flex-col gap-1">
            <Silhouette mask={game.puzzle.mask} className="size-16" />
            <RoomPeople game={game} selfId={selfId} bar />
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            {name}
            <span className="text-caption text-text-muted">{time}</span>
            {people}
          </span>
        </span>
        <span className="flex border-t border-dashed border-gold-6 pt-2">
          <span className="inline-flex items-center gap-1 rounded-2 border border-border bg-panel px-2 py-1 text-caption font-medium">
            <PlayIcon />
            {Copy.rooms.card.replay}
          </span>
        </span>
      </button>
    );
  }
  const row = kind === "row";
  return (
    <div className="relative min-w-0">
      <button {...props} aria-label={label} className={row ? ROW : LIVE}>
        {row ? (
          <Silhouette mask={game.puzzle.mask} className={LIST_ROW_ART} />
        ) : (
          <span className={FACE}>
            <Silhouette
              mask={game.puzzle.mask}
              className="mx-auto size-28 max-w-full"
            />
          </span>
        )}
        <span
          className={
            row
              ? "min-w-0 flex-1"
              : "flex flex-1 flex-col justify-between gap-2 p-2 md:p-3"
          }
        >
          {name}
          {!row &&
            game.name &&
            game.puzzle.title &&
            game.puzzle.title !== title && (
              <span className="-mt-2 hidden truncate text-caption text-text-subtle md:block">
                {game.puzzle.title}
              </span>
            )}
          {!row && (
            <span className="flex min-h-5 flex-wrap items-center justify-between gap-1">
              {people}
              {!link && (
                <span className="font-mono text-caption text-text-muted">
                  {age}
                </span>
              )}
            </span>
          )}
        </span>
        {row &&
          (link ? (
            <>
              {people}
              <span className="w-28 shrink-0" />
            </>
          ) : (
            <>
              {people}
              <span className="min-w-6 text-right font-mono text-caption text-text-muted">
                {age}
              </span>
            </>
          ))}
      </button>
      {link && (
        <button
          type="button"
          onClick={() => void copyWithToast(link, "inviteLink")}
          className={cx(
            "absolute right-2 flex min-h-11 items-center",
            row ? "top-0" : "bottom-0",
          )}
        >
          <span className="inline-flex items-center gap-1 rounded-2 border border-gold-6 bg-fill-gold px-2 py-1 text-caption font-medium text-text-accent">
            <Link2Icon />
            {Copy.rooms.card.copyInvite}
          </span>
        </button>
      )}
    </div>
  );
}

const LIVE =
  "flex h-54 w-full flex-col overflow-hidden rounded-3 border border-border bg-panel text-left hover:border-border-strong md:h-62";
const FACE =
  "flex h-34 shrink-0 items-center justify-center border-b border-border bg-sand-2 p-2 md:h-36";
const ROW = `${LIST_ROW} hover:bg-sand-2`;
const RECENT =
  "flex h-36 w-68 shrink-0 snap-start flex-col justify-between rounded-3 border border-gold-6 bg-panel-feature p-3 text-left hover:border-gold-8 md:w-auto md:min-w-0";
const GRID = "grid grid-cols-2 gap-2 md:gap-4 lg:grid-cols-3";
// It scrolls, and would cut a ring round a card, so the cards stand 4px in from its edge.
const STRIP =
  "-m-1 flex snap-x scroll-px-1 gap-3 overflow-x-auto p-1 md:grid md:grid-cols-2 lg:grid-cols-3";

function GamesList({
  games,
  onOpen,
  selfId,
  older,
}: {
  games: readonly GameSummary[] | null;
  onOpen: (id: string) => void;
  selfId: string | undefined;
  older: OlderRooms | null;
}) {
  const now = useRoomClock();
  const phone = useIsMobile();
  const limit = phone ? 4 : 3;
  const [plan] = useState(readRoomsShelf);
  const [remembered] = useState(() =>
    readSkeletonCount("rooms-recent", { fallback: 0, cap: 4 }),
  );
  const { live, recent, archive, ended } = homeShelves(games ?? [], now, limit);
  useEffect(() => {
    // The next visit opens on the newest rooms alone, however far down this one went.
    if (!games || games.length > ROOMS_PAGE) return;
    writeRoomsShelf({
      live: live.length,
      solved: recent.length + archive.length,
      ended: ended.length,
    });
    writeSkeletonCount("rooms-recent", recent.length);
  }, [games, live.length, recent.length, archive.length, ended.length]);
  const recentCount = games
    ? recent.length
    : Math.min(plan.solved, remembered, limit);
  const liveCount = games ? live.length : plan.live;
  const archiveCount = games ? archive.length : plan.solved - recentCount;
  const endedCount = games ? ended.length : plan.ended;
  const cap = phone ? 2 : liveCount;
  function cards(
    list: GameSummary[],
    count: number,
    kind: "live" | "recent" | "row",
  ) {
    if (games)
      return list.map((game) => (
        <RoomCard key={game.gameId} {...{ game, selfId, onOpen, now, kind }} />
      ));
    return Array.from({ length: count }, (_, i) => (
      <div
        key={i}
        data-testid="room-card"
        className={kind === "live" ? LIVE : kind === "recent" ? RECENT : ROW}
      >
        {kind === "live" && (
          <div className={FACE}>
            <Skeleton className="size-28" />
          </div>
        )}
        <div className="w-full p-2">
          <SkeletonText className="text-ui" bar="w-3/5" />
        </div>
      </div>
    ));
  }
  return (
    <div
      {...(games ? {} : busyRegion(Copy.rooms.loading))}
      className="flex min-w-0 flex-col gap-4 px-3 pt-3 md:gap-5 md:px-5 md:pt-4"
    >
      {liveCount > 0 && (
        <div className="space-y-2">
          <h2 className="text-body font-semibold">{Copy.rooms.section.live}</h2>
          <div className={GRID}>
            {cards(live.slice(0, cap), Math.min(cap, liveCount), "live")}
          </div>
          {liveCount > cap && (
            <div>{cards(live.slice(cap), liveCount - cap, "row")}</div>
          )}
        </div>
      )}
      {recentCount > 0 && (
        <section className="space-y-2">
          <h2 className="text-body font-semibold">
            {Copy.rooms.section.recent}
          </h2>
          <div className={STRIP}>{cards(recent, recentCount, "recent")}</div>
        </section>
      )}
      {(archiveCount > 0 || endedCount > 0) && (
        <div className="border-t border-dashed border-border pt-2">
          {archiveCount > 0 && (
            <section>
              <CapsLabel className="text-text-subtle">
                {Copy.rooms.section.archive}
              </CapsLabel>
              {cards(archive, archiveCount, "row")}
            </section>
          )}
          {endedCount > 0 && (
            <details>
              <summary className="cursor-pointer py-3 text-caption text-text-muted">
                {Copy.rooms.section.endedCount({ count: endedCount })}
              </summary>
              {cards(ended, endedCount, "row")}
            </details>
          )}
        </div>
      )}
      {older !== null && (
        <div className="flex flex-col items-start gap-2">
          <Button
            variant="quietLink"
            disabled={older.state === "reading"}
            onClick={older.show}
          >
            {Copy.rooms.showOlder}
          </Button>
          {older.state === "failed" && (
            <ErrorLine>{Copy.rooms.loadFailed}</ErrorLine>
          )}
        </div>
      )}
    </div>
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
  onNewGame: (puzzleId: string) => void;
  onCreate: () => void;
}) {
  // The intent is consumed into state at mount and the `?play=` param is stripped below, so a
  // refresh or a copied address never reopens the flow; dismissing it clears the state copy.
  const [intent, setIntent] = useState(playIntent);
  const library = usePuzzles(apiBase, bearer);
  const { phase, puzzles, rest, retry } = library;

  useEffect(() => {
    const cleaned = strippedPlaySearch(window.location.search);
    if (cleaned === null) return;
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}${cleaned}`,
    );
  }, []);

  const resolution = resolvePlayIntent(intent, library);

  // Remember the library's size for the next first load, zero included.
  useEffect(() => {
    if (phase === "ready") writeSkeletonCount("puzzles", puzzles.length);
  }, [phase, puzzles]);

  return (
    <PanelShell title={Copy.shell.nav.puzzles} subtitle={Copy.puzzles.hint}>
      {phase === "loading" && <PuzzlesLoading />}
      {phase === "error" && (
        <PanelError
          label={Copy.puzzles.loadFailed}
          retryLabel={Copy.puzzles.retry}
          onRetry={retry}
        />
      )}
      {resolution.kind === "found" && (
        <PlayIntentLead
          puzzle={resolution.puzzle}
          onNewGame={onNewGame}
          onDismiss={() => setIntent(null)}
        />
      )}
      {resolution.kind === "unknown" && (
        <PlayIntentMiss onDismiss={() => setIntent(null)} />
      )}
      {phase === "ready" &&
        (puzzles.length === 0 ? (
          <PanelEmpty
            sentence={Copy.puzzles.empty}
            actionLabel={Copy.shell.nav.newGame}
            onAction={onCreate}
          />
        ) : (
          <PuzzlesLibrary puzzles={puzzles} onNewGame={onNewGame} />
        ))}
      {phase === "ready" && rest === "failed" && (
        <div className="flex flex-col items-start gap-2 px-4 pb-4">
          <ErrorLine>{Copy.create.restFailed}</ErrorLine>
          <Button variant="secondary" size="sm" onClick={retry}>
            {Copy.puzzles.retry}
          </Button>
        </div>
      )}
    </PanelShell>
  );
}

/**
 * The play intent's landing (D22): the extension ingests, opens `/puzzles?play=<id>`, and the
 * named puzzle waits here preselected above the library. The one action is the same New game
 * click every row has, which opens New game with the puzzle chosen; nothing here creates a room.
 */
function PlayIntentLead({
  puzzle,
  onNewGame,
  onDismiss,
}: {
  puzzle: PuzzleSummary;
  onNewGame: (puzzleId: string) => void;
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
            onClick={() => onNewGame(puzzle.puzzleId)}
          >
            {Copy.puzzles.start}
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
        "border-b border-border px-4 py-2 text-left text-caption font-medium text-text-muted",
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
  art: "mx-auto h-auto w-full max-w-36",
  body: "flex min-w-0 flex-1 flex-col gap-1 px-4 py-3",
  name: "text-3 font-medium",
  byline: "text-1",
  facts: "mt-0.5 text-1",
  action: "px-4 pb-4",
};

/**
 * One recent upload as a larger silhouette card. The face leads; the parsed title, the byline,
 * and size sit beneath; the one action opens New game with the puzzle chosen. Same behavior as an index row, given
 * the gallery's larger frame.
 */
function PuzzleCard({
  puzzle,
  onNewGame,
}: {
  puzzle: PuzzleSummary;
  onNewGame: (puzzleId: string) => void;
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
          onClick={() => onNewGame(puzzle.puzzleId)}
        >
          {Copy.puzzles.start}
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
 * table, mobile stacks each row so it never clips. Every entry's one action opens New game with
 * the puzzle chosen.
 * When there are only a few uploads, they are all gallery cards and the index simply does not
 * render, so a small library reads as a clean wall of faces rather than a table of one row.
 */
function PuzzlesLibrary({
  puzzles,
  onNewGame,
}: {
  puzzles: readonly PuzzleSummary[];
  onNewGame: (puzzleId: string) => void;
}) {
  const gallery = puzzles.slice(0, GALLERY_COUNT);
  const archive = puzzles.slice(GALLERY_COUNT);
  return (
    <div className={SHELF}>
      <div className={GALLERY_GRID}>
        {gallery.map((p) => (
          <PuzzleCard key={p.puzzleId} puzzle={p} onNewGame={onNewGame} />
        ))}
      </div>
      {archive.length > 0 && (
        <section className="flex flex-col gap-3">
          <CapsLabel className="text-text-subtle">
            {Copy.puzzles.archive}
          </CapsLabel>
          <PuzzlesIndex puzzles={archive} onNewGame={onNewGame} />
        </section>
      )}
    </div>
  );
}

/**
 * The deeper archive as tight index rows: desktop a columned table led by the parsed title and
 * author, mobile a stacked list so a row never clips. Unchanged behavior from the prior uploads
 * table; every row's one action opens New game with the puzzle chosen.
 */
function PuzzlesIndex({
  puzzles,
  onNewGame,
}: {
  puzzles: readonly PuzzleSummary[];
  onNewGame: (puzzleId: string) => void;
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
                    onClick={() => onNewGame(p.puzzleId)}
                  >
                    {Copy.puzzles.start}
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
                onClick={() => onNewGame(p.puzzleId)}
              >
                {Copy.puzzles.start}
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
