// Crews on home: a small table for each, saying what its crew is doing, and New crew. Six at most, then
// the page that lists them all (CrewsScreen below), which is these same cards.
import { useEffect, useRef, useState } from "react";
import { Cross2Icon, PlusIcon } from "@radix-ui/react-icons";
import type { RefObject } from "react";
import type { Crew } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { SkeletonText } from "@/components/ui/skeleton";
import { ErrorLine } from "../ui/ErrorLine";
import { relativeTime } from "../ui/homeData";
import { PageFrame, PanelShell } from "../ui/PagePanel";
import { Silhouette } from "../ui/Silhouette";
import { readSkeletonCount, writeSkeletonCount } from "../ui/skeletonCount";
import { useRoomClock } from "../ui/useRoomClock";
import { crewChairs, onTable } from "./chairs";
import { CrewTable } from "./CrewTable";
import { CREWS_SHOWN } from "./desk";
import type { CrewsDesk } from "./desk";
import { closeEmpty, emptyClosed } from "./emptyCard";
import { crewName, puzzleName, sayWhyNot } from "./words";

const C = Copy.crews;

/** What a crew's card says under its name: what is on now, before anything about the reader's own
 * switch, before how long ago the last one was. */
export function crewLine(crew: Crew, now: Date): string {
  const on = onTable(crew);
  if (on !== null) return C.card.on({ title: puzzleName(on) });
  if (crew.you.invitations === "muted") return C.card.muted;
  if (crew.you.invitations === "quiet") return C.card.quiet;
  return crew.lastSolvedAt === null
    ? C.card.none
    : C.card.lastSolved({ ago: relativeTime(crew.lastSolvedAt, now) });
}

export function CrewCard({
  crew,
  you,
  now,
  onOpen,
}: {
  crew: Crew;
  you: string;
  now: Date;
  onOpen: (crewId: string) => void;
}) {
  const name = crewName(crew, you);
  const on = onTable(crew);
  return (
    <button
      type="button"
      data-testid="crew-card"
      onClick={() => onOpen(crew.crewId)}
      className="crew-card"
    >
      <CrewTable
        chairs={crewChairs(crew.people, you, on === null ? null : on.here)}
        you={you}
        middle={
          on !== null && (
            <Silhouette mask={on.mask} className="crew-card-puzzle" />
          )
        }
      />
      <span className="min-w-0">
        <span className="line-clamp-3 text-ui font-semibold text-text">
          {name}
        </span>
        <span
          data-line
          className="block text-caption text-balance break-words text-text-muted"
        >
          {crewLine(crew, now)}
        </span>
      </span>
    </button>
  );
}

export function CrewCards({
  desk,
  max,
  strip = false,
  empty,
  onOpen,
}: {
  desk: CrewsDesk;
  max: number;
  /** What an account in no crew is told: with a way to put it away, or not at all once it has been. */
  empty?: { readonly closed: boolean; readonly close: () => void };
  /** On a phone the crews stand in one row that scrolls, so the rooms under them stay in reach. */
  strip?: boolean;
  onOpen: (crewId: string) => void;
}) {
  const now = useRoomClock();
  const [remembered] = useState(() =>
    readSkeletonCount("crews", { fallback: 1, cap: CREWS_SHOWN }),
  );
  const { crews } = desk;
  useEffect(() => {
    if (crews.phase === "ready") writeSkeletonCount("crews", crews.data.length);
  }, [crews]);

  if (crews.phase === "error")
    return (
      <div className="flex flex-wrap items-center gap-3">
        <ErrorLine>{C.loadFailed}</ErrorLine>
        <Button variant="secondary" onClick={desk.reload}>
          {C.retry}
        </Button>
      </div>
    );
  if (crews.phase === "loading")
    return (
      <div
        role="status"
        aria-busy
        aria-label={C.loading}
        className="crew-cards"
        data-strip={strip || undefined}
      >
        {Array.from({ length: remembered }, (_, i) => (
          <div key={i} className="crew-card" aria-hidden>
            <CrewTable chairs={[]} you={null} />
            <div className="flex-1 text-ui">
              <SkeletonText bar="w-3/5" />
            </div>
          </div>
        ))}
      </div>
    );
  if (crews.data.length === 0)
    return empty?.closed === true ? null : (
      <div className="crew-card" data-empty>
        <CrewTable chairs={NOBODY_YET} you={null} />
        <p className="crew-words m-0 min-w-0 text-ui text-text-muted">
          {C.empty.body}
        </p>
        {empty !== undefined && (
          <Button
            variant="ghost"
            size="icon-lg"
            className="ml-auto self-start"
            aria-label={C.empty.close}
            onClick={empty.close}
          >
            <Cross2Icon />
          </Button>
        )}
      </div>
    );
  return (
    <div className="crew-cards" data-strip={strip || undefined}>
      {crews.data.slice(0, max).map((crew) => (
        <CrewCard
          key={crew.crewId}
          crew={crew}
          you={desk.you}
          now={now}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

/** A table nobody sits at yet: outlines, in colours that are no one's. */
const NOBODY_YET = [0, 1, 2, 5].map((slot) => ({
  id: String(slot),
  name: "",
  slot,
  state: "asked" as const,
}));

/** Make a crew of one and open its page, where its name and its link are. */
export function NewCrewButton({
  desk,
  at,
  onMade,
  onRefused,
}: {
  desk: CrewsDesk;
  at?: RefObject<HTMLButtonElement | null>;
  onMade: (crewId: string) => void;
  onRefused: (sentence: string | null) => void;
}) {
  const [making, setMaking] = useState(false);
  async function make(): Promise<void> {
    setMaking(true);
    onRefused(null);
    const answer = await desk.api.make();
    setMaking(false);
    if (!answer.ok) return onRefused(sayWhyNot(answer));
    desk.reload();
    onMade(answer.value.crewId);
  }
  return (
    <Button
      ref={at}
      variant="secondary"
      disabled={making}
      onClick={() => void make()}
    >
      <PlusIcon />
      {C.new}
    </Button>
  );
}

export function HomeCrews({
  desk,
  onOpen,
  onAll,
}: {
  desk: CrewsDesk;
  onOpen: (crewId: string) => void;
  onAll: () => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  const [closed, setClosed] = useState(() => emptyClosed(desk.you));
  const newCrew = useRef<HTMLButtonElement>(null);
  const more =
    desk.crews.phase === "ready" && desk.crews.data.length > CREWS_SHOWN;
  return (
    <section className="space-y-2" aria-labelledby="home-crews">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="home-crews" className="text-body font-semibold">
          {C.title}
        </h2>
        <NewCrewButton
          desk={desk}
          at={newCrew}
          onMade={onOpen}
          onRefused={setRefused}
        />
      </div>
      {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
      <CrewCards
        desk={desk}
        max={CREWS_SHOWN}
        strip
        empty={{
          closed,
          close: () => {
            closeEmpty(desk.you);
            setClosed(true);
            // The button that was pressed has gone. What is left of the card is this one.
            newCrew.current?.focus();
          },
        }}
        onOpen={onOpen}
      />
      {more && (
        <Button variant="quietLink" onClick={onAll}>
          {C.all}
        </Button>
      )}
    </section>
  );
}

/** `/crews`: every crew the reader is in. */
export function CrewsScreen({
  desk,
  onOpen,
}: {
  desk: CrewsDesk;
  onOpen: (crewId: string) => void;
}) {
  const [refused, setRefused] = useState<string | null>(null);
  return (
    <PageFrame>
      <PanelShell
        title={C.title}
        action={
          <NewCrewButton desk={desk} onMade={onOpen} onRefused={setRefused} />
        }
      >
        <div className="flex flex-col gap-3 px-4 pt-4">
          {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
          <CrewCards desk={desk} max={Infinity} onOpen={onOpen} />
        </div>
      </PanelShell>
    </PageFrame>
  );
}
