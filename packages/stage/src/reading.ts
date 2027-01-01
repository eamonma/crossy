// A show as it came, read as though anybody had written it. What cannot be read was never said, and what has a name
// nobody knows is passed over. So no word, link or markup of a show's own comes through: what is left is words of
// this package, letters of answers, colors, paths and numbers.
import { STAGE_EASES, STAGE_SOUNDS } from "@crossy/protocol/stage";
import type {
  Prop,
  PropShape,
  Show,
  StageEvent,
  StagePlace,
} from "@crossy/protocol/stage";
import { wordsOf } from "@crossy/boards/paths";
import { HOME, LIGHTS_S, LIMITS } from "./limits";
import { MOST_NAMES, nameOf, propName } from "./names";

type Raw = Readonly<Record<string, unknown>>;
const rawOf = (value: unknown): Raw | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : null;
const listOf = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value : [];

/** To three places, which is a tenth of a pixel. */
const rounded = (value: number): number => Math.round(value * 1000) / 1000 || 0;
const numberIn = (
  value: unknown,
  least: number,
  most: number,
): number | null =>
  typeof value === "number" && Number.isFinite(value)
    ? rounded(Math.min(most, Math.max(least, value)))
    : null;
const FAR = 50;
function placeOf(value: unknown): StagePlace | null {
  const [c, r, ...more] = listOf(value);
  const column = numberIn(c, -FAR, FAR);
  const row = numberIn(r, -FAR, FAR);
  return column === null || row === null || more.length > 0
    ? null
    : [column, row];
}
function torchOf(value: unknown): readonly [number, number, number] | null {
  const [c, r, w] = listOf(value);
  const place = placeOf([c, r]);
  const wide = numberIn(w, 0, FAR);
  return place === null || wide === null ? null : [...place, wide];
}
const COLOR = /^#[0-9a-f]{6}$/i;
const colorOf = (value: unknown): string | null =>
  typeof value === "string" && COLOR.test(value) ? value.toLowerCase() : null;
const oneOf = <T extends string>(all: readonly T[], value: unknown): T | null =>
  all.find((one) => one === value) ?? null;
/** What was said and could be read. */
const said = <T extends object>(all: {
  readonly [K in keyof T]: T[K] | null;
}): T =>
  Object.fromEntries(
    Object.entries(all).filter(([, value]) => value !== null),
  ) as T;

/** Hears what was passed over, in words for whoever wrote the show. They can quote it. */
export type Heard = (fault: string) => void;

function shapeOf(value: unknown, of: string, heard: Heard): PropShape | null {
  const raw = rawOf(value);
  const words = typeof raw?.["path"] === "string" ? wordsOf(raw["path"]) : null;
  const color = colorOf(raw?.["color"]);
  if (words === null)
    heard(
      `the path ${JSON.stringify(raw?.["path"])} of "${of}" cannot be read: M, L, Q, C and Z alone, absolute, each written out`,
    );
  else if (color === null)
    heard(`${JSON.stringify(raw?.["color"])} is no color of "${of}": #rrggbb`);
  if (words === null || color === null) return null;
  const path = words
    .map(([letter, ...numbers]) => letter + numbers.map(rounded).join(" "))
    .join(" ");
  return { path, color, ...said({ line: numberIn(raw!["line"], 0.01, 5) }) };
}

interface Props {
  readonly props: readonly Prop[];
  /** What each was called by whoever wrote it, and what it is called from here on. */
  readonly names: ReadonlyMap<string, string>;
}
function propsOf(value: unknown, heard: Heard): Props {
  const props: Prop[] = [];
  const names = new Map<string, string>();
  const all = listOf(value);
  for (const one of all.slice(0, LIMITS.props)) {
    const raw = rawOf(one);
    const id = raw?.["id"];
    if (raw === null || typeof id !== "string") continue;
    if (names.has(id) || nameOf(id) !== null) {
      heard(`the name "${id}" is another's`);
      continue;
    }
    const shapes = listOf(raw["shapes"])
      .slice(0, LIMITS.shapes)
      .flatMap((shape) => shapeOf(shape, id, heard) ?? []);
    if (shapes.length === 0) continue;
    const name = propName(props.length);
    names.set(id, name);
    props.push({ id: name, at: placeOf(raw["at"]) ?? [0, 0], shapes });
  }
  for (const one of all.slice(0, LIMITS.props)) {
    const id = rawOf(one)?.["id"];
    if (typeof id === "string" && !names.has(id) && nameOf(id) === null)
      heard(`the prop "${id}" has nothing to draw`);
  }
  if (all.length > LIMITS.props)
    heard(`only the first ${LIMITS.props} of ${all.length} props are read`);
  return { props, names };
}

/** What an event says of somebody. Without one of these nobody is meant. */
const OF_SOMEBODY = [
  "to",
  "by",
  "hop",
  "turn",
  "swing",
  "size",
  "see",
  "shake",
  "glow",
  "color",
  "eyes",
  "look",
  "paper",
] as const satisfies readonly (keyof StageEvent)[];

function eventOf(
  value: unknown,
  names: Props["names"],
  heard: Heard,
): StageEvent | null {
  const raw = rawOf(value);
  const at = numberIn(raw?.["at"], 0, 99);
  if (raw === null || at === null) return null;
  const known = (name: unknown): string | null => {
    if (typeof name !== "string") return null;
    const found = names.get(name) ?? nameOf(name);
    if (found === null) heard(`nobody is "${name}"`);
    return found;
  };
  const target = (of: unknown): StagePlace | string | null =>
    Array.isArray(of) ? placeOf(of) : known(of);

  const what = said<Partial<StageEvent>>({
    to: placeOf(raw["to"]),
    by: placeOf(raw["by"]),
    hop: numberIn(raw["hop"], 0, 20),
    turn: numberIn(raw["turn"], -3600, 3600),
    swing: numberIn(raw["swing"], -3600, 3600),
    size: numberIn(raw["size"], 0, 20),
    see: numberIn(raw["see"], 0, 1),
    shake: numberIn(raw["shake"], 0, 2),
    glow: numberIn(raw["glow"], 0, 1),
    color: colorOf(raw["color"]),
    eyes: numberIn(raw["eyes"], 0, 1.5),
    look: target(raw["look"]),
    paper: numberIn(raw["paper"], 0, 1),
  });
  const given = raw["who"];
  const who = (Array.isArray(given) ? given.flat(4) : [given])
    .slice(0, MOST_NAMES)
    .flatMap((name) => known(name) ?? []);
  const isOfSomebody =
    who.length > 0 && OF_SOMEBODY.some((one) => what[one] !== undefined);

  const dark = numberIn(raw["dark"], 0, 1);
  const torch = torchOf(raw["torch"]);
  const sound = oneOf(STAGE_SOUNDS, raw["sound"]);
  if (sound === null && typeof raw["sound"] === "string")
    heard(`there is no sound "${raw["sound"]}"`);
  const note = numberIn(raw["note"], 24, 108);
  if (!isOfSomebody && dark === null && torch === null && sound === null)
    return null;
  const usually =
    dark !== null || torch !== null || what.swing !== undefined
      ? 0.5
      : what.shake !== undefined
        ? 0.4
        : 0;
  return {
    at,
    for: numberIn(raw["for"], 0, 15) ?? usually,
    ...(isOfSomebody && {
      who,
      ...what,
      ...said({
        row: what.to === undefined ? null : numberIn(raw["row"], -FAR, FAR),
        pivot: what.swing === undefined ? null : target(raw["pivot"]),
        each: numberIn(raw["each"], 0, 2),
      }),
    }),
    ...said({
      ease:
        isOfSomebody || torch !== null ? oneOf(STAGE_EASES, raw["ease"]) : null,
      dark,
      torch,
      sound,
      note: sound === null || note === null ? null : Math.round(note),
    }),
  };
}

/** The lights never flash, whoever asked for it. */
function steady(
  events: readonly StageEvent[],
  heard: Heard,
): readonly StageEvent[] {
  let last = -Infinity;
  return events.flatMap((event): StageEvent[] => {
    if (event.dark === undefined) return [event];
    if (event.at - last > LIGHTS_S.apart - 1e-6) {
      last = event.at;
      return [{ ...event, for: Math.max(event.for, LIGHTS_S.least) }];
    }
    heard(`the lights change too soon at ${event.at}, and do not`);
    const { dark, ...rest } = event;
    void dark;
    const { at, for: takes, ease, ...says } = rest;
    void [at, takes, ease];
    return Object.keys(says).length > 0 ? [rest] : [];
  });
}

/** A show to play, or null where there is none. Never throws. `heard` is told of whatever was passed over. */
export function readShow(value: unknown, heard: Heard = () => {}): Show | null {
  const raw = rawOf(value);
  if (raw === null) {
    heard("that was no show");
    return null;
  }
  const { props, names } = propsOf(raw["props"], heard);
  const all = listOf(raw["events"]);
  const read = all
    .slice(0, LIMITS.events)
    .flatMap((one) => eventOf(one, names, heard) ?? [])
    .sort((a, b) => a.at - b.at);
  if (all.length > LIMITS.events)
    heard(`only the first ${LIMITS.events} of ${all.length} events are read`);
  const ends = read.reduce((end, one) => Math.max(end, one.at + one.for), 0);
  const home = numberIn(raw["home"] ?? ends + 0.5, ...HOME) ?? HOME[0];
  const events = steady(
    read.filter(({ at }) => {
      if (at >= home)
        heard(`what begins at ${at} is after home, and never happens`);
      return at < home;
    }),
    heard,
  );
  const still = numberIn(raw["still"], 0, home) ?? home;
  const show: Show = { props, events, home, still };
  if (JSON.stringify(show).length <= LIMITS.bytes) return show;
  heard("the show is too large");
  return null;
}
