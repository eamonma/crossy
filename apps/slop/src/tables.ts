// The maker's three tables, and how a job is held (design/slop/ARCHITECTURE.md sections 1 and 5). The row
// in `slop_jobs` is the claim, and `leased_until` is the hold on it: a time only its holder set, so a
// write that names it is refused to anyone whose lease has run out or been taken over. Every time here is
// the database's, so two machines cannot disagree about one.
//
// The role reads `slop_asks` and nothing else that is not its own (INV-7).
import type { Pool, QueryResultRow } from "pg";
import type { Asked, CallRecord, Failure, Step, Work } from "@crossy/slop";
import { NEW_WORK, spent } from "@crossy/slop";
import { SLOP_LIMITS } from "@crossy/protocol";
import type { Shown, State } from "./shown";
import { reached } from "./spending";
import type { SpendingCode } from "./spending";

const LEASE = "clock_timestamp() + interval '20 seconds'";
/** A whole puzzle. An ask older than this fails, taken up or not. */
export const PUZZLE_MS = 3 * 60_000;
const TOO_OLD = `a.asked_at <= clock_timestamp() - interval '${PUZZLE_MS} milliseconds'`;
const IS_FREE =
  "(j.leased_until is null or j.leased_until <= clock_timestamp())";
const KEPT = "interval '1 day'";

/** What a call counts for, as the API counts it. */
const COST = `coalesce(usd, (tokens_in * ${SLOP_LIMITS.unpricedUsd.in}
  + tokens_out * ${SLOP_LIMITS.unpricedUsd.out}) / 1000000)`;
const DAY_AGO = `clock_timestamp() - interval '${SLOP_LIMITS.dayMs} milliseconds'`;
/** The first moment of this month, UTC. */
const MONTH = "date_trunc('month', clock_timestamp(), 'UTC')";

/** As the database takes it: jsonb has no place for a null character or half of a pair. */
const json = (value: unknown): string =>
  JSON.stringify(value, (_, one: unknown) =>
    typeof one === "string" ? one.replaceAll("\0", "").toWellFormed() : one,
  );

export interface Try {
  readonly n: number;
  readonly mask: readonly string[];
}
/** What to save when a step has ended. */
export interface Saved extends Shown {
  readonly work: Work;
  readonly end:
    | { readonly state: State }
    | { readonly state: "done"; readonly document: unknown }
    | { readonly state: "failed"; readonly failed: Failure["why"] | "refused" };
}

/** A job this maker holds. Each write renews the lease, and is refused once the lease is lost. */
export interface Held {
  readonly askId: string;
  readonly asked: Asked;
  /** The last step saved, and every call that was paid for since. */
  readonly work: Work;
  readonly state: State;
  /** How often the step in hand was started. */
  readonly tries: Readonly<Partial<Record<Step, number>>>;
  /** How many patterns were tried before. */
  readonly tried: number;
  /** How long is left of the three minutes, when it was taken up. */
  readonly leftMs: number;
  /** What calls used that `work` does not know of: their maker died with them in hand. */
  readonly lostUsd: number;
  /** Fires when the lease is lost, or the ask has ended: stopped, or its account gone. */
  readonly over: AbortSignal;
  renew(): Promise<void>;
  /** Each of these is false when the job is no longer to be worked on, and then it wrote nothing. */
  begin(step: Step, tries: number): Promise<boolean>;
  addTries(tries: readonly Try[]): Promise<boolean>;
  save(saved: Saved): Promise<boolean>;
  /**
   * Write a call down before it is made, at the most it could cost, so that no end of a maker leaves it off
   * the count. The row's id, or why the call is not to be made: the job is over, or the month is.
   */
  pay(
    step: Step,
    model: string,
    most: number,
  ): Promise<{ readonly id: string } | "over" | "monthFull">;
  /** Correct it, as soon as what it cost is known, whoever has the job by now. */
  paid(id: string, call: CallRecord): Promise<void>;
  /** Give the lease back. With `tries`, that is how often the step in hand counts as started. */
  release(tries?: Held["tries"]): Promise<void>;
}

export interface Tables {
  /** Take up the oldest ask that nobody holds: one that was begun and left, before one that is new. */
  claim(): Promise<Held | null>;
  /** End every ask that is too old and not in another's hands. Their ids. */
  failOld(): Promise<string[]>;
  beat(): Promise<void>;
  /**
   * What has come to be true of the day's money or the month's and was not told yet, with how many puzzles
   * it went on. Each once in a day or a month, whichever maker asks.
   */
  news(): Promise<
    readonly { readonly code: SpendingCode; readonly puzzles: number }[]
  >;
  /** Clear what is kept no longer: a day after an ask ended, and at once when its words were erased. */
  tidy(): Promise<number>;
}

export function openTables(pool: Pool): Tables {
  const rows = async <T extends QueryResultRow>(
    sql: string,
    values: unknown[] = [],
  ): Promise<T[]> => (await pool.query<T>(sql, values)).rows;
  type Claimed = { ask_id: string; lease: string };

  const takeUp = async (): Promise<Claimed | undefined> => {
    const [left] = await rows<Claimed>(
      `with free as (
         select j.ask_id from slop_jobs j join slop_asks a using (ask_id)
          where a.ended_at is null and not ${TOO_OLD} and j.finished_at is null and ${IS_FREE}
          order by a.asked_at, j.ask_id limit 1 for update of j skip locked)
       update slop_jobs j set leased_until = ${LEASE} from free where j.ask_id = free.ask_id
       returning j.ask_id, j.leased_until::text as lease`,
    );
    if (left !== undefined) return left;
    const [fresh] = await rows<Claimed>(
      `insert into slop_jobs (ask_id, state, leased_until)
       select a.ask_id, 'words', ${LEASE} from slop_asks a
        where a.ended_at is null and not ${TOO_OLD}
          and not exists (select 1 from slop_jobs j where j.ask_id = a.ask_id)
        order by a.asked_at, a.ask_id limit 1
       on conflict do nothing
       returning ask_id, leased_until::text as lease`,
    );
    return fresh;
  };

  return {
    async claim() {
      const claimed = await takeUp();
      if (claimed === undefined) return null;
      const [row] = await rows<{
        words: string | null;
        size: Asked["size"];
        level: Asked["level"];
        work: Work | null;
        state: State;
        tries: Held["tries"];
        tried: number;
        left: number;
        used: number;
      }>(
        `select a.words, a.size, a.level, j.work, j.state, j.tries_by_step as tries,
                jsonb_array_length(j.patterns) as tried,
                (${PUZZLE_MS} - extract(epoch from clock_timestamp() - a.asked_at) * 1000)::float8 as left,
                (select coalesce(sum(usd), 0)::float8 from slop_calls c where c.ask_id = $1) as used
           from slop_jobs j join slop_asks a using (ask_id) where j.ask_id = $1`,
        [claimed.ask_id],
      );
      // Erased, or gone with its waiting room, in the moment since.
      if (row === undefined || row.words === null) return null;
      const { words, size, level, state, tries, tried, left, used } = row;
      const work = row.work ?? NEW_WORK;
      return hold(pool, claimed.lease, {
        askId: claimed.ask_id,
        asked: { words, size, level },
        work,
        state,
        tries,
        tried,
        leftMs: left,
        lostUsd: Math.max(0, used - spent(work)),
      });
    },

    async failOld() {
      const failed = "'failed', 'unfinished', clock_timestamp()";
      const ended = await Promise.all([
        rows<{ ask_id: string }>(
          `insert into slop_jobs (ask_id, state, failed, finished_at)
           select a.ask_id, ${failed} from slop_asks a
            where a.ended_at is null and ${TOO_OLD}
              and not exists (select 1 from slop_jobs j where j.ask_id = a.ask_id)
           on conflict do nothing returning ask_id`,
        ),
        rows<{ ask_id: string }>(
          `update slop_jobs j set (state, failed, finished_at) = row(${failed}), leased_until = null
             from slop_asks a
            where a.ask_id = j.ask_id and a.ended_at is null and ${TOO_OLD}
              and j.finished_at is null and ${IS_FREE}
           returning j.ask_id`,
        ),
      ]);
      return ended.flat().map((row) => row.ask_id);
    },

    async beat() {
      await rows(
        `insert into slop_maker (beat_at) values (clock_timestamp())
         on conflict (one) do update set beat_at = excluded.beat_at`,
      );
    },

    async news() {
      const [now] = await rows<{
        told: Partial<Record<SpendingCode, string>>;
        at: Date;
        month_began: Date;
        day: number;
        month: number;
        day_puzzles: number;
        month_puzzles: number;
      }>(
        `select m.told, clock_timestamp() as at, ${MONTH} as month_began, s.* from slop_maker m, (
           select coalesce(sum(${COST}) filter (where at > ${DAY_AGO}), 0)::float8 as day,
                  coalesce(sum(${COST}) filter (where at >= ${MONTH}), 0)::float8 as month,
                  (count(distinct ask_id) filter (where at > ${DAY_AGO}))::int as day_puzzles,
                  (count(distinct ask_id) filter (where at >= ${MONTH}))::int as month_puzzles
             from slop_calls where at > ${DAY_AGO} or at >= ${MONTH}) s`,
      );
      if (now === undefined) return [];
      const { told, at } = now;
      const since = {
        day: at.getTime() - SLOP_LIMITS.dayMs,
        month: now.month_began.getTime(),
      };
      const fresh = reached(now).filter(
        ({ code, of }) => !(Date.parse(told[code] ?? "") >= since[of]),
      );
      if (fresh.length === 0) return [];
      const saying = Object.fromEntries(
        fresh.map(({ code }) => [code, at.toISOString()]),
      );
      // Another maker that saw the same has said it, and then there is nothing to change.
      const said = await rows(
        "update slop_maker set told = told || $1::jsonb where told = $2::jsonb returning one",
        [json(saying), json(told)],
      );
      return said.length === 0
        ? []
        : fresh.map(({ code, of }) => ({
            code,
            puzzles: now[`${of}_puzzles`],
          }));
    },

    async tidy() {
      const cleared = await Promise.all([
        pool.query(
          `update slop_jobs j set work = null, patterns = '[]' from slop_asks a
            where a.ask_id = j.ask_id and a.ended_at < clock_timestamp() - ${KEPT}
              and (j.work is not null or j.patterns <> '[]')`,
        ),
        // The words are erased when their account is deleted, and what was made of them says as much. A
        // finished job must have a document, so there a JSON null stands where the puzzle was.
        pool.query(
          `update slop_jobs j set title = null, idea = null, turned = null, work = null,
                  document = case when j.state = 'done' then 'null'::jsonb end
             from slop_asks a
            where a.ask_id = j.ask_id and a.words is null
              and (num_nonnulls(j.title, j.idea, j.turned, j.work) > 0 or j.document <> 'null')`,
        ),
      ]);
      return cleared.reduce((sum, { rowCount }) => sum + (rowCount ?? 0), 0);
    },
  };
}

function hold(
  pool: Pool,
  claimed: string,
  facts: Omit<
    Held,
    | "over"
    | "renew"
    | "begin"
    | "addTries"
    | "save"
    | "pay"
    | "paid"
    | "release"
  >,
): Held {
  const { askId } = facts;
  const over = new AbortController();
  /** What `leased_until` was last set to. Null once it is lost or given back. */
  let lease: string | null = claimed;
  let turn: Promise<unknown> = Promise.resolve();

  /** One at a time, since each write changes the lease that the next one has to name. */
  const inTurn = <T>(act: () => Promise<T>): Promise<T> => {
    const mine = turn.then(act);
    turn = mine.catch(() => {});
    return mine;
  };
  /** `sets` may use $3 and on. False when the lease is lost, or the ask has ended and that matters. */
  const change = async (
    sets: readonly string[],
    values: readonly unknown[],
    {
      whileRunning = true,
      until = LEASE,
    }: { readonly whileRunning?: boolean; readonly until?: string } = {},
  ): Promise<boolean> => {
    if (lease === null || (whileRunning && over.signal.aborted)) return false;
    const { rows } = await pool.query<{ lease: string | null; ended: boolean }>(
      `update slop_jobs j set ${[`leased_until = ${until}`, ...sets].join(", ")}
        where j.ask_id = $1 and j.leased_until = $2::timestamptz and j.leased_until > clock_timestamp()
          ${whileRunning ? "and exists (select 1 from slop_asks a where a.ask_id = j.ask_id and a.ended_at is null)" : ""}
       returning j.leased_until::text as lease,
         exists (select 1 from slop_asks a where a.ask_id = j.ask_id and a.ended_at is not null) as ended`,
      [askId, lease, ...values],
    );
    const [row] = rows;
    if (row !== undefined) {
      lease = row.lease;
      if (row.ended || lease === null) over.abort();
      return true;
    }
    // Either the ask has ended, and the lease is still held, or the lease is another's.
    if (whileRunning) await change([], [], { whileRunning: false });
    else lease = null;
    over.abort();
    return false;
  };

  return {
    ...facts,
    over: over.signal,
    renew: () =>
      inTurn(async () => {
        await change([], [], { whileRunning: false });
      }),
    begin: (step, tries) =>
      inTurn(() => change(["tries_by_step = $3"], [json({ [step]: tries })])),
    addTries: (tries) =>
      inTurn(() =>
        change(["patterns = j.patterns || $3::jsonb"], [json(tries)]),
      ),
    save: ({ work, end, ...shown }) => {
      const isOver = end.state === "done" || end.state === "failed";
      const columns: Record<string, unknown> = {
        ...shown,
        mask: shown.mask === null ? null : json(shown.mask),
        work: json(work),
        tries_by_step: "{}",
        state: end.state,
        failed: end.state === "failed" ? end.failed : null,
        document: end.state === "done" ? json(end.document) : null,
      };
      return inTurn(() =>
        change(
          [
            ...Object.keys(columns).map((name, i) => `${name} = $${i + 3}`),
            ...(isOver ? ["finished_at = clock_timestamp()"] : []),
          ],
          Object.values(columns),
          isOver ? { until: "null" } : {},
        ),
      );
    },
    pay: (step, model, most) =>
      inTurn(async () => {
        const { rows } = await pool.query<{
          lease: string | null;
          id: string | null;
        }>(
          `with held as (
             update slop_jobs j set leased_until = ${LEASE}
              where j.ask_id = $1 and j.leased_until = $2::timestamptz and j.leased_until > clock_timestamp()
                and exists (select 1 from slop_asks a where a.ask_id = j.ask_id and a.ended_at is null)
             returning leased_until),
           begun as (
             insert into slop_calls
               (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd)
             select $1, $3, $4, 0, 0, 0, 0, 'begun', $5::numeric from held
              where (select coalesce(sum(${COST}), 0) from slop_calls where at >= ${MONTH})
                    + $5::numeric <= ${SLOP_LIMITS.monthStopUsd}
             returning call_id)
           select (select leased_until::text from held) as lease, (select call_id::text from begun) as id`,
          [askId, lease, step, model, most],
        );
        const { lease: held, id } = rows[0]!;
        if (held === null) {
          // The lease is lost or the ask has ended, and this says which to whoever listens.
          await change([], []);
          return "over";
        }
        lease = held;
        return id === null ? "monthFull" : { id };
      }),
    paid: (id, call) =>
      inTurn(async () => {
        const { rows } = await pool.query<{ lease: string }>(
          `with corrected as (
             update slop_calls
                set tokens_in = $3, tokens_out = $4, tokens_cached = $5, ms = $6, ended = $7, usd = $8
              where call_id = $9),
           held as (
             update slop_jobs set leased_until = ${LEASE},
                    work = jsonb_set(coalesce(work, $10), '{calls}', coalesce(work, $10) -> 'calls' || $11)
              where ask_id = $1 and leased_until = $2::timestamptz and leased_until > clock_timestamp()
             returning leased_until)
           select leased_until::text as lease from held`,
          [
            askId,
            lease,
            call.tokensIn,
            call.tokensOut,
            call.tokensCached,
            call.ms,
            call.ended,
            call.usd,
            id,
            json(NEW_WORK),
            json(call),
          ],
        );
        lease = rows[0]?.lease ?? null;
        if (lease === null) over.abort();
      }),
    release: (tries) =>
      inTurn(async () => {
        await change(
          tries === undefined ? [] : ["tries_by_step = $3"],
          tries === undefined ? [] : [json(tries)],
          { whileRunning: false, until: "null" },
        );
      }),
  };
}
