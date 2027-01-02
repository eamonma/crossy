// A room's people at their finish with no screen (FinishStand.kt): when the page has rows to offer, and what the crews are
// told of it. Who is offered what is FinishOfferModelTests', and in the room it is CrewRoomTests' and LiveFinishTests'.

package crossy.ui.crews

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.Role
import crossy.ui.EndgameAfterRow
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class FinishStandTests {
    private val server = CrewsStandIn()
    private lateinit var crews: CrewsModel
    private lateinit var stand: FinishStand
    private var room by mutableStateOf<FinishedRoom?>(null)
    private var isPlaying by mutableStateOf(true)

    @BeforeEach
    fun setUp() = EnglishCopy.install()

    private fun of(vararg people: String) =
        FinishedRoom("g", "2026-12-22T19:58:00.000Z", "Tuesday Mini", people.map { NextGame.Person(it, it, avatarUrl = null, slot = 0, role = Role.SOLVER) }, CrewRoom())

    private suspend fun TestScope.open() {
        crews = CrewsModel(server, backgroundScope)
        crews.stand(CrewsScreen.Room("g"))
        crews.account("maya", listOf("crews"))
        crews.inFront(true)
        crews.reload()
        runCurrent()
        stand = FinishStand(crews, finish = { CrewFinishRoom(crews, "g", "Tuesday Mini", CrewRoom(), onNext = {}, onCrew = {}) }, room = { room }, isPlaying = { isPlaying })
    }

    private fun kinds() = stand.rows.map { it.kind }

    /** An invitation that follows this finish. */
    private fun waits() {
        server.list = Sample.list(waiting = listOf(Sample.waiting(Sample.puzzle("p", from = "g"))))
    }

    @Test
    fun whileThePuzzleIsBeingSolvedNothingIsOfferedAndNobodyIsTold() = runTest {
        waits()
        open()
        isPlaying = false
        stand.tell()
        stand.learn()
        assertEquals(emptyList<EndgameAfterRow.Kind>(), kinds())
        assertNull(crews.placement?.card)
        assertEquals(emptyList<String>(), server.calls("room"))
    }

    @Test
    fun theRowsWaitForTheTitles_andStayWhereTheyAreWatchedAgain() = runTest {
        server.crewList = CrewsAnswer.Got(listOf(Sample.crew("sun", "Sunday crew")))
        open()
        room = of("maya", "theo", "dot")
        stand.tell()
        assertEquals(emptyList<EndgameAfterRow.Kind>(), kinds())
        isPlaying = false
        stand.tell()
        assertEquals(listOf(EndgameAfterRow.Kind.PUZZLE, EndgameAfterRow.Kind.NEXT), kinds())
        isPlaying = true
        stand.tell()
        assertEquals(listOf(EndgameAfterRow.Kind.PUZZLE, EndgameAfterRow.Kind.NEXT), kinds())
    }

    /** It comes in over nothing while the titles play, and is this page's after. */
    @Test
    fun anInvitationWaitsForTheTitlesToo() = runTest {
        waits()
        open()
        room = of("maya", "wes")
        stand.tell()
        assertNull(crews.placement?.card)
        isPlaying = false
        stand.tell()
        assertEquals("p", crews.placement?.card)
        isPlaying = true
        stand.tell()
        assertEquals("p", crews.placement?.card)
    }

    @Test
    fun theRoomIsReadOnce_andAgainForWhoeverComes() = runTest {
        open()
        room = of("maya", "wes")
        stand.learn()
        stand.learn()
        assertEquals(1, server.calls("room").size)
        room = of("maya", "wes", "dot")
        stand.learn()
        assertEquals(2, server.calls("room").size)
    }
}
