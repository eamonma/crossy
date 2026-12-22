// INV-S6 under attack: two devices, one puzzle, one account, and a network that loses calls and
// answers, delays them and delivers them twice. Pages end at any moment, devices fill up, and the
// puzzle is deleted and brought back, or the whole account is. Whatever happens, everything a maker typed is somewhere: on a
// device, in the account, or in a version. Every schedule comes from its number, so a failure can
// be run again alone.
import { apply, derive, diff, merge } from "@crossy/studio";
import { fromFill } from "@crossy/protocol/studio";
import { describe, expect, it } from "vitest";
import { drawn } from "../contracts/fakes";
import type { Command, Merge, StudioDocument, SyncRecord } from "../contracts";
import { alwaysClash, createMemoryAccount } from "./memoryAccount.test-util";
import type { Carry } from "./memoryAccount.test-util";
import { randomFrom } from "./random.test-util";
import { runSync } from "./runSync";
import type { RunningSync } from "./runSync";

const SCHEDULES = 250;
const STEPS = 60;
/** Two corners that meet in the middle, so entries are short and some are shared. */
const GRID = [
  "....#....",
  "....#....",
  "....#....",
  "....#....",
  "##.....##",
  "....#....",
  "....#....",
  "....#....",
  "....#....",
];
const SIDE = GRID.length;
const ANSWERS = ["OAK", "ELM", "ASH"];

/** Time that passes only when told to. */
function clock() {
  let now = 1_000_000;
  let waiting: { at: number; run: () => void }[] = [];
  /** Let every promise that can go on, go on. */
  const breathe = (): Promise<void> =>
    new Promise((resolve) => setImmediate(resolve));
  const after = (ms: number, run: () => void): (() => void) => {
    const timer = { at: now + ms, run };
    waiting.push(timer);
    return () => {
      waiting = waiting.filter((other) => other !== timer);
    };
  };
  return {
    now: () => now,
    after,
    sleep: (ms: number): Promise<void> =>
      new Promise((resolve) => void after(ms, resolve)),
    async pass(ms: number): Promise<void> {
      const end = now + ms;
      await breathe();
      for (;;) {
        const [next] = waiting.sort((a, b) => a.at - b.at);
        if (next === undefined || next.at > end) break;
        waiting.shift();
        now = Math.max(now, next.at);
        next.run();
        await breathe();
      }
      now = end;
    },
  };
}

/** Everything typed that a document holds. Each letter, clue and title typed here is one of a
 * kind. */
function typedIn({ grid, answers, meta }: StudioDocument): string[] {
  return [
    ...grid.squares.flatMap((square) =>
      square.kind === "open" && square.fill !== undefined
        ? [fromFill(square.fill)]
        : [],
    ),
    ...Object.values(answers).flatMap(({ clues }) => clues.map(({ id }) => id)),
    ...(meta.title === "" ? [] : [meta.title]),
  ];
}

async function live(seed: number, merging: Merge) {
  let merges = 0;
  const merge: Merge = (...three) => {
    const answer = merging(...three);
    if (answer.status === "merged") merges += 1;
    return answer;
  };
  const random = randomFrom(seed);
  const time = clock();
  const account = createMemoryAccount(time.now);
  const blank = drawn(GRID);
  account.puzzles.set("p", {
    owner: "me",
    revision: 1,
    document: blank,
    createdAt: 0,
    savedAt: 0,
    deletedAt: null,
    versions: [],
  });
  let things = 0;
  /** What the maker took out, or typed on a page that ended before the device had it. */
  const letGo = new Set<string>();
  const typed = new Set<string>();
  let calm = false;

  function device(corner: 0 | 1) {
    let kept = { document: blank, at: 1 };
    let record: SyncRecord = {
      base: { revision: 1, document: blank },
      sent: null,
    };
    let working = blank;
    let unsaved = new Set<string>();
    let listeners = new Set<() => void>();
    let running: RunningSync;
    let page = 0;
    const online = { is: true };
    const full = { is: false };

    const carry: Carry = async (deliver) => {
      const offline = { status: "offline" } as const;
      if (calm) return deliver();
      if (!online.is) return offline;
      await time.sleep(random.under(3000));
      if (random.chance(0.15)) return offline; // the call was lost
      const answer = deliver();
      // The network sent it again, on its own.
      if (random.chance(0.15))
        time.after(random.under(20_000), () => void deliver());
      await time.sleep(random.under(3000));
      return random.chance(0.2) ? offline : answer; // the answer was lost
    };
    const port = account.port("me", carry);

    function open(): void {
      const mine = ++page;
      working = kept.document;
      unsaved = new Set();
      listeners = new Set();
      running = runSync({
        id: "p",
        port,
        merge,
        record,
        now: time.now,
        after: time.after,
        copy: {
          read: () => working,
          subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
          show(document) {
            working = document;
          },
          async store() {
            do {
              await time.sleep(calm ? 0 : random.under(50));
              if (mine !== page || full.is) return null;
              if (kept.document === working) break;
              kept = { document: working, at: kept.at + 1 };
              unsaved = new Set();
            } while (kept.document !== working);
            return kept.at;
          },
        },
        storage: {
          forgetAccount: () => Promise.resolve(),
          async keep(_id, at, next) {
            await time.sleep(calm ? 0 : random.under(50));
            if (at !== kept.at) return false;
            record = next;
            return true;
          },
        },
      });
    }
    open();

    const run = (command: Command): void => {
      const before = typedIn(working);
      working = apply(working, command);
      const after = new Set(typedIn(working));
      for (const thing of before) if (!after.has(thing)) letGo.add(thing);
      for (const listener of listeners) listener();
    };
    return {
      online,
      full,
      look: () => running.look(),
      now: () => running.now(),
      restore: () => running.restore(),
      status: () => running.read().status.status,
      clashes: () => running.read().clashes,
      working: () => working,
      everything: () => [
        ...typedIn(working),
        ...typedIn(kept.document),
        ...(record.sent === null ? [] : typedIn(record.sent.document)),
      ],
      edit(): void {
        const { squares } = working.grid;
        const newThing = (): string => {
          const thing = `T${++things}`;
          typed.add(thing);
          unsaved.add(thing);
          return thing;
        };
        // Mostly in a corner of its own, as two devices left at different work are.
        const place = (): number =>
          random.chance(0.8)
            ? (corner * 5 + random.under(4)) * SIDE +
              (corner * 5 + random.under(4))
            : random.under(squares.length);
        const square = place();
        const through = derive(working).entries.filter((e) =>
          e.squares.includes(square),
        );
        const entry = through[random.under(2)]?.squares ?? [square];
        const letters = random.chance(0.7)
          ? ["OAK", "ELM"][corner]!
          : ANSWERS[random.under(ANSWERS.length)]!;
        const clues = working.answers[letters]?.clues ?? [];
        const some = clues[random.under(clues.length)];
        const kind = random.under(20);
        if (kind === 0) return run({ type: "clear", squares: entry });
        if (kind === 1)
          return run({
            type:
              squares[square]!.kind === "block" ? "removeBlock" : "addBlock",
            squares: [square],
          });
        if (kind === 2)
          return run({ type: "setMeta", meta: { title: newThing() } });
        if (kind === 3 && some !== undefined)
          return run({ type: "removeClue", letters, clueId: some.id });
        if (kind === 4 && some !== undefined)
          return run({ type: "setFinalClue", letters, clueId: some.id });
        if (kind === 5 && some !== undefined)
          return run({
            type: "editClue",
            letters,
            clueId: some.id,
            parts: [{ t: `again ${things}` }],
          });
        if (kind < 11)
          return run({
            type: "addClue",
            letters,
            clue: { id: newThing(), parts: [{ t: "?" }], source: "maker" },
          });
        // A word at a time, or one letter.
        const at = random.chance(0.5) ? entry : [square];
        if (squares[square]!.kind !== "open") return;
        run({ type: "fill", squares: at, values: at.map(newThing) });
      },
      /** The page ends without a word, and is opened again. */
      crash(): void {
        for (const thing of unsaved) letGo.add(thing);
        running.stop();
        open();
      },
    };
  }

  const devices = [device(0), device(1)];
  const inAccount = (): string[] => {
    const kept = account.puzzles.get("p");
    return kept === undefined
      ? []
      : [kept.document, ...kept.versions].flatMap(typedIn);
  };
  /** The account is deleted, from a third device whose maker meant it. */
  let ended = false;
  function endAccount(): void {
    ended = true;
    const there = inAccount();
    account.puzzles.clear();
    const here = new Set(devices.flatMap((d) => d.everything()));
    for (const thing of there) if (!here.has(thing)) letGo.add(thing);
  }
  const missing = (): string[] => {
    const found = new Set([
      ...inAccount(),
      ...devices.flatMap((d) => d.everything()),
    ]);
    return [...typed].filter((t) => !found.has(t) && !letGo.has(t));
  };

  for (let i = 0; i < STEPS; i += 1) {
    const d = devices[random.under(2)]!;
    const what = random.under(20);
    if (what < 9) d.edit();
    else if (what === 9) d.crash();
    else if (what === 10) d.online.is = !d.online.is;
    else if (what === 11) d.look();
    else if (what === 12) d.now();
    else if (what === 13) d.full.is = random.chance(0.3);
    else if (what === 14 && random.chance(0.2)) {
      const kept = account.puzzles.get("p");
      if (kept !== undefined) kept.deletedAt = time.now();
    } else if (what === 15) d.restore();
    else if (what === 16 && random.chance(0.02)) endAccount();
    await time.pass(random.chance(0.1) ? 40_000 : random.under(3000));
    expect(missing(), `schedule ${seed}, step ${i}`).toEqual([]);
  }

  // The network comes back, there is room, and nobody types.
  for (const d of devices) {
    d.online.is = true;
    d.full.is = false;
  }
  await time.pass(100_000);
  calm = true;
  for (let i = 0; i < 4; i += 1)
    for (const d of devices) {
      d.now();
      await time.pass(1000);
      d.look();
      await time.pass(1000);
      if (d.status() === "deleted") d.restore();
      await time.pass(1000);
    }
  const at = `schedule ${seed}, at the end`;
  if (ended) {
    // Nobody put it back, and what was on the devices still is.
    expect(account.puzzles.size, at).toBe(0);
    expect(
      devices.map((d) => d.status()),
      at,
    ).toEqual(["gone", "gone"]);
    expect(missing(), at).toEqual([]);
    return { versions: 0, merges, ended };
  }
  const { document, versions } = account.puzzles.get("p")!;
  expect(
    devices.map((d) => d.status()),
    at,
  ).toEqual(["saved", "saved"]);
  for (const d of devices) expect(diff(d.working(), document), at).toEqual([]);
  const there = new Set(inAccount());
  const lost = [...typed].filter((t) => !there.has(t) && !letGo.has(t));
  expect(lost, at).toEqual([]);
  return { versions: versions.length, merges, ended };
}

describe("two devices and a poor network", () => {
  it.each([
    ["a merge that always clashes", alwaysClash],
    ["the real merge", merge],
  ])(
    "INV-S6: nothing typed is lost, with %s",
    async (_name, merging) => {
      let versions = 0;
      let merges = 0;
      let ends = 0;
      for (let seed = 1; seed <= SCHEDULES; seed += 1) {
        const lived = await live(seed, merging);
        versions += lived.versions;
        merges += lived.merges;
        if (lived.ended) ends += 1;
      }
      // The schedules do reach clashes and merges, and accounts that end.
      expect(versions).toBeGreaterThan(SCHEDULES / 10);
      if (merging === merge) expect(merges).toBeGreaterThan(SCHEDULES);
      expect(ends).toBeGreaterThan(SCHEDULES / 100);
    },
    120_000,
  );
});
