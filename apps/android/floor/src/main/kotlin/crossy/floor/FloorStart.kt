// How the floor gets its first frame, and what is done when it does not. A frame is asked for when everything it
// needs is there, whatever order that came in: this is worked out from what is there and never from what came last.
// When none has been drawn in a few seconds everything is made once more from nothing, and when that does not help
// either the floor gives up, and its puzzles are shown as a list. Pure: the time is passed in.

package crossy.floor

class FloorStart {
    enum class Need {
        /** It is on the screen with a size, has something to draw, in some colours, with something. */
        SURFACE, PUZZLES, LOOK, SHADERS
    }
    enum class Action { AGAIN, GIVE_UP }

    private val there = HashSet<Need>()
    private var isAwake = true
    var hasDrawn = false
        private set
    private var hasFailed = false
    private var broken = 0
    private var tries = 0

    /** The floor's page is up, whether or not the view that draws has got on to the screen with it. */
    var isUp = false
        private set

    /** Since when it has been, since when there was something to draw as well, and when something last came of that. */
    private var shown: Double? = null
    private var began: Double? = null
    private var last = 0.0
    var hasGivenUp = false
        private set

    /** Frames are to be drawn now. */
    val runs: Boolean get() = isAwake && !hasGivenUp && there.size == Need.entries.size
    fun has(need: Need): Boolean = need in there

    fun set(need: Need, isThere: Boolean) {
        if (if (isThere) there.add(need) else there.remove(need)) isAwake = true
    }

    /** The page comes up, or goes. Nobody is waiting for what is not on the screen, and what was on it before is not
     *  there now until it is drawn again. */
    fun show(isUp: Boolean) {
        this.isUp = isUp
        hasDrawn = false
        shown = null
        began = null
    }

    /** Something changed, so there is a frame to draw. */
    fun wake() {
        isAwake = true
    }
    fun rests() {
        isAwake = false
    }

    /** A step on the way is done: a shader, say. */
    fun stepped(time: Double) {
        last = time
    }

    /** A frame has been seen on the screen. */
    fun drew(time: Double) {
        hasDrawn = true
        broken = 0
        last = time
        began?.let { if (time - it > SETTLED) tries = 0 }
    }

    /** A frame ended in an error. */
    fun broke() {
        broken++
    }

    /** Something it needs cannot be made. */
    fun failed() {
        hasFailed = true
    }

    /** Android took the graphics chip away, as it may from any app behind another. What it is drawn with is made
     *  again, and that is waited for as the first frame was, and is no try. */
    fun lost(time: Double) {
        set(Need.SHADERS, false)
        hasDrawn = false
        broken = 0
        last = time
        if (began != null) began = time
        if (shown != null) shown = time
        isAwake = true
    }

    /** Seconds the first frame has been waited for, and none once it has come. */
    fun waited(time: Double): Double = if (hasDrawn || hasGivenUp) 0.0 else shown?.let { time - it } ?: 0.0

    /** What to do now, if anything. */
    fun check(time: Double): Action? {
        if (!isUp || hasGivenUp) return null
        if (shown == null) shown = time
        // A view that never got on to the screen is a fault like any other, and is late.
        if (Need.PUZZLES !in there || Need.LOOK !in there) {
            began = null
            return null
        }
        val since = began ?: time.also {
            began = it
            last = maxOf(last, it)
        }
        val isLate = !hasDrawn && (time - last > PATIENCE || time - since > MOST)
        if (!isLate && !hasFailed && broken < BREAKS) return null
        tries++
        if (tries >= 2) {
            hasGivenUp = true
            return Action.GIVE_UP
        }
        began = time
        last = time
        hasDrawn = false
        hasFailed = false
        broken = 0
        isAwake = true
        there -= Need.SHADERS
        return Action.AGAIN
    }

    private companion object {
        /** Seconds with nothing new until it is late, and all there are for one try. */
        const val PATIENCE = 5.0
        const val MOST = 12.0

        /** Seconds after a try from which it is known to work, and what goes wrong later is something new. */
        const val SETTLED = 30.0

        /** Frames in a row that end in an error. */
        const val BREAKS = 3
    }
}
