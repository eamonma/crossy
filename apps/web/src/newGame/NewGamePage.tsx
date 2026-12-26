// New game (/new): the chosen puzzle drawn large, a place at the board for each person the game is with,
// the next puzzles in a row, and one press to start. A puzzle and the people are chosen on arrival: the
// newest puzzle nobody has started, and whoever the way in says. On a wide page the words and the choice of
// people stand beside the board; on a narrow one they are over it and at the foot. The board stands still
// whatever is chosen.
//
// INV-6: a puzzle being added goes to the server as the text it came as, answers and all. Nothing here
// reads the text, and what comes back to be drawn is the pattern of its black squares.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { PlusIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SkeletonText } from "@/components/ui/skeleton";
import { personAs } from "../crews/newCrew";
import { useFeature } from "../hooks/useFeature";
import type { Identity, IdentitySession } from "../identity";
import { gameHref, slopHref } from "../nav";
import type { Navigate } from "../nav";
import type { Bearer } from "../net/authedFetch";
import { LostPlinth } from "../ui/arrivals/LostPlinth";
import { lostKind } from "../ui/arrivals/arrivals";
import { ErrorLine } from "../ui/ErrorLine";
import type { GameSummary } from "../ui/homeData";
import { PageFrame } from "../ui/PagePanel";
import { PageTitle, cx } from "../ui/primitives";
import { Spinner } from "../ui/settings/layout";
import type { Resource } from "../ui/useResource";
import { AddPuzzle, useFileDrop } from "./AddPuzzle";
import { Board } from "./Board";
import { factsOf } from "./library";
import { PlayWith, PlayWithButton } from "./PlayWith";
import { PuzzleRow, PuzzleWall } from "./Puzzles";
import { seatsByLink, seatsFor } from "./seats";
import { NAME_LENGTH, useNewGame } from "./useNewGame";
import type { NewGame, WayIn } from "./useNewGame";

const C = Copy.create;

/** The page's own width from which the words stand beside the board. The sidebar takes some of a window. */
const WIDE = 860;
/** A name longer than this is set smaller, so the choices under it stay in reach. */
const LONG = 34;

export function NewGamePage({
  apiBase,
  bearer,
  identity,
  session,
  games,
  params,
  navigate,
  ...way
}: WayIn & {
  apiBase: string;
  bearer: Bearer;
  identity: Identity;
  session: IdentitySession;
  games: Resource<GameSummary[]> | undefined;
  params: URLSearchParams;
  navigate: Navigate;
}) {
  const game = useNewGame({
    apiBase,
    bearer,
    session,
    games,
    way,
    onStarted: ({ gameId, inviteCode }) =>
      navigate(gameHref(gameId, params, { code: inviteCode })),
  });
  const slop = useFeature(identity, "slop");
  const onMake = slop
    ? (): void => navigate(slopHref(params, way.crewId))
    : undefined;
  const [frame, wide] = useWide();
  const [all, setAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const { phase, chosen, items } = game;
  const waits = phase === "loading";
  const none = phase === "ready" && items.length === 0;

  // Closing what was open puts the keyboard back where it was opened from, or on what comes next.
  const showAll = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const after = useRef<"all" | "start" | null>(null);
  const close = useCallback((): void => {
    after.current = "all";
    setAll(false);
    setAdding(false);
  }, []);
  useEffect(() => {
    const to = after.current;
    after.current = null;
    if (to !== null) (to === "all" ? showAll : start).current?.focus();
  }, [all, none]);
  const added = (): void => {
    after.current = none || !all ? "start" : "all";
    setAll(false);
    setAdding(false);
  };
  const dropping = useFileDrop((files) => void game.add(files));

  const { you, company, choosesPeople } = game;
  const seats = useMemo(
    () =>
      !choosesPeople
        ? []
        : company.people.length > 0
          ? seatsFor(company.people, you)
          : seatsByLink(
              personAs({
                userId: you,
                name: session.displayName,
                avatarUrl: session.avatarUrl,
              }),
            ),
    [choosesPeople, company, you, session.displayName, session.avatarUrl],
  );

  if (phase === "error")
    return (
      <PageFrame>
        <div className="h-full overflow-y-auto px-4 pt-4 pb-4 md:pt-2">
          <PageTitle>{Copy.shell.nav.newGame}</PageTitle>
          <LostPlinth
            kind={lostKind({
              retryable: true,
              offline: !navigator.onLine,
            })}
            title={Copy.puzzles.loadFailed}
            body={navigator.onLine ? undefined : Copy.common.errors.network}
            retry={{ label: Copy.puzzles.retry, onClick: game.library.retry }}
          />
        </div>
      </PageFrame>
    );

  const at = chosen === null ? -1 : items.indexOf(chosen);
  const ways = (
    <>
      <Button
        type="button"
        variant="secondary"
        size="lg"
        aria-expanded={all && adding}
        disabled={waits}
        onClick={() => {
          setAdding(!(all && adding));
          setAll(true);
        }}
      >
        <PlusIcon />
        {C.add.show}
      </Button>
      {onMake !== undefined && (
        <Button type="button" variant="secondary" size="lg" onClick={onMake}>
          {Copy.slop.newGame.make}
        </Button>
      )}
    </>
  );
  const head = <Head game={game} waits={waits} />;
  return (
    <PageFrame bleed>
      <form
        ref={frame}
        aria-label={Copy.shell.nav.newGame}
        className="ng"
        data-wide={wide || undefined}
        data-none={none || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          void game.start();
        }}
      >
        {waits && (
          <p
            role="status"
            aria-busy
            aria-label={Copy.puzzles.loading}
            className="sr-only"
          />
        )}
        <div className="ng-page" inert={all && !wide}>
          {!wide && head}
          <div className="ng-left" inert={all}>
            <Board
              item={chosen}
              seats={seats}
              company={company.key}
              waits={waits}
              canGo={(by) => items[at + by] !== undefined}
              onGo={(by) => game.choose(items[at + by]!.puzzle.puzzleId)}
            />
            {!none && (
              <PuzzleRow
                items={items}
                chosen={chosen}
                waits={waits}
                onChoose={game.choose}
              >
                {items.length !== 1 && (
                  <Button
                    ref={showAll}
                    type="button"
                    variant="secondary"
                    size="lg"
                    disabled={waits}
                    onClick={() => setAll(true)}
                  >
                    {C.all.show}
                  </Button>
                )}
                {ways}
              </PuzzleRow>
            )}
          </div>
          {(wide || !waits) && (
            <div className="ng-side">
              {wide && head}
              {none && (
                <AddPuzzle game={game} first onAdded={added} onMake={onMake} />
              )}
              {!none && !waits && wide && choosesPeople && (
                <PlayWith game={game} />
              )}
              {!none && !waits && <RoomName game={game} />}
            </div>
          )}
        </div>
        {!none && (
          <div className="ng-foot" inert={all && !wide}>
            {waits ? (
              wide && (
                <div className="ng-line">
                  <SkeletonText bar="w-4/5" />
                </div>
              )
            ) : (
              <Said game={game} wide={wide} elsewhere={all && adding} />
            )}
            <div className="ng-foot-row">
              {!wide && choosesPeople && !waits && (
                <PlayWithButton game={game} />
              )}
              <Button
                ref={start}
                type="submit"
                size="lg"
                disabled={chosen === null || game.starting}
              >
                {game.starting && <Spinner />}
                {C.start}
              </Button>
            </div>
          </div>
        )}
        {all && (
          <PuzzleWall
            library={game.library}
            chosen={chosen}
            onChoose={game.choose}
            onClose={close}
            buttons={ways}
          >
            {adding && (
              <AddPuzzle
                game={game}
                onAdded={added}
                onClose={() => {
                  setAdding(false);
                  game.forgetRefused();
                }}
              />
            )}
          </PuzzleWall>
        )}
        {dropping && (
          <div className="ng-dropping">
            <span>{C.add.dropping}</span>
          </div>
        )}
      </form>
    </PageFrame>
  );
}

/** The page is called by the chosen puzzle, under its own name. */
function Head({ game, waits }: { game: NewGame; waits: boolean }) {
  const { chosen } = game;
  const title = chosen?.title ?? C.first;
  return (
    <header className="ng-head">
      <p className="ng-line">{Copy.shell.nav.newGame}</p>
      <PageTitle
        className={cx("ng-title", title.length > LONG && "text-title")}
      >
        {waits ? <SkeletonText bar="w-3/4" /> : title}
      </PageTitle>
      {waits ? (
        <div className="ng-facts">
          <SkeletonText bar="w-1/3" />
        </div>
      ) : (
        chosen !== null && (
          <p className="ng-facts">
            {[factsOf(chosen.puzzle), chosen.note]
              .filter((part) => part !== null)
              .join(" · ")}
          </p>
        )
      )}
    </header>
  );
}

function RoomName({ game }: { game: NewGame }) {
  return (
    <div className="ng-field">
      <Label htmlFor="game-name">
        {C.name.label} <span>{C.name.optional}</span>
      </Label>
      <Input
        id="game-name"
        type="text"
        autoComplete="off"
        value={game.name}
        maxLength={NAME_LENGTH}
        // Left empty, the room is called by its puzzle.
        placeholder={game.chosen?.title ?? ""}
        onChange={(e) => game.setName(e.target.value)}
      />
    </div>
  );
}

/** What stands over Start game: what went wrong, what is happening, or what starting does. */
function Said({
  game,
  wide,
  elsewhere,
}: {
  game: NewGame;
  wide: boolean;
  /** The ways to add a puzzle are open, and say what became of one themselves. */
  elsewhere: boolean;
}): ReactNode {
  const wrong = game.problem ?? (elsewhere ? null : game.refused);
  if (wrong !== null) return <ErrorLine role="alert">{wrong}</ErrorLine>;
  if (game.adding)
    return (
      <p role="status" className="ng-line">
        {C.add.adding}
      </p>
    );
  if (game.missing !== null) return <ErrorLine>{game.missing}</ErrorLine>;
  // On a narrow page this is in the sheet, but for what sends people an invitation.
  const { line, whom } = game.company;
  return line !== null && (wide || whom.kind === "same") ? (
    <p className="ng-line">{line}</p>
  ) : null;
}

/** Whether the page is wide, by its own width. Known before the first paint. */
function useWide(): readonly [React.RefCallback<HTMLElement>, boolean] {
  const [wide, setWide] = useState(true);
  const ref = useCallback((page: HTMLElement | null) => {
    if (page === null) return;
    const look = (): void => setWide(page.clientWidth >= WIDE);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(page);
    return () => watch.disconnect();
  }, []);
  return [ref, wide];
}
