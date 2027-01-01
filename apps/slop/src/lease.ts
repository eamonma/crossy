// How work is held (design/slop/ARCHITECTURE.md section 1). The row is the claim, and `leased_until` is the hold on
// it: a time only its holder set, so a write that names it is refused to anyone whose lease has run out or been
// taken over. Every time here is the database's.
//
// What calls are on the count is here too, since each is written down before it is made, under the lease.
import type { Pool, PoolClient } from "pg";
import type { CallRecord } from "@crossy/slop";

export const LEASE = "clock_timestamp() + interval '20 seconds'";
export const IS_FREE =
  "(j.leased_until is null or j.leased_until <= clock_timestamp())";

/** As the database takes it: jsonb has no place for a null character or half of a pair. */
export const json = (value: unknown): string =>
  JSON.stringify(value, (_, one: unknown) =>
    typeof one === "string" ? one.replaceAll("\0", "").toWellFormed() : one,
  );

interface Row {
  readonly table: "slop_jobs" | "slop_endings";
  readonly key: "ask_id" | "puzzle_id";
  readonly id: string;
  /** In SQL, of the row `j`: whether it is still to be worked on. */
  readonly wanted: string;
  /** What `work` is until a step has been saved. */
  readonly fresh: { readonly calls: readonly CallRecord[] };
}
interface Call<Step> {
  readonly askId: string;
  readonly step: Step;
  readonly model: string;
  readonly most: number;
}
interface Changing {
  /** False for a write that is to be made though the work is no longer wanted. */
  readonly whileWanted?: boolean;
  readonly until?: string;
}

export interface Lease<Step extends CallRecord["step"]> {
  /** Fires when the lease is lost, or the work is no longer wanted. */
  readonly over: AbortSignal;
  /** One at a time, since each write changes the lease that the next one has to name. */
  inTurn<T>(act: () => Promise<T>): Promise<T>;
  /** `sets` may use $3 and on. False when the lease is lost, or the work is not wanted and that matters. */
  change(
    sets: readonly string[],
    values: readonly unknown[],
    how?: Changing,
  ): Promise<boolean>;
  renew(): Promise<void>;
  begin(step: Step, tries: number): Promise<boolean>;
  /** Columns by name. `isOver`: nothing more will be written, and the lease goes. */
  save(
    columns: Readonly<Record<string, unknown>>,
    isOver: boolean,
  ): Promise<boolean>;
  /**
   * Write a call down at the most it could cost, where `fits` is true in SQL, with $5 for that most. `full` is
   * the answer where it is not. `first` is run before, on the same connection and in one transaction with it.
   */
  pay<Full extends string>(
    call: Call<Step>,
    fits: string,
    full: Full,
    first?: string,
  ): Promise<{ readonly id: string } | "over" | Full>;
  /** Correct it, as soon as what it cost is known, whoever has the work by now. */
  paid(id: string, call: CallRecord): Promise<void>;
  /** Give the lease back. With `tries`, that is how often the step in hand counts as started. */
  release(tries?: Readonly<Partial<Record<Step, number>>>): Promise<void>;
}

export function holdLease<Step extends CallRecord["step"]>(
  pool: Pool,
  { table, key, id: rowId, wanted, fresh }: Row,
  claimed: string,
): Lease<Step> {
  const over = new AbortController();
  /** What `leased_until` was last set to. Null once it is lost or given back. */
  let lease: string | null = claimed;
  let turn: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(act: () => Promise<T>): Promise<T> => {
    const mine = turn.then(act);
    turn = mine.catch(() => {});
    return mine;
  };
  const isHeld = `j.${key} = $1 and j.leased_until = $2::timestamptz and j.leased_until > clock_timestamp()`;
  const change: Lease<Step>["change"] = async (
    sets,
    values,
    { whileWanted = true, until = LEASE } = {},
  ) => {
    if (lease === null || (whileWanted && over.signal.aborted)) return false;
    const { rows } = await pool.query<{
      lease: string | null;
      wanted: boolean;
    }>(
      `update ${table} j set ${[`leased_until = ${until}`, ...sets].join(", ")}
        where ${isHeld} ${whileWanted ? `and ${wanted}` : ""}
       returning j.leased_until::text as lease, ${wanted} as wanted`,
      [rowId, lease, ...values],
    );
    const [row] = rows;
    if (row !== undefined) {
      lease = row.lease;
      if (!row.wanted || lease === null) over.abort();
      return true;
    }
    // Either the work is not wanted, and the lease is still held, or the lease is another's.
    if (whileWanted) await change([], [], { whileWanted: false });
    else lease = null;
    over.abort();
    return false;
  };
  /** Together where something has to come first, and by itself where nothing has. */
  const together = async <T>(
    first: string | undefined,
    act: (on: Pool | PoolClient) => Promise<T>,
  ): Promise<T> => {
    if (first === undefined) return act(pool);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(first);
      const done = await act(client);
      await client.query("commit");
      client.release();
      return done;
    } catch (error) {
      // Closed and not given back, so that nothing of it is left open.
      client.release(true);
      throw error;
    }
  };

  return {
    over: over.signal,
    inTurn,
    change,
    renew: () =>
      inTurn(async () => {
        await change([], [], { whileWanted: false });
      }),
    begin: (step, tries) =>
      inTurn(() => change(["tries_by_step = $3"], [json({ [step]: tries })])),
    save: (columns, isOver) => {
      const all = { ...columns, tries_by_step: "{}" };
      return inTurn(() =>
        change(
          [
            ...Object.keys(all).map((name, i) => `${name} = $${i + 3}`),
            ...(isOver ? ["finished_at = clock_timestamp()"] : []),
          ],
          Object.values(all),
          isOver ? { until: "null" } : {},
        ),
      );
    },
    pay: ({ askId, step, model, most }, fits, full, first) =>
      inTurn(async () => {
        const { rows } = await together(first, (on) =>
          on.query<{ lease: string | null; id: string | null }>(
            `with held as (
               update ${table} j set leased_until = ${LEASE}
                where ${isHeld} and ${wanted}
               returning leased_until),
             begun as (
               insert into slop_calls
                 (ask_id, step, model, tokens_in, tokens_out, tokens_cached, ms, ended, usd)
               select $6, $3, $4, 0, 0, 0, 0, 'begun', $5::numeric from held
                where ${fits}
               returning call_id)
             select (select leased_until::text from held) as lease, (select call_id::text from begun) as id`,
            [rowId, lease, step, model, most, askId],
          ),
        );
        const { lease: held, id } = rows[0]!;
        if (held === null) {
          // The lease is lost or the work is not wanted, and this says which to whoever listens.
          await change([], []);
          return "over";
        }
        lease = held;
        return id === null ? full : { id };
      }),
    paid: (id, call) =>
      inTurn(async () => {
        const { rows } = await pool.query<{ lease: string }>(
          `with corrected as (
             update slop_calls
                set tokens_in = $3, tokens_out = $4, tokens_cached = $5, ms = $6, ended = $7, usd = $8
              where call_id = $9),
           held as (
             update ${table} j set leased_until = ${LEASE},
                    work = jsonb_set(coalesce(work, $10), '{calls}', coalesce(work, $10) -> 'calls' || $11)
              where ${isHeld}
             returning leased_until)
           select leased_until::text as lease from held`,
          [
            rowId,
            lease,
            call.tokensIn,
            call.tokensOut,
            call.tokensCached,
            call.ms,
            call.ended,
            call.usd,
            id,
            json(fresh),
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
          { whileWanted: false, until: "null" },
        );
      }),
  };
}
