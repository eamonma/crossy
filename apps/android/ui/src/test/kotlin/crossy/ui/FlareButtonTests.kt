// The call button's grammar (design/solve/FLARE.md F3, F5) and what it sends (F4), as pure values over
// a clock passed in as data. The key in the verb row is a thin reader of these.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FlareButtonTests {
    // MARK: F3: hold to send

    @Test
    fun aPlainTapSendsNothing_andShowsTheHoldHint_F3() {
        val step = FlareButton().pressed(10.0).released(10.08)
        assertEquals(FlareButton.Effect.HINT, step.effect)
        assertTrue(step.button.showsHint(10.5))
        assertFalse(step.button.isResting(10.5))
    }

    @Test
    fun anEarlyReleaseCancels_andSendsNothing_F3() {
        val held = FlareButton().pressed(10.0)
        assertEquals(FlareButton.Effect.NONE, held.ticked(10.3).effect)
        val step = held.released(10.45)
        assertTrue(step.effect != FlareButton.Effect.SEND)
        assertFalse(step.button.isHolding)
    }

    @Test
    fun aHoldOfAboutHalfASecondSendsExactlyOnce_F3() {
        val held = FlareButton().pressed(10.0)
        val sent = held.ticked(10.0 + FlareButton.HOLD_SECONDS)
        assertEquals(FlareButton.Effect.SEND, sent.effect)
        // The finger is still down: further frames and the release send nothing more.
        assertEquals(FlareButton.Effect.NONE, sent.button.ticked(10.7).effect)
        assertEquals(FlareButton.Effect.NONE, sent.button.released(10.9).effect)
    }

    @Test
    fun theFillTracksTheHold_F3() {
        val held = FlareButton().pressed(10.0)
        assertEquals(0f, held.holdProgress(10.0), 1e-4f)
        assertEquals(0.5f, held.holdProgress(10.25), 1e-3f)
        assertEquals(1f, held.holdProgress(11.0), 1e-4f)
        assertEquals(0f, FlareButton().holdProgress(11.0), 1e-4f)
    }

    @Test
    fun assistiveActivationSendsAtOnce_F3() {
        val step = FlareButton().activated(10.0)
        assertEquals(FlareButton.Effect.SEND, step.effect)
        assertTrue(step.button.isResting(10.1))
    }

    @Test
    fun theButtonLeavingCancelsAHoldInFlight_F2() {
        val held = FlareButton().pressed(10.0).cancelled()
        assertFalse(held.isHolding)
        assertEquals(FlareButton.Effect.NONE, held.ticked(11.0).effect)
    }

    // MARK: F5: after sending

    @Test
    fun theButtonRestsAboutEightSeconds_andSendsNothingWhileResting_F5() {
        val rested = FlareButton().pressed(10.0).ticked(10.5).button
        assertTrue(rested.isResting(10.5 + 7.9))
        // A hold while resting never starts, and an assistive activation sends nothing.
        val again = rested.pressed(12.0)
        assertFalse(again.isHolding)
        assertEquals(FlareButton.Effect.NONE, again.ticked(13.0).effect)
        assertEquals(FlareButton.Effect.NONE, rested.activated(14.0).effect)
        assertFalse(rested.isResting(10.5 + FlareButton.REST_SECONDS))
        assertEquals(FlareButton.Effect.SEND, rested.activated(10.5 + FlareButton.REST_SECONDS).effect)
    }

    @Test
    fun theRestOutlastsTheServersLimit_F5() {
        assertTrue(FlareButton.REST_SECONDS > 5.0, "the session takes one per 5 s; the rest is longer on purpose")
    }

    @Test
    fun theRestDrainsFromFullToEmpty_F5() {
        val rested = FlareButton().activated(10.0).button
        assertEquals(1f, rested.restRemaining(10.0), 1e-4f)
        assertEquals(0.5f, rested.restRemaining(10.0 + FlareButton.REST_SECONDS / 2), 1e-3f)
        assertEquals(0f, rested.restRemaining(30.0), 1e-4f)
    }

    // MARK: F4: what it sends

    @Test
    fun itSendsTheCursorsSquareAndDirection_F4() {
        val target = FlareTarget.of(GridSelection(7, isAcross = false)) { _, _ -> true }
        assertEquals(GridSelection(7, isAcross = false), target)
    }

    @Test
    fun withNoWordThatWayItSendsTheOtherDirection_F4() {
        val target = FlareTarget.of(GridSelection(7, isAcross = true)) { _, isAcross -> !isAcross }
        assertEquals(GridSelection(7, isAcross = false), target)
    }
}
