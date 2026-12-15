package crossy.design.crosstopher

import crossy.design.crosstopher.CrosstopherExpression.ASLEEP
import crossy.design.crosstopher.CrosstopherExpression.WATCHING
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The gates around Crosstopher on Android, beyond the shared vectors: when he wakes on the board
// (once per game, at a finish seen live, never with animations removed), his moments on Welcome, the
// rig's stillness under Reduce Motion and the header lamp's grace on the caller's clock. Mirrors the
// iOS CrosstopherGateTests.

class CrosstopherGateTests {
    /** A 5 by 3 board, one block at the end of the first row. */
    private val cols = 5
    private val blocks = setOf(4)

    // MARK: - The finish wake (INV-3)

    @Test
    fun aLiveFinishWakesTheBlockBesideTheFinishingSquareOnce_INV3() {
        val run = FinishWakeRun()
        val wake = run.observeEdge(finalCell = 3, reduceMotion = false, cols = cols, blocks = blocks, nowSeconds = 100.0)
        assertEquals(4, wake?.block)
        assertEquals(3, wake?.cell)
        assertEquals(100.0, run.startedAt)
        assertEquals(1, run.plays)
        // The square is on his left, level with him.
        assertTrue(wake!!.gaze.x < -0.5)
        // A second edge for the same game never wakes him again.
        run.finish()
        assertNull(run.observeEdge(finalCell = 3, reduceMotion = false, cols = cols, blocks = blocks, nowSeconds = 200.0))
        assertNull(run.wake)
        assertEquals(1, run.plays)
    }

    @Test
    fun aFinishLearnedFromASnapshotNamesNoSquareAndHeSleeps_INV3() {
        val run = FinishWakeRun()
        assertNull(run.observeEdge(finalCell = null, reduceMotion = false, cols = cols, blocks = blocks, nowSeconds = 0.0))
        assertEquals(0, run.plays)
    }

    @Test
    fun neverWithAnimationsRemoved() {
        val run = FinishWakeRun()
        assertNull(run.observeEdge(finalCell = 3, reduceMotion = true, cols = cols, blocks = blocks, nowSeconds = 0.0))
        assertEquals(0, run.plays)
    }

    @Test
    fun neverOnABoardWithNoBlock() {
        val run = FinishWakeRun()
        assertNull(run.observeEdge(finalCell = 3, reduceMotion = false, cols = cols, blocks = emptySet(), nowSeconds = 0.0))
    }

    @Test
    fun theDecisionIsOnceEvenWhenTheFirstEdgeDidNotWakeHim_INV3() {
        // A first edge under Reduce Motion decides "asleep" for the game; turning animations back on
        // before a (never-arriving) second edge cannot wake him late.
        val run = FinishWakeRun()
        run.observeEdge(finalCell = 3, reduceMotion = true, cols = cols, blocks = blocks, nowSeconds = 0.0)
        assertNull(run.observeEdge(finalCell = 3, reduceMotion = false, cols = cols, blocks = blocks, nowSeconds = 1.0))
        assertEquals(0, run.plays)
    }

    /** The web's wakeBeats.ts: awake about seven seconds (the owner's "6 to 8", 2026-12-14). */
    @Test
    fun theWakesBeatsMatchTheWeb() {
        assertEquals(FinishWakeBeats.Phase.ENTER, FinishWakeBeats.phase(0.0))
        assertEquals(FinishWakeBeats.Phase.WAKING, FinishWakeBeats.phase(0.3))
        assertEquals(FinishWakeBeats.Phase.LOOK, FinishWakeBeats.phase(0.72))
        assertEquals(FinishWakeBeats.Phase.LOOK, FinishWakeBeats.phase(7.29))
        assertEquals(FinishWakeBeats.Phase.CLOSE, FinishWakeBeats.phase(7.3))
        assertEquals(FinishWakeBeats.Phase.LEAVE, FinishWakeBeats.phase(7.65))
        assertEquals(WATCHING, FinishWakeBeats.expression(FinishWakeBeats.Phase.LOOK))
        assertEquals(ASLEEP, FinishWakeBeats.expression(FinishWakeBeats.Phase.CLOSE))
        assertFalse(FinishWakeBeats.lifted(0.0))
        assertTrue(FinishWakeBeats.lifted(1.0))
        assertTrue(FinishWakeBeats.lifted(7.6))
        assertFalse(FinishWakeBeats.lifted(7.7))
        assertEquals(7.95, FinishWakeBeats.DURATION)
    }

    // MARK: - Welcome's moments

    @Test
    fun welcomeOpensAsleep_wakesOnce_thenWatchesTheGold() {
        assertEquals(WelcomeWake.Moment.ASLEEP, WelcomeWake.moment(0.0, reduceMotion = false))
        assertEquals(WelcomeWake.Moment.ASLEEP, WelcomeWake.moment(0.89, reduceMotion = false))
        assertEquals(WelcomeWake.Moment.WAKING, WelcomeWake.moment(0.9, reduceMotion = false))
        assertEquals(WelcomeWake.Moment.WATCHING, WelcomeWake.moment(1.32, reduceMotion = false))
        assertEquals(WelcomeWake.Moment.WATCHING, WelcomeWake.moment(600.0, reduceMotion = false))
        assertEquals(ASLEEP, WelcomeWake.expression(WelcomeWake.Moment.ASLEEP))
        assertEquals(WATCHING, WelcomeWake.expression(WelcomeWake.Moment.WATCHING))
        assertTrue(WelcomeWake.blinks(WelcomeWake.Moment.WATCHING))
        assertFalse(WelcomeWake.blinks(WelcomeWake.Moment.WAKING))
        assertFalse(WelcomeWake.blinks(WelcomeWake.Moment.ASLEEP))
        // The wake is a short beat: he is watching the gold within a second and a half.
        assertTrue(WelcomeWake.beats.last().second < 1.5)
    }

    @Test
    fun welcomeWithAnimationsRemovedIsAwakeAndStillFromTheFirstFrame() {
        assertEquals(WelcomeWake.Moment.WATCHING, WelcomeWake.moment(0.0, reduceMotion = true))
        // Still: the rig under Reduce Motion never blinks or drifts.
        val rig = EyeRig(WATCHING, reduce = true, random = { 0.5 })
        rig.step(1.0 / 60)
        val first = rig.shapes()
        repeat(600) { rig.step(1.0 / 60) }
        assertEquals(0.0, rig.blinkAmount)
        assertEquals(first, rig.shapes())
    }

    @Test
    fun watchingsOwnGlanceIsTowardTheGold_onOurRight() {
        // No target on Welcome: the expression's own gaze is the icon's glance at the gold, to our
        // right and a hair above level.
        val g = CrosstopherRig.aimedTarget(WATCHING, CrosstopherSide.R, null)
        assertTrue(g.gx > 0.7)
        assertTrue(g.gz > 0 && g.gz < 0.1)
    }

    @Test
    fun withMotionHeBlinksOnHisOwnClock() {
        val rig = EyeRig(WATCHING, reduce = false, random = { 0.5 })
        var peak = 0.0
        repeat(600) {
            rig.step(1.0 / 60)
            peak = maxOf(peak, rig.blinkAmount)
        }
        assertEquals(1.0, peak)
    }

    @Test
    fun aWakeEasesFromAsleepToWatching_neverSnapping() {
        val rig = EyeRig(ASLEEP, reduce = false, blinkEvery = 0.0, random = { 0.5 })
        rig.step(1.0 / 60)
        rig.setExpression(WATCHING)
        rig.step(1.0 / 60)
        val mid = rig.shapes().getValue(CrosstopherSide.R)
        // One frame in, the lids have parted only part way.
        assertTrue(mid.aperture > 0 && mid.aperture < 0.9)
        repeat(120) { rig.step(1.0 / 60) }
        assertTrue(rig.shapes().getValue(CrosstopherSide.R).aperture > 0.99)
    }

    // MARK: - The header lamp's grace

    @Test
    fun lampStaysLitThroughTheFirstConnectAndAShortDrop() {
        val lamp = RoomLamp()
        lamp.feed(RoomLamp.Sync.CONNECTING, 0.0)
        lamp.feed(RoomLamp.Sync.RECONNECTING, 0.0)
        assertEquals(RoomLamp.State.LIT, lamp.state(5_000.0), "never on the first connect")
        lamp.feed(RoomLamp.Sync.LIVE, 5_000.0)
        lamp.feed(RoomLamp.Sync.RECONNECTING, 6_000.0)
        lamp.feed(RoomLamp.Sync.LIVE, 6_500.0)
        assertEquals(RoomLamp.State.LIT, lamp.state(9_000.0), "a drop shorter than the grace never reaches the lamp")
    }

    @Test
    fun lampGoesOutWhenTheGraceRunsOut_andSaysWhen() {
        val lamp = RoomLamp()
        lamp.feed(RoomLamp.Sync.LIVE, 0.0)
        lamp.feed(RoomLamp.Sync.RECONNECTING, 1_000.0)
        assertEquals(RoomLamp.State.LIT, lamp.state(1_000.0))
        assertEquals(1_000.0 + RoomLamp.GRACE_MS, lamp.nextChange(1_000.0))
        assertEquals(RoomLamp.State.OUT, lamp.state(1_000.0 + RoomLamp.GRACE_MS))
        assertNull(lamp.nextChange(2_000.0))
        lamp.feed(RoomLamp.Sync.LIVE, 2_000.0)
        assertEquals(RoomLamp.State.LIT, lamp.state(2_000.0), "lit the moment the room is back")
    }
}
