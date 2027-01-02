---
status: normative
verified: 133db08
---

# Crossy Analytics

Normative. Product analytics ride PostHog. This document owns the event vocabulary, the
identity rule, the INV-6 posture, the port standard, and how feature flags are read. An
event or property not covered here does not ship; extending the vocabulary is a reviewed
edit to this file.

## Event vocabulary v1

| Event               | Emitted by | When                                                                            |
| ------------------- | ---------- | ------------------------------------------------------------------------------- |
| `room_created`      | api        | a game is created                                                               |
| `room_joined`       | session    | a member's first live socket; a reconnect after a full disconnect counts again  |
| `socket_closed`     | session    | a socket closes; skipped for a pre-handshake socket (no identity to key on)     |
| `solve_completed`   | session    | the actor emits `gameCompleted`                                                 |
| `room_abandoned`    | session    | a game reaches `abandoned`                                                      |
| `signed_in`         | clients    | an interactive sign-in completes (an OAuth return, a guest sign-in)             |
| `app_opened`        | clients    | boot, once per open                                                             |
| `crew_made`         | api        | a crew is made; not when `POST /crews` answers with one that exists             |
| `crew_joined`       | api        | a person comes into a crew; `by` is `link` or `asked`                           |
| `crew_game_started` | api        | a game is created for a crew, beside its `room_created`                         |
| `slop_asked`        | api        | somebody asks Slop for a puzzle; carries `size` and `level`                     |
| `slop_ended`        | api        | that ask ends; `how` is `landed`, `stopped` or `failed`, and `seconds` how long |

Autocapture and pageviews run on the web client alongside this table; they lift
interaction shape, never content (see the INV-6 posture below).

## Identity

`distinctId` is always the provider-issued userId: the same UUID every foreign key
points at (DESIGN.md section 8), so analytics joins against the rest of the system
without a mapping table. Clients call `identify(userId, { isAnonymous })` when a session
lands and `reset()` on sign-out. A restored persisted session (app relaunch, page load
with a standing session) identifies without capturing `signed_in`; the event means the
same interactive act on every client. No email, display name, or other PII rides as a
trait.

## INV-6 posture

Solutions never leave the server, and an analytics event is a client payload like any
other. Events carry counts, ids, and status only; never letters, cells, coordinates, or
solutions. Session replay is disabled at init and stays off: replay records the DOM, and
the board DOM converges on the solution. The web grid renders under `ph-no-capture`
(CrosswordGrid.tsx), so autocapture can never lift board content even by accident. A
property that would break this posture does not ship, whatever its analytics value.

## The Studio

The Studio (`/studio`) opens by its address for any full account. A guest and someone signed out are
asked to sign in, and come back to the address they opened. The sidebar and the command menu link to
it only for an account with the `studio` feature ("Feature flags" below). The address carries
`noindex` for everyone, and the Studio's code loads only once it opens. What someone makes in it stays
on their device, or in their account, and stays out of analytics (INV-S11):

- The whole page is under `ph-no-capture`, its menus and dialogs included, so autocapture
  reads nothing on it. The app's sidebar beside it is under it too: while the Studio is open, a
  press on the sidebar is not read either. The link itself is read on the other pages, as every
  link there is.
- Pageviews still count visits to `/studio`. The adapter takes a puzzle's id off every address
  before an event is sent, and the page's title never holds a puzzle's.
- It sends no event of its own. One that does ship says that something was done, never what a
  puzzle holds: no letters, clues, titles, sizes or ids.
- The iPhone and Android apps show the Studio to the accounts this link is for, and to nobody else, since an app
  has no address to open. It sends no event of its own there either, and neither app sends a screen view of it.
- The API's Studio routes send no event either. What they log of a failure is its kind, a code and
  where it was thrown, never a message, which can quote a puzzle.

## Crews

The three crews events above say that something was done, with ids alone: `crewId`, and `roomId` where a
room is part of it. Coming into a crew's room is `room_joined`, like any other.

- Muting, going quiet, Not now, leaving and removing send no event. They are private to the person
  who did them (PROTOCOL.md section 12d), and no question we have needs them.
- A crew's name never rides an event, and nor does how many people were asked.
- The address of a crew's link, `/crew/{token}`, is a secret. The web adapter takes the token off every
  address before an event is sent, as it does a Studio puzzle's id, and off the names of an event's
  fields too, since a heatmap is keyed by its page's address.
- The web client asks PostHog for no feature flags (`advanced_disable_feature_flags`). That request is
  not an event, so nothing takes an address off it, and it carries the first address a person arrived
  at. Features come from `GET /me` ("Feature flags" below).

## Slop

The two Slop events above carry ids, a size, a level, how it ended and how long it took. The game a
puzzle becomes is `room_created`, like any other, and coming into it is `room_joined`.

- What somebody typed never rides an event, nor does a title or an idea, which say what was typed.
- Only that an ask failed is sent, not that the words were refused, turned, kept or named someone. Those
  are private to the person who asked (PROTOCOL.md section 12e).
- Nobody waiting sends an event. Who was there is not a question we have.
- The address of a waiting room's link, `/slop/{token}`, is a secret. The web adapter takes the token off
  every address before an event is sent, as it does a crew's. The words, the title and the patterns are
  under `ph-no-capture`, and the browser tab's title never holds one, since it goes with every pageview.
- The maker sends no event. What it logs is ids, a step, a code and times (INV-S11).

## The port standard

Every codebase consumes an Analytics port; the vendor SDK is confined to the adapter
directories (`apps/web/src/analytics`, the server equivalents `apps/api/src/analytics`
and `apps/session/src/analytics`, on iOS `Crossy/Analytics`, and on Android
`crossy.app.analytics`). dependency-cruiser fails lint on a PostHog import anywhere else
(`posthog-sdk-only-in-analytics-adapters`); on iOS the boundary is the linker's: the SDK
links to the app target alone, so neither the widget nor the Swift packages can import
it. Android has no vendor SDK: its adapter speaks PostHog's capture API, since the SDK
also asks for feature flags and project settings and not all of that can be turned off.
Absent or empty analytics config selects a no-op adapter, so dev, tests, previews, and a
deploy without a token never touch the vendor. On web and the services the token arrives
via env at container start (config.json on web), never baked into the JS bundle; on iOS
it is committed config (CrossyConfig.plist), and on Android too (`POSTHOG_TOKEN` in
`app/build.gradle.kts`), the publishable-key footing, since a phc token is write-only
and public by design.

On Android an event carries its name, its moment, whose it is, and `$os_name`,
`$os_version` and `$app_version`; nothing else goes with it. Signing in also sends
PostHog's own `$identify`, which joins what was done on the phone before to the account.
A debug build sends nothing, whatever its config, and a test holds Android's names to
the clients' rows of the table above.

## Feature flags

A feature flag turns part of Crossy on for some accounts and leaves it off for the rest.
PostHog holds the rules; the API reads them and nothing else does. Clients read `features`
from `GET /me` (PROTOCOL.md section 12, "Features"), so the server and the client agree,
an ad blocker cannot hide a feature, and the API can refuse a gated route.

| Flag                 | Turns on                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `studio`             | making a new puzzle in an account, and publishing one for the first time (PROTOCOL.md section 12c). Nothing else on a puzzle that exists asks for it, and the page itself opens for any full account ("The Studio" above)                                                                                                                       |
| `crews`              | making a crew (PROTOCOL.md section 12d). Nothing else about crews asks for it                                                                                                                                                                                                                                                                   |
| `slop`               | the gallery and asking for a puzzle (PROTOCOL.md section 12e). Waiting, joining by the link and playing ask for no flag                                                                                                                                                                                                                         |
| `slopunlimited`      | not being held to a number of puzzles. The limits on what Slop spends hold for everybody                                                                                                                                                                                                                                                        |
| `slopmaking`         | anything new being made. Off, the gallery stays open and an ask is answered `SLOP_CLOSED`; what is being made finishes                                                                                                                                                                                                                          |
| `suggest-looks`      | describing how a puzzle should look, in the Studio's Look step, for an account that has `studio` too (PROTOCOL.md section 12c, "Describing a look"). Off, a look that was described stays as it is and can be changed by hand                                                                                                                   |
| `deluxe`             | the plan Deluxe, for one account at a time (PROTOCOL.md section 12f). It is not a feature: it is in no list of them and `GET /me` never names it                                                                                                                                                                                                |
| `stage-slop-endings` | an ending, staged by Slop, for each puzzle the person asks for while it is on (PROTOCOL.md section 12, "A show"). Read as they ask and written with the ask, so everybody in a room gets the same. Off, new puzzles finish as any do within a minute; one that was asked for before keeps its ending. It is not a feature: no client is sent it |

- **Names.** A flag's name has a verb and says what happens when the flag is on: `stage-slop-endings`,
  lowercase, its words joined by hyphens. It never says what is turned off, so there is no `disable-` and
  no `hide-`: off is always the quiet state, the one that no answer gives. This holds for every new flag.
  The ones named before it, which are in the table, keep their names.
- **Where a flag lives.** A flag is boolean: any value but `true` is off. One that a client has to know of
  is a feature, and its key in PostHog is the feature's name in `packages/protocol/src/features.ts`. Adding
  one is an edit to that list, to PROTOCOL.md and to the table above. One that is the server's business
  alone, as `deluxe` and `stage-slop-endings` are, is read by its own function of the port
  (`apps/api/src/analytics/feature-flags.ts`) and is in no list a client gets.
- **What off means.** The feature does not exist for that account: no link to it, its code is
  never downloaded, its web address shows home, and its API routes answer the same 404 as an
  unknown route. Off is the answer whenever there is doubt: no `POSTHOG_TOKEN`, no such flag,
  or PostHog slow or down. Guests have every flag off, without PostHog being asked.
  `deluxe` alone is different. The plan it last gave is kept in our own database, so no answer
  changes nothing: an account on Deluxe stays there until PostHog says that the flag is off.
  The web alone starts from what `GET /me` last named for the account in this browser, so what a
  feature adds is there from the first paint, and the next answer corrects it.
- **Crews are named for more than the flag's people.** `GET /me` also names `crews` for anyone in a crew
  or asked into one. Without that, a friend of someone who has the flag could be asked and see nothing.
  The flag alone decides who can make one, so the feature reaches as far as the people they ask.
- **Timing.** The API waits at most half a second for PostHog. After no answer it leaves
  PostHog alone for 15 seconds, with every flag it has not kept an answer for off. It keeps an
  answer for one minute per user, in memory. The web reads `features` when a page loads, so a
  change in the dashboard shows on the first reload after that minute.
- **Reading one.** In the API, `requireFeature` on a route or `featuresOf` in a handler
  (`apps/api/src/http/features.ts`). On the web, `useFeature`, which is false while loading.
  A flag decides what is offered, never who may see a solution (INV-6) or write to a game.
- **What PostHog receives.** The project token, the flag names and the user id: the same
  `distinctId` as above, and no email, name or other property. So a flag's rule can name user
  ids, not emails. Reading a flag sends no event.
- **Retiring one.** Once a feature is for everyone, or dropped: delete its checks in the code,
  its name from the protocol's list, PROTOCOL.md and the table; deploy; then delete the flag in
  PostHog. In the other order the feature turns off for everyone until the deploy. An older
  client reads the missing name as off, so remove the web's check no later than the name.
