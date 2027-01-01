// The endings of Slop's puzzles, the maker's own table, and how one being made is held (design/slop/ARCHITECTURE.md
// section 2a). It is work of its own, after the puzzle's: it has a lease, a deadline and a limit of its own, and
// whatever becomes of it the puzzle is as it was.
//
// INV-6: the API reads a show once its game is completed, and nothing else of this. That there is one, or that one
// is being made, is in no other table and in no log but by the ask's id.
import type { Pool, QueryResultRow } from "pg";
import { SLOP_LIMITS } from "@crossy/protocol";
import { NEW_ENDING, subjectOf } from "@crossy/slop";
import type {
  CallRecord,
  EndingStep,
  EndingWork,
  Subject,
  Work,
} from "@crossy/slop";
import { holdLease, IS_FREE, json, LEASE } from "./lease";
import type { Lease } from "./lease";
import { COST, DAY_AGO, MONTH } from "./spending";

const { dayUsd, monthUsd, puzzleUsd, endingMs } = SLOP_LIMITS;
const TOO_OLD = `a.ended_at <= clock_timestamp() - interval '${endingMs} milliseconds'`;
/** An account that is gone took its words with it, and the puzzle with no ending is as good. */
const WANTED =
  "exists (select 1 from slop_asks a where a.ask_id = j.ask_id and a.words is not null)";
const KEPT = "interval '1 day'";

/** As the API has it: nobody's ask is written while this is held, so what there is room for stays true. */
const LOCK_ASKING =
  "select pg_advisory_xact_lock(hashtextextended('slop_asking', 0))";
/** What the puzzles that are running may still use, and one more: they go first. */
const PUZZLES_FIRST = `${puzzleUsd} + (select coalesce(sum(greatest(${puzzleUsd} - used, 0)), 0) from (
  select (select coalesce(sum(${COST}), 0) from slop_calls c where c.ask_id = r.ask_id) as used
    from slop_asks r where r.ended_at is null) running)`;
const spentSince = (time: string): string =>
  `(select coalesce(sum(${COST}), 0) from slop_calls where at >= ${time})`;
const FITS = `${spentSince(DAY_AGO)} + ${PUZZLES_FIRST} + $5::numeric <= ${dayUsd}
  and ${spentSince(MONTH)} + ${PUZZLES_FIRST} + $5::numeric <= ${monthUsd}`;

/** An ending this maker holds. Each write renews the lease, and is refused once the lease is lost. */
export interface HeldEnding extends Pick<
  Lease<EndingStep>,
  "over" | "renew" | "begin" | "paid" | "release"
> {
  readonly askId: string;
  /** Null when the puzzle it is for cannot be read any more. */
  readonly subject: Subject | null;
  readonly work: EndingWork;
  readonly tries: Readonly<Partial<Record<EndingStep, number>>>;
  readonly leftMs: number;
  /** What calls used that `work` does not know of. */
  readonly lostUsd: number;
  /** False when it is no longer to be worked on, and then nothing was written. */
  save(work: EndingWork): Promise<boolean>;
  /** As a puzzle's. `noRoom`: what is left is for puzzles. */
  pay(
    step: EndingStep,
    model: string,
    most: number,
  ): Promise<{ readonly id: string } | "over" | "noRoom">;
}

export interface Endings {
  /** Take up an ending that was begun and left, or that of the puzzle that landed first and has none. */
  claim(): Promise<HeldEnding | null>;
  /** End those that are out of time and in nobody's hands, with the best there is. Their asks. */
  finishOld(): Promise<string[]>;
  tidy(): Promise<number>;
}

export function openEndings(pool: Pool): Endings {
  const rows = async <T extends QueryResultRow>(
    sql: string,
    values: unknown[] = [],
  ): Promise<T[]> => (await pool.query<T>(sql, values)).rows;
  type Claimed = { puzzle_id: string; ask_id: string; lease: string };

  const takeUp = async (): Promise<Claimed | undefined> => {
    const [left] = await rows<Claimed>(
      `with free as (
         select j.puzzle_id from slop_endings j join slop_asks a using (ask_id)
          where j.finished_at is null and a.words is not null and not ${TOO_OLD} and ${IS_FREE}
          order by a.ended_at, j.puzzle_id limit 1 for update of j skip locked)
       update slop_endings j set leased_until = ${LEASE} from free where j.puzzle_id = free.puzzle_id
       returning j.puzzle_id, j.ask_id, j.leased_until::text as lease`,
    );
    if (left !== undefined) return left;
    const [fresh] = await rows<Claimed>(
      `insert into slop_endings (puzzle_id, ask_id, leased_until)
       select a.puzzle_id, a.ask_id, ${LEASE} from slop_asks a
        where a.stages_ending and a.ended_how = 'landed' and a.words is not null and not ${TOO_OLD}
          and not exists (select 1 from slop_endings j where j.puzzle_id = a.puzzle_id)
        order by a.ended_at, a.ask_id limit 1
       on conflict do nothing
       returning puzzle_id, ask_id, leased_until::text as lease`,
    );
    return fresh;
  };

  return {
    async claim() {
      const claimed = await takeUp();
      if (claimed === undefined) return null;
      const { ask_id: askId, puzzle_id: puzzleId } = claimed;
      const [row] = await rows<{
        words: string | null;
        kept: boolean;
        puzzle: Work | null;
        work: EndingWork | null;
        tries: HeldEnding["tries"];
        left: number;
        used: number;
      }>(
        `select a.words, coalesce(a.words_private, false) as kept, p.work as puzzle, j.work,
                j.tries_by_step as tries,
                (${endingMs} - extract(epoch from clock_timestamp() - a.ended_at) * 1000)::float8 as left,
                (select coalesce(sum(usd), 0)::float8 from slop_calls c
                  where c.ask_id = $2 and c.step in ('ideas', 'stage', 'again')) as used
           from slop_endings j join slop_asks a using (ask_id) left join slop_jobs p using (ask_id)
          where j.puzzle_id = $1`,
        [puzzleId, askId],
      );
      if (row === undefined || row.words === null) return null;
      const { words, kept, puzzle, tries, left, used } = row;
      const work = row.work ?? NEW_ENDING;
      const lease = holdLease<EndingStep>(
        pool,
        {
          ...{ table: "slop_endings", key: "puzzle_id", id: puzzleId },
          ...{ wanted: WANTED, fresh: NEW_ENDING },
        },
        claimed.lease,
      );
      return {
        ...{ askId, work, tries, leftMs: left },
        subject: puzzle === null ? null : subjectOf({ words, kept }, puzzle),
        lostUsd: Math.max(0, used - usedBy(work)),
        over: lease.over,
        renew: lease.renew,
        begin: lease.begin,
        paid: lease.paid,
        release: lease.release,
        save: (saved) => {
          const isOver = saved.next === "done";
          const show = isOver && saved.show !== null ? json(saved.show) : null;
          return lease.save({ work: json(saved), show }, isOver);
        },
        pay: (step, model, most) =>
          lease.pay({ askId, step, model, most }, FITS, "noRoom", LOCK_ASKING),
      };
    },

    async finishOld() {
      const ended = await rows<{ ask_id: string }>(
        `update slop_endings j set finished_at = clock_timestamp(), leased_until = null,
                show = case when ${WANTED} then nullif(j.work -> 'show', 'null'::jsonb) end
          where j.finished_at is null and ${IS_FREE}
            and not exists (select 1 from slop_asks a
                             where a.ask_id = j.ask_id and a.words is not null and not ${TOO_OLD})
         returning j.ask_id`,
      );
      return ended.map((row) => row.ask_id);
    },

    async tidy() {
      // The ideas say what was typed. The show is the puzzle's, and stays for whoever plays it.
      const { rowCount } = await pool.query(
        `update slop_endings j set work = null
          where j.finished_at is not null and j.work is not null
            and (j.finished_at < clock_timestamp() - ${KEPT} or not ${WANTED})`,
      );
      return rowCount ?? 0;
    },
  };
}

export const usedBy = (work: {
  readonly calls: readonly CallRecord[];
}): number => work.calls.reduce((sum, { usd }) => sum + usd, 0);
