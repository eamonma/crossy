// What `pnpm slop:make` was asked for, or a plain sentence saying what is missing.
import { isAbsolute, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { askedWords, SLOP_LEVELS, SLOP_SIZES } from "@crossy/protocol";
import { STEPS } from "../src/index";
import type { Asked, Step } from "../src/index";

export interface Options {
  readonly asked: Asked;
  readonly out: string;
  readonly models: { readonly main: string; readonly small: string };
  readonly seed: number;
  readonly writers: 1 | 3;
  /** The last step to run. */
  readonly until: Step;
  /** Work saved by an earlier run, to carry on from. */
  readonly from: string | null;
  readonly limits: { readonly ms: number; readonly usd: number };
}

export const USAGE = `pnpm slop:make "words" --size 9|15 --level easy|medium|hard --out <folder outside the repository>
  --writers 1|3      one writer for the board, or three with a third each
  --seed <number>    the same seed builds the same grids, given the same time
  --until <step>     stop after ${STEPS.join(", ")}
  --from <file>      carry on from a work.json
  --seconds <n>      the most it may run (180)
  --dollars <n>      the most it may use of the model, at list price (1)
SLOP_MODEL is the model that writes and checks. SLOP_SMALL_MODEL is the one that measures. Neither has a default.`;

export class Unusable extends Error {}

export function readOptions(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  { cwd, repository }: { cwd: string; repository: string },
): Options {
  const { values, positionals } = parseArgs({
    args: [...args].filter((arg) => arg !== "--"),
    allowPositionals: true,
    options: Object.fromEntries(
      [
        "size",
        "level",
        "out",
        "writers",
        "seed",
        "until",
        "from",
        "seconds",
        "dollars",
      ].map((name) => [name, { type: "string" as const }]),
    ),
  });
  const value = (name: string): string | undefined =>
    values[name] as string | undefined;
  const oneOf = <T extends string | number>(
    name: string,
    all: readonly T[],
    usual?: T,
  ): T => {
    const said = value(name);
    if (said === undefined && usual !== undefined) return usual;
    const found = all.find((one) => String(one) === said);
    if (found === undefined)
      throw new Unusable(`--${name} is one of ${all.join(", ")}.`);
    return found;
  };
  const number = (name: string, usual: number): number => {
    const n = Number(value(name) ?? usual);
    if (!Number.isFinite(n) || n < 0)
      throw new Unusable(`--${name} is a number.`);
    return n;
  };
  const model = (name: string): string => {
    const said = env[name]?.trim();
    if (!said)
      throw new Unusable(
        `${name} is not set. It names the model to use, and has no default.`,
      );
    return said;
  };

  if (positionals.length !== 1)
    throw new Unusable("Say what the puzzle is about, in one pair of quotes.");
  const typed = askedWords(positionals[0]!);
  if ("no" in typed)
    throw new Unusable(`Those words will not do: ${typed.no}.`);
  const folder = value("out");
  if (folder === undefined)
    throw new Unusable("--out names the folder to write to.");
  const out = resolve(cwd, folder);
  const inside = relative(repository, out);
  if (inside === "" || (!inside.startsWith("..") && !isAbsolute(inside)))
    throw new Unusable(
      "--out is inside the repository. Answers never go there.",
    );

  const from = value("from");
  return {
    asked: {
      words: typed.words,
      size: oneOf("size", SLOP_SIZES),
      level: oneOf("level", SLOP_LEVELS),
    },
    out,
    models: { main: model("SLOP_MODEL"), small: model("SLOP_SMALL_MODEL") },
    seed: number("seed", 1),
    writers: oneOf("writers", [1, 3] as const, 1),
    until: oneOf("until", STEPS, "compile"),
    from: from === undefined ? null : resolve(cwd, from),
    limits: { ms: number("seconds", 180) * 1000, usd: number("dollars", 1) },
  };
}
