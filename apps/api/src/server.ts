// Runtime composition root (DESIGN.md §7, §8, §11). This is the ONLY place the live ports are
// constructed: the JWKS auth adapter behind config and the `pg` pool from `DATABASE_URL`.
// Tests never import this file; they inject the in-memory auth fake and a role-scoped pool, so
// the suite makes zero network calls. All configuration is read here (12-factor) and passed in.
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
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
  createNoopFeatureFlags,
  createPosthogFeatureFlags,
} from "./analytics/feature-flags";
import { buildApp, corsOrigins } from "./app";
import { createHttpAskCarrier } from "./asks/port";
import { createAskTeller } from "./asks/telling";
import { tidyAsks } from "./asks/upkeep";
import { readAvatarHosts } from "./auth/avatar-hosts";
import { createInvitationNotifier } from "./crews/notifying";
import { createHttpRoomPresence } from "./crews/presence";
import { createHttpInvitationPush } from "./crews/push";
import { tidyCrews } from "./crews/upkeep";
import { createDb } from "./db/client";
import { createHttpMembershipNotifier } from "./identity/http-notifier";
import { createSupabaseAdminIdentity } from "./identity/supabase-admin";
import { createBucketStore, readBucketConfig } from "./pictures/store";
import { landFinished } from "./slop/landing";
import { LAND_EVERY_MS, tidySlop } from "./slop/upkeep";
import { purgeTrash, startUpkeep } from "./studio/upkeep";

// The JWK Set shape the auth port expects, named without importing `jose` (a service never
// imports `jose`; only the auth package does). Deriving it from the port's own config type
// keeps this file honest about the boundary while satisfying the compiler.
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
  const db = createDb(pool);

  // The JWKS adapter verifies tokens locally against a background-refreshed JWKS; the
  // service supplies the real `fetch`, the adapter never fetches on the verify path (SP2).
  const authPort = await createJwksAuthPort({
    issuer: required("SUPABASE_ISSUER"),
    avatarHosts: readAvatarHosts(process.env),
    fetchJwks: async (jwksUri) => {
      const response = await fetch(jwksUri);
      return (await response.json()) as Jwks;
    },
  });
  authPort.start();

  const corsOrigin = process.env["CORS_ORIGIN"];

  // Apple app identifier for the AASA file (apps/ios/ROADMAP.md SP-i4), `<TeamID>.<bundleID>`.
  // Optional and owner-held: until the owner creates the Apple app record and sets it, the
  // route fails closed with 404 and universal links stay dark.
  const appleAppId = process.env["APPLE_APP_ID"];

  // The invite host for short share links (PROTOCOL.md §12 "Invite links"), e.g. crossy.ing. It is
  // an owner-held domain pointed at this same service; when set, requests on that host are served
  // as the short-link surface. The redirect target is the web origin: its own WEB_ORIGIN, else
  // CORS_ORIGIN, since the SPA origin and the web origin coincide. INVITE_HOST without a resolvable
  // web origin leaves the host disabled (the middleware needs somewhere to send a browser).
  const inviteHost = process.env["INVITE_HOST"];
  // CORS_ORIGIN may list several origins (the main app and the party TV's): the web origin is its
  // first, never the list.
  const webOrigin =
    process.env["WEB_ORIGIN"] ??
    (corsOrigin === undefined ? undefined : corsOrigins(corsOrigin)[0]);
  if (
    inviteHost !== undefined &&
    inviteHost !== "" &&
    (webOrigin === undefined || webOrigin === "")
  ) {
    console.warn(
      "INVITE_HOST set but no WEB_ORIGIN or CORS_ORIGIN: the invite host is disabled " +
        "(it needs a web origin to redirect a browser to)",
    );
  }

  // The membership notifier (DESIGN.md §6). Configured only when both the session's private
  // internal base URL and the shared static bearer are present; otherwise it is omitted and
  // membership changes stay authoritative in Postgres (a kicked user is still refused at
  // reconnect via the denylist), with the live disconnect and abandon deferred to M3b deploy.
  const internalBase = process.env["SESSION_INTERNAL_BASE"];
  const internalBearer = process.env["INTERNAL_BEARER_TOKEN"];
  const session =
    internalBase !== undefined &&
    internalBase !== "" &&
    internalBearer !== undefined &&
    internalBearer !== ""
      ? { baseUrl: internalBase, bearer: internalBearer }
      : undefined;
  const membershipNotifier =
    session === undefined ? undefined : createHttpMembershipNotifier(session);
  // Who has a crew's room open is asked of the same endpoint (D37). Without one it is unknown.
  const roomPresence =
    session === undefined ? undefined : createHttpRoomPresence(session);
  // And so is sending an invitation to a phone (D39). Without one no phone is told.
  const invitationNotifier =
    session === undefined
      ? undefined
      : createInvitationNotifier({
          db,
          push: createHttpInvitationPush(session),
          now: () => new Date(),
        });
  // And telling somebody that they were asked about a clue (D45). Without one nobody is told.
  const askTeller =
    session === undefined
      ? undefined
      : createAskTeller({
          db,
          carrier: createHttpAskCarrier(session),
          now: () => new Date(),
        });
  if (membershipNotifier === undefined) {
    console.warn(
      "membership notifier disabled: set SESSION_INTERNAL_BASE and INTERNAL_BEARER_TOKEN " +
        "to enable live kick/abandon signaling to the session service",
    );
  }

  // The vendor identity admin port for account deletion (DESIGN.md §8). Configured only when both
  // the Supabase URL and the service_role key are present; otherwise it is omitted and deletion
  // still runs the API-owned tombstone (display_name/avatar scrubbed, opaque user_id kept) but
  // skips the vendor call, exactly the M3a behavior. The service_role key is a privileged,
  // owner-held secret set only in the deploy environment.
  const supabaseUrl = process.env["SUPABASE_URL"];
  const supabaseServiceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const vendorIdentity =
    supabaseUrl !== undefined &&
    supabaseUrl !== "" &&
    supabaseServiceRoleKey !== undefined &&
    supabaseServiceRoleKey !== ""
      ? createSupabaseAdminIdentity({
          url: supabaseUrl,
          serviceRoleKey: supabaseServiceRoleKey,
        })
      : undefined;
  if (vendorIdentity === undefined) {
    console.warn(
      "vendor identity deletion disabled: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY " +
        "to remove the Supabase identity on account deletion (the tombstone still runs)",
    );
  }

  // Product analytics (posthog-node behind the src/analytics port). Absent POSTHOG_TOKEN
  // selects the noop and the SDK is never constructed, so dev machines and CI capture
  // nothing and make zero analytics network calls. POSTHOG_HOST defaults to the US cloud.
  const posthogConfig = readPosthogConfig(process.env);
  const analytics: Analytics =
    posthogConfig === null
      ? createNoopAnalytics()
      : createPosthogAnalytics(posthogConfig);
  // Feature flags read the same project (ANALYTICS.md, "Feature flags"). No token, no features.
  const featureFlags =
    posthogConfig === null
      ? createNoopFeatureFlags()
      : createPosthogFeatureFlags(posthogConfig);
  if (posthogConfig === null) {
    console.warn(
      "POSTHOG_TOKEN unset: product analytics is a no-op and every feature flag is off",
    );
  }

  // Where puzzles' pictures are kept (PROTOCOL.md section 12, "A picture on the board"). Without a bucket a
  // puzzle comes in without its pictures, and whoever adds it is told so.
  const bucket = readBucketConfig(process.env);
  if (bucket.config === null)
    console.warn(
      `pictures are left out of puzzles: set ${bucket.missing.join(", ")} to keep them`,
    );
  const pictures =
    bucket.config === null ? undefined : createBucketStore(bucket.config);

  const app = buildApp({
    db,
    authPort,
    sessionWsBase: required("SESSION_WS_BASE"),
    // Browsers are kept only once the session has a key pair to send to them with.
    webPushEnabled: process.env["WEB_PUSH_ENABLED"] === "true",
    // Every new full account gets a solo starter game on first sight (owner decision).
    starterSeedEnabled: true,
    analytics,
    featureFlags,
    ...(corsOrigin !== undefined && corsOrigin !== "" ? { corsOrigin } : {}),
    ...(appleAppId !== undefined && appleAppId !== "" ? { appleAppId } : {}),
    ...(inviteHost !== undefined && inviteHost !== "" ? { inviteHost } : {}),
    ...(webOrigin !== undefined && webOrigin !== "" ? { webOrigin } : {}),
    ...(membershipNotifier !== undefined ? { membershipNotifier } : {}),
    ...(roomPresence !== undefined ? { roomPresence } : {}),
    ...(invitationNotifier !== undefined ? { invitationNotifier } : {}),
    ...(askTeller !== undefined ? { askTeller } : {}),
    ...(vendorIdentity !== undefined ? { vendorIdentity } : {}),
    ...(pictures !== undefined ? { pictures } : {}),
  });

  const port = Number(process.env["PORT"] ?? "8080");
  const server = serve({ fetch: app.fetch, port });
  console.log(`core API listening on :${port}`);

  const upkeep = [
    startUpkeep(() => purgeTrash(db, new Date())),
    startUpkeep(() => tidyCrews(db, new Date()), "Crews"),
    startUpkeep(() => tidySlop(db, new Date()), "Slop"),
    startUpkeep(() => tidyAsks(db), "Asks"),
    // A puzzle becomes a game whether or not anyone is still looking (PROTOCOL.md section 12e).
    startUpkeep(
      () => landFinished({ db, analytics }, new Date()),
      "Slop, finished asks",
      LAND_EVERY_MS,
    ),
  ];

  // Graceful shutdown: stop accepting connections, flush the analytics buffer, stop the
  // ports. The analytics client buffers events in memory, so exiting on the bare signal
  // (the previous behavior) would drop the unflushed tail.
  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received: shutting down`);
    void (async () => {
      try {
        server.close();
        for (const stop of upkeep) stop();
        await Promise.all([invitationNotifier?.stop(), askTeller?.stop()]);
        await analytics.shutdown();
        authPort.stop();
        await pool.end();
      } finally {
        process.exit(0);
      }
    })();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

// Start only when run directly, so importing the module has no side effect.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void main();
}
