// How finely the floor is drawn and how often, on a phone that cannot do all of both. Fewer points first and never
// fewer frames, until fewer points would be seen: then a screen that could show 120 a second is given 60, and only
// after that is the picture coarser still. Pure.

package crossy.floor

import kotlin.math.max
import kotlin.math.min

/** [screen]: how many of the screen's points there are to one of the phone's own (its density). [fastest]: seconds
 *  between two of the screen's frames. */
class FloorPace(screen: Float, private val fastest: Double) {
    private val most = min(screen, MOST)

    /** Points drawn for each of the phone's own. */
    var density = most
        private set

    /** Seconds between two frames. */
    var every = fastest
        private set

    private val isFast: Boolean get() = every < 1.0 / 90

    /** The graphics chip had a frame for so long, by the middle of the last ones. True when it is now asked for less.
     *  It has most of a frame to itself, and no more. */
    fun took(seconds: Double): Boolean {
        if (seconds <= every * 0.85) return false
        val least = min(most, if (isFast) SHARP else LEAST)
        if (density > least + 0.01f) density = max(least, density - STEP)
        else if (isFast) every = 1.0 / 60
        else return false
        return true
    }

    /** So many of the last frames came late, as a share of them. */
    fun late(share: Double): Boolean = share > 0.3 && took(every)

    /** Whether a frame is drawn now, so long after the last one. */
    fun isDue(sinceLast: Double): Boolean = every <= fastest * 1.2 || sinceLast > every * 0.75

    private companion object {
        const val MOST = 3f
        const val STEP = 0.4f

        /** The least at which nothing looks soft, and the least there is. */
        const val SHARP = 2f
        const val LEAST = 1.5f
    }
}
