package crossy.ui.asks

import org.junit.jupiter.api.Assertions.assertFalse
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.ui.ArrivalFailure
import crossy.ui.asks.AskSample.ask
import crossy.ui.asks.AskSample.room
import crossy.ui.copy.Copy
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Being asked, on home, and the way in (design/solve/ASKING.md A13, A17 to A21; PROTOCOL.md section 12h, "When to
// read").

@OptIn(ExperimentalCoroutinesApi::class)
class AskHomeModelTests {
    private val opened = mutableListOf<String>()
    private val said = mutableListOf<String>()
    private val down36 = ClueName(36, Direction.DOWN)
    private val one = room("g1", ask(down36, by = "greg", text = "Sharp turn"))
    private val two = room("g2", ask(6, Direction.ACROSS, "ana", "Ana", at = 5), ask(down36, by = "greg"), inRoom = false)

    private val heard = mutableListOf<String>()
    private lateinit var dismissals: AskDismissals

    private fun TestScope.home(port: AskHomeStandIn) = AskHomeModel(
        port, backgroundScope, now = { testScheduler.currentTime },
        dismissals = AskDismissals(backgroundScope) { gameId, clue, at -> heard.add("$gameId ${clue.number} $at") }.also { dismissals = it },
    ).also {
        it.onOpen = { gameId, clue -> opened += "$gameId ${clue.number} ${clue.direction}" }
        it.say = said::add
    }

    private fun TestScope.looking(port: AskHomeStandIn) = home(port).also {
        it.stand(isHome = true)
        it.inFront(true)
        it.account(isSignedIn = true)
        runCurrent()
    }

    @Test
    fun `A20 reads as home comes to the front and every thirty seconds, and never from the background`() = runTest {
        val port = AskHomeStandIn(one)
        val model = home(port)
        model.stand(isHome = true)
        model.inFront(true)
        runCurrent()
        assertEquals(0, port.tags.size, "nobody is signed in")
        model.account(isSignedIn = true)
        runCurrent()
        assertEquals(listOf(one), model.rooms)
        advanceTimeBy(30_001)
        assertEquals(listOf(null, "t"), port.tags)
        model.inFront(false)
        advanceTimeBy(120_000)
        assertEquals(2, port.tags.size)
        model.inFront(true)
        runCurrent()
        assertEquals(3, port.tags.size)
        model.stand(isHome = false)
        advanceTimeBy(120_000)
        assertEquals(3, port.tags.size)
    }

    @Test
    fun `A20 a card that arrives does not move the page under a finger`() = runTest {
        val port = AskHomeStandIn()
        val model = looking(port)
        port.has(one)
        model.isAtTop = false
        model.read()
        assertTrue(model.rooms.isEmpty())
        model.isAtTop = true
        assertEquals(listOf(one), model.rooms)
        model.pressed()
        port.has(two, one)
        model.read()
        assertEquals(listOf(one), model.rooms)
        advanceTimeBy(1_100)
        assertEquals(2, model.rooms.size)
    }

    @Test
    fun `A20 the words, and who comes first`() {
        assertEquals("Greg Olsen asked you about 36 Down", one.line)
        assertEquals("Sharp turn", one.words)
        assertEquals("Ana and Greg Olsen asked you about 2 clues", two.line)
        assertNull(two.words)
        assertEquals(listOf("Ana", "Greg Olsen"), two.people.map { it.displayName })
    }

    @Test
    fun `A20 a room's own card says it, and no second one does`() {
        val shown = AskedOnHome.of(listOf(one, two), shelf = setOf("g1", "g9"))
        assertEquals(setOf("g1"), shown.onCards.keys)
        assertEquals(listOf(two), shown.own)
        assertEquals(listOf(one, two), AskedOnHome.of(listOf(one, two), shelf = emptySet()).own, "a room too far down to be on the page")
        assertEquals(listOf(two), AskedOnHome.of(listOf(one, two), shelf = null).own, "its own card may be about to land")
    }

    @Test
    fun `A18 pressing joins and opens on the newest clue`() = runTest {
        val port = AskHomeStandIn()
        home(port).press(two)
        assertEquals(listOf("g2"), port.joined)
        assertEquals(listOf("g2 6 ACROSS"), opened)
        assertTrue(said.isEmpty())
    }

    @Test
    fun `A19 each refusal stays where it is and says so`() = runTest {
        val port = AskHomeStandIn()
        val model = home(port)
        for (code in listOf("ASK_ENDED", "DENIED", "RATE_LIMITED", null)) {
            port.refuses = ArrivalFailure(code)
            model.open("g1", down36)
        }
        assertTrue(opened.isEmpty())
        assertEquals(listOf(Copy.asking.ended, Copy.common.removedByHost, Copy.common.errors.unknown, Copy.common.errors.network), said)
        assertTrue(model.busy.isEmpty())
    }

    @Test
    fun `A21 muting turns the switch and nothing else, and says so once`() = runTest {
        val port = AskHomeStandIn(one)
        val model = looking(port)
        model.mute(true, "g1")
        assertEquals(listOf("g1 true"), port.muted)
        assertEquals(listOf(one.copy(muted = true)), model.rooms)
        assertEquals(listOf("Room muted"), said)
        model.mute(false, "g1")
        assertEquals(listOf(one), model.rooms)
        assertEquals(1, said.size)
    }

    @Test
    fun `A17 every read names the rooms that still wait, so the rest leave the lock screen`() = runTest {
        val port = AskHomeStandIn(one, two)
        val model = home(port)
        val rooms = mutableListOf<Set<String>>()
        model.onRead = rooms::add
        model.account(isSignedIn = true)
        model.read()
        port.has()
        model.read()
        assertEquals(listOf(setOf("g1", "g2"), emptySet()), rooms)
    }

    @Test
    fun `A13 a clue they have been on leaves home, whatever a read that was out still has`() = runTest {
        val filled = ask(down36, by = "greg", at = 1, wasFilled = true)
        val open = ask(6, Direction.ACROSS, "ana")
        val port = AskHomeStandIn(room("g1", filled), room("g2", filled, open))
        val model = looking(port)
        for (gameId in listOf("g1", "g2")) model.visited(down36, filled.askedAt, gameId)
        assertEquals(listOf(room("g2", open)), model.rooms)
        model.read()
        assertEquals(listOf(room("g2", open)), model.rooms)
        port.has(room("g1", ask(down36, by = "greg", at = 2, wasFilled = true)))
        model.read()
        assertEquals(listOf("g1"), model.rooms.map { it.face.gameId }, "asked again since")
    }

    @Test
    fun `signing out leaves nothing`() = runTest {
        val model = looking(AskHomeStandIn(one))
        model.account(isSignedIn = false)
        assertTrue(model.rooms.isEmpty())
    }

    // MARK: Dismissing

    @Test
    fun `A26 dismissing takes everything that waits in the room at once, and the server hears when Undo has gone`() = runTest {
        val port = AskHomeStandIn(two, one)
        val model = looking(port)
        var waits = emptySet<String>()
        model.onRead = { waits = it }
        model.dismiss(two)
        assertEquals(listOf(one), model.rooms)
        assertEquals("Dismissed 2 clues", dismissals.standing?.line)
        model.read()
        assertEquals(listOf(one), model.rooms, "a read has it still")
        assertEquals(setOf("g1"), waits, "its notification is out of date")
        assertTrue(heard.isEmpty())
        advanceTimeBy(8_100)
        assertEquals(setOf("g2 6 ${AskSample.time(5)}", "g2 36 ${AskSample.time(0)}"), heard.toSet())
        assertTrue(said.isEmpty())
    }

    @Test
    fun `A26 undo brings the room back in its place`() = runTest {
        val model = looking(AskHomeStandIn(two, one))
        model.dismiss(two)
        dismissals.undo()
        assertEquals(listOf(two, one), model.rooms)
        advanceTimeBy(20_000)
        assertTrue(heard.isEmpty())
    }

    @Test
    fun `A26 leaving home, or the app going out of sight, sends at once`() = runTest {
        for (leaves in listOf<AskHomeModel.() -> Unit>({ stand(isHome = false) }, { inFront(false) })) {
            heard.clear()
            val model = looking(AskHomeStandIn(one))
            model.dismiss(one)
            model.leaves()
            runCurrent()
            assertEquals(1, heard.size)
        }
    }

    @Test
    fun `A26 nothing is left for the next account`() = runTest {
        val model = looking(AskHomeStandIn(one))
        model.dismiss(one)
        model.account(isSignedIn = false)
        assertNull(dismissals.standing)
        assertFalse(dismissals.isDone(one.asks[0], "g1"))
    }
}
