// Ground selection: a theme (CrossyDesign Themes) in light or dark. Every
// pairing is two renders of one drawing, driven by CrossyDesign tokens, never two code paths
// (apps/ios/DESIGN.md §5, ID-6). This type carries the theme's paper for one mode plus the one
// bit the tokens do not: which side of the identity-color pairs this ground reads (roster
// colors are paired per ground, ID-8). A view reads its ground from the environment
// (`\.gridGround`, ThemeEnvironment.swift), never by branching on the theme itself.

import CrossyDesign

public struct GridGround: CaseIterable, Hashable, Sendable, CustomStringConvertible {
    /// The chosen look.
    public let theme: Theme
    /// The device's mode: dark is the night ground (Observatory, in Studio).
    public let isDark: Bool
    /// iOS Increase Contrast (design/solve/ACCESSIBILITY.md A5): the same ground with its
    /// quiet number ink lifted to 4.5:1. Nothing else on the paper moves.
    public let increasedContrast: Bool

    /// Studio by day and by night, the grounds the app had before themes.
    public static let studio = GridGround(theme: .studio, dark: false)
    public static let observatory = GridGround(theme: .studio, dark: true)
    /// Every theme in each mode it offers, so every suite over the grounds runs over every
    /// ground a person can see (a night-only theme has no day ground).
    public static var allCases: [GridGround] {
        Theme.all.flatMap { theme in
            [false, true].filter(theme.offers(dark:)).map { GridGround(theme: theme, dark: $0) }
        }
    }

    public init(theme: Theme, dark: Bool) {
        self.init(theme: theme, dark: dark, increasedContrast: false)
    }

    private init(theme: Theme, dark: Bool, increasedContrast: Bool) {
        self.theme = theme
        self.isDark = dark
        self.increasedContrast = increasedContrast
    }

    /// This ground with Increase Contrast on or off.
    public func withIncreasedContrast(_ on: Bool) -> GridGround {
        GridGround(theme: theme, dark: isDark, increasedContrast: on)
    }

    public var description: String {
        theme.id + (isDark ? " dark" : " light") + (increasedContrast ? " (increased contrast)" : "")
    }

    /// The theme's paper in this mode.
    private var paper: ThemePaper { theme.paper(dark: isDark) }

    /// The paper tokens for this ground (CrossyDesign Grounds).
    public var tokens: GroundTokens {
        increasedContrast ? paper.ground.with(number: paper.numberIncreased) : paper.ground
    }

    /// The solving board's paper (CrossyDesign Grounds), apart from the surfaces: the
    /// board draws its squares, blocks, lattice, numbers and check coat from here, and
    /// only ink and canvas from `tokens`.
    public var board: BoardTokens {
        increasedContrast ? paper.board.with(number: paper.boardNumberIncreased) : paper.board
    }

    /// The deck's solid dress under Reduce Transparency or Increase Contrast (KeyMaterial).
    public var keyPaper: KeyPaperTokens { paper.keyPaper }

    /// The featured room card's face on Rooms.
    public var featureCard: RGBColor { paper.featureCard }

    /// The stroke color for an identity rim on this board, in the outlined mark style:
    /// your cursor, your word, a friend's cursor and word (BoardMarkStyle.outlined). It
    /// is the person's color, full strength, wherever that already clears
    /// WCAG 1.4.11's 3:1 non-text floor against the paper the rim meets (the open
    /// square, and your word's tinted paper, the worse of the two). Where it does not
    /// (gold on bone), it deepens toward ink in 1% steps, only as far as the floor
    /// needs, so the slot keeps its hue and the rule holds for all twelve.
    public func rim(_ color: RGBColor) -> RGBColor {
        let cell = board.cell
        let word = cell.mixed(toward: color, amount: BoardMarkStyle.outlined.wordAlpha)
        func clears(_ candidate: RGBColor) -> Bool {
            candidate.contrast(with: cell) >= BoardPaint.rimFloor
                && candidate.contrast(with: word) >= BoardPaint.rimFloor
        }
        for step in 0...100 {
            let candidate = color.mixed(toward: tokens.ink, amount: Double(step) / 100)
            if clears(candidate) { return candidate }
        }
        return tokens.ink
    }

    /// The ink of an initial (or a small mark) drawn on a person's colour: the paper, white by
    /// day and dark by night, or the ground's ink on a colour too light for the paper to reach
    /// the floor (orange, gold and sky by day).
    public func initialInk(on color: RGBColor) -> RGBColor {
        tokens.cell.contrast(with: color) >= BoardPaint.initialFloor ? tokens.cell : tokens.ink
    }

    /// The room-card silhouette's tones (CrossyDesign Grounds), apart from the board's.
    public var silhouette: SilhouetteTokens { paper.silhouette }

    /// The roster pair side for this ground (apps/ios/DESIGN.md §3: twelve colors,
    /// paired per ground).
    public func rosterColor(_ identity: IdentityColor) -> RGBColor {
        isDark ? identity.darkGround : identity.lightGround
    }

    /// Grid glyph weight, CSS-axis numeric from TypeScale (600 on Studio, 500 on
    /// Observatory: dark grounds fatten type, apps/ios/DESIGN.md §6). Mapped to
    /// `Font.Weight` at the draw site.
    public var glyphWeight: Int {
        isDark ? TypeScale.gridGlyphWeightDarkGround : TypeScale.gridGlyphWeightLightGround
    }

    /// A pencil letter's weight (D33): one step lighter than this ground's ink glyph.
    public var pencilGlyphWeight: Int {
        TypeScale.pencilGlyphWeight(inkWeight: glyphWeight)
    }
}
