// A crew's page (`/crews/{id}`): its table, with a chair for each person and the puzzle that is on; its
// name and its link; what these people have solved together; and what the reader can change. The table
// stands beside the words where there is room and between them where there is not (crews.css).
import { useState } from "react";
import { PlusIcon } from "@radix-ui/react-icons";
import type { Crew, CrewMaking, CrewPuzzleOn } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/sonner";
import { lostKind } from "../ui/arrivals/arrivals";
import { LostPlinth } from "../ui/arrivals/LostPlinth";
import { CopyButton } from "../ui/CopyButton";
import { ErrorLine } from "../ui/ErrorLine";
import { PageFrame } from "../ui/PagePanel";
import { PageTitle } from "../ui/primitives";
import { Silhouette } from "../ui/Silhouette";
import { useRoomClock } from "../ui/useRoomClock";
import { crewChairs, onTable } from "./chairs";
import { Confirm } from "./Confirm";
import type { Question } from "./Confirm";
import { CrewNameForm } from "./CrewNameForm";
import { CrewSettings } from "./CrewSettings";
import { CrewTable } from "./CrewTable";
import type { CrewsDesk } from "./desk";
import { sayMaking } from "./invitationWords";
import { MakingMark } from "./MakingMark";
import { PersonDetails } from "./PersonDetails";
import { PuzzlesTogether } from "./PuzzlesTogether";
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
  onRoom,
  onWait,
  onHome,
  onStart,
}: {
  desk: CrewsDesk;
  crewId: string;
  onRoom: (gameId: string) => void;
  /** Into the waiting room of a puzzle being made. Resolves to why it did not open, or null. */
  onWait: (waitingRoomId: string) => Promise<string | null>;
  onHome: () => void;
  /** To New game, with this crew chosen. */
  onStart: (crewId: string) => void;
}) {
  const { api, you } = desk;
  const { state, refresh, retry, patch, older } = useCrewPage(api, crewId);
  const now = useRoomClock();
  const [question, setQuestion] = useState<Question | null>(null);
  const [naming, setNaming] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  if (state.phase === "loading") return <CrewLoading />;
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
  /** The page and the lists beside it both show this crew. */
  const changed = (): void => {
    refresh();
    desk.reload();
  };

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
      askLeave(crew, you, async () => {
        const answer = await api.leave(crewId);
        if (!answer.ok) return sayWhyNot(answer);
        toast({
          id: "crew",
          tone: "neutral",
          message: C.said.left({ crew: name }),
        });
        onHome();
        return null;
      }),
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
  function newLink(): void {
    setQuestion(
      askNewLink(crew, you, async () => {
        const answer = await api.newLink(crewId);
        if (!answer.ok) return sayWhyNot(answer);
        patch({ link: answer.value });
        toast({ id: "crew", tone: "success", message: C.said.newLink });
        return null;
      }),
    );
  }

  return (
    <PageFrame bleed>
      <div className="crew-page">
        <div className="crew-page-parts">
          <header className="crew-page-head">
            {naming ? (
              <CrewNameForm
                name={crew.name}
                unnamed={crewName({ ...crew, name: null }, you)}
                save={async (next) => {
                  const answer = await api.name(crewId, next);
                  if (!answer.ok) return sayWhyNot(answer);
                  patch({ crew: answer.value });
                  desk.reload();
                  return null;
                }}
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
            <div className="mt-3">
              <CopyButton
                key={link}
                resolve={() => link}
                label={C.settings.copyLink}
              />
            </div>
          </header>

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
              chairDetails={(id, close) => (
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
              )}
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
            {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
          </div>

          <div className="crew-page-rest">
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
            {crew.on.length > 1 && (
              <section>
                <h2 className="text-body font-semibold">{C.page.onNow}</h2>
                <ul className="crew-rows">
                  {crew.on.slice(1).map((puzzle) => (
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
            {state.page.games.length > 0 && (
              <PuzzlesTogether
                games={state.page}
                people={crew.people}
                you={you}
                now={now}
                onOlder={older}
                onRoom={onRoom}
              />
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
          <PlusIcon />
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
