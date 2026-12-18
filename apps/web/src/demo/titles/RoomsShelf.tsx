// Prototype only (`?demo=titles`). The Rooms screen's recently solved cards with the room title
// (ENDGAME.md section 5.9: the room title, never a personal one). The card is Home.tsx's recent
// card, its markup and classes as they ship; only the room title is new, set by each direction's
// grammar. A room that earned no room title keeps today's card.
//
//   curtain   the room title under the room's name, in the display face: the film's title
//   cards     the room title in the card's gold foot, captioning it, beside Watch replay
//   bow       the room title over the faces of everyone who was there
import { PlayIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import { Face } from "../../ui/roomFaces";
import { identityColor } from "../../ui/identityRoster";
import { Silhouette } from "../../ui/Silhouette";
import { useTheme } from "../../ui/useTheme";
import { roomMoment } from "./credits";
import type { Direction } from "./credits";
import { titlesRooms } from "./rooms";
import type { TitlesRoom } from "./rooms";
import { sayTitle } from "./say";
import "./titles.css";

const RECENT =
  "flex min-h-36 w-68 shrink-0 snap-start flex-col justify-between gap-2 rounded-3 border border-gold-6 bg-panel-feature p-3 text-left hover:border-gold-8 md:w-auto md:min-w-0";
const STRIP =
  "flex snap-x gap-3 overflow-x-auto md:grid md:grid-cols-2 lg:grid-cols-3";
/** Rooms that earned a room title first, so the shelf shows the new line where it lands. */
const ORDER = [
  "thursday-four",
  "barely-played",
  "mini-three",
  "five-quick",
  "two-of-us",
  "solo-daily",
];
/** How long ago each was solved, for the card's time line. */
const AGO = ["12m ago", "2h ago", "Yesterday", "2d ago", "3d ago", "5d ago"];

const maskOf = (room: TitlesRoom): string[] => {
  const { cols, rows, blocks } = room.puzzle;
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) =>
      blocks.has(r * cols + c) ? "#" : ".",
    ).join(""),
  );
};

export function RoomsShelf({ direction }: { direction: Direction }) {
  const rooms = [...titlesRooms()].sort(
    (a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key),
  );
  return (
    <div className="h-dvh overflow-auto bg-background p-4">
      <div className="mx-auto flex max-w-5xl flex-col gap-2 rounded-3 border border-border bg-panel p-4 shadow-sm">
        <h2 className="text-body font-semibold">{Copy.rooms.section.recent}</h2>
        <div className={STRIP}>
          {rooms.map((room, i) => (
            <RoomTitleCard
              key={room.key}
              room={room}
              direction={direction}
              ago={AGO[i] ?? ""}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function RoomTitleCard({
  room,
  direction,
  ago,
}: {
  room: TitlesRoom;
  direction: Direction;
  ago: string;
}) {
  const dark = useTheme().theme === "dark";
  const moment = roomMoment(room.titles);
  const title = moment === null ? null : sayTitle(moment.name);
  const faces = (
    <span className="flex shrink-0 items-center -space-x-1">
      {room.members.slice(0, 4).map((m) => (
        <Face key={m.userId} member={m} isDark={dark} ring />
      ))}
      {room.members.length > 4 && (
        <span className="pl-2 text-caption">+{room.members.length - 4}</span>
      )}
    </span>
  );
  return (
    <button type="button" className={RECENT}>
      <span className="flex items-center gap-3">
        <span className="flex w-16 shrink-0 flex-col gap-1">
          <Silhouette mask={maskOf(room)} className="size-16" />
          <span className="flex h-0.75 overflow-hidden rounded-full">
            {room.members.map((m) => (
              <span
                key={m.userId}
                className="flex-1"
                style={{ background: identityColor(m.color, dark) }}
              />
            ))}
          </span>
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="block truncate text-ui font-semibold">
            {room.name}
          </span>
          {direction === "curtain" && title !== null && (
            <span className="tvp-room-title">{title}</span>
          )}
          <span className="text-caption text-text-muted">
            {Copy.rooms.card.finished({ time: ago })}
          </span>
          {direction === "bow" && title !== null && (
            <span className="tvp-room-title tvp-room-title-small">{title}</span>
          )}
          {faces}
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 border-t border-dashed border-gold-6 pt-2">
        {direction === "cards" && title !== null ? (
          <span className="tvp-room-caption min-w-0 truncate">{title}</span>
        ) : (
          <span />
        )}
        <span className="inline-flex shrink-0 items-center gap-1 rounded-2 border border-border bg-panel px-2 py-1 text-caption font-medium">
          <PlayIcon />
          {Copy.rooms.card.replay}
        </span>
      </span>
    </button>
  );
}
