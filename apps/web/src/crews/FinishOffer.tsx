// The last row of a finished room's log once its titles have played (PROTOCOL.md section 12d, "Where an
// invitation shows"; endgame/Tail.tsx). It is set as the log sets its rows, with the crew's table where a
// row has its time and the crew pages' own buttons under it, and it covers nothing, so there is nothing to put
// away. It says the invitation that follows this finish, if somebody has asked, or else the crew these people
// are or nearly are, with whoever is extra to add and its next puzzle, or else a crew to make of them. People
// who share a crew that is not near are asked for the next puzzle, and only then for a crew of their own. Above
// it stands the puzzle they have just solved, and the crew it is in or can be added to (PuzzleRow.tsx). Nothing
// of it shows while the titles run.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  assignRoomSlots,
  crewsToOffer,
  crewTitle,
  initialOf,
} from "@crossy/protocol";
import type { CrewBrief, RoomCrew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/sonner";
import { sanitizeDisplayName, canonicalizeDisplayName } from "../profile/name";
import { ErrorLine } from "../ui/ErrorLine";
import { slotForWireColor } from "../ui/identityRoster";
import { Silhouette } from "../ui/Silhouette";
import { crewChairs } from "./chairs";
import { CrewTable } from "./CrewTable";
import type { Chair } from "./CrewTable";
import { useCrewsDesk } from "./desk";
import type { CrewsDesk } from "./desk";
import { Offer, Way } from "./FinishRow";
import { InvitationCard } from "./InvitationCard";
import {
  useInvitationsDesk,
  useInvitationsView,
  useStandAt,
} from "./InvitationsProvider";
import { crewNear, crewsKnown } from "./nearCrew";
import type { CrewAtFinish } from "./nearCrew";
import { PuzzleRow } from "./PuzzleRow";
import type { OfferedCrew } from "./PuzzleRow";
import { PUZZLE_TOAST, toastJoined } from "./puzzleToast";
import { sayNotAdded } from "./puzzleWords";
import {
  calledAtTable,
  crewName,
  puzzleName,
  sayPeople,
  sayWhyNot,
} from "./words";

const C = Copy.crews.finish;

/** Someone with a seat in the finished room, as the room's roster has them. */
export interface RoomPerson {
  readonly userId: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  /** Their wire colour in this room, which a crew made here keeps for them. */
  readonly color: string;
  readonly role: "host" | "solver" | "spectator";
  /** They took their seat after the puzzle was solved. */
  readonly late?: boolean;
}

export interface FinishedRoom {
  readonly gameId: string;
  /** The puzzle's. Null for one with none. */
  readonly title: string | null;
  readonly completedAt: string;
  readonly mask: readonly string[];
  readonly people: readonly RoomPerson[];
  /** The crew the room is of, for someone in it. */
  readonly crew: RoomCrew | null;
}

/** The puzzle's pattern of black squares, from the board the room holds. */
export function maskOf(puzzle: {
  readonly rows: number;
  readonly cols: number;
  readonly blocks: Iterable<number>;
}): string[] {
  const black = new Set(puzzle.blocks);
  return Array.from({ length: puzzle.rows }, (_, row) =>
    Array.from({ length: puzzle.cols }, (_, col) =>
      black.has(row * puzzle.cols + col) ? "#" : ".",
    ).join(""),
  );
}

/** The people of a room, with those who came once its puzzle was solved marked. `joined` is when each came,
 * as the room's view says. Somebody it does not name is taken for one who was there. */
export function withLate<T extends { readonly userId: string }>(
  people: readonly T[],
  joined: readonly { readonly userId: string; readonly joinedAt: string }[],
  completedAt: string,
): readonly (T & { readonly late: boolean })[] {
  const at = new Map(joined.map((one) => [one.userId, one.joinedAt]));
  const solved = Date.parse(completedAt);
  return people.map((person) => {
    const came = at.get(person.userId);
    return { ...person, late: came !== undefined && Date.parse(came) > solved };
  });
}

/** Say that the person is at this finish, titles and all, so the invitations are asked for more often
 * and the one that follows it is kept for this screen: the next puzzle of the room's crew, or of the
 * crew these people nearly are. The crews are read again, since people come and go during a puzzle. */
export function useStandAtFinish(
  room: FinishedRoom | null,
  playing: boolean,
): void {
  const desk = useCrewsDesk();
  const reload = useRef(desk?.reload);
  reload.current = desk?.reload;
  const finished = room?.gameId ?? null;
  const has = desk !== null;
  useEffect(() => {
    if (has && finished !== null) reload.current?.();
  }, [has, finished]);
  const crewId =
    room === null || desk === null
      ? null
      : (room.crew?.crewId ??
        crewNear(desk.you, room.people, crewsKnown(desk, null) ?? [])?.crewId ??
        null);
  useStandAt(
    () => ({
      at: "finish",
      gameId: room!.gameId,
      crewId,
      completedAt: room!.completedAt,
      playing,
    }),
    room === null ? null : `${room.gameId}:${crewId ?? ""}:${playing}`,
  );
}

export function FinishOffer({
  room,
  you,
  onCrewIs,
  onNext,
  onCrew,
}: {
  room: FinishedRoom;
  you: string;
  /** The puzzle has joined a crew, or was taken out of one, by something pressed here. */
  onCrewIs: (crew: RoomCrew | null) => void;
  /** To New game, with a crew chosen, the people of this room, or the first with the second beside it. */
  onNext: (withWhom: { crewId?: string; afterGameId?: string }) => void;
  onCrew: (crewId: string) => void;
}) {
  const desk = useCrewsDesk();
  const invitations = useInvitationsDesk();
  const { placement, rows, list } = useInvitationsView(invitations);
  const [keeping, setKeeping] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /** What the reader last did with the puzzle here. One they took out is not added again by the way. */
  const [did, setDid] = useState<"added" | "removed" | null>(null);
  // To offer a crew before it is known which ones there are could be to offer a second of the same.
  const crews = desk === null ? null : crewsKnown(desk, room.crew);
  const offered = useMemo(
    () => offeredTo(you, room.people, crews ?? []),
    [you, room.people, crews],
  );
  if (desk === null || invitations === null) return null;

  const puzzle = puzzleName({
    title: room.title,
    rows: room.mask.length,
    cols: room.mask[0]?.length ?? 0,
  });
  const inCrew = (crew: RoomCrew): void => {
    onCrewIs(crew);
    setDid("added");
  };
  const row = crews !== null && (
    <PuzzleRow
      desk={desk}
      you={you}
      gameId={room.gameId}
      puzzle={puzzle}
      mask={room.mask}
      crew={room.crew}
      offered={offered}
      added={did === "added"}
      onAdded={(crew, by) => (by === "you" ? inCrew(crew) : onCrewIs(crew))}
      onRemoved={() => {
        onCrewIs(null);
        setDid("removed");
      }}
    />
  );

  const asked = placement?.card == null ? undefined : rows.get(placement.card);
  if (asked !== undefined)
    return (
      <>
        {row}
        <section className="crew-finish" data-asks>
          <InvitationCard
            key={asked.invitationId}
            row={asked}
            desk={invitations}
          />
        </section>
      </>
    );

  if (crews === null) return null;
  // A spectator's seat is a guest's, or somebody's who came to look: neither solved this.
  const solved = room.people.filter((person) => person.role !== "spectator");
  const dialog = (
    <KeepTable
      open={keeping}
      desk={desk}
      room={room}
      people={solved}
      crews={crews}
      you={you}
      puzzle={puzzle}
      onClose={() => setKeeping(false)}
      onKept={onCrew}
      onLate={() => {
        // Somebody else asked the reader a moment before. That invitation is on its way here.
        setKeeping(false);
        setRefused(C.name.kept);
        invitations.store.ask();
      }}
    />
  );
  const near = crewNear(you, room.people, crews, room.crew?.crewId);
  // Exactly this crew solved a puzzle in a room of no crew, so the puzzle is one of theirs. Nobody is asked by
  // it, and nothing here waits for it: the line about it stands wherever the reader has gone by then.
  function addByTheWay(crew: CrewBrief): void {
    const { api } = desk!;
    void api
      .addPeople(crew.crewId, { fromGameId: room.gameId, people: [] })
      .then((answer) => {
        const joined = answer.ok ? answer.value.puzzleIn : null;
        if (joined !== null)
          return toastJoined({
            api,
            crew: joined,
            gameId: room.gameId,
            puzzle,
            you,
            onUndone: () => desk!.reload(),
          });
        toast({
          id: PUZZLE_TOAST,
          tone: "error",
          // Whatever went wrong. The reader is on another page by now, so what failed is what to say.
          message: sayNotAdded(puzzle, crew, you),
        });
      });
  }
  if (near !== null) {
    const theirs =
      room.crew === null &&
      near.same &&
      did !== "removed" &&
      offered.some(({ crewId }) => crewId === near.crewId);
    return (
      <>
        {row}
        <CrewOffer
          key={near.crewId}
          desk={desk}
          room={room}
          near={near}
          solved={solved}
          you={you}
          late={refused}
          onAdded={inCrew}
          onNext={(withWhom) => {
            if (theirs) addByTheWay(near.crew);
            onNext(withWhom);
          }}
          onNewCrew={() => {
            setRefused(null);
            setKeeping(true);
          }}
        />
        {dialog}
      </>
    );
  }

  const others = solved.filter((person) => person.userId !== you);
  if (others.length === 0 || others.length === solved.length) return row;
  // They share a crew that is not near. The next puzzle comes first, with that crew and these people to
  // choose from, and a crew of their own is a second choice. Whether the reader was there does not matter.
  const [shared] = offeredTo(
    you,
    room.people.map((person) => ({ ...person, late: false })),
    crews,
  );
  if (shared !== undefined)
    return (
      <>
        {row}
        <Offer
          title={C.again}
          body=""
          picture={
            <CrewTable
              you={you}
              chairs={chairsOf(solved, you)}
              middle={
                <Silhouette mask={room.mask} className="crew-card-puzzle" />
              }
            />
          }
          refused={refused}
        >
          <Way
            main
            onClick={() =>
              onNext({ crewId: shared.crewId, afterGameId: room.gameId })
            }
          >
            {C.next}
          </Way>
          <Way
            onClick={() => {
              setRefused(null);
              setKeeping(true);
            }}
          >
            {C.newCrew}
          </Way>
        </Offer>
        {dialog}
      </>
    );
  // One of them has asked the reader into a crew already, and the question is counted and at home. To
  // offer the reader a crew of the same people here would be a second answer to one question.
  const askedAlready = list?.waiting.some(
    (row) =>
      row.kind === "crew" &&
      others.some((person) => person.userId === row.askedBy?.userId),
  );
  if (askedAlready === true) return null;
  const called = calledAtTable(solved);
  return (
    <>
      <Offer
        title={C.title({
          names: sayPeople(
            others.map((person) => person.userId),
            called,
            null,
          ),
        })}
        body={C.body}
        picture={
          <CrewTable
            you={you}
            chairs={chairsOf(solved, you)}
            middle={
              <Silhouette mask={room.mask} className="crew-card-puzzle" />
            }
          />
        }
        refused={refused}
      >
        <Way
          main
          onClick={() => {
            setRefused(null);
            setKeeping(true);
          }}
        >
          {C.keep}
        </Way>
        <Way onClick={() => onNext({ afterGameId: room.gameId })}>{C.pick}</Way>
      </Offer>
      {dialog}
    </>
  );
}

/** The crews the puzzle can be added to, by what the reader has: their own crews and who was here. */
function offeredTo(
  you: string,
  people: readonly RoomPerson[],
  crews: readonly CrewBrief[],
): readonly OfferedCrew[] {
  const byId = new Map(crews.map((crew) => [crew.crewId, crew]));
  return crewsToOffer({ you, people, roomCrewId: null, crews }).map((one) => ({
    ...one,
    crew: byId.get(one.crewId)!,
  }));
}

/**
 * The crew these people are, or nearly are. Whoever is extra can be added first; then the offer is the
 * crew's next puzzle, as it is when nobody is.
 */
function CrewOffer({
  desk,
  room,
  near,
  solved,
  you,
  late,
  onAdded,
  onNext,
  onNewCrew,
}: {
  desk: CrewsDesk;
  room: FinishedRoom;
  near: CrewAtFinish;
  solved: readonly RoomPerson[];
  you: string;
  /** Why the dialog that makes a crew closed without one. */
  late: string | null;
  /** Adding people put the puzzle in this crew, or another had it already. */
  onAdded: (crew: RoomCrew) => void;
  onNext: (withWhom: { crewId?: string; afterGameId?: string }) => void;
  onNewCrew: () => void;
}) {
  const { crew, crewId } = near;
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /** Whoever the server would not ask. It does not say why, and they are not offered again. */
  const [not, setNot] = useState<ReadonlySet<string>>(new Set());
  /** Whoever was asked here, until the crews are read again. */
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  /** Said in the offer and not in a toast, which on a phone would stand on the next button. */
  const [sent, setSent] = useState<string | null>(null);
  const add = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [pressed, setPressed] = useState(0);
  // The button that was pressed is gone, or was off while it worked. The keyboard goes on from here.
  useEffect(() => {
    if (pressed > 0) (add.current ?? next.current)?.focus();
  }, [pressed]);

  const extra = solved.filter((person) => near.extra.includes(person.userId));
  const toAdd = near.fits
    ? extra.filter(({ userId }) => !not.has(userId) && !asked.has(userId))
    : [];
  // Two people of one first name are told apart, the crew's and the room's together.
  const called = calledAtTable([...crew.people, ...extra]);
  const say = (people: readonly RoomPerson[]): string =>
    sayPeople(
      people.map((person) => person.userId),
      called,
      null,
    );
  const count = toAdd.length;
  // Some of a larger crew may want one of their own, though not of a puzzle that is that crew's already.
  const makes =
    count > 0 ||
    not.size > 0 ||
    (room.crew === null && near.missing.length > 0);
  const withAsked = {
    name: crew.name,
    people: [...crew.people, ...extra.filter((one) => asked.has(one.userId))],
  };
  const name = crewName(withAsked, you);
  const alone = crew.name === null && withAsked.people.length < 2;

  function titleOf(): string {
    if (count === 0) return alone ? C.again : C.againWith({ crew: name });
    const names = say(toAdd);
    if (alone) return C.addAlone({ names });
    return crew.name === null
      ? C.addUnnamed({ names, crew: name })
      : C.add({ names, crew: name });
  }

  async function addThem(): Promise<void> {
    setBusy(true);
    setRefused(null);
    const answer = await desk.api.addPeople(crewId, {
      fromGameId: room.gameId,
      people: toAdd.map((person) => person.userId),
    });
    setBusy(false);
    setPressed((n) => n + 1);
    if (!answer.ok)
      return setRefused(
        answer.why === "CREW_NOT_FOUND"
          ? Copy.crews.page.missing.title
          : sayWhyNot(answer),
      );
    desk.reload();
    const { crew: now, puzzleIn } = answer.value;
    if (room.crew === null && puzzleIn !== null) onAdded(puzzleIn);
    const there = new Set(now.people.map((person) => person.userId));
    const went = toAdd.filter((person) => there.has(person.userId));
    const stayed = toAdd.filter((person) => !there.has(person.userId));
    setAsked(new Set([...asked, ...went.map((person) => person.userId)]));
    setNot(new Set([...not, ...stayed.map((person) => person.userId)]));
    if (went.length > 0) setSent(say(went));
    if (stayed.length > 0) setRefused(C.notInvited({ names: say(stayed) }));
  }

  function choose(): void {
    // Where the crew is not everyone who was here, New game has them to choose as well.
    const everyone =
      near.missing.length === 0 &&
      extra.every((person) => asked.has(person.userId));
    onNext(everyone ? { crewId } : { crewId, afterGameId: room.gameId });
  }

  return (
    <Offer
      title={titleOf()}
      body={
        count > 0
          ? C.addBody({ names: say(toAdd), count })
          : sent === null
            ? ""
            : C.invited({ names: sent })
      }
      picture={
        <CrewTable
          you={you}
          chairs={[
            ...crewChairs(
              crew.people,
              you,
              solved.map((person) => person.userId),
            ),
            ...newChairs(
              extra.filter(({ userId }) => near.fits && !not.has(userId)),
              crew.people,
              called,
            ),
          ]}
        />
      }
      refused={refused ?? late}
    >
      {count > 0 && (
        <Way main ref={add} disabled={busy} onClick={() => void addThem()}>
          {C.addPeople({ names: say(toAdd), count })}
        </Way>
      )}
      <Way main={count === 0} ref={next} disabled={busy} onClick={choose}>
        {C.next}
      </Way>
      {makes && (
        <Way disabled={busy} onClick={onNewCrew}>
          {C.newCrew}
        </Way>
      )}
    </Offer>
  );
}

/** A chair for each new person, in the colour the crew will give them: their own from this room, where
 * nobody in the crew has it. */
function newChairs(
  extra: readonly RoomPerson[],
  people: CrewBrief["people"],
  called: ReadonlyMap<string, string>,
): Chair[] {
  const taken = new Map(people.map((person) => [person.userId, person.slot]));
  return extra.map(({ userId, color, avatarUrl }) => {
    const theirs = slotForWireColor(color) ?? null;
    const slot =
      theirs !== null && ![...taken.values()].includes(theirs)
        ? theirs
        : assignRoomSlots(
            [{ userId, joinedAt: "" }],
            Object.fromEntries(taken),
          ).get(userId)!;
    taken.set(userId, slot);
    const name = called.get(userId)!;
    return { id: userId, name, avatarUrl, slot, state: "asked" };
  });
}

function chairsOf(
  people: readonly RoomPerson[],
  you: string,
  out: ReadonlySet<string> = new Set(),
): Chair[] {
  const called = calledAtTable(people);
  return people.map((person) => {
    const name = called.get(person.userId)!;
    return {
      id: person.userId,
      name: person.userId === you ? Copy.crews.you : name,
      initial: initialOf(name),
      avatarUrl: person.avatarUrl,
      slot: slotForWireColor(person.color) ?? 0,
      state: out.has(person.userId) ? "asked" : "up",
      note: out.has(person.userId) ? C.name.leftOut : undefined,
    };
  });
}

/** Make a crew of these people without starting anything: a name, if they want one, and who. */
function KeepTable({
  open,
  desk,
  room,
  people,
  crews,
  you,
  puzzle,
  onClose,
  onKept,
  onLate,
}: {
  open: boolean;
  desk: CrewsDesk;
  room: FinishedRoom;
  people: readonly RoomPerson[];
  /** The reader's own, to say when these people are nearly one of them. */
  crews: readonly CrewBrief[];
  you: string;
  puzzle: string;
  onClose: () => void;
  onKept: (crewId: string) => void;
  onLate: () => void;
}) {
  const [name, setName] = useState("");
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const hint = useId();
  const staying = people.filter((person) => !out.has(person.userId));
  const title = crewTitle({ name: null, people: staying }, you);
  const near = crewNear(you, staying, crews);
  // A crew with somebody still to answer has these people and another, so it is only nearly this one.
  const same =
    near?.same === true && near.crew.people.length === staying.length;

  async function keep(): Promise<void> {
    setBusy(true);
    setRefused(null);
    const given = canonicalizeDisplayName(name);
    const answer = await desk.api.make({
      name: given === "" ? null : given,
      fromGameId: room.gameId,
      people: staying.flatMap((person) =>
        person.userId === you ? [] : [person.userId],
      ),
    });
    setBusy(false);
    if (answer.ok) {
      desk.reload();
      const { crew, puzzleIn } = answer.value;
      // One line: that the puzzle is in the crew says that the reader is too.
      if (puzzleIn?.crewId === crew.crewId)
        toastJoined({
          api: desk.api,
          crew: puzzleIn,
          gameId: room.gameId,
          puzzle,
          you,
          onUndone: desk.reload,
        });
      else
        toast({
          id: "crew",
          tone: "success",
          message: Copy.crews.said.joined({ crew: crewName(crew, you) }),
        });
      return onKept(crew.crewId);
    }
    if (answer.why === "CREW_KEPT") return onLate();
    setRefused(sayWhyNot(answer));
  }
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <div className="crew-keep">
          <CrewTable
            size="full"
            names
            label={Copy.crews.page.table}
            you={you}
            chairs={chairsOf(people, you, out)}
            middle={<Silhouette mask={room.mask} className="crew-top-puzzle" />}
            toggle={{
              can: (id) => id !== you,
              label: (id, person) =>
                out.has(id)
                  ? C.name.bringBack({ name: person })
                  : C.name.leaveOut({ name: person }),
              onToggle: (id) =>
                setOut((was) => {
                  const next = new Set(was);
                  if (!next.delete(id)) next.add(id);
                  return next;
                }),
            }}
          />
          <form
            className="flex min-w-0 flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void keep();
            }}
          >
            <DialogTitle>{C.name.title}</DialogTitle>
            <Input
              variant="displayName"
              value={name}
              autoComplete="off"
              aria-label={Copy.crews.settings.nameLabel}
              aria-describedby={hint}
              placeholder={
                "names" in title && title.names.length > 0
                  ? crewName({ name: null, people: staying }, you)
                  : undefined
              }
              onChange={(event) =>
                setName(sanitizeDisplayName(event.target.value))
              }
            />
            <DialogDescription id={hint}>{C.name.body}</DialogDescription>
            {near !== null && (
              <p role="status" className="m-0 text-ui text-text">
                {(near.extra.length === 0 ? C.name.same : C.name.near)({
                  crew: crewName(near.crew, you),
                })}
              </p>
            )}
            {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                size="lg"
                disabled={busy || staying.length < 2 || same}
              >
                {C.keep}
              </Button>
              <Button type="button" variant="ghost" size="lg" onClick={onClose}>
                {Copy.crews.settings.cancel}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
