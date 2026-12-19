// Values no theme moves that the theme floors measure against (vectors/themes floors.json operands).
// Held here so ThemeVectorTests in this module reads the same source :ui paints from.
package crossy.design

/** The analysis surface's gold for lines and marks, paired per mode (ID-8): the momentum curve, the
 *  check vote's hold ring and card accent. :ui reads it as AnalysisPalette.gold; floors.json calls it
 *  `$primary`. Brighter by night, where a muted gold would sink into the void. */
object AnalysisGold {
    fun line(isDark: Boolean): RGBColor = if (isDark) RGBColor(0xC6A24E) else RGBColor(0xA6812F)
}

/** The coats a person's colour lays over the open square. :ui reads them through BoardMarkStyle;
 *  floors.json's `$coat` is a friend's square under the tint style. */
object MarkCoats {
    /** A friend's square under the tint style: their colour at 0.12. */
    const val TINT_TEAMMATE: Float = 0.12f
}
