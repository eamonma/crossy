// The looks a person can choose in Settings, Colours (vectors/themes; twin of
// apps/ios/Sources/CrossyDesign/Themes.swift). A theme picks the paper a mode is drawn on: the
// grounds and surfaces, the board's squares, and the room-card silhouette. A person picks one theme
// for the day and one for the night; Appearance (System, Light, Dark) picks which applies. A theme
// offers light, dark or both (the vector's `modes`), and a hidden one is listed only once the device
// has unlocked hidden themes. Ink, gold, the functional hues, the roster, Crosstopher and the icon
// never move with a theme. Adding one is one entry in [Theme.all]; ThemeVectorTests (this module's tests) fails until it
// matches vectors/themes/themes.json and meets every floor in floors.json.
package crossy.design

/** One mode of a theme: the surfaces, the solving board and the room-card silhouette, plus
 *  [cardFace], Android's own: the filled Card container (M3 surfaceContainerHighest) the room and
 *  library cards wear. vectors/themes has no native role for it (iOS cards sit on the ground's cell),
 *  so it is pinned here and by SilhouetteContrastTests, not by the vector. */
data class ThemeLook(
    val ground: GroundTokens,
    val board: BoardTokens,
    val silhouette: SilhouetteTokens,
    val cardFace: RGBColor,
)

/** A look in the modes it offers. [id] is what the device stores; [nameKey] is its name's copy key
 *  in copy/settings.yaml (the Colours page lists it by that name). [light] or [dark] is null for a
 *  mode the theme does not offer (OLED has no day). [hidden] keeps it off the pickers until the
 *  device unlocks hidden themes; chosen, it paints like any other. */
data class Theme(
    val id: String,
    val nameKey: String,
    val light: ThemeLook?,
    val dark: ThemeLook?,
    val hidden: Boolean = false,
) {
    init {
        require(light != null || dark != null) { "$id offers no mode" }
    }

    /** Whether this theme has a look for [isDark]'s mode, and so is listed in that mode's picker. */
    fun offers(isDark: Boolean): Boolean = (if (isDark) dark else light) != null

    /** This theme's look in a mode it offers. Resolve a stored id through [forMode], which never
     *  hands back a theme for a mode it does not offer. */
    fun look(isDark: Boolean): ThemeLook =
        requireNotNull(if (isDark) dark else light) { "$id offers no ${if (isDark) "dark" else "light"} look" }

    companion object {
        /** Studio: bone by day, Moonlight by night. Today's values, unchanged. */
        val studio = Theme(
            id = "studio",
            nameKey = "settings.appearance.studio",
            // The card faces are Crossy's grey (owner ruling 2026-12-19), in place of Material's
            // lavender baseline (#E6E0E9, #36343B): sand by day, OKLCH L 0.915 C 0.007 H 97, the hue of
            // the canvas; Moonlight by night, L 0.330 C 0.014 H 274. Each keeps the lightness the
            // lavender had, so a card lifts off the room by the step every theme's face is set from.
            light = ThemeLook(Ground.studio, Ground.studioBoard, Ground.studioSilhouette, cardFace = RGBColor(0xE4E3DE)),
            dark = ThemeLook(Ground.observatory, Ground.observatoryBoard, Ground.observatorySilhouette, cardFace = RGBColor(0x33353D)),
        )

        /** Crossy pink: rose plaster by day, a berry night by moonlight (apps/web/TOKENS.md
         *  "Palettes"). Ink is Studio's; the surface block follows the silhouette's; the pencil is
         *  the ink thinned toward the pink square as Studio's is toward white (60 percent by day, 55
         *  by night). The done dims are Studio's. The card faces are Android's own (see ThemeLook). */
        val pink = Theme(
            id = "pink",
            nameKey = "settings.appearance.pink",
            light = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0xFFEEEF),
                    cell = RGBColor(0xFFFCFC),
                    ink = Ground.studio.ink,
                    block = RGBColor(0x1B1A17),
                    gridLine = RGBColor(0xEFCCCF),
                    number = RGBColor(0x997175),
                ),
                board = BoardTokens(
                    cell = RGBColor(0xFFF9FA),
                    block = RGBColor(0x1B1A17),
                    gridLine = RGBColor(0xEFCCCF),
                    number = RGBColor(0x997175),
                    check = RGBColor(0xF5DAD6),
                    graphite = RGBColor(0x777472),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xFFF9FA),
                    block = RGBColor(0x1B1A17),
                    line = RGBColor(0xEFCCCF),
                    terminalOpacity = Ground.studioSilhouette.terminalOpacity,
                ),
                // Rose, OKLCH L 0.918 C 0.028 H 12: Studio's face sits 0.044 darker than its canvas,
                // and this one sits the same step under the pink canvas (1.15:1 off it, as Studio's).
                cardFace = RGBColor(0xF6DDDF),
            ),
            dark = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0x210C16),
                    cell = RGBColor(0x29121E),
                    ink = Ground.observatory.ink,
                    block = RGBColor(0x080305),
                    gridLine = RGBColor(0x381F2B),
                    number = RGBColor(0x8F727F),
                ),
                board = BoardTokens(
                    cell = RGBColor(0x472E3A),
                    block = RGBColor(0x0A0306),
                    gridLine = RGBColor(0x634553),
                    number = RGBColor(0xB99FAB),
                    check = RGBColor(0x67333A),
                    graphite = RGBColor(0xA0969F),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xB399A4),
                    block = RGBColor(0x080305),
                    line = RGBColor(0x9B858F),
                    terminalOpacity = Ground.observatorySilhouette.terminalOpacity,
                ),
                // Berry, OKLCH L 0.346 C 0.035 H 350: Observatory's face sits 0.155 above its
                // canvas, and this one the same step over the berry night (1.59:1 off it).
                cardFace = RGBColor(0x48323C),
            ),
        )

        /** Library: the reading room by day, pale sage (OKLCH H 140) round a board that stays paper, blocks
         *  in bottle green; by night, under the green shade, deep bottle green (H 165) with the gold lamp
         *  on it. Ink and the check coats are Studio's; the pencil is the ink thinned toward the square.
         *  The card faces are Android's own (see ThemeLook). */
        val library = Theme(
            id = "library",
            nameKey = "settings.appearance.library",
            light = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0xEAF5E8),
                    cell = RGBColor(0xFAFDF9),
                    ink = Ground.studio.ink,
                    block = RGBColor(0x0C1612),
                    gridLine = RGBColor(0xCAD9C7),
                    number = RGBColor(0x738370),
                ),
                board = BoardTokens(
                    cell = RGBColor(0xFBFEFA),
                    block = RGBColor(0x0C1612),
                    gridLine = RGBColor(0xCAD9C7),
                    number = RGBColor(0x738370),
                    check = RGBColor(0xF5DAD6),
                    graphite = RGBColor(0x767672),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xFBFEFA),
                    block = RGBColor(0x0C1612),
                    line = RGBColor(0xCAD9C7),
                    terminalOpacity = Ground.studioSilhouette.terminalOpacity,
                ),
                // Sage, OKLCH L 0.915 C 0.023 H 141: Studio's step under the canvas.
                cardFace = RGBColor(0xDBE7D9),
            ),
            dark = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0x01180F),
                    cell = RGBColor(0x062016),
                    ink = Ground.observatory.ink,
                    block = RGBColor(0x010704),
                    gridLine = RGBColor(0x0F291F),
                    number = RGBColor(0x6A8176),
                ),
                board = BoardTokens(
                    cell = RGBColor(0x203B30),
                    block = RGBColor(0x010704),
                    gridLine = RGBColor(0x3B5549),
                    number = RGBColor(0x9DB4A9),
                    check = RGBColor(0x67333A),
                    graphite = RGBColor(0x8E9C9A),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0x9DB9AC),
                    block = RGBColor(0x010704),
                    line = RGBColor(0x82988E),
                    terminalOpacity = Ground.observatorySilhouette.terminalOpacity,
                ),
                // Bottle green, OKLCH L 0.343 C 0.038 H 166: Observatory's step over the night.
                cardFace = RGBColor(0x253F34),
            ),
        )

        /** Blueprint: drafting vellum by day, pale cyan (OKLCH H 222) with blocks inked in Prussian blue (H
         *  255); by night, Prussian (H 245), a room deeper than Moonlight's, blue-black ink blocks and a
         *  cyan drafting lattice. Ink and the check coats are Studio's; the pencil is the ink thinned
         *  toward the square. The card faces are Android's own (see ThemeLook). */
        val blueprint = Theme(
            id = "blueprint",
            nameKey = "settings.appearance.blueprint",
            light = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0xE2F5FC),
                    cell = RGBColor(0xF9FDFF),
                    ink = Ground.studio.ink,
                    block = RGBColor(0x0C233F),
                    gridLine = RGBColor(0xBAD7E2),
                    number = RGBColor(0x66838E),
                ),
                board = BoardTokens(
                    cell = RGBColor(0xF3FCFF),
                    block = RGBColor(0x0C233F),
                    gridLine = RGBColor(0xBAD7E2),
                    number = RGBColor(0x66838E),
                    check = RGBColor(0xF5DAD6),
                    graphite = RGBColor(0x737574),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xF3FCFF),
                    block = RGBColor(0x0C233F),
                    line = RGBColor(0xBAD7E2),
                    terminalOpacity = Ground.studioSilhouette.terminalOpacity,
                ),
                // Vellum, OKLCH L 0.915 C 0.025 H 223: Studio's step under the canvas.
                cardFace = RGBColor(0xD2E7EF),
            ),
            dark = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0x000C1A),
                    cell = RGBColor(0x001425),
                    ink = Ground.observatory.ink,
                    block = RGBColor(0x00021A),
                    gridLine = RGBColor(0x041D30),
                    number = RGBColor(0x657E94),
                ),
                board = BoardTokens(
                    cell = RGBColor(0x1B354A),
                    block = RGBColor(0x00021A),
                    gridLine = RGBColor(0x125B70),
                    number = RGBColor(0x99B2C1),
                    check = RGBColor(0x67333A),
                    graphite = RGBColor(0x8C99A6),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xAFCDD7),
                    block = RGBColor(0x00021A),
                    line = RGBColor(0x84A4B1),
                    terminalOpacity = Ground.observatorySilhouette.terminalOpacity,
                ),
                // Prussian, OKLCH L 0.304 C 0.038 H 245: Observatory's step over the night.
                cardFace = RGBColor(0x1E3141),
            ),
        )

        /** Straw: a pale straw room by day (OKLCH H 97) round a board that stays paper-white, since
         *  the web's gold cursor must stay unmistakable on it (the vector's `gold.cursor-off-the-paper`
         *  caps the square at chroma 0.008); a dark olive night (H 112). Hidden until unlocked. Ink and
         *  the check coats are Studio's; the pencil is the ink thinned toward the square. */
        val straw = Theme(
            id = "straw",
            nameKey = "settings.appearance.straw",
            hidden = true,
            light = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0xF8F1CF),
                    cell = RGBColor(0xFFFDF5),
                    ink = Ground.studio.ink,
                    block = RGBColor(0x1B1A17),
                    gridLine = RGBColor(0xDED6B1),
                    number = RGBColor(0x847C5A),
                ),
                board = BoardTokens(
                    cell = RGBColor(0xFFFEF8),
                    block = RGBColor(0x1B1A17),
                    gridLine = RGBColor(0xDED6B1),
                    number = RGBColor(0x847C5A),
                    check = RGBColor(0xF5DAD6),
                    graphite = RGBColor(0x777672),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xFFFEF8),
                    block = RGBColor(0x1B1A17),
                    line = RGBColor(0xDED6B1),
                    terminalOpacity = Ground.studioSilhouette.terminalOpacity,
                ),
                // Straw, OKLCH L 0.911 C 0.039 H 96: Studio's step under the straw canvas.
                cardFace = RGBColor(0xE9E2C5),
            ),
            dark = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0x141503),
                    cell = RGBColor(0x1B1D06),
                    ink = Ground.observatory.ink,
                    block = RGBColor(0x050503),
                    gridLine = RGBColor(0x252612),
                    number = RGBColor(0x7C7E68),
                ),
                board = BoardTokens(
                    cell = RGBColor(0x323328),
                    block = RGBColor(0x030302),
                    gridLine = RGBColor(0x4F5239),
                    number = RGBColor(0xA8AA95),
                    check = RGBColor(0x67333A),
                    graphite = RGBColor(0x969897),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xA1A48F),
                    block = RGBColor(0x050503),
                    line = RGBColor(0x8C8E7B),
                    terminalOpacity = Ground.observatorySilhouette.terminalOpacity,
                ),
                // Olive, OKLCH L 0.345 C 0.031 H 113: Observatory's step over the olive night.
                cardFace = RGBColor(0x393B28),
            ),
        )

        /** Umber: a pale coffee room by day (OKLCH H 70) round a near-white board, held there by
         *  the same gold cursor floor; a deep chocolate night (H 48). Hidden until unlocked. Ink and the
         *  check coats are Studio's; the pencil is the ink thinned toward the square. */
        val umber = Theme(
            id = "umber",
            nameKey = "settings.appearance.umber",
            hidden = true,
            light = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0xFFEDD7),
                    cell = RGBColor(0xFFFCF8),
                    ink = Ground.studio.ink,
                    block = RGBColor(0x1B1A17),
                    gridLine = RGBColor(0xE7CFB4),
                    number = RGBColor(0x8F775D),
                ),
                board = BoardTokens(
                    cell = RGBColor(0xFFFBF7),
                    block = RGBColor(0x1B1A17),
                    gridLine = RGBColor(0xE7CFB4),
                    number = RGBColor(0x8F775D),
                    check = RGBColor(0xF5DAD6),
                    graphite = RGBColor(0x777571),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xFFFBF7),
                    block = RGBColor(0x1B1A17),
                    line = RGBColor(0xE7CFB4),
                    terminalOpacity = Ground.studioSilhouette.terminalOpacity,
                ),
                // Coffee, OKLCH L 0.912 C 0.033 H 72: Studio's step under the coffee canvas.
                cardFace = RGBColor(0xF0DFCB),
            ),
            dark = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0x1F0F07),
                    cell = RGBColor(0x28160D),
                    ink = Ground.observatory.ink,
                    block = RGBColor(0x060303),
                    gridLine = RGBColor(0x321F16),
                    number = RGBColor(0x8B776D),
                ),
                board = BoardTokens(
                    cell = RGBColor(0x3E2E27),
                    block = RGBColor(0x040202),
                    gridLine = RGBColor(0x604A3E),
                    number = RGBColor(0xBAA69C),
                    check = RGBColor(0x67333A),
                    graphite = RGBColor(0x9C9696),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xB29C92),
                    block = RGBColor(0x060303),
                    line = RGBColor(0x9B877E),
                    terminalOpacity = Ground.observatorySilhouette.terminalOpacity,
                ),
                // Chocolate, OKLCH L 0.344 C 0.032 H 47: Observatory's step over the chocolate night.
                cardFace = RGBColor(0x47342B),
            ),
        )

        /** OLED: night only. True black behind everything, blocks included, with the Moonlight board
         *  unchanged on it (its slate squares lift 1.72:1 off the black), cards and hairlines a breath
         *  above black. Listed only in the night picker. */
        val oled = Theme(
            id = "oled",
            nameKey = "settings.appearance.oled",
            light = null,
            dark = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0x000000),
                    cell = RGBColor(0x0B0C10),
                    ink = Ground.observatory.ink,
                    block = RGBColor(0x000000),
                    gridLine = RGBColor(0x1A1D23),
                    number = RGBColor(0x70757E),
                ),
                board = BoardTokens(
                    cell = RGBColor(0x303640),
                    block = RGBColor(0x000000),
                    gridLine = RGBColor(0x474D59),
                    number = RGBColor(0x9FA6B3),
                    check = RGBColor(0x67333A),
                    graphite = RGBColor(0x959AA1),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0x9DA5B3),
                    block = RGBColor(0x000000),
                    line = RGBColor(0x878E9A),
                    terminalOpacity = Ground.observatorySilhouette.terminalOpacity,
                ),
                // Near black, OKLCH L 0.155 C 0.011 H 268: Observatory's step over true black.
                cardFace = RGBColor(0x0A0C11),
            ),
        )

        /** Dusk: night only, the bedside lamp. A dim warm room (OKLCH H 60) with no blue in the paper, the
         *  squares a low-chroma warm grey so the gold keeps its distance, the word and crossing an olive
         *  step on the web. Listed only in the night picker. */
        val dusk = Theme(
            id = "dusk",
            nameKey = "settings.appearance.dusk",
            light = null,
            dark = ThemeLook(
                ground = GroundTokens(
                    canvas = RGBColor(0x150C06),
                    cell = RGBColor(0x1D130C),
                    ink = Ground.observatory.ink,
                    block = RGBColor(0x070403),
                    gridLine = RGBColor(0x261C15),
                    number = RGBColor(0x837970),
                ),
                board = BoardTokens(
                    cell = RGBColor(0x3A312A),
                    block = RGBColor(0x060402),
                    gridLine = RGBColor(0x574C43),
                    number = RGBColor(0xB8A597),
                    check = RGBColor(0x67333A),
                    graphite = RGBColor(0x9A9797),
                ),
                silhouette = SilhouetteTokens(
                    open = RGBColor(0xC3B19D),
                    block = RGBColor(0x070403),
                    line = RGBColor(0xA29282),
                    terminalOpacity = Ground.observatorySilhouette.terminalOpacity,
                ),
                // Lamplit umber, OKLCH L 0.319 C 0.020 H 54: Observatory's step over the night.
                cardFace = RGBColor(0x3B3029),
            ),
        )

        /** Every theme, in the order the Colours page lists them. Studio first: it is the default and
         *  the baseline the vector's kept floors measure against. */
        val all: List<Theme> = listOf(studio, pink, library, blueprint, straw, umber, oled, dusk)

        /** The theme a stored id names. An absent or unknown id (a build that dropped it) reads as
         *  Studio. Ids compare bytewise (INV-1). */
        fun byId(id: String?): Theme = all.firstOrNull { it.id == id } ?: studio

        /** The theme a stored id paints in one mode: Studio when the id is unknown or names a theme
         *  that does not offer this mode (OLED by day). A hidden theme, once chosen, still paints. */
        fun forMode(id: String?, isDark: Boolean): Theme = byId(id).takeIf { it.offers(isDark) } ?: studio

        /** One mode's picker: every theme that offers the mode, hidden ones only once [unlocked]. A
         *  [current] hidden choice stays listed, so the check never sits on a theme the page hides. */
        fun listed(isDark: Boolean, unlocked: Boolean, current: Theme? = null): List<Theme> =
            all.filter { it.offers(isDark) && (!it.hidden || unlocked || it.id == current?.id) }
    }
}
