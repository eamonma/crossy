// The looks a person can choose in Settings, Colors (vectors/themes; apps/ios/DESIGN.md §1, §5).
// A theme picks the paper both modes are drawn on; the device still picks light or dark. It
// may tint the grounds, the cards, the board's squares, blocks, lattice, numbers, check coat
// and pencil, and the room-card silhouette. It never moves ink, any gold, the functional hues,
// the roster, Crosstopher, the app icon, the widget or the Live Activity: people stay the only
// saturated colour (vectors/themes/floors.json `people.*`).
//
// Each client owns its source (owner ruling 2026-12-13: no generator across clients). This file
// is iOS's, pinned to the vector's `native` column by ThemeVectorTests (CrossyUITests), which
// also runs every native floor over every theme here. Adding a theme is one entry in `all`, after
// its vector entry and its copy key.

/// One mode of a theme: every paper token the app draws with in light, or in dark.
public struct ThemePaper: Hashable, Sendable {
    /// The surfaces: canvas, cards, hairlines, the quiet number, and the ink no theme moves.
    public let ground: GroundTokens
    /// The solving board's paper.
    public let board: BoardTokens
    /// A room card's silhouette.
    public let silhouette: SilhouetteTokens
    /// iOS only, not in the vector: the quiet number ink under Increase Contrast, on the
    /// surfaces and on the board (design/solve/ACCESSIBILITY.md A5). Well past 4.5:1 on every
    /// paper it meets, since small digits render lighter than their ink.
    public let numberIncreased: RGBColor
    public let boardNumberIncreased: RGBColor
    /// iOS only: the deck's paper keys under Reduce Transparency or Increase Contrast.
    public let keyPaper: KeyPaperTokens
    /// iOS only: the face of the featured room card on Rooms (the one with Replay), a warm
    /// step off the card in the theme's own family, under the gold hairline.
    public let featureCard: RGBColor

    public init(
        ground: GroundTokens, board: BoardTokens, silhouette: SilhouetteTokens,
        numberIncreased: RGBColor, boardNumberIncreased: RGBColor, keyPaper: KeyPaperTokens,
        featureCard: RGBColor
    ) {
        self.ground = ground
        self.board = board
        self.silhouette = silhouette
        self.numberIncreased = numberIncreased
        self.boardNumberIncreased = boardNumberIncreased
        self.keyPaper = keyPaper
        self.featureCard = featureCard
    }
}

/// A look: an id, its name's copy key, and its paper in light and in dark.
public struct Theme: Hashable, Sendable, Identifiable {
    /// Stable, stored on the device and named in vectors/themes.
    public let id: String
    /// The name's key in copy/settings.yaml (the Settings table).
    public let nameKey: String
    public let light: ThemePaper
    public let dark: ThemePaper

    public init(id: String, nameKey: String, light: ThemePaper, dark: ThemePaper) {
        self.id = id
        self.nameKey = nameKey
        self.light = light
        self.dark = dark
    }

    /// This theme's paper in the device's mode.
    public func paper(dark: Bool) -> ThemePaper { dark ? self.dark : light }

    /// Every look, in the order Settings lists them. Studio first: it is the default and the
    /// baseline the vector's `Kept` floors measure against.
    public static let all: [Theme] = [.studio, .pink]

    /// The theme a stored id names. Anything unknown (nothing stored yet, an id from a later
    /// build) reads as Studio.
    public static func resolve(id: String?) -> Theme {
        all.first { $0.id == id } ?? .studio
    }
}

extension Theme {
    /// Studio: bone paper by day, the Moonlight room by night (apps/ios/DESIGN.md §5). Exactly
    /// the `Ground` tokens the app has always drawn with.
    public static let studio = Theme(
        id: "studio",
        nameKey: "settings.appearance.studio",
        light: ThemePaper(
            ground: Ground.studio, board: Ground.studioBoard,
            silhouette: Ground.studioSilhouette,
            numberIncreased: Ground.studioNumberIncreased,
            boardNumberIncreased: Ground.studioBoardNumberIncreased,
            keyPaper: Ground.studioKeyPaper,
            featureCard: RGBColor(0xFAF8F0)),
        dark: ThemePaper(
            ground: Ground.observatory, board: Ground.observatoryBoard,
            silhouette: Ground.observatorySilhouette,
            numberIncreased: Ground.observatoryNumberIncreased,
            boardNumberIncreased: Ground.observatoryBoardNumberIncreased,
            keyPaper: Ground.observatoryKeyPaper,
            featureCard: RGBColor(0x1A1915)))

    /// Crossy pink: rose plaster by day (OKLCH hue 12), a berry night by moonlight (hue 350).
    /// The vector's native column; ink is Studio's in each mode. The iOS-only tokens are
    /// derived the way Studio's were: Increase Contrast numbers in the theme's hue at
    /// Studio's ratios (light oklch(0.45 0.040 12): 6.8:1 on the canvas, 7.5:1 on the card,
    /// 7.3:1 on the square; dark oklch(0.76 0.030 350): 8.6:1, 8.1:1, 5.6:1), and paper keys
    /// that are the board's square with a rim at Studio's ratio on the canvas (light
    /// oklch(0.52 0.035 12), 5.0:1; dark oklch(0.57 0.030 350), 4.1:1). The feature card is
    /// the web's feature panel face.
    public static let pink = Theme(
        id: "pink",
        nameKey: "settings.appearance.pink",
        light: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0xFFEEEF),
                cell: RGBColor(0xFFFCFC),
                ink: Ground.studio.ink,
                gridLine: RGBColor(0xEFCCCF),
                number: RGBColor(0x997175)),
            board: BoardTokens(
                cell: RGBColor(0xFFF9FA),
                block: RGBColor(0x1B1A17),
                gridLine: RGBColor(0xEFCCCF),
                number: RGBColor(0x997175),
                check: RGBColor(0xF5DAD6),
                // Ink 0x1D1B18 mixed 40% toward the rose square, Studio's step.
                graphite: RGBColor(0x777472)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xFFF9FA),
                block: RGBColor(0x1B1A17),
                line: RGBColor(0xEFCCCF),
                terminalOpacity: Ground.studioSilhouette.terminalOpacity),
            numberIncreased: RGBColor(0x6A4C4F),
            boardNumberIncreased: RGBColor(0x6A4C4F),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0xFFF9FA), rim: RGBColor(0x7C6164),
                pressedInk: Ground.studioKeyPaper.pressedInk),
            featureCard: RGBColor(0xFEF7F8)),
        dark: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0x210C16),
                cell: RGBColor(0x29121E),
                ink: Ground.observatory.ink,
                gridLine: RGBColor(0x381F2B),
                number: RGBColor(0x8F727F)),
            board: BoardTokens(
                cell: RGBColor(0x472E3A),
                block: RGBColor(0x0A0306),
                gridLine: RGBColor(0x634553),
                number: RGBColor(0xB99FAB),
                check: RGBColor(0x67333A),
                // Cool bone 0xE8EBF1 mixed 45% toward the berry square, Moonlight's step.
                graphite: RGBColor(0xA0969F)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xB399A4),
                block: RGBColor(0x080305),
                line: RGBColor(0x9B858F),
                terminalOpacity: Ground.observatorySilhouette.terminalOpacity),
            numberIncreased: RGBColor(0xC1AAB3),
            boardNumberIncreased: RGBColor(0xC1AAB3),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0x472E3A), rim: RGBColor(0x867079),
                pressedInk: Ground.observatoryKeyPaper.pressedInk),
            featureCard: RGBColor(0x341B27)))
}
