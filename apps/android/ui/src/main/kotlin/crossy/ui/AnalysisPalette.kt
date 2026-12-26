// The room's one warm note, a gold paired per ground (ID-8): the check vote's hold ring and card
// accent, and the ring a completed hold lights. Every other chrome emphasis is achromatic (DESIGN.md
// section 3). Tuned to hold on bone and on void, so neither ground washes the accent out. A plain
// RGBColor, so the palette pins the same on any surface; :ui maps to Compose Color at the draw site.

package crossy.ui

import crossy.design.AnalysisGold
import crossy.design.RGBColor

object AnalysisPalette {
    /** The gold for lines and marks. Brighter on the dark ground, where a muted gold would sink into
     *  the void. */
    fun gold(ground: GridGround): RGBColor = AnalysisGold.line(ground.isDark)
}
