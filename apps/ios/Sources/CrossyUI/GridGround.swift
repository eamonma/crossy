// Ground selection for the board: Studio and Observatory are two renders of one
// drawing, driven by CrossyDesign tokens, never two code paths (apps/ios/DESIGN.md
// §5, ID-6). This type carries the token set plus the one bit the tokens do not:
// which side of the identity-color pairs this ground reads (roster colors are paired
// per ground, ID-8).

import CrossyDesign

public struct GridGround: CaseIterable, Hashable, Sendable, CustomStringConvertible {
    /// The two grounds (ID-6). There is no third.
    public enum Base: String, Hashable, Sendable {
        case studio
        case observatory
    }

    public let base: Base
    /// iOS Increase Contrast (design/solve/ACCESSIBILITY.md A5): the same ground with its
    /// quiet number ink lifted to 4.5:1. Nothing else on the paper moves.
    public let increasedContrast: Bool

    public static let studio = GridGround(base: .studio, increasedContrast: false)
    public static let observatory = GridGround(base: .observatory, increasedContrast: false)
    public static var allCases: [GridGround] { [.studio, .observatory] }

    private init(base: Base, increasedContrast: Bool) {
        self.base = base
        self.increasedContrast = increasedContrast
    }

    /// This ground with Increase Contrast on or off.
    public func withIncreasedContrast(_ on: Bool) -> GridGround {
        GridGround(base: base, increasedContrast: on)
    }

    public var description: String {
        base.rawValue + (increasedContrast ? " (increased contrast)" : "")
    }

    /// The paper tokens for this ground (CrossyDesign Grounds).
    public var tokens: GroundTokens {
        switch base {
        case .studio:
            return increasedContrast
                ? Ground.studio.with(number: Ground.studioNumberIncreased) : Ground.studio
        case .observatory:
            return increasedContrast
                ? Ground.observatory.with(number: Ground.observatoryNumberIncreased)
                : Ground.observatory
        }
    }

    /// The solving board's paper (CrossyDesign Grounds), apart from the surfaces: the
    /// board draws its squares, blocks, lattice, numbers and check coat from here, and
    /// only ink and canvas from `tokens`.
    public var board: BoardTokens {
        switch base {
        case .studio:
            return increasedContrast
                ? Ground.studioBoard.with(number: Ground.studioBoardNumberIncreased)
                : Ground.studioBoard
        case .observatory:
            return increasedContrast
                ? Ground.observatoryBoard.with(number: Ground.observatoryBoardNumberIncreased)
                : Ground.observatoryBoard
        }
    }

    /// The deck's solid dress under Reduce Transparency or Increase Contrast (KeyMaterial).
    public var keyPaper: KeyPaperTokens {
        switch base {
        case .studio: return Ground.studioKeyPaper
        case .observatory: return Ground.observatoryKeyPaper
        }
    }

    /// The stroke color for an identity rim on this board, in the outlined mark style:
    /// your cursor, your word, a friend's cursor and word (BoardMarkStyle.outlined). It
    /// is the person's color, full strength, wherever that already clears
    /// WCAG 1.4.11's 3:1 non-text floor against the paper the rim meets (the open
    /// square, and your word's tinted paper, the worse of the two). Where it does not
    /// (ochre on bone), it deepens toward ink in 1% steps, only as far as the floor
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

    /// The room-card silhouette's tones (CrossyDesign Grounds), apart from the board's.
    public var silhouette: SilhouetteTokens {
        switch base {
        case .studio: return Ground.studioSilhouette
        case .observatory: return Ground.observatorySilhouette
        }
    }

    public var isDark: Bool { base == .observatory }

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
