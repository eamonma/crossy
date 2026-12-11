package crossy.ui

import crossy.design.Motion
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The loading bars' clock (docs/design/loading.md rules 5 and 7), a pure function of the time since
// the region first stood: the bars hold transparent through the wait, fade in, and only then does the
// sheen start to sweep. Read off real frame times, never the animator scale, so the wait still holds
// when the system's animations are off (a fast response never flashes a skeleton either way).

class SkeletonTimingTests {
    private val delay = Motion.Loading.barDelayMs.toLong()
    private val fade = Motion.Loading.barFadeMs.toLong()
    private val period = Motion.Loading.sheenPeriodMs.toLong()

    @Test
    fun theBarsHoldTransparentThroughTheWait_loadingRule5() {
        assertEquals(0f, SkeletonTiming.barAlpha(0))
        assertEquals(0f, SkeletonTiming.barAlpha(delay - 1))
        assertEquals(0f, SkeletonTiming.barAlpha(delay))
    }

    @Test
    fun theBarsFadeInOverTheFadeThenStand_loadingRule5() {
        val mid = SkeletonTiming.barAlpha(delay + fade / 2)
        assertTrue(mid > 0f && mid < 1f, "mid-fade is partway ($mid)")
        assertTrue(SkeletonTiming.barAlpha(delay + fade / 4) < mid, "the fade only rises")
        assertEquals(1f, SkeletonTiming.barAlpha(delay + fade))
        assertEquals(1f, SkeletonTiming.barAlpha(delay + fade + 60_000))
    }

    @Test
    fun theSheenWaitsForTheBarsThenRepeatsOnItsPeriod_loadingRule7() {
        assertEquals(0f, SkeletonTiming.sheenPhase(0))
        assertEquals(0f, SkeletonTiming.sheenPhase(delay))
        val quarter = SkeletonTiming.sheenPhase(delay + period / 4)
        assertEquals(0.25f, quarter, 1e-4f)
        assertEquals(quarter, SkeletonTiming.sheenPhase(delay + period + period / 4), 1e-4f)
    }

    @Test
    fun theSheenEntersAndLeavesFullyOffTheRegion_loadingRule7() {
        // The band starts wholly before the region's leading edge and ends wholly past its far edge,
        // so a sweep never pops into view mid-region.
        val span = 400f
        val band = 120f
        assertTrue(SkeletonTiming.sheenCenter(0f, span, band) + band / 2 <= 0f)
        assertTrue(SkeletonTiming.sheenCenter(1f, span, band) - band / 2 >= span)
        assertTrue(SkeletonTiming.sheenCenter(0.5f, span, band) in 0f..span)
    }
}
