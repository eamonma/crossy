// Everyone round the board, while it is stepped back. Each person is a seat seen from above in their colour
// with their face in it, turned to the board; somebody away has moved back from it, somebody watching has an
// outline, and so has somebody of the crew who has not come, with no face in it until they do. Where each of them is on the page is the camera's (camera.ts). This says who is here, what
// a press does, and the line under the board.
import { Fragment, useEffect, useLayoutEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import { ShellChair } from "../crews/CrewTable";
import { PersonAvatar } from "../ui/PersonAvatar";
import { identityColor, slotForWireColor } from "../ui/identityRoster";
import type { StackMember } from "../ui/primitives";
import { SelfSquare } from "../ui/roomFaces";
import { useTheme } from "../ui/useTheme";
import { Button } from "@/components/ui/button";
import type { Placed } from "./camera";
import { colourName, colourTitle } from "./colour";
import type { Measured } from "./measure";
import {
  coloursAround,
  edgeOf,
  edgesFor,
  namedAtSides,
  placesFor,
} from "./places";
import type { Box } from "./places";
import type { YourColour } from "./useYourColour";

/** How far out from the board's edge the middle of a place is, in places, and a free colour's in its own. */
const OUT = { here: 0.68, away: 0.8, free: 0.52 } as const;
/** How long the line takes to go (around.css). */
const LINE_OUT_MS = 140;

export interface Rest {
  /** How many squares the board is across. */
  readonly cols: number;
  readonly over: boolean;
  readonly goTo: {
    readonly targets: ReadonlySet<string>;
    readonly run: (userId: string) => void;
  };
  /** The host's, and nobody else's. */
  readonly remove: ((who: StackMember) => void) | null;
  /** For somebody watching who can come in. */
  readonly join: { readonly run: () => void; readonly busy: boolean } | null;
}

const boxStyle = ({ x, y, w, h }: Box): CSSProperties => ({
  left: x,
  top: y,
  width: w,
  height: h,
});

export function RoundTheBoard({
  open,
  people,
  toCome,
  selfId,
  place,
  picked,
  coloursOut,
  squares,
  colour,
  line,
  rest,
  onLayer,
  onEl,
  onStand,
  onPick,
  onBack,
}: {
  open: boolean;
  /** The reader first, and the rest following round. */
  people: readonly StackMember[];
  /** The ones among them who have not come. */
  toCome: ReadonlySet<string>;
  selfId: string | null;
  place: Measured;
  picked: string | null;
  /** The free colours stand round the board, or are on their way there or back. */
  coloursOut: boolean;
  squares: number;
  colour: YourColour;
  line: boolean;
  rest: Rest;
  onLayer: (el: HTMLElement | null) => void;
  onEl: (key: string, el: HTMLElement | null) => void;
  onStand: (at: readonly Omit<Placed, "el">[]) => void;
  onPick: (who: string | null) => void;
  onBack: () => void;
}) {
  const dark = useTheme().theme === "dark";
  const { back } = place;
  const walks = placesFor(people.map((p) => p.userId));
  const yours = open && picked !== null && picked === selfId;
  const free = coloursOut ? colour.free : [];
  const spots = coloursAround(free.length, [...walks.values()], back);
  const outOf = (p: StackMember): number =>
    p.connected || toCome.has(p.userId) ? OUT.here : OUT.away;

  useLayoutEffect(() => {
    onStand([
      ...people.map((p) => ({
        key: p.userId,
        walk: walks.get(p.userId)!,
        out: outOf(p) * back.place,
      })),
      ...spots.map(({ walk, after, side }, i) => ({
        key: `free ${i}`,
        walk,
        out: OUT.free * back.free,
        colour: { size: back.free, after, side },
      })),
    ]);
  });

  // The line goes as it came. It stands with whoever it is of until it has gone.
  const [lined, setLined] = useState<string | null>(null);
  const lineOf = line ? picked : null;
  if (lineOf !== null && lineOf !== lined) setLined(lineOf);
  useEffect(() => {
    if (lineOf !== null || lined === null) return;
    const gone = setTimeout(() => setLined(null), LINE_OUT_MS);
    return () => clearTimeout(gone);
  }, [lineOf, lined]);

  // Under about 19 pixels a square the numbers are specks (around.css).
  const small = open && back.w / rest.cols < 19;
  useLayoutEffect(() => {
    if (!small) return;
    place.board.dataset.aroundSmall = "";
    return () => {
      delete place.board.dataset.aroundSmall;
    };
  }, [small, place.board]);

  const edges = edgesFor(people.length);
  const named = namedAtSides(people.length, back);
  /** The room a name has with its middle under its place, and how long it can be at all: at the sides a
   * longer one keeps to the board's edge and runs outward (around.css). */
  const nameRoom = (walk: number, out: number): CSSProperties => {
    const edge = edgeOf(walk);
    const beside = edges[edge]!;
    const long =
      edge % 2 === 1
        ? Math.min(back.place * 1.9, (place.room.w - back.w) / 2 - 8)
        : beside > 1
          ? back.w / beside - 6
          : Math.max(120, back.w * 0.6);
    return {
      width: edge % 2 === 1 ? Math.min(long, out * back.place * 2 - 6) : long,
      "--around-long": `${long}px`,
    } as CSSProperties;
  };
  const paint = (wire: string) =>
    ({ "--person": identityColor(wire, dark) }) as CSSProperties;

  return (
    <>
      <div
        ref={onLayer}
        className="around"
        role="group"
        aria-label={Copy.room.around.label}
        data-open={open || undefined}
        data-tight={back.tight || undefined}
        style={{ "--around-place": `${back.place}px` } as CSSProperties}
      >
        {open && (
          // A press beside the board, on nobody.
          <div
            className="around-floor"
            style={boxStyle(place.room)}
            onClick={onBack}
          />
        )}
        {people.map((p) => {
          const self = p.userId === selfId;
          const slot = slotForWireColor(p.color) ?? 0;
          const watching = p.role === "spectator";
          const isToCome = toCome.has(p.userId);
          const dim =
            picked !== null && picked !== p.userId && picked !== selfId;
          const walk = walks.get(p.userId)!;
          const name = self ? Copy.room.you : p.name;
          return (
            <Fragment key={p.userId}>
              <div
                ref={(el) => onEl(p.userId, el)}
                className="around-one"
                data-stands={
                  isToCome
                    ? "toCome"
                    : watching
                      ? "watching"
                      : p.connected
                        ? "here"
                        : "away"
                }
                data-dim={dim || undefined}
                style={paint(p.color)}
              >
                <button
                  type="button"
                  className="around-press"
                  aria-pressed={picked === p.userId}
                  aria-label={Copy.room.around.person({
                    here: isToCome ? "toCome" : p.connected ? "here" : "away",
                    name,
                    colour: colourName(slot),
                  })}
                  tabIndex={open ? 0 : -1}
                  onClick={() => onPick(p.userId)}
                >
                  <ShellChair />
                  <span className="around-face" aria-hidden>
                    <PersonAvatar
                      px={back.place * 0.56}
                      initial={p.initial}
                      avatarUrl={p.avatarUrl}
                      color={identityColor(p.color, dark)}
                      isDark={dark}
                    />
                  </span>
                </button>
                {(named || edgeOf(walk) % 2 === 0) && (
                  <span
                    className="around-name"
                    aria-hidden
                    style={nameRoom(walk, outOf(p))}
                  >
                    <b>{name}</b>
                    {!p.connected && !isToCome && !back.tight && (
                      <small>{Copy.room.around.away}</small>
                    )}
                  </span>
                )}
              </div>
              {(lineOf ?? lined) === p.userId && (
                <Line
                  key="line"
                  at={place.tray ?? place.room}
                  leaves={lineOf === null}
                  who={p}
                  toCome={isToCome}
                  self={self}
                  slot={slot}
                  squares={squares}
                  dark={dark}
                  colour={colour}
                  rest={rest}
                />
              )}
            </Fragment>
          );
        })}
        {free.map((slot, i) => (
          <div
            key={`free ${i}`}
            ref={(el) => onEl(`free ${i}`, el)}
            className="around-one"
            data-stands="free"
            data-leaves={!yours || undefined}
            style={
              {
                "--person": identityColor(`#${slotHex(slot)}`, dark),
                "--around-place": `${back.free}px`,
              } as CSSProperties
            }
          >
            <button
              type="button"
              className="around-press"
              aria-label={Copy.room.around.take({ colour: colourName(slot) })}
              title={colourTitle(slot)}
              tabIndex={yours ? 0 : -1}
              onClick={() => colour.take(slot)}
            >
              <ShellChair />
            </button>
          </div>
        ))}
        <p className="sr-only" aria-live="polite">
          {colour.heard}
        </p>
      </div>
      <div className="around-over">
        {/* For the keyboard and a screen reader. A pointer goes through it to the squares. */}
        {open && (
          <button
            type="button"
            className="around-board"
            aria-label={Copy.room.around.back}
            style={boxStyle({
              x: back.cx - back.w / 2,
              y: back.cy - back.h / 2,
              w: back.w,
              h: back.h,
            })}
            onClick={onBack}
          />
        )}
      </div>
    </>
  );
}

/** A wire value of a slot (`value % 12`), for a colour nobody wears yet. */
const slotHex = (slot: number): string => slot.toString(16).padStart(6, "0");

function Line({
  at,
  leaves,
  who,
  toCome,
  self,
  slot,
  squares,
  dark,
  colour,
  rest,
}: {
  at: Box;
  /** On its way out, and nothing to press any more. */
  leaves: boolean;
  who: StackMember;
  toCome: boolean;
  self: boolean;
  slot: number;
  squares: number;
  dark: boolean;
  colour: YourColour;
  rest: Rest;
}) {
  const watching = who.role === "spectator";
  const count = Copy.room.around.squares({ count: squares });
  const goes =
    !self && !toCome && !rest.over && rest.goTo.targets.has(who.userId);
  const facts = self
    ? [
        rest.over ? colourTitle(slot) : colour.says,
        ...(rest.over && squares > 0 ? [count] : []),
      ]
    : [
        ...(toCome
          ? [Copy.room.around.toCome]
          : who.connected
            ? []
            : [Copy.room.around.away]),
        ...(watching ? [Copy.room.roster.status.watching] : []),
        ...(who.role === "host" ? [Copy.room.roster.status.host] : []),
        colourTitle(slot),
        ...(squares > 0 ? [count] : []),
      ];
  return (
    <div
      className="around-line"
      data-leaves={leaves || undefined}
      inert={leaves}
      style={boxStyle(at)}
    >
      <div className="around-line-in">
        {self ? (
          <SelfSquare member={who} isDark={dark} size="lg" />
        ) : (
          <PersonAvatar
            aria-hidden
            px={32}
            initial={who.initial}
            avatarUrl={who.avatarUrl}
            color={identityColor(who.color, dark)}
            isDark={dark}
          />
        )}
        <span className="around-line-text" role="status">
          <b>
            {!self
              ? who.name
              : rest.over
                ? Copy.room.you
                : Copy.room.around.yourColour}
          </b>
          <small>
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </small>
        </span>
        {goes && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => rest.goTo.run(who.userId)}
          >
            {Copy.room.roster.goTo}
          </Button>
        )}
        {self && watching && rest.join !== null && !rest.over && (
          <Button size="sm" disabled={rest.join.busy} onClick={rest.join.run}>
            {rest.join.busy
              ? Copy.room.spectator.joining
              : Copy.room.spectator.joinIn}
          </Button>
        )}
        {!self && !toCome && rest.remove !== null && !rest.over && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => rest.remove?.(who)}
          >
            {Copy.room.roster.remove.action}
          </Button>
        )}
      </div>
    </div>
  );
}
