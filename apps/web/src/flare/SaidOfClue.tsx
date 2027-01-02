// What a line over the reactions says of a clue: who calls or asked, then the clue (design/solve/FLARE.md F11,
// ASKING.md A14). The person comes first. The clue's words give way until the person's line is whole, then they go and
// its tag stays, and only then may a very long name be cut. What the person did is never cut.
import type { ReactNode } from "react";
import { FirstThatFits } from "../ui/FirstThatFits";
import { NamedLine } from "../ui/NamedLine";

type Say = (args: { name: string }) => string;

const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex items-center gap-2">{children}</div>
);

export function SaidOfClue({
  name,
  ways,
  namesClue = false,
  tag,
  clue,
}: {
  /** One name, or several joined. */
  name: string;
  /** How it is said, the fullest first. */
  ways: readonly [Say, ...Say[]];
  /** The fullest way has the clue's name in it, and needs no tag. */
  namesClue?: boolean;
  /** "12A". */
  tag: string;
  /** The clue's words, or null once the reader has gone to the clue. */
  clue: string | null;
}) {
  const line = (say: Say, cut = false) => (
    <NamedLine
      format={say}
      name={name}
      cut={cut}
      className="font-semibold text-text"
    />
  );
  const tagged = (
    <span className="shrink-0 text-caption font-bold tabular-nums text-text-subtle">
      {tag}
    </span>
  );
  const shortest = ways[ways.length - 1]!;
  return (
    <FirstThatFits>
      {clue !== null && (
        <Row>
          {line(ways[0])}
          {!namesClue && tagged}
          <span className="min-w-9 flex-1 basis-0 truncate text-text-muted">
            {clue}
          </span>
        </Row>
      )}
      {ways.map((say, i) => (
        <Row key={i}>
          {line(say)}
          {!(namesClue && i === 0) && tagged}
        </Row>
      ))}
      {/* The reader is at the clue, and knows which it is. Beside the way back at the largest text the faces are
          enough. */}
      {clue === null && <Row>{line(shortest)}</Row>}
      {clue === null && <Row>{line(shortest, true)}</Row>}
      <Row>
        {clue !== null && line(shortest, true)}
        {clue !== null && tagged}
      </Row>
    </FirstThatFits>
  );
}
