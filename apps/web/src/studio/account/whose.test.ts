// Whose puzzles a browser shows, under attack: makers sign in and out of one browser, make puzzles
// signed in and signed out, and delete them, offline at times, while accounts lose puzzles. A puzzle
// that ever had an owner is never shown to anyone else, on the device or in an account.
import { describe, expect, it } from "vitest";
import { drawn } from "../contracts/fakes";
import type { MakerSession } from "../contracts";
import { ME, NOBODY, openBrowser } from "./browser.test-util";
import { createMemoryAccount } from "./memoryAccount.test-util";
import { randomFrom } from "./random.test-util";

const PEOPLE: readonly MakerSession[] = [
  ME,
  NOBODY,
  { account: "other", mayStart: true },
  { account: "me", mayStart: false },
];
const SCHEDULES = 40;
const STEPS = 40;

async function share(seed: number): Promise<{ owned: number; gone: number }> {
  const random = randomFrom(seed);
  const account = createMemoryAccount();
  const here = openBrowser(account, NOBODY);
  let who = NOBODY;
  let gone = 0;
  const all: string[] = [];
  const owners = new Map<string, string>();
  const pick = (): string | undefined => all[random.under(all.length)];
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  for (let i = 0; i < STEPS; i += 1) {
    const id = pick();
    const what = random.under(13);
    // Each may be refused or offline. Only who sees what is in question.
    const attempt = async (work: () => Promise<unknown>): Promise<void> =>
      void (await work().catch(() => {}));
    if (what < 2) {
      who = PEOPLE[random.under(PEOPLE.length)]!;
      here.signIn(who);
    } else if (what < 5) {
      const made = await here.puzzles.create(drawn(["CAT"]));
      all.push(made);
      if (who.account !== null && who.mayStart) owners.set(made, who.account);
    } else if (what === 5) here.online.is = !here.online.is;
    else if (what === 6) here.tell(random.chance(0.5) ? "look" : "online");
    else if (what === 7) {
      for (const puzzle of [...account.puzzles.keys()])
        if (random.chance(0.5)) account.puzzles.delete(puzzle);
    } else if (id !== undefined) {
      if (what === 12) {
        const stored = await here.puzzles.open(id).catch(() => null);
        if (stored !== null) {
          const copy = await here.puzzles.create(stored.document, id);
          all.push(copy);
          const owner = owners.get(id);
          if (owner !== undefined) owners.set(copy, owner);
        }
      }
      if (what === 8) await attempt(() => here.puzzles.remove(id));
      if (what === 9) await attempt(() => here.puzzles.restore(id));
      if (what === 10) await attempt(() => here.puzzles.saveToAccount(id));
      if (what === 11) {
        const stored = await here.device.open(id);
        if (stored !== null)
          await here.puzzles.save(id, drawn(["DOG"]), stored.revision);
      }
    }
    if (random.chance(0.5)) await settle();

    const at = `schedule ${seed}, step ${i}`;
    for (const row of await here.device.rows()) {
      if (row.account?.gone) gone += 1;
      const owner = row.account?.owner;
      if (owners.has(row.id)) expect(owner, at).toBe(owners.get(row.id));
      else if (owner !== undefined) owners.set(row.id, owner);
    }
    for (const [puzzle, { owner }] of account.puzzles)
      expect(owner, at).toBe(owners.get(puzzle));
    const shown = [
      ...(await here.puzzles.list()),
      ...(await here.puzzles.listDeleted()),
    ];
    for (const puzzle of shown)
      if (owners.has(puzzle.id))
        expect(who.account, at).toBe(owners.get(puzzle.id));
    for (const puzzle of all)
      if (owners.has(puzzle) && owners.get(puzzle) !== who.account)
        expect(
          await here.puzzles.open(puzzle).catch(() => null),
          at,
        ).toBeNull();
  }
  here.puzzles.close();
  return { owned: owners.size, gone };
}

describe("one browser and several people", () => {
  it("INV-S10: a puzzle that ever had an owner is never shown to anyone else", async () => {
    let [owned, gone] = [0, 0];
    for (let seed = 1; seed <= SCHEDULES; seed += 1) {
      const lived = await share(seed);
      owned += lived.owned;
      gone += lived.gone;
    }
    // The schedules do reach puzzles with an owner, and ones their account lost.
    expect(owned).toBeGreaterThan(SCHEDULES);
    expect(gone).toBeGreaterThan(SCHEDULES);
  }, 60_000);
});
