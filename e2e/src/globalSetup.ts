// Before the first test: the run's Postgres, migrated (postgres.ts). With no Docker the specs that need no
// backend still run, and the first that does fails saying so.

import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { stopContainer } from "@crossy/db/testing";
import { runMigrations } from "./harness";
import { addressOf, MIGRATED, run, URL_KEY, WHY_NOT_KEY } from "./postgres";

export default async function globalSetup(): Promise<() => Promise<void>> {
  let container;
  try {
    container = await new PostgreSqlContainer("postgres:16-alpine")
      // Several workers may run at once, each with two or three services and their pools.
      .withCommand(["postgres", "-c", "max_connections=500"])
      .start();
  } catch (error) {
    process.env[WHY_NOT_KEY] = String(error);
    return () => Promise.resolve();
  }
  const url = container.getConnectionUri();
  await run(url, `create database ${MIGRATED}`);
  await runMigrations(addressOf(url, MIGRATED));
  process.env[URL_KEY] = url;
  return () => stopContainer(container);
}
