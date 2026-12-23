// A crew's mark at the size of an icon: its table, and a dot for each person in their colour. The
// reader is at the foot, as at the table itself.
import { tableSeats } from "@crossy/protocol";
import type { CrewPerson } from "@crossy/protocol";
import { useTheme } from "../ui/useTheme";
import { crewColor } from "./CrewTable";

export function CrewGlyph({
  people,
  you,
}: {
  people: readonly Pick<CrewPerson, "userId" | "slot">[];
  you: string | null;
}) {
  const dark = useTheme().theme === "dark";
  const slots = new Map(people.map((person) => [person.userId, person.slot]));
  return (
    <svg className="crew-glyph" viewBox="0 0 20 20" aria-hidden>
      <circle className="crew-glyph-top" cx="10" cy="10" r="4.4" />
      {tableSeats([...slots.keys()], you).flatMap(({ userId, angle }) => {
        const slot = slots.get(userId);
        if (slot === undefined) return [];
        const turn = (angle * Math.PI) / 180;
        return (
          <circle
            key={userId}
            cx={(10 + Math.sin(turn) * 7.6).toFixed(2)}
            cy={(10 - Math.cos(turn) * 7.6).toFixed(2)}
            r={people.length > 7 ? 1.5 : 2.1}
            fill={crewColor(slot, dark)}
          />
        );
      })}
    </svg>
  );
}
