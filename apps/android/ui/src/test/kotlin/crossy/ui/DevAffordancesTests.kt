// The developer door (the scripted demo room in Rooms) is a debug build's alone. A release build shows people the product and nothing else, the way iOS keeps
// its demo room behind launch arguments and #if DEBUG.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class DevAffordancesTests {

    @Test
    fun `a release build opens no developer door`() {
        val release = DevAffordances.forBuild(debug = false)
        assertFalse(release.demoRoom, "the scripted demo room stays out of a release Rooms list")
        assertEquals(DevAffordances.None, release)
    }

    @Test
    fun `a debug build keeps the demo room`() {
        assertTrue(DevAffordances.forBuild(debug = true).demoRoom)
    }
}
