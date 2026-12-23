// INV-6, for people about to solve the puzzle: until there is a game, no answer to anybody, no header, no
// log line and no event holds a letter or a clue. The maker's rows are planted with a mark at every depth,
// under every name one could have, and every route is driven through every stage, its failures included.
//
// INV-S11: nor does a log line or an event ever hold what somebody typed, a title or a link's secret.
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { SlopWait } from "@crossy/protocol";
import { landFinished } from "./landing";
import {
  answersOf,
  BOOT_TIMEOUT_MS,
  finished,
  MASK,
  startHarness,
  TITLE,
  tokenOf,
  WORDS,
} from "./testing";
import type { Harness, Person } from "./testing";

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
}, BOOT_TIMEOUT_MS);
afterAll(() => h.stop(), 60_000);
afterEach(() => {
  vi.restoreAllMocks();
});

const MARK = "QQQQ7777";
/** The mark beside every value there is, whatever it would be called. */
const plant = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(plant)
    : value !== null && typeof value === "object"
      ? {
          ...Object.fromEntries(
            Object.entries(value).map(([key, v]) => [key, plant(v)]),
          ),
          work: { words: [MARK], rows: [MARK] },
          letters: MARK,
          answers: [MARK],
          clues: { across: [{ text: MARK }] },
        }
      : value;

const LETTERED = [`${MARK}#`.padEnd(9, "."), ...MASK.slice(1)];
const DOCUMENT = { ...finished(MARK), notes: MARK };
/** Whole answers of the puzzle. One of three letters is in some id by chance. */
const ANSWERS = answersOf(DOCUMENT).filter((answer) => answer.length > 3);

/** Everything written to the console or the process's own streams, from here to the end of a test. */
function listen(): { heard(): string } {
  const lines: string[] = [];
  const hear = (...args: unknown[]): boolean => {
    for (const arg of args)
      lines.push(
        arg instanceof Error
          ? `${arg.stack} ${JSON.stringify(arg)} ${String(arg.cause)}`
          : typeof arg === "string"
            ? arg
            : String(JSON.stringify(arg)),
      );
    return true;
  };
  for (const level of ["debug", "log", "info", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation(hear);
  vi.spyOn(process.stdout, "write").mockImplementation(hear);
  vi.spyOn(process.stderr, "write").mockImplementation(hear);
  return { heard: () => lines.join("\n") };
}

describe("INV-6: nothing of the puzzle is told before the game", () => {
  let mara: Person;
  let ivo: Person;
  let wait: SlopWait;
  let told: string[];

  beforeEach(async () => {
    await h.admin.query("delete from slop_rooms");
    h.events.length = 0;
    await h.maker.beat();
    mara = await h.person("Mara");
    ivo = await h.person("Ivo");
    wait = await h.ask(mara);
    await h.join(ivo, wait);
    told = [];
  });

  /** Ask everything of everybody, and keep the whole of each answer. */
  async function everything(): Promise<number[]> {
    const room = `/slop/rooms/${wait.waitingRoomId}`;
    const link = `/slop/link/${tokenOf(wait)}`;
    const body = { words: "shrimp law", size: 9, level: "easy" };
    const statuses: number[] = [];
    for (const [who, method, path, sent] of [
      [mara, "GET", room],
      [ivo, "GET", room],
      [null, "GET", link],
      [ivo, "POST", `${link}/join`],
      [ivo, "PATCH", `${room}/me`, { start: 0 }],
      [ivo, "PATCH", `${room}/me`, { start: MARK }],
      [mara, "PATCH", `/slop/asks/${wait.ask.askId}`, { wordsPrivate: false }],
      [mara, "POST", "/slop/rooms", body],
      [mara, "POST", `${room}/asks`, body],
      [ivo, "DELETE", `${room}/ask`],
      [mara, "GET", "/games"],
      [mara, "GET", "/puzzles"],
      [mara, "GET", "/me"],
      [ivo, "GET", room],
    ] as const) {
      const res = await h.call(who, method, path, sent);
      statuses.push(res.status);
      told.push(
        JSON.stringify([...res.headers.entries()]) + (await res.text()),
      );
    }
    return statuses;
  }
  const silent = (heard: string): void => {
    const all = [...told, heard, JSON.stringify(h.events)].join("\n");
    for (const secret of [MARK, ...ANSWERS]) expect(all).not.toContain(secret);
    for (const line of [heard, JSON.stringify(h.events)])
      for (const theirs of [WORDS, TITLE, "shrimp law", tokenOf(wait)])
        expect(line).not.toContain(theirs);
  };

  it("the control: the mark and the answers are where a mistake would find them", async () => {
    await h.maker.finish(wait.ask.askId, DOCUMENT);
    const [row] = await h.rows("select document from slop_jobs");
    expect(JSON.stringify(row)).toContain(MARK);
    expect(ANSWERS.length).toBeGreaterThan(15);
    expect(JSON.stringify(row)).toContain(ANSWERS[0]);
  });

  it("at every stage, on every route, to everyone, and in every log line", async () => {
    const { heard } = listen();
    const id = wait.ask.askId;
    const extra = {
      work: plant({ grid: { rows: ANSWERS } }),
      tries_by_step: plant({ words: 1 }),
    };
    const patterns = [
      plant({ n: 1, mask: MASK, rows: ANSWERS }),
      { n: 2, mask: LETTERED },
      { n: 3, mask: [MARK] },
      { n: MARK, mask: MASK },
      { n: 5, mask: plant({}) },
      MARK,
      null,
      plant({ n: 8, mask: MASK, letters: ANSWERS }),
    ];
    const read = { checked: true, title: TITLE, idea: "An idea." };
    await everything();
    await h.maker.save(id, { ...extra, patterns });
    await everything();
    await h.maker.save(id, { ...extra, ...read, state: "grid", patterns });
    await everything();
    expect((await h.look(ivo, wait.waitingRoomId)).ask.tries).toEqual([
      { n: 1, mask: MASK },
      { n: 8, mask: MASK },
    ]);
    for (const mask of [LETTERED, plant({}), [MARK], MARK.split(""), MASK])
      for (const state of ["clues", "checks"]) {
        await h.maker.save(id, { ...extra, ...read, state, patterns, mask });
        await everything();
      }
    // Finished, with a game that cannot be written: the fault is the database's, and holds a row.
    await h.admin.query(
      "alter table games add constraint no_game check (false) not valid",
    );
    try {
      await h.maker.finish(id, DOCUMENT);
      expect(await everything()).toContain(500);
      expect(await landFinished(h.deps, new Date(h.clock.now))).toBe(0);
    } finally {
      await h.admin.query("alter table games drop constraint no_game");
    }
    expect(told.length).toBe(14 * 14);
    silent(heard());
    expect(heard()).toContain("did not settle");
  });

  it("when the document is no puzzle, or one that publishing would refuse", async () => {
    const { heard } = listen();
    const unaccepted = structuredClone(DOCUMENT);
    for (const { clues } of Object.values(unaccepted.answers))
      clues[0]!.accepted = false;
    for (const document of [
      { [MARK]: MARK, schemaVersion: MARK },
      { ...DOCUMENT, grid: { rows: MARK, cols: 9, squares: [MARK] } },
      unaccepted,
    ]) {
      await h.maker.finish(wait.ask.askId, document);
      expect((await h.look(ivo, wait.waitingRoomId)).ask.state).toBe("failed");
      await h.ok(mara, "POST", `/slop/rooms/${wait.waitingRoomId}/asks`, {
        words: WORDS,
        size: 9,
        level: "easy",
      });
      wait = await h.look(mara, wait.waitingRoomId);
      await everything();
    }
    silent(heard());
    expect(heard()).toContain("did not compile");
  });

  it("the turn into a game says where the game is and nothing of it", async () => {
    const { heard } = listen();
    await h.maker.finish(wait.ask.askId, DOCUMENT);
    await everything();
    const { gameId } = await h.look(ivo, wait.waitingRoomId);
    expect(gameId).not.toBeNull();
    silent(heard());
    // In the game the clues are everybody's, as any puzzle's are. The answers are nobody's.
    const view = await (await h.call(ivo, "GET", `/games/${gameId}`)).text();
    expect(view).toContain(MARK);
    expect(view).not.toContain("solution");
    for (const answer of ANSWERS) expect(view).not.toContain(answer);
  });
});
