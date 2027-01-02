// New game (/new): the chosen puzzle drawn large, a place at the board for each person the game is with,
// and one press to start. A puzzle and the people are chosen on arrival: the newest puzzle nobody has
// started, and whoever the way in says. Under the puzzle's name are the two ways to another: Change puzzle,
// a list of them all, and New puzzle. On a wide page the words, the choice of people and the list stand
// beside the board; on a narrow one the words are over it, the people at the foot, and the list comes up in
// a sheet. The board stands still whatever is chosen. Somebody with no puzzles has a page of the ways to get
// one, round an empty board.
//
// INV-6: a puzzle being added goes to the server as it came, answers and all. Nothing here reads more of a
// file than what kind it is (files.ts), and what comes back to be drawn is the pattern of its black squares.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { SkeletonText } from "@/components/ui/skeleton";
import { personAs } from "../crews/newCrew";
import { useFeature } from "../hooks/useFeature";
import type { Identity, IdentitySession } from "../identity";
import { gameHref, slopHref } from "../nav";
import type { Navigate } from "../nav";
import type { Bearer } from "../net/authedFetch";
import { draftOf, keepDraft } from "../slop/draft";
import { LostPlinth } from "../ui/arrivals/LostPlinth";
import { lostKind } from "../ui/arrivals/arrivals";
import { ErrorLine } from "../ui/ErrorLine";
import type { GameSummary } from "../ui/homeData";
import { PageFrame } from "../ui/PagePanel";
import { PageTitle, cx } from "../ui/primitives";
import { Spinner } from "../ui/settings/layout";
import { useFileDrop } from "../ui/useFileDrop";
import type { Resource } from "../ui/useResource";
import { FirstPuzzle, NewPuzzle, PastePuzzle } from "./AddPuzzle";
import { Board } from "./Board";
import { FileNews } from "./FileNews";
import { PICKED } from "./files";
import { factsOf } from "./library";
import type { Item } from "./library";
import { PlayWith, PlayWithButton } from "./PlayWith";
import { PuzzleList } from "./Puzzles";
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
  const { you, company, choosesPeople, phase, chosen, items } = game;
  const onMake = slop
    ? (words: string): void => {
        // INV-S11: the words are kept in this page's memory, and no address has them.
        if (words !== "") keepDraft(you, { ...draftOf(you), words });
        navigate(slopHref(params, way.crewId));
      }
    : undefined;
  const [frame, wide] = useWide();
  /** What stands beside the board in place of the words, or over a narrow page. */
  const [open, setOpen] = useState<"puzzles" | "paste" | null>(null);
  /** The puzzle under the pointer in the list, which the board shows while the pointer is there. */
  const [look, setLook] = useState<Item | null>(null);
  /** How the last puzzle was given, which is where a refusal of it is said. */
  const [given, setGiven] = useState<"file" | "text">("file");
  const waits = phase === "loading";
  const none = phase === "ready" && items.length === 0;

  // Closing what was open puts the keyboard back where it was opened from, or on what comes next.
  const change = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const [next, setNext] = useState<React.RefObject<HTMLElement | null> | null>(
    null,
  );
  const focusNext = useCallback((): void => next?.current?.focus(), [next]);
  useEffect(() => focusNext(), [focusNext]);
  const show = (what: "puzzles" | "paste"): void => {
    setNext(null);
    setOpen(what);
  };
  const close = (to: React.RefObject<HTMLElement | null> | null): void => {
    setNext(to);
    setOpen(null);
    setLook(null);
  };
  const picker = useRef<HTMLInputElement>(null);
  /** What was open: a sheet on its way out still has what was in it. */
  const last = useRef<ReactNode>(null);
  const add = async (
    what: Parameters<NewGame["add"]>[0],
    to: React.RefObject<HTMLElement | null> | null = start,
  ): Promise<void> => {
    setNext(null);
    setGiven("text" in what ? "text" : "file");
    if (await game.add(what)) close(to);
  };
  const dropping = useFileDrop(
    // Dropped on the page, a file leaves the keyboard where it is.
    (files) => void add(files, none ? start : null),
  );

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
  const paste = {
    adding: game.adding,
    refused: game.refused,
    onPaste: (text: string) => void add({ text }),
    onType: game.forgetRefused,
  };
  const instead =
    open === "puzzles" ? (
      <PuzzleList
        library={game.library}
        chosen={chosen}
        onChoose={game.choose}
        onLook={setLook}
        onClose={() => close(change)}
        onMake={onMake}
      />
    ) : open === "paste" ? (
      <PastePuzzle
        {...paste}
        onClose={() => {
          game.forgetRefused();
          close(more);
        }}
      />
    ) : null;
  if (instead !== null) last.current = instead;
  const head = (
    <Head game={game} waits={waits}>
      {!none && !waits && (
        <div className="ng-change">
          {items.length > 1 && (
            <Button
              ref={change}
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => show("puzzles")}
            >
              {C.change}
            </Button>
          )}
          <NewPuzzle
            button={more}
            adding={game.adding}
            onMake={onMake}
            onFile={() => picker.current?.click()}
            onPaste={() => show("paste")}
          />
        </div>
      )}
    </Head>
  );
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
        <input
          ref={picker}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label={C.add.file.label}
          accept={PICKED}
          multiple
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            // So the same file can be chosen again once it is put right.
            e.target.value = "";
            if (files.length > 0) void add(files);
          }}
        />
        <div className="ng-page">
          {!wide && head}
          <div className="ng-left">
            <Board
              item={look ?? chosen}
              seats={seats}
              company={company.key}
              waits={waits}
              canGo={(by) => items[at + by] !== undefined}
              onGo={(by) => game.choose(items[at + by]!.puzzle.puzzleId)}
            />
            {none && (
              <div className="ng-drop">
                {wide && <p className="ng-drop-here">{C.add.drop}</p>}
                <Button
                  type="button"
                  size="lg"
                  variant={onMake === undefined ? "default" : "secondary"}
                  disabled={game.adding}
                  onClick={() => picker.current?.click()}
                >
                  {game.adding && given === "file" && <Spinner />}
                  {C.add.file.choose}
                </Button>
                <p className="ng-drop-kinds">{C.add.file.kinds}</p>
                {game.news !== null && (
                  <div className="ng-drop-news">
                    <FileNews outcome={game.news} onClose={game.forgetNews} />
                  </div>
                )}
              </div>
            )}
          </div>
          {(wide || !waits) && (
            <div
              className="ng-side"
              data-instead={(wide && instead !== null) || undefined}
            >
              {wide && instead !== null ? (
                instead
              ) : (
                <>
                  {wide && head}
                  {none && <FirstPuzzle {...paste} onMake={onMake} />}
                  {!none && !waits && wide && choosesPeople && (
                    <PlayWith game={game} />
                  )}
                  {!none && !waits && <RoomName game={game} />}
                </>
              )}
            </div>
          )}
        </div>
        {!none && (
          <div className="ng-foot">
            {waits ? (
              wide && (
                <div className="ng-line">
                  <SkeletonText bar="w-4/5" />
                </div>
              )
            ) : (
              <Said game={game} wide={wide} />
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
        <Sheet
          open={!wide && instead !== null}
          onOpenChange={(on) => !on && close(open === "paste" ? more : change)}
        >
          <SheetContent
            side="bottom"
            showCloseButton={false}
            aria-describedby={undefined}
            // What is in the sheet takes the keyboard by itself.
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              focusNext();
            }}
            // The list has its own Escape, which clears the search first.
            onEscapeKeyDown={(e) => open === "puzzles" && e.preventDefault()}
          >
            <SheetTitle className="sr-only">
              {open === "paste" ? C.add.paste.title : Copy.shell.nav.puzzles}
            </SheetTitle>
            <div className="ng-over">{instead ?? last.current}</div>
          </SheetContent>
        </Sheet>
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
function Head({
  game,
  waits,
  children,
}: {
  game: NewGame;
  waits: boolean;
  /** The ways to another puzzle. */
  children: ReactNode;
}) {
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
      {children}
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
function Said({ game, wide }: { game: NewGame; wide: boolean }): ReactNode {
  if (game.problem !== null)
    return <ErrorLine role="alert">{game.problem}</ErrorLine>;
  if (game.addingSays !== null)
    return (
      <p role="status" className="ng-line">
        {game.addingSays}
      </p>
    );
  if (game.news !== null)
    return <FileNews outcome={game.news} onClose={game.forgetNews} />;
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
