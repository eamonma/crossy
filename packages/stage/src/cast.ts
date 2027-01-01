// Who is on a board, and whom a show means by a name.
import type { Show, StagePlace } from "@crossy/protocol/stage";

export type Kind = "letter" | "square" | "cell" | "prop" | "board";
export interface Actor {
  readonly name: string;
  readonly kind: Kind;
  /** Which square of the grid, row by row, or which prop. */
  readonly n: number;
  /** Among all of them. A tremble and a blink go by it, so that no two are alike. */
  readonly number: number;
  /** Its middle, or a prop's own 0 0. */
  readonly home: StagePlace;
  /** What is between a place as an event says it and the actor's middle there. */
  readonly middle: 0 | 0.5;
  readonly letter: string;
}
export interface Cast {
  readonly all: readonly Actor[];
  /** Nobody, for a name that is on no board like this one. */
  named(name: string): readonly Actor[];
  readonly rows: number;
  readonly cols: number;
}

/** The unbroken runs of two letters or more, across and then down, each as its letters and its squares. */
function answersIn(
  rows: readonly string[],
  cols: number,
): ReadonlyMap<string, readonly number[]> {
  const found = new Map<string, readonly number[]>();
  const read = (squares: readonly number[]): void => {
    let run: number[] = [];
    let letters = "";
    const end = (): void => {
      if (run.length > 1 && !found.has(letters)) found.set(letters, run);
      [run, letters] = [[], ""];
    };
    for (const n of squares) {
      const letter = rows[Math.floor(n / cols)]![n % cols]!;
      if (letter === "#") end();
      else {
        run.push(n);
        letters += letter;
      }
    }
    end();
  };
  rows.forEach((_, r) =>
    read(Array.from({ length: cols }, (_, c) => r * cols + c)),
  );
  for (let c = 0; c < cols; c += 1) read(rows.map((_, r) => r * cols + c));
  return found;
}

export function castOf(rows: readonly string[], show: Show): Cast {
  const cols = rows[0]?.length ?? 0;
  const all: Actor[] = [];
  const add = (
    kind: Kind,
    n: number,
    name: string,
    place: StagePlace,
    letter = "",
  ): void => {
    const middle = kind === "prop" || kind === "board" ? 0 : 0.5;
    const home = [place[0] + middle, place[1] + middle] as const;
    all.push({ name, kind, n, number: all.length, home, middle, letter });
  };
  rows.forEach((row, r) =>
    [...row].forEach((letter, c) => {
      const n = r * cols + c;
      if (letter === "#") add("square", n, `square ${r} ${c}`, [c, r]);
      else {
        add("cell", n, `cell ${r} ${c}`, [c, r]);
        add("letter", n, `letter ${r} ${c}`, [c, r], letter);
      }
    }),
  );
  show.props.forEach(({ id, at }, n) => add("prop", n, id, at));
  add("board", 0, "board", [0, 0]);

  const answers = answersIn(rows, cols);
  const byName = new Map(all.map((actor) => [actor.name, actor]));
  const find = (name: string): readonly Actor[] => {
    const one = byName.get(name);
    if (one !== undefined) return [one];
    const [kinds = "", how, which = "", n] = name.split(" ");
    const kind = kinds.slice(0, -1);
    const like = all.filter((actor) => actor.kind === kind);
    if (how === undefined) return like;
    if (how === "of")
      return (answers.get(which) ?? []).map((at) =>
        like.find((actor) => actor.n === at)!,
      );
    return like.filter(
      (actor) =>
        (which === "row" ? Math.floor(actor.n / cols) : actor.n % cols) ===
        Number(n),
    );
  };
  const found = new Map<string, readonly Actor[]>();
  return {
    all,
    rows: rows.length,
    cols,
    named(name) {
      let who = found.get(name);
      if (who === undefined) found.set(name, (who = find(name)));
      return who;
    },
  };
}
