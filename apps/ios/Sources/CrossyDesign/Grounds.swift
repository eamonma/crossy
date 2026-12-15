// The two grounds (apps/ios/DESIGN.md §5, ID-6): one identity with a light ground and
// a dark ground, not two directions. Studio is the chassis, Observatory is the night.
// Paper tokens only; glass materials and their fallbacks are render decisions in
// CrossyUI.

/// The surface token set for one ground: the paper every screen is dressed in (cards,
/// settings groups, sheets, the canvas behind the board). The solving board paints from
/// its own `BoardTokens`, so the board can be tuned for the puzzle without moving a
/// single card, and a surface retune never moves the board.
public struct GroundTokens: Hashable, Sendable {
    public let canvas: RGBColor
    public let cell: RGBColor
    public let ink: RGBColor
    public let gridLine: RGBColor
    public let number: RGBColor

    public init(
        canvas: RGBColor,
        cell: RGBColor,
        ink: RGBColor,
        gridLine: RGBColor,
        number: RGBColor
    ) {
        self.canvas = canvas
        self.cell = cell
        self.ink = ink
        self.gridLine = gridLine
        self.number = number
    }
}

/// The solving board's paper (apps/ios/DESIGN.md §5, Board): the open squares, the black
/// squares, the lattice, the clue numbers and the room-check coat. Ink and canvas are the
/// ground's own (`GroundTokens`). Held apart from the surfaces for the reason the
/// silhouette is: the board has a job no card has, making a block pattern read at a
/// glance in a dark room, and its tones are tuned for that job alone.
public struct BoardTokens: Hashable, Sendable {
    /// Open squares.
    public let cell: RGBColor
    /// Black squares.
    public let block: RGBColor
    /// The hairline lattice and the closing frame.
    public let gridLine: RGBColor
    /// Clue numbers, top-left of a square.
    public let number: RGBColor
    /// The room-check mark's paper (PROTOCOL.md §10, D27): the coat a standing mark
    /// wears. A calm warm wash in the ground's own family ("this one, look again"),
    /// never alarm-red (the tone the web's `--cell-wrong` sets, re-derived against this
    /// board's paper, not copied).
    public let check: RGBColor
    /// Pencil letters (D33): the same typeface, size and place as ink, in graphite and
    /// one weight lighter, so a guess reads softer than ink and never faint. The ground's
    /// ink mixed toward the open square, as light as holds 3:1 on the open square, the
    /// word coat and the check coat (owner ruling 2026-12-15: the cursor's coat may dip
    /// below). Studio 4.5:1 on the square, 3.4:1 on the check coat, 3.7:1 on the word;
    /// Observatory 4.3:1, 3.6:1 and 3.3:1. Ink sits at 17.2:1 and 10.3:1.
    public let graphite: RGBColor

    public init(
        cell: RGBColor, block: RGBColor, gridLine: RGBColor, number: RGBColor, check: RGBColor,
        graphite: RGBColor
    ) {
        self.cell = cell
        self.block = block
        self.gridLine = gridLine
        self.number = number
        self.check = check
        self.graphite = graphite
    }
}

/// The puzzle silhouette's own paint (EXPERIENCE.md §3 Rooms): the black-square pattern a
/// room card shows as its face. Kept apart from the board's tokens so the face can read on
/// a card without the solving board moving with it.
public struct SilhouetteTokens: Hashable, Sendable {
    /// Playable squares.
    public let open: RGBColor
    /// Black squares.
    public let block: RGBColor
    /// The hairline lattice: texture over the open squares, never a second pattern.
    public let line: RGBColor
    /// How far a terminal room's (solved or ended) silhouette dims over the card face:
    /// quieter than a live room, still a pattern.
    public let terminalOpacity: Double

    public init(open: RGBColor, block: RGBColor, line: RGBColor, terminalOpacity: Double) {
        self.open = open
        self.block = block
        self.line = line
        self.terminalOpacity = terminalOpacity
    }
}

public enum Ground {
    /// Studio (light): bone paper, ink glyphs, chrome that barely exists
    /// (apps/ios/DESIGN.md §5 table).
    public static let studio = GroundTokens(
        canvas: RGBColor(0xF2F1EC),
        cell: RGBColor(0xFFFFFF),
        ink: RGBColor(0x1D1B18),
        gridLine: RGBColor(0xD9D6CD),
        number: RGBColor(0x8B877D)
    )

    /// Observatory (dark): the night surfaces, letters as bone light
    /// (apps/ios/DESIGN.md §5 table).
    public static let observatory = GroundTokens(
        canvas: RGBColor(0x121118),
        cell: RGBColor(0x201F27),
        ink: RGBColor(0xEDEAE2),
        gridLine: RGBColor(0x2C2B34),
        number: RGBColor(0x77747F)
    )

    /// Studio's board: white paper, ink blocks, the bone lattice. The light board always
    /// read; these are the values it has always painted with.
    public static let studioBoard = BoardTokens(
        cell: RGBColor(0xFFFFFF),
        block: RGBColor(0x1B1A17),
        gridLine: RGBColor(0xD9D6CD),
        number: RGBColor(0x8B877D),
        // A quiet warm rose over the white cell, in family with the bone canvas.
        check: RGBColor(0xF5DAD6),
        // Ink 0x1D1B18 mixed 40% toward the white square.
        graphite: RGBColor(0x777674)
    )

    /// Observatory's board, the illuminated instrument panel (owner direction 2026-12-05,
    /// "cursor by shape, dark board contrast"). The open squares lift off the canvas and
    /// the blocks sink to near-black, so the pattern holds at 1.64:1 where it used to sit
    /// at 1.2:1, with the bone ink still at 10.3:1 on a square. The lattice matches
    /// Studio's 1.4:1 so lines read as lines; numbers and the check coat are re-derived
    /// against the lifted square (3.7:1; a 1.2:1 warm step under 8.5:1 ink).
    public static let observatoryBoard = BoardTokens(
        cell: RGBColor(0x34333E),
        block: RGBColor(0x050408),
        gridLine: RGBColor(0x4C4B57),
        number: RGBColor(0x8E8B96),
        // A wine a step warmer and lighter than the square: the bone ink stays crisp.
        check: RGBColor(0x5E3540),
        // Bone 0xEDEAE2 mixed 45% toward the lifted square.
        graphite: RGBColor(0x9A9898)
    )

    /// Studio's silhouette: white paper, ink blocks, the bone lattice (apps/ios/DESIGN.md
    /// §5). The values the light board paints with, held here so a board redesign never
    /// moves the face.
    public static let studioSilhouette = SilhouetteTokens(
        open: RGBColor(0xFFFFFF),
        block: RGBColor(0x1B1A17),
        line: RGBColor(0xD9D6CD),
        terminalOpacity: 0.45
    )

    /// Observatory's silhouette (apps/ios/DESIGN.md §5): a small lit object on a dark card.
    /// Open squares are moonlight, a cool grey-blue tile, blocks the recessed void, so
    /// the pattern leads the card (8.0:1, 6.6:1 off the card face) without becoming a slab.
    /// A done room dims to 0.5 and still reads at 3.0:1, level with Studio's 2.9:1.
    public static let observatorySilhouette = SilhouetteTokens(
        open: RGBColor(0x9DA5B3),
        block: RGBColor(0x0A0910),
        line: RGBColor(0x878E9A),
        terminalOpacity: 0.5
    )

    // MARK: Increase Contrast and Reduce Transparency (design/solve/ACCESSIBILITY.md A5)

    /// The quiet number ink under iOS Increase Contrast: clue tags, list numbers and
    /// every `number` reader on Studio's surfaces, lifted from 2.7:1 to 6.5:1 on the
    /// canvas (7.3:1 on white). Set well past 4.5:1 because small digits render lighter
    /// than their ink: 6B675E (5.6:1 as a token) measured 4.3:1 on screen. At rest the
    /// hush stands; the setting asks for more.
    public static let studioNumberIncreased = RGBColor(0x5A564E)
    /// Observatory's: 8.9:1 on the canvas, 7.7:1 on a surface.
    public static let observatoryNumberIncreased = RGBColor(0xB4B1BB)
    /// The board's clue numbers under Increase Contrast: the same inks, 7.3:1 on the
    /// white square and 5.9:1 on the lifted dark square.
    public static let studioBoardNumberIncreased = RGBColor(0x5A564E)
    public static let observatoryBoardNumberIncreased = RGBColor(0xB4B1BB)

    /// Paper keys, the deck under Reduce Transparency or Increase Contrast. Clear glass
    /// turns mid grey and charcoal under those settings (3.2:1 and 2.0:1 for the ink
    /// labels, measured), so the keys become the board's own squares: Studio's white
    /// paper, ink labels at 17.2:1, an edge at 5.0:1 on the canvas (a 1 pt line renders
    /// lighter than its ink: 3.4:1 as a token measured 2.7:1 on screen).
    public static let studioKeyPaper = KeyPaperTokens(
        fill: RGBColor(0xFFFFFF), rim: RGBColor(0x6B675F), pressedInk: 0.08)
    /// Observatory's keys are the lifted dark square, bone labels at 10.3:1, an edge at
    /// 4.05:1 on the canvas.
    public static let observatoryKeyPaper = KeyPaperTokens(
        fill: RGBColor(0x34333E), rim: RGBColor(0x76737F), pressedInk: 0.08)
}

/// The deck's solid dress (design/solve/ACCESSIBILITY.md A5): one token set per ground,
/// so the whole look (paper keys today; the system keyboard's grey if the owner prefers)
/// swaps here and nowhere else.
public struct KeyPaperTokens: Hashable, Sendable {
    /// The key's face.
    public let fill: RGBColor
    /// Its 1 pt edge, 3:1 or better against the canvas (WCAG 1.4.11): a key is a control.
    public let rim: RGBColor
    /// How much ink washes over the face while pressed.
    public let pressedInk: Double

    public init(fill: RGBColor, rim: RGBColor, pressedInk: Double) {
        self.fill = fill
        self.rim = rim
        self.pressedInk = pressedInk
    }
}

extension GroundTokens {
    /// The same paper with another number ink.
    public func with(number: RGBColor) -> GroundTokens {
        GroundTokens(canvas: canvas, cell: cell, ink: ink, gridLine: gridLine, number: number)
    }
}

extension BoardTokens {
    /// The same board with another clue-number ink.
    public func with(number: RGBColor) -> BoardTokens {
        BoardTokens(
            cell: cell, block: block, gridLine: gridLine, number: number, check: check,
            graphite: graphite)
    }
}
