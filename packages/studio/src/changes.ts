// The one form every edit takes once it is made (ARCHITECTURE.md, section 4.1): a set of
// addresses, each with its value before and after. Undo, compare and merge all use it.
//
//   schemaVersion  type  grid/rows  grid/cols  grid/{field}
//   sq/{row}/{col}/kind            a suggested black square is one value, whole: two devices never
//                                  settle that it is black on one and whose it is on the other
//   sq/{row}/{col}/letter          fill, suggested, run, locked and given: one value, because half
//                                  of it from one device and half from another means nothing
//   sq/{row}/{col}/{field}         a mark, a bar, or a field this version does not know
//   ans/{LETTERS}/order            the clue ids, in order; the record exists when this does
//   ans/{LETTERS}/{field}
//   ans/{LETTERS}/clue/{id}/{field}
//   rules/{field}  meta/{field}  autofill/{field}
//   look/things  look/boards       ids, in order; the look exists when these do
//   look/{field}  look/thing/{id}/{field}
//   look/board/{id}/{field}        and look/board/{id}/own/{key} and /comes/{key}, one for each thing it says
//   notes, and any part of the document this version does not know: one value each
import type { StudioDocument } from "@crossy/protocol/studio";
import { canonical } from "./canonical";

/** One address and its value on each side, as canonical JSON. Absent: not there. */
export interface Change {
  readonly path: string;
  readonly before?: string;
  readonly after?: string;
}

type Json = Record<string, unknown>;
type Values = Map<string, unknown>;

/** A part of the document that changes on its own: its address, and the object it is. */
interface Part {
  readonly path: string;
  readonly value: object;
}

/** The value at `kind` of a black square the Studio put there: the square itself. */
const isSuggestedBlock = (value: unknown): value is object => {
  const { kind, suggested } = (value ?? {}) as Partial<Json>;
  return kind === "block" && suggested !== undefined;
};
const LETTER_FIELDS = new Set(["fill", "suggested", "run", "locked", "given"]);
const SECTIONS = ["rules", "meta", "autofill"] as const;
const NOT_TOP = new Set<string>(["grid", "answers", "look", ...SECTIONS]);

/** The rest of the document, as if it were one part. */
function topOf(document: StudioDocument): Json {
  const top: Json = {};
  for (const [key, value] of Object.entries(document.grid))
    if (key !== "squares") top[`grid/${key}`] = value;
  for (const [key, value] of Object.entries(document))
    if (!NOT_TOP.has(key)) top[key] = value;
  return top;
}

function partsOf(document: StudioDocument): Map<string, object> {
  const { cols, squares } = document.grid;
  const parts = new Map<string, object>();
  for (const section of SECTIONS) parts.set(section, document[section]);
  squares.forEach((square, i) =>
    parts.set(`sq/${Math.floor(i / cols)}/${i % cols}`, square),
  );
  for (const [letters, record] of Object.entries(document.answers))
    parts.set(`ans/${letters}`, record);
  if (document.look !== undefined) {
    const { things, boards, ...look } = document.look;
    parts.set("look", {
      ...look,
      things: things.map(({ id }) => id),
      boards: boards.map(({ id }) => id),
    });
    for (const thing of things) parts.set(`look/thing/${thing.id}`, thing);
    for (const board of boards) parts.set(`look/board/${board.id}`, board);
  }
  return parts;
}

/** A part's values, by address. */
function valuesOf({ path, value }: Part): Values {
  const values: Values = new Map();
  const put = (field: string, v: unknown): void => {
    if (v !== undefined) values.set(`${path}/${field}`, v);
  };
  const fields = Object.entries(value);
  if (isSuggestedBlock(value)) put("kind", value);
  else if (path.startsWith("sq/")) {
    const letter = fields.filter(([field]) => LETTER_FIELDS.has(field));
    if (letter.length > 0) put("letter", Object.fromEntries(letter));
    for (const [field, v] of fields)
      if (!LETTER_FIELDS.has(field)) put(field, v);
  } else if (path.startsWith("ans/")) {
    const { clues, ...others } = value as { clues: ({ id: string } & Json)[] };
    put(
      "order",
      clues.map((clue) => clue.id),
    );
    for (const [field, v] of Object.entries(others)) put(field, v);
    for (const { id, ...clue } of clues)
      for (const [field, v] of Object.entries(clue))
        put(`clue/${id}/${field}`, v);
  } else if (/^look\/(thing|board)\//.test(path)) {
    for (const [field, v] of fields)
      if (field === "own" || field === "comes")
        for (const [key, said] of Object.entries(v as Json))
          put(`${field}/${key}`, said);
      else if (field !== "id") put(field, v);
  } else for (const [field, v] of fields) put(field, v);
  return values;
}

/** The part back from its values. */
function partFrom(path: string, values: Values): object {
  const fields = [...values].map(
    ([address, value]) => [address.slice(path.length + 1), value] as const,
  );
  if (path.startsWith("sq/"))
    return Object.assign(
      {},
      ...fields.map(([field, value]) =>
        field === "letter" || isSuggestedBlock(value)
          ? value
          : { [field]: value },
      ),
    ) as object;
  if (path.startsWith("look/board/")) {
    const board: Json = { id: path.slice("look/board/".length) };
    for (const [field, value] of fields) {
      const [, part, key] = /^(own|comes)\/(.+)$/.exec(field) ?? [];
      if (part === undefined || key === undefined) board[field] = value;
      else board[part] = { ...(board[part] as Json | undefined), [key]: value };
    }
    return board;
  }
  if (path.startsWith("look/thing/"))
    return {
      id: path.slice("look/thing/".length),
      ...Object.fromEntries(fields),
    };
  if (!path.startsWith("ans/")) return Object.fromEntries(fields);
  const record: Json = {};
  const clues = new Map<string, Json>();
  let order: string[] = [];
  for (const [field, value] of fields) {
    const [, id, clueField] = /^clue\/([^/]+)\/(.+)$/.exec(field) ?? [];
    if (field === "order") order = value as string[];
    else if (id === undefined || clueField === undefined) record[field] = value;
    else clues.set(id, { ...clues.get(id), [clueField]: value });
  }
  return {
    ...record,
    clues: order.map((id) => ({ id, ...clues.get(id) })),
  };
}

function compare(before: Values, after: Values, changes: Change[]): void {
  for (const path of new Set([...before.keys(), ...after.keys()])) {
    const [a, b] = [before.get(path), after.get(path)];
    if (a === b) continue;
    const was = a === undefined ? undefined : canonical(a);
    const is = b === undefined ? undefined : canonical(b);
    if (was !== is)
      changes.push({
        path,
        ...(was !== undefined && { before: was }),
        ...(is !== undefined && { after: is }),
      });
  }
}

/** What changed, in address order. Parts the two documents share cost nothing to compare. */
export function diff(before: StudioDocument, after: StudioDocument): Change[] {
  if (before === after) return [];
  const changes: Change[] = [];
  compare(
    new Map(Object.entries(topOf(before))),
    new Map(Object.entries(topOf(after))),
    changes,
  );
  const [from, to] = [partsOf(before), partsOf(after)];
  for (const path of new Set([...from.keys(), ...to.keys()])) {
    const [a, b] = [from.get(path), to.get(path)];
    if (a === b) continue;
    compare(
      a === undefined ? new Map() : valuesOf({ path, value: a }),
      b === undefined ? new Map() : valuesOf({ path, value: b }),
      changes,
    );
  }
  return changes.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** The changes do not start from this document. */
export class ChangeDoesNotFit extends Error {
  override readonly name = "ChangeDoesNotFit";
}

/** The part an address belongs to; the top of the document has none. */
const partPath = (path: string): string | undefined =>
  /^(?:sq\/\d+\/\d+|ans\/[^/]+|look\/(?:thing|board)\/[^/]+|look|rules|meta|autofill)(?=\/)/.exec(
    path,
  )?.[0];

/**
 * Put changes in, or take them back out. Every value is checked against the side the changes start
 * from first, so a document that moved on is refused whole (`ChangeDoesNotFit`), never half
 * changed. Parts no change names are shared with the old document.
 */
export function patch(
  document: StudioDocument,
  changes: readonly Change[],
  back = false,
): StudioDocument {
  if (changes.length === 0) return document;
  const parts = partsOf(document);
  const top: Values = new Map(Object.entries(topOf(document)));
  const touched = new Map<string, Values>();
  for (const { path, before, after } of changes) {
    const [from, to] = back ? [after, before] : [before, after];
    const owner = partPath(path);
    let values = owner === undefined ? top : touched.get(owner);
    if (values === undefined) {
      const value = parts.get(owner!);
      values =
        value === undefined ? new Map() : valuesOf({ path: owner!, value });
      touched.set(owner!, values);
    }
    const now = values.get(path);
    if ((now === undefined ? undefined : canonical(now)) !== from)
      throw new ChangeDoesNotFit(`the document has moved on at ${path}`);
    if (to === undefined) values.delete(path);
    else values.set(path, JSON.parse(to));
  }
  for (const [path, values] of touched)
    if (values.size === 0) parts.delete(path);
    else parts.set(path, partFrom(path, values));

  const grid: Json = {};
  for (const [key, value] of [...top]) {
    if (!key.startsWith("grid/")) continue;
    grid[key.slice("grid/".length)] = value;
    top.delete(key);
  }
  const touches = (kind: string): boolean =>
    changes.some(({ path }) => path.startsWith(kind));
  const next: Json = {
    ...Object.fromEntries(top),
    ...Object.fromEntries(SECTIONS.map((s) => [s, parts.get(s) ?? {}])),
    grid: document.grid,
    answers: document.answers,
    ...(document.look !== undefined && { look: document.look }),
  };
  if (touches("look/")) {
    const look = parts.get("look") as
      { things: string[]; boards: string[] } | undefined;
    const all = (kind: "thing" | "board", ids: readonly string[]) =>
      // One that says nothing but its id has no values, and so no part.
      ids.map((id) => parts.get(`look/${kind}/${id}`) ?? { id });
    if (look === undefined) delete next.look;
    else
      next.look = {
        ...look,
        things: all("thing", look.things),
        boards: all("board", look.boards),
      };
  }
  if (touches("ans/"))
    next.answers = Object.fromEntries(
      [...parts].flatMap(([path, value]) =>
        path.startsWith("ans/") ? [[path.slice("ans/".length), value]] : [],
      ),
    );
  if (touches("sq/") || touches("grid/")) {
    const { rows, cols } = grid as { rows: number; cols: number };
    const squares = Array.from({ length: rows * cols }, (_, i) =>
      parts.get(`sq/${Math.floor(i / cols)}/${i % cols}`),
    );
    if (squares.includes(undefined))
      throw new ChangeDoesNotFit("the changes leave a square out of the grid");
    next.grid = { ...grid, squares };
  }
  return next as unknown as StudioDocument;
}
