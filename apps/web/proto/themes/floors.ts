// Run every floor in vectors/themes/floors.json over every candidate, web and native columns,
// both modes, the way src/themeVector.test.ts and the native suites do. Prints a table and
// writes floors.json beside the stills for the review page.
//
//   pnpm --filter @crossy/web exec tsx proto/themes/floors.ts [outfile]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALL,
  CANDIDATES,
  nativeBlock,
  webBlock,
  type Mode,
} from "./candidates";
import { chroma, contrast, distance, over } from "./color";

const here = dirname(fileURLToPath(import.meta.url));
const vectors = resolve(here, "../../../../vectors");
const FLOORS = JSON.parse(
  readFileSync(resolve(vectors, "themes/floors.json"), "utf8"),
) as {
  floors: {
    id: string;
    metric: string;
    a: string | string[];
    b?: string | string[];
    min?: number;
    max?: number;
    floor?: number;
    on: Partial<Record<Client, Mode[]>>;
  }[];
};
const ROSTER = (
  JSON.parse(
    readFileSync(resolve(vectors, "identity/roster.json"), "utf8"),
  ) as {
    slots: { name: string; light: string; dark: string }[];
  }
).slots;

type Client = "web" | "native";
type Block = Record<string, Record<string, string>>;

// The operands no theme moves, per client (vectors/themes/README.md's table).
const OPERANDS: Record<
  Client,
  Record<
    Mode,
    { ink: string; cursor?: string; primary: string[]; coat: number }
  >
> = {
  web: {
    light: {
      ink: "#21201c",
      cursor: "#fff394",
      primary: ["#86745a", "#76664f"],
      coat: 0,
    },
    dark: {
      ink: "#e8ebf1",
      cursor: "#825d0d",
      primary: ["#86745a", "#76664f"],
      coat: 0.24,
    },
  },
  native: {
    // GroundTokens.ink (Grounds.swift), AnalysisPalette.gold, BoardMarkStyle.tint.teammateAlpha.
    light: { ink: "#1d1b18", primary: ["#a6812f"], coat: 0.12 },
    dark: { ink: "#e8ebf1", primary: ["#c6a24e"], coat: 0.12 },
  },
};

const list = (x: string | string[] | undefined): string[] =>
  x === undefined ? [] : Array.isArray(x) ? x : [x];

function blockOf(id: string, client: Client, mode: Mode): Block {
  const t = ALL.find((c) => c.id === id)!;
  const p = t[mode];
  return (client === "web"
    ? webBlock(mode, p)
    : nativeBlock(mode, p)) as unknown as Block;
}

function values(
  name: string,
  id: string,
  client: Client,
  mode: Mode,
): { v: string; tag: string }[] {
  const op = OPERANDS[client][mode];
  switch (name) {
    case "$ink":
      return [{ v: op.ink, tag: "ink" }];
    case "$roster":
      return ROSTER.map((s) => ({ v: s[mode].toLowerCase(), tag: s.name }));
    case "$cursor":
      return op.cursor === undefined ? [] : [{ v: op.cursor, tag: "cursor" }];
    case "$primary":
      return op.primary.map((v) => ({ v, tag: "primary" }));
    default: {
      const [section, role] = name.split(".");
      const v = blockOf(id, client, mode)[section!]?.[role!];
      return v === undefined ? [] : [{ v: v.toLowerCase(), tag: name }];
    }
  }
}

interface Pair {
  a: string;
  b: string;
  tag: string;
}

function pairs(
  floor: (typeof FLOORS.floors)[number],
  id: string,
  client: Client,
  mode: Mode,
): Pair[] {
  const out: Pair[] = [];
  const bs = list(floor.b).flatMap((b) => values(b, id, client, mode));
  for (const a of list(floor.a)) {
    if (a === "$coat") {
      const alpha = OPERANDS[client][mode].coat;
      for (const b of bs)
        for (const s of ROSTER)
          out.push({
            a: over(s[mode].toLowerCase(), alpha, b.v),
            b: b.v,
            tag: `${s.name} coat on ${b.tag}`,
          });
    } else
      for (const x of values(a, id, client, mode))
        for (const b of bs.length > 0 ? bs : [{ v: "", tag: "" }])
          out.push({
            a: x.v,
            b: b.v,
            tag: b.tag === "" ? x.tag : `${x.tag} on ${b.tag}`,
          });
  }
  return out;
}

export interface FloorResult {
  floor: string;
  client: Client;
  mode: Mode;
  pass: boolean;
  /** The worst pair: its measure, against the bound. */
  worst: { tag: string; got: number; need: string };
  misses: { tag: string; got: number; need: string }[];
}

function run(id: string): FloorResult[] {
  const results: FloorResult[] = [];
  for (const floor of FLOORS.floors)
    for (const client of ["web", "native"] as Client[])
      for (const mode of floor.on[client] ?? []) {
        const t = ALL.find((c) => c.id === id)!;
        // Dusk is night only: its day is Studio's, so it carries Studio's day results.
        const got = pairs(floor, id, client, mode);
        const base = pairs(floor, "studio", client, mode);
        if (got.length === 0) continue;
        const scored = got.map((p, i) => {
          const b = base[i]!;
          switch (floor.metric) {
            case "contrast": {
              const c = contrast(p.a, p.b);
              const okMin = floor.min === undefined || c >= floor.min;
              const okMax = floor.max === undefined || c <= floor.max;
              // Distance to the bound, negative when missed, so the worst pair sorts first.
              const slack = Math.min(
                floor.min === undefined ? Infinity : c - floor.min,
                floor.max === undefined ? Infinity : floor.max - c,
              );
              return {
                tag: p.tag,
                got: c,
                need:
                  floor.max === undefined
                    ? `>= ${floor.min}`
                    : `${floor.min} to ${floor.max}`,
                ok: okMin && okMax,
                slack,
              };
            }
            case "chroma": {
              const c = chroma(p.a);
              return {
                tag: p.tag,
                got: c,
                need: `< ${floor.max}`,
                ok: c < floor.max!,
                slack: floor.max! - c,
              };
            }
            case "louder": {
              const [ca, cb] = [chroma(p.a), chroma(p.b)];
              return {
                tag: p.tag,
                got: ca - cb,
                need: "> 0",
                ok: ca > cb,
                slack: ca - cb,
              };
            }
            case "distanceKept": {
              const want = floor.min! * distance(b.a, b.b);
              const d = distance(p.a, p.b);
              return {
                tag: p.tag,
                got: d / distance(b.a, b.b),
                need: `>= ${floor.min} of Studio`,
                ok: d >= want,
                slack: d - want,
              };
            }
            case "contrastKept": {
              const was = contrast(b.a, b.b);
              const c = contrast(p.a, p.b);
              const ok =
                c >= floor.min! * was &&
                (was < floor.floor! || c >= floor.floor!);
              return {
                tag: p.tag,
                got: c / was,
                need: `>= ${floor.min} of Studio${was >= floor.floor! ? `, and ${floor.floor}:1` : ""}`,
                ok,
                slack: Math.min(
                  c - floor.min! * was,
                  was >= floor.floor! ? c - floor.floor! : Infinity,
                ),
              };
            }
            default:
              throw new Error(`unknown metric ${floor.metric}`);
          }
        });
        scored.sort((x, y) => x.slack - y.slack);
        const worst = scored[0]!;
        void t;
        results.push({
          floor: floor.id,
          client,
          mode,
          pass: scored.every((s) => s.ok),
          worst: { tag: worst.tag, got: round(worst.got), need: worst.need },
          misses: scored
            .filter((s) => !s.ok)
            .map((s) => ({ tag: s.tag, got: round(s.got), need: s.need })),
        });
      }
  return results;
}

const round = (n: number): number => Math.round(n * 1000) / 1000;

export const results = Object.fromEntries(ALL.map((t) => [t.id, run(t.id)]));

if (
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  for (const t of ALL) {
    const r = results[t.id]!;
    const misses = r.filter((x) => !x.pass);
    // Dusk's day is Studio's; report its night only.
    const own =
      t.nightOnly === true ? misses.filter((m) => m.mode === "dark") : misses;
    console.log(
      `\n${t.name} (${t.id}): ${r.length - misses.length}/${r.length} pass`,
    );
    for (const m of own)
      console.log(
        `  MISS ${m.floor} ${m.client} ${m.mode}: ${m.misses
          .slice(0, 4)
          .map((x) => `${x.tag} ${x.got} (${x.need})`)
          .join("; ")}${m.misses.length > 4 ? ` +${m.misses.length - 4}` : ""}`,
      );
  }
  // Outside the vector: the web's own contrast suite (src/tokenContrast.test.ts) holds the gold
  // focus ring and the strong border at 3:1 on every control surface. A theme re-points the
  // surfaces, so measure them too.
  console.log(
    "\nweb suite extras (focus ring and border-strong, 3:1 on canvas, card, fill):",
  );
  for (const t of ALL)
    for (const mode of ["light", "dark"] as Mode[]) {
      if (t.nightOnly === true && mode === "light") continue;
      const s = t[mode].sand;
      const surfaces =
        mode === "light" ? [s["2"], s["25"], s["3"]] : [s["1"], s["2"], s["3"]];
      const ring = mode === "light" ? "#978365" : "#a89873";
      const strong = mode === "light" ? s["10"] : s["9"];
      const worst = (x: string) =>
        Math.min(...surfaces.map((y) => contrast(x, y)));
      const [r, b] = [worst(ring), worst(strong)];
      if (r < 3 || b < 3)
        console.log(
          `  ${t.id} ${mode}: focus ring ${round(r)}, border-strong ${round(b)}`,
        );
    }
  const out = process.argv[2];
  if (out !== undefined) {
    writeFileSync(out, JSON.stringify(results, null, 2));
    console.log(`\nwrote ${out}`);
  }
  void CANDIDATES;
}
