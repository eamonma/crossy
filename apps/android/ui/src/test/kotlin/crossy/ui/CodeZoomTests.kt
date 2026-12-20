package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The camera sheet's zoom and tap to focus, as numbers (CodeZoom, CodeFocus). Twin of iOS
// CodeZoomTests: the code is on a TV across the room, small in the frame, so the window zooms by a
// pinch from 1x to the lesser of the camera's reach and 8x, a double-tap toggles 1x and 2x, a screen
// reader steps it, and a tap says where to focus and meter. The camera piece only carries these
// numbers to the lens.

class CodeZoomTests {
    private fun zoom(reach: Float) = CodeZoom().reached(reach)

    private fun CodeZoom.pinch(scale: Float) = pinchBegan().pinched(scale).pinchEnded()

    // ---- Reach -----------------------------------------------------------------------------------

    @Test
    fun theZoomOpensAt1x_andGoesNowhereUntilTheCameraSaysHowFar() {
        val zoom = CodeZoom()
        assertEquals(1f, zoom.factor)
        assertEquals(1f, zoom.reach)
        assertEquals(1f, zoom.pinchBegan().pinched(3f).factor, "no camera has said it zooms")
    }

    @Test
    fun theReachIsTheLesserOfTheCamerasAnd8x() {
        assertEquals(8f, zoom(15f).reach, "a phone's 15x digital zoom is mush at 8x already")
        assertEquals(5f, zoom(5f).reach)
        assertEquals(1f, zoom(0.5f).reach, "never under the wide lens's own picture")
    }

    @Test
    fun aCameraThatReachesLessPullsTheFactorIn() {
        assertEquals(3f, zoom(8f).pinch(4f).reached(3f).factor)
    }

    // ---- Pinch -----------------------------------------------------------------------------------

    @Test
    fun aPinchScalesTheFactorItStartedFrom_clampedTo1xAndTheReach() {
        var zoom = zoom(8f).pinchBegan()
        zoom = zoom.pinched(2f)
        assertEquals(2f, zoom.factor)
        zoom = zoom.pinched(20f)
        assertEquals(8f, zoom.factor, "never past the reach")
        zoom = zoom.pinched(0.2f)
        assertEquals(1f, zoom.factor, "never under 1x")
        zoom = zoom.pinched(2f).pinchEnded()

        // The next pinch starts from where the last one left it.
        zoom = zoom.pinchBegan().pinched(1.3f)
        assertEquals(2.6f, zoom.factor, 1e-4f)
        assertTrue(zoom.pinching)
        assertFalse(zoom.pinchEnded().pinching)
    }

    @Test
    fun aPinchIsFollowedAtOnce_aDoubleTapIsRampedTo() {
        val pinched = zoom(8f).pinchBegan().pinched(1.5f)
        assertFalse(pinched.ramps, "the lens follows the fingers, no ramp behind them")
        val tapped = pinched.pinchEnded().doubleTapped()
        assertTrue(tapped.ramps)
        assertFalse(tapped.pinchBegan().ramps)
    }

    // ---- Double-tap ------------------------------------------------------------------------------

    @Test
    fun aDoubleTapToggles1xAnd2x() {
        val twice = zoom(8f).doubleTapped()
        assertEquals(2f, twice.factor)
        assertEquals(1f, twice.doubleTapped().factor)
        // Anywhere past 1x goes back to 1x.
        assertEquals(1f, zoom(8f).pinch(2.6f).doubleTapped().factor)
    }

    @Test
    fun aDoubleTapGoesNoFurtherThanTheReach() {
        assertEquals(1.5f, zoom(1.5f).doubleTapped().factor)
        assertEquals(1f, zoom(1f).doubleTapped().factor)
    }

    // ---- A screen reader's steps -----------------------------------------------------------------

    @Test
    fun aScreenReaderStepsThrough1x2x4x8x_withinTheReach() {
        var zoom = zoom(8f)
        val seen = ArrayList<Float>()
        repeat(4) {
            zoom = zoom.stepIn()
            seen += zoom.factor
        }
        assertEquals(listOf(2f, 4f, 8f, 8f), seen)
        assertTrue(zoom.ramps)
        assertEquals(4f, zoom.stepOut().factor)

        val short = zoom(3f).stepIn().stepIn()
        assertEquals(3f, short.factor, "the last step is the reach itself")
        assertEquals(3f, short.stepIn().factor)
    }

    @Test
    fun aStepFromBetweenStopsGoesToTheNextOne() {
        val between = zoom(8f).pinch(2.6f)
        assertEquals(4f, between.stepIn().factor)
        assertEquals(2f, between.stepOut().factor)
        assertEquals(1f, between.stepOut().stepOut().stepOut().factor)
    }

    // ---- The readout -----------------------------------------------------------------------------

    @Test
    fun theReadoutIsTheFactorToATenth() {
        assertEquals("1", zoom(8f).readout)
        val pinching = zoom(8f).pinchBegan()
        assertEquals("2", pinching.pinched(2f).readout, "a whole factor has no decimal")
        assertEquals("2.6", pinching.pinched(2.64f).readout)
        assertEquals("3", pinching.pinched(2.96f).readout)
        assertEquals("8", pinching.pinched(7.96f).readout)
        assertEquals("1.1", pinching.pinched(1.05f).readout)
    }

    // ---- Tap to focus ----------------------------------------------------------------------------

    @Test
    fun aTapIsAPointOfThePictureFromItsTopLeft() {
        val point = CodeFocus.point(30f, 150f, 300f, 200f)
        assertNotNull(point)
        point!!
        assertEquals(0.1f, point.first, 1e-6f)
        assertEquals(0.75f, point.second, 1e-6f)
    }

    @Test
    fun aTapOutsideThePictureIsHeldToItsEdge_andAnEmptyPictureTakesNone() {
        val point = CodeFocus.point(-10f, 400f, 300f, 200f)!!
        assertEquals(0f, point.first)
        assertEquals(1f, point.second)
        assertNull(CodeFocus.point(0f, 0f, 0f, 0f))
    }

    @Test
    fun theFocusMarkGoesWithinASecond_andTheLensFreesItselfAfterAFewMore() {
        assertTrue(CodeFocus.MARK_LINGER_MS <= 1000)
        assertTrue(CodeFocus.HOLD_MS > CodeFocus.MARK_LINGER_MS)
        assertTrue(CodeFocus.HOLD_MS in 3000..6000)
        assertTrue(CodeZoom.READOUT_LINGER_MS <= 1000)
    }
}
