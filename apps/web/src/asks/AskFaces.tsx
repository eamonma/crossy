// The faces of whoever asked, as their avatar pucks show them: a short overlapping row, the latest in
// front, three at most and then a number (design/solve/ASKING.md A11, A12).
import { colorForUser, wireColorForSlot } from "@crossy/protocol";
import type { ClueAsk } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { PersonAvatar } from "../ui/PersonAvatar";
import { identityColor } from "../ui/identityRoster";
import type { StackMember } from "../ui/primitives";
import { useTheme } from "../ui/useTheme";
import { cn } from "@/lib/utils";
import { askable } from "./people";
import type { Askable } from "./people";
import "./asks.css";

export function AskFace({ person, px }: { person: Askable; px: number }) {
  const isDark = useTheme().theme === "dark";
  return (
    <PersonAvatar
      initial={person.initial}
      avatarUrl={person.avatarUrl}
      color={identityColor(person.color, isDark)}
      isDark={isDark}
      px={px}
    />
  );
}

/** Whoever asked, as the room has them now, or as they were when they asked. */
export function askers(
  asks: readonly ClueAsk[],
  members: readonly StackMember[] = [],
): readonly Askable[] {
  return asks.map(({ by }) => {
    const member = members.find((m) => m.userId === by.userId);
    return askable(
      member ?? {
        ...by,
        color:
          by.slot === null
            ? colorForUser(by.userId)
            : wireColorForSlot(by.userId, by.slot),
      },
    );
  });
}

const SHOWN = 3;

export function AskFaces({
  people,
  px,
  className,
}: {
  people: readonly Askable[];
  px: number;
  className?: string;
}) {
  const more = people.length - SHOWN;
  return (
    <span
      aria-hidden
      data-ask-mark
      className={cn("ask-faces", className)}
      style={{ ["--px" as string]: `${px}px` }}
    >
      {people.slice(0, SHOWN).map((person) => (
        <span key={person.userId}>
          <AskFace person={person} px={px} />
        </span>
      ))}
      {more > 0 && (
        <span className="ask-faces-more">
          {Copy.room.overflow({ count: more })}
        </span>
      )}
    </span>
  );
}
