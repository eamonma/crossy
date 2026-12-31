---
status: descriptive
---

# The Studio on iPhone

The iPhone app has the whole Studio: a new puzzle, theme entries, black squares, autofill, clues, review,
publishing and rooms. What a press does is the desk's (`DESK.md`), and where a puzzle is kept is section 4.3
of `ARCHITECTURE.md`. This page has what is the phone's own.

## Who sees it

| Who                                      | On the website                          | In the app              |
| ---------------------------------------- | --------------------------------------- | ----------------------- |
| A full account with the `studio` feature | A link in the sidebar, and `/studio`    | A button beside Puzzles |
| A full account without the feature       | No link. `/studio` opens by its address | Nothing. No address     |
| A guest, or somebody signed out          | No link. `/studio` asks them to sign in | Nothing                 |

`StudioDoor` decides, from the `features` of `GET /me`. What was last said of an account stands for a start
with no network. A feature given while the app was away is there when the app is next in front. One that is
taken away leaves an open puzzle open, and the button is gone by the next start; the puzzles stay on the
phone and in the account.

The way in is on the line of the title Puzzles: the system's own button for a bar, with the Studio's name. Its pages
are pushed over Puzzles, so the system's back and swipe lead out, and the tab bar is away while any is open.

## Where the code is

| Part                      | What                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| `CrossyStudioUI`          | the screens, `StudioDoor` (the way in), `StudioHome` (one visit), `StudioRig` (the desk) |
| `CrossyUI/Studio*.swift`  | the camera, the moving grid and the bands of the screen as numbers, and the room's key   |
| `Crossy/Crossy/Studio/`   | what the app gives it, and in a Debug build a made-up account, samples and timings       |
| `scripts/studio-files.sh` | builds the desk's program, the word list and the definitions into the app                |

The files are made at every build of the app, Release included, so a build needs node and `pnpm install`.
None is committed.

## What is there, and when

Before somebody presses the button there is only `StudioDoor`, which reads two small settings. It opens no
file and asks nothing of the server.

1. **The button** makes a `StudioHome`: the phone's puzzles, the account's, and a look for news every ten
   seconds.
2. **A puzzle** makes a `StudioRig`: the program in JavaScriptCore, and a web view for the word list and the
   definitions. There is one for a visit, and puzzles open in it one after another.
3. **The way out** saves what is open, then lets go of the rig at once. The home stays until what the account
   lacks has been sent, or cannot be, and asks the system for that time. Somebody who comes back meanwhile
   finds the same one, so nothing is sent twice.

## Nothing is lost

- A letter is on its way to the phone's storage before the press returns. The step, the cursor and the zoom
  are kept for each puzzle as well.
- A call, another app, or the app being closed is the same as leaving.
- A room started from Review stands over the puzzle, which stays open. Back from the room is the puzzle.
- **Signing out** closes the puzzle and keeps it, under its maker's name. Nobody else who signs in on the
  phone sees it (INV-S10). Its maker finds it, and what was not sent goes then.
- **A sign-in the server no longer takes** is said on the card. The button signs out, and signing in again as
  the same person comes back to the puzzle.
- **Deleting the account** stops everything being sent before the request goes. It starts again for that
  account after a fresh sign-in, or when the server never accepted the request. As in a browser, the phone's
  own copies stay, and are shown to nobody.
- **With no network** puzzles that are on the phone open and are worked on, and a new one is made. A puzzle
  only the account has says so, with Try again.
- **A puzzle open on the website at the same time** is merged as between any two devices.

## Not on the phone yet

Versions, saved layouts, statistics, and the full page about an answer. The credits of the definitions are at
the end of the clues, since their licenses ask for them wherever a definition is shown.

It sends no analytics event, as on the website (`ANALYTICS.md`, "The Studio").
