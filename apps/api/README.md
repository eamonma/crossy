---
status: descriptive
verified: 8eced56
---

# @crossy/api

The core API (DESIGN.md section 7): a stateless modular monolith over REST. Modules:
identity and membership, puzzle catalog, games, share (`src/share/`: the public
completion card and page), and archive (post-game analysis and the play log). It is the single writer on
`users`, `memberships`, `game_denylist`, `share_tokens`, and the puzzle and game catalog
tables.

## Endpoints

The core routes below are the membership and gameplay surface. Alongside them the app
serves several routes documented near their code rather than here:

- `GET /games/{id}/analysis`: the post-game analysis bundle (`games/routes.ts`,
  design/post-game/ANALYSIS.md), assembled from the archived event log by
  `archive/analysis`.
- `GET /games/{id}/keystrokes`: a completed game's play log, every keystroke with its
  letter (`games/routes.ts`, design/post-game/ENDGAME.md section 7), computed by
  `@crossy/endgame`'s `playLog` in `archive/keystrokes`. Served only to people who were
  members when the game completed. Nothing in `src/share/` may reach
  `archive/keystrokes`, directly or through a re-export (the
  `share-never-reads-keystrokes` boundary rule).
- `GET /games/{id}/picks`: the moments a completed game's endgame stops on, each with
  its sentences as copy catalog keys and typed values, and no letter (`games/routes.ts`,
  design/post-game/ENDGAME.md sections 6 and 7). The first cut: the opening and the
  finish, computed on read by `@crossy/endgame`'s `openingAndFinish` and `sentences` in
  `archive/picks`, picker version 0. Gated like the analysis bundle: any member, completed
  games only. `archive/picks` does not import `archive/keystrokes`, so share code may read
  it; the two read a game's rows through `archive/play-log-inputs`.
- `POST /games/{id}/live-activity-tokens` and
  `DELETE /games/{id}/live-activity-tokens/{token}`: register and unregister an
  ActivityKit per-activity update token so the session can push Live Activity frames
  (`games/routes.ts`, PROTOCOL.md section 12a).
- `GET /me` and `PATCH /me`: the caller's own display name and reaction set
  (`identity/me.ts`); the `reactionSet` field is validated by `identity/reaction-set.ts`.
- The invite host (`invite-host/routes.ts`): a host-scoped middleware that redirects the
  short-link domain to the web origin. A no-op pass-through unless the request hostname
  matches the configured `INVITE_HOST`.
- Puzzle source adapters (`puzzles/`): `dispatch.ts` routes an ingest by source to the
  AmuseLabs (`amuselabs.ts`), Guardian (`guardian.ts`), NYT (`nyt.ts`), and `cells-words`
  (`cells-words.ts`) adapters, each translating a vendor format into the internal
  `ServerPuzzle` at the boundary.
- Starter puzzles (`starter/`): a small seeded catalog so a fresh account has something to
  open.

- `POST /puzzles`: full account. Ingest XWord Info JSON through the anti-corruption layer
  (`puzzles/ingest.ts`): translate it into the internal `ServerPuzzle`, apply the named
  rejections, store the model plus detected features server-side, return the `ClientPuzzle`
  view. A malformed body is `VALIDATION` (400); a well-formed but unacceptable puzzle is one
  named rejection (422). See "Puzzle ingestion" below.
- `POST /games`: full account. Create a game from a puzzle, mint an invite code, seat the
  creator as `host`.
- `POST /games/{id}/join`: any authenticated user, guests included. Join by invite code,
  seated as `spectator`; idempotent and non-demoting.
- `GET /games/{id}`: member only. The game view: solution-stripped puzzle (`ClientPuzzle`),
  membership, and the session WebSocket endpoint.
- `POST /games/{id}/role`: member only. Self-upgrade `spectator` to `solver`; one action,
  idempotent. Signals the session so a live spectator socket becomes a solver at once.
- `DELETE /games/{id}/members/{userId}`: host only. Kick: remove the membership row and write
  the denylist in one transaction, then signal the session to disconnect any live socket. The
  host MUST NOT target themselves (`FORBIDDEN`). The API is the single writer on memberships
  and the denylist (INV-7).
- `POST /games/{id}/abandon`: host only. Authorize the host and dispatch to the session, which
  emits and synchronously flushes `gameAbandoned` (the actor executes; abandon on a terminal
  game is a no-op, INV-4).
- `POST /games/{id}/share`: member only, completed games only (a non-member is
  `NOT_PARTICIPANT`, an ongoing game is `GAME_NOT_FOUND`). Mint the public share link,
  idempotent: one active token per game, a re-POST returns the existing one. Returns
  `{shareUrl, token}` (`games/routes.ts`, design/post-game/SHARE.md).
- `DELETE /account`: any authenticated user. Delete the caller's own account: tombstone the
  mirror row (scrub PII, keep the id), remove membership and denylist rows, run host succession
  (DESIGN.md section 7), and remove the vendor identity behind an injected port. PROTOCOL.md
  section 12 lists no account-deletion route; this is flagged for the docs ledger.

- `GET /.well-known/apple-app-site-association`: public, no auth, no redirect (Apple's CDN
  follows none). The AASA file that lets `/g/{code}` invite links open the iOS app as
  universal links (apps/ios/ROADMAP.md SP-i4); it lives on the API because the API is the
  normative home of `GET /g/{code}` (PROTOCOL.md section 12). Serves the modern components
  format scoped to `/g/*` only, appID from `APPLE_APP_ID` (`<TeamID>.<bundleID>`); when that
  is unset the route is 404, fail closed, since the Apple app record is owner-held and does
  not exist yet. `webcredentials` (passkeys) is a post-v1 addition to the same file.
- `GET /.well-known/assetlinks.json`: public, no auth, no redirect. The Android twin, on this host
  and on the invite host: which app may take the host's links, by the fingerprints of its signing
  keys (`well-known/android.ts`, one list for every host). An empty list until there is a release
  key. crossy.party's copy is the web app's static file, held equal by a test.
- `GET /g/{code}`: public, no auth. The shareable invite link: an HTML shell with OpenGraph
  tags for link unfurlers (PROTOCOL.md section 12), which never execute JavaScript, so the
  SPA cannot serve its own preview. The copy is generic: no puzzle content is read at all
  (INV-6; the endpoint is public and third-party-cached, DESIGN.md section 7). The code is
  resolved with the join-by-code normalization (`games/lookup.ts`, INV-1); an unknown or
  malformed code is `GAME_NOT_FOUND` on the REST error envelope.
- `GET /s/{token}`: public, no auth. The completion share page: an HTML shell whose
  OpenGraph tags feed unfurlers and whose hero is the replay loop, all built from the
  letter-free analysis bundle (INV-6). The token is the only capability
  (`share/routes.ts`, design/post-game/SHARE.md).
- `GET /s/{token}/card.png`: public. The server-rasterized card, `variant=og|portrait`
  and `ground=light|dark`; an unknown token or unrecognized value is a soft 404
  (`share/routes.ts`).

Every route except the well-known files, `GET /g/{code}`, and the public `/s/{token}`
surface (the token is the only capability) is bearer-authenticated through the `AuthPort`; the
first authenticated request mirrors the identity into `users` (JIT upsert, the API being the
single writer on `users`).

## Membership lifecycle (M3a) and the internal signal

Kick, role upgrade, abandon, and account deletion (host succession) are the M3a slice. The API
owns every write to `memberships` and `game_denylist` (INV-7); the session service only
verifies (INV-8). When a change is committed the API signals the session at
`POST /internal/games/{id}/membership-changed` with a static bearer, so a live actor
re-verifies and disconnects anyone no longer allowed, or executes an abandon. Two env vars wire
this notifier in the composition root, both optional so the local dev stack runs without them:

- **`INTERNAL_BEARER_TOKEN`**: the static internal bearer, shared with the session service
  (which verifies it). Injected via config, never hardcoded.
- **`SESSION_INTERNAL_BASE`**: the session service base URL on the provider's private network
  (for example `http://session.railway.internal:8082`). This is the session's private
  `INTERNAL_PORT`, not its public WS port (8081); the internal endpoints bind the private port
  only (`deploy/README.md`).

When either is unset the notifier is a no-op: the membership and denylist writes stay
authoritative, so a kicked user is still refused at reconnect via the denylist, and the live
disconnect plus abandon land at M3b deploy time. An abandon requires the notifier (only the
actor can write `game_state`), so an abandon with the notifier unconfigured or unreachable
returns `INTERNAL` (500).

Two REST codes not in the PROTOCOL.md section 12 table were added and flagged for the docs
ledger (`http/errors.ts`): `FORBIDDEN` (403, a member who is not permitted the action, or a
host self-kick) and `INTERNAL` (500, reusing the section 11 name for a downstream fault).

Vendor account deletion lives in the API identity module behind an injected `VendorIdentityPort`
(the boundary decision is recorded in `packages/auth`): it is a rare admin mutation paired with
the API-owned tombstone write, not the per-request verification the auth port exists for. The
real Supabase admin adapter is M3b; M3a ships the port and a test fake, so no test touches the
network. `cell_events.user_id` stays `ON DELETE NO ACTION` and is never touched by deletion, so
the event log stays contiguous through a tombstone (DESIGN.md section 9).

## HTTP framework: Hono (decision for review)

DESIGN.md section 7 does not name an HTTP framework, so this slice picks the smallest thing
that works and flags it. Hono is a good fit for three reasons. Its core has zero runtime
dependencies, which keeps the fresh-clone install small and the boundary surface honest. It
is built on the standard Fetch `Request`/`Response`, so a handler is a pure function of a
request and tests drive it in-process with `app.request(...)` and never open a socket, which
is exactly the zero-network-in-tests rule this repo enforces. And `buildApp(deps)` takes its
ports as arguments, so the same app runs against the in-memory auth fake in tests and the
Supabase adapter in production with no branching. Alternatives considered: raw `node:http`
(no dependency, but hand-rolled routing and no clean in-process test entry) and Express
(heavier, callback-shaped, and its testing story wants a live server or `supertest`). Revisit
if the API grows needs Hono does not cover.

Two amendments since. The pictures of a shared solve added `@resvg/resvg-js`, a native
rasterizer, which draws the mark and the names that the record's own letters cannot say. And
they are drawn in a thread of their own (`src/share/record/painter.ts`), which starts with none
of its parent's loaders, so `tsx` is a dependency here and not only a tool.

## Invite codes

DESIGN.md section 7 specifies the format exactly: `/g/{code}`, 8 characters from the
unambiguous alphabet `[2-9A-HJ-NP-Z]`, crypto-random. The generator (`games/invite-code.ts`)
implements that verbatim; the `games.invite_code` CHECK constraint pins the same regex as
defense in depth. Codes use `randomInt` from `node:crypto` (bias-free, since 32 divides the
generator range), and creation retries on the rare unique-constraint collision.

## Puzzle ingestion (the anti-corruption layer, G1)

`puzzles/ingest.ts` translates one XWord Info JSON document into the internal `ServerPuzzle`
exactly once, at the boundary (DESIGN.md section 7). Nothing downstream parses the external
format. The module is pure (no IO, no DB), so its full rejection matrix is a fast unit suite
(`ingest.test.ts`); the endpoint wiring and the INV-6 no-leak backstop on every rejection path
are integration tests in `api.test.ts`, driven as the `crossy_api` role.

`translateXwordInfo` is deterministic and total: one document in, either an accepted normalized
puzzle or exactly one named rejection with a stable code. The check order is fixed and
documented on the function so the same bad puzzle always yields the same code:

1. `VALIDATION` (400): body is not a well-formed XWord Info document (object, `size` with
   positive integer `rows`/`cols`, `grid` of `rows*cols` strings, `clues.across`/`clues.down`
   string arrays, `circles` shape when present).
2. `DIAGRAMLESS` (422): the document declares a diagramless puzzle (known-incompatible flag).
3. `OVERSIZE_GRID` (422): `rows` or `cols` over 25, checked per dimension (SP5: grids are not
   always square or odd). Placed early because it is the cheapest global bound.
4. `DEGENERATE_GRID` (422): zero playable cells (completion would be vacuous).
5. `REBUS_TOO_LONG` (422): a normalized solution over the 10-character cap (SP5).
6. `UNSOLVABLE_CELL` (422): a solution cell with no `A-Z0-9` first character after ASCII
   uppercasing (INV-1), so no legal input completes it. `A/B` is fine (typing `A` completes
   it under first-char acceptance, D12); a whole-symbol cell like `/` is not.
7. `AMBIGUOUS_SOLUTION` (422): a direction lists two clues for one slot (SP5 Schroedinger).
8. `VALIDATION` (400): the clue count does not match the grid's word runs; else the puzzle is
   accepted.

Charset normalization reuses the shared `asciiUppercase` (`@crossy/protocol`), so ingestion and
the reducer fold identically (INV-1); a locale-aware upcase is forbidden. Clue numbering is
derived from the grid, never trusted from the file (SP5: real puzzles carry odd numberings).
Asymmetric grids and unchecked cells are accepted on purpose (SP5). Rejection messages carry a
code and a generic reason, never solution text (INV-6).

Two facts recorded for the docs amendment ledger: the 400-vs-422 status split is proposed here
(PROTOCOL.md section 12 lists the rejections but not their statuses); and URL-based ingest
("body or URL", PROTOCOL.md section 12; DESIGN.md section 1) is deferred, because no source
specifies its request contract (the URL field, allowed schemes, SSRF posture). It is left out
rather than invented; when the contract lands it should arrive behind an injected fetcher so
tests stay network-free.

## Testing

`vitest run`. Unit tests (invite-code format) need no infrastructure. The integration suite
boots a Testcontainers Postgres, applies the committed migrations, and drives every endpoint
through `app.request(...)`. It runs the app's database connections under the least-privilege
`crossy_api` Postgres role (assumed at connection startup via the `role` option), so the
grants from the migration are exercised: the API writing its five owned tables succeeds, and
it structurally cannot touch the session-owned `game_state` or `cell_events`. Auth is the
in-memory fake, which mints real ES256 tokens; the Supabase adapter is constructed only in
`server.ts`, never in a test.

## Runtime

`server.ts` is the composition root: it reads `DATABASE_URL`, `SUPABASE_ISSUER`, and
`SESSION_WS_BASE` (required), plus the optional `CORS_ORIGIN`, `SESSION_INTERNAL_BASE`,
`INTERNAL_BEARER_TOKEN`, `APPLE_APP_ID` (the iOS `<TeamID>.<bundleID>` for the AASA
route; owner-set in Railway once the Apple app record exists, see `deploy/README.md`),
`INVITE_HOST` (the short-link hostname that activates the invite-host redirect),
`PICTURES_ENDPOINT` and the four beside it (the bucket that puzzles' pictures are kept in; any unset leaves
pictures out), `WEB_PUSH_ENABLED` (`true` lets a browser register for notifications, once the session can send to one),
`WEB_ORIGIN` (the redirect target, falling back to `CORS_ORIGIN` since the SPA and web
origins coincide), `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (the admin credentials
for vendor identity deletion; both unset disables it), `POSTHOG_TOKEN` (product analytics
and feature flags; unset selects a noop for each, every flag is off, and posthog-node is
never constructed), `POSTHOG_HOST` (defaults to `https://us.i.posthog.com`), and
`AVATAR_HOSTS` (extra hosts a sign-in provider's avatar may come from, comma-separated bare
host names such as `pictures.example,id.example`, matched exactly over https; Discord's CDN
is built in, and unset adds none. The stored URL drops any query, so a host that needs one
will not work).
It constructs the live ports and listens. Deployment provisions a login role carrying
`crossy_api`'s privileges (see the migration note), so no `SET ROLE` is needed in
production.
