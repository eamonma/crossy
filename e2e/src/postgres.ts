// One Postgres for a run, with a database of its own for each spec that stands the services up.
// globalSetup.ts starts it before the first test and stops it after the last: a container that comes or
// goes is a change of network to every browser on the machine, which drops what it was loading, and leaves
// a page blank for good (net::ERR_NETWORK_CHANGED).

import { randomUUID } from "node:crypto";
import pg from "pg";

/** What the workers, which are processes of their own, are told. */
export const URL_KEY = "E2E_POSTGRES_URL";
export const WHY_NOT_KEY = "E2E_POSTGRES_WHY_NOT";
/** The database that every other is a copy of. */
export const MIGRATED = "migrated";

export function addressOf(url: string, database: string): string {
  const address = new URL(url);
  address.pathname = `/${database}`;
  return address.href;
}

export async function run(url: string, statement: string): Promise<void> {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await db.query(statement);
  } finally {
    await db.end();
  }
}

/** A database nobody else has, with every migration in it. Returns its address. */
export async function newDatabase(): Promise<string> {
  const url = process.env[URL_KEY];
  if (url === undefined)
    throw new Error(
      `No Postgres. This spec needs a running Docker, and is never skipped for want of it. ${process.env[WHY_NOT_KEY] ?? ""}`,
    );
  const name = `spec_${randomUUID().replaceAll("-", "")}`;
  await run(url, `create database ${name} template ${MIGRATED}`);
  return addressOf(url, name);
}
