// The looks a person can choose in Settings, Colors (vectors/themes; twin of
// apps/ios/Sources/CrossyDesign/Themes.swift). A theme picks the paper both modes are drawn on:
// the grounds and surfaces, the board's squares, and the room-card silhouette. Light and dark still
// follow the device. Ink, gold, the functional hues, the roster, Crosstopher and the icon never move
// with a theme. Adding one is one entry in [Theme.all]; ThemeVectorTests in :ui fails until it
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

        /** Every theme, in the order the Colors page lists them. Studio first: it is the default and
         *  the baseline the vector's kept floors measure against. */
        val all: List<Theme> = listOf(studio)

        /** The theme a stored id names. An absent or unknown id (a build that dropped it) reads as
         *  Studio. Ids compare bytewise (INV-1). */
        fun byId(id: String?): Theme = all.firstOrNull { it.id == id } ?: studio
    }
}
