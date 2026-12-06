// The swipe test pad's verdict (design/settings/UX.md, "Swipe sensitivity"): truth by construction.
// The pad calls the real classifier with the real preset tuning, flick assist and its 2x cap
// included, and these cases pin the per-preset outcome for the representative swipes a person tries:
// short, diagonal, long and straight, and a short flick that flick assist rescues. The sweep at the
// end holds the verdict to the classifier itself, so the pad can never say "Counts" for a swipe the
// grid ignores. Ported case for case from apps/ios SwipePadVerdictTests.swift.

package crossy.ui

import crossy.ui.SwipePadVerdict.Outcome
import crossy.ui.SwipePadVerdict.Wedge
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class SwipePadVerdictTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun judge(
        dx: Float,
        dy: Float,
        preset: SwipeSensitivity,
        predicted: Pair<Float, Float>? = null,
    ): SwipePadVerdict {
        val translation = SwipeVector(dx, dy)
        val p = predicted?.let { SwipeVector(it.first, it.second) } ?: translation
        return SwipePadVerdict.judge(translation, p, preset.tuning)
    }

    @Test
    fun aLongStraightSwipe_countsOnEveryPreset_andLightsItsWedge_settingsUX() {
        for (preset in SwipeSensitivity.entries) {
            assertEquals(Outcome.Counts(SwipeIntent.NEXT_WORD, Wedge.RIGHT), judge(90f, 6f, preset).outcome)
            assertEquals(Outcome.Counts(SwipeIntent.PREVIOUS_WORD, Wedge.LEFT), judge(-90f, 6f, preset).outcome)
            assertEquals(Outcome.Counts(SwipeIntent.TOGGLE_DIRECTION, Wedge.UP), judge(4f, -90f, preset).outcome)
            assertEquals(Outcome.Counts(SwipeIntent.TOGGLE_DIRECTION, Wedge.DOWN), judge(4f, 90f, preset).outcome)
            assertFalse(judge(90f, 6f, preset).flickRescued)
        }
    }

    @Test
    fun aShortSwipe_countsOnlyOnRelaxed_settingsUX() {
        // 20 dp clears Relaxed's 16 dp floor and falls under Standard (24) and Precise (32).
        assertEquals(Outcome.Counts(SwipeIntent.NEXT_WORD, Wedge.RIGHT), judge(20f, 0f, SwipeSensitivity.RELAXED).outcome)
        assertEquals(Outcome.TooShort, judge(20f, 0f, SwipeSensitivity.STANDARD).outcome)
        assertEquals(Outcome.TooShort, judge(20f, 0f, SwipeSensitivity.PRECISE).outcome)
    }

    @Test
    fun aDiagonalSwipe_countsOnlyWhereTheRatioAllowsIt_settingsUX() {
        // 60 x 36 is a 1.67 ratio: inside Relaxed's 1.5, outside Standard's 2 and Precise's 2.5, and
        // long enough that the reason is the angle, not the length.
        assertEquals(Outcome.Counts(SwipeIntent.NEXT_WORD, Wedge.RIGHT), judge(60f, 36f, SwipeSensitivity.RELAXED).outcome)
        assertEquals(Outcome.TooDiagonal, judge(60f, 36f, SwipeSensitivity.STANDARD).outcome)
        assertEquals(Outcome.TooDiagonal, judge(60f, 36f, SwipeSensitivity.PRECISE).outcome)
    }

    @Test
    fun aShortFlick_isRescuedByFlickAssist_upToTheTwoTimesCap_settingsUX() {
        // 14 dp of real travel, a fast lift-off projecting 200 dp. The cap holds the carry to twice
        // the real travel (28 dp): enough for Relaxed and Standard, not for Precise's 32 dp floor.
        val relaxed = judge(14f, 0f, SwipeSensitivity.RELAXED, predicted = 200f to 0f)
        assertEquals(Outcome.Counts(SwipeIntent.NEXT_WORD, Wedge.RIGHT), relaxed.outcome)
        assertTrue(relaxed.flickRescued)
        assertEquals(28f, relaxed.carry?.dx ?: 0f, 1e-4f)
        assertEquals(0f, relaxed.carry?.dy ?: 1f, 1e-4f)

        val standard = judge(14f, 0f, SwipeSensitivity.STANDARD, predicted = 200f to 0f)
        assertEquals(Outcome.Counts(SwipeIntent.NEXT_WORD, Wedge.RIGHT), standard.outcome)
        assertTrue(standard.flickRescued)

        val precise = judge(14f, 0f, SwipeSensitivity.PRECISE, predicted = 200f to 0f)
        assertEquals(Outcome.TooShort, precise.outcome)
        assertFalse(precise.flickRescued)
    }

    @Test
    fun aTwitch_isNeverRescued_theCapBites_settingsUX() {
        // 6 dp with a huge projection: the cap allows 12 dp, under every floor.
        for (preset in SwipeSensitivity.entries) {
            val v = judge(6f, 0f, preset, predicted = 400f to 0f)
            assertEquals(Outcome.TooShort, v.outcome)
            assertFalse(v.flickRescued)
        }
    }

    @Test
    fun theVerdictAgreesWithTheRealClassifier_acrossASweep_settingsUX() {
        val values = listOf(-120f, -60f, -31f, -24f, -17f, -9f, 0f, 9f, 17f, 24f, 31f, 60f, 120f)
        val flicks = listOf(1f, 1.6f, 3f, 8f)
        for (preset in SwipeSensitivity.entries) {
            for (dx in values) {
                for (dy in values) {
                    for (k in flicks) {
                        val expected = SwipeClassifier.classify(
                            dx = dx, dy = dy, predictedDx = dx * k, predictedDy = dy * k,
                            isAcross = true, tuning = preset.tuning,
                        )
                        val verdict = SwipePadVerdict.judge(
                            SwipeVector(dx, dy), SwipeVector(dx * k, dy * k), preset.tuning,
                        )
                        assertEquals(expected, verdict.intent, "$preset ($dx, $dy) x$k")
                    }
                }
            }
        }
    }

    // The verdict line: which catalog key each outcome reads, with the preset named.

    @Test
    fun theVerdictLineReadsTheOutcome_withThePresetNamed_settingsCOPY() {
        val standard = SwipeSensitivity.STANDARD
        val verdicts = Copy.settings.solving.swipe.verdict
        assertEquals(verdicts.nextClue, ArrivalCopy.swipePadVerdictLine(judge(90f, 6f, standard), standard))
        assertEquals(verdicts.previousClue, ArrivalCopy.swipePadVerdictLine(judge(-90f, 6f, standard), standard))
        assertEquals(verdicts.directionSwitched, ArrivalCopy.swipePadVerdictLine(judge(4f, 90f, standard), standard))
        assertEquals(
            verdicts.tooShort(preset = Copy.settings.solving.swipe.standard),
            ArrivalCopy.swipePadVerdictLine(judge(20f, 0f, standard), standard),
        )
        assertEquals(
            verdicts.tooDiagonal(preset = Copy.settings.solving.swipe.precise),
            ArrivalCopy.swipePadVerdictLine(judge(60f, 36f, SwipeSensitivity.PRECISE), SwipeSensitivity.PRECISE),
        )
        assertEquals(
            verdicts.flicked(verdict = verdicts.nextClue),
            ArrivalCopy.swipePadVerdictLine(judge(14f, 0f, standard, predicted = 200f to 0f), standard),
        )
    }

    // The grid and the pad share one carry: flick assist judges exactly the vector the pad draws.

    @Test
    fun theFlickCarryIsThePredictedEndCappedAtTwiceTheTravel_settingsUX() {
        // Within the cap the prediction stands as is.
        assertEquals(SwipeVector(30f, 0f), SwipeClassifier.flickCarry(SwipeVector(18f, 0f), SwipeVector(30f, 0f)))
        // Past it, scaled uniformly to twice the real travel (direction and ratio kept).
        val capped = SwipeClassifier.flickCarry(SwipeVector(3f, 4f), SwipeVector(30f, 40f))
        assertEquals(6f, capped.dx, 1e-4f)
        assertEquals(8f, capped.dy, 1e-4f)
        // No real travel: no carry, so a still finger is never rescued.
        assertEquals(SwipeVector(0f, 0f), SwipeClassifier.flickCarry(SwipeVector(0f, 0f), SwipeVector(50f, 0f)))
    }
}
