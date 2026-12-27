// How long the graphics chip has each frame for, where it says. On FloorShop's thread.

package crossy.ui.floor

import android.opengl.GLES30

internal class FloorTimer {
    private var isAsked = false

    /** This chip says how long it takes. */
    @Volatile var isThere = true
        private set
    private var asks = IntArray(0)

    /** Asked and not yet answered, the oldest first. */
    private val waiting = ArrayDeque<Int>()
    private val free = ArrayDeque<Int>()
    private var isTiming = false

    fun begin() {
        if (!isAsked) {
            isAsked = true
            isThere = glHas("GL_EXT_disjoint_timer_query")
            if (isThere) {
                asks = IntArray(5).also { GLES30.glGenQueries(it.size, it, 0) }
                free += asks.toList()
            }
        }
        val ask = if (isThere) free.removeFirstOrNull() else null
        isTiming = ask != null
        if (ask == null) return
        GLES30.glBeginQuery(TIME_ELAPSED, ask)
        waiting += ask
    }
    fun end() {
        if (isTiming) GLES30.glEndQuery(TIME_ELAPSED)
        isTiming = false
    }

    /** Seconds of a frame that is done, or null while none is. */
    fun read(): Double? {
        val ask = waiting.firstOrNull() ?: return null
        val out = IntArray(1)
        GLES30.glGetQueryObjectuiv(ask, GLES30.GL_QUERY_RESULT_AVAILABLE, out, 0)
        if (out[0] == 0) return null
        GLES30.glGetQueryObjectuiv(ask, GLES30.GL_QUERY_RESULT, out, 0)
        waiting.removeFirst()
        free += ask
        // The chip changed its own speed meanwhile, and the answer means nothing.
        if (glLimit(DISJOINT) != 0) return null
        return (out[0].toLong() and 0xFFFFFFFFL) / 1e9
    }

    private companion object {
        const val TIME_ELAPSED = 0x88BF
        const val DISJOINT = 0x8FBB
    }
}
