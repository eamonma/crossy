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

    public init(cell: RGBColor, block: RGBColor, gridLine: RGBColor, number: RGBColor, check: RGBColor) {
        self.cell = cell
        self.block = block
        self.gridLine = gridLine
        self.number = number
        self.check = check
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
        check: RGBColor(0xF5DAD6)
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
        check: RGBColor(0x5E3540)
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
    /// Open squares are the bone ink at low lamp, blocks the recessed void, so
    /// the pattern leads the card (7.4:1, 6.1:1 off the card face) without becoming a slab.
    /// A done room dims to 0.5 and still reads at 2.9:1, level with Studio's 2.9:1.
    public static let observatorySilhouette = SilhouetteTokens(
        open: RGBColor(0xA29E95),
        block: RGBColor(0x0A0910),
        line: RGBColor(0x8A867E),
        terminalOpacity: 0.5
    )
}
