// Wiring types shared across the API modules. `AppDeps` is the composition root's output:
// the ports and adapters a handler needs, injected so tests pass the in-memory auth fake
// and a `crossy_api`-role database while production passes the Supabase adapter and the
// live pool (DESIGN.md §8, §11). `ApiEnv` types Hono's per-request context: the auth
// middleware resolves an `Identity` and every downstream handler reads it type-safely.
import type { AuthPort, Identity } from "@crossy/auth";
import type { Analytics } from "./analytics/analytics";
import type { FeatureFlags } from "./analytics/feature-flags";
import type { AskTeller } from "./asks/port";
import type { InvitationNotifier } from "./crews/push";
import type { RoomPresence } from "./crews/presence";
import type { Db } from "./db/client";
import type { PictureStore } from "./pictures/store";
import type { Painter } from "./share/record/painter";

/**
 * A membership change the API has already committed and now signals to the session service
 * (DESIGN.md §6). The session treats this only as a hint: for a kick or role change it
 * re-reads authoritative membership and the denylist from Postgres, and for an abandon the
 * host was authorized by the API before the call. The body never carries authority, so a
 * leaked bearer's blast radius is a forced re-verification, disconnect, or abandon, never
 * data access (DESIGN.md §6, INV-8).
 *
 * `screen` follows a screen seat's revocation (PROTOCOL.md section 12b). It names nothing: the
 * session re-reads the row of every seat connected to the game, as it does every 30 seconds
 * anyway, so the hint only makes a revocation land sooner and never decides one.
 */
export type MembershipChange =
  | { readonly change: "kick"; readonly userId: string }
  | { readonly change: "role"; readonly userId: string }
  | { readonly change: "abandon"; readonly by: string }
  | { readonly change: "screen" }
  | { readonly change: "colour"; readonly userId: string };

/**
 * The port the API calls to notify the session service that a game's membership changed
 * (`POST /internal/games/{id}/membership-changed`, DESIGN.md §6). Production posts over the
 * provider's private network with the static internal bearer; tests inject a recording fake,
 * so no suite touches a socket. Absent from `AppDeps` means a no-op notifier (the local
 * denylist write stays authoritative and a kicked user is still refused at reconnect).
 */
export interface MembershipNotifier {
  membershipChanged(gameId: string, change: MembershipChange): Promise<void>;
  /**
   * Signal that a Live Activity token just registered for `userId` in `gameId` (PROTOCOL.md 12a).
   * The session hands the fresh island the current authoritative frame at once, killing the
   * up-to-20s wait before a just-backgrounded island shows live data and closing the
   * disconnect-before-token race. Same internal channel, bearer, and failure posture as
   * `membershipChanged`: the caller fires it after the token upsert already succeeded and treats
   * any failure as log-and-drop, since the registration stands and the TTL/debounce world works
   * without the welcome.
   */
  liveActivityRegistered(gameId: string, userId: string): Promise<void>;
}

/**
 * The vendor identity mutation the API's identity module owns (DESIGN.md §8; boundary
 * recorded in `packages/auth`). `deleteUser` removes the Supabase identity; it is a
 * `service_role` network call in production and a fake in tests, kept behind this port so
 * no test touches the network. It lives here, not on the per-request `AuthPort`, because it
 * is a rare admin mutation paired with the API-owned `users` tombstone write (single writer,
 * INV-7). The real Supabase admin adapter is M3b; M3a ships the port and a fake.
 */
export interface VendorIdentityPort {
  deleteUser(userId: string): Promise<void>;
}

/** The injected dependencies every route closure needs. */
export interface AppDeps {
  readonly db: Db;
  readonly authPort: AuthPort;
  /** Base URL for the session service WebSocket, used to build a game's `ws` endpoint. */
  readonly sessionWsBase: string;
  /**
   * Allowed browser origin for CORS, or omit to disable. The SPA and the API sit on
   * different origins in the two-service deploy (static host vs Railway), so the browser
   * needs an Access-Control-Allow-Origin to call REST. Off in tests (in-process, no
   * browser); the composition root sets it from CORS_ORIGIN. `*` allows any origin.
   */
  readonly corsOrigin?: string;
  /**
   * Notifier for membership changes (kick, role upgrade, abandon). Omit to disable the
   * cross-service signal: the DB write stays authoritative and a kicked user is still
   * refused at reconnect via the denylist, but a live socket is not disconnected until the
   * next connect. The composition root sets it when the internal endpoint is configured.
   */
  readonly membershipNotifier?: MembershipNotifier;
  /**
   * Who has a room open now, asked of the session for crews (DESIGN.md section 6, D37). Omit and it is
   * unknown, which a client says nothing about. The composition root sets it with the notifier.
   */
  readonly roomPresence?: RoomPresence;
  /**
   * What tells people's phones of the invitations just written (PROTOCOL.md section 12d,
   * "Notifications"). Omit and no phone is told; everything else is the same. The composition root sets
   * it with the notifier above.
   */
  readonly invitationNotifier?: Pick<InvitationNotifier, "written">;
  /**
   * Whether `POST /devices` takes a browser (PROTOCOL.md section 12d, "In a browser"). Omit and it takes
   * phones alone. The composition root sets it from WEB_PUSH_ENABLED, which goes on once the session can send
   * to browsers.
   */
  readonly webPushEnabled?: boolean;
  /**
   * What tells somebody that they were asked about a clue (PROTOCOL.md section 12h). Omit and nobody is
   * told; the ask still waits where they will find it. The composition root sets it with the notifier above.
   */
  readonly askTeller?: Pick<AskTeller, "written">;
  /**
   * Vendor identity admin port for account deletion. Omit to skip the vendor call (the
   * API-owned tombstone still runs); the composition root sets the real adapter at M3b.
   */
  readonly vendorIdentity?: VendorIdentityPort;
  /**
   * Where the pictures of puzzles are kept (PROTOCOL.md section 12, "A picture on the board"). Omit and a
   * puzzle comes in without them, which is said, and none is read. The composition root sets it from
   * PICTURES_BUCKET and the four beside it.
   */
  readonly pictures?: PictureStore;
  /** Who draws a shared solve's pictures (share/record/painter.ts). Without one the share routes open their own, whose
   * thread starts with the first picture; a suite that asks for none passes a stand-in. */
  readonly painter?: Pick<Painter, "paint">;
  /**
   * The product analytics port (src/analytics, the only dir that imports posthog-node).
   * Omit to capture nothing (tests, and the composition root's noop when POSTHOG_TOKEN is
   * unset behaves the same). capture is fire-and-forget and never throws into a handler;
   * event properties are counts and ids only (INV-6).
   */
  readonly analytics?: Analytics;
  /**
   * The feature flags port (src/analytics). Read it through `http/features.ts`, never directly, so
   * the guest rule holds everywhere. Omit for every feature off.
   */
  readonly featureFlags?: FeatureFlags;
  /**
   * Apple app identifier `<TeamID>.<bundleID>` published in the AASA file
   * (`/.well-known/apple-app-site-association`), so `/g/{code}` links open the iOS app as
   * universal links (apps/ios/ROADMAP.md SP-i4). Omit to serve 404 there: fail closed, no
   * association published. Never hardcoded; the Apple team and app record are owner-held.
   * The composition root sets it from APPLE_APP_ID. The same identifier backs the invite host's
   * AASA (claiming `/*`) when `inviteHost` is set, so `{invite-host}/{code}` opens the app too.
   */
  readonly appleAppId?: string;
  /**
   * The dedicated public host for short invite links (PROTOCOL.md §12 "Invite links"), e.g.
   * `crossy.ing`. When set (together with `webOrigin`), a request whose hostname matches it is
   * served by the invite host and nothing else: the AASA claiming `/*`, and `GET /{code}` (an
   * OpenGraph shell for unfurlers, a `302` to the game view for a browser). Omit to disable; the
   * core API host is unaffected either way (the guard is host-scoped). Owner-held domain; the
   * composition root sets it from INVITE_HOST.
   */
  readonly inviteHost?: string;
  /**
   * The web app origin the invite host redirects a browser to, e.g. `https://crossy.party`. The
   * `GET /{code}` expander resolves the code and `302`s to `{webOrigin}/game/{gameId}?code={code}`,
   * where the existing signed-out gate and join flow take over; a malformed or unknown code bounces
   * to `{webOrigin}/` rather than an oracle 404. The composition root sets it from WEB_ORIGIN,
   * falling back to CORS_ORIGIN (the SPA origin and the web origin coincide). Required, with
   * `inviteHost`, for the invite host to activate.
   */
  readonly webOrigin?: string;
  /**
   * Seed a solo starter game the first time a full account is seen (auth/middleware), so a
   * fresh signed-in home is never empty (owner decision 2026-07-11). Off unless the composition
   * root opts in, so tests keep a clean slate and the side effect stays a deliberate switch.
   */
  readonly starterSeedEnabled?: boolean;
  /**
   * The clock the screen seats, the Studio, crews and Slop read (PROTOCOL.md sections 12b to 12e):
   * lifetimes, days and rate-limit windows. Omit for the wall clock; tests pin it.
   */
  readonly clock?: () => Date;
}

/** Hono environment: the request-scoped variables the auth middleware populates. */
export interface ApiEnv {
  Variables: {
    identity: Identity;
  };
}
