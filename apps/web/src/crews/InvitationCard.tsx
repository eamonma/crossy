// An invitation as it stands: the crew's table with your chair in gold, what it says, and the way in.
// The band at the top of home, a finish and the toast draw it at their own sizes.
import { useId } from "react";
import type { EndedInvitation } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Silhouette } from "../ui/Silhouette";
import { crewChairs } from "./chairs";
import { CrewTable } from "./CrewTable";
import { MakingMark } from "./MakingMark";
import type { AnyInvitation } from "./invitationStore";
import type { InvitationsDesk } from "./InvitationsProvider";
import { usePress } from "./InvitationsProvider";
import { sayEnded, sayInvitation } from "./invitationWords";

const C = Copy.crews;

export const isEnded = (row: AnyInvitation): row is EndedInvitation =>
  "how" in row;

/** Which of the crew is in the puzzle's room, or its waiting room, now. Null when that is not known, and
 * for a question, which has neither. */
const hereIn = (row: AnyInvitation): readonly string[] | null =>
  row.kind === "wait" ? row.wait.here : (row.game?.here ?? null);

/** The table of whoever asked. Your chair is gold while it waits for you, pushed back once you have
 * put it off or the puzzle is over. */
export function InvitationTable({
  rows,
  you,
  waiting,
  className,
}: {
  /** One invitation, or several from one crew. */
  rows: readonly AnyInvitation[];
  you: string;
  waiting: boolean;
  className?: string;
}) {
  const [row] = rows;
  if (row === undefined) return null;
  const gone = isEnded(row) && row.how === "crewGone";
  const here = isEnded(row)
    ? row.how === "solved"
      ? row.solve.by
      : []
    : rows.every((one) => hereIn(one) === null)
      ? null
      : rows.flatMap((one) => hereIn(one) ?? []);
  const only = rows.length === 1 && !gone ? row : null;
  return (
    <CrewTable
      {...(className === undefined ? {} : { className })}
      you={you}
      chairs={crewChairs(row.crew.people, you, here).map((chair) =>
        chair.id === you && !gone
          ? { ...chair, state: waiting ? "yours" : "back" }
          : gone
            ? { ...chair, state: "asked" }
            : chair,
      )}
      middle={
        only?.kind === "puzzle" ? (
          <Silhouette mask={only.game.mask} className="crew-card-puzzle" />
        ) : (
          only?.kind === "wait" && <MakingMark />
        )
      }
    />
  );
}

/** Join and Not now, or Done. `said` names the invitation for whoever hears the buttons alone. */
export function InvitationButtons({
  row,
  desk,
  said,
  lead = false,
}: {
  row: AnyInvitation;
  desk: InvitationsDesk;
  said: string;
  /** The one thing this place is about: the gold button. */
  lead?: boolean;
}) {
  const id = row.invitationId;
  const [busy, join] = usePress(() => desk.join(id));
  if (isEnded(row))
    return (
      <Button
        variant="secondary"
        size="lg"
        aria-describedby={said}
        onClick={() => desk.store.clear(id)}
      >
        {C.waiting.done}
      </Button>
    );
  return (
    <>
      <Button
        variant={lead ? "default" : "inverse"}
        size="lg"
        aria-describedby={said}
        disabled={busy}
        onClick={join}
      >
        {row.kind === "crew" ? C.waiting.joinCrew : C.page.joinPuzzle}
      </Button>
      <Button
        variant="ghost"
        size="lg"
        aria-describedby={said}
        disabled={busy}
        onClick={() => {
          desk.pass(id);
          // The card has gone from under the press. At home the invitation is below the rooms now, so
          // that is where the keyboard goes; the page does not follow.
          requestAnimationFrame(() => {
            if (document.activeElement === document.body)
              document
                .querySelector<HTMLElement>(".crew-passed-toggle")
                ?.focus({ preventScroll: true });
          });
        }}
      >
        {C.waiting.notNow}
      </Button>
    </>
  );
}

/** One invitation with room to itself. */
export function InvitationCard({
  row,
  desk,
}: {
  row: AnyInvitation;
  desk: InvitationsDesk;
}) {
  const said = useId();
  const over = isEnded(row);
  const { title, line } = over ? sayEnded(row) : sayInvitation(row, desk.you);
  return (
    <article className="crew-ticket" data-over={over || undefined}>
      <InvitationTable rows={[row]} you={desk.you} waiting={!over} />
      <div className="min-w-0">
        <h2 id={said} className="crew-ticket-title">
          {title}
        </h2>
        {line !== "" && <p className="crew-ticket-line">{line}</p>}
      </div>
      <div className="crew-ticket-buttons">
        <InvitationButtons row={row} desk={desk} said={said} lead />
      </div>
    </article>
  );
}
