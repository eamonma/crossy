// What stands under a finished room's story once its titles have played (PROTOCOL.md section 12d,
// "Where an invitation shows"): the invitation that follows this finish, if somebody has asked, or else
// a crew of the people who solved this one, and for a crew its next puzzle. Nothing of it shows while the titles run.
import { useId, useState } from "react";
import { crewTitle } from "@crossy/protocol";
import type { CrewBrief } from "@crossy/protocol";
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
import { CrewTable, initialOf } from "./CrewTable";
import type { Chair } from "./CrewTable";
import { useCrewsDesk } from "./desk";
import { InvitationCard } from "./InvitationCard";
import {
  useInvitationsDesk,
  useInvitationsView,
  useStandAt,
} from "./InvitationsProvider";
import { calledAtTable, crewName, sayPeople, sayWhyNot } from "./words";

const C = Copy.crews.finish;

/** Someone with a seat in the finished room, as the room's roster has them. */
export interface RoomPerson {
  readonly userId: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  /** Their wire colour in this room, which a crew made here keeps for them. */
  readonly color: string;
  readonly role: "host" | "solver" | "spectator";
}

export interface FinishedRoom {
  readonly gameId: string;
  readonly completedAt: string;
  readonly mask: readonly string[];
  readonly people: readonly RoomPerson[];
  /** The crew the room is of, for someone in it. */
  readonly crew: CrewBrief | null;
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

/** Say that the person is at this finish, titles and all, so the invitations are asked for more often
 * and the one that follows it is kept for this screen. */
export function useStandAtFinish(
  room: Pick<FinishedRoom, "gameId" | "completedAt" | "crew"> | null,
  playing: boolean,
): void {
  useStandAt(
    () => ({
      at: "finish",
      gameId: room!.gameId,
      crewId: room!.crew?.crewId ?? null,
      completedAt: room!.completedAt,
      playing,
    }),
    room === null
      ? null
      : `${room.gameId}:${room.crew?.crewId ?? ""}:${playing}`,
  );
}

export function FinishOffer({
  room,
  you,
  onNext,
  onCrew,
}: {
  room: FinishedRoom;
  you: string;
  /** To New game, with a crew chosen or the people of this room. */
  onNext: (withWhom: { crewId?: string; afterGameId?: string }) => void;
  onCrew: (crewId: string) => void;
}) {
  const invitations = useInvitationsDesk();
  const { placement, rows, list } = useInvitationsView(invitations);
  const [keeping, setKeeping] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  if (invitations === null) return null;

  const asked = placement?.card == null ? undefined : rows.get(placement.card);
  if (asked !== undefined)
    return (
      <section className="crew-finish" data-asks>
        <InvitationCard
          key={asked.invitationId}
          row={asked}
          desk={invitations}
        />
      </section>
    );

  if (room.crew !== null) {
    const { crewId, people } = room.crew;
    return (
      <Offer
        title={C.again}
        body={C.againBody}
        table={<CrewTable you={you} chairs={crewChairs(people, you, null)} />}
      >
        <Button size="lg" onClick={() => onNext({ crewId })}>
          {C.next}
        </Button>
      </Offer>
    );
  }

  // A spectator's seat is a guest's, or somebody's who came to look: neither solved this.
  const solved = room.people.filter((person) => person.role !== "spectator");
  const others = solved.filter((person) => person.userId !== you);
  if (others.length === 0 || others.length === solved.length) return null;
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
        table={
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
        <Button
          size="lg"
          onClick={() => {
            setRefused(null);
            setKeeping(true);
          }}
        >
          {C.keep}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          onClick={() => onNext({ afterGameId: room.gameId })}
        >
          {C.pick}
        </Button>
      </Offer>
      <KeepTable
        open={keeping}
        room={room}
        people={solved}
        you={you}
        onClose={() => setKeeping(false)}
        onKept={onCrew}
        onLate={() => {
          // Somebody else asked these people a moment before. Their question is on its way here.
          setKeeping(false);
          setRefused(C.name.kept);
          invitations.store.ask();
        }}
      />
    </>
  );
}

function Offer({
  title,
  body,
  table,
  refused = null,
  children,
}: {
  title: string;
  body: string;
  table: React.ReactNode;
  refused?: string | null;
  children: React.ReactNode;
}) {
  const heading = useId();
  return (
    <section className="crew-finish" aria-labelledby={heading}>
      <div className="crew-ticket">
        {table}
        <div className="min-w-0">
          <h2 id={heading} className="crew-ticket-title">
            {title}
          </h2>
          <p className="crew-ticket-line">{body}</p>
          {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
        </div>
        <div className="crew-ticket-buttons">{children}</div>
      </div>
    </section>
  );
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
  room,
  people,
  you,
  onClose,
  onKept,
  onLate,
}: {
  open: boolean;
  room: FinishedRoom;
  people: readonly RoomPerson[];
  you: string;
  onClose: () => void;
  onKept: (crewId: string) => void;
  onLate: () => void;
}) {
  const desk = useCrewsDesk();
  const [name, setName] = useState("");
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const hint = useId();
  const staying = people.filter((person) => !out.has(person.userId));
  const title = crewTitle({ name: null, people: staying }, you);

  async function keep(): Promise<void> {
    if (desk === null) return;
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
      toast({
        id: "crew",
        tone: "success",
        message: Copy.crews.said.joined({ crew: crewName(answer.value, you) }),
      });
      return onKept(answer.value.crewId);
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
            {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                size="lg"
                disabled={busy || staying.length < 2}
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
