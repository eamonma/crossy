// A crew's page (`/crews/{id}`): its table, with a chair for each person and the puzzle that is on; its
// name and its link; what these people have solved together; and what the reader can change. The table
// stands beside the words where there is room and between them where there is not (crews.css). Once the
// crew has solved something, and where the browser can draw it, the table stands among those puzzles, each
// as large as it is and in the colours of whoever solved it (floor/CrewFloor.tsx). A press gives them the
// whole screen. The last ones solved are in a row (latest/Strip.tsx), and the list of them is a press away there.
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType } from "react";
import { SquareIcon } from "../ui/SquareIcon";
import type {
  Crew,
  CrewMaking,
  CrewPage,
  CrewPuzzleOn,
  CrewPuzzleSolved,
} from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/sonner";
import { NEW_CREW } from "../nav";
import { lostKind } from "../ui/arrivals/arrivals";
import { LostPlinth } from "../ui/arrivals/LostPlinth";
import { CopyButton } from "../ui/CopyButton";
import { ErrorLine } from "../ui/ErrorLine";
import { PageFrame } from "../ui/PagePanel";
import { PageTitle } from "../ui/primitives";
import { Silhouette } from "../ui/Silhouette";
import { useRoomClock } from "../ui/useRoomClock";
import type { Answer } from "./api";
import { crewChairs, onTable } from "./chairs";
import { Confirm } from "./Confirm";
import type { Question } from "./Confirm";
import { CrewNameForm } from "./CrewNameForm";
import { CrewPeople } from "./CrewPeople";
import { CrewSettings } from "./CrewSettings";
import { CrewTable } from "./CrewTable";
import type { CrewsDesk } from "./desk";
import { canDraw } from "./floor/canDraw";
import type { CrewFloorProps } from "./floor/CrewFloor";
import { HockeyRows } from "./floor/hockey/HockeyRows";
import { useLaid } from "./floor/useLaid";
import { sayMaking } from "./invitationWords";
import { latestOf } from "./latest/latest";
import { useNewSince } from "./latest/seen";
import { Strip } from "./latest/Strip";
import { leavings } from "./leaving";
import { MakingMark } from "./MakingMark";
import { keepNewCrew } from "./newCrew";
import { PersonDetails } from "./PersonDetails";
import { PuzzlesTogether } from "./PuzzlesTogether";
import { PUZZLE_TOAST } from "./puzzleToast";
import { askRemovePuzzle, whyNotRemoved } from "./puzzleWords";
import { askLeave, askNewLink, askRemove } from "./questions";
import { useCrewPage } from "./useCrewPage";
import {
  calledAtTable,
  crewName,
  puzzleName,
  sayPeople,
  sayWhyNot,
} from "./words";

const C = Copy.crews;
/** The solved puzzles laid out. Loaded only for a crew that has some. One that does not load is one that
 * cannot be drawn. */
const CrewFloor = lazy<ComponentType<CrewFloorProps>>(() =>
  import("./floor/CrewFloor").catch(() => ({ default: NoFloor })),
);
function NoFloor({ onFlat }: CrewFloorProps) {
  useEffect(onFlat);
  return null;
}
/** As long as a name somebody can give a crew. Past it, it is a list of its people's. */
const LONG_NAME = 40;

/** The line under a crew's name: who has been asked, else who is in the room, else how many there are.
 * With `here: null` nobody is said to be there and nobody is said not to be. */
export function crewPageLine(crew: Crew, you: string): string {
  const called = calledAtTable(crew.people);
  const asked = crew.people.filter((person) => person.asked);
  if (asked.length > 0)
    return C.page.asked({
      names: sayPeople(
        asked.map((person) => person.userId),
        called,
        null,
      ),
      count: asked.length,
    });
  const on = onTable(crew);
  if (on !== null) {
    const title = puzzleName(on);
    const here = (on.here ?? []).filter((id) => id !== you);
    return here.length === 0
      ? C.page.on({ title })
      : C.page.here({
          names: sayPeople(here, called, null),
          count: here.length,
          title,
        });
  }
  return crew.people.length === 1
    ? C.page.alone
    : C.page.count({ count: crew.people.length });
}

export function CrewScreen({
  desk,
  crewId,
  laid,
  onKept,
  onLaid,
  onRoom,
  onWait,
  onHome,
  onStart,
}: {
  desk: CrewsDesk;
  /** `NEW_CREW` for one that is not made yet. */
  crewId: string;
  /** The new crew was made, and this page is that crew's from here on. */
  onKept: (crewId: string) => void;
  /** Its solved puzzles have the whole screen, which has an address of its own. */
  laid: boolean;
  onLaid: (open: boolean) => void;
  onRoom: (gameId: string) => void;
  /** Into the waiting room of a puzzle being made. Resolves to why it did not open, or null. */
  onWait: (waitingRoomId: string) => Promise<string | null>;
  onHome: () => void;
  /** To New game, with this crew chosen. */
  onStart: (crewId: string) => void;
}) {
  const { api, you } = desk;
  const { state, refresh, retry, show, patch, drop, older } = useCrewPage(
    api,
    crewId,
    desk.newCrew,
  );
  const now = useRoomClock();
  const [question, setQuestion] = useState<Question | null>(null);
  const [naming, setNaming] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [notMade, setNotMade] = useState<string | null>(null);
  /** The solved puzzles cannot be laid out here, so the page is its table and a list. */
  const [flat, setFlat] = useState(() => !canDraw());
  /** How many times air hockey has been asked for here. */
  const [asksHockey, setAsksHockey] = useState(0);
  /** How many links this page has replaced. */
  const [links, setLinks] = useState(0);
  // Whoever has just left this crew and comes to its page has thought again.
  useEffect(() => void leavings.undo(crewId), [crewId]);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  // Read here and not where they are drawn, since the row of the latest has their colours too, and is there before
  // what draws the rest is loaded.
  const ready = state.phase === "ready" ? state.page : null;
  const read = useLaid(
    api,
    crewId,
    ready === null || ready.crew.lastSolvedAt === null
      ? null
      : `${ready.crew.lastSolvedAt} ${ready.games.map((game) => game.gameId).join()}`,
    !flat,
  );
  const latest = useMemo(
    () => (ready === null ? [] : latestOf(ready, read.laid.tiles)),
    [ready, read.laid.tiles],
  );
  const newSince = useNewSince(
    you,
    crewId,
    ready === null || crewId === NEW_CREW
      ? undefined
      : (latest[0]?.completedAt ?? null),
  );
  /** The puzzle a press took up, until it is up, and what was pressed. */
  const [takes, setTakes] = useState<string | null>(null);
  const from = useRef<HTMLElement | null>(null);

  // The address of the solved puzzles, where there are none or they cannot be drawn, is the crew's page.
  const nothingLaid =
    laid &&
    state.phase === "ready" &&
    (flat || state.page.crew.lastSolvedAt === null);
  const close = useRef(onLaid);
  close.current = onLaid;
  useEffect(() => {
    if (nothingLaid) close.current(false);
  }, [nothingLaid]);

  if (state.phase === "loading")
    return laid && !flat ? <LaidWaits /> : <CrewLoading />;
  if (state.phase === "missing") return <CrewMissing onHome={onHome} />;
  if (state.phase === "failed")
    return (
      <PageFrame>
        <LostPlinth
          kind={lostKind({
            retryable: true,
            offline: navigator.onLine === false,
          })}
          title={C.page.loadFailed}
          body={sayWhyNot(state.why)}
          retry={{ label: C.retry, onClick: retry }}
        />
      </PageFrame>
    );

  const { crew, link } = state.page;
  const on = onTable(crew);
  const name = crewName(crew, you);
  const called = calledAtTable(crew.people);
  const laidOut = !flat && crew.lastSolvedAt !== null;
  /** The puzzles in progress that are not on the table with their own way in. */
  const onHere = laidOut ? crew.on : crew.on.slice(1);
  const personDetails = (id: string, close: () => void) => (
    <PersonDetails
      crew={crew}
      userId={id}
      you={you}
      now={now}
      onRemove={() => {
        close();
        remove(id);
      }}
    />
  );
  /** The page and the lists beside it both show this crew. */
  const changed = (): void => {
    refresh();
    desk.reload();
  };

  /** There is something to keep: make the crew, and go on as its page. */
  async function keep(
    name?: string | null,
  ): Promise<{ made: Answer<Crew>; page: Answer<CrewPage> }> {
    const made = await keepNewCrew(desk, name);
    if (!made.ok) return { made, page: made };
    const page = await api.page(made.value.crewId);
    // Somebody who went back meanwhile finds the crew in the lists.
    if (here.current) {
      if (page.ok) show(page.value);
      onKept(made.value.crewId);
    }
    return { made, page };
  }
  async function linkOfNew(): Promise<string> {
    setNotMade(null);
    const { page } = await keep();
    if (page.ok) return page.value.link;
    setNotMade(sayWhyNot(page));
    throw new Error(`no link to copy: ${page.why}`);
  }
  async function saveName(next: string | null): Promise<string | null> {
    if (crewId === NEW_CREW) {
      const { made } = await keep(next);
      return made.ok ? null : sayWhyNot(made);
    }
    const answer = await api.name(crewId, next);
    if (!answer.ok) return sayWhyNot(answer);
    patch({ crew: answer.value });
    desk.reload();
    return null;
  }
  async function enter(puzzle: CrewPuzzleOn): Promise<void> {
    if (puzzle.inRoom) return onRoom(puzzle.gameId);
    setJoining(true);
    setRefused(null);
    const answer = await api.joinPuzzle(crewId, puzzle.gameId);
    setJoining(false);
    if (answer.ok) return onRoom(answer.value.gameId);
    setRefused(sayWhyNot(answer));
    changed();
  }
  /** Resolves to why not, or null once it leads there. */
  async function comeInto({
    waitingRoomId,
    inRoom,
  }: CrewMaking): Promise<string | null> {
    if (inRoom) return onWait(waitingRoomId);
    const answer = await api.joinMaking(crewId, waitingRoomId);
    if (!answer.ok) return sayWhyNot(answer);
    if ("waitingRoomId" in answer.value)
      return onWait(answer.value.waitingRoomId);
    onRoom(answer.value.gameId);
    return null;
  }
  async function enterMaking(making: CrewMaking): Promise<void> {
    setJoining(true);
    setRefused(null);
    const why = await comeInto(making);
    setJoining(false);
    if (why === null) return;
    setRefused(why);
    changed();
  }
  function leave(): void {
    setQuestion(
      askLeave(
        crew,
        you,
        () => {
          desk.leave({ crew, link });
          onHome();
          return Promise.resolve(null);
        },
        async () => {
          const answer = await api.me(crewId, { invitations: "muted" });
          if (!answer.ok) return sayWhyNot(answer);
          patch({ crew: { you: { ...crew.you, invitations: "muted" } } });
          changed();
          return null;
        },
      ),
    );
  }
  function remove(userId: string): void {
    const person = crew.people.find((one) => one.userId === userId);
    if (person === undefined) return;
    setQuestion(
      askRemove(crew, person, you, async () => {
        const answer = await api.remove(crewId, userId);
        if (!answer.ok) return sayWhyNot(answer);
        const said = person.asked ? C.said.takenBack : C.said.removed;
        toast({
          id: "crew",
          tone: "success",
          message: said({ name: called.get(userId)! }),
        });
        changed();
        return null;
      }),
    );
  }
  function removePuzzle(game: CrewPuzzleSolved): void {
    const puzzle = puzzleName(game);
    setQuestion(
      askRemovePuzzle(puzzle, crew, you, async () => {
        const answer = await api.removePuzzle(crewId, game.gameId);
        if (!answer.ok) return whyNotRemoved(answer, puzzle);
        toast({
          id: PUZZLE_TOAST,
          tone: "neutral",
          message: C.said.puzzleRemoved({ puzzle }),
        });
        drop(game.gameId);
        changed();
        return null;
      }),
    );
  }
  function newLink(): void {
    setQuestion(
      askNewLink(crew, you, async () => {
        const answer = await api.newLink(crewId);
        if (!answer.ok) return sayWhyNot(answer);
        patch({ link: answer.value });
        setLinks((n) => n + 1);
        toast({ id: "crew", tone: "success", message: C.said.newLink });
        return null;
      }),
    );
  }

  const strip = latest.length > 0 && (
    <Strip
      latest={latest}
      more={state.page.nextBefore !== null}
      people={crew.people}
      you={you}
      now={now}
      newSince={newSince}
      takesUp={laidOut}
      onPress={({ gameId }, pressed) => {
        if (!laidOut) return onRoom(gameId);
        from.current = pressed;
        setTakes(gameId);
        onLaid(true);
      }}
    >
      <PuzzlesTogether
        games={state.page}
        people={crew.people}
        you={you}
        now={now}
        onOlder={older}
        onRoom={onRoom}
        onRemove={removePuzzle}
      />
    </Strip>
  );

  return (
    <PageFrame bleed>
      <div className="crew-page">
        <div className="crew-page-parts">
          <header className="crew-page-head">
            {naming ? (
              <CrewNameForm
                name={crew.name}
                unnamed={crewName({ ...crew, name: null }, you)}
                save={saveName}
                onDone={() => setNaming(false)}
              />
            ) : (
              <PageTitle
                className={
                  name.length > LONG_NAME
                    ? "crew-words crew-words-long"
                    : "crew-words"
                }
              >
                {name}
              </PageTitle>
            )}
            <p className="crew-words m-0 mt-2 text-body text-text">
              {crewPageLine(crew, you)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {laidOut && on === null && (
                <Button size="lg" onClick={() => onStart(crewId)}>
                  <SquareIcon name="new" />
                  {C.page.start}
                </Button>
              )}
              <CopyButton
                key={links}
                resolve={() => (link === "" ? linkOfNew() : link)}
                label={C.settings.copyLink}
              />
            </div>
            {notMade !== null && (
              <ErrorLine role="alert" className="mt-2">
                {notMade}
              </ErrorLine>
            )}
          </header>

          {/* Over the picture on a phone, where a hand looks first. A table has the way into a puzzle on it, and stays
              where it is. */}
          {laidOut && strip}
          {laidOut ? (
            <div className="crew-page-table" data-laid>
              <Suspense fallback={laid ? <LaidWaits /> : null}>
                <CrewFloor
                  crew={crew}
                  you={you}
                  read={read}
                  full={laid}
                  onFull={(open) => {
                    if (open) from.current = null;
                    setTakes(null);
                    onLaid(open);
                  }}
                  takes={takes}
                  onTaken={() => setTakes(null)}
                  from={from}
                  onRoom={onRoom}
                  asksHockey={asksHockey}
                  onFlat={() => setFlat(true)}
                />
              </Suspense>
            </div>
          ) : (
            <div className="crew-page-table">
              <CrewTable
                size="full"
                names
                label={C.page.table}
                you={you}
                chairs={crewChairs(
                  crew.people,
                  you,
                  on === null ? null : on.here,
                )}
                middle={
                  <TableMiddle
                    on={on}
                    busy={joining}
                    first={crew.lastSolvedAt === null}
                    onStart={() => onStart(crewId)}
                    onEnter={(puzzle) => void enter(puzzle)}
                  />
                }
                chairDetails={crewId === NEW_CREW ? undefined : personDetails}
              />
              {crew.people.length > 7 && (
                <p className="crew-page-names">
                  {sayPeople(
                    crew.people.map((person) => person.userId),
                    called,
                    you,
                    crew.people.length,
                  )}
                </p>
              )}
              {refused !== null && (
                <ErrorLine role="alert">{refused}</ErrorLine>
              )}
            </div>
          )}

          {!laidOut && strip}
          <div className="crew-page-rest">
            {laidOut && refused !== null && (
              <ErrorLine role="alert">{refused}</ErrorLine>
            )}
            {crew.making.length > 0 && (
              <section>
                <h2 className="text-body font-semibold">{C.page.making}</h2>
                <ul className="crew-rows">
                  {crew.making.map((making) => {
                    const id = `making-${making.waitingRoomId}`;
                    const { title, line } = sayMaking(making, crew, you);
                    return (
                      <li
                        key={making.waitingRoomId}
                        className="crew-row crew-making"
                      >
                        <MakingMark />
                        <span className="min-w-0 flex-1">
                          <span id={id} className="crew-making-who">
                            {title}
                          </span>
                          <span className="crew-making-what">{line}</span>
                        </span>
                        <Button
                          variant="secondary"
                          aria-describedby={id}
                          disabled={joining}
                          onClick={() => void enterMaking(making)}
                        >
                          {making.inRoom
                            ? C.page.openPuzzle
                            : C.page.joinPuzzle}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {onHere.length > 0 && (
              <section>
                <h2 className="text-body font-semibold">{C.page.onNow}</h2>
                <ul className="crew-rows">
                  {onHere.map((puzzle) => (
                    <li key={puzzle.gameId} className="crew-row">
                      <Silhouette
                        mask={puzzle.mask}
                        className="crew-row-puzzle"
                      />
                      <span
                        id={`on-${puzzle.gameId}`}
                        className="min-w-0 flex-1 truncate text-ui font-semibold"
                      >
                        {puzzleName(puzzle)}
                      </span>
                      <Button
                        variant="secondary"
                        aria-describedby={`on-${puzzle.gameId}`}
                        disabled={joining}
                        onClick={() => void enter(puzzle)}
                      >
                        {puzzle.inRoom ? C.page.openPuzzle : C.page.joinPuzzle}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {laidOut && (
              <CrewPeople crew={crew} you={you} details={personDetails} />
            )}
            <CrewSettings
              crew={crew}
              api={api}
              onSwitch={(invitations) =>
                patch({ crew: { you: { ...crew.you, invitations } } })
              }
              onChanged={changed}
              onName={() => setNaming(true)}
              onNewLink={newLink}
              onLeave={leave}
              hockey={
                laidOut ? (
                  <HockeyRows
                    you={you}
                    onPlay={() => {
                      setAsksHockey((n) => n + 1);
                      onLaid(true);
                    }}
                  />
                ) : null
              }
            />
          </div>
        </div>
      </div>
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </PageFrame>
  );
}

/** No such crew, or the reader is not in it: the server does not say which, so neither does this. */
export function CrewMissing({ onHome }: { onHome: () => void }) {
  return (
    <PageFrame>
      <LostPlinth
        kind="notFound"
        title={C.page.missing.title}
        body={C.page.missing.body}
        back={{ label: C.page.missing.back, onClick: onHome }}
      />
    </PageFrame>
  );
}

/** What lies on the table: the puzzle that is on and the way in, or the space where one would be. */
function TableMiddle({
  on,
  busy,
  first,
  onStart,
  onEnter,
}: {
  on: CrewPuzzleOn | null;
  busy: boolean;
  /** The crew has solved nothing yet. */
  first: boolean;
  onStart: () => void;
  onEnter: (puzzle: CrewPuzzleOn) => void;
}) {
  if (on === null)
    return (
      <>
        <span className="crew-top-blank" aria-hidden />
        <Button onClick={onStart}>
          <SquareIcon name="new" />
          {first ? C.page.startFirst : C.page.start}
        </Button>
      </>
    );
  return (
    <>
      <Silhouette mask={on.mask} className="crew-top-puzzle" />
      <span id="crew-puzzle" className="crew-top-title">
        {puzzleName(on)}
      </span>
      <Button
        aria-describedby="crew-puzzle"
        disabled={busy}
        onClick={() => onEnter(on)}
      >
        {on.inRoom ? C.page.openPuzzle : C.page.joinPuzzle}
      </Button>
    </>
  );
}

/** The solved puzzles' own address, before there is anything to see at it. */
const LaidWaits = () => (
  <div
    className="crew-laid-waits"
    role="status"
    aria-busy
    aria-label={C.page.loading}
  />
);

function CrewLoading() {
  return (
    <PageFrame bleed>
      <div
        className="crew-page"
        role="status"
        aria-busy
        aria-label={C.page.loading}
      >
        <div className="crew-page-parts">
          <div className="crew-page-head">
            <div className="font-display text-masthead">
              <SkeletonText bar="w-3/5" />
            </div>
            <div className="mt-2 text-body">
              <SkeletonText bar="w-4/5" />
            </div>
            <Skeleton className="mt-3 h-6 w-36" />
          </div>
          <div className="crew-page-table">
            <CrewTable size="full" chairs={[]} you={null} />
          </div>
          <div className="crew-page-rest" />
        </div>
      </div>
    </PageFrame>
  );
}
