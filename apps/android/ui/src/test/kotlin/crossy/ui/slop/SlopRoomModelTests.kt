package crossy.ui.slop

import crossy.design.RoomSlots
import crossy.protocol.APIErrorCode
import crossy.protocol.AskSlopRequest
import crossy.protocol.CrewBrief
import crossy.protocol.CrewPerson
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLevel
import crossy.protocol.SlopPerson
import crossy.protocol.SlopState
import crossy.protocol.SlopTry
import crossy.protocol.SlopWhyFailed
import crossy.slop.SlopSuit
import crossy.slop.WaitScreen
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewChair
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

// A waiting room as a screen knows it: the twin of apps/web/src/slop/waitStore.test.ts and iOS
// SlopRoomModelTests, with what the screen plays of it.

@OptIn(ExperimentalCoroutinesApi::class)
class SlopRoomModelTests {
    private val server = SlopStandIn()
    private val lately = SlopLately(SlopShelf.InMemory())
    private val offline = SlopFailure(SlopFailure.Why.Offline)
    private val ham = AskSlopRequest("ham", 9, SlopLevel.EASY, keepsWords = false)

    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun TestScope.model(you: String = "mara") = SlopRoomModel("w1", you, server, lately, backgroundScope, now = { 0 })

    // MARK: Asking the server

    @Test
    fun `the tag goes with the next ask, and what there was stays when nothing changed, PROTOCOL 12e`() = runTest {
        val room = model()
        server.waits(SlopMade.wait(), tag = "t1")
        room.look()
        assertEquals(SlopRoomModel.State.Open, room.state)
        server.room = SlopAnswer.Got(SlopWaitAnswer.Unchanged)
        room.look()
        assertEquals(listOf("wait w1 -", "wait w1 t1"), server.calls)
        assertEquals("a pigeon's five year plan", room.wait?.ask?.words)
    }

    @Test
    fun `a room is asked for every two seconds, and no more once there is a game, PROTOCOL 12e`() = runTest {
        server.waits(SlopMade.wait())
        val room = model()
        backgroundScope.launch { room.keepLooking() }
        runCurrent()
        advanceTimeBy(1_999)
        assertEquals(1, server.calls.size)
        advanceTimeBy(2)
        assertEquals(2, server.calls.size)
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1"))
        advanceTimeBy(2_000)
        assertEquals("g1", room.gameId)
        assertEquals(3, server.calls.size)
        advanceTimeBy(60_000)
        room.look()
        assertEquals(3, server.calls.size)
    }

    /** Going behind something else ends the look, and coming back starts another, which asks at once. */
    @Test
    fun `nobody looking asks for nothing, and coming back asks at once`() = runTest {
        server.waits(SlopMade.wait())
        val room = model()
        val looking = backgroundScope.launch { room.keepLooking() }
        runCurrent()
        looking.cancel()
        advanceTimeBy(60_000)
        assertEquals(1, server.calls.size)
        backgroundScope.launch { room.keepLooking() }
        runCurrent()
        assertEquals(2, server.calls.size)
    }

    @Test
    fun `with the network away the last answer stays, and the screen says so`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        server.room = SlopStandIn.offline
        room.look()
        assertTrue(room.isOffline)
        assertEquals(SlopRoomModel.State.Open, room.state)
        server.room = SlopAnswer.Got(SlopWaitAnswer.Unchanged)
        room.look()
        assertFalse(room.isOffline)
    }

    @Test
    fun `before any answer a failure is all there is, and trying again works`() = runTest {
        val room = model()
        room.look()
        assertEquals(SlopRoomModel.State.Failed(offline), room.state)
        server.waits(SlopMade.wait())
        room.look()
        assertEquals(SlopRoomModel.State.Open, room.state)
    }

    @Test
    fun `somebody else's room is gone, and forgotten`() = runTest {
        lately.remember(SlopLatelyRoom("w1", SlopMade.token, mine = true), "mara")
        server.room = SlopAnswer.Failed(SlopFailure(APIErrorCode.SLOP_NOT_FOUND))
        val room = model()
        room.look()
        assertEquals(SlopRoomModel.State.Gone, room.state)
        assertEquals(emptyList<SlopLatelyRoom>(), lately.rooms("mara"))
    }

    // MARK: What a person does

    @Test
    fun `a square shows at once, and the last picked is the last sent`() = runTest {
        val room = model()
        server.waits(SlopMade.settled())
        room.look()
        room.pick(0)
        assertEquals(0, room.yourStart)
        room.pick(9)
        runCurrent()
        assertEquals(9, room.yourStart)
        assertEquals(listOf("start 9"), server.calls.filter { it.startsWith("start") })
        room.pick(4)
        assertEquals(9, room.yourStart, "a black square is nowhere to start")
    }

    @Test
    fun `an answer that was on its way does not take back what a person did`() = runTest {
        val room = model()
        server.waits(SlopMade.settled())
        room.look()
        server.before = { if (it == "wait") room.pick(9) }
        room.look()
        runCurrent()
        assertEquals(9, room.yourStart)
    }

    @Test
    fun `keeping the words shows at once, and goes back when nothing came of asking`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        room.keepWords(true)
        assertEquals(true, room.wait?.ask?.wordsPrivate)
        assertNull(room.wordsForArt, "private words are in no picture, not even for whoever typed them")
        server.kept = SlopStandIn.offline
        room.keepWords(false)
        assertEquals(true, room.wait?.ask?.wordsPrivate)
        assertEquals(offline, room.problem)
    }

    @Test
    fun `a puzzle that was finished first is not stopped`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        server.stopped = SlopAnswer.Got(SlopMade.settled(SlopState.READY, gameId = "g1"))
        room.stop()
        assertEquals("g1", room.gameId)
    }

    @Test
    fun `other words stop the one that is running, then ask`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        server.calls.clear()
        server.stopped = SlopAnswer.Got(SlopMade.wait(SlopState.STOPPED))
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED, id = "a2"))
        assertNull(room.askAgain(ham))
        assertEquals(listOf("asking", "stop", "ask w1"), server.calls)
        assertEquals("a2", room.wait?.ask?.askId)
    }

    /** Stopping the one that is running would lose it and get them nothing. */
    @Test
    fun `with no puzzles left the one that is running is left alone`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        server.calls.clear()
        server.standing = SlopAnswer.Got(SlopAsking(can = false, why = "running", nextAt = "2999-01-01T00:00:00.000Z", left = 0))
        assertEquals(APIErrorCode.SLOP_DAY_FULL, room.askAgain(ham)?.code)
        assertEquals(listOf("asking"), server.calls)
    }

    // MARK: What the screen plays

    @Test
    fun `the line waits for the last patterns to be shown`() = runTest {
        val room = model()
        server.waits(SlopMade.wait(SlopState.GRID) { it.copy(tries = listOf(SlopTry(1, SlopMade.mask), SlopTry(2, SlopMade.mask))) })
        room.look()
        assertTrue(room.hasBoard)
        assertEquals(WaitScreen.Line.PLACING, room.line)
        server.waits(SlopMade.settled())
        room.look()
        assertEquals(WaitScreen.Line.PLACING, room.line, "the pattern is final, and is not on the screen yet")
        assertNull(room.pattern)
        room.showLastPattern()
        assertEquals(WaitScreen.Line.WRITING, room.line)
        assertEquals(30, room.pattern?.entries?.size)
        assertEquals(SlopSuit.WRITING, room.scenes?.now?.step)
    }

    @Test
    fun `a new ask starts the patterns and the jokes again`() = runTest {
        val room = model()
        server.waits(SlopMade.settled())
        room.look()
        server.waits(SlopMade.wait(SlopState.QUEUED, id = "a2"))
        room.look()
        assertFalse(room.hasBoard)
        assertEquals(0, room.scenes?.now?.id)
    }

    /** A refusal is told to the person who asked. A friend reads that the puzzle could not be finished, and
     *  the art says the same to both. */
    @Test
    fun `how a puzzle ended, for each reader`() = runTest {
        server.waits(SlopMade.wait(SlopState.REFUSED))
        val yours = model()
        yours.look()
        assertEquals(WaitScreen.Line.REFUSED, yours.line)
        server.waits(SlopMade.wait(SlopState.FAILED) { it.copy(why = SlopWhyFailed.UNFINISHED, words = null) })
        val theirs = model("ivo")
        theirs.look()
        assertEquals(WaitScreen.Line.UNFINISHED, theirs.line)
        assertEquals(yours.scenes?.now?.step, theirs.scenes?.now?.step)
        assertNull(yours.wordsForArt)
    }

    @Test
    fun `longer than usual is said of what this screen watched, and only when the server measured`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        room.watched(900.0)
        assertFalse(room.isLong)
        server.waits(SlopMade.wait { it.copy(usuallySeconds = 60.0) })
        room.look()
        room.watched(70.0)
        assertFalse(room.isLong)
        room.watched(10.0)
        assertTrue(room.isLong)
    }

    /** The colours are the ones the room will give them (vectors/identity/room-colors.json). */
    @Test
    fun `everybody has the colour the room will give them`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        assertEquals(RoomSlots.assign(inOrder = listOf("mara", "ivo")), room.slots)
        assertEquals(2, room.slots.values.toSet().size)
    }

    // MARK: A crew's waiting room

    private fun crew() = CrewBrief(
        "c1", "Sunday crew",
        listOf("mara" to 4, "ivo" to 7, "jun" to 2).map { (id, slot) -> CrewPerson(id, id, null, slot, "2026-06-01T12:00:00Z", asked = false) },
    )

    /** An empty chair says only that its person is not here yet. */
    @Test
    fun `a crew has a chair for each person, filled while they are here, PROTOCOL 12e`() = runTest {
        val room = model()
        server.waits(SlopMade.wait().copy(crew = crew(), people = listOf(SlopPerson("mara", "mara"), SlopPerson("ivo", "ivo", here = false))))
        room.look()
        assertEquals(listOf("mara", "ivo", "jun"), room.chairs.map { it.id })
        assertEquals(listOf(CrewChair.Stands.UP, CrewChair.Stands.BACK, CrewChair.Stands.BACK), room.chairs.map { it.stands })
        assertTrue(room.chairs.all { it.note == null })
        assertEquals(listOf("jun"), room.toCome.map { it.userId }, "Ivo has been, and is among the people")
    }

    @Test
    fun `a crew's waiting room has the crew's colours, also for whoever came by the link, D28`() = runTest {
        val room = model()
        server.waits(SlopMade.wait().copy(crew = crew(), people = listOf("mara", "ivo", "ben").map { SlopPerson(it, it) }))
        room.look()
        assertEquals(listOf(4, 7, 2), listOf("mara", "ivo", "jun").map { room.slots[it] })
        assertFalse(room.slots.getValue("ben") in listOf(4, 7, 2))
    }

    @Test
    fun `a room of no crew has no chairs`() = runTest {
        val room = model()
        server.waits(SlopMade.wait())
        room.look()
        assertEquals(emptyList<CrewChair>(), room.chairs)
        assertEquals(emptyList<CrewPerson>(), room.toCome)
    }
}
