// Before anyone writes, every entry has a job. A board that is hard by accident is hard in the wrong
// place, so the shape a level asks for is laid out here and the clues are written to it.
import { levelFaults } from "@crossy/protocol";
import type { Got, SlopLevel, SlopSize } from "@crossy/protocol";
import { maskOf } from "./grids";
import { numbersFrom } from "./random";
import type { Board, Entry, Job } from "./work";

/** How the small model should do with a clue that does its job. */
export const PLANNED: Readonly<Record<Job, Got>> = {
  "WAY IN": "once",
  STEADY: "letters",
  STRETCH: "letters",
  JOKE: "letters",
  TOUGH: "hard",
};

interface Mix {
  /** Shares of all the entries. What is left is a way in. */
  readonly steady: number;
  readonly far: number;
  /** Tough entries: how many are joined, and how many there are, by size. */
  readonly tough: Readonly<
    Record<SlopSize, readonly [joined: number, all: number]>
  >;
}
// The least a level allows is not aimed at: some clues will miss their jobs, and there has to be room.
const MIX: Readonly<Record<SlopLevel, Mix>> = {
  easy: { steady: 0.1, far: 0.08, tough: { 9: [0, 0], 15: [0, 0] } },
  medium: { steady: 0.2, far: 0.24, tough: { 9: [0, 0], 15: [0, 0] } },
  hard: { steady: 0.12, far: 0.12, tough: { 9: [6, 6], 15: [9, 14] } },
};
const JOKES = 0.05;
const TRIES = 500;

/** A 9 by 9 has four parts and a 15 by 15 nine; an entry is in the part that holds its middle square. */
export function partOf(
  { cells }: Pick<Entry, "cells">,
  size: SlopSize,
): number {
  const parts = size === 9 ? 2 : 3;
  const middle = cells[Math.floor(cells.length / 2)]!;
  const at = (n: number): number => Math.floor((n * parts) / size);
  return at(Math.floor(middle / size)) * parts + at(middle % size);
}

const isFar = (job: Job | undefined): boolean =>
  job === "STRETCH" || job === "JOKE" || job === "TOUGH";

/** An ordinary word can be read two ways. A name is known or it is not. */
const canBeTough = (e: Entry): boolean =>
  !e.name && !e.fewKnow && !e.theme && e.letters.length <= 11;

/**
 * How well an entry would take a tough clue. A word with one meaning, or a set of initials, comes at once
 * however it is clued. One with many meanings can be hidden, and so can several words run together.
 */
export const toughness = (e: Entry): number =>
  Math.min(e.turns, 8) +
  (e.written?.includes(" ") === true ? 5 : 0) +
  Math.min(e.letters.length, 8) * 0.5;

export interface Plan {
  readonly jobs: Record<string, Job>;
  /** How well the board takes the level, to choose between boards by. */
  readonly worth: number;
}

export const planJobs = (
  board: Board,
  size: SlopSize,
  level: SlopLevel,
  seed: number,
): Record<string, Job> => planBoard(board, size, level, seed).jobs;

export function planBoard(
  board: Board,
  size: SlopSize,
  level: SlopLevel,
  seed: number,
): Plan {
  const { entries } = board;
  const by = new Map(entries.map((e) => [e.id, e]));
  const rand = numbersFrom(seed);
  const mix = MIX[level];
  const mask = maskOf(board.rows);
  const names = new Set(entries.filter((e) => e.fewKnow).map((e) => e.id));
  const shuffled = (list: readonly Entry[]): Entry[] =>
    list
      .map((e) => ({ e, at: rand() }))
      .sort((a, b) => a.at - b.at)
      .map(({ e }) => e);

  /** Those that would take a tough clue best come first, but not always in one order. */
  const byToughness = (list: readonly Entry[]): Entry[] =>
    list
      .map((e) => ({ e, at: toughness(e) + rand() * 6 }))
      .sort((a, b) => b.at - a.at)
      .map(({ e }) => e);

  const attempt = (): Map<string, Job> => {
    const jobs = new Map<string, Job>();
    const crossesFar = (e: Entry): boolean =>
      e.crosses.some((id) => isFar(jobs.get(id)));

    const [joined, all] = mix.tough[size];
    const able = byToughness(entries.filter(canBeTough));
    const knot = able.slice(0, joined > 0 ? 1 : 0);
    for (const e of knot)
      for (const other of byToughness(e.crosses.map((id) => by.get(id)!)))
        if (knot.length < joined && canBeTough(other) && !knot.includes(other))
          knot.push(other);
    for (const e of knot) jobs.set(e.id, "TOUGH");
    for (const e of able) {
      if ([...jobs.values()].length >= all) break;
      if (!jobs.has(e.id) && !crossesFar(e)) jobs.set(e.id, "TOUGH");
    }

    // The theme is what the board is about, so its clues play where they can.
    for (const e of shuffled(entries.filter((e) => e.theme && !e.fewKnow)))
      if (!crossesFar(e)) jobs.set(e.id, "JOKE");
    let far =
      Math.max(1, Math.round(mix.far * entries.length)) -
      [...jobs.values()].filter((j) => j === "JOKE").length;
    let jokes = Math.round(JOKES * entries.length) - 1;
    for (const e of shuffled(entries)) {
      if (far <= 0) break;
      if (jobs.has(e.id) || e.name || e.fewKnow || crossesFar(e)) continue;
      const joke = jokes > 0 && e.letters.length > 4;
      jobs.set(e.id, joke ? "JOKE" : "STRETCH");
      if (joke) jokes -= 1;
      far -= 1;
    }
    let steady = Math.round(mix.steady * entries.length);
    for (const e of shuffled(entries)) {
      if (steady <= 0) break;
      if (jobs.has(e.id) || e.fewKnow || e.name) continue;
      jobs.set(e.id, "STEADY");
      steady -= 1;
    }
    for (const e of entries) if (!jobs.has(e.id)) jobs.set(e.id, "WAY IN");
    return jobs;
  };

  const score = (jobs: ReadonlyMap<string, Job>): number => {
    const got = new Map([...jobs].map(([id, job]) => [id, PLANNED[job]]));
    const faults = levelFaults({ mask, got, names }, size)[level];
    const waysIn = new Map<number, number>();
    const far = new Map<number, number>();
    let thin = 0;
    for (const e of entries) {
      const part = partOf(e, size);
      const job = jobs.get(e.id)!;
      waysIn.set(part, (waysIn.get(part) ?? 0) + (job === "WAY IN" ? 1 : 0));
      far.set(part, (far.get(part) ?? 0) + (isFar(job) ? 1 : 0));
      const help = e.crosses.filter((id) => jobs.get(id) === "WAY IN").length;
      if (isFar(job) && help * 2 < e.crosses.length) thin += 1;
    }
    const spread = Math.max(...far.values()) - Math.min(...far.values());
    const tough = entries.filter((e) => jobs.get(e.id) === "TOUGH");
    const able =
      tough.reduce((sum, e) => sum + toughness(e), 0) /
      Math.max(1, tough.length);
    return (
      Math.min(3, ...waysIn.values()) * 2 +
      able * 1.5 -
      thin * 0.7 -
      (level === "hard" ? 0 : spread * 0.7) -
      faults.length * 100
    );
  };

  let best = attempt();
  let top = score(best);
  for (let i = 1; i < TRIES; i += 1) {
    const jobs = attempt();
    const value = score(jobs);
    if (value > top) [best, top] = [jobs, value];
  }
  return {
    jobs: Object.fromEntries(entries.map((e) => [e.id, best.get(e.id)!])),
    worth: top,
  };
}
