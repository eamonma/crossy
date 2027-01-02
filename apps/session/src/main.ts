// Runtime composition root for the session service (DESIGN.md §3, §6, §8). This is the
// ONLY place the live ports are constructed: the JWKS auth adapter behind config and
// the `pg` pool from DATABASE_URL. Tests never import this file; the integration suite
// injects the in-memory auth fake and a role-scoped pool, so it makes zero network calls.
// All configuration is read here (12-factor) and passed in.
//
// On SIGTERM (and SIGINT) it drains: stop accepting connections, flush every live actor,
// close all sockets with 1001, then exit. Graceful shutdown loses nothing (INV-5).

import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { createJwksAuthPort } from "@crossy/auth";
import type { JwksAuthConfig } from "@crossy/auth";
import {
  createNoopAnalytics,
  createPosthogAnalytics,
  readPosthogConfig,
} from "./analytics/analytics";
import type { Analytics } from "./analytics/analytics";
import {
  ApnsAdapter,
  LiveActivityPushEmitter,
  createHttp2Transport,
  createInertEmitter,
  readApnsCredentials,
} from "./push/emitter";
import type { ActivityPushEmitter } from "./push/emitter";
import { fcmFrom } from "./push/fcm";
import { webPushFrom } from "./push/webpush";
import { createSessionServer } from "./server";
import { STOP_WAITS_MS, stopLine } from "./stop";
import { within } from "./within";

// The JWK Set shape the auth port expects, named without importing `jose` (a service never
// imports `jose`; only the auth package does).
type Jwks = Awaited<ReturnType<JwksAuthConfig["fetchJwks"]>>;

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`missing required environment variable ${name}`);
  }
  return value;
}

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: required("DATABASE_URL") });
  // A pool with no error listener crashes the process when the DB drops an idle
  // connection (restart, network blip). Log and let the pool reconnect on the next query.
  pool.on("error", (err) => console.error("pg pool error:", err.message));

  // The JWKS adapter verifies tokens locally against a background-refreshed JWKS; the
  // service supplies the real `fetch`, the adapter never fetches on the verify path (SP2).
  const authPort = await createJwksAuthPort({
    issuer: required("SUPABASE_ISSUER"),
    fetchJwks: async (jwksUri) => {
      const response = await fetch(jwksUri);
      return (await response.json()) as Jwks;
    },
  });
  authPort.start();

  // The static internal bearer (DESIGN.md §6), injected via env, never hardcoded. When unset
  // the `/internal` endpoint is disabled (503) and membership changes are enforced only at
  // reconnect via the denylist; a deploy that wants live kick/abandon signaling must set it.
  const internalBearer = process.env["INTERNAL_BEARER_TOKEN"];
  if (internalBearer === undefined || internalBearer === "") {
    console.warn(
      "INTERNAL_BEARER_TOKEN unset: /internal/games/{id}/membership-changed is disabled (503)",
    );
  }

  // When set (Railway deploy), /internal binds this separate, domain-less port so it is
  // reachable only over the private network and never from the public WS domain (DESIGN.md
  // §6). Unset locally, where /internal shares the public port as before.
  const internalPortRaw = process.env["INTERNAL_PORT"];
  const internalPort =
    internalPortRaw !== undefined && internalPortRaw !== ""
      ? Number(internalPortRaw)
      : undefined;

  // Apple, for iPhones. With any of APNS_TEAM_ID, APNS_KEY_ID and APNS_PRIVATE_KEY absent it is not built
  // and an iPhone is sent nothing, so dev machines and CI run the session identically. The bundle id is a
  // code constant (com.eamonma.Crossy), never env.
  const apnsCreds = readApnsCredentials(process.env);
  // One sender for the Live Activity and for an invitation's notification (D39): Apple limits how
  // often a team signs a provider token, and the sender keeps one.
  const apns =
    apnsCreds === null
      ? null
      : new ApnsAdapter(apnsCreds, createHttp2Transport());
  if (apns === null)
    console.log(
      "APNs env incomplete (APNS_TEAM_ID / APNS_KEY_ID / APNS_PRIVATE_KEY): " +
        "nothing is sent to iPhones",
    );

  // Firebase, for Android phones. Without its three variables, or with a key that cannot be read, an Android
  // phone is sent nothing and the service runs as it did.
  const fcm = fcmFrom(process.env, (line) => console.log(line));
  // The makers of browsers, all four by one key pair. Without it, or with one that is not a pair, a browser is
  // sent nothing.
  const web = webPushFrom(process.env, (line) => console.log(line));
  // A room on a phone while its person is away (PROTOCOL.md section 12a), for whichever kinds of phone there
  // is a key for; with neither the emitter is inert.
  const pushEmitter: ActivityPushEmitter =
    apns === null && fcm === null
      ? createInertEmitter()
      : new LiveActivityPushEmitter({
          pool,
          ...(apns === null ? {} : { adapter: apns }),
          ...(fcm === null ? {} : { android: fcm }),
        });

  // Product analytics (posthog-node behind the src/analytics port). Absent POSTHOG_TOKEN
  // selects the noop and the SDK is never constructed, so dev machines and CI capture
  // nothing and make zero analytics network calls. POSTHOG_HOST defaults to the US cloud.
  const posthogConfig = readPosthogConfig(process.env);
  const analytics: Analytics =
    posthogConfig === null
      ? (console.log("POSTHOG_TOKEN unset: product analytics is a no-op"),
        createNoopAnalytics())
      : createPosthogAnalytics(posthogConfig);

  // Passivation window override (DESIGN.md §15: the 30-minute default is a guess to tune
  // with real traffic). Unset means the server default; the sweep cadence is not env-tunable.
  const passivateAfterMsRaw = process.env["PASSIVATE_AFTER_MS"];
  const passivateAfterMs =
    passivateAfterMsRaw !== undefined && passivateAfterMsRaw !== ""
      ? Number(passivateAfterMsRaw)
      : undefined;

  const server = await createSessionServer({
    authPort,
    pool,
    host: process.env["HOST"] ?? "0.0.0.0",
    port: Number(process.env["PORT"] ?? "8081"),
    pushEmitter,
    phones: {
      apple: apns ?? undefined,
      google: fcm ?? undefined,
      web: web ?? undefined,
    },
    analytics,
    ...(internalBearer !== undefined && internalBearer !== ""
      ? { internalBearer }
      : {}),
    ...(internalPort !== undefined ? { internalPort } : {}),
    ...(passivateAfterMs !== undefined ? { passivateAfterMs } : {}),
  });
  abandonGames = server.abandonGames;
  console.log(`session service listening on ${server.url}`);

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received: draining`);
    const began = Date.now();
    void (async () => {
      try {
        const report = await server.drain();
        authPort.stop();
        // Flush the buffered analytics queue before the process exits; without this the
        // tail of captured events is dropped (the SDK buffers in memory).
        await Promise.all([
          pushEmitter.stop(),
          within(STOP_WAITS_MS.sending, analytics.shutdown()),
        ]);
        await within(STOP_WAITS_MS.pool, pool.end());
        console.log(stopLine(report, Date.now() - began));
      } finally {
        process.exit(0);
      }
    })();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

/** What a process that ends on a fault does first, once it has a server: leave its games to the next one. */
let abandonGames = async (): Promise<void> => {};

/**
 * Fail-fast with evidence (Track D). An unhandled rejection or uncaught exception exits the
 * process (Node's default for the former is already exit-by-default; making both explicit keeps
 * the posture uniform), but first logs the reason with its stack loudly. Railway restarts the
 * service, so fail-fast is preserved; the gain is that the next crash is no longer blind, which
 * is exactly what the disconnect investigation lacked. Its games are left to the next process on the
 * way out, so that their rooms open at once (holds.ts); nothing else is done. Registered only when run
 * directly, so an import (tests) never installs process-wide handlers.
 */
function installFatalHandlers(): void {
  let ending = false;
  const end = (): void => {
    // A second fault on the way out ends it there.
    if (ending) process.exit(1);
    ending = true;
    void abandonGames().finally(() => process.exit(1));
  };
  process.on("unhandledRejection", (reason: unknown) => {
    console.error(
      "FATAL unhandledRejection:",
      reason instanceof Error ? (reason.stack ?? reason.message) : reason,
    );
    end();
  });
  process.on("uncaughtException", (error: Error) => {
    console.error("FATAL uncaughtException:", error.stack ?? error.message);
    end();
  });
}

// Start only when run directly, so importing the module has no side effect.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  installFatalHandlers();
  void main();
}
