// The reader's crews in Share this room, and in Invite people under the room's name, while the puzzle is being
// solved: a button for each that can be invited, a while to undo it, and once a crew has the puzzle, the way out
// of it (PROTOCOL.md section 12d, "Inviting a crew midway"). Which crews, `crewsToInvite` says
// (vectors/crews/inviting.json), and when the server hears, inviting.ts. LiveApp holds what is going on, so it
// goes on when the panel is closed, and a toast then says what came of it.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { crewsToInvite } from "@crossy/protocol";
import type { CrewBrief, RoomCrew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import type { Bearer } from "../net/authedFetch";
import { heldBearer } from "../net/heldBearer";
import { ErrorLine } from "../ui/ErrorLine";
import { crewsApi } from "./api";
import type { CrewsApi } from "./api";
import { Confirm } from "./Confirm";
import type { Question } from "./Confirm";
import { CrewGlyph } from "./CrewGlyph";
import { useCrewsDesk } from "./desk";
import { CrewInviting } from "./inviting";
import type { Inviting } from "./inviting";
import { crewsKnown } from "./nearCrew";
import { PUZZLE_TOAST } from "./puzzleToast";
import {
  askRemovePuzzle,
  sayInviteButton,
  sayInvited,
  sayInviting,
  sayJoined,
  whyNotInvited,
  whyNotRemoved,
} from "./puzzleWords";
import { crewName } from "./words";

const C = Copy.crews;

/** The room, as far as inviting a crew to it goes. */
export interface RoomToInviteTo {
  readonly gameId: string;
  /** The puzzle's name. */
  readonly puzzle: string;
  /** Everyone with a seat. Empty until that is known, when no crew is offered. */
  readonly people: Parameters<typeof crewsToInvite>[0]["people"];
  /** The crew the room is of, for somebody in it. */
  readonly crew: RoomCrew | null;
  /** Solved or closed: there is nothing to invite anybody to. */
  readonly over: boolean;
}

/** What the share panel shows of crews, and what it says when it is opened. */
export interface CrewsInShare {
  /** Null when there is nothing to do and nothing to say. */
  readonly rows: React.ReactNode | null;
  /** The panel is on screen. Answers with what to do when it goes. */
  readonly opened: () => () => void;
}

export function useInviteCrew({
  room,
  you,
  apiBase,
  bearer,
  onCrewIs,
  readRoom,
}: {
  room: RoomToInviteTo;
  you: string | null;
  apiBase: string;
  bearer: Bearer;
  /** The puzzle has a crew, or has none again, by something pressed here. */
  onCrewIs: (crew: RoomCrew | null) => void;
  /** Read again whose the room is: somebody else may have invited a crew. */
  readRoom: () => void;
}): { readonly share: CrewsInShare | null; readonly dialog: React.ReactNode } {
  const desk = useCrewsDesk();
  const { gameId, puzzle, over, people } = room;
  const [question, setQuestion] = useState<Question | null>(null);
  const isOpen = useRef(false);
  /** For a request that may have to outlive the page, or a token. */
  const held = useRef<CrewsApi | null>(null);
  const told = useRef<(now: Inviting) => void>(() => undefined);
  const inviting = useMemo(
    () =>
      new CrewInviting({
        send: (crew) => held.current!.inviteCrew(crew.crewId, gameId),
        told: (now) => told.current(now),
      }),
    [gameId],
  );
  const now = useSyncExternalStore(inviting.subscribe, inviting.now);
  told.current = (after) => {
    if (after.phase === "done") onCrewIs(after.crew);
    else readRoom();
    desk?.reload();
    if (isOpen.current || you === null) return;
    if (after.phase === "done")
      toast({
        id: PUZZLE_TOAST,
        tone: after.first ? "neutral" : "success",
        message: after.first
          ? sayJoined(puzzle, after.crew, you)
          : sayInvited(after.crew, you),
      });
    else if (after.phase === "resting" && after.failed !== undefined)
      toast({
        id: PUZZLE_TOAST,
        tone: "error",
        message: whyNotInvited(after.failed.why, after.failed.crew, you),
      });
  };
  // Going out of the room is not Undo.
  useEffect(() => () => void inviting.sendNow(), [inviting]);
  useEffect(() => {
    if (over) inviting.forget();
  }, [inviting, over]);

  const crews = desk === null ? null : crewsKnown(desk, null);
  const offered = useMemo(() => {
    if (you === null || crews === null) return [];
    const ids = crewsToInvite({ you, people, roomCrewId: null, crews });
    return crews.filter((crew) => ids.includes(crew.crewId));
  }, [you, people, crews]);

  const dialog = (
    <Confirm question={question} onClose={() => setQuestion(null)} />
  );
  if (desk === null || you === null || over) return { share: null, dialog };

  const has = room.crew;
  const showing: Showing | null =
    has !== null
      ? // The reader has not been told that the crew has it, or can do something about it.
        now.phase === "done" || has.canRemovePuzzle
        ? {
            crew: has,
            says:
              now.phase === "done" &&
              !now.first &&
              now.crew.crewId === has.crewId
                ? sayInvited(has, you)
                : sayJoined(puzzle, has, you),
            first: now.phase === "done" && now.first,
          }
        : null
      : null;
  function invite(crew: CrewBrief): void {
    held.current = crewsApi(apiBase, heldBearer(bearer));
    inviting.invite(crew);
  }
  function remove(from: RoomCrew): void {
    setQuestion(
      askRemovePuzzle(
        puzzle,
        from,
        desk!.you,
        async () => {
          const answer = await desk!.api.removePuzzle(from.crewId, gameId);
          if (!answer.ok) return whyNotRemoved(answer, puzzle);
          inviting.forget();
          onCrewIs(null);
          desk!.reload();
          toast({
            id: PUZZLE_TOAST,
            tone: "neutral",
            message: C.said.puzzleRemoved({ puzzle }),
          });
          return null;
        },
        "solving",
      ),
    );
  }
  return {
    dialog,
    share: {
      opened: () => {
        isOpen.current = true;
        desk.reload();
        readRoom();
        return () => {
          isOpen.current = false;
          inviting.closed();
        };
      },
      rows:
        showing === null && (has !== null || offered.length === 0) ? null : (
          <InviteRows
            you={you}
            now={now}
            crews={offered}
            showing={showing}
            onInvite={invite}
            onUndo={() => inviting.undo()}
            onHold={(on) => inviting.hold(on)}
            onRemove={remove}
          />
        ),
    },
  };
}

/** The crew that has the puzzle, and what is said of it. */
interface Showing {
  readonly crew: RoomCrew;
  readonly says: string;
  /** Somebody else's press was first, and to another crew than the reader's. */
  readonly first: boolean;
}

export function InviteRows({
  you,
  now,
  crews,
  showing,
  onInvite,
  onUndo,
  onHold,
  onRemove,
}: {
  you: string;
  now: Inviting;
  crews: readonly CrewBrief[];
  showing: Showing | null;
  onInvite: (crew: CrewBrief) => void;
  onUndo: () => void;
  onHold: (on: boolean) => void;
  onRemove: (from: RoomCrew) => void;
}) {
  const body = useId();
  const box = useRef<HTMLElement>(null);
  const going =
    now.phase === "held" || now.phase === "sending" ? now.crew : null;
  const says =
    showing?.says ?? (going === null ? null : sayInviting(going, you));
  // The button that was pressed is gone. The keyboard goes on from the one in its place, or else from here.
  const pressed = useRef(false);
  const step = `${now.phase}:${showing?.crew.crewId ?? ""}`;
  useEffect(() => {
    if (!pressed.current) return;
    if (now.phase === "sending") return;
    const next =
      box.current?.querySelector<HTMLElement>("[data-next]") ?? box.current;
    next?.focus();
    pressed.current = now.phase === "held";
  }, [step, now.phase]);

  const invite = (crew: CrewBrief) => (
    <Button
      key="invite"
      variant="secondary"
      className="w-full"
      data-next={now.phase === "resting" || undefined}
      disabled={going !== null}
      aria-describedby={body}
      onClick={() => {
        pressed.current = true;
        onInvite(crew);
      }}
    >
      {sayInviteButton(crew, you)}
    </Button>
  );
  const undo = (className: string) => (
    <Button
      key="undo"
      variant="secondary"
      className={className}
      data-next
      disabled={now.phase === "sending"}
      // The second of two quick clicks on the button that stood here is not Undo.
      onClick={(event) => {
        if (event.detail > 1) return;
        onUndo();
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) onHold(true);
      }}
      onBlur={() => onHold(false)}
    >
      {C.said.undo}
    </Button>
  );

  const [only] = crews;
  const one = showing?.crew ?? (crews.length === 1 ? only : undefined) ?? null;
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label={C.title}
      className="crew-invite outline-none"
    >
      {/* Always here, so what lands in it is announced. */}
      <p role="status" className="sr-only">
        {says}
      </p>
      {one !== null ? (
        <>
          <div className="flex items-start gap-2">
            <CrewGlyph people={one.people} you={you} />
            <div className="min-w-0">
              <p className="m-0 font-medium wrap-anywhere text-text">
                {says ?? crewName(one, you)}
              </p>
              <p id={body} className="m-0 text-caption text-text-muted">
                {showing?.first === true ? C.invite.first : C.invite.body}
              </p>
            </div>
          </div>
          {showing !== null
            ? showing.crew.canRemovePuzzle && (
                <Button
                  variant="secondary"
                  className="w-full"
                  data-next
                  onClick={() => onRemove(showing.crew)}
                >
                  {C.page.removePuzzle}
                </Button>
              )
            : going !== null
              ? undo("w-full")
              : invite(one)}
        </>
      ) : (
        <>
          <p id={body} className="m-0 text-caption text-text-muted">
            {C.invite.body}
          </p>
          {crews.map((crew) => (
            <div key={crew.crewId} className="flex items-center gap-2">
              <CrewGlyph people={crew.people} you={you} />
              {going?.crewId === crew.crewId ? (
                <>
                  <span className="min-w-0 flex-1 font-medium wrap-anywhere text-text">
                    {sayInviting(crew, you)}
                  </span>
                  {undo("shrink-0")}
                </>
              ) : (
                <span className="min-w-0 flex-1">{invite(crew)}</span>
              )}
            </div>
          ))}
        </>
      )}
      {now.phase === "resting" &&
        now.failed !== undefined &&
        showing === null && (
          <ErrorLine role="alert">
            {whyNotInvited(now.failed.why, now.failed.crew, you)}
          </ErrorLine>
        )}
    </section>
  );
}
