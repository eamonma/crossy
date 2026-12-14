// The developer doors a build may show beside the product: the scripted demo room in Rooms and the
// raw puzzle id field in New game. Debug builds only, the way iOS keeps its demo room and labs behind
// launch arguments and #if DEBUG. The composition root decides from BuildConfig.DEBUG; every screen
// defaults to None, so a call site that forgets to pass it stays closed.

package crossy.ui

data class DevAffordances(val demoRoom: Boolean, val puzzleIdField: Boolean) {
    companion object {
        val None = DevAffordances(demoRoom = false, puzzleIdField = false)

        fun forBuild(debug: Boolean): DevAffordances =
            if (debug) DevAffordances(demoRoom = true, puzzleIdField = true) else None
    }
}
