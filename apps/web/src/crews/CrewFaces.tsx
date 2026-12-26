// Some of a crew's people in a row, each in their colour in that crew: who solved a puzzle, who is in a
// room. Everyone is round but the reader, who is a crossword square, as in a room's bar (roomFaces.tsx).
import { initialOf } from "@crossy/protocol";
import type { CSSProperties } from "react";
import type { CrewPerson } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { useTheme } from "../ui/useTheme";
import { crewPaint } from "./CrewTable";
import { calledAtTable } from "./words";

export function CrewFace({
  person,
  name,
  you,
  size = "sm",
}: {
  person: CrewPerson;
  name: string;
  you: string | null;
  size?: "sm" | "lg";
}) {
  const dark = useTheme().theme === "dark";
  const self = person.userId === you;
  return (
    <span
      aria-hidden
      className="crew-face crew-row-face"
      data-size={size}
      data-self={self || undefined}
      data-asked={person.asked || undefined}
      style={crewPaint(person.slot, dark) as CSSProperties}
    >
      <span>{initialOf(name)}</span>
      {person.avatarUrl !== null && !self && !person.asked && (
        <span className="crew-face-photo">
          <Avatar className="size-full">
            <AvatarImage src={person.avatarUrl} alt="" />
          </Avatar>
        </span>
      )}
    </span>
  );
}

export function CrewFaces({
  ids,
  people,
  you,
  label,
  others = 0,
  max = 5,
}: {
  ids: readonly string[];
  people: readonly CrewPerson[];
  you: string | null;
  label: string;
  /** How many more there were who are not in the crew, and are not named. */
  others?: number;
  max?: number;
}) {
  const called = calledAtTable(people);
  const here = people.filter((person) => ids.includes(person.userId));
  const left = here.length - Math.min(here.length, max) + others;
  if (here.length === 0 && left === 0) return null;
  return (
    <span className="crew-faces" role="img" aria-label={label}>
      {here.slice(0, max).map((person) => (
        <CrewFace
          key={person.userId}
          // Whoever was there, was there: being asked into the crew since does not change it.
          person={{ ...person, asked: false }}
          name={called.get(person.userId) ?? Copy.common.someone}
          you={you}
        />
      ))}
      {left > 0 && <span className="crew-faces-more">+{left}</span>}
    </span>
  );
}
