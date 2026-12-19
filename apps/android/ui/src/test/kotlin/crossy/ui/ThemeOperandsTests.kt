package crossy.ui

import crossy.design.AnalysisGold
import crossy.design.MarkCoats
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

// ThemeVectorTests (in :design, where CI runs it) measures the theme floors' `$primary` and `$coat`
// from :design's AnalysisGold and MarkCoats. This pins that :ui paints from those same values, so
// the floors measure what is on screen.
class ThemeOperandsTests {
    @Test
    fun theGoldTheFloorsMeasureIsTheGoldThePanelPaints_ID8() {
        for (ground in GridGround.entries) assertEquals(AnalysisGold.line(ground.isDark), AnalysisPalette.gold(ground), "$ground")
    }

    @Test
    fun theCoatTheFloorsMeasureIsAFriendsSquareUnderTheTint_ID8() {
        assertEquals(MarkCoats.TINT_TEAMMATE, BoardMarkStyle.TINT.teammateAlpha)
    }
}
