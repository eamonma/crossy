// Invitations on home (PROTOCOL.md section 12d, "Where an invitation shows"): the band at the top of
// the page, before anything else on it; the notices a crew gives once; and, below the rooms, what the
// reader said Not now to. The rules are vectors/crews/placement.json, reached through the store.
import { useEffect, useId, useRef, useState } from "react";
import type { RefObject } from "react";
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { crewChairs } from "./chairs";
import { CrewTable } from "./CrewTable";
import { noticeId } from "./invitationStore";
import type { AnyInvitation } from "./invitationStore";
import {
  InvitationButtons,
  InvitationCard,
  InvitationTable,
  isEnded,
} from "./InvitationCard";
import {
  useInvitationsDesk,
  useInvitationsView,
  usePress,
  useStandAt,
} from "./InvitationsProvider";
import type { InvitationsDesk } from "./InvitationsProvider";
import {
  sayDay,
  sayEnded,
  sayInvitation,
  sayNotice,
  sayPassed,
} from "./invitationWords";

const C = Copy.crews;

/** Say that the person is at home. `page` is what scrolls. */
export function useStandAtHome(page: RefObject<HTMLElement | null>): void {
  const pressed = useRef<number | null>(null);
  useEffect(() => {
    const press = (): void => {
      pressed.current = performance.now();
    };
    // Only when, never what: a key or a press means a hand is on the page.
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", press, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", press, true);
    };
  }, []);
  useStandAt(
    () => ({
      at: "home",
      top: (page.current?.scrollTop ?? 0) <= 0,
      sincePress:
        pressed.current === null ? null : performance.now() - pressed.current,
    }),
    "home",
  );
}

/** The top of home. */
export function InvitationBand() {
  const desk = useInvitationsDesk();
  const { placement, rows } = useInvitationsView(desk);
  const heading = useId();
  const band = placement?.band ?? null;
  if (desk === null || band === null) return null;
  const groups = band.groups.map((group) => ({
    crewId: group.crewId,
    rows: group.cards.flatMap(({ id }) => rows.get(id) ?? []),
  }));
  const all = groups.flatMap((group) => group.rows);
  if (all.length === 0) return null;
  const waiting = all.filter((row) => !isEnded(row)).length;
  return (
    <section
      className="crew-band"
      data-heading={band.heading}
      data-slides={placement?.arrives?.slides || undefined}
      aria-labelledby={heading}
    >
      <div>
        <p id={heading} className="crew-band-heading">
          {band.heading === "away"
            ? C.waiting.away
            : waiting > 1
              ? C.waiting.many({ count: waiting })
              : C.waiting.one}
        </p>
        {band.as === "card" ? (
          <InvitationCard
            key={all[0]!.invitationId}
            row={all[0]!}
            desk={desk}
          />
        ) : (
          <ul className="crew-lines">
            {groups.map((group) => (
              <li key={group.crewId} className="crew-lines-group">
                <InvitationTable
                  rows={group.rows}
                  you={desk.you}
                  waiting={group.rows.some((row) => !isEnded(row))}
                />
                <div className="min-w-0">
                  {group.rows.map((row) => (
                    <InvitationLine
                      key={row.invitationId}
                      row={row}
                      desk={desk}
                    />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function InvitationLine({
  row,
  desk,
}: {
  row: AnyInvitation;
  desk: InvitationsDesk;
}) {
  const said = useId();
  const { title, line } = isEnded(row)
    ? sayEnded(row)
    : sayInvitation(row, desk.you);
  return (
    <div className="crew-line">
      <p className="crew-line-words">
        <span id={said} className="font-semibold text-text">
          {title}
        </span>{" "}
        <span>{line}</span>
      </p>
      <div className="crew-line-buttons">
        <InvitationButtons row={row} desk={desk} said={said} />
      </div>
    </div>
  );
}

/** What a crew's switch did by itself, and being removed: said once, until answered. */
export function CrewNotices() {
  const desk = useInvitationsDesk();
  const { list, placement } = useInvitationsView(desk);
  const shown = (list?.notices ?? []).filter((notice) =>
    placement?.notices.includes(noticeId(notice)),
  );
  if (desk === null || shown.length === 0) return null;
  return (
    <ul className="crew-notices">
      {shown.map((notice) => {
        const { title, line } = sayNotice(notice, desk.you);
        return (
          <li key={noticeId(notice)} className="crew-notice">
            {notice.kind === "quiet" && (
              <CrewTable
                you={desk.you}
                chairs={crewChairs(notice.crew.people, desk.you, null).map(
                  (chair) =>
                    chair.id === desk.you ? { ...chair, state: "back" } : chair,
                )}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="m-0 text-ui font-semibold text-text">{title}</p>
              {line !== "" && (
                <p className="crew-words m-0 text-ui text-text-muted">{line}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {notice.kind === "quiet" && (
                <Button
                  variant="secondary"
                  onClick={() => void desk.store.answerNotice(notice, true)}
                >
                  {C.quiet.keep}
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => void desk.store.answerNotice(notice, false)}
              >
                {notice.kind === "quiet" ? C.quiet.leave : C.waiting.done}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Not now is not no: kept here for as long as there is something to join. */
export function PassedInvitations() {
  const desk = useInvitationsDesk();
  const { placement, rows } = useInvitationsView(desk);
  const [open, setOpen] = useState(false);
  const list = useId();
  const passed = (placement?.passed ?? []).flatMap((id) => rows.get(id) ?? []);
  if (desk === null || passed.length === 0) return null;
  return (
    <div className="crew-passed">
      <button
        type="button"
        className="crew-passed-toggle"
        aria-expanded={open}
        aria-controls={list}
        onClick={() => setOpen((was) => !was)}
      >
        <ChevronRightIcon aria-hidden />
        {sayPassed(passed)}
      </button>
      {open && (
        <ul id={list} className="crew-rows">
          {passed.map((row) => (
            <PassedRow key={row.invitationId} row={row} desk={desk} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PassedRow({
  row,
  desk,
}: {
  row: AnyInvitation;
  desk: InvitationsDesk;
}) {
  const said = useId();
  const [busy, join] = usePress(() => desk.join(row.invitationId));
  const until = "keptUntil" in row ? row.keptUntil : null;
  return (
    <li className="crew-row">
      <InvitationTable rows={[row]} you={desk.you} waiting={false} />
      <div className="min-w-0 flex-1">
        <p id={said} className="m-0 text-ui font-semibold text-text">
          {sayInvitation(row, desk.you).title}
        </p>
        <p className="m-0 text-caption text-text-muted">
          {until === null
            ? C.invitation.untilSolved
            : C.invitation.keptUntil({ date: sayDay(until) })}
        </p>
      </div>
      <Button
        variant="secondary"
        size="lg"
        aria-describedby={said}
        disabled={busy}
        onClick={join}
      >
        {row.kind === "crew" ? C.waiting.joinCrew : C.page.joinPuzzle}
      </Button>
    </li>
  );
}
