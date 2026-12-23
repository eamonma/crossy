// A crew, drawn: a round table seen from above with a shell chair for each person, in the colour that
// person has in this crew. The reader sits at the foot of their own view (`tableSeats`). A chair says
// where its person stands: pulled up to the table, standing back from it, an outline for someone asked
// who has not come in, and gold for the one kept for you. crews.css draws and moves all of it.
import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { tableSeats } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { IDENTITY_ROSTER } from "../ui/identityRoster";
import { useTheme } from "../ui/useTheme";
import { nameBeside, nameStacked, shapeFor } from "./tableLayout";
import type { ChairStands, NamePlace } from "./tableLayout";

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
  chairDetails?: (id: string, close: () => void) => ReactNode;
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
                "--person": crewColor(chair.slot, dark),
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
        seats.map(({ chair, angle }) => (
          <div
            key={chair.id}
            className="crew-name"
            style={
              {
                ...placed(
                  "--beside",
                  nameBeside(angle, shape, STANDS[chair.state]),
                ),
                ...placed(
                  "--stacked",
                  nameStacked(angle, shape, STANDS[chair.state]),
                ),
              } as CSSProperties
            }
            data-beside={nameBeside(angle, shape, STANDS[chair.state]).holds}
          >
            <span className="crew-name-who">{chair.name}</span>
            {chair.note !== undefined && (
              <span className="crew-name-note">{chair.note}</span>
            )}
          </div>
        ))}
    </div>
  );
}

const HOLDS: Record<NamePlace["holds"], string> = {
  start: "0%",
  middle: "-50%",
  end: "-100%",
};

/** One of the two places a name can stand, as the properties crews.css reads. */
function placed(name: string, place: NamePlace): Record<string, string> {
  return {
    [`${name}-x`]: place.x.toFixed(4),
    [`${name}-y`]: place.y.toFixed(4),
    [`${name}-holds-x`]: HOLDS[place.holds],
    [`${name}-holds-y`]:
      place.holds === "middle" ? (place.below ? "0%" : "-100%") : "-50%",
  };
}

/** A shell chair from above: the back and arms, and the seat inside them. */
function ShellChair() {
  return (
    <svg className="crew-chair" viewBox="0 0 72 72" aria-hidden>
      <path
        className="crew-chair-shell"
        d="M7 42C2 15 16 3 36 3s34 12 29 39c-2 15-12 22-29 22S9 57 7 42z"
      />
      <path
        className="crew-chair-seat"
        d="M16 42c-3-19 6-28 20-28s23 9 20 28c-1 10-8 14-20 14s-19-4-20-14z"
      />
    </svg>
  );
}

function ChairFace({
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
        <Avatar className="absolute inset-0 size-full">
          <AvatarImage src={avatarUrl} alt="" />
        </Avatar>
      )}
    </span>
  );
}

export const initialOf = (name: string): string =>
  [...name.trim()][0]?.toUpperCase() ?? "";
