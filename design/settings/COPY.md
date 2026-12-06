---
status: normative
---

# Settings: copy

These strings now live in the copy catalog, `copy/settings.yaml` (docs/design/copy-catalog.md),
which generates every platform's tables. A wording change edits the catalog first, then any
platform that still holds its own literal. This file retires once web, iOS and Android read the
catalog (ROADMAP 19.2).

Final strings for the Settings redesign (`UX.md`). One string on every platform unless a
row is marked **[iOS]**, **[web]**, or **[touch]** (iOS and Android). Keys name the iOS
`ArrivalCopy` constant where one exists; web and Android mirror the same strings.

House rules: sentence case; no em dashes; no exclamation marks; solver words (square, word,
clue, cursor, blank); "…" only on a row that opens a confirmation; progress shows a spinner
on an unchanged label, never "Saving..." or "Deleting...". The reaction set has no name.
"Slot" never appears in visible copy or accessibility labels. Scope noun: "this device"
**[iOS]**/**[touch]**, "this browser" **[web]**.

## Root

| Key                | String                                                    |
| ------------------ | --------------------------------------------------------- |
| `settingsTitle`    | Settings                                                  |
| Profile row        | the person's name (no label); "Add your name" when unset  |
| Profile row, guest | Guest                                                     |
| Reactions row      | Reactions (trailing: the five emoji)                      |
| Solving row        | Solving                                                   |
| Appearance row     | Appearance (trailing: System, Light, or Dark) **[web]**   |
| Account row        | Account (trailing: Discord, Apple, Email, Hisbaan, Guest) |
| Legal rows         | Privacy · Terms                                           |
| Version footer     | Crossy 1.0 (12) **[iOS]**/**[touch]**; none on web        |
| Signed out         | You're signed out. **[web]**                              |

## Profile

| Key                      | String                              |
| ------------------------ | ----------------------------------- |
| Page title               | Profile                             |
| `settingsNameTitle`      | Name                                |
| `displayNameFieldPrompt` | Your name                           |
| `settingsNameSave`       | Save                                |
| `settingsNameCancel`     | Cancel                              |
| Edit **[web]**           | Edit                                |
| Footer                   | People in your rooms see this name. |
| Guest name               | Guest                               |
| Guest footer             | Only full accounts can set a name.  |

Name errors (shared with onboarding):

| Code            | String                                                                     |
| --------------- | -------------------------------------------------------------------------- |
| `NAME_REQUIRED` | Enter a name.                                                              |
| `NAME_TOO_LONG` | Use 40 characters or fewer.                                                |
| `NAME_INVALID`  | That name has characters Crossy can't use. Try letters, numbers, or emoji. |
| `RATE_LIMITED`  | Too many changes. Wait a moment and try again.                             |
| network         | Couldn't reach Crossy. Check your connection and try again.                |
| `UNAUTHORIZED`  | Your sign-in expired. Sign in again to change your name.                   |
| unknown         | Couldn't save your name. Try again.                                        |

## Reactions

| Key                          | String                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| Page title                   | Reactions                                                                          |
| Intro                        | The five emoji you can drop on the grid for your room to see.                      |
| Intro, second line **[iOS]** | In a game, tap or hold the reaction key, bottom left of the keyboard, to send one. |
| Intro, second line, Android  | Tap or hold the reaction button in a game to send one. (until 17.9)                |
| Intro, second line **[web]** | Press / in a game to open them. ! and ? send the first two.                        |
| Edit instruction             | Tap one to replace it. **[web]**: Click one to replace it.                         |
| Emoji a11y                   | Reaction 1, 🔥 (position, then the emoji)                                          |
| Picker heading               | Replace 🔥 (the selected emoji)                                                    |
| Grid heading                 | Suggested                                                                          |
| Pick a11y                    | Use 🐐                                                                             |
| Free-entry placeholder       | Type or paste an emoji                                                             |
| Free-entry a11y              | Any emoji                                                                          |
| Free-entry commit **[web]**  | Use                                                                                |
| `settingsReactionSetReset`   | Reset to defaults (shown only when the set differs from the defaults)              |
| `settingsReactionRule`       | Use a single emoji.                                                                |
| Footer, account              | Saved to your account, so they follow you to other devices.                        |
| Footer, guest                | Saved to this guest account.                                                       |

| Code                     | String                                                      |
| ------------------------ | ----------------------------------------------------------- |
| `REACTION_SET_INVALID`   | Use a single emoji.                                         |
| `REACTION_SET_DUPLICATE` | That emoji is already in your set.                          |
| `REACTION_SET_LENGTH`    | Your set needs exactly five emoji.                          |
| `RATE_LIMITED`           | Too many changes. Wait a moment and try again.              |
| network                  | Couldn't reach Crossy. Check your connection and try again. |
| `UNAUTHORIZED`           | Your sign-in expired. Sign in again to save your reactions. |
| unknown                  | Couldn't save your reactions. Try again.                    |

The iOS intro names the reaction key where Home Row put it (design/solve/UX.md); "the
reaction button" described the floating button the key replaced. Android still has that
button, so it keeps the old line until Home Row reaches it (17.9), then takes the iOS one.

## Solving

| Key                                          | String                                                                                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Page title                                   | Solving                                                                                                                                       |
| `settingsSkipFilledTitle`                    | Skip filled squares                                                                                                                           |
| Skip on, explanation                         | Typing moves to the next empty square in the word.                                                                                            |
| Skip off, explanation                        | Typing moves to the next square, filled or not.                                                                                               |
| `settingsEndOfWordTitle`                     | At the end of a word                                                                                                                          |
| `settingsEndOfWordSubtitle`                  | (cut: it was false)                                                                                                                           |
| First blank option                           | Back to first blank                                                                                                                           |
| First blank explanation                      | Return to the word's first empty square. If the word is full, stay put.                                                                       |
| Next clue option                             | Next clue                                                                                                                                     |
| Next clue explanation                        | Move to the next unfinished clue, even if this word has blanks left.                                                                          |
| Backspace title                              | Backspace into previous word                                                                                                                  |
| Backspace on, explanation                    | On an empty first square, Backspace moves to the end of the previous clue and clears that square.                                             |
| Backspace off, explanation                   | Backspace stops at the start of the word.                                                                                                     |
| Replay                                       | Replay                                                                                                                                        |
| `settingsSwipeSensitivityTitle` **[touch]**  | Swipe sensitivity                                                                                                                             |
| Presets **[touch]**                          | Relaxed · Standard · Precise                                                                                                                  |
| Per-swipe marks **[touch]**                  | Counts · Ignored                                                                                                                              |
| Pad, idle **[touch]**                        | Swipe anywhere on the pad.                                                                                                                    |
| Pad, during **[touch]**                      | Lift to see if it counts.                                                                                                                     |
| Pad verdicts **[touch]**                     | Next clue. · Previous clue. · Direction switched. · Too short for Standard. · Too diagonal for Precise. (preset name interpolated)            |
| Pad, flick prefix **[touch]**                | A quick flick, still counted.                                                                                                                 |
| `settingsSwipeSensitivityFooter` **[touch]** | How long and straight a swipe on the grid must be to move to the next clue or switch direction. A quick flick can count even when it's short. |
| `settingsBoardTitle` **[touch]**             | Board                                                                                                                                         |
| `settingsOutlineMarksTitle` **[touch]**      | Outline cursors and words                                                                                                                     |
| Outline on, explanation **[touch]**          | Your square and word are outlined in your color, friends' cursors in theirs.                                                                  |
| Outline off, explanation **[touch]**         | Your square and word are tinted in your color.                                                                                                |
| Outline held by the system **[iOS]**         | On because Increase Contrast is on in iOS Settings.                                                                                           |
| Page footer                                  | These settings apply to this device only. **[web]**: These settings apply to this browser only.                                               |

The trace carries no caption: the arcs and the selected option's explanation say it.

The Backspace switch sits below the end-of-word control. Its explanation follows the value,
like Skip filled squares. It defaults on for iOS and Android, and on web it defaults on for a
coarse primary pointer (touch) and off otherwise (owner ruling 2026-12-05; `UX.md`).

The Board section is iOS only and closes the page, so the page footer moves under it. Its
switch defaults off. The explanation follows the board's effective marks: with iOS
Increase Contrast on, the switch reads on and is disabled, and the held line replaces the
on line, so the screen never shows an off switch the board ignores. The title names what
changes, not "accessibility mode".

## Appearance [web]

| Key              | String                                                   |
| ---------------- | -------------------------------------------------------- |
| Section title    | Appearance                                               |
| Options          | System · Light · Dark                                    |
| System, a11y/tip | Matches your device's light or dark setting.             |
| Footer           | Applies to this browser.                                 |
| Account menu     | unchanged quick toggle (writes Light or Dark explicitly) |

## Account

| Key                          | String                                                                                                                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page title                   | Account                                                                                                                                                                                                                      |
| Signed-in line               | Signed in with Discord (Apple, Hisbaan); Signed in with email; Signed in (provider unknown)                                                                                                                                  |
| Guest line                   | Guest account                                                                                                                                                                                                                |
| Guest explanation            | Guests can watch games. Sign in to solve and host.                                                                                                                                                                           |
| `signOutAction`              | Sign out                                                                                                                                                                                                                     |
| Sign-out footer              | Signs you out on this device. Your account and games stay. **[web]**: on this browser.                                                                                                                                       |
| Sign-out footer, guest       | Guest accounts can't sign back in. To rejoin a game, you'll need its invite link.                                                                                                                                            |
| `deleteAccountAction`        | Delete account…                                                                                                                                                                                                              |
| `deleteAccountConfirmTitle`  | Delete your account?                                                                                                                                                                                                         |
| `deleteAccountConfirmBody`   | This can't be undone. Your name and photo are removed and you leave every game. Games you host pass to the solver who joined first, or end if no solver is left. Letters you entered stay, credited to a former participant. |
| `deleteAccountConfirmAction` | Delete account                                                                                                                                                                                                               |
| `deleteAccountCancelAction`  | Cancel                                                                                                                                                                                                                       |
| Failure, network             | Couldn't reach Crossy. Check your connection and try again.                                                                                                                                                                  |
| Failure, other               | Couldn't delete your account. Try again.                                                                                                                                                                                     |
| Session expired              | Your sign-in expired. Sign in again, then delete your account.                                                                                                                                                               |

"The solver who joined first" is verified: `succeedHost` orders solvers by `joinedAt`
ascending (`apps/api/src/identity/succession.ts`).

## Truth fixes

Strings retired because they described behavior the code does not have:

- "Once the word is full" (end-of-word subtitle, all platforms). End of word runs when no
  empty square is ahead, often with blanks behind.
- "If the word is full, stay put." was retired while a full word under First blank landed on
  its last square. The 2026-12-05 owner ruling (match the NYT player) made the cursor stay on
  the square just typed, so the string is true again and is back in use.
- "Turns the page" (swipe footer). It omits direction switching, which sensitivity also
  governs.
- "Nothing changed" (web delete failure). `apps/api/src/identity/deletion.ts` commits the
  tombstone, succession, and abandons before the vendor call.
- "Ended if you're the last one" (delete body). A game ends when no solver remains, even
  with spectators present.
- "Your games and account stay as they are" for a guest (web sign-out). A guest session
  cannot be restored.
- "Signed in" standing in as a name. It is not a name; the row now says "Add your name".
