---
status: normative
---

# Ask vectors

One person asking another about one clue: who can ask whom, when an ask stands, what a phone is sent, and
the notice a room is told by. The law is PROTOCOL.md section 12h; what each app shows is
`design/solve/ASKING.md`, and no vector pins it. Each file was written before the code it pins
(CLAUDE.md).

| File                | Pins                                                                                                                                                                                                          | Readers                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `who.json`          | what becomes of `POST /games/{id}/asks`: written, or which refusal                                                                                                                                            | the API                                                                                      |
| `standing.json`     | whether an ask stands and is listed (`asks`), what it keeps of its clue (`wasFilled`), when a visit ends it (`visited`) or its person does (`dismissed`), and what `POST /games/{id}/asks/join` does (`join`) | the API; iOS (`visited`, `dismissed`)                                                        |
| `filled.json`       | whether a clue is filled in                                                                                                                                                                                   | the API, web, iOS, Android                                                                   |
| `phone.json`        | whether an ask reaches a phone (`muted`) and makes a sound there (`sounds`)                                                                                                                                   | the API                                                                                      |
| `notification.json` | an ask as a phone's notification: the clue's line (`line`), what is sent (`made`, `madeAndroid`), and what a phone takes from what arrives (`read`, `readAndroid`)                                            | the API (`line`), the session (`made`, `madeAndroid`), iOS (`read`), Android (`readAndroid`) |
| `receive.json`      | how the `asked` notice decodes                                                                                                                                                                                | every decoder: web, iOS, Android                                                             |

`packages/protocol/src/asks/` implements all of them but `read` and `readAndroid`, which are the phones',
and its tests run every case of the rest. Swift and Kotlin read the files by path.

The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners never glob it and need
no skip-list entry. A reader fails on a file in this folder that it does not know.

Every `then` is exact: a key it lists must match, and a key absent from it must be absent from the result.
Every time is ISO 8601 UTC and is compared as a time, never as text.

INV-6: a case holds a clue's words, which an ask is about. The letters in `filled.json` are a board's, as
in `vectors/v1/`; its answer is one flag. Nothing else holds a letter, a pattern or a room's invite code.

## `who.json`

`role` is the asker's in the room, null for no seat. `how` is null while the puzzle is being solved, else
`solved` or `closed`. `clue` is `open`, `filled`, or null for one the puzzle does not have. `self` says that
the person asked is the asker. `person` is the one asked: `inRoom`, they have a seat; `sharesCrew`, they are
in a crew the asker is in, both having come into it; `barred`, the room's host removed them.

The first that fits: no seat, `NOT_PARTICIPANT`; watching, `FORBIDDEN`; the puzzle is over, `GAME_ENDED` with
`how`; oneself, `FORBIDDEN`; a person neither in the room nor in a crew with the asker, `CANNOT_ASK`; no such
clue, `CLUE_NOT_FOUND`; the host removed them, `{ "ask": "nothing" }`; else `{ "ask": "written" }`. Being
filled in is in nobody's way.

`nothing` is answered exactly as `written` is. That a person was removed from a room is for them and for
whoever did it.

## `standing.json`

**`asks`.** `askerIn`, whoever asked still has a seat in the room; `inRoom`, `sharesCrew` and `barred` as
above; `over`, the puzzle is solved or closed; `filled`, the clue is filled in now. An ask **stands** while the
asker is in the room, the puzzle is on, the host has not removed the person asked, and that person is in the
room or in a crew with the asker. It is **listed** while it stands and either `wasFilled`, the clue
was filled in when it was asked about, or the clue is not filled in, so a cleared square brings back the other
kind.

**`wasFilled`.** What an ask keeps of its clue. `said` is what the asker's app says of its own live board, null
for one that says nothing, and `board` is what the server's says. `said` decides, and `board` only where there
is none.

**`visited`.** Whether an ask is over when its person has been on the clue: `gone` when `wasFilled`, and
`askedAt` is not after `visited`, the latest ask about the clue that their app had.

**`dismissed`.** Whether an ask is over when its person has dismissed the clue: `gone` when `askedAt` is not after
`dismissed`, the latest ask about the clue that their app had. `wasFilled` changes nothing. An app holds what it
shows to the same rule until the server has heard.

**`join`.** `asked` says that at least one ask to the person stands in the room, filled in or not. The first
that fits: in the room, `already`; removed by the host, `denied`; no ask stands, `ended`; else `in`.

## `filled.json`

`cells` is the clue's squares and `board` a sparse map of the room's, as in `vectors/v1/`. Filled in when there
is at least one square and every one holds a value, whatever it is.

## `phone.json`

**`muted`.** `room`, the person muted this room; `crew`, their own switch for the room's crew, null when they
are not in it or it has none; `inRoom`; `shared`, their switches for the crews they share with the asker. Muted
when the room is, when `crew` is `muted`, or when they are outside the room and every crew in `shared` is
`muted`. `quiet` never mutes an ask: the person did not choose it.

**`sounds`.** `soundedAt` is when the last ask from this room to this person sounded, null for never. One
sounds again five minutes after it. An ask that made no sound does not start the five minutes again.

## `notification.json`

**`line`.** The clue's `text`, never its `runs`: white space as single spaces, 120 characters at most counted
as code points, a longer one cut after the last whole word that leaves room for the `…`, and no space, comma,
colon or semicolon before it. Null when there are no words. Text is not looked through for markup, since
section 12's laws have already taken it out, and what still looks like a tag is the clue's own.

**`made`.** `collapseId` is the room's id, so a phone shows one ask for each room, the last. `expiresAt` is
four hours after `askedAt`. One that does not sound has no `sound` and is `passive`.

**`read`.** What a phone takes from a notification that arrives, or null for one that is no ask.

**`madeAndroid`, `readAndroid`.** The same in Firebase's shape, where every value is text. `at` orders two for
one room, since Firebase does not. `sound` is `on` or `off`; anything else reads as no sound.

## `receive.json`

`frame` is a server frame as parsed JSON. `then.notice` is the decoded notice, exactly; `then.malformed` a
frame a device drops and logs (section 11). `wasFilled` reads as `false` when it is absent. A device ignores a notice whose clue its puzzle does not have.
