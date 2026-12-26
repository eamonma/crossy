// A crew, drawn: a round table seen from above with a shell chair for each person, in the colour that
// person has in this crew. The reader sits at the foot of their own view (`tableSeats`). A chair says
// where its person stands: pulled up to the table, standing back from it, an outline for someone asked
// who has not come in, and gold for the one kept for you. crews.css draws and moves all of it.
import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { tableSeats, initialOf } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { IDENTITY_ROSTER } from "../ui/identityRoster";
import { initialInk } from "../ui/initialInk";
import { useTheme } from "../ui/useTheme";
import { nameAt, shapeFor } from "./tableLayout";
import type { ChairStands } from "./tableLayout";

export type ChairState =
  /** Pulled up: they have the room open, or there is no room to be in. */
  | "up"
  /** Pushed back: in the crew, and not in the room. */
  | "back"
  /** An outline: asked, and not in the crew. */
  | "asked"
  /** Gold, and pulled out for you. */
  | "yours";

export interface Chair {
  readonly id: string;
  /** What they are called at the table. */
  readonly name: string;
  /** The letter in their chair, where `name` is not a name: the reader is "You". */
  readonly initial?: string;
  readonly avatarUrl?: string | null;
  /** Their colour in this crew, 0 to 11. */
  readonly slot: number;
  readonly state: ChairState;
  /** A second, quieter line under the name. */
  readonly note?: string | undefined;
}

const STANDS: Record<ChairState, ChairStands> = {
  up: "up",
  back: "back",
  asked: "back",
  yours: "far",
};

/** The colour a person has in a crew, on this ground. */
export function crewColor(slot: number, dark: boolean): string {
  const { light, dark: night } =
    IDENTITY_ROSTER[slot % IDENTITY_ROSTER.length]!;
  return dark ? night : light;
}

/** What a chair or a face is painted with: the person's colour, and the ink of an initial on it. */
export function crewPaint(slot: number, dark: boolean) {
  const color = crewColor(slot, dark);
  return { "--person": color, "--person-ink": initialInk(color, dark) };
}

export function CrewTable({
  chairs,
  you,
  size = "small",
  names = false,
  middle,
  label,
  chairDetails,
  toggle,
  className,
}: {
  chairs: readonly Chair[];
  you: string | null;
  /** `small` is a mark for a card: bigger chairs, no faces. `full` has room for faces and names. */
  size?: "small" | "full";
  names?: boolean;
  /** What lies on the table. */
  middle?: ReactNode;
  /** What the picture is called. Without one it is decoration, and the words beside it say it all. */
  label?: string;
  /** What a press on a chair opens beside it. Only a table with a label has chairs to press. */
  chairDetails?: ((id: string, close: () => void) => ReactNode) | undefined;
  /** Chairs that a press takes away and brings back. */
  toggle?: {
    readonly can: (id: string) => boolean;
    readonly label: (id: string, name: string) => string;
    readonly onToggle: (id: string) => void;
  };
  className?: string;
}) {
  const dark = useTheme().theme === "dark";
  const [open, setOpen] = useState<string | null>(null);
  const shape = shapeFor(chairs.length);
  const byId = new Map(chairs.map((chair) => [chair.id, chair]));
  const seats = tableSeats([...byId.keys()], you).flatMap(
    ({ userId, angle }) => {
      const chair = byId.get(userId);
      return chair === undefined ? [] : [{ chair, angle }];
    },
  );
  return (
    <div
      className={
        className === undefined ? "crew-table" : `crew-table ${className}`
      }
      data-size={size}
      data-many={chairs.length > 7 || undefined}
      {...(label === undefined
        ? { "aria-hidden": true }
        : { role: "group", "aria-label": label })}
    >
      <div className="crew-seats">
        {seats.map(({ chair, angle }) => (
          <div
            key={chair.id}
            className="crew-seat"
            data-chair={chair.state}
            style={
              {
                "--turn": `${angle.toFixed(2)}deg`,
                ...crewPaint(chair.slot, dark),
              } as CSSProperties
            }
          >
            <ShellChair />
            {size === "full" &&
              (chair.state === "up" || chair.state === "back") && (
                <ChairFace
                  initial={chair.initial ?? initialOf(chair.name)}
                  avatarUrl={chair.avatarUrl}
                />
              )}
            {toggle?.can(chair.id) === true && (
              <button
                type="button"
                className="crew-chair-press"
                aria-label={toggle.label(chair.id, chair.name)}
                onClick={() => toggle.onToggle(chair.id)}
              />
            )}
            {chairDetails !== undefined && (
              <Popover
                open={open === chair.id}
                onOpenChange={(next) => setOpen(next ? chair.id : null)}
              >
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="crew-chair-press"
                    aria-label={Copy.crews.person.show({ name: chair.name })}
                  />
                </PopoverTrigger>
                <PopoverContent className="w-64" collisionPadding={12}>
                  {chairDetails(chair.id, () => setOpen(null))}
                </PopoverContent>
              </Popover>
            )}
          </div>
        ))}
      </div>
      <div className="crew-top">{middle}</div>
      {names &&
        seats.map(({ chair, angle }) => {
          const { x, y, below, room, outward } = nameAt(
            angle,
            shape,
            STANDS[chair.state],
          );
          return (
            <div
              key={chair.id}
              className="crew-name"
              style={
                {
                  "--x": x.toFixed(4),
                  "--y": y.toFixed(4),
                  "--rises": below ? "0%" : "-100%",
                  "--room": room.toFixed(4),
                } as CSSProperties
              }
              data-outward={outward}
            >
              <span className="crew-name-who">{chair.name}</span>
              {chair.note !== undefined && (
                <span className="crew-name-note">{chair.note}</span>
              )}
            </div>
          );
        })}
    </div>
  );
}

/**
 * A shell chair from above, turned to face the table at its foot: the back and arms, and the seat inside
 * them, open at the front. Its middle is the middle of the drawing (36, 36), and the back and arms go
 * round the seat as a circle round that middle, so a face there has the seat evenly round it.
 */
export function ShellChair() {
  return (
    <svg className="crew-chair" viewBox="0 0 72 72" aria-hidden>
      <path
        className="crew-chair-shell"
        d="M5 38C4 16 15 5 36 5s32 11 31 33c-.4 9-2 17-6 23-2 3-5 5-9 5.6-3 .4-6 .4-16 .4s-13 0-16-.4c-4-.6-7-2.6-9-5.6-4-6-5.6-14-6-23z"
      />
      <path
        className="crew-chair-seat"
        d="M13 36a23 23 0 0 1 46 0v25q0 6-6 6H19q-6 0-6-6z"
      />
    </svg>
  );
}

export function ChairFace({
  initial,
  avatarUrl,
}: {
  initial: string;
  avatarUrl?: string | null | undefined;
}) {
  return (
    <span className="crew-face crew-chair-face" aria-hidden>
      <span>{initial}</span>
      {avatarUrl && (
        <span className="crew-face-photo">
          <Avatar className="size-full">
            <AvatarImage src={avatarUrl} alt="" />
          </Avatar>
        </span>
      )}
    </span>
  );
}
