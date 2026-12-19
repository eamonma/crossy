// The looks a person can choose in Settings, Colors (vectors/themes; twin of
// apps/ios/Sources/CrossyDesign/Themes.swift). A theme picks the paper both modes are drawn on:
// the grounds and surfaces, the board's squares, and the room-card silhouette. Light and dark still
// follow the device. Ink, gold, the functional hues, the roster, Crosstopher and the icon never move
// with a theme. Adding one is one entry in [Theme.all]; ThemeVectorTests (this module's tests) fails until it
// matches vectors/themes/themes.json and meets every floor in floors.json.
package crossy.design

/** One mode of a theme: the surfaces, the solving board and the room-card face. */
data class ThemeLook(
    val ground: GroundTokens,
    val board: BoardTokens,
    val silhouette: SilhouetteTokens,
)

/** A look in light and dark. [id] is what the device stores; [nameKey] is its name's copy key in
 *  copy/settings.yaml (the Colors page lists it by that name). */
data class Theme(
    val id: String,
    val nameKey: String,
    val light: ThemeLook,
    val dark: ThemeLook,
) {
    /** This theme's look in the device's mode. */
    fun look(isDark: Boolean): ThemeLook = if (isDark) dark else light

    companion object {
        /** Studio: bone by day, Moonlight by night. Today's values, unchanged. */
        val studio = Theme(
            id = "studio",
            nameKey = "settings.appearance.studio",
            light = ThemeLook(Ground.studio, Ground.studioBoard, Ground.studioSilhouette),
            dark = ThemeLook(Ground.observatory, Ground.observatoryBoard, Ground.observatorySilhouette),
        )

        /** Crossy pink: rose plaster by day, a berry night by moonlight (apps/web/TOKENS.md
         *  "Palettes"). Ink is Studio's; the surface block follows the silhouette's; the pencil is
         *  the ink thinned toward the pink square as Studio's is toward white (60 percent by day, 55
         *  by night). The done dims are Studio's. */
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
            ),
        )

        /** Every theme, in the order the Colors page lists them. Studio first: it is the default and
         *  the baseline the vector's kept floors measure against. */
        val all: List<Theme> = listOf(studio, pink)

        /** The theme a stored id names. An absent or unknown id (a build that dropped it) reads as
         *  Studio. Ids compare bytewise (INV-1). */
        fun byId(id: String?): Theme = all.firstOrNull { it.id == id } ?: studio
    }
}
