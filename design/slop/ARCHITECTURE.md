---
status: normative
---

# Slop: the maker, the wait and the data

Slop makes a crossword from a few typed words. This document says what makes the puzzle, what is
stored, who writes it, and why each choice was made. The routes, bodies, errors and limits are
PROTOCOL.md section 12e and are not restated. The rules that more than one reader needs are
`vectors/slop/`, which outrank both. The decision record is DESIGN.md D38.

## The shape

Someone types a few words. The API writes them down and opens a **waiting room**: a page with its own
link, where friends gather. A small service of its own, the **maker**, picks the job up, asks Claude for
words, builds the grid with our own builder, asks Claude for clues, and checks them. The waiting room
shows the title and the pattern as each becomes true, and never a letter or a clue. When the puzzle has
passed every check the API makes an ordinary game with everyone who is waiting already seated, and their
screens open it.

In the Studio's documents a maker is a person. Here the maker is this service.

Three choices cost most to get wrong:

1. **There is never a game without a puzzle.** The wait is a separate thing that turns into a game at the
   end (section 3).
2. **The maker is a service of its own,** with its own database role and the only copy of the model's key
   (section 1).
3. **The letters have one way out,** into the finished puzzle. No waiting room, gallery or link carries
   one, and nor does an answer to the person who asked (section 4).

## 1. Where the job runs

`apps/slop`, the maker. It takes jobs from Postgres and has no public address.

| Choice                               | For                                                                                                                                             | Against                                                                                                                                                                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A worker of its own**              | A search cannot slow anyone's sign-in or save. The key lives in one place. It deploys only when its own code changes, and can be stopped alone. | One more service and one more database role                                                                                                                                                |
| The API, with the builder in threads | No new service                                                                                                                                  | The API restarts on every merge that touches a package or a vector (`deploy/README.md`), so jobs would often be cut off, and a builder that runs out of memory takes every request with it |
| The session service                  | Closest to the room                                                                                                                             | It is the single writer for every live board, and INV-S10 keeps a maker's letters away from it                                                                                             |

The builder is `packages/fill` as it is. It imports nothing and is handed its clock and its seed, so it
runs in Node as it does in a browser's worker. The maker keeps two threads, each holding the word list.

**How a job is held.**

- The API inserts an ask. The maker looks for one every second and claims it by inserting its own row,
  so two makers cannot claim the same one.
- A claim is a lease of 20 seconds, renewed every 5. One that has run out can be claimed again.
- After each step the maker saves the result. A new claim starts from the last step saved.

| What happens                         | Result                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A deploy in the middle               | On SIGTERM the maker takes no new work and gives its lease back. The new one carries on from the last step saved.                                       |
| The process dies                     | The same, once the lease runs out.                                                                                                                      |
| A job that kills the maker each time | A step is started twice at most. Then the ask fails.                                                                                                    |
| Two jobs at once                     | Both run, and building takes turns on the two threads.                                                                                                  |
| A third                              | Waits, and is told how many are ahead.                                                                                                                  |
| Ten waiting                          | A new ask is refused, `SLOP_BUSY`. What the asks that are running hold of the day's money (section 1a) stops one sooner.                                |
| No maker is running                  | It writes a heartbeat every 10 seconds. When the last is over a minute old the API refuses new asks, `SLOP_CLOSED`, and does not queue them for nobody. |
| No maker comes back to an ask        | Ten minutes after it was asked the API ends it as failed, or whoever asked could never ask again.                                                       |

**What stops a runaway.** One running ask for each person, held by the database. The limits of section 1a.
The flag `slopmaking`, which stops new puzzles within a minute with no deploy and lets the ones being made
finish.

**The model is a setting,** `SLOP_MODEL`, pinned to one exact version, since the level of a board is
measured against how one model writes. The small one that measures is `SLOP_SMALL_MODEL`. Neither has a
default in code, and nor does what a token of each costs, which is a setting beside its name: every limit
on money means nothing without the two agreeing.

**The steps are `packages/slop`,** which is handed the model, the threads, the words, a clock and a seed.
`pnpm slop:make` runs all of them on one machine and prints what each took. `pnpm slop:stage` does the same for
the ending of a puzzle it made (section 2a).

## 1a. What may be spent

The money, with the reason for each number, is `packages/protocol/src/slop/limits.ts`, and that is the only
place it is. None is a setting, since the API and the maker have to agree on them and neither can read the
other's settings. PROTOCOL.md section 12e has what a person is told.

How many puzzles an account may have is its plan's to say (PROTOCOL.md section 12f), and the numbers are
`packages/protocol/src/plans/limits.ts`. `allowanceOf` in `apps/api/src/slop/allowance.ts` is handed the
account and answers with that limit and the ten asks, or with nothing for an account nobody counts. No screen
knows a number: each is told what is left.

| Limit                                          | Checked by | When                                                    |
| ---------------------------------------------- | ---------- | ------------------------------------------------------- |
| the plan's puzzles, and ten asks in 24 hours   | API        | as an ask is written, in its transaction                |
| the day's money and the month's, for everybody | API        | the same                                                |
| the most one puzzle may use                    | maker      | before every call, with the calls in hand at their most |
| the month's money, and a little over           | maker      | before every call, as it is written down                |
| the most one ending may use                    | maker      | before every call of an ending's                        |
| the day and the month, less room for puzzles   | maker      | the same, under the lock that asking takes              |

**One count.** `slop_calls` is the only record of money. The API adds it up each time and keeps no total of
its own that could drift.

**A call is written down before it is made,** at the most it could cost, and corrected when its price is
known. So a maker that dies in the middle of a call, or cannot reach the database after it, leaves the most
on the count and not nothing. A call that cannot be written down is not made.

- The most is every byte sent as a token, at the dearer price of reading, and the longest answer allowed.
- A call that drops costs what the API said. When the line went before the API said how much was written,
  that part stays at its most, and when it said nothing at all, all of it does. A request the API turned
  away, or that never left, cost nothing.
- So a deploy while a large board is being checked can end that puzzle: the calls it lets go stay at their
  most, and may leave no room to make them again.
- Rows from before there was a price are counted from their tokens at a dear price. That is too much, and
  passes with the day and the month.

**What is promised counts as spent.** An ask that is running holds the most a puzzle may use, less what it
has used. The API takes a new one only when what was spent, what is held and one more puzzle fit in the day
and in the month. It looks and writes under one lock for all of Slop, so two at one moment cannot both take
the last place.

**A puzzle keeps its promise.** A call waits until what was used, the calls in hand at their most and its own
most fit in what the puzzle may use. Near the limit the calls that go side by side go one after another. With
none in hand and still no room, the ask fails.

**The maker's own look at the month** is for the day the API is wrong. It is over the API's by what a maker
has in its hands, so it never stops a puzzle the API was right to take.

**An ending is paid for out of what puzzles leave.** A call of one is made only when what was spent, what the
asks that are running hold, one more puzzle and the call at its most all fit in the day and in the month. It
looks and writes under the lock that asking takes, so an ask that is being written and an ending never both
take the last room, and no ask is turned away for an ending that began after it could have been made. So an
ending is never in the API's sum of what is held: it is there as its calls, once they are written down.

**Hearing of it.** The maker looks every minute and logs `slop spending` with a code and how many puzzles, at
half, four fifths and all of the day (`dayHalf`, `dayMost`, `dayAll`) and of the month (`monthHalf`,
`monthMost`, `monthAll`). All means that there is no room for one more puzzle. Each is said once in 24 hours,
or once in a month, whichever maker says it: `slop_maker.told` has when. The query for looking is in
`deploy/README.md`.

**What is not counted.** `pnpm slop:make` runs on its maker's own machine and account. A new account is a new
person with a new allowance. The money is what holds then.

## 2. The steps

|     | Step    | What it does                                                                                                                                 | Fails when                          | Then                                                                                  |
| --- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------- |
| 1   | Words   | reads the words and passes, turns or refuses them; a title, an idea, and theme answers                                                       | fewer than two sets that fit a grid | one more round, told what was missing; then `noCrossword`                             |
| 2   | Grid    | the builder looks for the best pattern and fill in the time it has                                                                           | none in time                        | the next sets, then one more round of words; then `noCrossword`                       |
| 3   | Pick    | of the best few grids, the one with fewest answers that are crude or that nobody could clue; marks the answers that are names few would know |                                     |                                                                                       |
| 4   | Clues   | every entry has a job before anyone writes: a way in, steady, a stretch, a joke. Two or three clues for each                                 | an entry with no clean clue         | one rewrite; then `unfinished`                                                        |
| 5   | Checks  | true and fair; a small model tries each clue cold, then with half the letters; the rules the Studio's own clue checks hold                   |                                     |                                                                                       |
| 6   | Choose  | one clue for each entry, so that the board is of the level asked for (`levelFaults`)                                                         | no choice is                        | turn the worst hard clue into a way in, or a way in into a stretch; then `unfinished` |
| 7   | Compile | the Studio's `compile`, with the checks publishing runs                                                                                      | it refuses                          | `unfinished`                                                                          |

When the best grid has too many weak answers, another set is built with those left out. The first board is held
meanwhile and used if nothing better comes. With no board fit to use there are up to three searches, the third
only when 90 seconds or less have gone, since the clues still have to be written.

A call that is busy or drops is tried once more. A whole ask that has run three minutes fails. A wrong
clue is never shipped to save time.

**A model's answer is never trusted for form.** Code checks every length and every letter. A refusal
arrives as an ordinary answer, so each call reads for that first.

**Published clues are nowhere in this,** in the product or the repository. The writer is told that a clue
of more than four words that comes to it whole is somebody's, and to write another.

## 2a. The ending

When a puzzle of Slop's is solved its board puts on a short show (PROTOCOL.md section 12, "A show"; DESIGN.md
D53). It is the puzzle's punchline, thought of from its own words: a black square grows a beak and honks, since
the grid has no K. Slop thinks of it and directs it while people are solving.

|     | Step    | What it does                                                                                                                          | When it gives nothing                    |
| --- | ------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1   | `ideas` | one call for three ideas that are unlike each other, best first. Those whose line cannot be spelled, or may not be read, are left out | no ending                                |
| 2   | `stage` | one call that stages the best idea that is left, as a show                                                                            | no ending                                |
| 3   | `again` | twenty stills of that show are drawn, and one call sees them, is told what the stage could not do, and gives the whole show once more | the first show stands, and is the ending |

A call that is busy, drops or gives nothing that can be read is made once more, as a puzzle's is. In a trial of
four puzzles the three took two to four minutes and 0.30 to 0.70, nearly all of it for what was written: a show is
4,000 to 15,000 tokens with its thinking. `SLOP_LIMITS` has what follows from that.

**It is work of its own, after the puzzle's.** The maker looks for a puzzle that became a game, whose ask says so
and that has no ending, and only when a place for a puzzle is free and nobody is waiting for one. Two can be staged
beside two puzzles, since nearly all of the time is the model's. It is held as a puzzle is: a lease of 20 seconds,
a step saved after each call, each call written down before it is made, a step started twice at most. It has ten
minutes from when the puzzle became a game. Out of time, the best there is stands. A deploy in the middle gives it
back, and the next maker carries on. Nothing of it can change a puzzle's row, and when there is none nobody is told.

**What it may use.** The title, the idea where it passed, the answers and the clues. What was typed is given to it
only where everybody may read it: when Slop made the puzzle as it was asked for, the words name nobody, and the
person who asked does not keep them. Somebody who shows words that name a friend can keep them again a minute
later, and an ending is made once, so words that name anybody are never given at all. A line that the letters
spell passes `linePasses` as a title does, and its letters have to be in the grid, each square once.

**Something sad gets something tender.** That is in what the model is told, `packages/slop/src/ending/prompts.ts`,
and those words are what made the endings good. A change to them is tried on real puzzles and looked at.

**Nothing in a show is trusted.** `packages/stage` reads it as it reads one off the wire, and what is kept is what
is left. What was passed over is told to the director and to no log, since it can quote an answer.

**The stills** are SVG from `packages/stage`, drawn by `@resvg/resvg-js` off the thread that renews the leases, with
the faces in `packages/slop/src/node/faces` (OFL) and none of the machine's.

**Who has one.** `slop_asks.stages_ending` is the flag `stage-slop-endings` as it was for the person who asked, when
they asked (ANALYTICS.md, "Feature flags"). So everybody in a room gets the same, whoever they are.

**Who can tell** (INV-6). Nobody, before the game is completed. The API has a grant on the puzzle's id and the show,
and on no column that says one is being made or came to nothing. It reads the show inside the condition that the
game is completed, so the answer takes as long whatever is there. What it costs is in `slop_calls`, which no answer
quotes.

## 3. A room before there is a puzzle

What a game without a puzzle would break: `games.puzzle_id` and `puzzle_snapshot` are required, "immutable
per game" stops being true, the first person to connect would build the session's room from nothing and
hold it in memory, and an installed iPhone that reads one room with no size cannot read the list that
room is in. A stand-in puzzle swapped later is worse: the session would hold the stand-in's answers. A
waiting room that becomes a game changes none of it.

**A waiting room** is a row with a host, a link and a list of people. It holds one ask at a time. When the
words change or a try fails the next ask goes in the same waiting room, so a link already sent still works
and nobody is dropped.

**The turn into a game,** in one transaction under the waiting room's lock, and its crew's before it if it
has one:

1. The ask is finished and not stopped.
2. The puzzle goes into the asker's library (section 5).
3. The game is made. The asker is host. Everyone waiting is seated in the order they came, by today's
   `seatJoiner`.
4. The waiting room keeps the game's id.

The API does this when anyone's screen asks, and every 5 seconds by itself, so a puzzle that everyone
walked away from still lands in the asker's rooms. A screen that learns the game's id opens it in place:
the pattern is already there and the clues arrive over it.

**A crew's waiting room asks the crew at once.** Asked with a crew, the invitations are written in the
ask's transaction, as `kind: "wait"`, and the turn into a game makes them `puzzle` invitations with the same
ids, in its own transaction. One invitation from the wait to the game keeps one id, one notification and one
answer: someone who said Not now while it was made is not asked again when it lands. Until then they are rows
of `crew_waits`. Why a table of its own, and why a new kind and not a puzzle with no game, is in
`design/crews/ARCHITECTURE.md` section 3.

**Locks are taken in one order:** a game, a crew, a waiting room, the lock on asking, a person. A waiting
room's crew never changes while there is one, so whoever needs both reads which crew it is, locks that, and
then the waiting room (`lockWithCrew`, `apps/api/src/crews/wait-rows.ts`).

**The link is on `crossy.party`** and not `crossy.ing`, for the reason a crew's is
(`design/crews/ARCHITECTURE.md` section 2): every installed iPhone claims all of `crossy.ing` but
`/tv/*`, and a friend with no new build has to be able to wait. The page is `noindex` and `no-referrer`,
and its token never reaches analytics (ANALYTICS.md, "Slop").

**An answer every 2 seconds, not a stream.** Five friends for a minute and a half are a couple of hundred
small reads, most of them empty. A stream would be a second sooner and would be the first connection the
API holds open. The pattern does not need one: each answer carries the last few patterns tried, and the
screen plays them at its own pace.

### Races

| Race                                           | What happens                                                                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stop as the puzzle finishes                    | Both take the waiting room's lock. Stop first: stopped, and the puzzle is dropped. The game first: the answer to the stop says where the game is.  |
| A friend joins as it becomes a game            | The lock again. Either they are among the people seated, or they find the game and are given a seat.                                               |
| A friend joins as the puzzle is solved         | The session writes completion before telling anyone (INV-3). A join that reads "not finished" is in time. One that reads "finished" makes no seat. |
| Two screens ask as it is ready                 | One makes the game. The other finds it made.                                                                                                       |
| Asked twice, or on two devices                 | The database holds one running ask for each person. The second is told where the first is.                                                         |
| The maker fails as the person stops it         | Stopped. What a person did comes before what a machine says.                                                                                       |
| Stop as a crew's puzzle lands                  | As any stop. Stopped first, the crew's invitations go without a word. The game first, they are the game's.                                         |
| The person deletes their account in the middle | The ask stops, the words are erased and the waiting room closes.                                                                                   |

## 4. What each stage may show

One type, `SlopWait`, is the only thing any screen is sent during the wait. PROTOCOL.md section 12e has the
table. What makes it hold, from the inside out:

- **The facts have no field for a letter.** `slopWait` takes what the database says, less the maker's work,
  and builds its answer field by field. A row handed over whole by mistake says nothing more; a test
  plants letters at every depth and looks.
- **The builder's own record of its search holds the words it placed and where** (`buildTrace.ts`). The
  maker keeps the black squares and drops the rest before a pattern is stored where the API can read it,
  and `isPattern` turns away anything else on the way out.
- **The API has no grant on the maker's work.** Its read of `slop_jobs` is by column, and `work` is not
  among them. `document`, the finished puzzle, is read once, at the turn into a game.
- **A title is the place a letter could stand.** Every line written by the model passes `linePasses`
  against the theme answers before it is stored. The title is up before the grid is built, so the maker
  also keeps the words of every shown line out of the grid's ordinary answers of more than three letters.
- **A draft of a clue is never shown,** not even that it changed. It can hold its own answer. So a stage
  that has been reached is never taken back, though the steps behind it may go round again.
- **The type golden** (`inv6-no-solution-leak.test.ts`) holds every type on these routes, and a closed list
  of field names makes a new field a question.

**The words belong to whoever typed them** until they are read. What they typed may be unkind or name
someone, and a room full of friends is a bad place to find out. So:

- Friends read them only once they have passed, and never if they were refused.
- Words that name someone who is not known to the public are kept unless the person who typed them shows
  them, and so are words about any real person that Slop turned. The maker says so once, as
  `names_someone`; the choice is the person's and is stored apart.
- That kept words were turned is told to their owner alone. "Slop does not make fun of a real person" on
  a friend's screen would say what the words were.
- A refusal looks like a failure to everyone else.
- The title and the idea never say a name that the words are kept for, since both are shown to more
  people than the words are.

**What Slop turns or refuses.** It makes a puzzle about a named friend, kindly, with what was typed and no
fact added. It turns fun made of someone by name into the general thing, and says so. It refuses hate,
anything sexual about children, and how to hurt someone. Orders to the model are a topic like any other:
it has no tools, no secret and nobody's data, and its answer has to fit a form.

**The model is sent the words, the size and the level.** Not who asked, and the maker cannot look that up:
its role cannot read `users`. The privacy page names every company that handles what people type, and has
to name the model's provider, with what is sent, before anyone new can ask.

**Logs and analytics** hold ids, a step, a code and times. No words, title, answer or clue (INV-S11).

## 5. Data

Eight tables and one nullable column. One writer each (INV-7).

| Table            | Writer | Holds                                                                                                                                                                                                                                                  |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `slop_rooms`     | API    | `room_id`, `token` (unique), `host_id`, `created_at`, `closed_at`, `game_id` null, `crew_id` null                                                                                                                                                      |
| `slop_people`    | API    | `(room_id, user_id)`, `joined_at`, `seen_at` (written at most every 5 s), `start_ask`, `start_cell`                                                                                                                                                    |
| `slop_asks`      | API    | `ask_id`, `room_id`, `asked_by`, `words` (null once erased), `words_private` (null while nobody has chosen), `size`, `level`, `asked_at`, `ended_at`, `ended_how` (`landed`, `stopped`, `failed`), `puzzle_id`, `on_wall`, `house_at`, `stages_ending` |
| `slop_paintings` | API    | `game_id`, who was first right in each square, no letters. Written once, on the first look after the solve                                                                                                                                             |
| `slop_jobs`      | maker  | `ask_id` (key), `state`, `leased_until`, `tries_by_step`, `checked`, `names_someone`, `title`, `idea`, `turned`, `patterns`, `mask`, `failed`, `finished_at`, `document`, and `work`: words, grid and clues so far                                     |
| `slop_endings`   | maker  | `puzzle_id` (key), `ask_id`, `leased_until`, `tries_by_step`, `finished_at`, `show`, and `work`: the ideas and the first try (section 2a). Kept with the puzzle when the waiting room goes                                                             |
| `slop_calls`     | maker  | one row a model call, written before it is made: `ask_id`, `step`, `model`, tokens in, out and cached, `usd`, `ms`, `ended` (`begun` until it has), `at`. No text, and kept when the waiting room goes                                                 |
| `slop_maker`     | maker  | one row: `beat_at`, and `told`, when each spending line was last logged                                                                                                                                                                                |

`puzzles.made_by` is null, or `slop`: the label, kept where no change of a title or a byline reaches.

Rules the database holds: one running ask for each person (a partial unique index on `asked_by` where
`ended_at` is null); one running ask for each waiting room, the same way; `words` between 3 and 140
characters; `size` 9 or 15; `level` one of three; `token` matches `^[A-Za-z0-9_-]{22}$`.

**Grants.** A new role, `crossy_slop`, reads `slop_asks`, writes its own four tables, and has nothing
else: not `users`, `games` or `puzzles`. The API reads the maker's tables, but for `slop_jobs.work`, and of
`slop_endings` only `puzzle_id` and `show`.
`crossy_session` and `authenticated` get nothing.

**The maker says a job failed in its own table** and the API copies that to `slop_asks` when it next looks,
so the API's rows alone say what is running. Until it has, both are read, and either is enough.

**The finished puzzle** is saved by the maker as a Studio document, the form the builder, the clue checks
and `compile` already share. The API compiles it with the function publishing uses and puts it in the
asker's library. Its author is stored as "Slop, for Mara", the display name on the day. A publish that
finds a puzzle with the same content overwrites its title and byline today (`addToLibrary`,
`apps/api/src/puzzles/library.ts`); a Slop puzzle is a source of its own there, whose label and byline a
match never overwrites.

**Accepted by checks, and labelled.** INV-S12 says an unaccepted letter or clue is never published. In the
Studio a person accepts. Here Slop's checks do, and `made_by` says so.

| What happens                    | Result                                                                                                                                                                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The asker deletes their account | The words are erased, what was made of them follows within a minute (title, idea, `turned`, `document`, `work`, an ending's `work`, and an ending not finished), and the author becomes "Slop". A running ask stops and waiting rooms close. The puzzle stays for whoever is playing, and its ending with it. |
| The asker takes it off the wall | `on_wall` is false. Rooms playing it go on.                                                                                                                                                                                                                                                                   |
| Time passes                     | `work` and `patterns` go a day after the ask ends, and an ending's `work` a day after it is finished, looked for every minute. Waiting rooms with no game go after a week, looked for every hour. When a puzzle that counted goes with one, `plan_uses` keeps who and when, and no word of it.                |

## 6. The gallery

Four groups see a picture, and PROTOCOL.md section 12e lists them. The one left out is "everyone you were
ever in a room with". A room's code can be forwarded, and a stranger let in once could read everything a
person asked for from then on, a friend's birthday included. A crew is the one place where people have
said yes to each other.

An unsolved puzzle hangs as its pattern. One you solved hangs in the colours of whoever filled it, the
first-correct map the analysis already works out from a room's whole history, so the wall keeps a small
copy the first time, as `game_picks` does.

The house collection is asked for like anything else, and solved by a person before it is hung. No answers
go into the repository.

## 7. Difficulty

**The measure.** A small model tries each clue knowing only its length, then with half its letters. Over
published boards, Monday to Saturday, that puts the days in their order: 73% at once on a Monday, 51% on a
Wednesday, 32% on a Saturday.

**Why counting hard clues was not enough.** One 9 by 9 of ours was much harder to solve than its count
said. It had four hard clues of thirty, between a Monday and a Tuesday by count, and all four crossed one
another. Half the letters is fair help only if the letters come, and where four hard clues hold each
other's letters they never do. A small board makes that worse, since there is nowhere else to go, and a
room is solved only when every square is right. So a level is a share of clues and a shape.

**The levels** are the numbers in `packages/protocol/src/slop/levels.ts`, and that is the only place they
are. They are reasoned from few boards and few people, and meant to be changed by playing. Each has a
least as well as a most: a board asked for as Hard that plays like a Monday is as wrong as the other way
round.

**Two rules no number changes.** Every part of the board has a clue that comes at once. And two names that
a good many solvers would not know never cross, whatever the small model made of them: it knows every
river. The name of a country is not such a name. Every ordinary board has two of that kind crossing
somewhere.

**The small model's hard is not a person's hard.** A room's history already says when each word was filled
and whether it was first filled wrong, so what we called hard can be held against what was filled last.

## 8. What each app decides for itself

`waitScreen` says what stands in the middle, what line is true and what can be pressed, and
`vectors/slop/wait.json` pins it. The words for each line, the art, how one pattern becomes the next and
how fast tries are played are each app's own. Three things are not:

- No board shows before there is a pattern. The words stand on a stage until then.
- Each change of stage is read aloud once: the title, the pattern done, the puzzle ready. Patterns being
  tried are not.
- With less motion nothing loops, and a pattern changes by a short fade.

**Looks, on the web.** The art round a waiting room comes in looks that take turns.
`apps/web/src/slop/looks/look.ts` is what a look is, and `index.ts` beside it is the list: a new look is a
folder and a line there. The room is the same in all of them. The bar, the line that says what is really
happening, the board, who is here and what can be pressed are drawn once, and a look fills the places round
them. The art has the window to its edges, but on a phone. Back and the title, and the people and the link,
stand on it in two pieces, a little off where the room's toolbar has them, and go there as the art leaves.
The line that says what is really happening is about the board, so it hangs from the board's box, over it
and as wide as it. A phone keeps its bar: it meets three edges of the window and the board, so no art
shows between.

- **Where the board stands** is `BoardPlace.tsx` and nowhere else in Slop: on a desk or a tablet, the
  solve page's own frame (`design/solve/FRAME.md`), the person's own layout with it, so they wait where
  their room will stand. What is written beside the board has the clues' side, or the page under the board
  in an upright window. In a short window the line stands beside the board, where the clue will.
  `e2e/src/slopPlace.spec.ts` watches the clues land in four windows, with every look and with none.
- **Which look.** The ask's id is hashed with each look's name, and the highest wins (`pick.ts`). Friends
  have the same id, so they see the same look. Adding a look moves only the asks that go to the new one.
- **What a look is told.** The step, the scenes so far, and the words unless they are kept, and nothing it
  could act with. A joke is never the only word on anything: all of a look is hidden from a screen reader
  and takes no press.
- **The news.** Along the foot of every look, and one headline of it on home's card for a puzzle being made.
  `apps/web/src/slop/looks/kit/news/` has the lines (`lines.ts`) and how they are dealt (`dealing.ts`), with no look
  or screen in either, so that the phones can copy both. A wait has one running story, and its next chapter
  opens every step. A desk's strip goes round; a phone has one whole headline at a time. A phone on its side
  has none: the board has the height.
- **When a look loads.** When it is picked, and nowhere outside Slop. Until it has come, and if it never
  does, the room is Slop's own.
- **When it goes.** All of it, before the solving starts, and the board does not move as it does.

`looks.test.tsx` draws every look in the list at every stage of `wait.json` and holds it to these.

**Asking, on the web.** The poster is the text box (`apps/web/src/slop/poster/`), and no look is loaded for it:
only the promise at its head and the mascot's costume change, by an id made for the visit and kept for the tab.
The field is a textarea the browser owns, and its letters are drawn in gold under it: one face, one size and
one width, so the rows break at the same places. `setting.ts` picks the size and is pure. Next comes first, and
then whom for, the size, the difficulty, the one switch and Make. Only a crew whose name is on the screen is
asked.

- **Two drawings, one poster.** What may be typed, why not, and when asking opens again are `usePoster.ts` and
  `useAsk.ts`. Under 768 pixels across, the poster has the window (`PhonePoster.tsx`). From there up it hangs in
  its frame (`WidePoster.tsx`), with a plate that Next opens and that stays open, and nothing moves but the size
  of the words. A short window has the same page, smaller.
- **The keyboard** of a phone or a tablet lies over the page, and only `visualViewport` tells, so the poster
  stands where that says (`useViewport.ts`).
- **The words are kept in the page's memory** until the puzzle is asked for (`draft.ts`), so a look at another
  page and back finds them. They are written nowhere: they can be private. The crew is chosen again.

**Snake, on the web.** Once the pattern is settled a person can play Snake on it, whichever look is on,
with the black squares for walls (`apps/web/src/slop/snake/`). Nothing moves before the first key or swipe.
When the puzzle is ready the snake stops, and the square its head is on is where that person's cursor
starts. The square goes to nobody, and nor does the snake's length: only a square that is picked is sent.
A white square can still be pressed, the snake can be put away, and with less motion there is none.

**The iPhone app** has one look, the Scratch card (`apps/ios/Sources/CrossyUI/Slop`), and the web's jokes and
Snake.

- **One page.** The waiting room is laid out by the solving screen's own `SolveLayout`, with the line where the
  clue will be, and hosts the room of the game it becomes, so nothing is pushed and the board does not move. The
  room holds its board and keys back until the art has gone (`SlopLanding`).
- **The art** is metal type and foil, drawn by shaders the phone compiles from text (`SlopShaders`), since a
  `.metal` file would ask every machine that builds the app for a separate toolchain. It is drawn only while it
  is on the screen and something moves. Low Power Mode holds the light still; Reduce Motion holds everything.
- **VoiceOver** gets the board and the line, with no foil and no snake, and picks a square clue by clue.
- **The link.** `crossy://slop/{token}` opens in the app, and the page on the web offers it on an iPhone. The
  site association file leaves `/slop/*` out for the reason a crew's link is left out. The app reads the
  `https` form too, so adding `/slop/*` there is the whole change once builds that do not know it are gone.
