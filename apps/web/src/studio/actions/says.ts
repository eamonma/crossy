// What clearing would take, in words.
import type { Clearing } from "./clearing";
import { words } from "./words";

/** "Clearing also takes letters from REALM and VIBE." Null when it takes none. */
export function takesFrom({ crossing }: Clearing): string | null {
  const [first, second, ...more] = crossing.map(({ letters }) => letters!);
  if (first === undefined) return null;
  if (second === undefined) return words.takesFrom.one({ first });
  return more.length === 0
    ? words.takesFrom.two({ first, second })
    : words.takesFrom.many({ first, second, count: more.length });
}

/** What is in the squares: "9 letters · 4 suggested". Null when there are no letters. */
export function lettersIn({
  losing,
  suggested,
  locked,
}: Clearing): string | null {
  const count = losing.length + locked.length;
  if (count === 0) return null;
  return [
    words.letters({ count }),
    ...(suggested.length > 0
      ? [words.suggested({ count: suggested.length })]
      : []),
  ].join(" · ");
}
