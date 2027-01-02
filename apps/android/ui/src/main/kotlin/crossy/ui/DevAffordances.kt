// The developer door a build may show beside the product: the scripted demo room in Rooms. Debug builds only, the way iOS keeps its demo room and labs behind
// launch arguments and #if DEBUG. The composition root decides from BuildConfig.DEBUG; every screen
// defaults to None, so a call site that forgets to pass it stays closed.

package crossy.ui

data class DevAffordances(val demoRoom: Boolean) {
    companion object {
        val None = DevAffordances(demoRoom = false)

        fun forBuild(debug: Boolean): DevAffordances = DevAffordances(demoRoom = debug)
    }
}
