// The flare shelf (design/solve/FLARE.md): what a screen shows when someone calls the room, as a pure
// fold over the notices and a clock passed in as data. Pinned by F-rule: the clock (F10), replace and
// join (F14), whose flare (F15), nothing queues (F16), go and back (F12), and that nothing here can
// move the viewer's cursor unless they choose to go (F7, F13).

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import crossy.protocol.Direction
import crossy.store.FlareEvent
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FlareShelfTests {
    // A 5 by 5 open square: across clues 1, 6, 7, 8, 9 on the rows; down clues 1 to 5 on the columns.
    // Square 12 is a black square here, so it is not playable.
    private val blocks = setOf(12)

    private fun clueAt(cell: Int, isAcross: Boolean): FlareClue? {
        if (cell !in 0 until 25 || cell in blocks) return null
        return if (isAcross) {
            val row = cell / 5
            FlareClue(listOf(1, 6, 7, 8, 9)[row], true, AnnotatedString("Row $row"), (row * 5 until row * 5 + 5).filter { it !in blocks })
        } else {
            val col = cell % 5
            FlareClue(col + 1, false, AnnotatedString("Column $col"), (0 until 5).map { it * 5 + col }.filter { it !in blocks })
        }
    }

    private fun context(
        self: String = "me",
        ongoing: Boolean = true,
        onScreen: Boolean = true,
    ) = FlareContext(selfUserId = self, ongoing = ongoing, boardOnScreen = onScreen, clueAt = ::clueAt)

    private fun flare(user: String, cell: Int, across: Boolean = true) =
        FlareEvent(user, cell, if (across) Direction.ACROSS else Direction.DOWN)

    // MARK: F8, F14: what arrives

    @Test
    fun aFlareShowsItsClueAndItsCaller_F8() {
        val step = FlareShelf().receive(flare("mara", 7), now = 10.0, context = context())
        val shown = step.shelf.shown!!
        assertEquals(6, shown.clue.number)
        assertTrue(shown.clue.isAcross)
        assertEquals(listOf(FlareCaller("mara", 7)), shown.callers)
        assertEquals(FlareShelf.Arrival.New(setOf(5, 6, 7, 8, 9)), step.arrival)
    }

    @Test
    fun aNewerFlareOnAnotherWordReplaces_andTheDuckRunsAgain_F14() {
        var shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        val step = shelf.receive(flare("jun", 3, across = false), 11.0, context())
        shelf = step.shelf
        assertEquals(4, shelf.shown!!.clue.number)
        assertFalse(shelf.shown!!.clue.isAcross)
        assertEquals(listOf(FlareCaller("jun", 3)), shelf.shown!!.callers)
        assertTrue(step.arrival is FlareShelf.Arrival.New, "a replacement ducks the board again")
    }

    @Test
    fun aFlareInTheWordShowingJoinsIt_newestLast_andTheTimeStartsOver_F14() {
        var shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        val step = shelf.receive(flare("jun", 9), 13.0, context())
        shelf = step.shelf
        assertEquals(FlareShelf.Arrival.Joined, step.arrival)
        assertEquals(listOf(FlareCaller("mara", 7), FlareCaller("jun", 9)), shelf.shown!!.callers)
        assertEquals("jun", shelf.shown!!.newest.userId, "the wash takes the newest caller's colour")
        assertEquals(13.0 + FlareClock.HOLD_SECONDS, shelf.shown!!.holdUntil, 1e-9)
        assertEquals(10.0, shelf.shown!!.arrivedAt, 1e-9, "a join does not replay the arrival")
    }

    @Test
    fun theSameWordTheOtherWayIsAnotherWord_F14() {
        val shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        val step = shelf.receive(flare("jun", 7, across = false), 11.0, context())
        assertTrue(step.arrival is FlareShelf.Arrival.New)
        assertEquals(3, step.shelf.shown!!.clue.number)
    }

    @Test
    fun aSecondCallFromSomeoneInTheLineMovesTheirSquare_andRestartsTheTime_F14() {
        var shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        shelf = shelf.receive(flare("jun", 9), 11.0, context()).shelf
        val step = shelf.receive(flare("mara", 5), 14.0, context())
        assertEquals(FlareShelf.Arrival.Joined, step.arrival)
        assertEquals(listOf(FlareCaller("jun", 9), FlareCaller("mara", 5)), step.shelf.shown!!.callers)
        assertEquals(14.0 + FlareClock.HOLD_SECONDS, step.shelf.shown!!.holdUntil, 1e-9)
    }

    // MARK: F15: whose flare

    @Test
    fun aFlareFromTheViewersOwnOtherDeviceShowsNothing_F15() {
        val step = FlareShelf().receive(flare("me", 7), 10.0, context(self = "me"))
        assertNull(step.shelf.shown)
        assertEquals(FlareShelf.Arrival.None, step.arrival)
    }

    @Test
    fun aFlareOnASquareThatIsNotPlayableShowsNothing_F15() {
        for (cell in listOf(12, -1, 25, 400)) {
            val step = FlareShelf().receive(flare("mara", cell), 10.0, context())
            assertNull(step.shelf.shown, "square $cell")
        }
    }

    @Test
    fun anUnplayableFlareLeavesTheOneShowingAlone_F15() {
        val shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        assertEquals(shelf, shelf.receive(flare("jun", 12), 11.0, context()).shelf)
        assertEquals(shelf, shelf.receive(flare("me", 3), 11.0, context()).shelf)
    }

    // MARK: F16, F2: nothing queues

    @Test
    fun aFlareThatArrivesOffTheBoardShowsNothing_andIsNotKept_F16() {
        val off = FlareShelf().receive(flare("mara", 7), 10.0, context(onScreen = false))
        assertNull(off.shelf.shown)
        assertEquals(FlareShelf.Arrival.None, off.arrival)
    }

    @Test
    fun aFlareOutsideAnOngoingGameShowsNothing_F10() {
        assertNull(FlareShelf().receive(flare("mara", 7), 10.0, context(ongoing = false)).shelf.shown)
    }

    // MARK: F10: how long

    @Test
    fun theMarksHoldFiveSecondsThenFadeOverAboutThreeHundredMilliseconds_F10() {
        val shown = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf.shown!!
        assertEquals(1f, shown.marksOpacity(10.0 + 2.0, reduceMotion = false))
        assertEquals(1f, shown.marksOpacity(10.0 + 4.99, reduceMotion = false))
        val mid = shown.marksOpacity(10.0 + 5.15, reduceMotion = false)
        assertTrue(mid > 0f && mid < 1f, "fading at 5.15 s: $mid")
        assertEquals(0f, shown.marksOpacity(10.0 + 5.31, reduceMotion = false))
    }

    @Test
    fun theShelfSweepsItselfOnceTheMarksHaveFaded_F10() {
        val shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        assertNotNull(shelf.swept(14.0).shown)
        assertNull(shelf.swept(10.0 + FlareClock.HOLD_SECONDS + FlareClock.FADE_OUT_SECONDS).shown)
        assertEquals(10.0 + FlareClock.HOLD_SECONDS + FlareClock.FADE_OUT_SECONDS, shelf.endsAt()!!, 1e-9)
    }

    @Test
    fun aDismissClearsAtOnce_F10_F12() {
        val shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        assertNull(shelf.dismissed().shown)
    }

    // MARK: F17: reduced motion

    @Test
    fun underReducedMotionTheMarksArriveAndLeaveWithinOneHundredFiftyMilliseconds_F17() {
        val shown = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf.shown!!
        assertEquals(1f, shown.marksOpacity(10.15, reduceMotion = true))
        assertEquals(0f, shown.marksOpacity(10.0 + FlareClock.HOLD_SECONDS + 0.15, reduceMotion = true))
        assertTrue(FlareClock.fadeIn(reduceMotion = true) <= 0.15)
        assertTrue(FlareClock.fadeOut(reduceMotion = true) <= 0.15)
    }

    // MARK: F12: go, and back

    @Test
    fun goingMovesTheViewerToTheNewestCallersSquareAndDirection_F12() {
        var shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        shelf = shelf.receive(flare("jun", 9), 11.0, context()).shelf
        val from = GridSelection(cell = 2, isAcross = false)
        val went = shelf.go(from, now = 12.0)!!
        assertEquals(GridSelection(9, isAcross = true), went.second)
        assertTrue(went.first.shown!!.offersBack(12.5))
        assertEquals(from, went.first.shown!!.wentFrom)
    }

    @Test
    fun theWayBackLastsAboutFourSeconds_andReturnsWhereTheViewerLeft_F12() {
        val shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        val from = GridSelection(cell = 2, isAcross = false)
        val went = shelf.go(from, now = 14.0)!!.first
        assertTrue(went.shown!!.offersBack(17.9))
        assertFalse(went.shown!!.offersBack(18.1))
        assertNotNull(went.swept(16.0).shown, "the line outlives the marks while it offers the way back")
        val back = went.back(now = 15.0)!!
        assertEquals(from, back.second)
        assertFalse(back.first.shown?.offersBack(15.1) ?: false)
    }

    @Test
    fun noWayBackOnceItHasLapsed_F12() {
        val shelf = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf
        val went = shelf.go(GridSelection(2, false), now = 11.0)!!.first
        assertNull(went.back(now = 16.0))
    }

    // MARK: F7, F13: it never moves the viewer by itself

    @Test
    fun receivingNeverYieldsASelection_onlyGoAndBackDo_F7_F13() {
        // The shelf's receive and sweep carry no selection at all: the type has nowhere to put one.
        val step = FlareShelf().receive(flare("mara", 7), 10.0, context())
        assertNull(step.shelf.shown!!.wentFrom)
        assertNull(step.shelf.swept(11.0).shown!!.wentFrom)
    }

    @Test
    fun aFlarePointsWhereItWasSent_notWhereTheSenderMovesLater_F7() {
        val shown = FlareShelf().receive(flare("mara", 7), 10.0, context()).shelf.shown!!
        assertEquals(7, shown.callers.single().cell)
        assertEquals(listOf(5, 6, 7, 8, 9), shown.clue.cells)
    }

    // MARK: F4 on the receiving side

    @Test
    fun aFlareNamingADirectionWithNoWordFallsBackToTheOther_F4() {
        val lonely = FlareContext("me", true, true) { cell, isAcross -> if (cell == 4 && !isAcross) FlareClue(5, false, AnnotatedString("Edge"), listOf(4, 9)) else null }
        val shown = FlareShelf().receive(flare("mara", 4, across = true), 10.0, lonely).shelf.shown!!
        assertFalse(shown.clue.isAcross)
        assertEquals(5, shown.clue.number)
    }
}
