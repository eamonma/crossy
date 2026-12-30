package crossy.ui.asks

import crossy.protocol.AskRequest
import crossy.protocol.AskedNotice
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.protocol.RoomAsks
import crossy.protocol.EndAsksRequest
import crossy.ui.ArrivalFailure
import crossy.ui.GridSelection
import crossy.ui.RoomNotice
import crossy.ui.asks.AskSample.ask
import crossy.ui.asks.AskSample.fourAcross
import crossy.ui.asks.AskSample.member
import crossy.ui.asks.AskSample.oneDown
import crossy.ui.copy.Copy
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Asking and being asked in one room (design/solve/ASKING.md A6, A9, A10, A13 to A15, A18, A19, A21, A22).

@OptIn(ExperimentalCoroutinesApi::class)
class AskRoomModelTests {
    private val leon = member("leon", "Leon Fischer")
    private val said = mutableListOf<RoomNotice>()

    /** What the server heard was dismissed, and whether it hears. */
    private val heard = mutableListOf<String>()
    private var hears = true
    private fun TestScope.dismissals() = AskDismissals(backgroundScope) { gameId, clue, at ->
        heard += "$gameId ${clue.number} $at"
        hears
    }

    private fun TestScope.room(port: AskStandIn, dismissals: AskDismissals = dismissals()) =
        AskRoomModel(port, backgroundScope, clock = { testScheduler.currentTime / 1000.0 }, gameId = "g1", dismissals = dismissals).also { it.say = said::add }

    private fun context(filled: Set<Int> = emptySet(), isOngoing: Boolean = true) = AskContext(AskSample.clues, filled, listOf(leon), isOngoing)

    private fun notice(clue: ClueName = fourAcross, at: Int = 1, wasFilled: Boolean = false) = AskedNotice("leon", clue, AskSample.time(at), wasFilled)

    // MARK: Asking

    @Test
    fun `A9 one press is one request, and one line once the server has answered`() = runTest {
        val port = AskStandIn()
        var felt = 0
        room(port).also { it.onAsked = { felt += 1 } }.ask(leon, fourAcross)
        assertEquals(listOf(AskRequest("leon", fourAcross)), port.asked)
        assertEquals(listOf(RoomNotice("Asked Leon Fischer about 4 Across", 2_500)), said)
        assertEquals(1, felt)
    }

    @Test
    fun `A22 every 204 leaves the asker's room the same`() = runTest {
        val model = room(AskStandIn())
        model.ask(leon, fourAcross)
        model.ask(member("ana", "Ana", connected = true), fourAcross)
        assertEquals(listOf(2_500L, 2_500L), said.map { it.durationMs })
        assertTrue(model.book.asks.isEmpty(), "no mark on the asker's own clue")
        assertNull(model.line.showing)
        assertNull(model.isMuted)
    }

    @Test
    fun `A10 each refusal has its own line, and nothing is sent again`() = runTest {
        val port = AskStandIn()
        val model = room(port)
        suspend fun say(code: String?): String {
            port.refuses = ArrivalFailure(code)
            model.ask(leon, fourAcross)
            return said.last().text
        }
        assertEquals(Copy.asking.failed.often, say("RATE_LIMITED"), "nobody was asked by this app")
        assertEquals(Copy.asking.failed.person(name = "Leon Fischer"), say("CANNOT_ASK"))
        assertEquals(Copy.common.errors.network, say(null))
        assertEquals(Copy.common.errors.unknown, say("GAME_ENDED"))
        assertEquals(4, port.asked.size)
    }

    @Test
    fun `A10 the same person within a minute was just asked, and over a minute was not`() = runTest {
        val port = AskStandIn()
        val model = room(port)
        model.ask(leon, fourAcross)
        port.refuses = ArrivalFailure("RATE_LIMITED")
        advanceTimeBy(30_000)
        model.ask(leon, fourAcross)
        assertEquals(Copy.asking.failed.soon(name = "Leon Fischer"), said.last().text)
        advanceTimeBy(31_000)
        model.ask(leon, fourAcross)
        assertEquals(Copy.asking.failed.often, said.last().text, "a refusal is no ask")
    }

    @Test
    fun `A6 an ask says whether the clue is filled in, by the live board`() = runTest {
        val port = AskStandIn()
        val model = room(port)
        model.isFilled = { it == fourAcross }
        model.ask(leon, fourAcross)
        model.ask(leon, oneDown)
        assertEquals(listOf(true, false), port.asked.map { it.filled })
    }

    // MARK: Being asked

    @Test
    fun `A14 a notice adds the mark and one line, is spoken, and stays until its reader acts`() = runTest {
        val model = room(AskStandIn())
        model.freeLine(true)
        assertEquals("Leon Fischer asked you about 4 Across: Cat's cry", model.receive(notice(), context()))
        assertEquals("4 Across", model.line.showing?.clue?.label)
        assertEquals(1, model.book.asks.size)
        assertTrue(said.isEmpty(), "the asker's line is not the reader's")
        advanceTimeBy(60_000)
        assertTrue(model.line.isWhole)
        model.act()
        assertFalse(model.line.isWhole)
        assertNotNull(model.line.showing)
        assertEquals(1, model.book.asks.size)
    }

    @Test
    fun `A14 a clue that is filled in, or that the puzzle lacks, says nothing`() = runTest {
        val model = room(AskStandIn())
        assertNull(model.receive(notice(), context(filled = setOf(3, 4, 5))))
        assertEquals(1, model.book.asks.size, "back if a square is cleared")
        assertNull(model.receive(notice(ClueName(99, Direction.DOWN)), context()))
        assertNull(model.line.showing)
    }

    @Test
    fun `A14 an ask about a filled clue is said as any other`() = runTest {
        val model = room(AskStandIn())
        assertNotNull(model.receive(notice(wasFilled = true), context(filled = setOf(3, 4, 5))))
        assertEquals("4 Across", model.line.showing?.clue?.label)
    }

    @Test
    fun `A15 a notice that lands while the read is out is kept`() = runTest {
        val port = AskStandIn(RoomAsks(muted = true, asks = listOf(ask(oneDown, by = "greg"))))
        val model = room(port)
        port.whileReading = { model.receive(notice(at = 9), context()) }
        model.refresh()
        assertEquals(listOf(4, 1), model.book.asks.map { it.clue.number })
        assertEquals(true, model.isMuted)
    }

    @Test
    fun `A15 a read that fails leaves what there was`() = runTest {
        val port = AskStandIn(RoomAsks(muted = false, asks = listOf(ask(oneDown, by = "greg"))))
        val model = room(port)
        model.refresh()
        port.waits = null
        model.refresh()
        assertEquals(1, model.book.asks.size)
    }

    @Test
    fun `A13 goes with the game`() = runTest {
        val model = room(AskStandIn())
        model.receive(notice(), context())
        model.end()
        assertTrue(model.book.asks.isEmpty())
        assertNull(model.line.showing)
    }

    // MARK: Been on the clue

    private fun marked(at: Int = 1) = RoomAsks(muted = false, asks = listOf(ask(fourAcross, by = "leon", at = at, wasFilled = true)))

    @Test
    fun `A13 going from the clue ends the ask, and tells the server once`() = runTest {
        val port = AskStandIn(marked())
        val model = room(port)
        model.refresh()
        val home = mutableListOf<String>()
        model.onVisited = { clue, at -> home += "${clue.number} $at" }
        model.stand(oneDown)
        model.stand(fourAcross)
        assertEquals(1, model.book.asks.size, "being on the clue is not having been")
        model.stand(oneDown)
        assertTrue(model.book.asks.isEmpty())
        runCurrent()
        assertEquals(listOf(EndAsksRequest(fourAcross, AskSample.time(1))), port.visited)
        assertEquals(listOf("4 ${AskSample.time(1)}"), home)
        // A read that was out has the ask still, and a later ask is another.
        model.refresh()
        assertTrue(model.book.asks.isEmpty())
        port.waits = marked(at = 5)
        model.refresh()
        assertEquals(1, model.book.asks.size)
        assertEquals(1, port.visited.size)
        assertTrue(said.isEmpty(), "nobody is told")
    }

    @Test
    fun `A13 leaving the room is leaving the clue, and an open clue's ask is left alone`() = runTest {
        val port = AskStandIn(RoomAsks(false, listOf(ask(fourAcross, by = "leon", wasFilled = true), ask(fourAcross, by = "ana", at = 2))))
        val model = room(port)
        model.refresh()
        model.stand(fourAcross)
        model.stand(null)
        runCurrent()
        assertEquals(listOf("ana"), model.book.asks.map { it.by.userId })
        assertEquals(AskSample.time(0), port.visited.single().askedAt)
    }

    @Test
    fun `A13 one that did not arrive is sent again after the next welcome`() = runTest {
        val port = AskStandIn(marked())
        val model = room(port)
        model.refresh()
        port.takesVisits = false
        model.stand(fourAcross)
        model.stand(null)
        runCurrent()
        port.takesVisits = true
        model.refresh()
        assertEquals(2, port.visited.size)
        assertTrue(model.book.asks.isEmpty())
        model.refresh()
        assertEquals(2, port.visited.size)
    }

    // MARK: Dismissing

    /** A room with an ask of Leon's about 4 Across, whose line is up. */
    private suspend fun TestScope.asked(port: AskStandIn, dismissals: AskDismissals): AskRoomModel {
        port.waits = RoomAsks(muted = false, asks = listOf(ask(fourAcross, by = "leon", at = 1)))
        return room(port, dismissals).also {
            it.refresh()
            it.freeLine(true)
            it.receive(notice(), context())
        }
    }

    @Test
    fun `A26 dismissing is at once everywhere, and the server hears when Undo has gone`() = runTest {
        val dismissals = dismissals()
        val port = AskStandIn()
        val model = asked(port, dismissals)
        model.dismiss(fourAcross)
        assertTrue(model.book.asks.isEmpty())
        assertNull(model.line.showing)
        assertEquals("Dismissed 4 Across", dismissals.places.said[BAR]?.text)
        model.refresh()
        assertTrue(model.book.asks.isEmpty(), "a read has it still")
        advanceTimeBy(7_900)
        assertTrue(heard.isEmpty())
        advanceTimeBy(200)
        assertEquals(listOf("g1 4 ${AskSample.time(1)}"), heard)
        assertTrue(dismissals.places.said.isEmpty())
        model.refresh()
        assertTrue(model.book.asks.isEmpty())
        assertTrue(said.isEmpty(), "the message is not one of the room's")
    }

    @Test
    fun `A26 undo brings everything back as it was, and the server hears nothing`() = runTest {
        val dismissals = dismissals()
        val model = asked(AskStandIn(), dismissals)
        val was = model.book to model.line
        model.dismiss(fourAcross)
        dismissals.places.press(BAR)
        assertEquals(was, model.book to model.line)
        advanceTimeBy(20_000)
        assertTrue(heard.isEmpty())
    }

    @Test
    fun `A26 one that comes meanwhile is a new ask, and stays`() = runTest {
        val dismissals = dismissals()
        val model = asked(AskStandIn(), dismissals)
        model.dismiss(fourAcross)
        model.receive(notice(at = 9), context())
        assertEquals(listOf(AskSample.time(9)), model.book.asks.map { it.askedAt })
        assertNotNull(model.line.showing)
        advanceTimeBy(9_000)
        assertEquals(listOf("g1 4 ${AskSample.time(1)}"), heard)
        assertEquals(1, model.book.asks.size)
    }

    @Test
    fun `A26 the game's end sends at once, and leaving the room leaves the Undo to whoever comes back in time`() = runTest {
        val dismissals = dismissals()
        val model = asked(AskStandIn(), dismissals)
        model.dismiss(fourAcross)
        model.leave()
        advanceTimeBy(5_000)
        assertTrue(heard.isEmpty())
        val again = room(AskStandIn(RoomAsks(false, listOf(ask(fourAcross, by = "leon", at = 1)))), dismissals)
        again.refresh()
        assertTrue(again.book.asks.isEmpty())
        dismissals.places.press(BAR)
        assertEquals(1, again.book.asks.size)

        again.dismiss(fourAcross)
        again.end()
        runCurrent()
        assertEquals(1, heard.size)
    }

    @Test
    fun `A26 a send that fails says nothing, and the ask is simply there`() = runTest {
        hears = false
        val dismissals = dismissals()
        val model = asked(AskStandIn(), dismissals)
        model.dismiss(fourAcross)
        dismissals.send()
        runCurrent()
        assertEquals(1, model.book.asks.size)
        assertTrue(said.isEmpty())
        assertTrue(dismissals.places.said.isEmpty())
    }

    @Test
    fun `A26 a finger on the message stops its time, and another dismissal ends it`() = runTest {
        val dismissals = dismissals()
        val port = AskStandIn()
        val model = asked(port, dismissals)
        model.receive(notice(oneDown, at = 2), context())
        model.dismiss(fourAcross)
        dismissals.places.hold(BAR, true, Places.Hold.FINGER)
        advanceTimeBy(60_000)
        assertTrue(heard.isEmpty())
        dismissals.places.hold(BAR, false, Places.Hold.FINGER)
        advanceTimeBy(7_000)
        model.dismiss(oneDown)
        runCurrent()
        assertEquals(listOf("g1 4 ${AskSample.time(1)}"), heard)
        assertEquals("Dismissed 1 Down", dismissals.places.said[BAR]?.text)
    }

    /** Dismissed on home a moment before the room was opened. */
    @Test
    fun `A26 what is dismissed anywhere is dismissed in the room`() = runTest {
        val dismissals = dismissals()
        dismissals.dismiss(listOf(ask(fourAcross, by = "leon", at = 1), ask(oneDown, by = "ana", at = 2)), "g1", BAR)
        assertEquals("Dismissed 2 clues", dismissals.places.said[BAR]?.text)
        val model = room(AskStandIn(RoomAsks(false, listOf(ask(fourAcross, by = "leon", at = 1), ask(oneDown, by = "leon", at = 5)))), dismissals)
        model.refresh()
        assertEquals(listOf(oneDown), model.book.asks.map { it.clue }, "one asked about since still waits")
    }

    // MARK: Arriving

    @Test
    fun `A18 the cursor goes to the first empty square, once`() = runTest {
        val model = room(AskStandIn())
        model.land(fourAcross)
        val landing = model.takeLanding(AskSample.clues, filled = setOf(3))
        assertEquals(GridSelection(4, isAcross = true), landing?.at)
        assertNull(landing?.filled)
        assertNull(model.takeLanding(AskSample.clues, filled = emptySet()))
        model.land(fourAcross)
        val full = model.takeLanding(AskSample.clues, filled = setOf(3, 4, 5))
        assertEquals(GridSelection(3, isAcross = true), full?.at)
        assertEquals("4 Across", full?.filled?.label)
    }

    @Test
    fun `A19 is said of one filled in since, and never of one that was when it was asked about`() = runTest {
        for (wasFilled in listOf(false, true)) {
            val port = AskStandIn(RoomAsks(false, listOf(ask(fourAcross, by = "leon", wasFilled = wasFilled))))
            val model = room(port)
            said.clear()
            model.arrivedOnFilled(fourAcross)
            assertTrue(said.isEmpty(), "unknown until the room's asks are read")
            model.refresh()
            assertEquals(if (wasFilled) emptyList() else listOf("4 Across is filled in now."), said.map { it.text })
        }
    }

    // MARK: Mute

    @Test
    fun `A21 the switch moves at once, and back if it was not written`() = runTest {
        val port = AskStandIn()
        val model = room(port)
        model.mute(true)
        assertTrue(port.muted.isEmpty(), "unknown until it is read")
        model.refresh()
        model.mute(true)
        assertEquals(true, model.isMuted)
        port.mutes = false
        model.mute(false)
        assertEquals(true, model.isMuted)
        assertEquals(listOf(true, false), port.muted)
    }

    private companion object {
        /** The room's clue bar. */
        val BAR = Place.Room("g1")
    }
}
