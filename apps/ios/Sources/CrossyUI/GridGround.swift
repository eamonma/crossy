// Ground selection for the board: Studio and Observatory are two renders of one
// drawing, driven by CrossyDesign tokens, never two code paths (apps/ios/DESIGN.md
// §5, ID-6). This type carries the token set plus the one bit the tokens do not:
// which side of the identity-color pairs this ground reads (roster colors are paired
// per ground, ID-8).

import CrossyDesign

public enum GridGround: String, CaseIterable, Sendable, Equatable {
    case studio
    case observatory

    /// The paper tokens for this ground (CrossyDesign Grounds).
    public var tokens: GroundTokens {
        switch self {
        case .studio: return Ground.studio
        case .observatory: return Ground.observatory
        }
    }

    /// The solving board's paper (CrossyDesign Grounds), apart from the surfaces: the
    /// board draws its squares, blocks, lattice, numbers and check coat from here, and
    /// only ink and canvas from `tokens`.
    public var board: BoardTokens {
        switch self {
        case .studio: return Ground.studioBoard
        case .observatory: return Ground.observatoryBoard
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
        switch self {
        case .studio: return Ground.studioSilhouette
        case .observatory: return Ground.observatorySilhouette
        }
    }

    public var isDark: Bool { self == .observatory }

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
}
