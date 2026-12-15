// Mirrors apps/ios/Sources/CrossyDesign/Grounds.swift. The two grounds (apps/ios/DESIGN.md
// §5, ID-6): one identity with a light ground and a dark ground, not two directions. Studio
// is the chassis, Observatory is the night. Paper tokens only; glass materials and their
// fallbacks are render decisions in :ui.
package crossy.design

/// The surface token set for one ground: the paper every screen is dressed in (cards, settings
/// groups, sheets, the canvas behind the board). The solving board paints from its own
/// `BoardTokens`, so the board can be tuned for the puzzle without moving a single card, and a
/// surface retune never moves the board. `block` stays here for the room-card silhouette until it
/// takes its own tones.
data class GroundTokens(
    val canvas: RGBColor,
    val cell: RGBColor,
    val ink: RGBColor,
    val block: RGBColor,
    val gridLine: RGBColor,
    val number: RGBColor,
)

/// The solving board's paper (apps/ios/DESIGN.md §5, "The board's own tones"): the open squares,
/// the black squares, the lattice, the clue numbers and the room-check coat. Ink and canvas are the
/// ground's own (`GroundTokens`). Held apart from the surfaces because the board has a job no card
/// has: making a block pattern read at a glance in a dark room.
data class BoardTokens(
    /// Open squares.
    val cell: RGBColor,
    /// Black squares.
    val block: RGBColor,
    /// The hairline lattice and the closing frame.
    val gridLine: RGBColor,
    /// Clue numbers, top-left of a square.
    val number: RGBColor,
    /// The room-check mark's paper (PROTOCOL.md §10, D27): the coat a standing mark wears. A calm
    /// warm wash in the ground's own family, "this one, look again", never alarm-red.
    val check: RGBColor,
    /// A pencil letter's colour (D33): the ground's ink thinned toward the open square, so a guess
    /// reads softer than ink and never faint. It holds 3:1 against the square and the check coat.
    val graphite: RGBColor,
)

/// The puzzle silhouette's own paint (EXPERIENCE.md §3 Rooms; apps/ios/DESIGN.md §5 "Room
/// silhouettes"): the black-square pattern a room card shows as its face. Kept apart from the
/// board's tokens so the face can read on a card without the solving board moving with it.
data class SilhouetteTokens(
    /// Playable squares.
    val open: RGBColor,
    /// Black squares.
    val block: RGBColor,
    /// The hairline lattice: texture over the open squares, never a second pattern.
    val line: RGBColor,
    /// How far a terminal room's (solved or ended) silhouette dims over the card face: quieter
    /// than a live room, still a pattern.
    val terminalOpacity: Double,
)

object Ground {
    /// Studio (light): bone paper, ink glyphs, chrome that barely exists
    /// (apps/ios/DESIGN.md §5 table).
    val studio = GroundTokens(
        canvas = RGBColor(0xF2F1EC),
        cell = RGBColor(0xFFFFFF),
        ink = RGBColor(0x1D1B18),
        block = RGBColor(0x1B1A17),
        gridLine = RGBColor(0xD9D6CD),
        number = RGBColor(0x8B877D),
    )

    /// Observatory (dark): the grid as an illuminated instrument panel, blocks recessed
    /// darker than the canvas, letters as bone light (apps/ios/DESIGN.md §5 table). Since
    /// 2026-12-15 the Moonlight room: one cool blue-black family, the gold lamp the only warm
    /// thing. The hairline and quiet number keep their old steps in the cool hue.
    val observatory = GroundTokens(
        canvas = RGBColor(0x0E1017),
        cell = RGBColor(0x14171E),
        ink = RGBColor(0xE8EBF1),
        block = RGBColor(0x0A0910),
        gridLine = RGBColor(0x21252D),
        number = RGBColor(0x70757E),
    )

    /// Studio's board: white paper, ink blocks, the bone lattice. The light board always read;
    /// these are the values it has always painted with.
    val studioBoard = BoardTokens(
        cell = RGBColor(0xFFFFFF),
        block = RGBColor(0x1B1A17),
        gridLine = RGBColor(0xD9D6CD),
        number = RGBColor(0x8B877D),
        // A quiet warm rose over the white cell, in family with the bone canvas.
        check = RGBColor(0xF5DAD6),
        // Ink at 60 percent on the white square (#777674): 4.5:1 on the square, 3.4:1 on the
        // check coat. 55 percent would leave the check coat at 2.9:1.
        graphite = RGBColor(0x777674),
    )

    /// Observatory's board, the Moonlight board (owner, 2026-12-15). Slate squares lift off the
    /// blue-black canvas (1.56:1) and the blocks sink to the void, so the pattern holds at 1.68:1
    /// with the cool bone ink at 10.2:1 on a square. The lattice sits at Studio's 1.4:1 so lines
    /// read as lines; numbers read at 5.0:1, and the check coat is a 1.2:1 wine step under 8.3:1 ink.
    val observatoryBoard = BoardTokens(
        cell = RGBColor(0x303640),
        block = RGBColor(0x040408),
        gridLine = RGBColor(0x474D59),
        number = RGBColor(0x9FA6B3),
        // A wine a step warmer and lighter than the square: the bone ink stays crisp.
        check = RGBColor(0x67333A),
        // Cool bone at 55 percent on the Moonlight square (#959AA1): 4.3:1 on the square, 3.5:1
        // on the check coat.
        graphite = RGBColor(0x959AA1),
    )

    /// Studio's silhouette: white paper, ink blocks, the bone lattice (apps/ios/DESIGN.md §5).
    /// The values the light board paints with, held here so a board redesign never moves the face.
    val studioSilhouette = SilhouetteTokens(
        open = RGBColor(0xFFFFFF),
        block = RGBColor(0x1B1A17),
        line = RGBColor(0xD9D6CD),
        terminalOpacity = 0.45,
    )

    /// Observatory's silhouette (apps/ios/DESIGN.md §5): a small lit object on a dark card. Open
    /// squares are moonlight, a cool grey-blue tile, blocks the recessed void, so the pattern leads
    /// the card (8.0:1, 5.0:1 off the Material card face Android paints) without becoming a slab. A
    /// done room dims to 0.5 and still reads at 3.2:1 on that face.
    val observatorySilhouette = SilhouetteTokens(
        open = RGBColor(0x9DA5B3),
        block = RGBColor(0x0A0910),
        line = RGBColor(0x878E9A),
        terminalOpacity = 0.5,
    )
}
