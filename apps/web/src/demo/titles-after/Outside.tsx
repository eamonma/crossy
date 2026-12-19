// Prototype, throwaway. Direction: Outside the room. Axis: before the room is opened. The titles
// travel with the room: the Rooms screen's recently solved card leads with the room's rarest title
// and runs the rest under it, and the share card's film credits carry each person's title in place
// of the old ladder's. Opening a card opens the room as it is today.
import { Copy } from "@crossy/copy/web";
import { completionCardSvg } from "@crossy/share-card";
import type { ShareCardData } from "@crossy/share-card";
import { PlayIcon } from "@radix-ui/react-icons";
import { useMemo } from "react";
import { sayTitles } from "../../endgame/titles/reader";
import type { SaidTitle } from "../../endgame/titles/reader";
import { CARD_WORDS } from "../../share/shareCardData";
import { identityColor } from "../../ui/identityRoster";
import { Face } from "../../ui/roomFaces";
import { Silhouette } from "../../ui/Silhouette";
import { protoRooms } from "./rooms";
import { listOf } from "./shared";
import type { ProtoRoom } from "./rooms";

const AGES = ["12m", "3h", "yesterday", "2d"];

function maskOf(room: ProtoRoom): string[] {
  const { cols, rows, blocks } = room.fixture.puzzle;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) =>
      blocks.has(r * cols + c) ? "#" : ".",
    ).join(""),
  );
}

export function Outside({
  current,
  dark,
  onOpen,
}: {
  current: string;
  dark: boolean;
  onOpen: (key: string) => void;
}) {
  const rooms = protoRooms();
  const here = rooms.find((r) => r.key === current) ?? rooms[0]!;
  return (
    <div className="ta-outside">
      <section className="ta-out-section">
        <h2 className="text-body font-semibold">{Copy.rooms.section.recent}</h2>
        <div className="ta-out-strip">
          {[here, ...rooms.filter((r) => r !== here)].map((r) => (
            <RecentCard
              key={r.key}
              room={r}
              age={AGES[rooms.indexOf(r)] ?? "2d"}
              dark={dark}
              onOpen={() => onOpen(r.key)}
            />
          ))}
        </div>
      </section>
      <section className="ta-out-section">
        <h2 className="text-body font-semibold">Share card</h2>
        <p className="ta-out-note">
          {here.fixture.name}: the card a member exports. The link preview stays
          as it is.
        </p>
        <ShareCard room={here} dark={dark} />
      </section>
    </div>
  );
}

function RecentCard({
  room,
  age,
  dark,
  onOpen,
}: {
  room: ProtoRoom;
  age: string;
  dark: boolean;
  onOpen: () => void;
}) {
  const titles = useMemo(() => sayTitles(room.titles), [room.titles]);
  const members = room.fixture.members;
  const nameOf = (id: string) =>
    members.find((m) => m.userId === id)?.name ?? Copy.analysis.unknownSolver;
  const colorOf = (id: string) =>
    identityColor(members.find((m) => m.userId === id)?.color ?? "", dark);
  // The reveal plays the rarest last: the card leads with it.
  const lead = titles.at(-1);
  const rest = titles.slice(0, -1).reverse();
  const time = Copy.rooms.card.finished({
    time: age === "yesterday" ? age : Copy.rooms.card.ago({ time: age }),
  });
  return (
    <button
      type="button"
      className="ta-recent"
      onClick={onOpen}
      aria-label={[
        room.fixture.name,
        time,
        ...titles.map((t) => `${t.name}, ${who(t, nameOf) || "the room"}`),
        Copy.rooms.card.replay,
      ].join(", ")}
    >
      <span className="flex items-center gap-3">
        <span className="flex w-12 shrink-0 flex-col gap-1">
          <Silhouette mask={maskOf(room)} className="size-12" />
          <span className="flex h-0.75 overflow-hidden rounded-full">
            {members.map((m) => (
              <span
                key={m.userId}
                className="flex-1"
                style={{ background: identityColor(m.color, dark) }}
              />
            ))}
          </span>
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="block truncate text-ui font-semibold">
            {room.fixture.name}
          </span>
          <span className="text-caption text-text-muted">{time}</span>
          <span className="flex items-center -space-x-1 pt-0.5">
            {members.slice(0, 4).map((m) => (
              <Face
                key={m.userId}
                member={{ ...m, connected: true }}
                isDark={dark}
                ring
              />
            ))}
            {members.length > 4 && (
              <span className="pl-2 text-caption">+{members.length - 4}</span>
            )}
          </span>
        </span>
      </span>
      {lead && (
        <span className="ta-recent-titles">
          <span className="ta-recent-lead">
            <span className="ta-recent-leadname">{lead.name}</span>
            <Who
              t={lead}
              nameOf={nameOf}
              colorOf={colorOf}
              members={members.map((m) => m.userId)}
            />
          </span>
          {rest.length > 0 && (
            <span className="ta-recent-rest">
              {rest.map((t, i) => (
                <span key={i} className="ta-recent-restitem">
                  {t.name}
                </span>
              ))}
            </span>
          )}
        </span>
      )}
      <span className="ta-recent-foot">
        <span className="inline-flex items-center gap-1 rounded-2 border border-border bg-panel px-2 py-1 text-caption font-medium">
          <PlayIcon />
          {Copy.rooms.card.replay}
        </span>
      </span>
    </button>
  );
}

const who = (t: SaidTitle, nameOf: (id: string) => string): string =>
  listOf(t.userIds.map(nameOf));

function Who({
  t,
  nameOf,
  colorOf,
  members,
}: {
  t: SaidTitle;
  nameOf: (id: string) => string;
  colorOf: (id: string) => string;
  members: readonly string[];
}) {
  const ids = t.userIds.length > 0 ? t.userIds : members;
  return (
    <span className="ta-recent-who">
      {ids.map((id) => (
        <i key={id} style={{ background: colorOf(id) }} />
      ))}
      {t.userIds.length > 0 && (
        <span className="ta-recent-whonames">{who(t, nameOf)}</span>
      )}
    </span>
  );
}

/** The portrait share card, its film credits carrying each person's first title. */
function ShareCard({ room, dark }: { room: ProtoRoom; dark: boolean }) {
  const svg = useMemo(() => {
    const f = room.fixture;
    const titles = sayTitles(room.titles);
    const index = new Map(f.members.map((m, i) => [m.userId, i]));
    const ownersByCell: Record<number, number> = {};
    for (const ev of f.keystrokes.events)
      if (ev.first) {
        const i = index.get(ev.userId);
        if (i !== undefined) ownersByCell[ev.cell] = i;
      }
    // Each person's rarest: the reveal plays the rarest last.
    const titleOf = (id: string) =>
      titles.findLast((t) => t.userIds.includes(id));
    // Titled people first, in the order the reveal played them, then everyone else.
    const order = [
      ...[...titles].reverse().flatMap((t) => t.userIds),
      ...f.members.map((m) => m.userId),
    ].filter((id, i, all) => all.indexOf(id) === i);
    const remap = new Map(order.map((id, i) => [index.get(id)!, i]));
    const data: ShareCardData = {
      rows: f.puzzle.rows,
      cols: f.puzzle.cols,
      blocks: [...f.puzzle.blocks],
      ownersByCell: Object.fromEntries(
        Object.entries(ownersByCell).map(([c, i]) => [c, remap.get(i)!]),
      ),
      solvers: order.map((id) => {
        const m = f.members.find((x) => x.userId === id)!;
        const t = titleOf(id);
        return {
          name: m.name,
          colorLight: identityColor(m.color, false),
          colorDark: identityColor(m.color, true),
          ...(t && { title: { label: t.name, detail: t.line } }),
        };
      }),
      stats: {
        activeSeconds: Math.round(f.keystrokes.durationSeconds),
        sittingCount: 1,
        solverCount: f.members.length,
        squareCount: Object.keys(ownersByCell).length,
      },
      puzzle: { title: f.name, author: null },
      solvedOn: "Dec 19, 2026",
      words: CARD_WORDS,
    };
    return completionCardSvg(data, {
      ground: dark ? "dark" : "light",
      variant: "portrait",
    }).svg;
  }, [room, dark]);
  return (
    <div
      className="ta-sharecard"
      role="img"
      aria-label={`Share card for ${room.fixture.name}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
