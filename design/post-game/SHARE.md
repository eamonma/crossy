---
status: normative
---

# Sharing a solved puzzle

Companion: `ANALYSIS.md` owns the bundle everything here is built from; `PERSONALITIES.md` owns what the credits
say of each person; `SITTINGS.md` owns the active time; `design/crews/LONG-PLAYER.md` owns the record. This document
owns the pictures of a solve, the words under a link, the page behind it, and the link.

The server draws every picture there is: what a link shows, what the page behind it shows, and what the website and
both phones send. No app draws its own.

## Record and sleeve

The finished board, every square in the colour of whoever placed it, is a sleeve, and the solve's record is half out of
it. It is the record a crew's puzzle has on its back: the same line, lettering and light, from `packages/long-player`.
Beside it, or printed under the board, is everybody with what they were like.

| `variant`           | Size                 | Where                                | What is on it                                      |
| ------------------- | -------------------- | ------------------------------------ | -------------------------------------------------- |
| `og`, the default   | 1200x630             | a link's preview                     | title and credits beside                           |
| `portrait`          | 1080x1920            | what the website and the phones send | title and credits printed under the board          |
| `page`, `page-tall` | 1640x1040, 1170x1680 | the page                             | no title and no credits, which are real text there |

- **Crossy is on every one**, with the day and the time, on the record's label. A picture is often sent with no link, and
  then this is all that says where it is from.
- **No number is one person's**, nothing is ranked, and credits are in the order of everyone's first square.
- **Names are whole at nearly any cost.** The record goes further into its sleeve to give them room, then the names get
  smaller, then a long one breaks at a space or a hyphen. Only a name that can do none of that is cut. When the record is
  too far in for its label to be read, the day, the time and the mark go under the sleeve. Twelve are credited, as many as
  a room has colours for; the page has everyone.
- **One person alone** is a board and a line of one colour with their name, and nothing is said of what they were like.
- **A game with no log** (from before who placed what was kept) has a bare board, a line that is cut and never filled, no
  time and no names.
- **A game that is not finished** has no link, so it has no picture.
- **A puzzle with no name** is called by the room's, and then by its size.
- **A dark ground** is a dark table. What lies on it is lit as by day, so everybody has the colour they have on a light one.
- **Other alphabets.** The record's letters are Latin. A name or title with any other letter is set in Noto Sans and cut as
  deep: Greek, Cyrillic, Vietnamese, Arabic, Hebrew, Thai, Japanese, Chinese, Korean, and the scripts of India and Sri
  Lanka. Those last are set by HarfBuzz (`record/shaped.ts`), since the rasterizer puts their vowels in the wrong place;
  they come out as a browser has them. An emoji is left out. A name with nothing left, all emoji or in a script there is no
  face for, is "Someone" on the picture and itself on the page (`record/ownFace.ts`).

**Under a link** is what everyone was like and nobody by name, so nobody is left out: "A metronome and a headliner
solved this on Crossy." (`apps/api/src/share/said.ts`).

**The page** is the picture that suits the window and the reader's ground, then the title, the day and time, and everybody.
The names are for whoever has the link, as they have always been on the picture. Now that they are text it asks search
engines not to list it. It has no script. It replayed the solve on the older mosaic until this drawing.

**INV-6.** What a picture and the page are made from (`SharedSolve`) is who, in what order, where the grid is black, and
display words. It has no field a letter could be in, nor has the picture's spoken description.

### How it is drawn

One thread of its own draws one picture at a time (`record/painter.ts`), so no request waits on a picture but its own.
Twelve may wait; the next is told to come back (`503`). The last 24 MB drawn are kept in memory, found by everything the
picture is drawn from, so a changed name is never answered with the old one. After a minute with nothing to draw the
thread stops.

In the API's own image, held to one processor and 512 MB, a link's picture takes 0.4 s and at most 95 MB while it is
drawn, and each of the larger ones 0.8 s and 180 MB. Starting the thread adds 0.3 s to the first. The thread that answers
requests was never held up for more than 40 ms. The mosaic card took 0.01 s and 16 MB, and was drawn on that thread.

**When the drawing changes**, add one to `DRAWING` in `drawing.ts`. A picture may be kept for a year by a chat or by the web
in front of the server, and the page's addresses end in that number so that an old link shows the new one the next time it
is read. Nothing is drawn ahead of time: an old picture is drawn again when somebody asks. The phones' address has no
number, so a copy the web kept is sent until it is let go.

### The faces

`apps/api/src/share/fonts/own` is Noto Sans (OFL) from `google/fonts`: weight 500 taken with fontTools' `instancer`, cut
to the characters named in `ownFace.ts` with `pyftsubset --no-hinting` (and no layout features for Japanese, Chinese and
Korean), and named `Crossy <Script>` so that resvg finds each by its own name. The scripts HarfBuzz sets keep all their layout features. A face is read only when a name needs it.

## The link (wave S2)

- **The table.** `share_tokens` (API-owned, single writer, migration 0013): `token` (PK), `game_id`, `created_by`,
  `created_at`, `revoked_at`. One active token per game, a partial unique index on `game_id WHERE revoked_at IS NULL`, so
  the mint is idempotent. A revoked link frees the slot. The token is a 256-bit URL-safe secret (base64url,
  `^[A-Za-z0-9_-]{43}$`), carries no `gameId` and is the sole capability.
- **The routes.** `POST /games/{id}/share` (a member of a completed game, the analysis endpoint's gate verbatim) returns
  `{shareUrl, token, cardUrl}`, `cardUrl` being where the pictures are, its drawing's number with it. Public `GET /s/{token}` is the page and `GET /s/{token}/card.png` the pictures. An unknown, a
  revoked and a malformed token, and a parameter's unknown value, are the same soft 404. Both are limited per address as
  the invite unfurl is.
- **The origin.** `shareUrl` is `{share-origin}/s/{token}`: the public host that invite links use when it is set, else the
  request's own. The invite-host middleware forwards `/s/*`, so both kinds of link are on one host.
- **Caching.** A picture is `public, max-age=31536000, immutable`, the page `public, max-age=3600`.
- **The website's Share card** takes `cardUrl`, fetches the tall one for the page's ground, and sends it the first way the
  browser has: the share sheet where it takes files, else the clipboard, else a download (`apps/web/src/share/sendCard.ts`,
  `shareChannel.ts`). Every picture is open to every origin (`access-control-allow-origin: *`), since one kept copy
  serves a chat and the website alike.
  - _The share sheet needs a recent press._ Safari and Chrome open it only within five seconds of one. A picture that takes
    longer is kept, the button says Open share sheet, and that press opens it with nothing to wait for. Nothing is fetched
    before a press, since that would make a public link nobody asked for.
  - _The clipboard is asked at the press,_ with a picture still on its way, or Safari refuses it.
  - A `503` is waited for as long as it says and asked again, twice. A picture that cannot be had says so on the button for
    three seconds, and the next press tries again. A sheet that was closed is left at that.
- **The phones** ask for the same one. They mint the link, fetch `{shareUrl}/card.png?variant=portrait&ground={light|dark}` on the
  ground of their own theme, and hand the picture and the link to the system's share sheet. So a new drawing reaches an
  installed app at once.
