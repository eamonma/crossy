---
status: descriptive
verified: 8eced56
---

# Crossy v4 Roadmap

Execution plan for the design in `DESIGN.md` and the wire contract in `PROTOCOL.md`.
Phases are sequential; waves within a phase are parallel tracks, each sized to be one
agent's self-contained, PR-able unit. Exit criteria are observable and mostly verbatim
from DESIGN.md §13, which stays canonical for milestone (M0–M7) definitions.

Multiple agents merge into main concurrently (see `CLAUDE.md`). The ordering rule that
makes that safe: **contracts land before implementations** — `vectors/`,
`packages/protocol`, and the DB schema are the coordination surfaces, so they merge
first and change only via small, reviewed PRs. `apps/*` directories are effectively
single-owner per wave and can move fast.

## Dependency graph

```mermaid
flowchart TD
  classDef milestone fill:#1f6feb,stroke:#0b3d91,color:#fff;
  classDef contract fill:#8957e5,stroke:#4b2a86,color:#fff;

  subgraph ph0 ["Phase 0 · Foundation"]
    F0["F0 · repo scaffold + CI<br/><i>M0 · blocks everything</i>"]:::milestone
    V0["V0 · vector conventions"]:::contract
    Rs["R-swift · XCTest runner"]
    X1["X1 · external: Supabase / Railway + region"]
  end

  subgraph ph1 ["Phase 1 · Contracts"]
    P1["P1 · protocol pkg<br/>schemas, Client / Server split"]:::contract
    I1["I1 · DB schema + migrations<br/>7 tables, roles, RLS tripwire"]:::contract
    I3["I3 · auth port<br/>verify / link / delete, local JWT"]:::contract
    V15["V1–V5 · vector suites"]:::contract
  end

  subgraph ph2 ["Phase 2 · Walking skeleton"]
    P2["P2 · engine TS<br/>reducer, comparator, nav (red→green)"]
    S1["S1 · api · create / join / view"]
    S2["S2 · session svc<br/>handshake, actor, flush, hydrate"]
    C1["C1 · web client · codec, store, grid"]
    M1["M1 · walking skeleton"]:::milestone
  end

  subgraph ph3 ["Phase 3 · Correctness and Identity"]
    M2["M2 · completion + sim harness"]:::milestone
    M3["M3 · identity"]:::milestone
    G1["G1 · ingestion ACL hardening"]
    P3["P3 · Swift engine port<br/><i>background from Phase 1</i>"]
  end

  subgraph ph4 ["Phase 4 · Client breadth"]
    M4["M4 · mobile web"]:::milestone
    M5["M5 · iOS"]:::milestone
  end

  subgraph ph5 ["Phase 5 · Parity, then polish"]
    M6["M6 · parity"]:::milestone
    M7["M7 · polish"]:::milestone
  end

  %% Phase 0 fans out to everything (F0 blocks all)
  F0 --> V0 & P1 & I1 & I3 & Rs & X1

  %% vectors and engine
  V0 --> V15
  V15 --> P2
  P1 --> P2

  %% services and clients
  P1 --> S1 & S2 & C1
  I1 --> S1 & S2
  I3 --> S1
  P2 --> S2
  V15 --> C1

  %% Swift port (background, vectors keep it honest)
  Rs --> P3
  V15 --> P3

  %% walking skeleton
  S1 --> M1
  S2 --> M1
  C1 --> M1

  %% post-M1 fan-out
  M1 --> M2 & M3 & G1
  M1 -. "after M1 / C1" .-> M4

  %% correctness gates iOS; both feed parity
  M2 --> M5
  P3 --> M5

  M2 --> M6
  M3 --> M6
  M4 --> M6
  M5 --> M6
  M6 --> M7
```

Load-bearing sequential edges (cannot be parallelized away):

1. Scaffold before anything.
2. Vector conventions before vector suites (one file format, two runners).
3. Vectors before engine implementation — the spec is the failing test (DESIGN.md §11).
4. Protocol package before both services and both clients.
5. api + session + web all exist before M1 integration.
6. M1 before M2 (completion and the simulation harness need a working actor pipeline).
7. M2 before M5/M6 (iOS conforms to a server whose behavior has stopped moving).

Open decision to record in Phase 1: whether `packages/engine` imports types from
`packages/protocol` or defines its own domain types with the session adapter mapping
between them. Leaning dependency-free engine (purity, symmetry with the Swift port);
vectors pin both sides against drift. Decide once, in writing, in the PR that starts P2.

## Spike track (close technical unknowns before building on them)

DESIGN.md §15 is the uncertainty register. Some entries are tune-with-measurement and
stay at their assigned milestones (flush thresholds, passivation delay). The rest are
answerable now for a day or less of throwaway work each, and several would invalidate
design decisions if the answer surprises us. Those get spiked during Phase 0 and
Phase 1, before anything substantial is built on top of them.

Rules: every spike is timeboxed; spike code is throwaway and never merges. The merged
artifact is a short written answer in `reports/spikes/`, plus an update to DESIGN.md
(§14/§15) where it changes a decision. A build track does not start while a spike it
depends on is open.

- [x] **SP1 Guest upgrade keeps `user_id`** (half day). Supabase anonymous sign-in,
      then link Apple or Discord: same UUID before and after? D09's "everything keys
      on `user_id`" axiom rests on this. If it fails, guest identity needs a redesign
      before M3, not during it. Blocks: 1.1g design, M3.
      Answered yes; see `reports/spikes/sp1-guest-upgrade-keeps-user-id.md`. D09
      stands. Collision cases (email or OAuth identity already owned) fail closed
      and are a sign-in, not a merge; M3 handles them as product scope.
- [x] **SP2 Local JWT verification** (half day). Verify Supabase access tokens against
      published keys with zero per-request network calls: JWKS shape, key rotation,
      the anonymous claim. Blocks: 1.1g.
      Answered yes; see `reports/spikes/sp2-local-jwt-verification.md`. New projects
      sign user tokens with asymmetric ES256 and publish a JWKS; a background refresh
      into an in-memory `jose` key set verifies every token offline. `sub` and
      `is_anonymous` are present as SP1 assumed. D05/§8 hold unchanged. 1.1g unblocked.
- [x] **SP3 Railway reality check** (one day). Toy WS echo service deployed in the
      two-service shape: idle socket timeouts, `permessage-deflate` pass-through,
      private-network reachability for `/internal`, pricing under N idle sockets.
      Closes the §15 Railway and private-network questions early instead of at M1.
      Fly.io is the named fallback if it disappoints. Blocks: Wave 2.2.
      Deliberately scheduled late: run it just before Wave 2.2 commits to the
      two-service deploy shape. It needs a Railway account, the spike stays
      throwaway, and no hosted dependency lands in code before then.
      Owner Railway login done (2026-07-08); spike dispatched the same day.
      Answered: conditional GO; see `reports/spikes/sp3-railway-reality-check.md`.
      Networking is clean on every axis: no minute-scale idle close (a bare socket
      survived the full 15-minute window; a 25 s ping round-trips), the edge is a
      transparent WS proxy that forwards the deflate negotiation header, and
      `service.railway.internal` works service-to-service while staying NXDOMAIN
      publicly, validating the `/internal` static-bearer shape. CLI bootstrap
      pattern validated end to end; pricing is usage-based and memory-led, no app
      sleep. One owner action before Wave 2.2 commits: the Metal source builder
      failed 5/5 on the Trial account (prebuilt image deploys worked), so prove a
      from-source build after upgrading off Trial, or ship CI-built images;
      Fly.io stays the one-day fallback.
- [x] **SP4 Session WS library + snapshot size** (one day). Pick the server WS library
      (ws vs uWebSockets.js vs platform), check backpressure behavior, and measure a
      real 25×25 board payload under `permessage-deflate` against the under-20 KB
      claim (PROTOCOL.md §1). Blocks: 2.1c.
      Pick `ws`; see `reports/spikes/sp4-ws-library-snapshot-size.md`. Both `ws` and
      uWebSockets.js expose backpressure and a kill switch (proven empirically:
      `bufferedAmount` climbs to the cap, `terminate()`/`closeOnBackpressureLimit`
      drops the slow client), so the tie breaks on deploy friction, where uWS is
      npm-absent and ABI-pinned (failed to load on Node 24 until its newest release),
      colliding with the fresh-clone launch gate. The under-20 KB claim holds
      comfortably: worst-case 25×25 board is 34.8 KB raw, 2.95 KB compressed (~6.6x
      under budget); §1 unchanged. Enable deflate only on the reconnect snapshot, not
      the keystroke stream (~220 KB/conn otherwise). 2.1c unblocked.
- [x] **SP5 Puzzle corpus** (one day). Collect real XWord Info JSON in volume; measure
      rebus lengths (is the cap of 10 right?), digits and punctuation in solutions,
      grid sizes, and feature flags in the wild. Closes the §15 charset and rebus-cap
      questions with data; feeds the ingestion ACL's named rejections. Blocks: G1
      scope, comparator vector edge cases (1.1c).
      Answered; see `reports/spikes/sp5-puzzle-corpus.md`. Cap of 10 holds (observed
      max 4, documented standard max ~7); charset stays `A-Z0-9` with first-char
      acceptance covering rare punctuation rebus and a named `UNSOLVABLE_CELL` for
      whole-symbol cells. §15 charset and rebus-cap items closed. G1 gains named
      rejections `UNSOLVABLE_CELL`, `REBUS_TOO_LONG`, `OVERSIZE_GRID`,
      `AMBIGUOUS_SOLUTION`; do not reject asymmetric or unchecked grids.
- [x] **SP6 Recover the frozen v2/v3 reports** (half day). Land
      `reports/v2-spec-extraction.md` and `reports/v3-mining.md`; confirm
      `canEscapeWord` semantics (flagged "confirm" in DESIGN.md §5) and the exact v2
      pixel constants the web grid will want. Blocks: 1.1d planned additions, M6
      parity checklist.

Wave 0.2b doubles as the Swift-parity spike: the XCTest runner consuming one real
vector answers whether byte-identical JSON semantics hold across ports before P3
invests in the full engine.

## UX track (cross-cutting)

Most of the product risk after M1 sits in client look and feel: grid rendering,
keyboard and touch input, presence motion, mobile ergonomics, native iOS polish.
Vectors cannot pin feel, so UX runs as a background track alongside the correctness
spine, the way the Swift port does:

- **Starts in Phase 1** (Wave 1.1 track h): an interaction playground in `apps/web` on
  fake data, no server. Grid rendering per DESIGN.md §10, input handling driven by the
  navigation vectors, flash and cursor motion prototypes. Findings shape the Wave 2.1d
  store and grid before they are built for real.
- **Flesh-out gates.** The client sections below (Wave 2.1d, Phase 4 both tracks,
  Phase 5) are deliberately thin. At entry to each, expand it into a concrete
  interaction spec: screens, input edge cases, motion timings, layout. The spec lands
  as a PR against this file, and against DESIGN.md §10 where the rule is durable.
  Building before the spec exists is the failure mode this gate blocks.
- **Default to NYT where nothing is decided.** Wherever a behavior is deferred, or no
  one has deliberately chosen one, do what the NYT crossword does: solvers arrive
  trained on it. Deviating from what solvers already know is always a deliberate,
  recorded decision (a vector, a spec line, or a decision-log entry), never an
  accident.
- **Dogfood at every client milestone exit.** A real solve, real puzzle, real friends,
  real devices. Feel findings become vectors where possible (navigation, store) and
  spec updates where not (motion, layout).
- **Web settles semantics before iOS renders them.** By M5 every shared interaction
  rule is vectored and proven in the web client, so iOS effort goes to rendering
  quality and platform feel, which is why the app is native at all.
- **Owner smoke tests are the taste instrument.** The product owner (Eamon) personally
  smoke-tests at scheduled checkpoints, not incidentally: the 1.1h playground before
  the 2.1d interaction spec is written, the M1 skeleton (typing feel: latency, flash,
  cursor), the M2 completion moment, and a first pass on every Phase 4 build before
  friends see it. Findings file as taste notes against the relevant flesh-out spec.
  The friends dogfood then confirms; it does not discover.

## Phase 0 — Foundation (= M0)

### Wave 0.1 — repo scaffold (single agent, sequential) — DONE

- [x] Docs at root as `DESIGN.md` / `PROTOCOL.md`; references resolve
- [x] pnpm workspace: `packages/engine`, `packages/protocol`, `apps/api`, `apps/session`,
      `apps/web`, `apps/ios`, `vectors/`, `reports/`
- [x] Base tsconfig, eslint, prettier, vitest wiring
- [x] Boundary enforcement (dependency-cruiser): engine imports nothing, protocol imports
      no workspace code, apps never import each other, packages never import apps
- [x] CI: lint + boundaries + typecheck + unit on every push
- [x] `CLAUDE.md` conventions for multi-agent work
- [x] This file

**Exit: fresh clone → `pnpm install && pnpm lint && pnpm typecheck && pnpm test` green in CI.**
(Fresh-clone reproducibility is a launch gate; it starts true and stays true.)

### Wave 0.2 — three parallel tracks

- [x] **a. Vector harness**: `vectors/` conventions (file naming, case shape, runner
      discovery) + vitest runner in `packages/engine` + one deliberately failing
      reducer vector (landed as a checked skip manifest with an honest-failure
      guard, keeping CI green; see `packages/engine/src/vectors.test.ts`)
- [x] **b. Swift runner**: minimal Swift package under `apps/ios` + XCTest runner
      consuming the same JSON + macOS CI job path-filtered to `apps/ios/**` and
      `vectors/**`
      Landed in `apps/ios`: a SwiftPM package (no Xcode project) with an empty
      `CrossyEngine` target and the `VectorRunnerTests` XCTest runner mirroring
      `packages/engine/src/vectors.test.ts` (strict discovery, Codable shape validation,
      checked `apps/ios/vectors.skip.json`, honest-failure guard). Green with all four
      families surfaced as `XCTSkip`; CI is a separate macos-latest `ios.yml`,
      path-filtered. Spike answer: byte-identical JSON vector semantics hold across
      ports; the one Wave 3 caveat is ASCII-only casing (INV-1), never Swift `String`
      case mapping or canonical `==`.
- [ ] **c. Postgres wiring**: Drizzle Kit + an empty migration applied by a
      Testcontainers CI job; create the Supabase project and choose the region
      (closes the region open question, DESIGN.md §15)
      Drizzle Kit, the first migration, and the Testcontainers proof landed in
      `packages/db` (a shared package: single-writer-per-table governs writes, but
      both services build against one schema, and apps never import each other).
      `pnpm test` applies the committed migration against real Postgres and fails
      loudly without Docker (no silent skips). Region research is closed: recommend
      `us-east-1` (East US / Virginia), co-located with Railway's US East where the
      session service sits, since Railway has no Canadian region; see
      `reports/spikes/wave-0.2c-region-note.md`. Box stays open on the one remaining
      owner action: create the Supabase project (owner-only) in that region and
      close DESIGN §15's region line. Owner call (2026-07-08): this moves from
      pre-M1 to deploy time (Wave 2.2). M1 integration runs on the local Supabase
      stack; SP2 verified `supabase start` auto-generates an ES256 signing key, so
      the auth port sees the same token shape locally as hosted. Nothing before
      deploy needs a hosted project (auth sits behind a port, Postgres runs real
      via Testcontainers).

**Exit (= M0): both runners prove a vector fails honestly against the unimplemented
engine while CI stays green (TypeScript: done, a guard asserts the run throws;
Swift: done, the same guard in XCTest); Testcontainers wired.**

## Phase 1 — Contracts (the fan-out enabler)

### Wave 1.1 — up to eight parallel tracks, all depending only on Phase 0

| Track | Work                                                                                                                                                             | Unblocks        |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| a     | `packages/protocol`: every message schema from PROTOCOL.md §§2–6, `ServerPuzzle`/`ClientPuzzle` split (INV-6), error codes, contract snapshot tests              | S1, S2, C1      |
| b     | Reducer vectors: no-ops, overwrites, ASCII normalization (incl. Turkish-İ), `firstFillAt`, seq assignment                                                        | P2              |
| c     | Comparator + completion-matrix vectors: full/first-char/case acceptance, level-triggered re-check, exactly-one-completion                                        | P2, M2          |
| d     | Navigation vectors: the 12 seed cases (PROTOCOL.md §13) + planned additions (word bounds, Tab, typing wrap, backspace)                                           | P2, C1          |
| e     | Client-store vectors: overlay echo, error-clears-overlay, gap→sync, snapshot reconciliation, crash rollback                                                      | C1, C2          |
| f     | DB schema + migrations: all seven tables (DESIGN.md §9), least-privilege roles per service, RLS deny-all tripwire                                                | S1, S2          |
| g     | Auth port: interface, Supabase adapter with local JWT verification, in-memory fake for tests                                                                     | S1              |
| h     | UX playground: Vite scaffold in `apps/web` with a grid interaction prototype on fake data (rendering rules DESIGN.md §10, navigation vectors as the input model) | C1, M4/M5 specs |

Progress:

- [x] **a** landed: `packages/protocol` with every §§2–6 message, the structural
      `ServerPuzzle`/`ClientPuzzle` split (branded `Solution`, compile-time golden,
      INV-6), the §11 error table as data, and hand-rolled decoders (no runtime
      deps; zod rejected so exported types stand alone and map 1:1 to Swift
      Codable). 47 tests, 33 of them snapshot tests from PROTOCOL.md's literal
      examples. Five PROTOCOL.md ambiguities reported, none blocking (welcome
      version echo, no literal puzzle example, unknown-sequenced-event posture,
      cleared-cell `by` reservation, degenerate N-1 at v1).
- [x] **f** landed: all seven tables in `packages/db` with an expand/contract
      migration dropping `_scaffold_marker`. INV-7 encoded physically: NOLOGIN
      service roles (`crossy_api`, `crossy_session`) with least-privilege grants,
      `cell_events` immutability as INSERT+SELECT only, session's users read
      column-scoped to `user_id, display_name`, deny-all RLS on all seven tables
      with a live tripwire test (`authenticated` holds SELECT yet reads zero
      rows). One real §9 gap flagged: the API has no read grant on session-owned
      tables, which the Archive module will need as an expand migration.
- [x] **h** landed (owner taste pass pending, which is the Phase 1 exit item):
      Vite + React playground in `apps/web`, run with
      `pnpm --filter @crossy/web dev`. SVG grid per DESIGN §10 with the SP6 v2
      constants, two boards (the 5x4 vector fixture and a 15x15 with circles,
      pre-fills, a wrong cell, and fake presence), dark/light themes, and a pure
      navigation module passing all 12 seed vectors, marked throwaway until the
      engine lands (2.1d). The two open decisions ship as instant A/B toggles
      defaulting to v2 behavior: Shift+Tab landing and backspace-across-blocks.
      Findings for the 2.1d spec: count-badge position collides with clue
      numbers at SP6's coordinates; Tab axis-crossing is underspecified;
      filled-skip's home (primitive vs composition) needs the track d vectors to
      decide. First owner taste pass done (2026-07-08): defaults accepted,
      backspace-across-blocks confirmed as the v2 behavior. Shift+Tab settled
      by the v2 source audit (`reports/v2-navigation-audit.md`): v2 shipped a
      buggy one-step walk that never reaches a mid-word gap and can wander
      into unrelated clues from column-0 starts; DESIGN section 5 already
      specifies the symmetric first-empty scan the owner expects, so track d
      pins the symmetric scan and does not port v2's mechanism. The audit also
      settled Tab axis behavior (v2 never crosses axes; wraps within the clue
      list, direction unchanged) and rebus (v2 had no rebus entry at all), so
      rebus input UX is designed fresh in the 2.1d interaction spec.
- [x] **b** landed: 22 reducer cases across six clusters (no-op, overwrite/clear
      attribution, INV-4 terminal freeze, INV-1 normalization with the Turkish
      pin, firstFillAt lifecycle, INV-2 seq assignment), every case citing the
      PROTOCOL.md sentence it pins. New README convention: rejections encode as
      `then.error` + empty events + unchanged state, since the §13 shape cannot
      express them (primary finding for a PROTOCOL.md amendment). Second
      finding: reducer-vs-actor ownership of normalization is stated
      inconsistently across DESIGN §3 and §5; vectors pin it in the reducer for
      cross-port determinism. Idempotency confirmed session-layer, not reducer.
- [x] **c** landed: 8 comparator cases (full/first-char, symmetric ASCII fold,
      digits, the Turkish pin, the SP5 `A/B` rebus edge) and a new `completion`
      family (7 cases: fires on full-correct, level-triggered re-check,
      exactly-one INV-3, terminal freeze INV-4, concurrent last-two) with its
      own shape since completion needs per-cell solutions the reducer shape
      lacks. Runner and README extended; remaining unregistered family is
      client store (track e). Findings: whether the comparator accepts
      unenterable full-string matches (`A/B`) is deliberately unpinned;
      `gameCompleted.stats` is actor territory, not engine.
- [x] **g** landed: `packages/auth` with the `AuthPort` interface (typed
      failure union, no thrown errors, services never import jose), the
      Supabase adapter implementing SP2's design (ES256 allowlist refusing
      HS256, injected JWKS fetcher, background refresh, fail-closed unknown
      kid with one debounced refresh, zero network on verify), and the
      in-memory fake minting real ES256 tokens. One contract suite runs
      against both implementations; 41 tests. Boundary decision recorded in
      the package: linkIdentity and deleteUser belong to the API's identity
      module (client-driven OAuth flow; single-writer on `users`), not the
      shared package. Finding: DESIGN §8's deleteUser sentence conflates the
      vendor-identity call with the API-owned tombstone write.
- [x] **e** landed: `client-store` as the fifth vector family (14 cases:
      overlay lifecycle, echo/error clearing per INV-10, gap-triggers-resync,
      snapshot reconciliation with confirmed-drop/live-resend/aged-out-drop,
      reconnect, crash rollback), with its case shape defined normatively in
      the README (store state, ordered local/server stimulus, expected
      overlay/render/send). New foreign-family mechanism in the runner
      manifest: `foreign.families` never binds to the engine (consumer:
      apps/web + iOS store, Wave 2.1d), disjoint from the drain-at-2.1a
      bucket. Findings: the age-out window K has no specified measurement;
      §13's incoming-message list omits `error` though its own required case
      needs it; store sync states are README-defined, not protocol-defined.
- [x] **docs consolidation** landed: PROTOCOL.md and DESIGN.md moved into
      agreement with the Wave 1.1 vectors and the reviewed findings above.
      Clarified: section 13 rejection encoding, `error` in the client-store
      incoming list, the three client connection states, unknown-sequenced
      posture, cleared-cell `by` reservation, v1 supported set is {1},
      normalization pinned in the reducer (DESIGN sections 3 and 5),
      deleteUser split into vendor call plus API-owned tombstone (section 8),
      API read-grant gap on session tables recorded (section 9). Recorded as
      explicitly open: welcome version echo, the age-out measure (seq-delta
      proposal, close by M2), comparator acceptance of unenterable full-string
      matches. Follow-up candidate: DESIGN section 8 still describes the auth
      port as three functions; packages/auth ships `verify` only.
- [x] **d** landed, closing Wave 1.1: 26 new cases across six clusters (word
      bounds, Tab, Shift+Tab, typing advance, full-word asymmetry, backspace
      step-back), encoded via an optional `when.op` discriminator so the 12
      seed cases stay byte-identical. Owner decisions pinned (2026-07-08):
      symmetric first-empty Shift+Tab (the audit's mid-gap trace is now a
      case), backspace crossing blocks into the previous word, Tab never
      crossing axes (landing cell and unchanged direction both asserted on
      wrap). Filled-skip decision, recorded in vectors/README.md: filled-skip
      is a property of the named operations that need it (tab, typing), not a
      flag on the advance primitive and not caller-side composition, since
      v2's Shift+Tab bugs lived exactly in caller-side composition. TS runner
      34 passed | 89 skipped; Swift 14 executed | 5 skips, navigation's skip
      carrying 38 labels. Finding: the 1.1h playground's navigation module
      consumes only the seed file; wiring the new ops into a real consumer is
      2.1d store work.

Wave 1.1 is complete. Phase 1 exit is fully met: the last item, the
engine/protocol type decision, is recorded in packages/engine/README.md
(landed with Wave 2.1a, 2026-07-08).

**Exit: all vector suites committed and parsed by both runners (red is fine —
unimplemented is the point); protocol package compiles with snapshot tests green;
migrations apply cleanly on Testcontainers; the engine/protocol type decision recorded;
the 1.1h playground has had its first owner taste pass; every spike a Phase 2 track
depends on is closed with a written answer.**

## Phase 2 — Walking skeleton (= M1)

### Wave 2.1 — four parallel tracks

| Track | Work                                                                                                                                       |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| a     | `packages/engine` TS: reducer, comparator, navigation — Phase 1 vectors red → green                                                        |
| b     | `apps/api` slice: `POST /puzzles` (happy-path fixture ingest only), `POST /games` + invite codes, join, `GET /games/{id}`, JIT user upsert |
| c     | `apps/session`: handshake (PROTOCOL.md §2), actor mailbox, hydrate, `placeLetter` → `cellSet` broadcast                                    |
| d     | `apps/web` skeleton: WS codec, store + connection state machine driven by client-store vectors, minimal SVG grid                           |

Track d has a UX flesh-out gate (see the UX track): the desktop interaction spec, grid
input and selection, is written before the store and grid are built, and the Wave 1.1h
playground is the base it builds on.

Progress:

- [x] **a** landed: pure TS engine, all four families drained red to green (75
      cases: reducer 22, navigation 38, comparator 8, completion 7). Engine
      suite 109 passed | 14 foreign client-store skips; dependency-cruiser 0
      violations, so INV-9 holds with zero imports. Type-ownership decision
      recorded in packages/engine/README.md, closing Phase 1 exit: the engine
      owns dependency-free domain types, packages/protocol owns wire types,
      apps adapt at their boundary, and the vectors are what keep the two type
      worlds honest. The honest-failure guard was repointed at the foreign
      family's never-bound invariant. Notes: the vector clue model counts
      singleton runs as clues (the Tab cases pin it; real puzzles will not
      have singletons); INVALID_CELL is implemented per the PROTOCOL section 5
      validation order though no vector exercises it yet.
- [x] **b** landed: apps/api walking skeleton on Hono (zero-dep core,
      in-process test dispatch, deps injected; decision in apps/api/README.md).
      POST /puzzles fixture ingest, POST /games with DESIGN section 7 invite
      codes verbatim, idempotent non-demoting join, GET /games/{id}. 26 tests;
      the suite connects AS crossy_api so the migration grants are exercised
      (INV-7 proven by a denied game_state INSERT). INV-6 structural via
      ClientPuzzle types plus a deep-scan backstop. JIT upsert is monotonic
      per SP1 (permanent never reverts to guest). Findings for the next doc
      amendment pass: DESIGN section 7 says the game view carries a "board
      bootstrap" but PROTOCOL section 12 (followed, per precedence) has no
      board there and the API holds no game_state read grant; the REST error
      vocabulary is unspecified, a small proposed set ships in
      apps/api/src/http/errors.ts; XWord Info translation, URL ingest, and the
      G1 rejections are deliberately deferred to Phase 3 Track C.
- [x] **c** landed: apps/session walking skeleton on ws. Handshake with every
      PROTOCOL section 2 fatal path tested, one serial mailbox per game actor
      (a FIFO drained by one loop that awaits full settlement, so ordering
      survives the async flush coming in 2.2), engine consumed through
      wire/domain adapters, hydrate reads only. 18 tests; INV-2 proven by two
      racing sockets observing one identical (seq, commandId) order, INV-3 by
      racing the last two cells, INV-4 by post-terminal rejection, INV-6 by
      frame inspection. Deferred to 2.2 on purpose: persistence writes,
      requestSync, checkRequest, presence; recentCommandIds kept as a K=64
      ring pending the age-out ruling. Findings for the amendment ledger:
      handshake check order is unspecified (implemented version, token, game,
      denylist, membership); denylist must precede membership or DENIED is
      unreachable for exactly the kicked users it exists for, worth pinning;
      malformed post-handshake frames have no section 11 code (dropped and
      logged); wire gameCompleted needs an actor adapter for at and stats;
      participantCount is best-effort until cell_events writes land in 2.2.
      Hardening note for 2.2: run the session suite under the crossy_session
      role the way the api suite runs as crossy_api.
- [x] **d** landed, closing Wave 2.1: web client skeleton built on the
      owner-approved interaction spec below. The store executes all 14
      client-store vectors against the real GameStore (strict discovery, wire
      frames decoded through the protocol codec); the Space cursor motion
      landed first as three vector cases on the existing advance op (engine
      executes them, Swift shape-validates 41 navigation labels); the
      playground's throwaway navigation module and both A/B toggles are
      deleted, all cursor movement now through @crossy/engine ops. Runtime
      verified by driving headless Firefox: overlay-before-echo, Space
      clear-and-advance, conflict flash at 300 ms, resync and reconnect pills,
      buffered command re-send on reconnect, terminal freeze with navigation
      live. One defect found and fixed by the drive: SVG glyphs intercepted
      clicks on filled cells; grid overlays are now pointer-events none.
      Findings: no-op clears are suppressed client-side (empty-cell Space or
      Backspace sends nothing, since a wire no-op consumes a seq), worth a
      spec line; the client-store family pins store semantics, not literal
      frame bytes (the suite expands sparse stimuli to full frames before
      decoding), worth recording in the README next amendment pass.

Wave 2.1 is complete (2026-07-08). Wave 2.2 integration is unblocked; its
deploy step waits on the owner's Railway account (SP3).

#### Wave 2.1d desktop interaction spec

Flesh-out gate for track d (UX track). Scope: the walking-skeleton web client only,
one game screen, desktop keyboard and mouse. No touch, no on-screen keyboard, no rebus,
no clue-list sidebar beyond the active-clue bar. Mobile web (M4) and mechanics parity
(M6) own everything deferred here. Navigation and store semantics are pinned by the Wave
1.1 vectors and cited, not restated; this spec owns only what vectors cannot pin: feel,
timing, layout, visual precedence, input mapping. The 1.1h playground is the base; where
its current defaults disagree with a settled verdict, the verdict wins (see Playground
reconciliation).

Settled verdicts, law here (ROADMAP Wave 1.1 track d; `reports/v2-navigation-audit.md`):
symmetric first-empty Shift+Tab, backspace crossing blocks, Tab never crossing axes, v2
defaults elsewhere.

**Selection model.** State is one cursor `{cell, direction}`, plus the active word
derived as the `wordBounds` run through the cursor on the current axis
(`vectors/v1/navigation/word-bounds.json`). Three distinct pointer paths, v2's, ported
verbatim (audit catalog):

- Click a playable cell other than the current cell: move the cursor there, keep
  direction. Clicking a block is a no-op.
- Click the already-current cell: toggle direction, do not move.
- Click a clue in the clue list: jump to that clue's start cell unconditionally, set
  direction to the clue's axis. No first-empty scan runs on this path; it is neither Tab
  nor Shift+Tab. The skeleton renders the active-clue bar at minimum; a full clue list is
  optional in the skeleton but its click rule is pinned now.

**Keyboard map (skeleton).**

| Key                             | Effect                                                                                                                                                                                        | Pinned by                                         |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `A-Z`, `a-z`, `0-9` (single)    | place letter; ASCII-uppercase before send (INV-1); advance via the `typing` op: filled-skip inside the word, wrap to the word's first empty cell if incomplete, else stay on the last cell    | `typing-advance.json`, `full-word-asymmetry.json` |
| Arrow along the current axis    | move one cell, block-skip, no filled-skip, clamp at edges                                                                                                                                     | `single-cell-advance.json`                        |
| Arrow across the current axis   | toggle direction to that axis, do not move                                                                                                                                                    | DESIGN §5; audit item 7                           |
| `Tab`                           | next clue's first empty cell, else its start when full; wraps to the grid's first playable cell past the last clue; never crosses axes                                                        | `next-word.json`, `full-word-asymmetry.json`      |
| `Shift+Tab`                     | previous clue's first empty cell (symmetric scan from its start); its end when full; wraps, never crosses axes                                                                                | `previous-word.json`                              |
| `Backspace`, `Delete` (aliased) | clear the current cell if non-empty and stay; if already empty, step back with block-skip across word boundaries into the previous word and clear there                                       | `backspace-step-back.json`                        |
| `Space`                         | clear the current cell (a `clearCell` if non-empty) and advance exactly one cell forward within the word, no filled-skip, clamping at the word end; never toggles direction (Decision 2.1d-5) | vector due in 2.1d, before the handler is built   |

The `Space` rule is the first application of the UX track's NYT-default principle: v2
had no Space handling and no vector pins one yet, so the behavior defaults to what
solvers already know.

Not handled in the skeleton, each deferred to the wave that owns it: `Enter` and
`Escape` are no-ops (v2 handled neither; audit); rebus and multi-character entry (buffer
input, M6); the on-screen keyboard (M4); touch and swipe mapping (M4). Modifier chords
(`Ctrl`, `Meta`, `Alt`) are left to the browser.

**Navigation after a terminal state.** After `completed` or `abandoned`, navigation
stays live and mutation freezes: click, click-toggle, arrows, Tab, and Shift+Tab keep
working; typing, Space, Backspace, Delete, and clear are refused locally and never
reach the wire (Space mutates under Decision 2.1d-5, so it freezes with them). DESIGN
INV-4 concerns board mutation only, so a frozen board stays explorable for the
post-game screen. This matches v2 (audit: the terminal guard gates only Backspace,
Delete, and typing).

**Connection and overlay presentation.** The store's three connection states (`live`,
`resyncing`, `reconnecting`) and every overlay transition are pinned by the client-store
vectors (`vectors/v1/client-store/`: `local-command.json`, `echo-and-error.json`,
`sequencing.json`, `snapshot-reconciliation.json`) and PROTOCOL §7 and §8; the vectors
deliberately leave the flash and the state chrome to the view. This spec fixes only the
view:

- `live`: no chrome.
- `resyncing` and `reconnecting`: one non-blocking pill above the grid ("Resyncing..." /
  "Reconnecting..."); the grid stays interactive for navigation, mutation buffers in the
  overlay as usual (Decision 2.1d-3).
- Pending overlay letters render identically to confirmed fills, same letter color, no
  dim (Decision 2.1d-4).
- Conflict flash: when an incoming `cellSet` from another user changes a cell you
  currently render non-null (PROTOCOL §8 trigger), the cell fills with the writer's
  presence color at full opacity and fades to transparent over 300 ms, ease-out, leaving
  the new letter (Decision 2.1d-1).

**Motion and layout baseline.** Adopt the SP6 v2 constants the playground already renders
(`reports/spikes/sp6-v2-v3-recovery.md`; `apps/web/src/ui/CrosswordGrid.tsx`,
`apps/web/src/styles.css`) as the skeleton's spec baseline, promoted here from playground
code (Decision 2.1d-6):

- Cell module 36 units, grid scaled to fit; cell stroke 0.6.
- Clue number 10px bold, top-left at (+2, +10); letter 24px centered at y+32, shifted 3
  units left when a teammate indicator shares the cell; circle radius = cell / 2.1.
- Background precedence: black square > current cell > check or cross-reference > active
  word > teammate-here > default (DESIGN §10).
- Color roles: the SP6 dark and light Radix set as transcribed in `styles.css`.
- Board bounds: max-width 620 units on desktop; board max-height 68svh phone, 75svh md,
  70svh lg (SP6).
- The cursor snaps with no tween in the skeleton (Decision 2.1d-2).

**Decisions (owner may veto line by line).**

| #      | Decision                                                                                                                                                                                  | Rationale                                                                                                                                                                                    |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2.1d-1 | Conflict flash: 300 ms, ease-out, writer's presence color fading to transparent                                                                                                           | PROTOCOL §8 pins roughly 300 ms; ease-out front-loads the color so the flip reads instantly, then settles.                                                                                   |
| 2.1d-2 | Cursor and selection snap instantly, no motion tween in the skeleton                                                                                                                      | Typing feel wants zero-latency focus; cursor-motion polish is an M1 taste item, not a skeleton dependency.                                                                                   |
| 2.1d-3 | `resyncing` and `reconnecting` surface as one non-blocking pill; grid stays navigable                                                                                                     | The M1 taste pass needs the states visible without a full status surface; blocking the grid would hide the very latency being judged.                                                        |
| 2.1d-4 | Pending overlay letters render identical to confirmed fills, no dim                                                                                                                       | Optimistic echo should feel immediate and indistinguishable; INV-10 already guarantees reconciliation, so a pending affordance buys nothing here.                                            |
| 2.1d-5 | `Space` clears the current cell and advances one cell forward within the word, clamping at the word end, no filled-skip; direction toggle stays same-cell click and cross-axis arrow only | Owner ruling replacing the vetoed Space-toggle: matches NYT, the first application of the NYT-default principle (UX track); a navigation vector pins it in 2.1d before the handler is built. |
| 2.1d-6 | Adopt the SP6 pixel, color, and board-bound constants as the spec baseline                                                                                                                | The playground already renders them per SP6 and they passed the taste pass; promoting them from code to spec stops them drifting silently.                                                   |

**Playground reconciliation.** The 1.1h playground still defaults `shiftTabMode` to
`v2-asymmetric` (`apps/web/src/App.tsx`, `initState`), which the settled verdict now
overrides. Wave 2.1d deletes both A/B toggles and wires the vector-conformant engine
navigation (symmetric Shift+Tab, cross-block backspace) per `apps/web/README.md`.
Backspace already defaults to the settled `v2-cross-block`. The playground's `Space`
handler toggles direction; 2.1d replaces it with the clear-and-advance rule
(Decision 2.1d-5).

### Wave 2.2 — integration (sequential; needs all of 2.1)

Write-behind flush (~25 events / ~5 s, one transaction with the snapshot), reconnect
resync via full snapshot, SIGTERM drain, Playwright smoke, deploy both services to
Railway (validates the WebSocket + private-network open questions, DESIGN.md §15).

**Exit (= M1): two browsers converge after one is killed mid-word; flush atomicity and
rehydrate proven under Testcontainers; the `/internal` private-network assumption
confirmed on Railway (SP3 should have pre-answered this); owner taste pass on typing
feel (latency, flash, cursor) recorded as notes for the Phase 4 flesh-outs.**

Progress (2026-07-08): the local half of M1 is done; only the Railway deploy remains.
First owner taste pass on the local stack (2026-07-08): positive, no blockers; the
detailed typing-feel notes are deferred by owner call and will be filed against the
Phase 4 flesh-out specs when written up. The taste-note half of the exit stays open
until they land.

- Write-behind flush landed in `apps/session` (`writer.ts`, `actor.ts`): buffered
  cellSets plus the `game_state` snapshot in one transaction at ~25 events or ~5 s
  (named, tunable `FLUSH_EVENT_THRESHOLD`/`FLUSH_INTERVAL_MS`). Atomicity proven under
  Testcontainers (a mid-transaction fault rolls back both; a committed pair rehydrates to
  the exact board, INV-5). Completion flushes synchronously before broadcast (INV-3).
- `participantCount` is now authoritative: DISTINCT `user_id` over `cell_events` inside
  the terminal flush transaction, so joiners and spectators do not count (PROTOCOL.md §4).
- Reconnect resync: `requestSync` replies with a full `sync`, the reconnect `welcome`
  carries real `recentCommandIds`, and `permessage-deflate` compresses snapshot frames
  only (SP4), no standing per-connection zlib context.
- SIGTERM drain (session `main.ts` + `server.drain()`): stop accepting, flush every live
  actor, close sockets 1001; proven to lose nothing accepted.
- Session suite hardened: the server pool runs as the `crossy_session` role, and a test
  proves that role cannot write an api-owned table (INV-7, INV-8).
- M1 Playwright smoke in `e2e/` (run `pnpm smoke`): real api + real session +
  Testcontainers Postgres + two Chromium pages on the built web client. Both scenarios
  pass locally: kill A's socket mid-word then reconnect-and-converge, and restart the
  session service (SIGTERM drain) then reconnect-and-converge from the rehydrated
  snapshot. Wired as a separate CI job (`ci.yml`), not in `pnpm test` (needs a build and
  a browser).
- Deferred (deploy, out of this wave's scope): deploy both services to Railway and confirm
  the `/internal` private-network assumption there (SP3, waits on the owner account); the
  owner typing-feel taste pass on the running smoke. Two client-side findings surfaced and
  fixed in passing: the composition-root pg pools had no error listener, and the reconnect
  backoff reset on every failed attempt after a long-lived drop.
- Docs amendment pass 2 landed (2026-07-08): the Waves 2.1a-2.2 findings ledger folded
  into PROTOCOL.md, DESIGN.md, and vectors/README.md. Pinned: handshake check order with
  denylist strictly before membership (PROTOCOL section 2, which also fixed the reversed
  token bullet), drop-and-log for malformed post-handshake frames (section 11),
  actor-supplied gameCompleted at/stats (section 6), the REST error vocabulary plus the
  four SP5 ingestion rejections (section 12), no-op clear suppression guidance
  (section 5), participantCount over cell_events with the terminal seq excluded (DESIGN
  section 9), CORS as deploy configuration (DESIGN section 7), snapshot-only deflate
  (DESIGN section 6), and the client-store family pinning semantics rather than frame
  bytes (vectors/README.md). DESIGN sections 7 and 8 corrected to match PROTOCOL
  section 12 and packages/auth. Still explicitly open: welcome version echo, the age-out
  measure (seq-delta proposal, close by M2), comparator acceptance of unenterable full
  strings.
- Deploy pipeline landed (2026-07-09) as reviewable repo code, resolving SP3's owner
  action the CI-built-images way (owner upgraded to Railway Pro the same day):
  workspace-aware Dockerfiles for api, session, and a static web service (all three
  built and booted locally against real migrations, JWKS auth, and role-bound Postgres),
  a Deploy workflow that pushes GHCR images on every merge to main and rolls Railway
  (main is golden now: a repo ruleset requires a PR with both CI jobs green, so deploys
  never re-run tests and never happen from a local machine), a create-only provisioning
  script on SP3's validated CLI pattern, hosted-migration and role-binding scripts
  (privilege surface stays in the committed migration; LOGIN binds out of band), a
  post-deploy verify script, and deploy/README.md with the env matrix and owner
  checklist. One session change: /internal moves to an opt-in INTERNAL_PORT second
  listener so the public WS domain 404s it and only the private network answers; unset
  locally, so dev-stack, tests, and the smoke are byte-identical. Remaining to close
  M1's deploy half: owner creates the Supabase project (us-east-1), runs provisioning,
  adds GHCR pull credentials and the RAILWAY_TOKEN secret, first roll, then
  deploy/verify.mjs plus the in-Railway /internal probe.
- Deployed live (2026-07-09), closing M1's deploy half. The owner created the Supabase
  project in us-east-1, applied migrations and bound the service roles (both back
  rolcanlogin = t, rolbypassrls = t, so the Supabase BYPASSRLS caveat is moot), and
  provisioned Railway project `crossy`. The full pipeline then rolled green end to end:
  CI-built images to GHCR, `railway redeploy` per service under the project token.
  deploy/verify.mjs passes every public check: api /health 200, web 200, session WS
  101 with permessage-deflate negotiated through the real edge, public /internal 404.
  The private path is confirmed from a shell inside the api service:
  session.railway.internal:8082 answers 401 without the bearer, so /internal is
  served, private, and fail-closed (DESIGN section 15 lines closed: region, Railway
  builder, internal auth). Live domains: web-production-946c3.up.railway.app,
  api-production-c2d9.up.railway.app, session-production-8b77.up.railway.app.
  Provisioning survived a mid-run Railway CLI v4-to-v5 auto-update (renamed regions,
  new prompts, a dropped login); the script and docs now carry the v5 fixes, plus
  dry-run secret redaction. One honest remainder: the roll ran against unchanged
  image content, so the next content-bearing merge is the first real proof that
  `railway redeploy` picks up a new :latest. M1's exit now waits only on the owner's
  typing-feel taste notes (deferred by owner call, filed against the Phase 4 specs).

## Phase 3 — Correctness core ∥ Identity (= M2 ∥ M3)

- **Track A (M2)**: level-triggered two-phase completion, synchronous terminal flush,
  derived timer, confetti, completion matrix green end-to-end, simulation harness
  (fast-check, seeded) first green run. Tune flush/passivation thresholds with
  measurement. **Exit: a full solve celebrates once, and only once, on both clients;
  harness failures reproduce from a seed number; owner sign-off on the completion
  moment (timer freeze and celebration feel).**
  Progress (2026-07-08): the simulation harness landed with its first green run, in a
  new top-level `sim/` workspace (`@crossy/sim`, placement rationale in sim/README.md):
  fast-check properties drive the real GameActor and the real web GameStore through
  generated multi-client sessions with injected delay, frame loss, disconnect, and
  reconnect. Properties pin INV-2 total order, INV-10 convergence, command idempotency,
  INV-3 exactly-one-completion (including in-place correction races), INV-4 terminal
  freeze, and INV-5 crash-rehydrate consistency (the one Testcontainers-backed
  property, run as crossy_session). Failures print a seed and shrink; SIM_RUNS and
  SIM_SEED deepen or pin runs. No behavior code changed; both divergences found were
  harness-model gaps, minimized from seeds and fixed in the harness. Flush measurement
  under sustained typing and slow trickle recorded in the merge; defaults stay
  25 events / 5 s. Remaining in Track A: the client completion moment (derived timer,
  confetti; waits on the owner's M1 taste notes), threshold tuning with real data, and
  the owner sign-off exit item.
- **Track B (M3)**: Apple + Discord + guest auth, role upgrade, kick with denylist +
  `membership-changed` internal endpoint, abandon with hydrate-on-demand, host
  succession, tombstone deletion. **Exit: a guest joins from a fresh phone, upgrades,
  keeps history; a kicked account finds the link dead.**
  Progress (2026-07-09): M3a, the server-side lifecycle, landed: host-only kick
  (membership delete plus denylist write in one transaction, then a static-bearer
  notify), the session's POST /internal/games/{id}/membership-changed (body is a hint;
  the actor re-reads Postgres and disconnects the disallowed, INV-8; kick on a
  passivated game never hydrates, abandon hydrates on demand and synchronously flushes
  gameAbandoned, INV-4), idempotent spectator-to-solver upgrade, host succession
  (earliest-joined solver, else auto-abandon), and DELETE /account tombstone deletion
  behind an injected vendor port. The kicked-account exit line is proven across both
  suites: join refused DENIED, live socket closed 1008 on notify, reconnect refused
  DENIED not NOT_PARTICIPANT (the pinned denylist-first order). No migration needed;
  existing grants cover it, and a new test proves crossy_session cannot write the
  denylist (INV-7). Config: INTERNAL_BEARER_TOKEN (unset disables the endpoint with
  503, fails closed) and SESSION_INTERNAL_BASE (unset makes the notifier a no-op for
  local stacks). api 81 tests, session 39. Remaining in Track B: M3b at deploy time
  (Apple, Discord, guest upgrade against the hosted project, the real Supabase admin
  deleteUser adapter).
  Owner decision (2026-07-09): account deletion is a soft delete by design. The
  tombstone plus membership cleanup plus host succession that DELETE /identity already
  performs IS the product behavior; the vendor deleteUser port stays deliberately
  unwired, and the Supabase auth row remains. The "real Supabase admin deleteUser
  adapter" item above is closed as won't-do, not pending. Revisit only if a data
  removal obligation (e.g. GDPR erasure request) forces a hard-delete path.
  Client-side identity landed overnight (2026-07-09): the web app boots a runtime
  config (/config.json emitted from env by nginx, so one immutable image serves any
  environment) and an Identity port whose Supabase adapter is the only module allowed
  to import supabase-js (dependency-cruiser enforced). Discord OAuth is wired end to
  end against the hosted project through the api.crossy.party custom auth domain with
  the new-format publishable key; anonymous guests are fully built and ship dark
  behind GUESTS_ENABLED with captchaToken already threaded, because Supabase requires
  a captcha setup for anonymous sign-ins and the owner deferred it. Email has no
  surface by owner decision (no email signups, ever). M3b remainder: light up guests
  (owner Turnstile setup, then a flag flip, no rebuild), Apple, the real Supabase
  admin deleteUser adapter, and the first human Discord click-through, which also
  confirms the custom-domain JWT issuer the services now expect.
- **Track C (background)**: Swift engine port toward green; full ingestion ACL (all
  named rejections, solvability check, 25×25 cap).
  Progress (2026-07-08): the Swift engine port is DONE ahead of schedule. All 78
  engine-bound vector cases execute and pass in XCTest (reducer 22, navigation 41,
  comparator 8, completion 7); client-store stays foreign as designed. CrossyEngine
  imports nothing, Foundation included (INV-9). INV-1 is byte-folded over the UTF-8
  view with all string comparisons byte-wise, never canonical Swift ==, and the
  Turkish pins pass; equivalence arguments per divergence-prone construct are in the
  merge. The runner guards were repointed the same way the TS runner's were at 2.1a.
  Remaining in Track C: the ingestion ACL.
  G1 ingestion ACL landed (2026-07-08), completing Track C. POST /puzzles now ingests
  real XWord Info JSON through a pure anti-corruption layer
  (apps/api/src/puzzles/ingest.ts) with a fixed, tested check order and exactly one
  named rejection per bad puzzle at HTTP 422: UNSOLVABLE_CELL, REBUS_TOO_LONG,
  OVERSIZE_GRID, AMBIGUOUS_SOLUTION, plus DEGENERATE_GRID and DIAGRAMLESS per DESIGN
  section 7. Numbering and word runs derive from grid geometry, never the file's
  numbers (SP5); asymmetric grids and unchecked cells are accepted by explicit test;
  every rejection path is covered by the INV-6 deep-scan, so no response carries
  solution content. apps/api is at 64 tests. Ledger candidates for the next amendment
  pass: the 400 vs 422 status split (proposed in errors.ts), the AMBIGUOUS_SOLUTION
  trigger and the DIAGRAMLESS field name both unverified against live files, and
  barred/uniclue rejections deliberately unimplemented since SP5 records no XWord
  Info trigger for them. URL ingest stays out on purpose: its request contract is
  unspecified anywhere; when specified it lands behind an injected fetcher so tests
  stay network-free.

The one shared seam is the session service's connect-time membership check — a
published contract (DESIGN.md §9), not a free-edit surface.

Docs amendment pass 3 landed (2026-07-09): the G1 and M3a findings folded in.
PROTOCOL section 12 now pins the 400 vs 422 status split, the full six-code
ingestion rejection table, FORBIDDEN and INTERNAL, and DELETE /account; DESIGN
sections 6, 7, and 15 record the abandon body-driven exception, the
INTERNAL_BEARER_TOKEN and SESSION_INTERNAL_BASE deploy variables, the
target-not-a-member vocabulary gap, and the unverified ingestion triggers.

## Phase 4 — Client breadth (= M4 ∥ M5)

**This phase is where the product is won or lost, and these sections are deliberately
thin.** UX flesh-out gate at entry for both tracks: expand each into a full interaction
spec (see the UX track) before building. Budget for iteration here; the milestones
before this one exist so this phase can afford it. An owner smoke test precedes each
track's dogfood exit: friends confirm, they do not discover.

Progress (2026-07-09, overnight push, owner-directed): the web product surfaces were
built ahead of the M4 flesh-out gate by explicit owner call (build end to end
overnight, review in the morning, then tweak or overhaul), so the M4 flesh-out becomes
a reconciliation of the shipped product against the owner's morning taste pass rather
than a blank-page spec. M4's dogfood exit stands unchanged. Landed and deployed:

- A Tailwind v4 design system on the v2-derived token set. A design audit of the v2
  reference export extracted the palette (warm Sand neutral, single Gold accent,
  dashed-rule structure, one elevation recipe, rationed motion), corrected the grid
  renderer's neutral-gray drift back to the warm values, and made the dark-mode board
  pairings a deliberate decision instead of a leftover guess. Fonts self-hosted, no
  CDN anywhere.
- Screens: landing (serif lockup, one gold CTA), create (XWord Info JSON upload with
  every ingestion rejection code surfaced as a plain sentence, INV-6 respected: the
  upload never renders locally), invite links (?game and ?code) with an auth gate for
  the logged-out, spectator auto-join with a one-tap solver upgrade and a single
  dashed watching banner, the mobile-first three-region solve screen (active-clue bar
  with a bottom-sheet clue browser, 30px cell floor, on-screen keyboard sharing the
  hardware keyEffect path), and the completion moment (frozen derived timer,
  reduced-motion-aware gold-and-sand confetti, serif summary).
- This merge was the first content-bearing roll through the pipeline, closing the
  Wave 2.2 honest remainder: railway redeploy provably picks up a new :latest, and
  deploy/verify.mjs passes every public check against the rolled services.
- Follow-ups filed from the build, none blocking: the REST surface has no game name
  field and GET /games/{id} omits the invite code (the client carries two URL-param
  stopgaps until an api PR adds them), firstFillAt arrives only in snapshots so the
  first typist's own timer starts at the next resync (a protocol-owned fix), and
  touch swipes, host roster controls, and rebus stay with their owning milestones.
- The M1 smoke passed unchanged against the rebuilt client (its two hooks, the grid
  testid and the window store handle, were preserved on purpose), so the required
  checks stayed honest through the restyle.

- **Track A (M4)**: mobile web — clue bar, bottom-sheet browser, on-screen keyboard,
  swipes. Flesh-out covers at minimum: touch targets and thumb reach, keyboard layout
  and rebus entry, sheet gestures vs solving gestures, safe areas, landscape.
  **Exit: a phone-only friend solves comfortably, observed in a dogfood session.**
- **Track B (M5)**: iOS — Swift vectors fully green, handshake, Canvas grid renderer,
  native Sign in with Apple, universal links. Liquid Glass assumptions verified at
  kickoff (SP-i1); floor iOS 18, one blur-material fallback below 26 (owner ruling
  2026-07-10, D06 as amended). Flesh-out covers at minimum: Canvas render spec
  matching the web grid rules, haptics, hardware keyboard, Dynamic Type on chrome,
  scenePhase reconnect. **Exit: an iOS user and a web user finish a puzzle together,
  observed in a dogfood session.**

  Track B flesh-out landed (2026-07-09): `apps/ios/DESIGN.md` (look and feel),
  `apps/ios/EXPERIENCE.md` (product and UX), `apps/ios/ARCHITECTURE.md` (module
  graph and store formalism), and `apps/ios/ROADMAP.md` (execution, phases I0
  through I5 with exits; extends through the M6 iOS half and a TestFlight launch). Owner decisions there supersede this bullet's sign-in line: v1 is Discord
  only with named accounts (no guests on iOS), and Sign in with Apple plus passkeys
  land post-v1 as the auth-breadth gate for public App Store release (App Review
  4.8; TestFlight distribution does not trigger it). The M5 exit is unchanged and
  lives at Phase I3.

## Phase 5 — Parity, then polish (= M6 → M7, sequential)

UX flesh-out gate at entry: M6 items are interaction surfaces (rebus entry, check
styling, highlight precedence), not just mechanics. Spec them per platform first.

- **M6**: check styling, rebus input on both platforms, cross-reference highlighting
  (numeric refs and starred clues, D26), circles/shading, image clues; validate the
  rebus length-10 cap against real puzzles (SP5's corpus is the data). **Exit: the
  v2 parity checklist is green, walked personally by the owner on both platforms.**
- **M7**: OG preview images (geometry only, never fills), passivation tuning, presence
  colors everywhere, nightly simulation runs. **Exit: a link pasted in Discord unfurls
  with the grid image.** The grid-image exit landed for completion shares in Wave 13.2
  (the share link unfurls the mosaic card); the invite unfurl stays deliberately
  content-free, so the invite geometry preview remains open.

## Phase 6 — Extension ingest (post-M5 wave)

Design landed: DESIGN.md §7 (extraction-only posture, D21) and PROTOCOL.md §12 (the
`{format, document}` envelope, `UNKNOWN_FORMAT`, `SOLUTION_MISSING`). The point is
legal posture: the user extracts from a page they already have access to, in their
own browser; the server never contacts publishers (D21). Tests before implementation
per track; translator fixtures are synthetic, never real outlet content.

### Wave 6.1 — server tracks (x1 first; x2–x4 parallel after it)

| Track | Work                                                                                                                                                                             | Unblocks   |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| x1    | Envelope dispatch on `POST /puzzles`: deterministic form selection, `UNKNOWN_FORMAT` + `SOLUTION_MISSING` in `http/errors.ts`, `source.format`; legacy bare body byte-compatible | x2–x4, 6.2 |
| x2    | `guardian` translator + synthetic fixtures (tests first)                                                                                                                         | 6.2 e2e    |
| x3    | `amuselabs` translator (server-side blob decode) + fixtures                                                                                                                      | 6.3        |
| x4    | `nyt` translator + fixtures                                                                                                                                                      | 6.3        |

### Wave 6.2 — extension scaffold + first adapter

`apps/extension`: MV3 scaffold (TypeScript, no framework until it hurts), the pairing
handshake with the web app (bearer; pin the mechanism, DESIGN.md §15), and the
Guardian adapter end to end: detect page, extract, post envelope, puzzle appears in
the library. **Exit: a Guardian puzzle solved in a Crossy room, extension-ingested.**

### Wave 6.3 — remaining adapters

NYT and AmuseLabs adapters on x3/x4. **Exit: the owner ingests the day's NYT puzzle
from nytimes.com and solves it in a room.**

### Wave 6.4 — product surface (design pass + inline play)

Precedes packaging: store listings capture this UI. Decisions in DESIGN.md §7 (D22)
and apps/extension/DESIGN.md (play surface). The design language is the product's
(the iOS and web direction), not the current web UI verbatim; the owner reviews
screenshots before merge.

| Track | Work                                                                                                                                                                                                                                                  | Unblocks |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| y1    | Web play intent: a deep link carrying a library puzzle id opens room creation on crossy.party; route pinned in-track, the extension builds it from one constant                                                                                       | y2, y3   |
| y2    | Extension design pass: popup primary action becomes "Play in Crossy" (ingest + open the play intent; add-to-library stays), options page, icons 16/32/48/128 from the committed generator; permissions ride sign-in (one request: auth + API origins) | 6.5      |
| y3    | Inline "Play in Crossy" pill on Guardian + NYT top-level pages: shadow root, MutationObserver re-mount, rendered only after a successful extraction, per-site toggle, no publisher trademarks; AmuseLabs embeds excluded (D22)                        | —        |

**Exit: from a Guardian or NYT page, one click on the pill lands the owner in a
Crossy room with that puzzle; the popup does the same everywhere adapters work.**

### Wave 6.5 — packaging (owner-held gates)

Chrome + Firefox store packaging, privacy policy, listing copy (no publisher
trademarks). Store accounts and submissions are owner actions. **Exit: installable
from both stores.**

## Phase 7 — Ephemeral emoji reactions (post-M5 wave)

Design landed: PROTOCOL.md §5/§6/§9 (the `react` command and the `reaction` notice)
and DESIGN.md §6 + D24 (ephemeral, never persisted; the emoji grapheme rides the wire,
so the set widens without a version bump; clients are receive-any, send-gated). A
reaction is a ~5-second sticker anchored to a cell, sent by any connection (spectators
included), fanned out to the other members and recorded nowhere. The precedent is
cursor relay: presence-family, best-effort, with no reducer or store-state change.

**No vectors this phase.** No reducer, comparator, or client-store semantics change (a
reaction never enters sequenced state), so there is nothing for the shared runners to
pin; the precedent is `moveCursor`/`cursor`, whose relay is pinned by the session's
integration tests, not by vectors.

### Wave 7.1 — contract (this PR)

`react` and `reaction` in PROTOCOL.md (§5 table, §6 notices, §9 semantics), the D24
decision and the DESIGN.md §6 paragraph, this phase in the roadmap, and
`ReactMessage`/`ReactionNotice` plus `decodeReact`/`decodeReaction` with codec tests in
`packages/protocol`. Docs and protocol only; no app code. **Exit: the four checks are
green and the three build waves below have a contract to land against.**

### Wave 7.2 — session relay

`case "react"` beside `moveCursor` in `apps/session/src/server.ts`: a
`REACTION_MAX_PER_SECOND = 5` sliding window per socket, an allowlist constant of the
five v1 graphemes, silent drops (an unpublished emoji, an out-of-range or black-square
cell, over-rate), no echo to the sender, and no recorded state. Integration tests:
relay-not-echo, a silent drop on a bad emoji, on a bad cell, and over-rate, a spectator
can react, and `react` still relays after `gameCompleted`. **Exit: two browsers see
each other's reactions; every rejection is a silent drop; nothing lands in a snapshot.**

### Wave 7.3 — web desktop

Transient reaction state kept out of the sequenced store (a reaction never touches
store state that reconciles against a snapshot); send plus local echo; exported
`REACTION_DECAY_MS = 5000`. The surfaces:

- **Persistent mini-tray** with the send set, and a `/` leader that opens a radial HUD
  around the cursor cell: instant open; a mapped key fires its emoji; an unmapped key
  closes the HUD AND passes through as a normal letter, so an accidental `/` never
  swallows a keystroke; Esc closes; ~1.5 s idle timeout; hold-chord and tap-then-press
  both work; a held key repeats at the rate cap.
- **Direct keys**: `?` fires 🤔 and `!` fires 🎉 without opening the HUD.
- **Sticker layer** in the SVG grid: bleed past the cell, seeded rotation, spring in,
  pile offsets when several land, coalesce on re-tap, and a `prefers-reduced-motion`
  fallback.
- **Keyboard-teaching affordance** (always-on keycap hints): the 🎉 and 🤔 tray slots
  wear `!` and `?` keycaps, the tray wears a `/` keycap, and the HUD labels every
  sticker with its key.

**Exit: a desktop solver reacts by tray, by leader HUD, and by the `!`/`?` direct keys;
stickers decay after `REACTION_DECAY_MS`; the keycap hints teach the shortcuts.**

### Wave 7.4 — web mobile

A fan button that opens the send set; hold-slide-release over the emoji via pointer
events, with a tap-tap fallback (tap the fan, tap an emoji). **Exit: a phone-only
solver sends a reaction both ways.**

### Wave 7.5 — iOS (shipped; polish pass in review)

Shipped in #248: `react`/`reaction` in CrossyProtocol (codec-test twins, shape-only
emoji guard), a stateless `GameStore.react` plus an `onReaction` fan-out (nothing
stored, D24), the CrossyUI sticker book (born-correct placement seeded from each
sticker's stable key, coalesce pulse, 4-per-cell pile cap, 5/s send window,
reduced-motion fade-only), the fan (hold-slide-release plus tap-tap over a pure
state machine), reaction haptics, and the bundled `<`/`>` tap-area enlargement.
Review surfaces: DemoRoom's periodic teammate reactions (🔥 receive-any proof) and
the `-reactionLab` rig.

The owner's device pass (2026-07-14) drives the polish branch
`reactions-5b-ios-polish`: stickers render as a view overlay whose entry, pulse,
and exit are Core Animation transforms of each glyph's one rasterized layer (the
entry-shake fix, the same transform-not-repaint lesson as the web's #247), with
geometry and curves matched to the web layer's numbers; the fan detaches to a
floating glass button above the bar's trailing corner by default (the in-bar
corner variant behind `-reactionFanClueBarCorner`), returning the fan slot's width
to the clue; and the fan stands in every game status at melt rest, so the finished
grid reacts like the web's completed board. **Exit: owner device pass on the steady
entry and the detached fan.** (The floating button is superseded 2026-12-05 by Phase 17:
the fan lives in the deck's verb row.)

## Phase 8 — Personal reaction sets (builds on Phase 7)

Design landed: PROTOCOL.md §9 (the send gate takes any RGI emoji grapheme, the shipped
five relabeled as the default personal set) and §12 (`reactionSet` on `GET`/`PATCH /me`,
the three `REACTION_SET_*` codes), DESIGN.md §6 + D25 (each user configures their own
five, account-synced via `/me`, works for guests; the session never learns of the sets).
Phase 7 shipped a fixed five with the session gating sends to that allowlist; this makes
the five a per-user preference and swaps the allowlist for the emoji-shape gate. The wire
is unchanged: a `react` still carries the grapheme, so the feature is client preferences
plus the gate rewording.

**No vectors, no protocol bump.** Nothing sequenced changes and the codec still enforces
shape only (a non-empty string at most 32 UTF-8 bytes, never emoji-ness, the Phase 7
boundary decided in D24), so `packages/protocol` and `vectors/` are untouched. The send
gate is session-service policy and the set is a client preference synced through the API;
neither is vector ground.

### Wave 8.1 — contract (this PR)

The §9 send-gate rewording (any RGI emoji grapheme, the five relabeled as the default
personal set, the `!`/`?` accelerators bound to slots 1 and 2), the `reactionSet` field
and the three `REACTION_SET_*` codes on `GET`/`PATCH /me` (§12), the D25 decision, the
DESIGN.md §6 sentence, and this phase. Docs only; no app or protocol-package code.
**Exit: the four checks are green and the four build waves below have a contract to land
against.**

### Wave 8.2 — api (blocked on 8.1)

`users.reaction_set` as a nullable column (expand-only, API single writer, INV-7;
migration in `packages/db`), plus the `/me` field: `GET /me` returns it and `PATCH /me`
accepts it, where null resets to the default five and an array validates as exactly five
distinct entries, each one RGI emoji grapheme within 32 UTF-8 bytes, with
`REACTION_SET_LENGTH`, `REACTION_SET_INVALID`, and `REACTION_SET_DUPLICATE` at 422 and a
malformed body at 400 `VALIDATION` (`apps/api/src/http/errors.ts`). **Exit: a user PATCHes
a five-emoji set and reads it back on `GET /me`; every rule violation returns its named
code; a guest can set one.**

### Wave 8.3 — session (blocked on 8.1)

Swap the Wave 7.2 five-grapheme allowlist for the RGI validation gate in
`apps/session/src/server.ts`: a `react` is accepted iff `emoji` matches `/^\p{RGI_Emoji}$/v`
within the 32-UTF-8-byte bound at a valid cell inside the 5/s window; everything else is a
silent drop, unchanged posture. The session learns nothing of personal sets. Integration
tests: a non-default well-formed emoji now relays (the receive-any proof becomes a send
proof), a non-emoji string is still a silent drop, over-rate and bad-cell drops unchanged.
**Exit: any RGI emoji relays; a non-emoji is silently dropped; no allowlist remains.**

### Wave 8.4 — web (blocked on 8.2, 8.3)

Load `reactionSet` from `GET /me` into client state (null renders the defaults), a Settings
section to edit it (a quick-grid of common picks plus a free-entry field that accepts any
pasted or typed emoji, validated client-side against the same RGI rule before `PATCH /me`),
and the send surfaces reading the set: the mini-tray, the leader HUD, and the `!`/`?` direct
keys all fire the configured slots, with slots 1 and 2 wearing the `!`/`?` keycaps wherever
the user put them. **Exit: a solver edits their five in Settings; the tray, HUD, and keys
fire the new set; the keycap hints follow the slots.**

### Wave 8.5 — iOS (blocked on 8.2, 8.3)

A `ReactionSettings` store synced from `GET`/`PATCH /me`, a SettingsScreen section to edit
the five (the system emoji keyboard supplies any emoji, validated against the RGI rule
before write), and the reaction fan reading the set instead of the bundled five. **Exit: an
iOS user edits their five, the fan sends them, and the set matches what web shows for the
same account.**

## Phase 9 — Cross-reference and starred clues (D26)

Recorded for numbering continuity: executed straight off DESIGN.md D26 as Wave 9.1 (web,
#260) and Wave 9.2 (iOS, #262), the revealer lighting the starred clues through the
cross-reference chokepoint. No further waves here.

## Phase 10 — Solver titles (post-game superlatives)

Design landed: `design/post-game/TITLES.md` (plan of record: the stat sheet, the award
ladder, pinned constants), the ANALYSIS.md law amendment (titles count, they never
interpret; one title per solver; evidence numbers allowed, the shared axis stays
forbidden; the unlock moment killed, both owner rulings 2026-07-16), and the `titles`
field on the analysis bundle (PROTOCOL.md section 12). Every solver in a completed
multi-solver room gets at most one superlative (the saboteur, the ice breaker, the
workhorse), awarded by a deterministic gate-and-argmax ladder over a per-solver stat
sheet, both pure engine reducers. The ladder's floor tier is ordinal (its claims exist
for any solver with a fill), so every solver who filled a square is guaranteed a title
in rooms of up to six such solvers. The person moment cards (First square, Last square)
retire in favor of the title cards; the turning point stays on the ribbon.

**Vectors first.** The stat sheet and the ladder are shared normative ground: web and iOS
must agree on who the saboteur was, so `vectors/analysis/titles.json` lands ahead of the
engine, citing the TITLES.md constants.

### Wave 10.1 — contract (this PR)

TITLES.md, the ANALYSIS.md amendment, the PROTOCOL section 12 row, this phase. Docs only;
no app or vector code. **Exit: the four checks are green and the waves below have a
contract to land against.**

### Wave 10.2 — vectors (blocked on 10.1)

`vectors/analysis/titles.json`: stat-sheet cases (each stat exercised, the
overwrite-vs-wrongWrite boundary, the rebus comparator boundary, the self-overwrite
exclusion, clock skew where `at` and `seq` order disagree, the burst-window endpoint,
the odd-grid quadrant boundary, whole-second flooring, marquee slots via starred and
via the length-tier fallback) and award cases (gate refusals, the already-titled
fall-through, both tie-breaks, the zero-fill saboteur, the event-membership solo rule,
the coverage theorem: every specialty gate failing still titles six fillers off the
ordinal floor, a seventh is the documented remainder). **Exit: the runner
shape-validates the family; every case cites the TITLES.md rule it defends.**

### Wave 10.3 — engine (blocked on 10.2)

`titleStats(events, solution, slots)` and `awardTitles(statSheet)` in `packages/engine`,
the ladder a fixed engine constant, slots arriving as data (INV-9), greened against the
Wave 10.2 vectors. **Exit: the vectors pass; the reducers are pure and deterministic.**

### Wave 10.4 — api (blocked on 10.3)

The Archive module lifts the slot list and starred flags from `games.puzzle_snapshot`,
runs the two reducers beside the existing three, and appends `titles` to the analysis
bundle. Gate, cache, and INV-4 reasoning unchanged. **Exit: a completed game with two
or more writers carries its titles; fewer than two writers is empty; no letter rides
out (INV-6).**

### Wave 10.5 — web (blocked on 10.4)

The Analysis tab's Moments section becomes Titles: one card per titled solver (dot, name,
title copy, evidence), First square and Last square retire, unknown keys are ignored.
**Exit: a finished room shows everyone their superlative; a solo solve shows no Titles
section.**

### Wave 10.6 — iOS (blocked on 10.4)

The same swap in the analysis sheet, copy and order matching web. **Exit: the same room
shows the same titles on both platforms.**

## Phase 11 — Sittings (active time over the event log)

Design landed: `design/post-game/SITTINGS.md` (plan of record: the partition, the
active-time mapping, the wire and stats amendments, the presentation rules), DESIGN.md
D29 plus the §2 timer sentence, the PROTOCOL amendments (§4/§6 stats, §12 bundle), and
the vectors. A **sitting** is a maximal run of cell events with consecutive gaps under
`SITTING_GAP_MS` (30 minutes, frozen beside `BURST_WINDOW_MS`); activity is any cell
event, and the partition is a pure projection over the append-only log — no pause
command, "there is no pause" stands. The analysis bundle re-bases onto concatenated
active time (`solveTrace(collapseIdle(events), solution)`; field names and shapes
unchanged; single-sitting games byte-identical), gains the additive `sittings` field
(`{count, spans, wallSeconds}`), and `game_state.stats` gains additive
`activeSolveSeconds` and `sittingCount` (expand/contract; `solveTimeSeconds` keeps wall
clock). Active time becomes the headline Time stat; the sitting count is context; wall
clock is flavor only. Titles keep their wall-clock basis this phase (owner ruling: the
ice-breaker re-base and `marathoner` are a named fast-follow).

**Vectors first.** The partition and the remap are shared normative ground:
`vectors/analysis/sittings.json` and the composed multi-sitting cases in the three
trace-projection files land with the contract, ahead of the engine.

### Wave 11.1 — contract (this PR)

SITTINGS.md, the DESIGN.md D29 entry and §2 sentence, the PROTOCOL §4/§6/§12
amendments, `vectors/analysis/sittings.json`, the composed cases in `momentum.json` /
`moments.json` / `sequence.json`, the vectors README, this phase. Docs and vectors only;
no app or engine code. **Exit: the four checks are green, every pre-existing vector case
is byte-identical, and the waves below have a contract to land against.**

### Wave 11.2 — engine (blocked on 11.1)

`SITTING_GAP_MS`, `collapseIdle(events)`, and `sittings(events, solution)` in
`packages/engine` beside the shipped reducers (which are not edited), greened against
the Wave 11.1 vectors: the two `sittings.json` clusters bind with the same narrow
reader, and the three composed cases assert the
`f(solveTrace(collapseIdle(events), solution))` pipeline. **Exit: the vectors pass; the
reducers are pure (INV-9) and the pre-sittings cases still pass byte-identical.**

### Wave 11.3 — server (blocked on 11.2)

Two halves, one wave. The API's Archive module inserts `collapseIdle` ahead of the trace
and appends `sittings` to the bundle (gate, cache, INV-4 reasoning unchanged; every
completed game gains the re-base retroactively on read). The session's terminal flush
computes `activeSolveSeconds` and `sittingCount` from the flushed event log (importing
the engine reducer, timestamps as data) and freezes them into `stats` beside
`solveTimeSeconds`; `packages/protocol`'s `Stats` gains the two optional fields. **Exit:
a multi-sitting completed game ships a compact bundle with seams; new completions carry
both stats fields; historic frozen rows still decode (fields absent, clients fall
back).**

### Wave 11.4 — web (blocked on 11.3)

Active time becomes the headline Time stat everywhere stats render; "· n sittings"
context appears at 2 or more; the momentum ribbon draws seam ticks from `spans`; wall
clock survives only as flavor copy from `wallSeconds`. **Exit: a two-evening solve reads
as minutes of presence with two seams, and a single-sitting game renders exactly as
before.**

### Wave 11.5 — iOS (blocked on 11.3)

The same swap in the completion stats and the analysis sheet, copy and placement
matching web. **Exit: the same room reads the same time, count, and seams on both
platforms.**

## Phase 12 — Titles revisit (the D29 fast-follow)

Contract landed: the TITLES.md two-bases amendment (`brokeStall` and the room's
`stallSeconds` re-base onto `moments(solveTrace(collapseIdle(events), solution))`,
byte-identical to the bundle's shipped projection, so the ribbon marker and the
ice-breaker card can never fork; `span` and `burst` deliberately stay wall-clock, since
a burst window must never straddle a collapsed seam and the wall span is honest flavor),
the `marathoner` rung at rank 8 (present in every sitting of a 2-plus-sitting room,
claim max fills, evidence the sitting count; the sheet gains `sittingsPresent`, the room
header `sittingCount`; the ladder is 16 rungs), and the SITTINGS.md / DESIGN.md D29
follow-up notes. No wire change: `marathoner` is one more key under PROTOCOL §12's
ignore-unknown-keys rule.

**Vectors first.** The re-base and the new rung are shared normative ground: the
`titleStatsRevisit` and `awardTitlesRevisit` clusters in `vectors/analysis/titles.json`
land with the contract, data-only ahead of the engine (the Wave 10.2 posture). The
shipped Wave 10.3 reader binds only the two legacy clusters and ignores the new keys;
every legacy fixture is single-sitting, so the re-base leaves all of them byte-identical
(the D29 identity), and none is touched.

### Wave 12.1 — contract (this PR)

The TITLES.md, SITTINGS.md, and DESIGN.md amendments, the two revisit vector clusters,
the vectors README, this phase. Docs and vectors only; no engine, server, or client
code. **Exit: the four checks are green and every legacy vector case is untouched.**

### Wave 12.2 — engine (blocked on 12.1)

`titleStats` re-bases its turning point onto the collapsed trace and grows
`sittingsPresent` and `room.sittingCount` (reusing `collapseIdle` and `SITTING_GAP_MS`,
intra-engine, INV-9); `TITLE_LADDER` gains `marathoner` at rank 8. The reader adopts the
revisit clusters beside the legacy ones; a legacy award given's absent `sittingCount`
reads as 1 and absent `sittingsPresent` as 0, so the marathoner gate refuses and the
legacy clusters pass byte-identical. **Exit: all four clusters green; the composed
revisit case closes the events-to-awards pipeline.**

### Wave 12.3 — server test-flip (ABSORBED into 12.2)

Planned as its own wave, absorbed in practice: the engine re-base flips the server's
behavior in the same CI run (apps/api tests run against the workspace engine), so the
api test pinning the deferred basis, the Archive module's deferral comment, and
PROTOCOL §12's deferring sentence ("`titles` alone keep their wall-clock basis for
now") all had to retire in the 12.2 PR to keep main green. **Exit (carried by 12.2): a
multi-sitting completed game ships within-sitting ice-breaker evidence and, where
earned, a marathoner; single-sitting bundles are byte-identical.**

### Wave 12.4 — web (ABSORBED into 12.2)

Copy only, same absorption: `TITLE_COPY` is keyed by the engine's `TitleKey` as a
deliberate compile tripwire, so extending the union forced the marathoner card into the
12.2 PR ("Showed up for both sittings" at two, "all n sittings" above; evidence the
sitting count); ice-breaker copy unchanged, its number simply stops lying. **Exit
(carried by 12.2): a multi-sitting room shows its marathoner; unknown keys are still
ignored.**

### Wave 12.5 — iOS (independent; lands in any order)

The same copy in the analysis sheet, matching web string for string (iOS owns no
`TitleKey` union, so nothing forces it into 12.2; unknown keys were already ignored, so
it can merge before or after). **Exit: the same room shows the same titles on both
platforms.**

## Phase 13 — Completion share (the mosaic card)

A finished room becomes a shareable artifact: the grid as a mosaic of WHO solved each
square, in the room's identity roster, with the real lockup, the puzzle's title and
byline, the headline stats, and the titles as film credits. Spoiler-free by
construction: the card is built from the analysis bundle plus display metadata, so no
letter can enter (INV-6 in spirit), which is what let the server render it in 13.2.
`design/post-game/SHARE.md` pins the concept, the layout contract, and these waves.

**The builder is standalone.** `packages/share-card` is a pure SVG function of data —
no npm deps, no workspace deps, no node builtins (`share-card-is-standalone`, the
engine posture) — so the browser card today and the S2 server unfurl are the same
bytes, not a port.

### Wave 13.1 — client card (done, #303)

SHARE.md; `packages/share-card` (portrait/og/solo variants, both grounds, the lockup
as embedded paths, grapheme-budget truncation, tests citing the no-letters guarantee);
the additive `puzzleTitle`/`puzzleAuthor` on `GET /games/{id}` (PROTOCOL §12, additive
expand §14, api tests); the web Share button in the completion overlay's action row and
the Analysis header, gated on the analysis bundle being ready: a lazy module (fonts as
inlined data URIs, off the main bundle) assembles the data, renders the SVG at 2x to a
PNG, and shares via `navigator.share` files where the platform allows, else downloads.
**Exit: the four checks are green; a completed multi-writer room exports the portrait
card on either ground, and a solo solve exports the fill-order ramp card.**

### Wave 13.2 — share link + server OG render (done)

A share URL for a completed game and the unfurl: `POST /games/{id}/share` mints an
idempotent `share_tokens` row (one active token per game, migration 0013), and the
public `GET /s/{token}` + `GET /s/{token}/card.png` serve the OpenGraph shell and the
og card, rasterized server-side from the cached analysis bundle through the same
`@crossy/share-card` (resvg with vendored OFL fonts), INV-6 letter-free by construction.
The client Analysis header grows a "Copy share link" action (a generalized `CopyButton`).
Exit met: pasting a share link into Discord unfurls the mosaic card. See
`design/post-game/SHARE.md` (S2 decisions: token/cache/font rules).

### Wave 13.3 — replay loop on the share page (done)

The share page plays the solve back: the bundle's `sequence` drives the mosaic drawing
itself in solve order on `GET /s/{token}`, each square washing in with its owner's tint
(the solo gold ramp for a one-solver room), looping on a 16s cycle with a hold on the
finished board. Pure inline CSS via `@crossy/share-card`'s additive `completionBoardSvg`
(both grounds inlined, swapped by `prefers-color-scheme`); real relative timing linearly
compressed with a 90s stall cap; the whole animation gated behind
`prefers-reduced-motion: no-preference`, so reduced motion gets the finished static
mosaic and the page carries zero script. Still letter-free (INV-6). See
`design/post-game/SHARE.md` S3 for the motion decisions. Exit met: a share link opens
to the replay on web without membership.

## Phase 14 — the share card grows up

The 13.x card becomes the product's grid and reaches the native share sheets, all
merged:

- **Wave 14.1** (#308): the share-card mosaic becomes the bona fide play grid.
- **Wave 14.2** (#306): the web share falls back share sheet, then clipboard, then
  download.
- **Wave 14.3** (#307): `card.png` grows variant/ground params for native clients.
- **Wave 14.5** (#311): iOS shares the completion card through the system sheet.
- **Wave 14.6** (#309): Android consumes the server render.

### Wave 14.4 — the titles become the film credits on the server card

The native apps are about to share the SERVER card PNG (not a client render), so a titled
solve's card must carry the film-credit titles. That promotes the title display LABELS to
shared normative ground: `vectors/analysis/title-labels.json` freezes `key -> label` (the
web `TITLE_COPY` labels verbatim, the ratified card copy; the three client twins were
byte-identical, nothing reconciled). Four consumers pin it: web `TITLE_COPY`, iOS/Android
`TitleLadder`, and the API's new `apps/api/src/share/titleLabels.ts` (the `identityRoster.ts`
idiom). `apps/api/src/share/cardData.ts` now maps the analysis bundle's title keys through
the pinned labels into the card's credits (titled solvers first in wire order, matching the
web assembly), so the og credits render ladder-ranked. **Labels only:** the evidence/detail
line interpolates the solve's stats and stays client-owned; the og variant renders titles
only anyway. This supersedes the S2 "title copy is client-owned prose" decision
(`design/post-game/SHARE.md`, now annotated). No wire change, no `packages/share-card`
change, no web-visible behavior change (web is pinned, not re-rendered). Exit: a finished
room's server card renders the credits; all four consumers pinned to one vector.

## Phase 15 — Check votes (D32)

Users asked for a vote before the room-wide check fires, so D32 overturns D27's "no
vote, but confirm" and wire-neutrality rulings while keeping the rest (room-wide only,
reveal immediately, counted and permanent). A `checkPuzzle` now proposes a check: it
opens an attributed, timeboxed majority vote over the electorate frozen at accept time
(host and solver members connected then), and a passing vote is the accepted check,
computed against the board at close time. Three sequenced events carry the lifecycle
(`checkVoteOpened`, `checkVoteCast`, `checkVoteClosed`), `puzzleChecked` gains `by` and
fires only after a passing close, `castCheckVote` and four errors
(`VOTE_PENDING`, `NO_VOTE_OPEN`, `NOT_ELECTOR`, `ALREADY_VOTED`) join the wire, and the
board payload gains `checkVote`. Contract-first, the house rule.

**Vectors first.** The vote flow is shared normative ground: the `check` family migrates
to the vote envelope and gains the vote-lifecycle clusters with the contract, ahead of
the engine, and the family is skipped-until-engine in `vectors.skip.json` until Wave
15.2 rebinds it.

### Wave 15.1 — contract (#314)

The PROTOCOL amendments (sections 4, 5, 6, 10, 11, 13, 14), DESIGN.md D32 and the D27
amendment pointer, the `check` family's migration to the solo-electorate vote envelope
plus the new `vote-open` / `vote-ballots` / `vote-expiry` / `vote-cancellation`
clusters, the skip-manifest posture (check unbound and skipped-until-engine, the runner
guard held), the `CHECK_VOTE_TTL_MS` open question, and the vectors README. Docs and
vectors only; no engine, server, or client code. **Exit: the four checks are green, the
check family shape-validates against the vote envelope, and the waves below have a
contract to land against.**

### Wave 15.2 — engine (blocked on 15.1)

The vote state machine in the check-and-completion driver beside the shipped reducers:
`checkPuzzle` freezes the supplied electorate and opens a vote, `castCheckVote` records
an immutable ballot, resolution fires on the majority/unreachable/expiry conditions, and
cancellation closes on a broken grid or a completing mutation, all pure with the
electorate and the expiry tick arriving as data (INV-9). Rebind the `check` family to
the driver and drain it from both `vectors.skip.json` manifests. **Exit: the check
vectors execute green; the reducers stay pure and deterministic; the per-family guard
holds (check is bound iff drained).**

### Wave 15.3 — server (blocked on 15.2)

The session actor assembles and freezes the electorate from live presence at accept
time, owns the `CHECK_VOTE_TTL_MS` timer and feeds the engine the expiry input when it
fires, handles `castCheckVote` and returns the four error codes, persists the vote
lifecycle to `check_vote_events` under write-behind (like `check_events`), carries the
`checkVote` field on every snapshot, and closes an already-expired vote on crash
rehydrate. **Exit: integration tests green against the vectors' semantics; a
reconnecting client heals a mid-vote from the snapshot; a passing vote is the only path
to `puzzleChecked`.**

### Waves 15.4 web, 15.5 iOS, 15.6 Android (blocked on 15.3)

Specced 2026-07-18 by the owner's UX session; the shared grammar is
`design/check-vote/UX.md` (the five beats, hold-to-propose, the luminous ring as the
only clock, verbs not votes, faces not numbers, the choreographed reveal, the quiet
recess). Each client also owns the store work: the three vote events applied under the
seq gate, `board.checkVote` replacing wholesale on snapshot (mid-vote reconnects
reconstruct fully), solo suppression (the auto-pass triple renders as an instant
check, no vote chrome), and tolerance for a bare `puzzleChecked` during the server
rollout window.

- **Wave 15.4 web**: the Proscenium (the room chrome above the grid transforms), the
  ring on the SVG grid's halo, hold-to-propose on the Check control; mobile web is a
  best-effort docked strip above the active-clue bar. Exit: the venue states are pure
  projections of `checkVote` plus the event stream, and the four checks are green.
- **Wave 15.5 iOS**: the Bench (non-modal partial sheet, grid interactive above), the
  haptic grammar, and the Swift engine port of the vote state machine, rebinding the
  check family and draining `apps/ios/vectors.skip.json`. Live Activity and Dynamic
  Island are untouched by owner ruling. Exit: the Swift vector runner executes every
  check case; the Bench ships the grammar.
- **Wave 15.6 Android**: the Bench in the app's own Compose language (predictive back
  never dismisses a pending vote), the haptic grammar, and the Kotlin engine port,
  rebinding check and draining `apps/android/vectors.skip.json`. Exit: the JUnit
  vector runner executes every check case; the Bench ships the grammar.

### The follow-through (audit and device tuning, 2026-07-18)

A three-platform UX audit of the shipped client waves, then owner tuning on a
physical iPhone, rewrote the venue rulings twice; `design/check-vote/UX.md` carries
the final law (no clock renders anywhere; iOS/Android present a native blocking
card; web keeps the Proscenium). The waves, all merged except where noted:

- **15.7 web fixes** (#325): zero layout shift (one fixed band height), the reveal
  no longer pre-paints marks, copy model ("Waiting for the room"), AA contrast,
  mobile strip overflow, ballot feel.
- **15.8 iOS strip-first Bench + Meridian ring**: scrapped unmerged at device
  tuning (#326 closed) — the ring and strip did not survive the hand.
- **15.9a Android mechanical** (#324): TERMINAL silence, TalkBack tally, copy
  model, reveal beats, ballot feedback. **15.9b** (#328): ring removal.
- **15.10 iOS card** (#330): the native centered blocking card, the reference
  implementation; elector non-dismissible, sheet grammar for everyone else, the
  pass condenses to a status capsule. Owner-tuned and merged.
- **15.11 web ring removal** (#329).
- **15.12 Android card**: transcribes the tuned 15.10 card into Compose, replacing
  the Bench. Merged (#333).

## Session stability (2026-08, merged)

A disconnect investigation produced three tracks:

- **Grace track** (A-web #335, A-android #336, A-ios #337): the reconnect overlay on
  all three clients renders only after 2s of continuously non-live sync state and
  hides the instant it recovers, so a routine edge proxy cycle never flashes it.
  Presentation only; solving input is never gated, and the connection state machine,
  transport, and backoff are untouched.
- **Track D — session observability** (#338): a structured log line on every socket
  close (ids, close code, socket age, reap and last-socket flags; INV-6 clean), a
  distinct liveness-reap line, a `socket_closed` analytics event, fatal
  unhandledRejection/uncaughtException handlers that log then exit, and the inline
  submit's flush fault caught so one Postgres rejection no longer kills every game on
  the process.
- **CI/deploy** (#334, checkout fix #339): a push to main now deploys only the
  services whose inputs changed, failing open to all three on any unmatched path;
  #339 fixed the missing checkout before paths-filter on push. See `deploy/README.md`.

## Phase 16 — Settings redesign (2026-12)

The settings screens grew by wave, not by intent. `design/settings/UX.md` pins the
redesign (owner-ratified 2026-12-05): one Ledger tree on every platform (Profile,
Reactions, Solving, Appearance on web, Account), each section its own page, and a Solving
page that shows the cursor: a still-until-touched route diagram computed from the real
navigation function, and a swipe test pad driven by the real classifier.
`design/settings/COPY.md` held the final strings and the truth fixes until 19.2 moved them
into `copy/settings.yaml`. No wire change.

- **16.1 contract** (this PR): `UX.md`, `COPY.md`.
- **16.2 iOS** (blocked on 16.1): the Settings tab's own NavigationStack; Profile,
  Reactions, Solving, Account pages; `SettingsScreen.swift` split along the tree.
- **16.3 web** (blocked on 16.1): the one-column page, tri-state theme (System), the
  provider plumbed into the session, the reactions popover.
- **16.4 api** (independent): pin that `DELETE /account` retried after a vendor failure
  completes the deletion.
- **16.5 Android** (fast follow, blocked on 16.2): transcribe the iOS tree into Compose.
- **16.6 NYT typing and Backspace** (owner ruling 2026-12-05: match the NYT player). An
  overwrite steps one square instead of jumping to the word's end, and Backspace on an
  empty square stays inside the word; a new per-device pref, backspace into previous word
  (on for iOS and Android; on web, on for a coarse primary pointer and off otherwise),
  sends an empty first square to the end of the
  previous clue. Tracks:
  - **16.6a contract and engines** (this PR): vectors (`typing-overwrite`,
    `backspace-previous-word`, amended `backspace-step-back` and `full-word-asymmetry`;
    `when.hadLetter`, `when.prefs`), all three engine ports, every input path and Solving
    trace, the persisted pref with its platform default, `UX.md` and `COPY.md` rows.
  - **16.6b iOS toggle** (blocked on 16.6a): the Solving page switch.
  - **16.6c web toggle** (blocked on 16.6a): the Solving section switch, and the touch
    default: on when `(pointer: coarse)` matches and nothing is stored, resolved in
    `useNavPrefs` (never the engine).
  - **16.6d Android toggle** (blocked on 16.6a): the Solving page switch.

## Phase 17 — Solve screen: Home Row (2026-12)

The iOS solve screen moved while it sat still: the clue bar changed height, the
reaction button rode it, a feather veiled the last row, rebus shoved the stack, and the
letters sat 52 to 66 pt below the system keyboard's. Owner ruling 2026-12-05 picked
direction A, Home Row: keep the stack, fix its physics. `design/solve/UX.md` pins it:
one pure layout function, letters at the system's height, a verb row in the space bar's
place, a constant clue slot. iOS only; no wire change.

- **17.1 iOS layout** (done, #368): the contract, `SolveLayout` and its tests, the
  four-row deck, the constant clue slot with its measured type step, the reaction key and
  its in-row fan, rebus in the slot's frame, the full-width snap, the 15x15 and 21x21 demo
  fixtures.
- **17.1b reaction key motion** (this PR; owner device findings on 17.1): the deck, the
  reaction key and the verb keys arrive as one instrument (they rose apart, the key
  popping in place), and the fan re-divides the verb row's own glass instead of
  swapping three keys for five (`SolveLayout.verbRowFrames`). Frame studies, the
  rejected treatments and the `-demoOpening` and `-demoFanScript` evidence arguments in
  the PR.
- **17.2 cursor by shape and dark board contrast** (done, #366): your cell filled with a
  rim, theirs outlined, the board's own tokens (`GridGround.board`).
- **17.3 board marks setting** (this PR; owner ruling 2026-12-05): the board returns to
  the pre-#366 tint marks by default and 17.2's outlines become Outline cursors and
  words, a per-device switch on the Settings Solving page, also on whenever iOS
  Increase Contrast is. The dark board tones stay. iOS only.
- **17.4 clue list over the keys** (this PR): the slot stays put as the browser's
  pinned header and the list unrolls down over the deck to the safe-area bottom
  (`SolveLayout.clueListFrame`), so the board stays whole and live while you choose. It
  opens at your clue, and a row lands on the word's first empty cell, the next and
  previous keys' rule. The header shows the clue in full, up to four lines. The deck is
  covered, never pushed, and takes no touches under the list. The completed sheet is
  unchanged. Evidence arguments `-demoClue lateDown` and `-demoBrowserCycle`.
- **17.5 rebus bubble** (blocked on 17.1): compose on the cell (D12), not in the slot.
- **17.6 key physics** (this PR; owner ask 2026-12-06): held Backspace repeats (350 ms,
  then about 12 a second, never crossing into the previous word; `KeyRepeat`), and the
  verb row's arrows grow to 1.7 times the reaction key while the direction bar shrinks
  (`DeckLayout.verbArrowRatio`; the 1.4 and 2.0 alternates as screenshots in the PR).
  Callouts and touch-up commit behind a device A/B stay queued.
- **17.7 zoom model** (blocked on 17.1): large-grid opening and the two-stop zoom.
- **17.8 friends in the toolbar** (independent).
- **17.9 Android** (fast follow, blocked on 17.1): Home Row in Compose.
- **17.10 accessibility** (proposed, awaiting owner review; owner note 2026-12-06 that
  the solve screen ignores text size): `design/solve/ACCESSIBILITY.md` audits the screen
  against every iOS setting and assistive technology and proposes twelve pass/fail rules.
  The clue slot's height becomes a function of the text size, clamped at AX1 in place with
  the full size on demand in the clue list; VoiceOver solves words first from an
  adjustable clue slot; a hardware keyboard runs the vectored key map; solid keys fix
  Reduce Transparency (2.0:1 today) and Increase Contrast (3.2:1). Eight PRs, a1 to a8.
  Shipped: a4, the hardware keyboard on the vectored key map (#384); a2, the clue slot
  follows text size (`SlotTypeScale`), clamped at AX1 (#385); a1, contrast floors (paper
  keys, the lifted number ink, Differentiate Without Colour holds the outlines); a3, the
  VoiceOver hub (the adjustable clue slot and its `ClueSpeech` copy, keyboard-key traits,
  the direction key's stable name). a5, a6 and a8 wait for the owner's read of the
  contract. iOS only; no wire change.

## Phase 18: Endgame (in progress, 2026-12)

Pinned by the owner on 2026-12-05 after the audit in `design/post-game/RETHINK.md`;
approved for building on 2026-12-10 after a prototype. `design/post-game/ENDGAME.md`
(what is told) and `ENDGAME-SURFACE.md` (how it looks and moves) are the build spec: the
solve plays back on the board with every letter anyone typed, beside a log that stops on
at most seven picked moments, with a per-word replay as a detail. It replaces the
Analysis panel on every surface. The server decides what is told and chooses the
sentences; a device draws, paces and formats. Titles are out of this build; abandoned
games get no endgame. The two defects the audit found are fixed (`web/post-game-defects`).

The owner's signature on the picker's numbers blocks 18.4 and nothing else.

- **18.0 spec** (this PR): the two documents, the rulings in `RETHINK.md` section 8.
- **18.1 keystrokes route** (done): `vectors/endgame/play-log.json`, the new pure
  package `packages/endgame` with `playLog` and its boundary rules, and
  `GET /games/{id}/keystrokes`, completed games only, for people who were members at
  completion. The only payload with typed letters; share code is barred from it
  (`share-never-reads-keystrokes`). Also a SELECT grant letting the API read
  `check_events` and `check_vote_events` (migration 0015), ahead of its first reader.
- **18.2 picks route, first cut** (done): `GET /games/{id}/picks`, letter-free, members
  only, picker version 0. The opening and the finish, computed on read by
  `openingAndFinish` (`vectors/endgame/opening-finish.json`). Sentences travel as
  catalog keys with typed values: `sentences` covers every kind of pick
  (`sentences.json`), and the whole key set, 39 keys listed in
  `vectors/endgame/sentence-keys.json`, is in `copy/endgame.yaml` for web, iOS and
  Android with its drift test, so no device meets an unknown key when the middle slots
  arrive. The break's keys are `sittingBreak.*`, since `break` is reserved in Swift and
  Kotlin. Two orchestrator defaults settled the key set before any device shipped it
  (`ENDGAME.md` section 2, 18 and 19): a wrong letter its own typist fixed is told with
  no name, and the written-over sentences count distinct squares and agree in number.
- **18.3 web** (done, on by default): the stage, the log and its pacing, the word detail,
  the list of moments for Reduce Motion and for a later joiner, and the surface's chrome
  strings, the sentence join among them. Every finished room draws it. One per-browser
  escape hatch stays while it beds in, as on iOS: `?endgame=0` on any page opts the
  browser out and is remembered, and its finished rooms keep the Analysis panel until
  18.7; `?endgame=1` clears it (`apps/web/src/endgame/optOut.ts`). A pick's row sits at
  its moment (`pickRowSeconds`; the owner's call on the iOS prototype, 2026-12-12). The
  endgame room has no share card yet.
  - **The room** (2026-12-13): the round 3 prototype of the endgame in the
    real room replaced the 18.3 stage, log, word detail and pacing
    (`design/post-game/ENDGAME-WEB-ROOM-PROTO.md`, "Promoted"). The finished room keeps
    the solving room's frame, so the board never moves at completion; the column is Paper
    and Story, its one bar carries react and the transport, the time pill is the play's
    clock, and a finish seen live hands over under today's completion drawing. It plays
    iOS's rules of 2026-12-13 (`ENDGAME-SURFACE.md` section 2): two captions at a time,
    the opening as one row, a board tap opening the word. Story's clue band is the one
    decision still open, a swappable seam in `apps/web/src/endgame/seams.ts`. The clue
    list is a third page of the column (2026-12-14), and the replay plays the finish wake.
- **18.4 the middle slots** (built 2026-12-12; independent of 18.5 and 18.6): the owner
  answered the five open questions on 2026-12-12, each as recommended (`ENDGAME.md`
  rulings 20 to 24). The mechanics vectors (`vectors/endgame/picks/`), `pickMoments` and
  `PICKER_VERSION` 1 with section 5.7's numbers, the holdout and the decision each
  behind its own switch, and the API-owned `game_picks` table (migration 0016) that
  stores a room's picks on its first read and serves the stored row after. Rooms read
  under version 0 had nothing stored and are picked under version 1 on their next read.
  No device change: every key was already shipped. Run over a fresh export with checks
  and votes: 9 of 35 games carry a decision pick (`ENDGAME.md` 5.6). Open before it
  ships: the owner's read of the real holdout sentences.
- **18.5 iOS** (built; the redesign of the owner's device review of 2026-12-12; the
  upload to the TestFlight group is the owner's): the stage in the solve board's own
  frame, Paper, the Metronome clock with its speed control and the hold for 2×, Story as
  the word view, the board-tap rule, the list for Reduce Motion and for a later joiner,
  and hardware keys (`ENDGAME-SURFACE.md` is the build spec). The review ran on a
  throwaway prototype (`proto/ios-endgame-look`); section 9 there says what became of
  every switch on it. Each item was its own PR, test first:
  - **18.5.1 the clock** (#442): Metronome in place of the web's 2026-12-10 schedule,
    with stamped beats, captions that fade after reading, the speed control and the hold
    for 2×. Device review on 2026-12-13 added two captions at a time, the one-row
    opening, the opening's slow-down and the ending's ritardando (#456, #462).
  - **18.5.2 Paper** (#443): the page, the margin, the line, the rows and the type scale,
    in place of the bay of glass. The one bar (#453) and the time pill as the clock (#455)
    came after.
  - **18.5.3 Story and the board tap** (#441): Story with the Steady replay, merged goes,
    names and the clue as the title; the board-tap rule, with tests on the pure rule.
    Story's head in type, its sheet and true paging (#452), the row tap that plays its go
    (#451), and a board tap that opens the word with play running (#457) came after.
  - **18.5.4 the regressions** (#444, #445, #447): what the endgame room lost against
    the Analysis room, the share card, the clue list and the reaction key.
  - **18.5.5 Reduce Motion and VoiceOver** (#448).
  - **18.5.6 retire on iOS** (#449).
  - **18.5.7 TestFlight.** The owner passed the release candidate on a device; the upload
    from main is the owner's. The owner reviews it before any App Store release.

  Every completed room draws it (18.5.6, 18.7 for iOS: the Analysis panel, the ribbon,
  the legend and isolation, the titles list, the ribbon replay and the opt-in are gone
  from the app). One per-device escape hatch stays while it beds in: any link the app is
  handed that carries `endgame=0` (`crossy://endgame?endgame=0` typed into Safari is the
  shortest) shows that device's completed rooms as the finished board with the clue slot
  and its list, and `endgame=1` clears it (`EndgameOptOut`). Offline review: `-endgameLab`
  (every state, scriptable) and `-demoRoom -demoEndgame seven` (the real room;
  `-endgame.optOut YES` for the hatch). The endgame room keeps what the Analysis room had
  (18.5.4): the share card as the share menu's first row, the clue list as a bar pill and
  sheet (a chosen clue opens its word), and the reaction key as a circle leading the
  endgame's one bar, its five dividing the transport while it is open (#450, #453). The
  web endgame room still lacks the share card; the Android opted-in room lacks all three.

- **18.6 Android** (built, dark; the owner's device review is open): the play, the word
  detail, the stepped list for reduced motion (animator duration scale 0), the later
  joiner's list and the finished board at rest, on the board where it stood while solving.
  The pure models live in `:store` (`crossy.store.endgame`), so CI plays every synthetic
  room frame by frame and holds the board and the log to one position. Pacing is the
  Metronome clock at iOS's numbers (ENDGAME-SURFACE 7.1), with the 2026-12-13 rulings: two
  captions at a time in fixed halves above the line, the opening as one row, a board tap
  opening the word, and the hold for 2×. The rest is still the 2026-12-10 surface
  (`ENDGAME-SURFACE.md` Appendix A): the log's head, across-first on the board, the word
  detail in place of Story, the bay, no speed control, and the stamp computed but not
  drawn. Pinned with the web on 2026-12-12; the web's pin was lifted on 2026-12-13,
  Android's has not been. A device opts in by opening
  any `crossy://` link that carries `endgame=1`, for example `crossy://endgame?endgame=1`;
  `endgame=0` opts out (`apps/android/app/.../EndgameOptIn.kt`). Debug builds carry a
  review lab on the synthetic rooms (`EndgameLabActivity`). Same gaps as web: no share
  card, clue list or reaction tray in an opted-in room.
- **18.7 retire** (per platform, after its endgame ships): the Analysis panel, the
  ribbon, the legend, the titles list and the ribbon replay. The analysis bundle keeps
  every field. Done on iOS in 18.5.6; web and Android keep theirs for now.

Named follow-up, outside this phase: the share card re-based on picks.

## Phase 19: One copy catalog, then i18n (2026-12)

Every user-facing string was a literal written separately on each platform, and the wording
had drifted. Owner direction 2026-12-06: one catalog is the only place copy exists, each
platform's native strings and typed accessors are generated from it, and a platform
difference is an explicit override with a reason. Interface only: puzzles stay English and the
key deck stays A to Z. `docs/design/copy-catalog.md` holds the decisions, the mechanism tried
on each platform, and the plan. The inventory of today's copy is on `i18n/copy-inventory`.

- **19.1 foundation** (#390): `copy/settings.yaml` (every Settings string on web, iOS and
  Android), the generator and lint in `packages/copy`, committed outputs for all three, the
  drift check in `pnpm test`, and one proof test per platform. No call site changes.
- **19.2 Settings adoption** (shipped: web #391, Android #393, iOS #394): literals and copy
  tables swapped for accessors, the verbatim copy tests deleted, and a first ratchet per
  platform against new Settings literals. Then (this PR) the house rules moved into the
  catalog lint (`banned`, `opensConfirmation`), the Android sweeps they cover were deleted,
  and `design/settings/COPY.md` retired.
- **19.3 surface by surface** (in progress): the inventory as checklist, a wording pass per
  surface; servers send codes and clients own the words; push text and the share card read
  `@crossy/copy/server`. Arrival and shell are cataloged (#396: `copy/arrival.yaml`,
  `copy/shell.yaml`, and `copy/common.yaml` for words several surfaces share, with Settings
  moved onto it), wording reconciled to one string per concept and the lint taught
  `inProgress`. Settings, arrival and shell are adopted on all three platforms (#391, #393,
  #394; #397, #398, #400). The lobby is cataloged (#401: `copy/rooms.yaml`, `copy/join.yaml`,
  `copy/create.yaml`, `copy/puzzles.yaml`, with one rule for room and game) and adopted (#402,
  #403, #404). The room is cataloged (#405: `copy/room.yaml`, `copy/solve.yaml`, `copy/check.yaml`,
  `copy/party.yaml`: spoken lines as whole messages, lists of names, fixed-width text, and the
  lint taught `inline-comment`) and adopted (#406, #407, #408). The completion moment and
  post-game are cataloged (#409: `copy/completion.yaml`, `copy/analysis.yaml`, `copy/titles.yaml`,
  `copy/share.yaml`: solo or together as a select, title details as plurals, the title labels
  held equal to `vectors/analysis/title-labels.json` by a test, and the share card's words as the
  server table's first keys) and adopted (#410 the share card's words, #411, #412, #413). The
  browser extension is cataloged and adopted in one PR (`copy/browserExtension.yaml`,
  `copy/pill.yaml`, reusing the apps' keys where it says the same thing): the API's rejection
  codes and the extension's own failures read catalog sentences instead of server prose, the
  manifest's name, description and tooltip are generated into `_locales` (the lint taught
  `manifest`), and the generated tables export each surface so a content script carries only the
  pill's words (#414). The pages and the alert the servers render for a person read the server
  table (one PR): the share and invite link pages, their link previews and plain-text 429 and 404
  bodies (`share.page`, `join.link`, `common.page`), and the Live Activity completion alert
  (`completion`, the session's first catalog dependency); the server's card words a nameless
  solver from the catalog. Its audit found no client showing server prose and one branching on it
  (web's `DENIED` join), which needs a protocol change, proposed to the owner. Placeholders the wire
  carries ("former participant", "Guest") stay until the owner rules on sending null. What the
  operating systems and browsers show on the product's behalf reads the catalog (one PR): the
  Live Activity through tables generated into the widget extension (`copy/liveActivity.yaml`, a
  `widgets` platform), each iOS bundle's `InfoPlist.strings` and the Android manifest's label
  (`manifest: true` widened to any file a system reads), and the web pages' heads through
  generated blocks (`copy/site.yaml`). What remains is in the design doc §9.
- **19.4 widen the ratchets** (with 19.3): each platform's ratchet grows as surfaces move onto
  the catalog, plus pseudo-locale builds. The extension's covers every source from the start:
  ESLint over its DOM sinks plus a no-prose scan (`apps/extension/src/copyRatchet.test.ts`). iOS's
  covers the Live Activity. Pseudo-locales exist: web's generated on demand
  (`pnpm --filter @crossy/web dev:pseudo`), Android's `en-XA` and `ar-XB` in debug builds, Xcode's
  pseudolanguages documented (design doc §6). Fixing what they reveal is per surface.
- **19.5 translations** (owner decision on locales and tooling): `copy/locales/`, per-locale
  outputs, a source hash per translation, tool sync with the repo as the source of truth.

## Phase 20: One loading grammar (2026-12)

The three clients each showed a first load differently: the web's lists a line of text, iOS
blank under the title, Android a spinner. Owner approval 2026-12-11: lists and other regions
with a known shape get skeletons that hold the loaded size from the first frame.
`docs/design/loading.md` holds the rules and the look. The rules are shared; the look is per
platform.

- **20.0 rules** (#430): the design doc.
- **20.1 web** (#431): one skeleton primitive, the rooms and puzzles panels as loading
  cards in last visit's shape, the 150 ms wait in CSS, and an e2e spec that holds each card
  to its loading card's box.
- **20.2 iOS** (#432): blank paper in `CrossyUI` (`BlankPaper.swift`), the room and puzzle
  cards drawing their own loading state, and the Rooms and Puzzles screens in last visit's shape.
- **20.3 Android** (this PR): the primitive in `crossy.ui` (`Skeleton.kt`), the two lists as
  loading cards in last visit's shape, Settings holding its own rows, and the name check's
  spinner behind the 150 ms wait.
