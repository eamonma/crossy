---
status: normative
verified: 50589cd
---

# Loading

Status: ADOPTING (owner approval 2026-12-11). Web first, then iOS and Android
(ROADMAP Phase 20).

How every Crossy client shows a wait. The rules are shared by web, iOS and Android.
The look belongs to each platform: the web UI is not a visual spec for the others.

## Which wait gets what

| The wait                                                      | What shows                                                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| First load of a region with a known shape (list, wall, shell) | A skeleton                                                                     |
| An action the person started (save, join, start, delete)      | A spinner on the control, its label unchanged (`copy-catalog.md`)              |
| A refresh of content already on screen                        | Nothing new. The old content stands; pull to refresh uses the system indicator |
| The next page of a list                                       | Nothing above the fold. The list grows at its end                              |
| A lost connection in a room                                   | The room's weather (`apps/ios/DESIGN.md` section 7; the web's reconnect pill)  |
| A routing decision with no shape to hold (the name check)     | A spinner, after the delay in rule 5                                           |

A spinner or a line of text in place of a list is the defect this document exists to
remove: it collapses the page, and the list then lands tall.

## Rules

1. **Hold the shape from the first frame.** The region stands at its loaded size before
   any data arrives. Nothing moves when the data lands; only the placeholders change.
2. **The skeleton is the real component in a loading state.** It shares the loaded
   component's frame (padding, gaps, borders, radii), so the two cannot drift. A
   separately measured lookalike is not a skeleton.
3. **A text bar fills its line box.** The bar sits in a box of the line's full line
   height, never its font size, and the placeholder carries every line the typical item
   has.
4. **The count comes from the last visit.** A client remembers how many items a list
   held and draws that many placeholders, clamped to one screen. A remembered zero draws
   none, because the empty state is what will land. A fixed guess is for the first visit
   only.
5. **Wait 150 ms before drawing the bars.** The frame holds its space at once; the bars
   wait, so a fast response never flashes a skeleton. Real data is never held back to
   keep a skeleton on screen.
6. **Never mask a jump.** No fading, hiding or delaying real content to soften a shift.
   Fix the size instead.
7. **Reduce Motion gets still blocks.** The sheen is motion and is cut. A fade of the
   bars is allowed.
8. **One label, silent bars.** The loading region is announced once as busy, with the
   catalog's loading sentence. The bars are hidden from assistive technology.

## The look: blank paper

The real chrome at true geometry (card frames, borders, dashed rules) with quiet blocks
where the ink will go, and one slow sheen. The web's room shell (`LoadingGameShell`,
`apps/web/src/LiveApp.tsx`) is the model, and the recipe is `.skeleton` in
`apps/web/src/styles.css`. A puzzle's silhouette slot is a plain square at the
silhouette's footprint, since the mask is not known yet.

To stand a loading state on the web for review, add `?holdLoading=<ms>` in a dev build.

Rejected:

- **Crossword cells as placeholders.** They read as a real empty puzzle and get busy in
  a list.
- **Crosstopher as a loader.** `brand.md` rules out invented states, and he is asleep
  where people dwell.

## Where each surface stands (2026-12-11)

| Surface                    | Web                                | iOS                             | Android                           |
| -------------------------- | ---------------------------------- | ------------------------------- | --------------------------------- |
| Rooms and puzzles lists    | Skeleton cards, last visit's shape | Blank cards, last visit's shape | Loading cards, last visit's shape |
| Opening a room             | Skeleton shell, geometry matched   | Seeded arrival, board withheld  | Not audited                       |
| Sidebar recents and roster | Skeletons                          | Not applicable                  | Not applicable                    |
| Settings load              | Not audited                        | Not audited                     | Its own rows, bars for the person |
| The name check             | Not audited                        | Not audited                     | A spinner after the 150 ms wait   |

The Analysis panel's loading line is left alone: the endgame replaces that panel on
every surface (ROADMAP Phase 18).

## Later

Drawing the last session's list from a persisted cache would remove most skeletons after
the first run. It is not part of Phase 20.
