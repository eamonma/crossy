// The looks a person can choose in Settings, Colours (vectors/themes; apps/ios/DESIGN.md §1, §5).
// A theme picks the paper for the modes it offers; Appearance picks light or dark (System follows
// the device), and a person picks a day theme and a night theme apart. It may tint the grounds, the cards, the board's squares, blocks, lattice, numbers, check coat
// and pencil, and the room-card silhouette. It never moves ink, any gold, the functional hues,
// the roster, Crosstopher, the app icon, the widget or the Live Activity: people stay the only
// saturated colour (vectors/themes/floors.json `people.*`).
//
// Each client owns its source (owner ruling 2026-12-13: no generator across clients). This file
// is iOS's, pinned to the vector's `native` column by ThemeVectorTests (CrossyUITests), which
// also runs every native floor over every theme here, in the modes it offers. Adding a theme is
// one entry in `all`, after its vector entry and its copy key.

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

/// The two modes a theme may offer.
public enum ThemeMode: String, Hashable, Sendable, CaseIterable {
    case light
    case dark
}

/// A look: an id, its name's copy key, the modes it offers, and its paper in light and in dark.
public struct Theme: Hashable, Sendable, Identifiable {
    /// Stable, stored on the device and named in vectors/themes.
    public let id: String
    /// The name's key in copy/settings.yaml (the Settings table).
    public let nameKey: String
    public let light: ThemePaper
    public let dark: ThemePaper
    /// The modes it offers (the vector's `modes`). A night-only theme is listed only under
    /// Colours by night and never resolves for the day; its `light` is Studio's, never painted.
    public let modes: Set<ThemeMode>
    /// Carried but listed only on a device that has unlocked hidden themes (the vector's
    /// `hidden`). A stored hidden theme still paints.
    public let hidden: Bool

    public init(
        id: String, nameKey: String, light: ThemePaper, dark: ThemePaper,
        modes: Set<ThemeMode> = [.light, .dark], hidden: Bool = false
    ) {
        self.id = id
        self.nameKey = nameKey
        self.light = light
        self.dark = dark
        self.modes = modes
        self.hidden = hidden
    }

    /// This theme's paper in the device's mode.
    public func paper(dark: Bool) -> ThemePaper { dark ? self.dark : light }

    /// Whether it offers this mode: whether the picker for it lists the theme.
    public func offers(dark: Bool) -> Bool { modes.contains(dark ? .dark : .light) }

    /// Its paper in each mode it offers, day first: what every suite over the themes walks.
    public var offeredPapers: [(mode: ThemeMode, paper: ThemePaper)] {
        ThemeMode.allCases.filter { modes.contains($0) }.map { ($0, paper(dark: $0 == .dark)) }
    }

    /// Every look, in the order Settings lists them. Studio first: it is the default and the
    /// baseline the vector's `Kept` floors measure against.
    public static let all: [Theme] = [
        .studio, .pink, .library, .blueprint, .straw, .umber, .oled, .dusk,
    ]

    /// The theme a stored id names. Anything unknown (nothing stored yet, an id from a later
    /// build) reads as Studio.
    public static func resolve(id: String?) -> Theme {
        all.first { $0.id == id } ?? .studio
    }

    /// The theme a stored id names for one mode: Studio when the id is unknown or names a
    /// theme that does not offer the mode (a night-only theme by day).
    public static func resolve(id: String?, dark: Bool) -> Theme {
        let theme = resolve(id: id)
        return theme.offers(dark: dark) ? theme : .studio
    }

    /// The themes one picker lists, in order: those offering its mode, the hidden ones only
    /// once this device has unlocked them, or while one is that picker's choice (it stays,
    /// checked, until changed, so the check never sits on a missing row).
    public static func listed(dark: Bool, unlocked: Bool, chosen: Theme? = nil) -> [Theme] {
        all.filter { $0.offers(dark: dark) && (unlocked || !$0.hidden || $0 == chosen) }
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

    /// Library: the reading room by day, pale sage walls (OKLCH hue 140, the canvas
    /// oklch(0.958 0.021 141)) round a square that stays paper, oklch(0.993 0.006 140), with blocks
    /// in bottle green, oklch(0.190 0.018 165); by night, under the green shade, deep bottle green
    /// (hue 165, the canvas oklch(0.186 0.037 166), the square oklch(0.327 0.039 166)). iOS's day
    /// square and block sit a step lighter and darker than the web's, as Studio's do. The vector's
    /// native column; ink is Studio's in each mode. The iOS-only tokens follow pink's recipe:
    /// Increase Contrast numbers in the theme's hue at Studio's ratios (light
    /// oklch(0.453 0.034 140): 6.5:1 on the canvas, 7.1:1 on the square; dark
    /// oklch(0.767 0.032 165): 8.9:1 on the canvas, 5.9:1 on the square), paper keys that are the
    /// board's square with a rim at Studio's ratio on the canvas (light oklch(0.514 0.031 140),
    /// 4.96:1; dark oklch(0.561 0.027 166), 4.03:1). The feature card is the web's feature panel
    /// face.
    public static let library = Theme(
        id: "library",
        nameKey: "settings.appearance.library",
        light: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0xEAF5E8),
                cell: RGBColor(0xFAFDF9),
                ink: Ground.studio.ink,
                gridLine: RGBColor(0xCAD9C7),
                number: RGBColor(0x738370)),
            board: BoardTokens(
                cell: RGBColor(0xFBFEFA),
                block: RGBColor(0x0C1612),
                gridLine: RGBColor(0xCAD9C7),
                number: RGBColor(0x738370),
                check: RGBColor(0xF5DAD6),
                // Ink 0x1D1B18 mixed 40% toward the square, Studio's step.
                graphite: RGBColor(0x767672)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xFBFEFA),
                block: RGBColor(0x0C1612),
                line: RGBColor(0xCAD9C7),
                terminalOpacity: Ground.studioSilhouette.terminalOpacity),
            numberIncreased: RGBColor(0x4C5B49),
            boardNumberIncreased: RGBColor(0x4C5B49),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0xFBFEFA), rim: RGBColor(0x5E6C5B),
                pressedInk: Ground.studioKeyPaper.pressedInk),
            featureCard: RGBColor(0xF6FBF4)),
        dark: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0x01180F),
                cell: RGBColor(0x062016),
                ink: Ground.observatory.ink,
                gridLine: RGBColor(0x0F291F),
                number: RGBColor(0x6A8176)),
            board: BoardTokens(
                cell: RGBColor(0x203B30),
                block: RGBColor(0x010704),
                gridLine: RGBColor(0x3B5549),
                number: RGBColor(0x9DB4A9),
                check: RGBColor(0x67333A),
                // Cool bone 0xE8EBF1 mixed 45% toward the square, Moonlight's step.
                graphite: RGBColor(0x8E9C9A)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0x9DB9AC),
                block: RGBColor(0x010704),
                line: RGBColor(0x82988E),
                terminalOpacity: Ground.observatorySilhouette.terminalOpacity),
            numberIncreased: RGBColor(0xA1BAAE),
            boardNumberIncreased: RGBColor(0xA1BAAE),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0x203B30), rim: RGBColor(0x667A71),
                pressedInk: Ground.observatoryKeyPaper.pressedInk),
            featureCard: RGBColor(0x0F291F)))

    /// Blueprint: drafting vellum by day, pale cyan paper (OKLCH hue 222, the canvas
    /// oklch(0.958 0.022 222)) with blocks inked in Prussian blue, oklch(0.255 0.060 255); by
    /// night, Prussian (hue 245): a room deeper than Moonlight's (the canvas
    /// oklch(0.150 0.038 246)), blue-black ink blocks oklch(0.111 0.060 264) and a cyan drafting
    /// lattice, oklch(0.439 0.075 222). iOS's day square and block sit a step lighter and darker
    /// than the web's, as Studio's do. The vector's native column; ink is Studio's in each mode.
    /// The iOS-only tokens follow pink's recipe: Increase Contrast numbers (light
    /// oklch(0.453 0.037 222): 6.5:1 on the canvas, 7.0:1 on the square; dark
    /// oklch(0.751 0.045 244): 8.9:1 on the canvas, 5.8:1 on the square) and key rims at Studio's
    /// ratio on the canvas (light oklch(0.514 0.034 221), 4.97:1; dark oklch(0.548 0.039 245),
    /// 4.05:1). The feature card is the web's feature panel face.
    public static let blueprint = Theme(
        id: "blueprint",
        nameKey: "settings.appearance.blueprint",
        light: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0xE2F5FC),
                cell: RGBColor(0xF9FDFF),
                ink: Ground.studio.ink,
                gridLine: RGBColor(0xBAD7E2),
                number: RGBColor(0x66838E)),
            board: BoardTokens(
                cell: RGBColor(0xF3FCFF),
                block: RGBColor(0x0C233F),
                gridLine: RGBColor(0xBAD7E2),
                number: RGBColor(0x66838E),
                check: RGBColor(0xF5DAD6),
                // Ink 0x1D1B18 mixed 40% toward the square, Studio's step.
                graphite: RGBColor(0x737574)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xF3FCFF),
                block: RGBColor(0x0C233F),
                line: RGBColor(0xBAD7E2),
                terminalOpacity: Ground.studioSilhouette.terminalOpacity),
            numberIncreased: RGBColor(0x3F5B65),
            boardNumberIncreased: RGBColor(0x3F5B65),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0xF3FCFF), rim: RGBColor(0x526C75),
                pressedInk: Ground.studioKeyPaper.pressedInk),
            featureCard: RGBColor(0xF2FBFE)),
        dark: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0x000C1A),
                cell: RGBColor(0x001425),
                ink: Ground.observatory.ink,
                gridLine: RGBColor(0x041D30),
                number: RGBColor(0x657E94)),
            board: BoardTokens(
                cell: RGBColor(0x1B354A),
                block: RGBColor(0x00021A),
                gridLine: RGBColor(0x125B70),
                number: RGBColor(0x99B2C1),
                check: RGBColor(0x67333A),
                // Cool bone 0xE8EBF1 mixed 45% toward the square, Moonlight's step.
                graphite: RGBColor(0x8C99A6)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xAFCDD7),
                block: RGBColor(0x00021A),
                line: RGBColor(0x84A4B1),
                terminalOpacity: Ground.observatorySilhouette.terminalOpacity),
            numberIncreased: RGBColor(0x97B2C9),
            boardNumberIncreased: RGBColor(0x97B2C9),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0x1B354A), rim: RGBColor(0x5E7487),
                pressedInk: Ground.observatoryKeyPaper.pressedInk),
            featureCard: RGBColor(0x041D30)))

    /// Straw: a pale straw room by day (OKLCH hue 97, the canvas oklch(0.955 0.045 97)), a
    /// dark olive night (hue 112, the canvas oklch(0.19 0.035 112)). Hidden until this device
    /// unlocks it. The day square stays near white, oklch(0.996 0.008 99): the web's gold cursor
    /// keeps 95% of its distance from the paper only at chroma 0.008 or under, and iOS keeps the
    /// same square so the board reads alike everywhere. The night square is a grey olive,
    /// oklch(0.316 0.019 112), low in chroma for the same lamp. The vector's native column; ink
    /// is Studio's in each mode. The iOS-only tokens follow pink's recipe: Increase Contrast
    /// numbers in the theme's hue at Studio's ratios (light oklch(0.44 0.041 97): 6.8:1 on the
    /// canvas, 7.6:1 on the card and the square; dark oklch(0.76 0.031 113): 8.6:1, 8.0:1, 6.0:1),
    /// paper keys that are the board's square with a rim at Studio's ratio on the canvas (light
    /// oklch(0.51 0.035 97), 5.0:1; dark oklch(0.56 0.036 113), 4.05:1). The feature card is the
    /// web's feature panel face.
    public static let straw = Theme(
        id: "straw",
        nameKey: "settings.appearance.straw",
        light: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0xF8F1CF),
                cell: RGBColor(0xFFFDF5),
                ink: Ground.studio.ink,
                gridLine: RGBColor(0xDED6B1),
                number: RGBColor(0x847C5A)),
            board: BoardTokens(
                cell: RGBColor(0xFFFEF8),
                block: RGBColor(0x1B1A17),
                gridLine: RGBColor(0xDED6B1),
                number: RGBColor(0x847C5A),
                check: RGBColor(0xF5DAD6),
                // Ink 0x1D1B18 mixed 40% toward the straw square, Studio's step.
                graphite: RGBColor(0x777672)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xFFFEF8),
                block: RGBColor(0x1B1A17),
                line: RGBColor(0xDED6B1),
                terminalOpacity: Ground.studioSilhouette.terminalOpacity),
            numberIncreased: RGBColor(0x595339),
            boardNumberIncreased: RGBColor(0x595339),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0xFFFEF8), rim: RGBColor(0x6C6750),
                pressedInk: Ground.studioKeyPaper.pressedInk),
            featureCard: RGBColor(0xFFFEF8)),
        dark: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0x141503),
                cell: RGBColor(0x1B1D06),
                ink: Ground.observatory.ink,
                gridLine: RGBColor(0x252612),
                number: RGBColor(0x7C7E68)),
            board: BoardTokens(
                cell: RGBColor(0x323328),
                block: RGBColor(0x030302),
                gridLine: RGBColor(0x4F5239),
                number: RGBColor(0xA8AA95),
                check: RGBColor(0x67333A),
                // Cool bone 0xE8EBF1 mixed 45% toward the olive square, Moonlight's step.
                graphite: RGBColor(0x969897)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xA1A48F),
                block: RGBColor(0x050503),
                line: RGBColor(0x8C8E7B),
                terminalOpacity: Ground.observatorySilhouette.terminalOpacity),
            numberIncreased: RGBColor(0xB0B39D),
            boardNumberIncreased: RGBColor(0xB0B39D),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0x323328), rim: RGBColor(0x757860),
                pressedInk: Ground.observatoryKeyPaper.pressedInk),
            featureCard: RGBColor(0x25260E)),
        hidden: true)

    /// Umber: a coffee-pale room by day (OKLCH hue 70, the canvas oklch(0.957 0.036 70)), a deep
    /// chocolate night (hue 48, the canvas oklch(0.19 0.032 48)). Hidden until this device
    /// unlocks it. The day square is a warm near white, oklch(0.990 0.007 68), the most chroma
    /// the web's gold cursor allows; the night square oklch(0.318 0.026 48). The vector's native
    /// column; ink is Studio's in each mode. The iOS-only tokens follow pink's recipe: Increase
    /// Contrast numbers (light oklch(0.44 0.040 68): 6.8:1 on the canvas, 7.6:1 on the card and
    /// the square; dark oklch(0.76 0.030 48): 8.6:1, 8.0:1, 6.0:1) and key rims at Studio's
    /// ratio on the canvas (light oklch(0.51 0.035 72), 5.0:1; dark oklch(0.57 0.034 49),
    /// 4.07:1). The feature card is the web's feature panel face.
    public static let umber = Theme(
        id: "umber",
        nameKey: "settings.appearance.umber",
        light: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0xFFEDD7),
                cell: RGBColor(0xFFFCF8),
                ink: Ground.studio.ink,
                gridLine: RGBColor(0xE7CFB4),
                number: RGBColor(0x8F775D)),
            board: BoardTokens(
                cell: RGBColor(0xFFFBF7),
                block: RGBColor(0x1B1A17),
                gridLine: RGBColor(0xE7CFB4),
                number: RGBColor(0x8F775D),
                check: RGBColor(0xF5DAD6),
                // Ink 0x1D1B18 mixed 40% toward the umber square, Studio's step.
                graphite: RGBColor(0x777571)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xFFFBF7),
                block: RGBColor(0x1B1A17),
                line: RGBColor(0xE7CFB4),
                terminalOpacity: Ground.studioSilhouette.terminalOpacity),
            numberIncreased: RGBColor(0x624F3B),
            boardNumberIncreased: RGBColor(0x624F3B),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0xFFFBF7), rim: RGBColor(0x746451),
                pressedInk: Ground.studioKeyPaper.pressedInk),
            featureCard: RGBColor(0xFFFBF7)),
        dark: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0x1F0F07),
                cell: RGBColor(0x28160D),
                ink: Ground.observatory.ink,
                gridLine: RGBColor(0x321F16),
                number: RGBColor(0x8B776D)),
            board: BoardTokens(
                cell: RGBColor(0x3E2E27),
                block: RGBColor(0x040202),
                gridLine: RGBColor(0x604A3E),
                number: RGBColor(0xBAA69C),
                check: RGBColor(0x67333A),
                // Cool bone 0xE8EBF1 mixed 45% toward the chocolate square, Moonlight's step.
                graphite: RGBColor(0x9C9696)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xB29C92),
                block: RGBColor(0x060303),
                line: RGBColor(0x9B877E),
                terminalOpacity: Ground.observatorySilhouette.terminalOpacity),
            numberIncreased: RGBColor(0xC2ACA1),
            boardNumberIncreased: RGBColor(0xC2ACA1),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0x3E2E27), rim: RGBColor(0x887165),
                pressedInk: Ground.observatoryKeyPaper.pressedInk),
            featureCard: RGBColor(0x331F15)),
        hidden: true)

    /// OLED: a night-only look (the vector's `modes: ["dark"]`), the Moonlight board on true
    /// black. The canvas and the blocks are #000000; the card a breath above it, #0B0C10
    /// (oklch(0.135 0.006 265)); the squares, lattice, numbers, check coat and pencil are
    /// Observatory's, so the board reads as it always has (the squares lift 1.72:1 off the
    /// black). Its `light` is Studio's and never painted: a night-only theme never resolves for
    /// the day. Increase Contrast numbers are Observatory's (10.4:1 on the black, 5.7:1 on the
    /// square); the key rim sits at Studio's ratio on the black, oklch(0.53 0.012 262), 4.04:1.
    /// The feature card is Observatory's.
    public static let oled = Theme(
        id: "oled",
        nameKey: "settings.appearance.oled",
        light: Theme.studio.light,
        dark: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0x000000),
                cell: RGBColor(0x0B0C10),
                ink: Ground.observatory.ink,
                gridLine: RGBColor(0x1A1D23),
                number: RGBColor(0x70757E)),
            board: BoardTokens(
                cell: Ground.observatoryBoard.cell,
                block: RGBColor(0x000000),
                gridLine: Ground.observatoryBoard.gridLine,
                number: Ground.observatoryBoard.number,
                check: Ground.observatoryBoard.check,
                graphite: Ground.observatoryBoard.graphite),
            silhouette: SilhouetteTokens(
                open: Ground.observatorySilhouette.open,
                block: RGBColor(0x000000),
                line: Ground.observatorySilhouette.line,
                terminalOpacity: Ground.observatorySilhouette.terminalOpacity),
            numberIncreased: Ground.observatoryNumberIncreased,
            boardNumberIncreased: Ground.observatoryBoardNumberIncreased,
            keyPaper: KeyPaperTokens(
                fill: Ground.observatoryBoard.cell, rim: RGBColor(0x696D74),
                pressedInk: Ground.observatoryKeyPaper.pressedInk),
            featureCard: RGBColor(0x1A1915)),
        modes: [.dark])

    /// Dusk: a night-only look (the vector's `modes: ["dark"]`), the bedside lamp. A dim warm room
    /// with no blue in the paper (OKLCH hue 60, the canvas oklch(0.165 0.020 57)), the square a
    /// low-chroma warm grey, oklch(0.321 0.018 60), so the gold keeps its distance. Its `light` is
    /// Studio's and never painted. Increase Contrast numbers oklch(0.757 0.018 62) (8.9:1 on the
    /// canvas, 5.8:1 on the square); the key rim oklch(0.554 0.017 64), 4.04:1 on the canvas,
    /// Studio's ratio. The feature card is the web's feature panel face.
    public static let dusk = Theme(
        id: "dusk",
        nameKey: "settings.appearance.dusk",
        light: Theme.studio.light,
        dark: ThemePaper(
            ground: GroundTokens(
                canvas: RGBColor(0x150C06),
                cell: RGBColor(0x1D130C),
                ink: Ground.observatory.ink,
                gridLine: RGBColor(0x261C15),
                number: RGBColor(0x837970)),
            board: BoardTokens(
                cell: RGBColor(0x3A312A),
                block: RGBColor(0x060402),
                gridLine: RGBColor(0x574C43),
                number: RGBColor(0xB8A597),
                check: RGBColor(0x67333A),
                // Cool bone 0xE8EBF1 mixed 45% toward the square, Moonlight's step.
                graphite: RGBColor(0x9A9797)),
            silhouette: SilhouetteTokens(
                open: RGBColor(0xC3B19D),
                block: RGBColor(0x070403),
                line: RGBColor(0xA29282),
                terminalOpacity: Ground.observatorySilhouette.terminalOpacity),
            numberIncreased: RGBColor(0xB9AEA5),
            boardNumberIncreased: RGBColor(0xB9AEA5),
            keyPaper: KeyPaperTokens(
                fill: RGBColor(0x3A312A), rim: RGBColor(0x7A7169),
                pressedInk: Ground.observatoryKeyPaper.pressedInk),
            featureCard: RGBColor(0x261C15)),
        modes: [.dark])
}
