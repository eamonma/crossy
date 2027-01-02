---
status: descriptive

# The web client's design tokens. scripts/ds-theme.ts turns this block into
# src/tokens.generated.css; nothing else defines a token.
#
# A value is one string for both themes, or [light, dark]. A bare name such as sand-3,
# text-muted or radius-3 refers to another token and is written as its var().

color:
  # Primitives: one neutral (Sand), one accent (Gold), and functional hues trimmed to
  # the steps in use, each pinned to one job. Emitted as --color-<hue>-<step>.
  primitives:
    # Sand is warm by day. By night it is Moonlight (owner, 2026-12-15): one cool blue-black
    # family, so the gold lamp is the only warm thing in the room. Steps 1, 2, 7, 11 and 12
    # are the Moonlight room's ground, panel, lattice, number and ink; the rest hold the
    # contrast each step had against the old warm ground, in the cool hue.
    sand:
      1: ["#fdfdfc", "#0e1017"]
      2: ["#f9f9f8", "#14171e"]
      3: ["#f1f0ef", "#1d222a"]
      4: ["#e9e8e6", "#252a32"]
      6: ["#dad9d6", "#353a43"]
      7: ["#cfceca", "#474d59"]
      8: ["#bcbbb5", "#5b606a"]
      9: ["#8d8d86", "#686d77"]
      10: ["#82827c", "#757b85"]
      11: ["#63635e", "#9fa6b3"]
      12: ["#21201c", "#e8ebf1"]
      25: ["#ffffff", sand-2] # card and panel face
      a5: "#0000001f"
      a6: "#00000026"
      a8: "#00000045"
    gold:
      2: ["#faf9f2", "#1a1915"]
      3: ["#f2f0e7", "#24231d"]
      4: ["#eae6db", "#2b2a21"]
      5: ["#e1dccf", "#333026"]
      6: ["#d8d0bf", "#3d3a2d"]
      7: ["#cbc0a8", "#4a4636"]
      8: ["#b9a88d", "#5c5741"]
      9: "#978365"
      10: ["#8c7a5e", "#a89873"]
      11: ["#71624b", "#cbb990"]
      12: ["#3b352b", "#e8e2d4"]
      25: ["#fbfaf4", gold-2] # feature panel face
      deep: "#86745a" # primary fill
      deeper: "#76664f" # primary fill, hover
    yellow:
      4: ["#fff394", "#825d0d"] # active cell; dark is the gold lamp
    blue:
      3: ["#e6f4fe", "#0f1b2d"] # active word
      9: "#0090ff"
    # The clue rail's rows and the board's cross-reference. Dark speaks the board's language:
    # your clue is the gold lamp, the crossing clue and a cross-reference the cool xref step
    # (muted numbers 4.6:1 on it).
    amber:
      3: ["#fff7c2", "#313b4a"]
      5: ["#fbe577", yellow-4] # your clue in the rail
    indigo:
      9: "#3e63dd"
      11: ["#3a5bc7", "#9eb1ff"]
      12: ["#1f2d5c", "#d6e1ff"] # teammate cursor
    green:
      3: ["#e6f6eb", "#113123"]
      9: "#30a46c"
      11: ["#0a764c", "#3dd68c"] # done; light deepened to clear 4.5:1 on fill-gold-strong
    red:
      3: ["#feebec", "#3b1219"]
      4: ["#ffdbdc", "#67333a"] # check coat; dark is a wine step off the slate square
      # Destructive: the label, border and tint of a destructive control. It draws its own
      # tint (10/20% light, 20/30% dark), so it sits deeper than red-11 in light and paler in
      # dark to clear 4.5:1 on that tint at rest and on hover (src/tokenContrast.test.ts).
      9: ["#aa0021", "#ffb9b4"]
      11: ["#ce2c31", "#ff9592"] # wrong
    # Slop's own (src/slop/slop.css), and nothing outside Slop: the gallery's red wall and the cream
    # that stands on it, the paper a person writes on, and the blues its mascot is drawn in. By night
    # the wall and the blues go down with the lights. No palette re-points one. src/slop/wall.test.ts
    # holds the floors.
    slop:
      wall: ["#6d0f2c", "#36081a"]
      wall-deep: ["#560a21", "#260411"]
      cream: "#fff4e2"
      paper: ["#fffaf0", sand-2]
      body: ["#6db1e1", "#3b7197"] # the mascot's square
      limb: ["#8fc6ec", "#4d86ab"]
      load: ["#b4d9f2", "#5f97ba"] # what the mascot carries
      line: ["#12405f", "#e9f5fd"] # the outline round the mascot
      eye: "#ffffff"
      pupil: "#12405f"

  # Roles: what components ask for. Emitted as --color-<role>, so bg-panel, text-text-muted
  # and border-border exist as utilities. Each one points at a primitive.
  roles:
    background: [sand-2, sand-1]
    panel: [sand-25, sand-2]
    panel-feature: [gold-25, gold-2]
    fill-quiet: sand-3
    fill-gold: gold-3
    fill-gold-strong: gold-4
    # An invitation that waits for an answer: warm by day, and by night a step out of the dark,
    # with the crew's table lit on it (src/crews/crews.css).
    fill-waiting: [gold-4, sand-4]
    solid: gold-deep
    solid-hover: gold-deeper
    text: sand-12
    text-muted: sand-11
    text-subtle: sand-10
    text-accent: gold-11
    danger-text: red-11
    success-text: green-11
    border: sand-6
    border-strong: [sand-10, sand-9] # 3:1 on every control surface
    border-dashed: sand-8
    danger-border: red-9
    # The line of what is in hand: the square an entry is open on, the guide a drag has caught. Dark takes
    # gold-10, not gold-9: gold-9 is the brand gold used raw (vote chips, the momentum ribbon), and a role
    # on it in both themes would claim it.
    border-active: [gold-9, gold-10]
    focus-ring: gold-11 # 3:1 on everything a control stands on, chosen fills included

type:
  family:
    display: '"harfang-pro", "Newsreader", Georgia, "Times New Roman", serif'
    sans: '"Schibsted Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif'
    mono: '"Geist Mono", ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace'
  weight:
    regular: 400
    medium: 500 # the workhorse: nav, labels, hero
    semibold: 600
    bold: 700
  # [size, line-height, letter-spacing]. Seven sizes named by job, emitted as --text-<role>,
  # so text-caption and the rest exist as utilities. masthead is fluid: 36px up to a 900px
  # window, 44px from 1100px up. display is fluid: 38px up to a 591px window, 60px from 1091px up.
  scale:
    caption: [0.75rem, 1rem, 0.0025em]
    ui: [0.875rem, 1.25rem, 0em]
    body: [1rem, 1.625rem, 0em]
    lead: [1.25rem, 1.875rem, -0.005em]
    title: [1.75rem, 2.25rem, -0.0075em]
    masthead: ["clamp(2.25rem, 4vw, 2.75rem)", 1.04, -0.022em]
    display: ["clamp(2.375rem, 4.4vw + 0.75rem, 3.75rem)", 0.98, -0.025em]
  tracking:
    caps: 0.06em # ACROSS / DOWN micro-labels

# Radix 9-step, non-linear past step 4. Replaces Tailwind's linear scale on purpose:
# p-5 and gap-5 mean 24px here, not the stock 20px.
spacing:
  1: 4px
  2: 8px
  3: 12px
  4: 16px
  5: 24px
  6: 32px
  7: 40px
  8: 48px
  9: 64px

radius:
  2: 4px
  3: 6px # panel, button
  4: 8px # card
  5: 12px
  6: 16px
  pill: 999px

shadow:
  xs: inset 0 0 0 1px var(--color-sand-a5)
  sm: 0 1px 2px 0 rgb(30 27 20 / 0.05)
  md: 0 2px 4px -1px rgb(30 27 20 / 0.06), 0 4px 10px -2px rgb(30 27 20 / 0.08)
  lg: 0 8px 24px -6px rgb(30 27 20 / 0.14), 0 2px 6px -2px rgb(30 27 20 / 0.08)
  xl: 0 16px 48px -12px rgb(30 27 20 / 0.22), 0 4px 12px -4px rgb(30 27 20 / 0.1)

motion:
  duration:
    fast: 120ms
    base: 200ms
    slow: 300ms
  ease:
    standard: cubic-bezier(0.4, 0, 0.2, 1)
    out: cubic-bezier(0.16, 1, 0.3, 1)
  animate:
    enter: crossy-enter 300ms var(--ease-standard) both

z:
  dropdown: 50
  dialog: 100
  toast: 110

# The board paints from plain custom properties the SVG renderer reads directly; Tailwind
# never touches them.
board:
  # Emitted as --grid-<name>.
  geometry:
    cell: 36px # base cell module
    touch-target: 44px # minimum tap target for keys
    stroke: 0.6px
    frame: 2px
  # Emitted under these names. Dark is the Moonlight board (owner, 2026-12-15), the iOS and
  # Android Observatory board: slate squares lifted off the blue-black room, blocks sunk to
  # the void, your word a cool slate step, and the selected square the gold lamp, the only
  # warm thing. A friend's square wears their own colour at teammate-coat over cell-teammate
  # (CrosswordGrid); light keeps the house gold with no coat. src/ui/boardContrast.test.ts
  # holds the floors.
  paint:
    cell-block: [sand-12, "#040408"]
    cell-default: [sand-1, "#303640"]
    cell-current: yellow-4
    cell-word: [blue-3, "#3a475a"]
    cell-wrong: red-4 # a square a check marked wrong
    cell-xref: amber-3 # a cross-referenced square
    cell-teammate: [gold-5, cell-default] # a square a teammate is on, under their coat
    teammate-coat: [0, 0.24] # how much of a friend's colour coats their square
    # A clue that names another clue (design/solve/SALIENCE.md): the entry it names takes this
    # much of the selected square over the plain one, and a pencil letter on it this much ink.
    # src/ui/salienceMarks.test.ts holds the floors.
    linked-lamp: [0.7, 0.5]
    linked-pencil: [0.15, 0.45]
    stroke: [sand-6, sand-7]
    board-frame: [sand-a6, sand-7] # an alpha-black frame vanishes on a dark board
    clue-number: sand-11
    letter: sand-12
    # A pencil letter (D33): the ink thinned toward the open square, 60 percent on light
    # and 55 percent on dark, so a guess reads softer and never faint. 3:1 or better on the
    # open, word and check coats (src/tokenContrast.test.ts); the cursor coat is exempt.
    letter-pencil: ["#797876", "#959aa1"]
    circle: [sand-8, sand-9]
    # The Studio's board, and no other: nothing a solver's screen draws reads these. One look
    # for every palette; src/studio/board/boardPaint.test.ts holds the floors in each. A theme
    # entry is green because the board's warm step is the cursor's alone.
    cell-theme: ["#d6efdd", "#2f4b43"] # a square of a theme entry
    cell-shaded: [sand-4, "#434a55"] # a square the maker shaded
    # A black square that is a suggestion, drawn smaller than its square. By day it is the gray of a
    # suggested letter. By night that gray is a light in a dark room, so it is the void of any other
    # black square and its size alone says it.
    block-suggested: [letter-pencil, cell-block]
    cell-area: ["#e6defe", "#4a4279"] # a selected area
    cell-error: red-4 # an entry that must be fixed
    area-edge: ["#6e56cf", "#a897f8"]
    letter-preview: ["#8d8c88", "#7f858f"] # a letter that is not in the grid: a word being tried
    autofill-light: ["#ffd3a6", "#7a4a2c"] # the light on an entry autofill has just filled: apricot, off the cursor's yellow
    autofill-heat: ["#6fb0b8", "#2d7f8a"] # the heat map's darkest, where the fewest words fit
    autofill-ring: ["#1c5f69", "#a6e0e6"] # the heat map's ring, where autofill keeps failing
    lock: sand-11 # the rail along a locked entry
    note: [gold-10, gold-11]
    error-ink: red-11 # the cross on an error
    warning: ["#a86f00", "#ffc53d"] # the dot on a warning
    warning-ink: ["#8f5200", "#ffd27a"] # a count low enough to be a warning
    presence-avatar-fg: ["#ffffff", indigo-12]
    presence-badge: [indigo-9, indigo-11]
    # Room silhouettes (ui/Silhouette.tsx, the home and library cards): the puzzle's
    # pattern in its own tones, so a face reads on a card without the solving board
    # moving. Light is the board's look. On dark the board's sand-4 squares sat at 1.37:1
    # on its blocks, so the open squares take a lit tile in a cool moonlit key (the iOS
    # Observatory values, not the warm bone they replaced) on the near-black void, and the
    # lattice sits a step below it. src/ui/silhouetteContrast.test.tsx holds the floors.
    silhouette-open: [cell-default, "#9da5b3"]
    silhouette-block: [cell-block, "#0a0910"]
    silhouette-line: [border, "#878e9a"]
    silhouette-frame: sand-7 # the old border-strong: a frame, not a control boundary
    silhouette-terminal-opacity: 0.5
    # A crew's table (src/crews/crews.css): the chair kept for you, in the gold of the cell
    # Crosstopher watches (docs/design/brand.md), and the one gold thing at the table.
    chair-yours: "#d9a43a"

# Looks beside the default one (Studio), chosen in Settings, one for the day and one for the
# night, and stamped as data-palette on <html> for the mode painted. A palette re-points tokens the
# default look already declares and declares none of its own. Each value is [light, dark], or one
# value for both; scripts/ds-theme.ts emits a light and a dark block for each. A palette with
# `modes: [dark]` offers the night only: one value per name, and only the dark block.
# src/tokenContrast.test.ts and src/ui/boardContrast.test.ts hold every palette, in each mode it
# offers, to the default look's floors; src/themeVector.test.ts runs vectors/themes' floors.
palette:
  # Crossy pink. By day, rose plaster: Panton's warm pinks thinned to a ground, one hue (oklch
  # H 12) from the board's blush paper down to the muted text. By night, a pink night by moonlight:
  # a berry dark (H 350) the way Moonlight is a blue one, the selected square still the gold lamp
  # and your word a cool violet step, the moonlight. Chroma stays at or under 0.05 so a player's
  # colour is always louder than the room. Ink, gold, the functional hues and Crosstopher are
  # untouched.
  pink:
    primitives:
      # Sand's steps in rose. By day the page and the quiet fill sit a little lower than Sand's,
      # since sRGB holds almost no chroma near white, and no lower than the floors allow: the gold
      # focus ring and the destructive label need the quiet fill at L 0.949 or above. By night
      # the steps keep Moonlight's lightness in berry. The oklch each hex was cut from (clamped
      # to sRGB) is beside it. sand-12, the ink, is not re-pointed.
      sand:
        1: ["#fef7f8", "#210c16"] # oklch(0.982 0.010 12) / oklch(0.190 0.040 350)
        2: ["#ffeeef", "#29121e"] # oklch(0.963 0.022 12) / oklch(0.222 0.042 350)
        3: ["#ffe8ea", "#341b27"] # oklch(0.949 0.028 12) / oklch(0.262 0.044 350)
        4: ["#fbdee0", "#3e2330"] # oklch(0.925 0.033 12) / oklch(0.296 0.046 350)
        6: ["#efcccf", "#4f323f"] # oklch(0.875 0.040 12) / oklch(0.356 0.046 350)
        7: ["#e5c0c3", "#634553"] # oklch(0.840 0.043 12) / oklch(0.428 0.046 350)
        8: ["#d3acaf", "#765865"] # oklch(0.780 0.046 12) / oklch(0.495 0.044 350)
        9: ["#a57d81", "#826572"] # oklch(0.630 0.050 12) / oklch(0.540 0.042 350)
        10: ["#997175", "#8f727f"] # oklch(0.590 0.050 12) / oklch(0.585 0.040 350)
        11: ["#745457", "#b99fab"] # oklch(0.480 0.044 12) / oklch(0.730 0.034 350)
        25: ["#fffcfc", sand-2] # oklch(0.993 0.005 12): the card face, a breath of rose
      # The crossing clue and a cross-reference: Moonlight's cool step, turned violet.
      amber:
        3: ["#fff7c2", "#433750"] # dark: oklch(0.360 0.045 305)
    # The feature panel's gold-25 cream reads as stale paper on rose, and its dark gold-2 as an
    # olive slab on berry. On pink it takes the room's own lift instead: the blush paper by day,
    # a step above the panel by night. The gold primitives themselves are untouched.
    roles:
      panel-feature: [sand-1, sand-3]
      fill-waiting: sand-4
    paint:
      cell-default: [sand-1, "#472e3a"] # dark: oklch(0.335 0.042 350), the berry square
      cell-block: [sand-12, "#0a0306"] # dark: oklch(0.115 0.020 350)
      cell-word: [blue-3, "#4f425f"] # dark: oklch(0.405 0.050 305), the moonlight on your word
      silhouette-open: [cell-default, "#b399a4"] # dark: oklch(0.710 0.034 350)
      silhouette-block: [cell-block, "#080305"] # dark: oklch(0.110 0.018 350)
      silhouette-line: [border, "#9b858f"] # dark: oklch(0.640 0.030 350)
  # Library. By day, the reading room: pale sage walls (oklch H 140) round a board that stays
  # paper, since the gold cursor floor holds the square to chroma 0.008, and blocks in bottle
  # green, the darkest step of the night. By night, under the green shade: deep bottle green
  # (H 165), green glass with the gold lamp under it, the squares a step of the same glass and
  # your word and the crossing clue a teal step (H 185).
  library:
    primitives:
      sand:
        1: ["#f6fbf4", "#01180f"] # oklch(0.982 0.011 137) / oklch(0.186 0.037 166)
        2: ["#eaf5e8", "#062016"] # oklch(0.958 0.021 141) / oklch(0.220 0.038 165)
        3: ["#e7f2e4", "#0f291f"] # oklch(0.949 0.022 139) / oklch(0.257 0.038 166)
        4: ["#d9e7d6", "#173227"] # oklch(0.913 0.027 140) / oklch(0.292 0.039 165)
        6: ["#cad9c7", "#274136"] # oklch(0.869 0.029 140) / oklch(0.350 0.038 166)
        7: ["#bfcebb", "#3b5549"] # oklch(0.835 0.031 139) / oklch(0.425 0.037 164)
        8: ["#adbda9", "#4d675b"] # oklch(0.780 0.033 139) / oklch(0.489 0.036 165)
        9: ["#7f8f7b", "#5b7469"] # oklch(0.631 0.035 139) / oklch(0.536 0.034 166)
        10: ["#738370", "#6a8176"] # oklch(0.591 0.034 141) / oklch(0.582 0.032 165)
        11: ["#535f50", "#9db4a9"] # oklch(0.470 0.028 139) / oklch(0.749 0.030 165)
        25: ["#fafdf9", sand-2] # oklch(0.991 0.006 138): the card face
      amber:
        3: ["#fff7c2", "#214843"] # dark: oklch(0.371 0.045 185)
    roles:
      panel-feature: [sand-1, sand-3]
      fill-waiting: sand-4
    paint:
      cell-default: ["#f9fdf8", "#203b30"] # oklch(0.990 0.008 139) / oklch(0.327 0.039 166)
      cell-block: ["#0e1914", "#010704"] # oklch(0.201 0.019 165) / oklch(0.116 0.019 165)
      cell-word: [blue-3, "#26524c"] # dark: oklch(0.405 0.050 184)
      letter-pencil: ["#777874", "#8e9c9a"] # the ink thinned toward each square (D33)
      silhouette-open: [cell-default, "#9db9ac"] # dark: oklch(0.761 0.036 166)
      silhouette-block: [cell-block, "#010704"] # dark: oklch(0.116 0.019 165)
      silhouette-line: [border, "#82988e"] # dark: oklch(0.659 0.029 166)
  # Blueprint. By day, drafting vellum: pale cyan paper (oklch H 222), blocks inked in
  # Prussian blue (H 255) and your word a cool blue step. By night, Prussian: a deeper, inkier
  # room than Moonlight's (canvas L 0.150, H 245, where Moonlight is L 0.174, H 272), blocks
  # in blue-black ink (H 264) and its own lattice, a cyan drafting line (sand-7, H 222) that
  # also draws the board's frame. OKLab distance from Moonlight: canvas 0.036, square 0.034,
  # block 0.048, lattice 0.064; the grounds' chroma floor (0.05) caps how far a blue can go.
  blueprint:
    primitives:
      sand:
        1: ["#f2fbfe", "#000c1a"] # oklch(0.982 0.010 220) / oklch(0.150 0.038 246)
        2: ["#e2f5fc", "#001425"] # oklch(0.958 0.022 222) / oklch(0.184 0.045 244)
        3: ["#def3fa", "#041d30"] # oklch(0.951 0.024 220) / oklch(0.223 0.048 245)
        4: ["#cee7f0", "#0c2539"] # oklch(0.912 0.029 221) / oklch(0.256 0.049 246)
        6: ["#bad7e2", "#1b3549"] # oklch(0.861 0.034 223) / oklch(0.318 0.048 243)
        7: ["#afcdd8", "#125b70"] # oklch(0.830 0.036 222) / oklch(0.439 0.075 222)
        8: ["#a0bdc8", "#49647b"] # oklch(0.780 0.035 223) / oklch(0.491 0.049 245)
        9: ["#718f9a", "#577187"] # oklch(0.631 0.038 222) / oklch(0.537 0.046 244)
        10: ["#66838e", "#657e94"] # oklch(0.592 0.037 223) / oklch(0.582 0.045 245)
        11: ["#44636e", "#99b2c1"] # oklch(0.480 0.040 222) / oklch(0.750 0.035 234)
        25: ["#f9fdff", sand-2] # oklch(0.992 0.005 229): the card face
      amber:
        3: ["#fff7c2", "#20465a"] # dark: oklch(0.376 0.055 234)
    roles:
      panel-feature: [sand-1, sand-3]
      fill-waiting: sand-4
    paint:
      cell-default: ["#f1fafe", "#1b354a"] # oklch(0.980 0.011 226) / oklch(0.319 0.050 245)
      cell-block: ["#102743", "#00021a"] # oklch(0.270 0.060 255) / oklch(0.111 0.060 264)
      cell-word: ["#daecff", "#174d62"] # oklch(0.936 0.032 250) / oklch(0.395 0.065 228)
      letter-pencil: ["#747776", "#8c99a6"] # the ink thinned toward each square (D33)
      silhouette-open: [cell-default, "#afcdd7"] # dark: oklch(0.829 0.035 220)
      silhouette-block: [cell-block, "#00021a"] # dark: oklch(0.111 0.060 264)
      silhouette-line: [border, "#84a4b1"] # dark: oklch(0.699 0.040 225)
  # Straw, hidden until a device unlocks it. By day, a pale straw room (oklch H 97) over a board
  # that stays paper: the gold lamp must stay unmistakable on it, and the cursor floor (95% of
  # Studio's OKLab distance) allows a square no warmer than chroma 0.008, so the straw lives in
  # the page, the panels and the lattice, never the squares. By night, a dark olive (H 112),
  # never amber: the lamp is amber, and the board's squares hold chroma 0.02 so it keeps its
  # distance. Your word and the crossing clue take a cool slate step (H 250), the moonlight.
  straw:
    primitives:
      sand:
        1: ["#fffef8", "#141503"] # oklch(0.996 0.008 99) / oklch(0.189 0.034 112)
        2: ["#f8f1cf", "#1b1d06"] # oklch(0.955 0.045 98) / oklch(0.222 0.039 114)
        3: ["#f5eecb", "#25260e"] # oklch(0.946 0.046 98) / oklch(0.261 0.040 111)
        4: ["#eee5c0", "#2d2f17"] # oklch(0.920 0.049 96) / oklch(0.296 0.040 113)
        6: ["#ded6b1", "#3c3e25"] # oklch(0.873 0.050 97) / oklch(0.355 0.040 112)
        7: ["#d2caa5", "#4f5239"] # oklch(0.836 0.050 97) / oklch(0.429 0.039 114)
        8: ["#beb692", "#62644d"] # oklch(0.774 0.050 97) / oklch(0.495 0.035 112)
        9: ["#908866", "#6f715a"] # oklch(0.625 0.049 96) / oklch(0.540 0.035 112)
        10: ["#847c5a", "#7c7e68"] # oklch(0.585 0.050 97) / oklch(0.585 0.032 112)
        11: ["#635d3f", "#a8aa95"] # oklch(0.476 0.046 98) / oklch(0.731 0.030 112)
        25: ["#fffdf5", sand-2] # oklch(0.993 0.011 95): the card face, a breath of straw
      amber:
        3: ["#fff7c2", "#2d3f52"] # dark: oklch(0.361 0.040 250)
    roles:
      panel-feature: [sand-1, sand-3]
      fill-waiting: sand-4
    paint:
      cell-default: [sand-1, "#323328"] # dark: oklch(0.316 0.019 112), the olive square
      cell-block: [sand-12, "#030302"] # dark: oklch(0.096 0.005 107)
      cell-word: [blue-3, "#364b61"] # dark: oklch(0.405 0.046 250), the moonlight on your word
      letter-pencil: ["#7a7974", "#969897"] # the ink thinned toward each square (D33)
      silhouette-open: [cell-default, "#a1a48f"] # dark: oklch(0.710 0.030 114)
      silhouette-block: [cell-block, "#050503"] # dark: oklch(0.113 0.008 108)
      silhouette-line: [border, "#8c8e7b"] # dark: oklch(0.640 0.028 112)
  # Umber, hidden until a device unlocks it. By day, a coffee-pale room (oklch H 70) over a
  # board that stays paper, as Straw's does and for the same lamp. By night, deep chocolate
  # (H 47): the squares a milk-chocolate step at chroma 0.027 so the lamp keeps its distance,
  # your word and the crossing clue the cool slate moonlight (H 250).
  umber:
    primitives:
      sand:
        1: ["#fffbf7", "#1f0f07"] # oklch(0.990 0.007 68) / oklch(0.189 0.031 48)
        2: ["#ffedd7", "#28160d"] # oklch(0.955 0.035 73) / oklch(0.222 0.034 47)
        3: ["#ffebd2", "#331f15"] # oklch(0.950 0.039 73) / oklch(0.262 0.036 47)
        4: ["#f4dfc8", "#3d271c"] # oklch(0.915 0.038 70) / oklch(0.297 0.038 47)
        6: ["#e7cfb4", "#4d362b"] # oklch(0.867 0.045 71) / oklch(0.356 0.038 47)
        7: ["#dcc3a7", "#604a3e"] # oklch(0.831 0.047 70) / oklch(0.429 0.036 50)
        8: ["#c9af94", "#735c51"] # oklch(0.770 0.048 68) / oklch(0.495 0.035 47)
        9: ["#9b8368", "#7f695f"] # oklch(0.625 0.049 70) / oklch(0.539 0.032 46)
        10: ["#8f775d", "#8b776d"] # oklch(0.585 0.048 69) / oklch(0.585 0.029 48)
        11: ["#6d5840", "#baa69c"] # oklch(0.475 0.046 70) / oklch(0.740 0.027 48)
        25: ["#fffcf8", sand-2] # oklch(0.992 0.006 75): the card face
      amber:
        3: ["#fff7c2", "#2d3f52"] # dark: oklch(0.361 0.040 250)
    roles:
      panel-feature: [sand-1, sand-3]
      fill-waiting: sand-4
    paint:
      cell-default: [sand-1, "#3e2e27"] # dark: oklch(0.317 0.027 45), the chocolate square
      cell-block: [sand-12, "#040202"] # dark: oklch(0.091 0.008 19)
      cell-word: [blue-3, "#364b61"] # dark: oklch(0.405 0.046 250), the moonlight on your word
      letter-pencil: ["#7a7874", "#9c9696"] # the ink thinned toward each square (D33)
      silhouette-open: [cell-default, "#b29c92"] # dark: oklch(0.709 0.030 46)
      silhouette-block: [cell-block, "#060303"] # dark: oklch(0.104 0.010 19)
      silhouette-line: [border, "#9b877e"] # dark: oklch(0.639 0.028 46)
  # OLED, a night-only look (modes: [dark]; the day picker never lists it). The lights out: the
  # room, the page and the blocks true black, the panels and fills a breath above it in
  # Moonlight's hue, the Moonlight board unchanged on top (its squares 1.72:1 off the black).
  # One value per name: there is no light half.
  oled:
    modes: [dark]
    primitives:
      sand:
        1: "#000000"
        2: "#0b0c10" # oklch(0.155 0.009 274)
        3: "#16191e" # oklch(0.212 0.011 261)
        4: "#1e2127" # oklch(0.247 0.012 264)
        6: "#2a2e36" # oklch(0.301 0.016 264)
    paint:
      cell-block: "#000000"
      silhouette-block: "#000000"
  # Dusk, a night-only look (modes: [dark]). The bedside lamp: a dim warm room (oklch H 60)
  # with no blue in the paper, a step darker than Moonlight's, the squares a low-chroma warm
  # grey so the gold lamp keeps its distance, and your word and the crossing clue an olive
  # step (H 105) in place of the moonlight.
  dusk:
    modes: [dark]
    primitives:
      sand:
        1: "#150c06" # oklch(0.165 0.020 57)
        2: "#1d130c" # oklch(0.198 0.021 56)
        3: "#261c15" # oklch(0.236 0.020 57)
        4: "#2f251c" # oklch(0.273 0.022 64)
        6: "#443930" # oklch(0.353 0.022 61)
        7: "#574c43" # oklch(0.425 0.021 62)
        8: "#695e55" # oklch(0.490 0.020 62)
        9: "#766b63" # oklch(0.536 0.019 58)
        10: "#837970" # oklch(0.582 0.018 64)
        11: "#b8a597" # oklch(0.734 0.030 59)
      amber:
        3: "#3f3e2d" # oklch(0.360 0.028 105)
    roles:
      panel-feature: sand-3
    paint:
      cell-default: "#3a312a" # oklch(0.321 0.018 60)
      cell-block: "#060402" # oklch(0.109 0.011 75)
      cell-word: "#4a4933" # oklch(0.400 0.035 106)
      letter-pencil: "#9a9797" # the ink thinned toward each square (D33)
      silhouette-open: "#c3b19d" # oklch(0.770 0.035 70)
      silhouette-block: "#070403" # oklch(0.112 0.009 44)
      silhouette-line: "#a29282" # oklch(0.670 0.030 67)

# The stylesheets that are drawings, from src/, each with why. A drawing is a picture or a scene: its
# colours are its paint and its measures are its own, so the checks on values leave it alone
# ("Stylesheets", below). A page, a panel, a card or a control is never one.
drawings:
  art/drawn/drawn.css: A maker's pictures on the board, at the board's own scale.
  art/ending/ending.css: The film a solved puzzle ends with, over the board.
  crews/floor/floor.css: The crew's floor, a room of clay and light painted on a canvas.
  endgame/titles/reveal.css: The titles on their stage, one picture at any size, in units of the stage.
  party/tv/switchToast.css: The TV's one line, in the TV's units.
  party/tv/tv.css: The TV, one picture read across a room, in shares of the screen.
  print/print.css: The printed page, ink on paper, in millimetres and points.
  slop/looks/camera/camera.css: A poster for the wait, the camera.
  slop/looks/compute/compute.css: A poster for the wait, the machine room.
  slop/looks/headline/headline.css: A poster for the wait, the front page.
  slop/looks/kit/him.css: Slop himself, as the posters draw him.
  slop/looks/kit/kit.css: The bursts and rays the posters share.
  slop/looks/kit/metal.css: Letters cast in metal.
  slop/looks/kit/news/news.css: The news ticker across the foot of the posters.
  slop/looks/kit/numbers.css: The posters' big figures.
  slop/looks/looks.css: Where a poster stands round the board, in the poster's measures.
  slop/looks/pileup/pileup.css: A poster for the wait, the pile-up.
  slop/poster/poster.css: The poster Slop is asked on, on a phone.
  slop/poster/wide.css: The same poster, framed on a wide screen.
  slop/snake/snake.css: The game of Snake in the waiting room.

# Old names that still resolve. Do not use them in new code.
deprecated:
  # shadcn/ui's variables, so its generated components stay untouched while the palette is
  # ours. Emitted as --<name> and bridged to Tailwind as --color-<name>, except where a
  # role already owns that --color-* name (border, background).
  shadcn:
    background: background
    foreground: text
    card: panel
    card-foreground: text
    popover: panel
    popover-foreground: text
    primary: solid
    primary-foreground: "#ffffff"
    secondary: fill-quiet
    secondary-foreground: text
    muted: fill-quiet
    muted-foreground: text-muted
    accent: fill-quiet
    accent-foreground: text
    destructive: danger-border
    border: border
    input: border-strong
    ring: focus-ring
    # The sidebar sits on the page face, not the panel face.
    sidebar: background
    sidebar-foreground: text
    sidebar-accent: fill-quiet
    sidebar-accent-foreground: text
    sidebar-border: border
    sidebar-ring: focus-ring
  # The old 3px step, merged into 4px, and shadcn's radius names, pinned to the canonical
  # steps. Emitted as --radius-<name>.
  radius:
    1: radius-2
    sm: radius-2
    md: radius-2
    lg: radius-3
    xl: radius-4
    2xl: radius-5
    4xl: calc(var(--radius-6) * 1.5)
  # Emitted in @theme under these names.
  theme:
    font-heading: font-display
  # Emitted on :root under these names.
  root:
    eg-ease-out: ease-out
  # The numbered type steps and the display sizes, each folded into the role that absorbs
  # it. Emitted in @theme as --text-<name> with its two companions, so text-3 still builds.
  text:
    0: caption
    1: caption
    2: ui
    3: body
    4: lead
    5: lead
    6: title
    7: title
    8: title
    9: display
    display-sm: display
    display-md: display
    display-lg: display
---

# Web design tokens

The front matter above is the source of truth for every design token in the web client.
`scripts/ds-theme.ts` generates `src/tokens.generated.css` from it, and `styles.css`
imports that file. To change a token, edit the front matter and run
`pnpm --filter @crossy/web tokens`. A test fails when the generated file is stale
(`src/tokens.test.ts`), and `tokens:check` does the same from the command line.

The same test holds the graph sound: every role points at a primitive in both themes,
every deprecated alias points at something live, and nothing is cyclic.

Dark mode is `data-theme="dark"` on `<html>`. Roles re-point themselves there, so
components ask for a role and never branch on the theme.

## Palettes

A palette is a look beside the default one, Studio, chosen in Settings under Appearance,
one for the day and one for the night (Colours by day, Colours by night), and stamped as
`data-palette` on `<html>` next to `data-theme`: the day palette while light is painted,
the night palette while dark is. `index.html` stamps both before the first paint, so a
reload never flashes the default look (`src/ui/themeBoot.test.ts`). A choice stored before
day and night were split (`crossy-palette`) reads as both.

A palette offers light and dark unless it names one mode (`modes: [dark]`), as OLED does;
the generator then emits that mode's block alone, and the other mode's picker never lists
it. Straw and Umber are hidden (`HIDDEN_PALETTES`): carried and painted, but listed only on
a browser that has unlocked them (five taps on Crosstopher at the foot of the Colours rows,
each within two seconds; a long press on either hides them again).

A palette declares no tokens of its own. It re-points ones the default look declares, each
as `[light, dark]`, and the generator emits `:root[data-palette="<name>"]` and
`:root[data-palette="<name>"][data-theme="dark"]` blocks. Components keep asking for roles;
none branches on the palette.

The looks are a cross-client contract: `vectors/themes` holds every theme by id with the
web's resolved roles in light and dark, and the floors every theme meets on every client.
`src/themeVector.test.ts` pins each palette here to the vector's web column, requires
`PALETTES` (`src/ui/themeModel.ts`) to carry exactly the vector's themes, and runs every
floor bound to the web. This file stays the web's source; nothing generates it from the
vector. Adding a look: `vectors/themes/README.md`.

**Crossy pink** (`pink`) re-points the grounds, chrome, surfaces and the board's paper:

- By day, rose plaster: Sand's steps in one rose hue (oklch H 12), the page `#ffeeef`, the
  card face `#fffcfc`, the board's paper a blush `#fef7f8`, the muted text `#745457`.
- By night, a pink night by moonlight: Moonlight's steps in berry (H 350), the room `#210c16`,
  the square `#472e3a`, blocks `#0a0306`. Your word and the crossing clue take a cool violet
  step (H 305), the moonlight; the selected square stays the gold lamp.
- The feature panel trades its gold cream for the room's own lift: the blush paper by day,
  a berry step above the panel by night. Cream on rose read as stale paper.
- Kept: ink (`sand-12`), every gold (the cursor, the primary, the focus ring, the accents),
  the functional hues, the player colours and Crosstopher.
- No pink ground, panel, fill or paper passes oklch chroma 0.05, so every player's colour is
  louder than the room. `src/ui/pinkContrast.test.ts` measures the roster against the pink
  paper and the gold against the pink ground; the default look's contrast suites run on
  pink too.

**Straw** (`straw`, hidden):

- By day, a pale straw room in one hue (oklch H 97): the page `#f8f1cf`, the card face
  `#fffdf5`, the lattice and hairlines `#ded6b1`, the muted text `#635d3f`.
- The board stays paper, `#fffef8` (chroma 0.008). The gold cursor is yellow too, and its
  floor (95% of Studio's OKLab distance from the square) allows no warmer square, so the
  straw lives around the board, never on its squares.
- By night, a dark olive (H 112), never amber, since the lamp is amber: the room `#141503`,
  the square `#323328` at chroma 0.02, blocks `#030302`. Your word and the crossing clue
  take a cool slate step (H 250), the moonlight.

**Umber** (`umber`, hidden):

- By day, a coffee-pale room (H 70): the page `#ffedd7`, the card `#fffcf8`, hairlines
  `#e7cfb4`, the muted text `#6d5840`. The board's paper is `#fffbf7`, for the lamp's sake.
- By night, deep chocolate (H 47): the room `#1f0f07`, the square `#3e2e27`, blocks
  `#040202`, your word and the crossing clue the slate moonlight.

**OLED** (`oled`, night only): the room, the page and the blocks true black `#000000`, the
panels and fills a breath above it in Moonlight's hue (`#0b0c10`, `#16191e`), and the
Moonlight board unchanged on top, its squares `#303640` at 1.72:1 off the black.

All three keep ink, every gold, the functional hues and the player colours. No ground,
panel, fill or paper passes oklch chroma 0.05.

## A component or a stylesheet

How a thing looks is said in its component, with the shared parts ("Components", below) and
Tailwind's classes on the tokens. A stylesheet is for what those cannot say well:

- arranging a page by its own width or state: grid areas, container queries, `:has()`;
- motion, and a picture or a scene, which is a drawing;
- paper.

A stylesheet takes its colours, type, spaces, corners and weights from the tokens, by
`var()`. A type size in CSS does not bring its line with it, as the class does: write both,
`font-size: var(--text-ui)` and `line-height: var(--text-ui--line-height)`, or put
`text-ui` on the element. It never draws a control, and never reaches into a shared part: a
page may place a `Button`, and what the button looks like is a size or a variant in
`components/ui/button.tsx`. A control of your own gets a class of its own, so nobody has to
guess whether `.foot > button` is the shared one.

A drawing keeps its own paint and measures, in a stylesheet of its own. It is one when it is
on the `drawings` list in the front matter, with why. A feature's stylesheet with a picture
in it is not a drawing: give the picture its own file. Even a drawing is held on controls
and on the type scale, and CI says each new one aloud.

## Color roles

Ask for a role, not a primitive. Each role is a Tailwind color (`bg-panel`,
`text-text-muted`, `border-border-dashed`) and a custom property (`--color-panel`).

### Surfaces

- **background**: the page behind everything.
  Use: the app shell and anything that should read as the page.
- **panel**: anything raised off the page.
  Use: cards, popovers, sheets, dialogs.
- **panel-feature**: a panel given gold warmth to stand out.
  Use: the one panel on a screen that should draw the eye.

### Fills

- **fill-quiet**: the neutral tint.
  Use: hover backgrounds, chips, inactive tabs.
- **fill-gold**: the selected or "yours" state.
  Use: a selected option, a gold badge, the spectate banner.
- **fill-gold-strong**: the step above fill-gold.
  Use: avatar fallbacks and the pressed state of a fill-gold control.
- **fill-waiting**: an invitation that waits for an answer.
  Use: the band at the top of home, the toast that stays, the card at a finish. Nothing else.
- **solid**, **solid-hover**: the primary action's fill.
  Use: the one primary button on a surface, and its hover.
  The fill is `gold-deep`, a gold deeper than `gold-9` so a white label clears 4.5:1.

### Text

- **text**: reading text.
  Use: body copy, headings, letters.
- **text-muted**: the second voice.
  Use: secondary lines, labels, metadata.
- **text-subtle**: the faintest text.
  Use: placeholders, tertiary hints, disabled controls.
  Avoid: anything a person must read to proceed. It is below 4.5:1; use text-muted.
- **text-accent**: gold text.
  Use: links and text on gold fills.
- **danger-text**: error messages.
  Use: the message under an invalid field, a failed action's explanation.
- **success-text**: a confirmed state.
  Use: the label of a success badge.

### Lines

- **border**: the hairline.
  Use: frames and rules: dividers, the edge of a panel, card or dialog, table rules, grabbers.
- **border-strong**: a control boundary that needs 3:1.
  Use: the outline of an input or field, a control whose border is its only edge.
  Avoid: frames and rules. It clears 3:1 on every control surface (WCAG 1.4.11) and reads
  as a hard grey outline on a panel; use border. `src/tokenContrast.test.ts` lists its uses.
- **border-dashed**: the dashed ticket rule.
  Use: the dashed separators between sections of a panel.
- **border-active**: gold, for what is in hand.
  Use: the square an entry is open on, a divider being dragged, a guide that has caught, the board's frame while it takes the keys.
  Avoid: a control that has focus; it has the focus ring.
- **danger-border**: the error red.
  Use: invalid-field borders and tinted error fills.

### Focus

- **focus-ring**: keyboard focus.
  Use: nothing by hand. `components/ui/focus-ring.css` draws it round whatever the keyboard is on.

One rule in `components/ui/focus-ring.css` gives everything that takes focus the same ring: 2px, solid, 2px off
its edge. A control writes no ring, and needs none. It is an outline, so it survives forced
colours, which drop a shadow, and follows the control's own corners. Three things a control
may say of it:

- `focus-inset`, or `outline-offset: -2px` in a stylesheet: inside the edge, for a row, a tab or
  a field, where a parent would cut a ring outside or the next row is close.
- `focus-host`: a card or a field round a hidden input wears the ring for it.
- `outline-none`: only on what a script focuses and a person cannot reach, with `tabIndex={-1}`:
  a panel, a heading.

The ring clears 3:1 on every surface and fill a control stands on, in every look
(`src/tokenContrast.test.ts`). Four are their own, each part of a picture: a board's frame,
which turns `border-active` while it takes the keys; Slop's posters, in their ink, with a
halo; the crew's floor; and the TV. Two fields show their caret and no ring, since the keys
are never anywhere else: the command menu's, and the words on Slop's poster.

## Primitives

Sand is the one neutral and Gold the one accent, twelve steps each. `sand-25` and
`gold-25` are the panel faces. The `sand-a*` steps are alpha blacks for overlays on
light. The other hues exist for one job each: the board's cell states, presence,
success and danger. Reach for a primitive only when no role fits, and prefer adding a
role.

## Type

Three families: `font-display` (Harfang Pro, the serif), `font-sans` (Schibsted Grotesk,
the UI) and `font-mono` (Geist Mono, numerals). Seven sizes, named by job, each with its
line height and tracking. `tracking-caps` sets small caps labels. em is for proportions
inside a component and for the projector view.

The serif is opted into, never inherited: no rule gives `h1` to `h3` a family, so a
heading is sans unless it asks. A signed-in page sets the serif once, as its name
(`PageTitle` in `ui/primitives.tsx`: `font-display text-masthead font-normal`).
Everything under it is sans:

- Section headings: `font-sans text-lead font-semibold`.
- Dialog and sheet titles: `font-sans text-body font-semibold`, set by `DialogTitle`
  and `SheetTitle` themselves. Call sites pass no type classes.
- Group labels (the shortcut groups): `font-sans text-ui font-medium text-text-muted`,
  sentence case, no caps, no tracking.
- Names and initials in UI chrome (the Settings profile): sans.

The brand's own moments keep the serif, each by its own class: the signed-out Scene's
headline, the Lost Plinth, the wordmark and the party view.

- **text-caption** (12px): the smallest text, for what sits beside or under something else.
  Use: metadata and facts under a name, caps labels, keycaps, tooltips, button labels.
- **text-ui** (14px): controls and secondary text.
  Use: tabs, menus, dialog descriptions, field labels, group labels, the clue lists, error lines.
- **text-body** (16px): reading text.
  Use: prose, room and puzzle names, inputs (16px keeps iOS from zooming), dialog and sheet titles, the gate CTAs.
- **text-lead** (20px): the one line a surface leads with.
  Use: the active clue, the on-screen keys, section headings, a stat's figure, a page's subline.
- **text-title** (28px): a heading inside a surface, below the page's name.
  Use: the finished room's heading, the avatar initial, and a puzzle's name too long for the masthead on New game.
- **text-masthead** (fluid, 36px to 44px): a signed-in page's name, in the serif at regular weight.
  Use: Home, New game and Settings, through `PageTitle`.
- **text-display** (fluid, 38px to 60px): the hero.
  Use: the signed-out Scene's headline.

## Spacing and breakpoints

Spacing is nine steps, `1` to `9`: 4, 8, 12, 16, 24, 32, 40, 48, 64px. It replaces
Tailwind's linear scale, so `p-5` is 24px. The breakpoints are Tailwind's own. The solve page
uses one, `md`, where its frame takes over from the phone's column (`src/solveLayout/`).

## Radius

`radius-2` to `radius-6`: 4, 6, 8, 12, 16px. The scale starts at 4px. `radius-3` is the
button and panel corner, `radius-4` the card. `radius-pill` (999px) is for capsules.
`radius-1` is a deprecated alias of `radius-2`: the old 3px step merged into 4px. The
`sm` to `4xl` names are deprecated aliases that shadcn's components use.

## Shadow

`shadow-xs` is an inset hairline. `shadow-sm` to `shadow-xl` lift a surface further off
the page: `sm` for controls, `md` and `lg` for popovers and menus, `xl` for dialogs.

## Motion

- `--duration-fast` (120ms): hover, press, small state changes.
- `--duration-base` (200ms): most transitions.
- `--duration-slow` (300ms): large surfaces entering.
- `--ease-out`: the app curve, for anything entering or responding to input.
- `--ease-standard`: for movement that starts and ends on screen.

Choreography keeps its own clocks beside the rules that use them in `styles.css` and
`endgame/endgame.css` (`--sidebar-*`, `--sb-*`, `--sticker-*`, `--er-*`,
`--skeleton-delay`). Those are not tokens.

## Z-index

`--z-dropdown` (50), `--z-dialog` (100), `--z-toast` (110).

## Board paint

The board is an SVG that reads plain custom properties, outside Tailwind:

- `--cell-default`, `--cell-block`: an open square and a black square.
- `--cell-current`, `--cell-word`: the active cell and the rest of its word.
- `--cell-wrong`, `--cell-xref`, `--cell-teammate`: a square a check marked wrong, a
  cross-referenced square, and a square a teammate is on. The grid builds these names at
  runtime (`var(--cell-${role})`), so no search finds them; `src/tokens.test.ts` does.
- `--teammate-coat`: how much of a teammate's own colour coats their square over
  `--cell-teammate`. 0 in light, so the square stays house gold; on dark each friend's
  square is theirs.
- `--linked-lamp`, `--linked-pencil`: how far a cross-referenced square comes toward the
  selected square's colour while the board makes room for it (`design/solve/SALIENCE.md`),
  and how far a pencil letter on it deepens toward ink so it keeps 4.5:1. At rest the
  square is `--cell-xref`.
- `--stroke`, `--board-frame`: the lattice and the outer rule.
- `--letter`, `--clue-number`, `--circle`: the marks inside a cell. A shaded circle is
  `--clue-number` at 18 percent over the square (`src/grid/parts/ShadedCircle.tsx`).
- A letter written by hand (D54) takes `--letter` or `--letter-pencil` as print does. A friend's is their
  identity colour mixed with `--letter` (`src/ui/roomHands.ts`), held to 3:1 on `--cell-default` in every look.
- `--letter-pencil`: a pencil letter and pencil mode's underline on the current square
  (D33). Graphite, never a tint on the square.
- `--presence-avatar-fg`, `--presence-badge`: a teammate's marker.
- The Studio's board alone: `--cell-theme`, `--cell-shaded`, `--cell-area` and
  `--cell-error` are grounds, `--area-edge` the selected area's outline, `--letter-preview` a
  letter that is shown but not in the grid (a suggestion that is in it takes
  `--letter-pencil`), and `--lock`, `--note`, `--error-ink`, `--warning` and `--warning-ink`
  its marks. Every one also has a shape and words, so no colour is the only sign.
- `--autofill-light`: the light on an entry while autofill's animation fills it. It fades with
  the animation and is never part of the board at rest. `--autofill-heat` and `--autofill-ring`
  are its heat map: cool, so they are never taken for a warning.
- `--silhouette-*`: the room cards' miniature of the puzzle, in its own tones so it
  reads on a card in dark mode.
- `--chair-yours`: the chair a crew keeps for you, at its table (`src/crews/crews.css`). It is
  not on the board; it is here because it is the gold of one thing and no role. Never text.
- `--grid-touch-target` (44px): the minimum tap target for keys.
- `--grid-cell`, `--grid-stroke`, `--grid-frame`: the 36px cell module and its two line
  weights.

## Components

The system components. Each file below has a `<name>.meta.ts` beside it that exports one
object per component (`ComponentMeta`, `src/components/ui/component-meta.ts`): when not
to use it, its numeric limits and one canonical example. Read it before using the
component. Everything else under `src/` is product code. A test holds this list, the
meta files and the components' exports together
(`src/components/ui/component-meta.test.ts`).

- `src/components/ui/avatar.tsx`: `Avatar`
- `src/components/ui/badge.tsx`: `Badge`
- `src/components/ui/button.tsx`: `Button`
- `src/components/ui/card.tsx`: `Card`
- `src/components/ui/choice-card.tsx`: `ChoiceCard`
- `src/components/ui/command.tsx`: `Command`
- `src/components/ui/dialog.tsx`: `Dialog`
- `src/components/ui/dropdown-menu.tsx`: `DropdownMenu`
- `src/components/ui/input.tsx`: `Input`
- `src/components/ui/label.tsx`: `Label`
- `src/components/ui/list-row.tsx`: `ListRow`
- `src/components/ui/popover.tsx`: `Popover`
- `src/components/ui/segmented.tsx`: `Segmented`
- `src/components/ui/select.tsx`: `Select`
- `src/components/ui/separator.tsx`: `Separator`
- `src/components/ui/sheet.tsx`: `Sheet`
- `src/components/ui/sidebar.tsx`: `Sidebar`
- `src/components/ui/skeleton.tsx`: `Skeleton`
- `src/components/ui/sonner.tsx`: `Toaster`
- `src/components/ui/switch.tsx`: `Switch`
- `src/components/ui/tabs.tsx`: `Tabs`
- `src/components/ui/textarea.tsx`: `Textarea`
- `src/components/ui/tooltip.tsx`: `Tooltip`
- `src/ui/primitives.tsx`: `Divider`, `CapsLabel`
- `src/reactions/Keycap.tsx`: `Keycap`
- `src/ui/CopyButton.tsx`: `CopyButton`
- `src/ui/settings/layout.tsx`: `Spinner`, `InlineError`

A compound component is listed by its root; its parts (`DialogContent`, `SheetHeader`)
come from the same file.

## Validation

Two tools hold this document. ESLint (`pnpm lint`, the `shadcn/*` rules in the root
`eslint.config.js`) checks one component call at a time. `scripts/ds-validate.ts`
checks what only this file and the `*.meta.ts` files know: raw colours, a primitive
where a role fits, deprecated and unknown tokens, the components' limits, a font size off
the type scale, and a stale `tokens.generated.css`. It reads its tokens, roles and limits
from here and from the metadata, so a new token or a changed limit needs no change to
the script.

The type-scale rule flags a px or rem size that is not a role: an arbitrary `text-[...]`, a
`fontSize` in a style object (a bare number is px) and a `font-size` in CSS. em sizes pass,
and so does an SVG's `fontSize` attribute, which is in its viewBox's units. It is off
wherever ESLint's `shadcn/no-arbitrary-values` is off, which keeps the projector view
(`ui/PartyView.tsx`) and the system components out.

Stylesheets are parsed and held to the same things (`scripts/ds-stylesheet.ts`):

- `raw-color`, `primitive-for-role`, `unknown-token`, `deprecated-token`: as in a component,
  and a colour by its name (`white`) too. A mask's colours are not colours.
- `line-height`: a number where a type size has its own line, or a type size without one.
  `1` passes, for a single glyph.
- `font-weight`, `spacing`, `radius`: a number where there is a step. Up to 3px is a nudge
  and passes, as do shares and sums (`calc()`).
- `z-index`: 10 or more, which reaches over the page. Inside one box layers count from 1.
- `focus-ring`: a ring written by hand, or `outline: none`. Components are held to this too.
- `shared-part`: a rule that restyles a system component, by its `data-slot` or as a bare
  `button` or `input`. Its place is the page's: margins, width, where it stands.

Transitions are not checked: choreography keeps its own clocks ("Motion", above).

- `pnpm ds:validate`: the whole of `src/`. On success it lowers its baseline.
- `pnpm ds:validate --ci`: the same check in CI, after lint. It never writes.
- The hook (`.claude/hooks/ds-validate.sh`): the same check on the one file an agent
  just edited, in the same turn. It never writes either.

A finding reads `file:line rule message`. The message says what is wrong, then quotes
the role's line from this file or the component's metadata, then the fix. A mistake
ESLint already reports at the same line is not reported twice, and a rule ESLint has
turned off for a file or a block stays off here.

What predates the rules sits in two baselines: `ds-baseline.json` for the validator,
keyed by file, rule and the offending text with a count, and `eslint-suppressions.json`
for ESLint, a count per file and rule. Neither is keyed by line, so a moved line passes
and one more copy of a baselined mistake fails. Five rules keep them honest:

1. The hook never writes. It compares the edit with the baselines on disk, so a line
   removed in one edit and restored in the next passes both times.
2. One verdict. The hook and CI agree on whether a file passes: both count the
   validator's findings and ESLint's `shadcn/*` errors against the same two files.
3. Baselines only shrink. CI compares both files with the merge base against
   `origin/main` and fails when `ds-baseline.json` gained a (rule, text) or a rule's
   total in `eslint-suppressions.json` rose. A renamed file is not growth.
4. Stale entries fail where the change touched. In a file the branch changed, an entry
   that no longer occurs fails, with the command that removes it: `pnpm ds:validate`
   or `pnpm exec eslint . --prune-suppressions`. In an untouched file it only warns,
   so a fix merged from another branch cannot turn main red.
5. The hook fails open, CI fails closed. The hook skips, with one line saying so, when
   it cannot run or passes its time limit. In CI a config that does not load, an
   ESLint crash or an unreadable baseline is a failure.

There are three ways out, each written down where review will see it: in a component an
`eslint-disable` comment with its reason after `--`, a contract in the ESLint config,
or, in a component or a stylesheet, growth with a stated reason. For the last, run `pnpm ds:validate --update` (or
ESLint's `--suppress-rule`) and change the top-level `growthReason` string in
`ds-baseline.json` to a new non-empty value saying why, such as the token or limit
that made old code wrong. CI passes growth only then. Theme drift is never baselined.

A role's `Use:` and `Avoid:` are quoted from one line each: keep them unwrapped.

## Deprecated aliases

The shadcn names (`foreground`, `muted`, `muted-foreground`, `accent`, `secondary`,
`card`, `popover`, `primary`, `ring`, `input`, `destructive`, the `sidebar-*` set and
their `-foreground` pairs), `radius-1`, the `sm` to `4xl` radii, `font-heading`,
`--eg-ease-out`, and the old type steps `text-0` to `text-9` and `text-display-*` still
resolve, each through a live token. Each type step resolves to the role that absorbed it:
0 and 1 to caption, 2 to ui, 3 to body, 4 and 5 to lead, 6 to 8 to title, 9 and the
display sizes to display. They exist for generated
components and old call sites. New code uses the canonical names above.
