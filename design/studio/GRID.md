---
status: proposed
---

# The web grid

How Crossy's web clients draw and touch a crossword grid, designed from first principles for
every board, with the Studio's board as the hardest case. Proposed 2026-12-21. The shared
grid (`apps/web/src/grid`) and the Studio's board (`apps/web/src/studio/board`) are built to it;
steps 1 to 5 of section 16 are done, except the API's ingest in step 1. A throwaway spike
outside the repo produced the measurements in section 15.

A **board** is a component that draws one grid for one screen: the solve board, the stage
board, the Studio's board. Words follow `design/studio/LANGUAGE.md`: grid, square, black square
(`block` in code), entry.

## 1. Summary

**The decision.** A board is a short list of layers inside a host.

- The **host** is one `<svg>`. It owns the unit system and the pointer pipeline. It draws
  nothing and knows no feature.
- A **layer** paints one kind of thing across the whole grid: the black squares, a wash over a
  set of squares, the letters, the corners. It takes only the slice of data it paints and
  repaints only when that slice is replaced.
- A **tool** turns gestures (tap, hold, drag, menu) into a board's own intents. A board with no
  tool is a picture and has no listeners.
- Under them sit **pure functions**: numbering and movement in `packages/engine`; units, paths,
  the corner rule and the pointer state machine in `apps/web/src/grid`.

Each board stays its own component and lists the layers it wants. The Studio's layers, tools
and key map live in the Studio's folder, so the solving room never loads or runs them.

**Why this one.** Three designs were written, and all three were built in a spike and timed
(sections 3 and 15).

1. **A feature touches one place.** Theme entries are one line in the Studio's board. Notes are
   one line in its list of corner claims. With per-square parts, every feature edits the loop
   that decides what a square shows. With a scene and painters, every feature widens a type that
   every board shares.
2. **Cost follows what changed, not the size of the grid.** On a 21 by 21 with every mark on,
   slowed six times to stand for a phone, a keystroke takes 6.4 ms in layers, 8.1 ms in parts
   and 13.7 ms in today's `CrosswordGrid`, which draws fewer marks. At 50 by 50 the same
   keystroke is 13.7, 19.6 and 49.3 ms. Layers hold a frame; today's grid does not.
3. **Solving is never at risk.** The live board keeps its file. It first shares maths and small
   drawn pieces, each swap checked to give identical output. Moving it to layers is the last
   step, optional, and the owner's call.

**What it settles.**

| Question         | Answer                                                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Units            | A square is 36 units. Pixels appear in one function, `squareAt`.                                                                                                                                            |
| Numbering        | One `numberGrid` in `packages/engine`, pinned by vectors, used by the web, the API and the Studio.                                                                                                          |
| Corners          | Four corners, one question each, one glyph each, ranked. Type gives way to shape when squares are small. The letter never shrinks for a corner (section 7).                                                 |
| Pointer          | One pure state machine for mouse, touch and pen. A board states what it wants; nothing else is armed (section 8).                                                                                           |
| Keys             | One ordered key map per context; the first binding that answers wins. Movement always comes from the engine (section 9).                                                                                    |
| State            | The grid holds hover, press and focus. Everything else arrives as replaced slices. Streams such as autofill at work paint straight to their layer (section 10).                                             |
| Access           | A read grid is a named picture. An edited grid adds a real `grid` of rows and squares with names in words, one tab stop, and a live region (section 11).                                                    |
| Paint            | Tokens only. Layers take a paint; no layer knows a theme (section 12).                                                                                                                                      |
| The document     | The grid package never imports the document. The Studio's board maps document views to layer props and intents to commands (section 14).                                                                    |
| Rendering method | SVG through React. Taking React out saves at most 1.7 ms a frame at 21 by 21 on the slow phone profile. Canvas loses on drags and on count updates and needs its own text, theming and access (section 15). |

**What it costs.** About ten small pull requests before the Studio's board has every feature
in section 4; the first five are in section 17. A layered board has no element per square, so
tests that click a square's node must click a point instead. One shared table (the corner
rule) is deliberately a place every new corner mark must pass through.

**Where it is weak.** A 50 by 50 on the slow phone profile has no headroom (10 to 16 ms a
frame). Touch was run through the pure state machine and through emulated touch events in
Chromium, never on a phone. The screen reader grid was priced, not listened to. See section 20.

## 2. What a crossword grid is

Seven concerns are tangled in today's boards. Each is listed with what it needs to know and
what it must not.

| Concern       | What it is                                                                                                                                 | Needs                                                                   | Must not know                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------- |
| **Geometry**  | Units, a square's place, the square under a point, the rectangle between two squares, the outline of a set, how large the grid is drawn    | Columns and rows; the element's box                                     | Black squares, letters, React, any feature          |
| **Structure** | Black squares, voids and bars; entries; numbering; crossings; movement                                                                     | The pattern                                                             | Letters (movement takes "is filled" as data), paint |
| **Content**   | Letters, a rebus, a letter's standing (suggested, pencil, given), letters shown but not in the grid (a word being tried, autofill at work) | Square to letters; the type ladder (`rebusFace`)                        | Who wrote a letter, or why it is gray               |
| **Marks**     | Cursor, the cursor's entry, teammates, wrong, locked, theme entries, errors and warnings, notes, counts, an area, circles, shading         | A set of squares or entries and a paint or a glyph                      | Each other                                          |
| **Input**     | Mouse, touch, pen, keys, the menu, the clipboard                                                                                           | Geometry; what the board wants                                          | What a gesture means                                |
| **Motion**    | Autofill at work, replay, the finish bloom, the titles                                                                                     | A place to paint many times a second without asking the rest to repaint | Everything else on the grid                         |
| **Access**    | A screen reader's grid, keyboard focus, announcements, contrast                                                                            | Each square's name in words; the active square                          | How anything is drawn                               |

A mark is one of four shapes, and each shape has one place where clashes are settled:

- a **ground**: a wash over squares. One shows per square; paint order is the precedence.
- a **corner glyph**: settled by the corner rule (section 7).
- an **edge**: the outline of an area, a bar, a rail along an entry. Edges cross squares.
- a **ring**: a circle or a shaded circle, under the letter.

Today these concerns meet in one loop per board. `CrosswordGrid` decides the ground, the
marks, the letter and the pointer handlers for each square in one body of about 250 lines, and
four other boards restate parts of it. The 36-unit square is declared ten times; cell-to-box
maths is repeated in every overlay; hit testing is done three ways.

## 3. Three designs

They differ in kind: who decides what a square shows.

### A. Parts

A headless core hands out props. Small drawn pieces are shared. Each board walks every square
and composes the pieces itself.

```ts
interface GridCore {
  /** viewBox, role and the pointer listeners for the board's own <svg>. */
  getBoardProps(): SVGProps<SVGSVGElement>;
  getSquareProps(square: number): { x: number; y: number };
  squareAt(clientX: number, clientY: number): Hit | null;
}
function useGridCore(
  shape: Shape,
  wants: Wants,
  onGesture: (gesture: Gesture) => void,
): GridCore;

// The pieces: SquareGround, SquareNumber, SquareValue, CornerGlyph, CircleMark, BoardFrame.
```

The square decides. One loop body per board knows every feature that board has.

### B. Layers and tools

A host, layers and a tool. A board is a list of layers in paint order.

```ts
interface GridHostProps<Intent> {
  shape: Shape;
  /** The picture's name, for a screen reader. */
  label: string;
  /** Without a tool the host adds no listeners. */
  tool?: Tool<Intent>;
  onIntent?(intent: Intent): void;
  /** Layers, painted in the order given. */
  children: ReactNode;
}
interface Tool<Intent> {
  readonly wants: Wants;
  on(gesture: Gesture): readonly Intent[];
}
/** A stream a layer reads without React: the contract of useSyncExternalStore. */
interface Source<T> {
  read(): T;
  subscribe(onChange: () => void): () => void;
}
```

The feature decides. Each layer knows one thing and no other layer.

### C. A scene and painters

A board describes each square as plain data. A painter draws the scene, on SVG or on canvas,
and repaints the squares whose description changed.

```ts
interface SquareFace {
  ground: Paint;
  value: string;
  ink: Paint;
  number?: number;
  ring?: "circle" | "shaded";
  corners: readonly Glyph[];
  narrow: boolean;
}
interface Scene {
  shape: Shape;
  faces: readonly SquareFace[];
  /** What crosses squares: an area's edge, rails, bars, the frame. */
  edges: readonly Edge[];
}
interface Painter {
  paint(scene: Scene, damage: ReadonlySet<number> | "all"): void;
  squareAt(clientX: number, clientY: number): Hit | null;
}
function svgPainter(el: SVGSVGElement): Painter;
function canvasPainter(el: HTMLCanvasElement): Painter;
```

The scene decides. One type holds everything any board can show.

## 4. Judged on every board

| Board or feature                         | A. Parts                                                      | B. Layers                                                               | C. Scene                                                   |
| ---------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| Solve room                               | Its loop stays, built from pieces. Closest to today           | A list of layers. A cursor move changes two rects                       | A face per square; its type carries the Studio's fields    |
| TV live                                  | The same board, no handlers                                   | The same list, no tool, so no listeners                                 | The same scene, no input                                   |
| Endgame stage and replay                 | Keeps its own method (write only changed squares)             | A stream layer per moving thing; the letter pool is that method, shared | Damage is native                                           |
| Finish bloom                             | Uses the pieces; keeps its blur layer                         | Static layers shared; the bloom is its own layer                        | Blur and per-node motion do not fit a face                 |
| Titles (canvas clay)                     | Shares only the pure tables                                   | Shares only the pure tables                                             | Fits a canvas painter, but clay is raster work, not a face |
| Share card (SVG string, imports nothing) | A copy, pinned by a test                                      | A copy, pinned by a test                                                | Could share the scene type if its import rule were relaxed |
| Thumbnails (1-unit squares, own tones)   | Unchanged                                                     | Unchanged; could use `squaresPath`                                      | Unchanged                                                  |
| Studio: letters and black squares        | Loop reads the document                                       | `Letters`, `Blocks`; numbering redraws only `Corners`                   | Faces rebuilt on every pattern change                      |
| Studio: mirrored edits                   | Hover state re-renders the loop                               | A Studio layer reads hover from the host; nothing else repaints         | Hover damages two squares                                  |
| Studio: an area                          | A role in the precedence chain, plus an edge outside the loop | `Tint` and `Outline`, two lines                                         | An edge in the scene                                       |
| Studio: right click and long press       | Core emits gestures                                           | Tool maps `menu` and `hold` to one intent                               | Painter must also be the input surface                     |
| Studio: locks, theme entries             | Roles and glyphs in the loop                                  | `Rails`, `Tint`, one line each                                          | Fields on the face, drawn by each painter                  |
| Studio: a word being tried               | A prop on every square                                        | `Over`, one line                                                        | A second value on the face                                 |
| Studio: warnings, notes, counts          | Glyph list per square, built in the loop                      | Claims handed to `Corners`                                              | Glyphs on the face                                         |
| A 21 by 21                               | 1,326 nodes                                                   | 460 nodes                                                               | 2 nodes                                                    |
| Autofill at 60 frames a second           | Every frame re-renders the loop: 11.7 ms                      | One layer writes changed letters: 6.6 ms                                | Damage only: 7.7 ms                                        |

Times and node counts are the slow phone profile at 21 by 21, median, from section 15.

**The same feature in each design: per-square notes.**

```tsx
// A. Parts. Two files, and the shared Square learns a Studio feature.

// StudioBoard.tsx, inside the loop over every square:
squares.push(
  <Square key={sq} role={role} value={value} note={doc.notes.has(sq)} />,
);

// Square.tsx: a new prop, a new branch, a wider memo comparison.
const mark = note && <NoteMark x={x} y={y} />;
```

```tsx
// B. Layers. Studio files only.

// studio/board/claims.ts: one line.
for (const square of doc.notes) claims.push({ square, kind: "note" });

// studio/board/glyphs.tsx: the Studio's own table gains an entry, with its corner and rank.
export const studioGlyphs = {
  ...sharedGlyphs,
  note: {
    corner: "tip",
    rank: 1,
    draw: (x, y) => (
      <path
        transform={`translate(${x},${y})`}
        d="M31 0H36V5Z"
        fill="var(--note)"
      />
    ),
  },
};
```

```ts
// C. Scene. The shared type grows, and every painter learns to draw it.

// scene.ts, shared by every board:
interface SquareFace {
  // everything it had, and:
  note: boolean;
}

// studio/face.ts sets it; svgPainter.ts and canvasPainter.ts each draw it.
```

**Verdict.**

- **A** is the smallest step from today and keeps every board's method. Its weakness is the
  loop: every feature of a board is decided in one body, so features are added by editing the
  same function, and the per-square component's props grow with each. Its cost grows with the
  grid: every change re-renders the loop and compares every square.
- **C** gives one description and many painters, which suits phones and exports. Its weakness
  is the scene type, which couples every board to every feature, and canvas: text, theming,
  dark mode, zoom sharpness, print and access must all be rebuilt by hand. Measured, canvas
  with damage is quick for a keystroke and slow for a drag or a wave of count updates.
- **B** is chosen. It keeps A's small pieces and C's pure tables (placements, the corner rule,
  the type ladder), and adds the one thing neither has: features that do not know each other.

## 5. The choice, with interfaces

Four levels. Each imports only the ones above it in this list.

1. **Pure maths.** No DOM, no React, no clock.
2. **Parts.** One square's letters, one corner glyph, the frame. They read the pure tables.
3. **Host, layers, the access grid.** React components.
4. **Boards.** One per screen. Each owns its layer list, its tool, its key map and its words.

### The Studio's board

```tsx
// apps/web/src/studio/board/StudioBoard.tsx, shortened.
<AccessGrid shape={shape} label={name} names={names} active={cursor} selected={selected} onKeyDown={...}>
  <GridHost shape={shape} label={null} tool={input.tools[tool]} onIntent={perform}>
    <Paper pattern={pattern} />
    <Tint squares={slices.shaded} paint="var(--cell-shaded)" />
    <Tint squares={slices.themeSquares} paint="var(--cell-theme)" />
    <EntryBand structure={structure} square={cursor} direction={direction} paint="var(--cell-word)" />
    <Tint squares={squares} paint="var(--cell-area)" />
    <Tint squares={marks.errors} paint="var(--cell-error)" />
    <CursorSquare square={cursor} paint="var(--cell-current)" />
    <BlackSquares pattern={pattern} suggested={slices.suggestedBlocks} />
    <SymmetryPreview slices={slices} tool={tool} stroke={input.stroke} />
    <Rules pattern={pattern} />
    <Bars pattern={pattern} />
    <Circles squares={slices.circled} />
    <Rails entries={slices.lockedEntries} paint="var(--lock)" />
    <Corners claims={claims} glyphs={studioGlyphs} />
    <Letters letters={letters} gray={slices.suggested} />
    <Over letters={tried} under={slices.letters} paint="var(--letter-preview)" />
    <StreamLetters source={searching} paint="var(--letter-preview)" />
    <Outline squares={squares} paint="var(--area-edge)" />
    <Frame pattern={pattern} />
    <Outline squares={marks.wrong} paint="var(--color-danger-border)" />
  </GridHost>
</AccessGrid>
```

Paint order is the list's order. For grounds it is also the precedence: an error covers an
area, which covers the cursor's entry, which covers a theme entry. Changing a precedence is
moving a line.

Three sources come from outside the puzzle: `marks` (errors, warnings and letter counts by square,
which `surveyMarks` makes from a survey; in Review `reviewMarks` makes them from the list of errors
and warnings instead, and the survey's stand aside), `searching` (autofill's letters while it works) and
`losing` (letters the command being pointed at would take out, which fade).

With no Shift key and no drag, Select squares starts an area at the cursor and each tap stretches
it. Shift with a right click leaves the browser's own menu.

`SymmetryPreview` is the Studio's own layer. It subscribes to the host's hover and shows where
a black square and its partners would go. Hover never reaches the board's props, so moving the
mouse repaints that one layer.

### The solve board, when it moves (section 16, last step)

```tsx
<GridHost shape={shape} label={label} tool={solveTool} onIntent={onIntent}>
  <Paper pattern={pattern} />
  <Wash paints={teammateCoats} />
  <EntryBand
    structure={structure}
    cursor={selection}
    paint="var(--cell-word)"
  />
  <Tint squares={xref} paint="var(--cell-xref)" />
  <Tint squares={puzzle.wrong} paint="var(--cell-wrong)" />
  <CursorSquare cursor={selection} paint="var(--cell-current)" />
  <Blocks pattern={pattern} />
  <Rules pattern={pattern} />
  <Circles squares={puzzle.circles} shaded={puzzle.shadedCircles} />
  <Corners claims={solveClaims} glyphs={solveGlyphs} />
  <Letters letters={fills} gray={pencil} narrow={teammateSquares} />
  <Flashes flashes={flashes} onEnd={onFlashEnd} />
  <Frame />
</GridHost>
```

This is today's precedence (black square, current, wrong, cross-reference, word, teammate,
default) read bottom to top. `solveGlyphs` holds the number, the teammate's arrow, the puck,
the photo and the count badge, at the places `DESIGN.md` section 10 already rules.

### The shared layers

| Layer           | Paints                                                 | Reads                             | Nodes              |
| --------------- | ------------------------------------------------------ | --------------------------------- | ------------------ |
| `Paper`         | The ground of every square that is not a void          | pattern                           | 1                  |
| `Blocks`        | Black squares                                          | pattern                           | 1                  |
| `Tint`          | One paint over a set of squares                        | a set, a paint                    | 1                  |
| `Wash`          | A paint per square (a teammate's coat, who wrote what) | square to paint                   | 1 a paint          |
| `EntryBand`     | The cursor's entry                                     | structure, cursor                 | 1                  |
| `CursorSquare`  | The cursor's square                                    | cursor                            | 1                  |
| `Rules`, `Bars` | Hairlines between squares; bars                        | pattern                           | 1 each             |
| `Circles`       | Circles and shaded circles                             | two sets                          | 1 a circle         |
| `Rails`         | A line along each entry given                          | entries, a paint                  | 1                  |
| `Corners`       | Every corner glyph, settled by the rule                | claims, the board's glyph table   | 1 or 2 a glyph     |
| `Letters`       | The letters in the grid, on the type ladder            | letters, which are gray or narrow | 1 a filled square  |
| `Over`          | Letters over empty squares that are not in the grid    | letters, what is under them       | 1 a letter         |
| `StreamLetters` | The same, from a `Source`, written without React       | a source                          | 1 a letter, pooled |
| `Outline`       | The edge of a set of squares                           | a set, a paint                    | 1                  |
| `Frame`         | The 2-unit rule that closes the board                  | shape                             | 1                  |

Every layer is `memo`. A layer's props are its slice, so identity is the change test: a
keystroke replaces `letters` and nothing else, and only `Letters` renders.

## 6. Units, hit testing and where the maths lives

**One unit system.** A square is 36 units on a side. The `viewBox` is `cols * 36` by
`rows * 36`. Every placement is in a square's own units. This is the contract the phones and
the share card already keep.

**One hit test.**

```ts
export const UNIT = 36;
export interface Shape {
  readonly cols: number;
  readonly rows: number;
}
/** Where a pointer landed: the square, and the point inside it in the square's own units. */
export interface Hit {
  readonly square: number;
  readonly col: number;
  readonly row: number;
  readonly u: number;
  readonly v: number;
}
/** The square under a screen point, or null outside the grid. A black square is a square. */
export function squareAt(
  shape: Shape,
  box: Box,
  clientX: number,
  clientY: number,
): Hit | null;
```

`squareAt` reads the element's drawn box, so CSS sizing, zoom and panning are already
accounted for; the grid owns no camera. Whether a black square or a void takes a tap is the
tool's choice, not the hit test's. `u` and `v` let a tool tell a tap near an edge (a bar) from
a tap in the middle. No board keeps a handler per square.

**Zoom.** The board's CSS size is its zoom. The wrapper that fits or pans the board (today's
board fit and `boardFollow`) stays outside the grid. The host reports screen pixels per unit
through its context, kept current by a `ResizeObserver`, so the corner rule can apply its type
floor.

**Where each piece of maths lives.**

| Maths                                                                                     | Home                              | Why                                                                              |
| ----------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------- |
| Numbering, entries, the entry through a square (`numberGrid`)                             | `packages/engine` (new)           | The web, the API's ingest and the Studio's document must agree; phones by vector |
| Movement (`getNextCell`, `tabTarget`, `typingAdvance`, `backspaceTarget`, `spaceTarget`)  | `packages/engine` (exists)        | Already vectored                                                                 |
| Index maths: column and row of a square, the rectangle between two squares (`areaOf`)     | `packages/engine` (new, small)    | Row and column arithmetic sits on 55 lines in 28 files today                     |
| Units, `squareAt`, path builders (`squaresPath`, `outlinePath`, `rulesPath`, `railsPath`) | `apps/web/src/grid`               | Drawing maths; the engine should not know SVG                                    |
| The corner rule and placements                                                            | `apps/web/src/grid`               | One table every web painter reads                                                |
| The pointer state machine                                                                 | `apps/web/src/grid`               | Pure, but about browsers                                                         |
| The type ladder (`rebusFace`)                                                             | `apps/web/src/grid/parts` (moved) | Already shared by four boards                                                    |

`numberGrid` takes the pattern and returns what every user needs:

```ts
// packages/engine. Grid is today's { cols, rows, blocks }.
export interface Pattern extends Grid {
  /** Squares that are not part of the grid. */
  readonly voids?: ReadonlySet<number>;
  /** A bar on a square's right edge (1), its bottom edge (2), or both (3). */
  readonly bars?: ReadonlyMap<number, 1 | 2 | 3>;
}
export interface Entry {
  readonly number: number;
  readonly direction: Direction;
  readonly squares: readonly number[];
}
export interface Structure {
  readonly numbers: ReadonlyMap<number, number>;
  readonly across: readonly Entry[];
  readonly down: readonly Entry[];
  /** The entry through a square on an axis; undefined for a block or a one-square run. */
  entryAt(square: number, direction: Direction): Entry | undefined;
}
export function numberGrid(pattern: Pattern): Structure;
```

An entry is a run of two or more squares. A one-square run has no number and is not an entry.
The engine's Tab cycle counts single squares today; that is harmless in a published grid and
wrong in a half-made one, and it is a navigation vector change of its own, not part of this.

The engine keeps its present names (`cell`, `word`) where they exist. New engine code and the
grid folder use the glossary's (`square`, `entry`, `block`). A rename of the old names is not
proposed.

No new package. The grid folder has one consumer, the web app. If a second appears, the pure
files move to a package unchanged, because they import nothing.

## 7. The corner rule

A 36-unit square has four corners. Each answers one question, the same on every board.

| Corner       | Question                       | What may stand there, highest rank first                                                                       | Size           |
| ------------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------- | -------------- |
| Top left     | Where am I?                    | The number                                                                                                     | 10-unit type   |
| Top right    | What does this square need?    | Error, not finished (in Review), warning, a teammate's arrow, a count (how many letters still fit), a pick dot | A 7-unit glyph |
| Its very tip | Is there a note?               | A 5-unit notch, as a spreadsheet marks a comment                                                               | 5 units        |
| Bottom right | Who is here?                   | A count badge, a photo, a puck                                                                                 | Radius 5 to 7  |
| Bottom left  | What has the maker fixed here? | A lock tick                                                                                                    | A 6-unit tick  |

The rule:

1. **One glyph a corner.** Features hand in claims. Inside a corner the highest rank is drawn
   and the rest are not. A claim that loses is still spoken (section 11) and still shown in its
   panel.
2. **The number is never shared and never moves.** It is exempt from rule 4, as on every
   crossword.
3. **The letter never shrinks for a corner.** It steps aside only for the people corner, as
   `DESIGN.md` section 10 and `REBUS.md` R22 already rule.
4. **Type gives way to shape.** A glyph that is type (a count) is drawn only when its digits
   reach 8 CSS pixels on screen. Below that, a count of three or fewer becomes its warning dot
   and any other count is not drawn. On a 21 by 21 at phone width the squares are 19 pixels and
   counts are not drawn; at the bench's desktop width they are 37 pixels and counts are.
5. **A fact about an entry is drawn on the entry.** A locked entry is a rail along it, not a
   tick in each of its squares. A theme entry is a ground. Only a locked square outside any
   fully locked entry wears the tick.
6. **There is no fifth corner.** A new mark claims one of these with a rank, or it is a ground,
   an edge or a ring.

A suggestion's standing is carried by the letter's ink (the letter, a suggestion in gray, a
word being tried in lighter gray), never by a corner.

**How it is built.** The rule (corners, one a corner, rank, the type floor) is shared. The
glyphs are not: each board passes its own table, so the solving room's table has no lock, note
or count.

```ts
export type Corner = "number" | "signal" | "tip" | "people" | "hand";
export interface GlyphDef {
  readonly corner: Corner;
  /** Higher wins inside a corner. */
  readonly rank: number;
  /** Type size in units, for glyphs that are type. Omitted for shapes. */
  readonly type?: number;
  /** What to draw instead when the type is too small; undefined draws nothing. */
  readonly fallback?: (claim: Claim) => string | undefined;
  draw(x: number, y: number, claim: Claim): ReactNode;
}
export interface Claim {
  readonly square: number;
  readonly kind: string;
  /** Digits or an initial. */
  readonly text?: string;
  /** A token reference, or an identity colour. */
  readonly paint?: string;
}
/** At most one claim a corner a square, in a stable order. `scale` is pixels per unit. */
export function resolveCorners(
  claims: readonly Claim[],
  glyphs: Readonly<Record<string, GlyphDef>>,
  scale: number,
): readonly Claim[];
```

Placements for the glyphs every board shares (number at +2,+10; arrow at +27,+3; puck centred
+30,+30 radius 5; badge centred +29,+29 radius 7) are one exported table, the numbers
`DESIGN.md` section 10 already states. Today they are written out in `CrosswordGrid`,
`StageBoard` and the bloom.

The spike keeps glyphs and rule in one table. Splitting them as above is a change of form, not
of behaviour.

## 8. One pointer model

One pure state machine serves mouse, touch and pen. Events and the clock arrive as data; the
host owns the one timer.

```ts
export interface Wants {
  readonly tap: boolean;
  /** A press that rests 450 ms. "touch" leaves a still mouse button alone. */
  readonly hold: false | "touch" | "any";
  /** Press and move. A mouse drags at once; a finger drags only after it has held. */
  readonly drag: boolean;
  /** The secondary button, and the keyboard's menu key. */
  readonly menu: boolean;
  readonly hover: boolean;
}
export type Gesture =
  | { type: "tap"; hit: Hit; shift: boolean }
  | { type: "armed"; hit: Hit } // a held press that may still become a drag
  | { type: "hold"; hit: Hit }
  | { type: "menu"; hit: Hit; x: number; y: number }
  | { type: "dragStart"; from: Hit }
  | { type: "dragMove"; from: Hit; to: Hit }
  | { type: "dragEnd"; from: Hit; to: Hit }
  | { type: "dragCancel" }
  | { type: "hover"; hit: Hit | null };

export function step(state: State, input: Input, wants: Wants): Step;
```

|                                   | Mouse                             | Touch                                                        | Pen      |
| --------------------------------- | --------------------------------- | ------------------------------------------------------------ | -------- |
| Press, lift inside the slop       | tap                               | tap                                                          | tap      |
| Slop                              | 4 px                              | 8 px                                                         | 6 px     |
| Press and move                    | drag at once, if drags are wanted | the page scrolls; the press is spent                         | as mouse |
| Press rests 450 ms, no drags      | hold, if the board asks for "any" | hold at 450 ms; the lift does nothing more                   | as touch |
| Press rests 450 ms, drags wanted  | no change, even with hold "any"   | armed at 450 ms; then a move drags, or a lift is a hold      | as touch |
| Secondary button, or the menu key | menu                              | none; a long press's own menu event is swallowed             | as touch |
| Move with nothing pressed         | hover                             | none                                                         | hover    |
| A second pointer, or a cancel     | ignored                           | ends the gesture; one armed or dragging reports `dragCancel` | as touch |

**Opting in.** A board states what it wants and nothing else is armed. With no hold there is
no timer. With no drag there is no pointer capture and touch scrolling is left alone. With no
tool there are no listeners.

| Board         | Wants                                | Meaning                                                                         |
| ------------- | ------------------------------------ | ------------------------------------------------------------------------------- |
| TV, share     | no tool                              | A picture                                                                       |
| Solve         | tap, hold "any"                      | Today's behaviour: tap moves or turns; a hold opens a rebus entry (R2)          |
| Endgame stage | tap, hover                           | Tap opens what the preview shows                                                |
| Studio        | tap, hold "touch", drag, menu, hover | Tap places the cursor; drag selects an area; hold and right click open the menu |

In the solving room a hold and a right click already mean something, and neither changes: the
hold still opens a rebus entry and the browser's menu is still suppressed. The room never asks
for `drag` or `menu`, so that code path is never reached there.

**The Studio's tools.** One tool is active at a time; which one is the Studio's state.

- **Select.** Tap places the cursor, or turns it on its own square. Drag selects an area. Hold
  or right click opens the menu for the area, or for the square. The menu and the toolbar offer
  Clear, Remove black squares, Lock and the rest, each one command over the area's squares.
- **Black squares.** Tap adds or removes a black square and its symmetric partners. Drag draws a
  line of them: a drag that starts on a white square adds, and one that starts on a black square
  takes out, as every painting tool does. The line shows as a preview, with its partners, and
  goes in when the pointer lifts, so it is one command and one undo step, and a cancelled drag
  leaves nothing. The preview follows hover before that.

Both of the owner's asks sit here: dragging a box to clear squares is Select's drag followed by
Clear, and removing black squares is a command on an area and the second tool's tap.

Checked: 22 scripted sequences through `step` (tap, hold, scroll, drag, right click, hover,
cancel, a long press's menu event, a second finger, pen) give the table above. A real mouse
drag ran through the React host in Chromium. A plain-script copy of the host and tools was
driven in Chromium by mouse and by emulated touch events: a tap, a hold then a drag (an area
of 12 squares), and a swipe (the page scrolled and nothing was selected). Found while
checking: the spike let a second finger pass unnoticed, so the first finger's lift was still
a tap; the rule above (it ends the gesture) is the fix. Not checked: any real touch screen.

## 9. Keys

**One key map per context.** A key map is an ordered list of bindings. The first binding that
answers wins; a binding that returns null passes the key on. This is how ProseMirror and
CodeMirror order key handling, and it lets Escape keep its topmost-first duty (R3).

```ts
export interface Binding<Ctx, Intent> {
  readonly key: string | ((e: KeyInput) => boolean);
  /** Intents, or null when this binding does not apply now. */
  run(ctx: Ctx, e: KeyInput): readonly Intent[] | null;
}
export type KeyMap<Ctx, Intent> = readonly Binding<Ctx, Intent>[];
export function runKeys<Ctx, Intent>(
  map: KeyMap<Ctx, Intent>,
  ctx: Ctx,
  e: KeyInput,
): readonly Intent[] | null;
```

| Context                | Key map                            | Status                                        |
| ---------------------- | ---------------------------------- | --------------------------------------------- |
| Solve                  | `keyEffect` in `packages/typing`   | Exists, vectored, unchanged                   |
| Rebus entry            | `rebusKeyEffect`, the same package | Exists, unchanged                             |
| Endgame focus square   | `endgame/boardFocus.ts`            | Exists; its own stepping, noted in section 16 |
| Studio grid            | `packages/studio-desk`             | New                                           |
| Studio menu and panels | The component library's own        | Not the grid's                                |

**Movement is shared.** Every cursor move in every map calls the engine's navigation, so no
map can drift from the navigation vectors. The Studio's map adds only what solving has no word
for.

**Black squares can hold the cursor.** Solving's arrows pass over them. In the Studio an arrow
stops on one, a tap lands on one, and `.`, Backspace or Delete there takes it out; otherwise no
key could reach a black square to remove it. The step is still the engine's `getNextCell`, given a
grid whose only stops are voids. On a black square an arrow moves at once, since there is no entry
to turn in, and Tab goes to the next open square.

**Conventions kept for the Studio grid.**

| Key                            | Does                                                                       | Kept from                           |
| ------------------------------ | -------------------------------------------------------------------------- | ----------------------------------- |
| Letters, digits                | Fill the square and advance                                                | Solving                             |
| Arrows, Space, Tab, Shift+Tab  | As in solving, under the same preferences                                  | Solving, via the engine             |
| Home, End                      | Ends of the entry                                                          | Crosshare, react-crossword, Exolve  |
| Backspace, Delete              | Clear the square or the area                                               | Solving; spreadsheets for an area   |
| `.`                            | Add a black square with its partners and step on, or take one out in place | Crosshare, Phil                     |
| `.` on an area                 | Black squares there, or take them out of an area that is all black squares | CrossFire                           |
| Shift+Backspace, Alt+Backspace | Commands: clear and keep crossing entries, clear suggestions (`actions/`)  | Crossword Compiler                  |
| Escape, Insert                 | Start a rebus, after closing anything open                                 | Solving (R3)                        |
| Shift+arrows                   | Grow the area from the cursor                                              | The ARIA grid pattern, spreadsheets |
| Ctrl or Cmd+A                  | Select the whole grid                                                      | The ARIA grid pattern               |
| Ctrl or Cmd+Z, and with Shift  | Undo, redo                                                                 | Everywhere                          |
| Menu key, Shift+F10            | Open the menu at the cursor                                                | Every desktop                       |

Shift+click grows the area. CrossFire uses it to add a black square; spreadsheets use it to grow a
selection. This design uses it to grow the area, so that Shift means one thing on mouse and
keys. The cost is one CrossFire habit.

**Leaving the grid.** Tab moves between entries, as in solving, so it cannot leave the grid. F6
does: the grid passes it on and the Studio's frame moves to the next panel. The grid's description
says so to a screen reader.

**Where keys are heard.** On the board's focusable wrapper, never on `window`. The host does
not own keys, so a board with no keyboard (the TV) pays nothing.

**Text input.** Letters arrive as key events and from Crossy's own phone keys, as in solving.
There is no hidden text field, so no composed input (an IME); values are ASCII, as INV-1
requires. If composed input is ever wanted, the convention is one transparent input laid over
the cursor's square (react-crossword, Exolve), and the host can supply that square's box.

**Clipboard.** `copy`, `cut` and `paste` are heard on the same wrapper and become commands over
the area. With no area, copy takes the cursor's entry. One line of squares is its word; an area is
a line a row, "?" for a blank and "#" for a black square, split by tabs when a square holds a
rebus. A pasted word runs along the cursor's entry and stops at its end; pasted rows go in as a
block. The solving room binds none.

**Outside React.** The Studio's tools, keys, open rebus and half-drawn line live in one `boardInput`
an open puzzle, beside its store. On a phone the letter keys are a panel of their own, and they
type through the same one.

**Asked for an entry.** While a clue is written the grid can be asked for an entry to name in it
(`board/asking.ts`, one an open puzzle, like its input). Until it has one, a press names an entry and
does not move the cursor, the black square tool is out of hand, and a line stands round the grid.
Whoever asks keeps the keyboard and hands on the grid's own keys, so arrows and Tab choose, Enter
names and Escape calls it off, with the caret still in the clue. A square in two entries means the
one that starts there, else the one that runs the way the asker's does, and the other is offered.

## 10. State

| State                                                      | Owner                                                    | How the grid gets it          |
| ---------------------------------------------------------- | -------------------------------------------------------- | ----------------------------- |
| Hover, the press in flight, DOM focus                      | The grid (the host)                                      | Its own                       |
| Cursor, direction, the area, the active tool, a word tried | The board's owner: the solve store, the Studio's session | Layer props                   |
| Squares, letters, marks                                    | The game, or the document                                | Layer props                   |
| Autofill at work, a replay being scrubbed                  | Whoever produces it                                      | A `Source`, read by one layer |

**The grid owns almost nothing.** The cursor and the area are not the grid's, because the clue
list, the Fill panel, the menu and every command read them too.

**Updates are replaced slices.** A change builds the next value and shares every field it did
not touch. A layer's props are one slice, so a `memo` comparison by identity is the whole
change test. No layer diffs squares to learn what changed.

**High-frequency updates skip the board.** A stream layer renders an empty group once, then
subscribes to its `Source` and writes only the text nodes whose letter changed, from a pool.
Hover works the same way: the host keeps it in a small store that a layer may subscribe to.
Neither ever re-renders the board or the app around it.

In the bench the stream and the same letters passed as a React prop cost the same within noise
(6.6 against 7.0 ms on the slow phone profile). The stream is kept for a different reason: the
bench's React tree is only the grid, while in the app sixty updates a second through the
Studio's store would also wake every panel that reads it.

**Autofill's animation is a canvas over the board** (`apps/web/src/studio/motion`). Letters that
only swap are the stream layer's work. In the animation every square may fade, every letter cool
and the theme entries travel at once, so nearly the whole grid is damage on every frame, and there
one canvas costs less than hundreds of nodes. It lies over the SVG in the grid's own units
(`StudioBoard`'s `over`), is there only while something moves, takes no press, and is hidden from a
screen reader. When it is done the same letters are in the document and it fades from over them.
The board does not render while it plays. On a 21 by 21 with the processor slowed four times it
holds 57 to 60 frames a second in headless Chromium.

Squares that were there before stand still throughout. A black square that the search tries is drawn as
the board draws a suggested one (`board/BlackSquares.tsx`), and so are its letters once they are in, so
little changes when the drawing fades. A replay does the same, but a word being looked at is in ink. The
list of puzzles, copied text and a published puzzle leave the standing out: they say what is in the grid,
not whose it is.

It draws only what is in the filler's trace. While a search runs it shows arrangements the search
has been through, one at a time, and says how many there were; when it ends, the black squares that
lasted, in the order they went in, and every step of the fill, quickly where a word was taken out
and slowly where a letter stayed.

**A replay is a run that can be stood at** (`motion/replay`). `TraceHistory` and `BuildHistory` in
`packages/fill` keep a state every 128 steps, so any step is a short walk from one, forward or back.
Each step has a picture, worked out from the state before it and after it, and the canvas eases from
one picture to the next. A colour means one thing: amber is the entry in hand, teal is how few words
are left, red is where none are. While it plays there is one sentence beside the grid. Held, there is
also why: over the panels at the right, with the words so far over those at the left, and under the
controls on a phone. The panels stay mounted under it and come back as they were. The grid is at one
place and one size throughout: the controls stand in the room that is always kept under the grid, and
beside the grid where there is none. With less motion asked for, a replay starts held and goes in
steps.

## 11. Access

**A grid that is read** (the TV, the share card, the stage at rest) is a picture:
`role="img"` with a name in words, as today. The stage's keyboard focus square stays.

**A grid that is edited** (solve, the Studio) adds three things.

1. **A real grid for a screen reader.** `AccessGrid` wraps the picture. It is the `role="grid"`
   itself, the one tab stop, and the element that keeps DOM focus, since
   `aria-activedescendant` must name something the focused element owns. Over the picture it
   lays rows of `gridcell`s, one a square, each named in words. The picture is hidden from the
   screen reader. A row re-renders only when one of its names changes.
2. **Names in words.** A square's name is its number, its letter or "blank", then each
   feature's words in rank order: "14, A, suggested", "blank, 2 letters fit, has a note",
   "black square". Every mark that has a colour or a glyph has words here, and a claim that lost
   its corner is still spoken. The words come from the copy catalog and are the board's to
   supply; the grid supplies the structure.
3. **A live region.** One polite region per board. Entering a new entry announces the entry
   first, as the iOS contract does: "14 Across, 5 letters, ?A??E", then its clue. In the Studio,
   errors and warnings that arrive are announced once, not per square.

Keyboard: every action a pointer can do has a key (section 9), including the menu and the
area. Focus is visible as the gold frame, as today.

Contrast: every new paint is a token in `apps/web/TOKENS.md` and joins the existing contrast
tests. Colour is never the only signal: an error has a cross, what is not finished a ring, a warning
a dot, a lock a rail.

Measured: mounting the access grid adds no cost that the bench can see (6.0 against 6.4 ms a
keystroke on the slow phone profile; 923 nodes against 460). Not verified: any screen reader.
None of the four open crossword players read for this work exposes a grid to one, so there is
no convention to copy, and whether row and column announcements help or get in the way needs a
person listening.

## 12. Paint

- **Tokens.** A layer takes a paint, and the board passes `var(--token)`. No layer names a
  theme. The one paint that is data is an identity colour (a teammate).
- **Dark and the other themes.** Tokens change; nothing in the grid does. Canvas boards (the
  titles) read tokens at mount and on a theme change, as they do today.
- **The Studio's own tokens:** `cell-area`, `cell-theme`, `cell-shaded`, `cell-error`,
  `letter-preview`, `lock`, `note`, `error-ink`, `warning`, `warning-ink`, `area-edge`.
  `letter-pencil` serves a suggestion's gray.
- **Autofill's own:** `autofill-light` on an entry just filled, an apricot that is neither the
  cursor's yellow nor an error's pink in any look, and `autofill-heat` and `autofill-ring` for the
  heat map. `studio/motion/motionPaint.test.ts` holds them apart.
- **Reduced motion.** The board leaves the stream layer out and nothing is drawn over it. Autofill
  at work then shows its progress in words, its letters when it ends and they are in the puzzle,
  and what it did as a list of steps in place of a replay.
- **Print and export.** The board is an SVG, so it prints. A print or export board is a fourth
  kind of board: the same pure paths and placements with literal paints in place of tokens,
  rendered to a string. It is not built here; nothing in the design blocks it.
- **Analytics.** The host carries `ph-no-capture`, as the solve board does, because letters on
  any board converge on a solution.

## 13. Files and boundary rules

```
packages/engine/src/
  structure.ts          numberGrid, Pattern, Entry, Structure, areaOf      (new)
  navigation.ts         movement                                           (exists)

apps/web/src/grid/
  units.ts              UNIT, Shape, Hit, squareAt, scaleOf, xOf, yOf      pure
  paths.ts              squaresPath, outlinePath, rulesPath, barsPath,
                        railsPath, runRect                                 pure
  corners.ts            Corner, Claim, GlyphDef, resolveCorners, PLACE     pure (types only from React)
  gestures.ts           Wants, Gesture, step                               pure
  keys.ts               Binding, KeyMap, runKeys                           pure
  source.ts             Source, createSource, useSource
  dom.ts                letterPool                                         DOM, no React
  GridHost.tsx          the svg, the context, the pointer pipeline
  AccessGrid.tsx
  layers/               Paper, Blocks, Tint, Wash, EntryBand, CursorSquare, Rules, Bars,
                        Circles, Rails, Corners, Letters, Over, StreamLetters, Outline, Frame
  parts/                rebusFace, SquareValue, ShadedCircle               (moved from ui/)
                        handPath, HandLetter                               a letter written by hand
  hands.tsx             HandsProvider, useHands                            a room's handwritten letters

apps/web/src/ui/CrosswordGrid.tsx          the solve board                 (stays)
apps/web/src/endgame/StageBoard.tsx        the stage board                 (stays)
apps/web/src/studio/board/                 StudioBoard, its layers, glyphs, claims, names, tools, keys
```

Rules to add to `.dependency-cruiser.cjs`:

```js
{ name: "grid-maths-is-pure", severity: "error",
  comment: "The grid's maths runs anywhere: no DOM library, no React runtime, no app code.",
  from: { path: "^apps/web/src/grid/(units|paths|corners|gestures|keys)\\.ts$" },
  to: { pathNot: "^(apps/web/src/grid/(units|paths|corners|gestures|keys)\\.ts$|packages/engine/src/|@crossy/engine$)",
        dependencyTypesNot: ["type-only"] } },
{ name: "grid-knows-no-board", severity: "error",
  comment: "Shared grid pieces know no screen: nothing from the solve room, the endgame, party mode, the Studio or a store.",
  from: { path: "^apps/web/src/grid/" },
  to: { path: "^apps/web/src/", pathNot: "^apps/web/src/grid/" } },
{ name: "grid-never-reads-the-document", severity: "error",
  comment: "The grid receives views and sends intents. It cannot reach the Studio's document, formats or filler.",
  from: { path: "^apps/web/src/grid/" },
  to: { path: "^(packages/(studio|studio-formats|fill)/|@crossy/(studio|studio-formats|fill)(/|$))" } },
```

With the document proposal's `studio-is-a-leaf`, they say: boards may
import the grid; the grid imports the engine and nothing else of ours; nothing a solver's
screen is built from can reach the Studio.

## 14. The seam with the document

The document proposal (`design/studio/ARCHITECTURE.md`, proposed on its own branch; its
section 11) gives the grid read-only
views and takes named commands. This design agrees with that, and with these: derived views
are memoised; entries are never stored; one `numberGrid` in the engine; the cursor, the area,
hover and autofill's animation never enter the document; a dragged box is one command and one
undo step.

It asked for five changes, which the document proposal has since taken up. They are kept here
with their reasons.

**1. The grid never touches the document, even through commands.** The proposal says the grid
writes only through named commands. Here the grid package emits gestures and nothing else. The
Studio's tool turns them into intents, and the Studio's board maps intents to the session or
to commands. That is what lets the same host serve the solving room, and it is enforced by the
`grid-never-reads-the-document` rule.

```ts
// apps/web/src/studio/board: what the Studio's tools and keys emit.
type StudioIntent =
  // The session's: never saved, never undone.
  | { type: "placeCursor"; square: number } // on the cursor's own square: turn
  | { type: "move"; to: number; direction?: Direction }
  | { type: "selectArea"; anchor: number; focus: number }
  | { type: "beginArea" | "clearArea" | "stopTrying" }
  | { type: "draw"; stroke: Stroke | null } // black squares, before the pointer lifts
  | { type: "rebus"; entry: RebusEntry | null; refused?: boolean }
  | {
      type: "openMenu";
      squares: readonly number[];
      at: { x: number; y: number } | null;
      about?: "number"; // the pointer was on a clue number
      touch?: true;
    }
  // The document's: one command, one undo step (ARCHITECTURE.md 4.1).
  | { type: "run"; command: GridCommand }
  | { type: "undo" | "redo" };
```

**2. Slices by concern, not one record per square.** The proposal's `GridView` is an array of
`SquareView`, each holding a square's kind, letter, standing, marks, number and entries. With
that shape a keystroke replaces one record and the array, and no layer can tell by identity
whether its own slice changed, so every layer walks every square on every edit. The grid needs
the same facts turned the other way:

```ts
// What the Studio's board needs from the document side. Read-only. Each field keeps its
// identity until its own content changes.
interface GridSlices {
  readonly shape: Shape;
  /** Replaced only when a block, void or bar changes. */
  readonly pattern: Pattern;
  /** Replaced only with the pattern. */
  readonly structure: Structure;
  readonly letters: ReadonlyMap<number, string>;
  readonly suggested: ReadonlySet<number>;
  readonly suggestedBlocks: ReadonlySet<number>; // black squares to draw gray
  readonly given: ReadonlySet<number>;
  readonly circled: ReadonlySet<number>;
  readonly shaded: ReadonlySet<number>;
  readonly notes: ReadonlySet<number>;
  /** Entries whose every square is locked, and locked squares in none of them. */
  readonly lockedEntries: readonly Entry[];
  readonly loneLocks: ReadonlySet<number>;
  readonly themeSquares: ReadonlySet<number>;
  /** Where a black square here would also go, under the puzzle's symmetry. */
  partnersOf(square: number): readonly number[];
}
```

Either the document's `derive` returns these, since each command knows which it touched, or a
selector in `apps/web/src/studio/board` builds them from `GridView` and keeps each one's
identity when its content is equal. The first is cheaper and cannot go stale. `EntryView`
(clue, pattern, offers) is for panels; the grid needs only `Entry`.

**3. The cursor and the area belong to the Studio's session, not the grid.** The proposal
lists selection, the cursor, hover, a dragged box, a word being tried and the search animation
as "the grid's own state". Only hover, the press in flight and focus are the grid's. The cursor
and the area are read by the clue list, the Fill panel, the menu and every command, so they
live in a session store beside the document. A word being tried and autofill's letters come
from the Fill panel and the fill worker; the grid shows them and does not hold them. Both
proposals agree none of this is saved or undone.

**4. Partners, plural.** `symmetricPartner: number | null` fits half-turn symmetry only. The
proposal's own `quarterTurn` gives a black square three partners. `partnersOf` returns a list.

**5. A shade is a name, not a colour.** `shade: string | null` should name a shade that maps
to a token, so a shaded square follows the theme and dark mode.

Three smaller needs.

- Voids and bars are in the document proposal, so they are in `Pattern`, `Paper`, `Rules` and
  `Bars` here. The spike drew neither.
- Locks are stored per square there. Rule 5 of section 7 says how a per-square lock is drawn.
- A note there belongs to an answer, not to a square. This grid was asked to show per-square
  notes. It can draw either: an answer's note as the notch on its entry's first square today, or
  a square's own note if the document gains that field. `notes` above is whichever set the
  document can give.

## 15. Measurements

**Method.** A spike outside the repo built the three designs, and two more ways of painting
design B, all drawing the same grid from the same immutable view, and ran each through scripted changes in headless Chromium 161 on a Linux
desktop (i9-13900K).

- **Fixture.** A 21 by 21 with every mark on: letters in 72% of open squares, 30% of those
  suggested, six rebus squares, 12 circles, 10 shaded squares, four theme entries, seven locked
  entries, three errors, six warnings, eight notes, a count in every empty square, three
  teammates and a word being tried.
- **Profiles.** Desktop: 1280 by 800, no slowing. Phone: 412 by 915 at 2.625 pixels a pixel,
  with the CPU slowed 4 and 6 times through the DevTools protocol.
- **A step.** Inside one animation frame the variant is given the next view. `script` is its
  own work, to committed nodes or painted pixels (React commits inside `flushSync`). `render`
  runs from there to the first task after the frame: style, layout and paint. The table gives
  their sum, median then 95th percentile, in milliseconds, over 150 steps after 15 warm-up
  steps. "Late" is the share of frames that arrived more than 25 ms after the one before.
- **Scenarios.** Keystroke: a letter lands and the cursor steps. Cursor: the cursor steps, and
  turns every tenth time. Drag: an area follows a corner sweeping the grid. Counts: 40 squares
  get a new count. Search: 60 empty squares change letter every frame.
- **Variants.** `today`: `CrosswordGrid` as it stood before the rebus and shaded-circle fixes,
  copied unchanged. It has no place for locks, notes, counts, an area or a word being tried, so
  it draws fewer marks and the comparison flatters it. `parts`: design A. `layers`: design B.
  `layers + access`: B with the screen reader grid. `direct`: B's layers written to the DOM
  without React. `canvas`: design C repainting only changed squares. `canvas, all`: C
  repainting everything.

**21 by 21, phone profile slowed 6 times.** Median / 95th percentile, ms.

| Variant         | Nodes | Keystroke             | Cursor                | Drag                   | Counts                | Search                 |
| --------------- | ----- | --------------------- | --------------------- | ---------------------- | --------------------- | ---------------------- |
| today           | 1,556 | 13.7 / 15.5 (2% late) | 13.0 / 15.5 (3% late) | cannot                 | cannot                | 15.6 / 17.0 (9% late)  |
| parts           | 1,326 | 8.1 / 10.2            | 6.6 / 7.6             | 8.1 / 9.1              | 10.5 / 11.8           | 11.7 / 13.5 (1% late)  |
| **layers**      | 460   | 6.4 / 10.2            | 3.8 / 5.1             | 4.3 / 5.2              | 5.6 / 6.7             | 6.6 / 12.9 (1% late)   |
| layers + access | 923   | 6.0 / 7.9             | 4.5 / 5.7             | 4.6 / 7.7              | 6.5 / 8.6             | 6.8 / 8.2              |
| direct          | 460   | 4.7 / 5.9             | 3.4 / 4.4             | 3.6 / 5.1              | 11.8 / 13.7 (3% late) | 6.3 / 7.3              |
| canvas          | 2     | 6.4 / 10.0            | 6.3 / 7.2             | 10.5 / 13.7 (1% late)  | 15.3 / 16.2 (8% late) | 7.7 / 8.5              |
| canvas, all     | 2     | 15.0 / 15.7 (6% late) | 14.6 / 15.3 (3% late) | 17.5 / 18.4 (53% late) | not run               | 15.4 / 16.1 (14% late) |

**21 by 21, desktop.** Every variant is under 4 ms at the median; `today` is 3.0 ms a
keystroke and `layers` 1.4. On the phone profile slowed 4 times, `layers` is 2.7 to 4.4 ms and
`today` 7.5 to 10.8.

**A real drag.** The mouse goes down on one square and sweeps to the far corner. From the
pointer event through the hit test, the state machine, the tool and the intent to committed
nodes: 0.8 ms at the median and 1.3 at the 95th percentile on the slow phone profile, over 32
intents.

**50 by 50, phone profile slowed 6 times.** A shorter run (60 steps) on the 21 by 21's pattern
tiled to 2,500 squares, which are 8 pixels wide at this width, so counts are below the type
floor and are not drawn.

| Variant         | Nodes | Keystroke              | Cursor                 | Drag                   | Counts                 | Search                 |
| --------------- | ----- | ---------------------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- |
| today           | 8,614 | 49.3 / 58.5 (all late) | 42.5 / 48.3 (all late) | cannot                 | cannot                 | 61.5 / 67.4 (all late) |
| parts           | 7,252 | 19.6 / 27.1 (32% late) | 17.2 / 22.9 (27% late) | 24.4 / 32.1 (52% late) | 37.1 / 43.2 (98% late) | 34.2 / 42.3 (92% late) |
| **layers**      | 2,268 | 13.7 / 14.8            | 10.0 / 10.8            | 10.6 / 13.9            | 15.4 / 18.7 (14% late) | 16.0 / 20.3 (7% late)  |
| layers + access | 4,819 | 11.1 / 13.0            | 8.4 / 9.5              | 9.7 / 12.1             | 12.7 / 14.8            | 12.7 / 18.7            |
| direct          | 2,268 | 9.8 / 14.1             | 7.7 / 9.1              | 8.9 / 11.2             | 36.9 / 57.3 (all late) | 12.7 / 13.8            |
| canvas          | 2     | 3.5 / 4.5              | 3.5 / 4.6              | 17.9 / 33.8 (41% late) | 34.1 / 35.9 (95% late) | 4.7 / 5.8              |

On the desktop at 50 by 50, `layers` is 1.5 to 2.6 ms and `today` 6.8 to 9.5.

**What the numbers say.**

1. **Layers cost about half of today's grid at 21 by 21 and a quarter at 50 by 50**, while
   drawing more. The gain is mostly fewer nodes: one path for a wash or for all the hairlines,
   where today each square carries its own rect and stroke.
2. **React is not the cost.** `direct` beats `layers` by 0.3 to 1.7 ms at 21 by 21 and by 1.7
   to 3.9 ms at 50 by 50. That does not pay for leaving React. Where `direct` is slower (counts), it is because its corner layer
   rebuilds every glyph, while React's keyed lists write only the ones that changed.
3. **Canvas does not win where the Studio is busiest.** Repainting changed squares is fastest
   for a keystroke on a large grid and slowest for a drag and for count updates, where many
   squares change at once. Repainting everything misses half its frames on a drag.
4. **Parts cost grows with the grid.** At 50 by 50 it misses a quarter to nearly all of its
   frames.
5. **The screen reader grid is free** at this resolution of measurement.
6. **50 by 50 on a slow phone has no headroom** in layers: 10 to 16 ms against a 16.7 ms
   frame. The remaining cost is the browser painting about 2,300 nodes. If large grids on
   phones matter, the escape is to paint the layers that rarely change (paper, black squares,
   hairlines, numbers) to a canvas under the SVG. A layer is the unit of painting, so that
   changes two layers and no board.

**Limits of the method.**

- A slowed desktop is not a phone. The slowing applies to the page's main thread; raster and
  compositing ran at full speed and off that thread, so they are not in `script` or `render`.
  Only "late" would show them. Headless Chromium rasters in software.
- Chromium only. Safari and Firefox were not run.
- The React tree in the bench is the grid alone. In the app a change also passes through a
  store and whatever else reads it.
- The 50 by 50 run is shorter, covers two profiles and uses a tiled pattern.

## 16. Migration, board by board

The live solving room is changed only by swaps that give identical output, until the last
step, which is optional.

| Step | What moves                                                                                                                   | Risk to solving                                                             |
| ---- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1    | `numberGrid` lands in the engine with vectors. `computeLayout` calls it; the API's ingest follows with the service work      | None to drawing. The puzzle digest must not move; a test holds it           |
| 2    | The pure grid maths lands. The ten copies of `36`, the stage's `cellAt` and the overlays' cell-to-box maths call it          | Output identical; a serialised-SVG test of `CrosswordGrid` before and after |
| 3    | The corner rule and placements land. `CrosswordGrid`, the stage and the bloom read the places of the marks they draw from it | Output identical, same test                                                 |
| 4    | The pointer model and the host land, with no board using them                                                                | None                                                                        |
| 5    | The Studio's board is built on host and layers, behind the `studio` flag                                                     | None: nothing a solver loads imports it                                     |
| 6    | The stage adopts `letterPool` and `paintValue`; its replay becomes a stream layer                                            | None to the room. The stage has no direct tests today; add them first       |
| 7    | The bloom and the TV's lifted word adopt `Frame` and the number glyph                                                        | None to the room                                                            |
| 8    | Optional: the solve board becomes a list of layers                                                                           | The only step that restructures it. Gated as below                          |

Boards that do not move: the titles (canvas clay; they share the pure tables and the type
ladder only), a shared picture's board (the server's, a glaze with no lines of its own), the thumbnails
and the teaching diagrams.

**The gate on step 8.** All of: the Studio's board has run on the same layers for a release;
a recorded set of solve-room screenshots (light and dark, 15 by 15 and 21 by 21, a rebus,
teammates, a flare, a vote, a conflict flash) matches, or each difference is reviewed; the six
`CrosswordGrid` test files pass, with clicks made at points instead of on nodes; the owner
says yes. The reason to do it is the 13.7 to 6.4 ms keystroke on the slow phone profile and one
less way of drawing. If the owner prefers no risk at all, solving stays as it is and still
shares the maths and the parts.

One drift to settle on the way: at the end of a row, solving's arrow runs on to the next row
(pinned by a vector) and the endgame's focus square stops. If that is deliberate it stays its
own small function; if not, the stage calls the engine.

## 17. The first five pull requests

Each is small, has its test written first, and leaves solving unchanged.

1. **One numbering, pinned by vectors.** A `vectors/v1/numbering/` family first: a plain 5 by
   5, a non-square grid, an unchecked square, a one-square run (no number), a two-square run
   (numbered), all black, none black. Then `numberGrid` and `areaOf` in `packages/engine`;
   `computeLayout` becomes a caller. The API's ingest keeps its own copy until the service work
   starts; then it calls `numberGrid` too, and the digest test must not move. The engine runs the
   vectors; the phones check their shape and skip execution, since neither works out a number.
2. **The grid's units and paths.** `apps/web/src/grid/units.ts` and `paths.ts` with unit
   tests (`squareAt` at every edge and outside; `outlinePath` of an L-shaped set), and the
   `grid-maths-is-pure` and `grid-knows-no-board` rules. The copies of `36` and the stage's
   `cellAt` call them. A test serialises `CrosswordGrid` for fixture boards and holds the output
   byte for byte.
3. **The corner rule.** `corners.ts` with `resolveCorners`, the type floor and the shared
   placements, tested against the numbers in `DESIGN.md` section 10; `CornerGlyph`. The solve
   board, the stage and the bloom read placements from it. Output identical. `rebusFace`,
   `SquareValue` and `ShadedCircle` move to `grid/parts` in a rename-only commit.
4. **The pointer model and the host.** `gestures.ts` with a table-driven test of every row in
   section 8, including a second finger and a long press's menu event; `GridHost` with a test
   that a host with no tool adds no listeners and that each `Wants` arms only its own. No board
   uses it yet.
5. **The Studio's board, read and move.** Behind the flag: `StudioBoard` on a fixture
   document with `Paper`, `Blocks`, `Rules`, `EntryBand`, `CursorSquare`, `Corners`, `Letters`
   and `Frame`; the Select tool's tap; the arrow keys through the engine; `AccessGrid`. The
   `studio-is-a-leaf` rule.

After these, one pull request a feature, each one or two layers and a tool case: black squares
with partners, the area and its commands, locks and theme entries, counts and warnings, a word
being tried, autofill's stream, the menu.

## 18. Vectors, so the three clients stay equal

Phones share no code with this. A rule deserves a vector when a difference would be seen by a
solver or a maker and the rule is data in, data out.

| Rule                                                                             | Vector                           | When                                       |
| -------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------ |
| Numbering and entries from a pattern                                             | `vectors/v1/numbering/`          | Now (pull request 1)                       |
| Movement                                                                         | `vectors/v1/navigation/`         | Exists                                     |
| The type ladder: a value and a width to lines and a size (`REBUS.md` R20 to R24) | `vectors/v1/rebus-face/`         | Soon: three web boards had drifted from it |
| The corner rule: claims and a scale to the glyphs drawn                          | `vectors/v1/corners/`            | When a phone draws a Studio mark           |
| The pointer model: a sequence of inputs to gestures                              | `vectors/v1/gestures/`           | When a phone edits a grid                  |
| The area between two squares; symmetric partners                                 | With the Studio's document rules | When a phone edits a grid                  |

Not vectors: path strings and layer order, which are how the web draws, and anything pinned
better by a picture.

## 19. Prior art, and what was taken

Read at first hand on 2026-12-21.

| Source                  | What it does                                                                                                         | Taken                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| tldraw                  | One active tool; every input event is routed through it; overlays drawn in order on their own canvas                 | One tool at a time; a tool is the only thing that gives a gesture meaning         |
| Excalidraw              | A static canvas and an interactive one; remote cursors animate without a React render                                | Slow content apart from fast content; streams outside React                       |
| CodeMirror 6            | `layer()` draws markers above or below the text and touches the DOM only where markers differ; keymaps by precedence | The stream layer; ordered key maps                                                |
| ProseMirror             | Handlers run in order until one returns true; a command without dispatch is a dry run                                | First binding that answers wins                                                   |
| Glide Data Grid         | Canvas cells with a damage set; a hidden table for screen readers                                                    | The access grid beside the picture. Canvas cells were measured here and not taken |
| AG Grid                 | DOM cells, changed cells only                                                                                        | Change by identity                                                                |
| React Aria              | Focus and selection live in state, not the DOM; a mouse selects on press, a finger on lift; long press at 500 ms     | Touch acts on lift; the hold. Crossy's 450 ms stays (R2)                          |
| Radix                   | Roving focus over a flat list; no two-dimensional grid                                                               | Nothing; the grid needs its own                                                   |
| The ARIA grid pattern   | One tab stop; arrows; Shift+arrows extend; Ctrl+A                                                                    | Roles, the tab stop, the selection keys                                           |
| Crosshare               | One grid component for solving and building, widened by props (`selection`, `allowBlockEditing`, `symmetry`)         | The keys. The shared component is the shape this design avoids                    |
| react-crossword, Exolve | SVG; one hidden input over the active square                                                                         | Where composed input would go                                                     |
| Phil                    | A table; `.` for a black square                                                                                      | The key                                                                           |

Not found: any public account of how a large crossword site exposes its grid to a screen
reader.

## 20. Not verified, and open

Not verified:

- Any real phone, and any real touch screen. Touch was run as inputs to the pure state machine
  and as emulated touch events in Chromium.
- Safari and Firefox.
- A screen reader on the access grid.
- Typing in a barred grid. Voids and bars are drawn, but the engine's movement does not know
  bars, so a word typed up to one runs on through it.
- The spike type-checks under `strict`, but has no unit tests of its own beyond the scripted
  pointer sequences.
- `today` in the bench predates the rebus and shaded-circle fixes.

Open, for the owner:

1. **Should the solve board ever move to layers (step 8)?** It halves the cost of a keystroke
   on a slow phone and removes a second way of drawing. It is the only step that restructures
   the file people solve on.
2. **Shift+click: grow the area, or add a black square?** Built as the first.
3. **Does a 50 by 50 need to be comfortable on a phone?** If so, the canvas under-layer in
   section 15 is worth building early; if not, it can wait for a complaint.
4. **Where does a lock show when only some of an entry is locked?** Section 7 draws a rail for
   a fully locked entry and a tick for a lone locked square.

## 21. Where this document should live

These pieces serve every board, not the Studio alone. When the first pull request lands this
file should move to `apps/web/GRID.md`, beside `TOKENS.md`. The corner rule belongs in
`DESIGN.md` section 10, which already holds half of it, once a phone draws a Studio mark.
