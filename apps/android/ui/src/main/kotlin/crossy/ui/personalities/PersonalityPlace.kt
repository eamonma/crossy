// Where the sentence stands on the page, and where a finger finds it (design/post-game/PERSONALITIES.md).
// The play's controls keep their place, so Play never moves from under a thumb: the sentence stands in the
// log's place under them, and the log steps away while the board rests. With the finish's offer up on a
// short page, or at a large text size, too little is left there. Then it stands straight under the board, in
// the place of the strip, which is empty at rest, with the controls under it. Pure: dp in, a place out.

package crossy.ui.personalities

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import kotlin.math.hypot

internal data class PersonalityPlace(
    /** Straight under the board, the play's controls after it; else in the log's place under them. */
    val overControls: Boolean,
    /** The most height it has. */
    val room: Float,
) {
    /** One drag: how far a long sentence is drawn up now, and what is left for the log. */
    data class Drag(val pan: Float, val log: Float)

    companion object {
        /** Clear space over the words under the controls. */
        const val AIR = 6f

        /** The least a finish's offer is given, however large the words. */
        const val OFFER_LEAST = 96f

        /** [bay] is the space from the board to the actions, or to the offer over them; [strip] what the
         *  strip holds of it, with credits that stand taller; [head] the controls; [least] the words'
         *  height at their smallest size, everyone's not yet opened. The titles' credits keep the strip
         *  where they stand in it ([credits]), and step aside for the words only while an [offer] is up. */
        fun of(bay: Float, strip: Float, head: Float, least: Float, credits: Boolean = false, offer: Boolean = false): PersonalityPlace {
            val under = bay - strip - head - AIR
            val over = least > under && (offer || !credits)
            return PersonalityPlace(over, maxOf(0f, if (over) bay - head else under))
        }

        /** The largest size whose words fit, as an index; the smallest where none do. */
        fun size(heights: List<Float>, room: Float): Int = heights.indexOfFirst { it <= room }.let { if (it >= 0) it else maxOf(0, heights.size - 1) }

        /** A drag of [dy], down the page positive, over words that run [over] past their place and are drawn
         *  up [from]. The log has nothing past the finish, so a drag up gives it nothing. */
        fun drag(dy: Float, from: Float, over: Float): Drag = Drag(pan = (from - dy).coerceIn(0f, maxOf(0f, over)), log = maxOf(0f, dy - from))
    }
}

/** What a finger can press in the words. */
internal sealed interface PersonalityTarget {
    data class Person(val userId: String) : PersonalityTarget

    /** The way to everyone's sentence and back. */
    data object Everyone : PersonalityTarget

    companion object {
        /** A finger's reach past the words, in dp: the lines stand closer than a thumb is wide, so the
         *  nearest part within this takes the press. */
        const val REACH = 16

        fun hit(point: Offset, targets: Map<PersonalityTarget, List<Rect>>, reach: Float): PersonalityTarget? {
            var best: PersonalityTarget? = null
            var least = Float.POSITIVE_INFINITY
            for ((target, rects) in targets) for (r in rects) {
                val far = hypot(maxOf(r.left - point.x, 0f, point.x - r.right), maxOf(r.top - point.y, 0f, point.y - r.bottom))
                if (far <= reach && far < least) {
                    best = target
                    least = far
                }
            }
            return best
        }
    }
}
