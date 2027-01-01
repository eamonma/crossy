// Where the maker is put together and started. The one place that reads the environment.
import { Pool } from "pg";
import { SLOP_LIMITS } from "@crossy/protocol";
import { openBuilder, readWordStore, stills } from "@crossy/slop/node";
import { NotSet, readConfig } from "./config";
import { openEndings } from "./endings";
import { startHealth } from "./health";
import { fault, note } from "./log";
import { startMaker } from "./maker";
import type { Maker } from "./maker";
import { openModel } from "./model";
import { openTables } from "./tables";

let maker: Maker | null = null;
let isEnding = false;

/** With no database to give a job back to there is nothing to wait for. Its lease runs out by itself. */
const LONGEST_END_MS = 8_000;

/** Give back every job and go. The time a deploy allows is short, so nothing in hand is waited for. */
async function end(why: string, code: number): Promise<void> {
  if (isEnding) return;
  isEnding = true;
  note("ending", { why });
  setTimeout(() => process.exit(code), LONGEST_END_MS).unref();
  try {
    await maker?.stop({ blameless: code === 0 });
  } catch (error) {
    fault("ending", error);
  } finally {
    process.exit(code);
  }
}

async function main(): Promise<void> {
  const config = readConfig(process.env);
  await startHealth(config.port, () => maker?.beatAt ?? null);
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 6,
    // A query that never comes back would hold up every later write of its job.
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
  });
  pool.on("error", (error) => fault("pool", error));
  const words = await readWordStore();
  const grids = openBuilder(
    words.packed,
    2,
    () => void end("aThreadStopped", 1),
  );
  // Told to stop while the words were being read.
  if (isEnding) return;
  const { puzzleUsd, endingUsd } = SLOP_LIMITS;
  maker = startMaker(openTables(pool), openEndings(pool), {
    model: openModel(config),
    grids,
    words,
    stills,
    settings: { models: config.models, puzzleUsd, endingUsd },
  });
  note("started", { port: config.port });
}

// Node would print the error's own message, which can quote a puzzle (INV-S11).
for (const event of ["uncaughtException", "unhandledRejection"] as const)
  process.on(event, (error: unknown) => {
    fault(event, error);
    void end(event, 1);
  });
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => void end(signal, 0));

main().catch((error: unknown) => {
  if (error instanceof NotSet) console.error(error.message);
  else fault("start", error);
  process.exit(1);
});
