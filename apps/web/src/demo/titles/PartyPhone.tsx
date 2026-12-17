// Prototype only (`?demo=titles`). A member's phone while the party TV plays the finale. The page
// goes quiet as it does while a TV plays the replay (ENDGAME-SURFACE.md 2.8 rule 17): the board, the
// one-line strip under it and the band; the log steps away. The TV stages, the phones glance:
//
//   curtain   the strip says the credit rolling on the TV, in one line
//   cards     the strip says the card landing, and the board outlines its squares, as the TV does
//   bow       quiet until your own bow: then your phone lights in your colour with your title and
//             your squares; at anyone else's, the strip says who is taking a bow
import type { CSSProperties } from "react";
import { identityColor } from "../../ui/identityRoster";
import { useTheme } from "../../ui/useTheme";
import type { Direction } from "./credits";
import { LogEnd } from "./LogEnd";
import type { TitlesRoom } from "./rooms";
import { PROTO } from "./said";
import { planFor } from "./TvFinale";

/** Prototype strings: the band's first line while the TV plays the finale. */
const ON_TV: Record<Direction, string> = {
  curtain: "The credits are on the TV",
  cards: "The place cards are on the TV",
  bow: "Everyone takes a bow on the TV",
};

export function PartyPhone({
  room,
  direction,
  selfId,
  card,
}: {
  room: TitlesRoom;
  direction: Direction;
  reduced: boolean;
  selfId: string;
  /** The TV's card; null for the first that names this member. */
  card: number | null;
}) {
  const dark = useTheme().theme === "dark";
  const plan = planFor(room, direction);
  const k =
    card ??
    Math.max(
      0,
      plan.cards.findIndex(
        (c) => c.kind !== "together" && c.userIds.includes(selfId),
      ),
    );
  const c = plan.cards[k];
  const s = plan.said[k];
  const colorOf = (u: string | undefined): string =>
    identityColor(room.members.find((m) => m.userId === u)?.color ?? "", dark);
  const nameOf = (u: string): string =>
    room.members.find((m) => m.userId === u)?.name ?? u;
  const mine =
    c !== undefined && c.kind !== "together" && c.userIds.includes(selfId);
  const whoLine =
    c === undefined ? null : (
      <span className="tvp-glance-who">
        {c.userIds.slice(0, 3).map((u) => (
          <span key={u} className="eg-dot" style={{ background: colorOf(u) }} />
        ))}
        <span>{c.userIds.map(nameOf).join(", ")}</span>
      </span>
    );

  let glance = null;
  let lit = null;
  if (c !== undefined && s !== undefined) {
    if (direction === "bow" && mine) {
      glance = (
        <div
          className="tvp-glance tvp-glance-mine"
          style={{ "--who": colorOf(selfId) } as CSSProperties}
        >
          <span className="eg-caps tvp-glance-lead">{PROTO.yourBow}</span>
          <span className="tvp-glance-name">{s.name}</span>
          {s.detail !== null && (
            <span className="tvp-glance-detail">{s.detail}</span>
          )}
        </div>
      );
      lit = {
        cells:
          c.kind === "shared"
            ? c.cells
            : [...room.writers]
                .filter(([, u]) => u === selfId)
                .map(([cell]) => cell),
        userId: selfId,
        outline: false,
      };
    } else if (direction === "bow") {
      glance = (
        <div className="tvp-glance">
          <span className="eg-caps tvp-glance-lead">{PROTO.bowing}</span>
          {whoLine}
        </div>
      );
    } else {
      glance = (
        <div className="tvp-glance">
          {c.kind === "room" || c.kind === "company" ? (
            <span className="tvp-glance-line">{s.name ?? s.lead}</span>
          ) : (
            <span className="tvp-glance-line">
              {whoLine}
              {s.name !== null && (
                <span className="tvp-glance-title">{s.name}</span>
              )}
            </span>
          )}
        </div>
      );
      if (direction === "cards" && c.cells.length > 0 && c.kind !== "room")
        lit = { cells: c.cells, userId: c.userIds[0] ?? null, outline: true };
    }
  }

  const head = (
    <div className="remote-band flex shrink-0 flex-col gap-0.5 border-b border-dashed border-border-dashed bg-panel px-4 py-2">
      <p className="m-0 flex min-w-0 items-center gap-2 text-ui font-semibold text-text">
        <span
          aria-hidden
          data-mode="following"
          className="remote-lamp size-2 shrink-0 rounded-full"
        />
        <span className="truncate">{ON_TV[direction]}</span>
      </p>
    </div>
  );

  return (
    <LogEnd
      room={room}
      direction={direction}
      chosen={-1}
      party={{ selfId, card: k, glance, head, lit }}
    />
  );
}
