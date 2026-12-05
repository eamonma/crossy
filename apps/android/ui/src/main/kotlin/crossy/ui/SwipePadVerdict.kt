// The swipe test pad's verdict (design/settings/UX.md, "Swipe sensitivity"; twin of apps/ios
// SwipePadVerdict.swift). Truth by construction: the verdict is the real classifier's answer under
// the real preset tuning, flick assist and its 2x cap included (SwipeClassifier.classify with the
// predicted end translation). This type only adds what the pad draws around that answer: which wedge
// lit, whether flick assist rescued the swipe and the carry it judged, and, for an ignored swipe,
// whether it fell short or ran too diagonal.
//
// The pad assumes an Across clue, so left and right are previous and next clue and up and down
// switch direction.

package crossy.ui

import kotlin.math.abs
import kotlin.math.max

data class SwipePadVerdict(
    val outcome: Outcome,
    /** True when the actual travel meant nothing and the capped predicted carry counted. */
    val flickRescued: Boolean,
    /** The capped predicted translation flick assist judged, when it rescued the swipe; the pad draws
     *  it as the dashed carry past the lift point. */
    val carry: SwipeVector?,
) {
    /** The four accept wedges around the touch-down point. */
    enum class Wedge { RIGHT, LEFT, UP, DOWN }

    sealed interface Outcome {
        /** The classifier counted the swipe; [wedge] is the region it landed in. */
        data class Counts(val intent: SwipeIntent, val wedge: Wedge) : Outcome

        /** Ignored: no translation the classifier judged reached the travel floor. */
        data object TooShort : Outcome

        /** Ignored: long enough, but outside every wedge. */
        data object TooDiagonal : Outcome
    }

    /** The intent the grid would act on, null when the swipe is ignored. */
    val intent: SwipeIntent? get() = (outcome as? Outcome.Counts)?.intent

    val counts: Boolean get() = intent != null

    companion object {
        /** Judge one finished pad swipe under [tuning], exactly as the grid judges a swipe on an
         *  Across clue. */
        fun judge(translation: SwipeVector, predicted: SwipeVector, tuning: SwipeTuning): SwipePadVerdict {
            SwipeClassifier.classify(translation.dx, translation.dy, isAcross = true, tuning = tuning)?.let { intent ->
                return SwipePadVerdict(Outcome.Counts(intent, wedge(intent, translation)), flickRescued = false, carry = null)
            }
            val carry = SwipeClassifier.flickCarry(translation, predicted)
            // The rescue is the classifier's own two-step answer, never a restated threshold.
            SwipeClassifier.classify(
                translation.dx, translation.dy, predicted.dx, predicted.dy, isAcross = true, tuning = tuning,
            )?.let { intent ->
                return SwipePadVerdict(Outcome.Counts(intent, wedge(intent, carry)), flickRescued = true, carry = carry)
            }
            val reach = max(max(abs(translation.dx), abs(translation.dy)), max(abs(carry.dx), abs(carry.dy)))
            return SwipePadVerdict(
                outcome = if (reach >= tuning.minimumTravel) Outcome.TooDiagonal else Outcome.TooShort,
                flickRescued = false,
                carry = null,
            )
        }

        /** The wedge a counted Across swipe landed in: the intent names the axis, the counted
         *  translation's sign names the side for a direction switch. */
        private fun wedge(intent: SwipeIntent, counted: SwipeVector): Wedge = when (intent) {
            SwipeIntent.NEXT_WORD -> Wedge.RIGHT
            SwipeIntent.PREVIOUS_WORD -> Wedge.LEFT
            SwipeIntent.TOGGLE_DIRECTION -> if (counted.dy < 0f) Wedge.UP else Wedge.DOWN
        }
    }
}
