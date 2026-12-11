// The play is one position: the board is read off where the log is drawn, by the function a
// scrub uses, so no smoothing can move one against the other (ENDGAME-SURFACE.md section 2.3).
// These hold that without a browser, over synthetic rooms and a log laid out like the real one,
// and hold the web's rule to the requirements every platform's pacing must meet (section 2.2).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { endgameFixture } from "../demo/endgameFixtures";
import { indexWords, logRows, pickRowSeconds } from "./logRows";
import {
  boardAt,
  buildSchedule,
  buildTrack,
  drawnAt,
  litCells,
  locate,
  PLAY,
  playSecondAt,
  rowCrossed,
  rowNearest,
  RUN_UP,
  sampleSchedule,
  skipAhead,
  stepRow,
  wordsIn,
} from "./pace";
import type { Leg } from "./pace";
import { buildPlayLog } from "./playLog";
import { renderPicks } from "./sentences";
import type { WirePick } from "./wire";

// These tests assert on every sampled frame of a whole play. They take a few hundred
// milliseconds each alone and more than ten times that on a CI runner testing every package at
// once, where the default five seconds is not enough.
vi.setConfig({ testTimeout: 60_000 });

const ROOMS = ["four", "seven", "big", "solo", "sittings"];
const STEP = 1 / 240;
const H = PLAY.SMOOTH / 2;

function stage(
  key: string,
  rowSeconds: (pick: WirePick) => number = pickRowSeconds,
) {
  const fixture = endgameFixture(key);
  const names = new Map(fixture.members.map((m) => [m.userId, m.name]));
  const log = buildPlayLog(fixture.keystrokes);
  const picks = renderPicks(fixture.picks, (id) => names.get(id) ?? null);
  const rows = logRows(
    log,
    fixture.keystrokes.rows,
    picks,
    indexWords(fixture.puzzle.acrossClues, fixture.puzzle.downClues),
    rowSeconds,
  );
  const schedule = buildSchedule(rows, log);
  // A log like the real one: word rows 44 px tall, sentences 92.
  const centres: number[] = [];
  let top = 300;
  for (const row of rows) {
    const h = row.kind === "pick" ? 92 : 44;
    centres.push(top + h / 2);
    top += h;
  }
  const track = buildTrack(schedule, centres);
  const draw = (u: number) => drawnAt(schedule, log, track, centres, u);
  const samples = [];
  for (let u = -0.5; u <= schedule.total + 0.5; u += STEP)
    samples.push({ u, ...draw(u) });
  return { fixture, rows, log, schedule, centres, track, draw, samples };
}

const cache = new Map<string, ReturnType<typeof stage>>();
const room = (key: string): ReturnType<typeof stage> => {
  const hit = cache.get(key);
  if (hit) return hit;
  const built = stage(key);
  cache.set(key, built);
  return built;
};

// Every room is sampled at 240 Hz over its whole play, some tens of thousands of positions.
// That is built once here, under its own allowance, so no test is charged for it: on a loaded
// CI runner the first test to ask used to run out its five seconds.
beforeAll(() => {
  for (const key of ROOMS) room(key);
}, 120_000);

/**
 * In motion the board is what a scrub shows at that place. The one exception is the instant
 * the log starts to leave a pick it rested on, still on its centre, where the place alone
 * cannot tell the board before the lead-in from the board after: there it is the pick's moment.
 */
function expectReadOffLog(
  st: ReturnType<typeof stage>,
  d: { y: number; pos: number },
): void {
  if (d.pos === boardAt(st.schedule, st.log, st.centres, d.y)) return;
  const { row, f } = locate(st.centres, d.y);
  expect(f).toBe(1);
  expect(Math.abs(st.centres[row]! - d.y)).toBeLessThan(1e-6);
  expect(st.rows[row]!.kind).toBe("pick");
  expect(d.pos).toBe(st.schedule.at[row]);
}

/** Pick rows with part of their lead-in on their own leg. */
const ownLeadIns = (st: ReturnType<typeof stage>): number[] =>
  st.rows.flatMap((row, i) =>
    row.kind === "pick" &&
    st.schedule.legs[i]!.phases.some((p) => p.kind === "real")
      ? [i]
      : [],
  );

const realPhases = (leg: Leg) => leg.phases.filter((p) => p.kind === "real");

describe("the fixtures are the rooms the brief asks for", () => {
  it("a 21 by 21 with about 1,900 keystrokes, a solo game, two sittings, seven mixed picks", () => {
    const big = room("big");
    expect(big.fixture.puzzle.cols).toBe(21);
    expect(big.log.count).toBeGreaterThan(1500);
    expect(big.log.count).toBeLessThan(2400);
    expect(room("solo").fixture.members).toHaveLength(1);
    expect(
      room("sittings").rows.some(
        (r) => r.kind === "pick" && r.pick.pick.kind === "break",
      ),
    ).toBe(true);
    const seven = room("seven").rows.filter((r) => r.kind === "pick");
    expect(seven).toHaveLength(7);
    expect(
      new Set(seven.map((r) => (r.kind === "pick" ? r.pick.pick.kind : "")))
        .size,
    ).toBe(7);
  });

  it("every fixture pick is one this build can say", () => {
    for (const key of ROOMS) {
      const st = room(key);
      expect(st.rows.filter((r) => r.kind === "pick")).toHaveLength(
        st.fixture.picks.length,
      );
    }
  });
});

describe("the log's path", () => {
  it("every row takes time to arrive", () => {
    for (const key of ROOMS)
      for (const leg of room(key).schedule.legs)
        expect(leg.arrive).toBeGreaterThan(leg.start);
  });

  it("never runs backwards, never steps, and rests exactly on a pick's row", () => {
    for (const key of ROOMS) {
      const st = room(key);
      const { legs } = st.schedule;
      const fastest = Math.max(
        ...legs.map(
          (leg, i) =>
            (st.centres[i]! -
              (i === 0 ? st.centres[0]! - RUN_UP : st.centres[i - 1]!)) /
            (leg.arrive - leg.start),
        ),
      );
      // One assertion a room, not two a sample: the smallest and the largest step it took.
      let least = Infinity;
      let most = -Infinity;
      for (let k = 1; k < st.samples.length; k++) {
        const dy = st.samples[k]!.y - st.samples[k - 1]!.y;
        if (dy < least) least = dy;
        if (dy > most) most = dy;
      }
      expect(least).toBeGreaterThanOrEqual(-1e-6);
      expect(most).toBeLessThanOrEqual(fastest * STEP + 1e-6);
      legs.forEach((leg, i) => {
        if (leg.depart - leg.arrive < PLAY.SMOOTH) return;
        for (const u of [
          leg.arrive + H,
          (leg.arrive + leg.depart) / 2,
          leg.depart - H,
        ]) {
          expect(st.track.rest(u)).toBe(i);
          expect(st.track.y(u)).toBeCloseTo(st.centres[i]!, 6);
        }
      });
      // It ends on the last row, half a window after the schedule does.
      expect(st.track.y(st.schedule.total + H)).toBeCloseTo(
        st.centres[st.centres.length - 1]!,
        6,
      );
    }
  });

  it("has no lag: at a steady speed it is exactly where the schedule puts it", () => {
    const st = room("big");
    const { legs } = st.schedule;
    let checked = 0;
    // Three word rows in a row at one speed: the middle of the middle one is on the path.
    for (let i = 2; i < legs.length - 1; i++) {
      const gaps = [i - 1, i, i + 1].map((k) => ({
        px: st.centres[k]! - st.centres[k - 1]!,
        s: legs[k]!.arrive - legs[k]!.start,
        still: legs[k]!.depart - legs[k]!.arrive,
      }));
      const speed = gaps[1]!.px / gaps[1]!.s;
      if (gaps.some((g) => g.still > 0 || Math.abs(g.px / g.s - speed) > 1e-6))
        continue;
      const u = (legs[i]!.start + legs[i]!.arrive) / 2;
      expect(st.track.y(u)).toBeCloseTo(
        (st.centres[i - 1]! + st.centres[i]!) / 2,
        6,
      );
      checked += 1;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("the board and the log are one position", () => {
  it("a word's last letter lands as its row's centre reaches the line", () => {
    for (const key of ROOMS) {
      const st = room(key);
      let checked = 0;
      st.rows.forEach((row, i) => {
        if (row.kind !== "word") return;
        const need = st.log.indexAt(st.schedule.at[i]!);
        // The play second the line reaches this row's centre.
        let lo = -1;
        let hi = st.schedule.total + 1;
        for (let k = 0; k < 60; k++) {
          const mid = (lo + hi) / 2;
          if (st.track.y(mid) >= st.centres[i]!) hi = mid;
          else lo = mid;
        }
        expect(st.log.indexAt(st.draw(hi - 1e-4).pos)).toBeLessThan(need);
        expect(st.log.indexAt(st.draw(hi + 1e-4).pos)).toBeGreaterThanOrEqual(
          need,
        );
        checked += 1;
      });
      expect(checked).toBeGreaterThan(5);
    }
  });

  it("a row is in full ink on the frame its last letter lands, not before", () => {
    for (const key of ROOMS) {
      const st = room(key);
      for (const d of st.samples) {
        const inked = rowCrossed(st.centres, d.y);
        // Every word row the line has reached has all its letters on the board.
        if (inked >= 0 && st.rows[inked]!.kind === "word")
          expect(st.log.indexAt(d.pos)).toBeGreaterThanOrEqual(
            st.log.indexAt(st.schedule.at[inked]!),
          );
        // And the next word row's last letter has not landed while its row is still below.
        const next = inked + 1;
        if (next < st.rows.length && st.rows[next]!.kind === "word")
          expect(st.log.indexAt(d.pos)).toBeLessThan(
            Math.max(1, st.log.indexAt(st.schedule.at[next]!)),
          );
      }
    }
  });

  it("the first square is on the board while its sentence rests on the line", () => {
    for (const key of ROOMS) {
      const st = room(key);
      expect(st.rows[0]!.kind).toBe("pick");
      const leg = st.schedule.legs[0]!;
      const need = st.log.indexAt(st.schedule.at[0]!);
      // Not before the row is at rest, so it is seen landing; on the board from then on.
      expect(st.log.indexAt(st.draw(leg.arrive).pos)).toBeLessThan(need);
      expect(st.log.indexAt(st.draw(leg.depart - H).pos)).toBe(need);
    }
  });

  it("in motion the board is a function of the drawn log alone; at rest, of the row's own leg", () => {
    let leadIns = 0;
    for (const key of ROOMS) {
      const st = room(key);
      const own = new Set(ownLeadIns(st));
      leadIns += own.size;
      const first = new Map<number, number>();
      const last = new Map<number, number>();
      let parted = 0;
      for (const d of st.samples) {
        // The schedule's own clock would not do: it parts from the drawn log at every change
        // of speed, which is what this rule is here to prevent.
        const byClock = sampleSchedule(st.schedule, st.log, d.u).pos;
        if (st.log.indexAt(byClock) !== st.log.indexAt(d.pos)) parted += 1;
        if (d.rest < 0) {
          // Play shows what a scrub shows at that place.
          expectReadOffLog(st, d);
          continue;
        }
        const whole = st.schedule.at[d.rest]!;
        if (!own.has(d.rest)) {
          expect(d.pos).toBe(whole);
          expect(boardAt(st.schedule, st.log, st.centres, d.y, 1.5)).toBe(
            whole,
          );
        } else {
          // The row sits on the line; the board plays up to its moment and no further.
          expect(d.y).toBeCloseTo(st.centres[d.rest]!, 6);
          expect(d.pos).toBeLessThanOrEqual(whole);
          expect(d.pos).toBeGreaterThanOrEqual(last.get(d.rest) ?? 0);
          if (!first.has(d.rest)) first.set(d.rest, d.pos);
          last.set(d.rest, d.pos);
        }
      }
      expect(parted).toBeGreaterThan(0);
      for (const i of own) {
        // It starts where the approach left the board, and ends on what a scrub shows there.
        const leg = st.schedule.legs[i]!;
        const approach = st.draw(leg.arrive + H - 1e-6).pos;
        expect(st.draw(leg.arrive + H).pos).toBeCloseTo(approach, 6);
        expect(first.get(i)! - approach).toBeGreaterThanOrEqual(0);
        expect(first.get(i)! - approach).toBeLessThan(0.5);
        expect(last.get(i)).toBe(st.schedule.at[i]);
      }
    }
    expect(leadIns).toBeGreaterThan(0);
  });

  it("a log a hair past a pick's centre is still on it: its lead-in is not skipped", () => {
    // The path is an average of sums and can land 1e-11 px past a centre it is coming to
    // rest on. Read as the next row's start, the board would show the pick's whole lead-in
    // for one frame and then take it back.
    for (const key of ROOMS) {
      const st = room(key);
      for (const i of ownLeadIns(st)) {
        const c = st.centres[i]!;
        const on = boardAt(st.schedule, st.log, st.centres, c);
        expect(on).toBeLessThan(st.schedule.at[i]!);
        expect(boardAt(st.schedule, st.log, st.centres, c + 1e-9)).toBe(on);
        // A real step past it is the next row's travel.
        expect(
          boardAt(st.schedule, st.log, st.centres, c + 0.01),
        ).toBeGreaterThanOrEqual(st.schedule.at[i]!);
      }
    }
  });

  it("leaving a pick, the board is never behind the pick's moment", () => {
    // At its centre a pick that played its lead-in has two boards: before and after. In the
    // instant the log starts to leave, the board must be the one after.
    for (const key of ROOMS) {
      const st = room(key);
      for (const i of ownLeadIns(st)) {
        const leg = st.schedule.legs[i]!;
        const whole = st.schedule.at[i]!;
        for (const du of [-1e-6, 0, 1e-9, 1e-6, 1e-3, H / 2, H])
          expect(st.draw(leg.depart - H + du).pos).toBeGreaterThanOrEqual(
            whole,
          );
        // Arriving, it is still the board before.
        expect(st.draw(leg.arrive + H / 2).pos).toBeLessThan(whole);
      }
    }
  });

  it("a pick's lead-in on its own leg starts once the row is at rest", () => {
    for (const key of ROOMS) {
      const st = room(key);
      for (const i of ownLeadIns(st)) {
        const leg = st.schedule.legs[i]!;
        for (const p of realPhases(leg))
          expect(p.u0).toBeGreaterThanOrEqual(leg.arrive + H - 1e-9);
      }
    }
  });

  it("the board never runs backwards through a play", () => {
    for (const key of ROOMS) {
      const st = room(key);
      let before = -1;
      for (const d of st.samples) {
        expect(d.pos).toBeGreaterThanOrEqual(before - 1e-9);
        before = d.pos;
      }
      expect(before).toBe(st.log.count);
    }
  });

  it("a scrub never runs the board backwards, and a row at rest shows its moment", () => {
    for (const key of ["four", "seven"]) {
      const st = room(key);
      let before = -1;
      const end = st.centres[st.centres.length - 1]!;
      for (let y = st.centres[0]! - RUN_UP; y <= end; y += 0.5) {
        const pos = boardAt(st.schedule, st.log, st.centres, y, 1.5);
        expect(pos).toBeGreaterThanOrEqual(before);
        before = pos;
      }
      st.centres.forEach((c, i) => {
        expect(locate(st.centres, c)).toEqual({ row: i, f: 1 });
        expect(boardAt(st.schedule, st.log, st.centres, c + 0.4, 1.5)).toBe(
          st.schedule.at[i],
        );
      });
    }
  });

  it("play starts from where the log sits: a row at rest from its arrival", () => {
    const st = room("four");
    st.centres.forEach((c, i) => {
      expect(playSecondAt(st.schedule, st.centres, c)).toBe(
        st.schedule.legs[i]!.arrive,
      );
    });
    // Between two rows, that far along the next row's travel.
    const leg = st.schedule.legs[3]!;
    const mid = (st.centres[2]! + st.centres[3]!) / 2;
    expect(playSecondAt(st.schedule, st.centres, mid)).toBeCloseTo(
      (leg.start + leg.arrive) / 2,
      9,
    );
  });
});

describe("what any platform's pacing must do (ENDGAME-SURFACE.md section 2.2)", () => {
  it("1. a lead-in plays at the speed it happened, up to a cap; past it, it speeds up evenly", () => {
    let capped = 0;
    let plain = 0;
    for (const key of ROOMS) {
      const st = room(key);
      st.rows.forEach((row) => {
        if (row.kind !== "pick") return;
        // Every live stretch of this pick's lead-in, over all the rows inside it.
        const from = row.pick.pick.playFromSeconds;
        const live = st.schedule.legs
          .flatMap((leg) => realPhases(leg))
          .filter(
            (p) =>
              p.a >= from - 1e-9 &&
              p.b <= row.pick.pick.atSeconds + 1e-9 &&
              p.b - p.a <= PLAY.DEAD_AIR,
          );
        if (live.length === 0) return;
        const real = live.reduce((n, p) => n + (p.b - p.a), 0);
        const played = live.reduce((n, p) => n + (p.u1 - p.u0), 0);
        if (real <= PLAY.LEAD_CAP) {
          for (const p of live) expect(p.u1 - p.u0).toBeCloseTo(p.b - p.a, 9);
          plain += 1;
        } else {
          expect(played).toBeCloseTo(PLAY.LEAD_CAP, 6);
          const rate = played / real;
          for (const p of live)
            expect((p.u1 - p.u0) / (p.b - p.a)).toBeCloseTo(rate, 6);
          capped += 1;
        }
      });
    }
    expect(plain).toBeGreaterThan(0);
    expect(capped).toBeGreaterThan(0);
  });

  it("2. a pick holds long enough to read its sentence, and never less than the floor", () => {
    for (const key of ROOMS) {
      const st = room(key);
      st.rows.forEach((row, i) => {
        if (row.kind !== "pick") return;
        const leg = st.schedule.legs[i]!;
        const hold = leg.depart - leg.arrive;
        expect(hold).toBeGreaterThanOrEqual(PLAY.MIN_HOLD - 1e-9);
        expect(hold).toBeGreaterThanOrEqual(
          wordsIn(row.pick.text) / PLAY.READ_RATE - 1e-9,
        );
        // And at least TAIL after its lead-in has played.
        const lead = realPhases(leg);
        const played = lead.length > 0 ? lead[lead.length - 1]!.u1 : leg.arrive;
        expect(leg.depart - played).toBeGreaterThanOrEqual(PLAY.TAIL - 1e-9);
      });
    }
  });

  it("3. routine words pass quickly, and their total is bounded however many there are", () => {
    for (const key of ROOMS) {
      const st = room(key);
      const approaches = st.rows.flatMap((row, i) => {
        if (row.kind !== "word") return [];
        return st.schedule.legs[i]!.phases.filter(
          (p) => p.kind === "order",
        ).map((p) => p.u1 - p.u0);
      });
      const routine = approaches.filter((s) => s < PLAY.QUIET_RUN - 1e-9);
      for (const s of routine)
        expect(s).toBeLessThanOrEqual(PLAY.WORD_DWELL + 1e-9);
      expect(routine.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(
        Math.max(
          PLAY.ROUTINE_BUDGET,
          PLAY.DWELL_MIN * st.rows.filter((r) => r.kind === "word").length,
        ) + 1e-6,
      );
    }
    // The 21 by 21 is what the budget is for: its dwell is under the flat one.
    const big = room("big");
    const words = big.rows.filter((r) => r.kind === "word").length;
    expect(words * PLAY.WORD_DWELL).toBeGreaterThan(PLAY.ROUTINE_BUDGET);
  });

  it("3. letters land in typing order", () => {
    const st = room("four");
    let before = 0;
    for (const d of st.samples) {
      const index = st.log.indexAt(d.pos);
      expect(index).toBeGreaterThanOrEqual(before);
      before = index;
    }
  });

  it("4. silence is run through, never waited out", () => {
    // The four-person room stops for 9 minutes and the two-sitting room has gaps of minutes:
    // no single stretch of play with nothing landing lasts longer than a hold.
    for (const key of ["four", "sittings"]) {
      const st = room(key);
      const longestHold = Math.max(
        ...st.schedule.legs.map((leg) => leg.depart - leg.arrive),
      );
      for (const leg of st.schedule.legs)
        for (const p of leg.phases) {
          if (p.kind === "hold") continue;
          expect(p.u1 - p.u0).toBeLessThanOrEqual(
            Math.max(PLAY.LEAD_CAP, longestHold) + 1e-9,
          );
          // A real gap of a minute or more inside a lead-in takes about a second.
          if (p.kind === "real" && p.b - p.a > 60)
            expect(p.u1 - p.u0).toBeLessThanOrEqual(PLAY.QUIET_RUN + 1e-9);
        }
    }
    const quiet = room("four");
    const gap = quiet.rows.findIndex(
      (r, i) => i > 0 && r.t - quiet.rows[i - 1]!.t >= PLAY.QUIET,
    );
    expect(gap).toBeGreaterThan(0);
    const leg = quiet.schedule.legs[gap]!;
    expect(leg.arrive - leg.start).toBeLessThanOrEqual(
      PLAY.QUIET_RUN + PLAY.LEAD_CAP + 1e-9,
    );
  });

  it("5. what is lit belongs to the row under the line: a pick's squares while its sentence rests there", () => {
    for (const key of ROOMS) {
      const st = room(key);
      // Through a whole play the lit set is litCells of the row at rest, and nothing else
      // enters into it.
      let litFrames = 0;
      for (const d of st.samples) {
        const lit = litCells(d.rest < 0 ? undefined : st.rows[d.rest]);
        if (d.rest < 0) expect(lit).toEqual([]);
        else {
          const row = st.rows[d.rest]!;
          // Only a pick or the end row ever rests during play; a word row passes.
          expect(row.kind).not.toBe("word");
          if (row.kind === "pick") {
            expect(lit).toBe(row.pick.pick.cells);
            // Never lit while another row is on the line: the line is on this row's centre.
            expect(d.y).toBeCloseTo(st.centres[d.rest]!, 6);
            litFrames += 1;
          } else expect(lit).toEqual([]);
        }
      }
      expect(litFrames).toBeGreaterThan(0);
      st.rows.forEach((row, i) => {
        if (row.kind !== "pick") return;
        const leg = st.schedule.legs[i]!;
        // Lit from the row coming to rest until it leaves.
        expect(st.track.rest(leg.arrive + H)).toBe(i);
        expect(st.track.rest(leg.depart - H)).toBe(i);
        // Not before: while the log is still travelling to the row, nothing of it is lit,
        // however much of its lead-in has already played on the rows before it.
        expect(st.track.rest(leg.arrive + H - 1e-6)).toBe(-1);
        expect(st.track.rest(leg.depart - H + 1e-6)).not.toBe(i);
        // The lead-in that plays under the resting sentence is lit for all of it.
        for (const p of realPhases(leg)) {
          expect(st.track.rest(p.u0)).toBe(i);
          expect(st.track.rest((p.u0 + p.u1) / 2)).toBe(i);
          expect(st.track.rest(p.u1)).toBe(i);
        }
      });
    }
  });

  it("5. under a finger the same function lights the row at rest: a word's squares, none for the end", () => {
    const st = room("seven");
    const word = st.rows.find((r) => r.kind === "word")!;
    expect(litCells(word)).toEqual(
      word.kind === "word" ? word.words.flatMap((w) => w.cells) : [],
    );
    expect(litCells(st.rows[st.rows.length - 1])).toEqual([]);
    expect(litCells(undefined)).toEqual([]);
    // A vote has no squares, and lights none.
    const pick = st.rows.find((r) => r.kind === "pick")!;
    if (pick.kind === "pick")
      expect(
        litCells({
          ...pick,
          pick: { ...pick.pick, pick: { ...pick.pick.pick, cells: [] } },
        }),
      ).toEqual([]);
  });

  it("6. a whole play lands around a minute", () => {
    const totals = ROOMS.map((key) => room(key).schedule.total);
    for (const total of totals) expect(total).toBeLessThan(100);
    // The 15 by 15 rooms are the typical game.
    for (const key of ["four", "seven", "sittings"]) {
      expect(room(key).schedule.total).toBeGreaterThan(30);
      expect(room(key).schedule.total).toBeLessThan(90);
    }
  });

  it("7. play stops at rest on the finished board", () => {
    for (const key of ROOMS) {
      const st = room(key);
      const end = st.draw(st.schedule.total + H);
      expect(end.pos).toBe(st.log.count);
      expect(end.y).toBeCloseTo(st.centres[st.centres.length - 1]!, 6);
      expect(st.log.placed[st.log.count]).toBe(st.fixture.letters.size);
    }
  });
});

describe("where a pick's row sits is one function, and pacing does not depend on it", () => {
  // The rule under trial: a pick's row sits where its lead-in starts, so nothing its sentence
  // describes happens on the board before the sentence is at rest. Not adopted. These hold
  // that adopting it is the body of `pickRowSeconds` and nothing else: with the other
  // placement injected, the same schedule builder gives a sound play.
  const atLeadIn = (pick: WirePick): number => pick.playFromSeconds;

  it("today a pick's row sits at its moment", () => {
    for (const key of ROOMS)
      for (const row of room(key).rows)
        if (row.kind === "pick") expect(row.t).toBe(row.pick.pick.atSeconds);
  });

  it("sat at its lead-in's start, the whole lead-in plays under the resting sentence", () => {
    let moved = 0;
    let withLeadIn = 0;
    for (const key of ROOMS) {
      const st = stage(key, atLeadIn);
      const today = room(key);
      // The rows are the same rows; only where the picks sit has changed.
      expect(st.rows).toHaveLength(today.rows.length);
      if (
        st.rows.some(
          (r, i) => r.kind !== today.rows[i]!.kind || r.t !== today.rows[i]!.t,
        )
      )
        moved += 1;
      let lastMoment = 0;
      st.rows.forEach((row, i) => {
        if (row.kind !== "pick") return;
        const leg = st.schedule.legs[i]!;
        const { atSeconds, playFromSeconds } = row.pick.pick;
        expect(row.t).toBe(playFromSeconds);
        const from = Math.max(lastMoment, playFromSeconds);
        lastMoment = atSeconds;
        // Nothing of the lead-in is on the board until the sentence is at rest.
        const arriving = st.log.indexAt(st.draw(leg.arrive + H - 1e-6).pos);
        expect(arriving).toBeLessThanOrEqual(st.log.landedBy(from));
        // While it rests, the board plays up to the pick's moment and holds there.
        expect(st.draw(leg.depart - H).pos).toBe(st.schedule.at[i]);
        expect(st.log.indexAt(st.schedule.at[i]!)).toBe(
          st.log.landedBy(atSeconds),
        );
        // Every stretch of the lead-in is on the pick's own leg, inside its rest.
        const own = realPhases(leg);
        if (atSeconds > from) {
          withLeadIn += 1;
          expect(own[0]!.a).toBeCloseTo(from, 9);
          expect(own[own.length - 1]!.b).toBeCloseTo(atSeconds, 9);
          for (const p of own) {
            expect(st.track.rest(p.u0)).toBe(i);
            expect(st.track.rest(p.u1)).toBe(i);
          }
        }
        // And no row before it plays any of it.
        for (let k = 0; k < i; k++)
          for (const p of realPhases(st.schedule.legs[k]!))
            expect(p.b).toBeLessThanOrEqual(from + 1e-9);
      });
    }
    expect(moved).toBeGreaterThan(0);
    expect(withLeadIn).toBeGreaterThan(0);
  });

  it("sat there, the play is still one position, runs forward, lights by the row at rest, and ends on the finished board", () => {
    for (const key of ROOMS) {
      const st = stage(key, atLeadIn);
      for (const leg of st.schedule.legs)
        expect(leg.arrive).toBeGreaterThan(leg.start);
      let before = -1;
      for (const d of st.samples) {
        expect(d.pos).toBeGreaterThanOrEqual(before - 1e-9);
        before = d.pos;
        if (d.rest < 0) expectReadOffLog(st, d);
        else expect(st.rows[d.rest]!.kind).not.toBe("word");
      }
      expect(before).toBe(st.log.count);
      st.rows.forEach((row, i) => {
        if (row.kind !== "pick") return;
        const leg = st.schedule.legs[i]!;
        expect(leg.depart - leg.arrive).toBeGreaterThanOrEqual(
          PLAY.MIN_HOLD - 1e-9,
        );
        expect(litCells(st.rows[st.track.rest(leg.arrive + H)])).toBe(
          row.pick.pick.cells,
        );
      });
    }
  });

  it("only what lands at a pick's very moment waits for its arrival", () => {
    const st = room("seven");
    // The opening sits at its own keystroke with no lead-in: that keystroke waits for the row.
    const opening = st.schedule.legs[0]!;
    expect(realPhases(opening)).toHaveLength(0);
    expect(st.log.indexAt(opening.phases[0]!.b)).toBeLessThan(
      st.log.indexAt(st.schedule.at[0]!),
    );
    // A pick at no keystroke (a vote closes between two) holds nothing back: every keystroke
    // before it lands on the way in.
    const i = st.rows.findIndex((r) => r.kind === "pick" && r.t > 0);
    const row = st.rows[i]!;
    if (row.kind !== "pick") throw new Error("no pick");
    const between = row.pick.pick.atSeconds - 1e-3;
    const vote = {
      ...row,
      t: between,
      pick: {
        ...row.pick,
        pick: {
          ...row.pick.pick,
          atSeconds: between,
          playFromSeconds: between,
          cells: [],
        },
      },
    };
    const rows = [...st.rows.slice(0, i), vote, ...st.rows.slice(i + 1)];
    const schedule = buildSchedule(rows, st.log);
    const approach = schedule.legs[i]!.phases[0]!;
    expect(approach.kind).toBe("order");
    expect(st.log.indexAt(approach.b)).toBe(st.log.indexAt(schedule.at[i]!));
  });
});

describe("controls", () => {
  it("a tap during play ends the hold under the line, or jumps to the next pick's arrival", () => {
    const st = room("seven");
    const picks = st.rows.flatMap((r, i) => (r.kind === "pick" ? [i] : []));
    const second = st.schedule.legs[picks[1]!]!;
    // Mid-hold: on to the end of the hold.
    expect(
      skipAhead(st.schedule, st.rows, (second.arrive + second.depart) / 2),
    ).toBe(second.depart);
    // Between holds: on to the next pick's arrival.
    const third = st.schedule.legs[picks[2]!]!;
    expect(skipAhead(st.schedule, st.rows, second.depart + 0.01)).toBe(
      third.arrive,
    );
    // After the last pick has been left: the end.
    const lastPick = st.schedule.legs[picks[picks.length - 1]!]!;
    expect(skipAhead(st.schedule, st.rows, lastPick.depart + 1e-6)).toBe(
      st.schedule.total,
    );
    // It always moves forward.
    for (let u = 0; u < st.schedule.total; u += 0.37)
      expect(skipAhead(st.schedule, st.rows, u)).toBeGreaterThan(u);
  });

  it("steps form a ring through the picks and the end row", () => {
    const st = room("seven");
    const picks = st.rows.flatMap((r, i) => (r.kind === "pick" ? [i] : []));
    const end = st.rows.length - 1;
    // From rest on the end row: forward is the first pick, back is the last.
    expect(stepRow(st.rows, end, 1)).toBe(picks[0]);
    expect(stepRow(st.rows, end, -1)).toBe(picks[picks.length - 1]);
    // Through the picks in order, then the end row.
    let at = end;
    const seen: number[] = [];
    for (let k = 0; k <= picks.length; k++) {
      at = stepRow(st.rows, at, 1);
      seen.push(at);
    }
    expect(seen).toEqual([...picks, end]);
    // From a word row between two picks: the neighbours.
    const between = picks[1]! + 1;
    expect(st.rows[between]!.kind).toBe("word");
    expect(stepRow(st.rows, between, 1)).toBe(picks[2]);
    expect(stepRow(st.rows, between, -1)).toBe(picks[1]);
    // Back from the first pick: the end row.
    expect(stepRow(st.rows, picks[0]!, -1)).toBe(end);
  });

  it("the row in full ink: nearest at rest, last crossed in play", () => {
    const centres = [100, 144, 236];
    expect(rowNearest(centres, 120)).toBe(0);
    expect(rowNearest(centres, 123)).toBe(1);
    expect(rowCrossed(centres, 99)).toBe(-1);
    expect(rowCrossed(centres, 143.9)).toBe(0);
    expect(rowCrossed(centres, 144)).toBe(1);
  });
});
