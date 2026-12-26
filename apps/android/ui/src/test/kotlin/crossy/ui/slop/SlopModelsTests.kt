package crossy.ui.slop

import crossy.protocol.APIErrorCode
import crossy.protocol.AskSlopRequest
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLevel
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopState
import crossy.protocol.WireTime
import crossy.slop.WaitScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsFailure
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsStandIn
import crossy.ui.crews.NEW_CREW
import crossy.ui.crews.Sample
import crossy.ui.plan.PersonClock
import java.time.ZoneId
import java.util.Locale
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

// Asking, a waiting room's link, and Slop for the account that is signed in. Twin of iOS SlopModelsTests.

@OptIn(ExperimentalCoroutinesApi::class)
class SlopModelsTests {
    private val server = SlopStandIn()
    private val lately = SlopLately(SlopShelf.InMemory())
    private val start = WireTime.milliseconds("2026-12-24T15:00:00Z")!!
    private val clock = PersonClock(ZoneId.of("America/New_York"), Locale.US, is24Hour = false)
    private var told = 0

    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun code(code: APIErrorCode) = SlopFailure(code)
    private fun failed(why: SlopFailure.Why) = SlopFailure(why)
    private fun says(failure: SlopFailure, forCrew: Boolean = false) = SlopWords.whyNot(failure, start, clock, forCrew)

    private fun TestScope.slop(vararg features: String = arrayOf("slop")) =
        SlopModel(server, backgroundScope, lately, now = { start }, onAsked = { told += 1 }).apply { account("mara", features.toList()) }

    private fun TestScope.asking(send: suspend (AskSlopRequest) -> SlopFailure? = { null }) =
        SlopAskModel(server, now = { start + testScheduler.currentTime }, send = send)

    // MARK: Asking

    @Test
    fun `the words go as they are kept, and lead into the waiting room`() = runTest {
        val slop = slop()
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED))
        var led: String? = null
        val ask = asking { request ->
            led = (slop.ask(request) as? SlopAnswer.Got)?.value
            null
        }
        ask.words = "  shrimp\n law "
        ask.size = 15
        ask.showsWords = false
        ask.make()
        assertEquals(listOf(AskSlopRequest("shrimp law", 15, SlopLevel.MEDIUM, keepsWords = true)), server.asked)
        assertEquals("w1", led)
        assertEquals(listOf(true), lately.rooms("mara").map { it.mine })
    }

    @Test
    fun `words that cannot be taken are sent nowhere, and said once Make is pressed`() = runTest {
        val ask = asking()
        ask.words = "ok"
        assertNull(ask.problem(clock))
        ask.make()
        assertEquals(Copy.slop.no.short, ask.problem(clock))
        ask.words = "x".repeat(141)
        assertEquals(Copy.slop.no.long, ask.problem(clock), "too many are said at once")
        assertFalse(ask.canMake)
        ask.words = "ham"
        assertNull(ask.problem(clock))
        assertTrue(ask.canMake)
    }

    // MARK: The two steps

    private suspend fun TestScope.poster(
        words: String, standing: SlopAsking = SlopAsking(can = true), crews: CrewsModel = CrewsModel(CrewsStandIn(), backgroundScope),
        from: String? = null,
    ): SlopPosterModel {
        server.standing = SlopAnswer.Got(standing)
        val slop = slop()
        val poster = SlopPosterModel(asking { (slop.ask(it) as? SlopAnswer.Failed)?.failure }, crews, from)
        poster.ask.load()
        poster.ask.words = words
        return poster
    }

    @Test
    fun `Next leads from the words to the choices, and pressing the prompt leads back`() = runTest {
        val poster = poster("shrimp law")
        assertEquals(SlopPosterModel.Step.TYPING, poster.step)
        assertFalse(poster.canMake, "nothing is made from the keyboard")
        poster.goOn()
        assertEquals(SlopPosterModel.Step.CHOOSING, poster.step)
        assertTrue(poster.canMake)
        poster.goBack()
        assertEquals(SlopPosterModel.Step.TYPING, poster.step)
        assertEquals("shrimp law", poster.ask.words)
    }

    @Test
    fun `Next needs words, and says what is wrong with them`() = runTest {
        assertFalse(poster("").canGoOn)
        for ((words, says) in listOf("ok" to Copy.slop.no.short, "x".repeat(141) to Copy.slop.no.long)) {
            val poster = poster(words)
            assertTrue(poster.canGoOn)
            poster.goOn()
            assertEquals(SlopPosterModel.Step.TYPING, poster.step)
            assertEquals(says, poster.ask.problem(clock))
        }
    }

    @Test
    fun `whoever cannot ask cannot go on or make, and busy stops nobody`() = runTest {
        val full = SlopAsking(can = false, why = "dayFull", nextAt = "2026-12-24T16:00:00Z", left = 0)
        for ((standing, may) in listOf(full to false, SlopAsking(false, "closed") to false, SlopAsking(false, "busy") to true)) {
            val poster = poster("shrimp law", standing)
            assertEquals(may, poster.canGoOn, "$standing")
            poster.goOn()
            assertEquals(may, poster.canMake, "$standing")
        }
    }

    @Test
    fun `what stops Make is said under the poster, and a guest is stopped for good`() = runTest {
        for ((why, again) in listOf(
            failed(SlopFailure.Why.Offline) to true, code(APIErrorCode.SLOP_BUSY) to true, code(APIErrorCode.FULL_ACCOUNT_REQUIRED) to false,
        )) {
            val poster = poster("shrimp law")
            server.asks = SlopAnswer.Failed(why)
            poster.goOn()
            poster.make()
            assertEquals(SlopPosterModel.Step.CHOOSING, poster.step)
            assertEquals(says(why), poster.ask.problem(clock))
            assertEquals(again, poster.canMake, "$why")
        }
    }

    @Test
    fun `the switch shows the prompt to friends until somebody turns the switch off`() = runTest {
        val poster = poster("shrimp law")
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED))
        assertTrue(poster.ask.showsWords)
        poster.ask.showsWords = false
        poster.goOn()
        poster.make()
        assertEquals(true, server.asked.last().keepsWords)
    }

    // MARK: Whom for

    private fun TestScope.crews(vararg ids: String): CrewsModel {
        val port = CrewsStandIn()
        port.crewList = CrewsAnswer.Got(ids.map { Sample.crew(it, name = it) })
        val crews = CrewsModel(port, backgroundScope)
        crews.account("priya", listOf("crews"))
        runCurrent()
        return crews
    }

    /** Asking a crew sends an invitation to each of its people, so the app never chooses one by itself. */
    @Test
    fun `a puzzle is for just them, unless they choose a crew or came from one`() = runTest {
        val crews = crews("sunday", "lunch")
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED))
        val alone = poster("shrimp law", crews = crews)
        assertNull(alone.crew)
        alone.goOn()
        alone.make()
        assertNull(server.asked.last().crewId)

        val chosen = poster("shrimp law", crews = crews)
        chosen.goOn()
        chosen.choose("lunch")
        chosen.make()
        assertEquals("lunch", server.asked.last().crewId)

        val from = poster("shrimp law", crews = crews, from = "sunday")
        assertEquals("sunday", from.crew?.crewId)
        from.choose(null)
        from.goOn()
        from.make()
        assertNull(server.asked.last().crewId)
    }

    @Test
    fun `asking for a new crew makes the crew, and a second try is for the same one`() = runTest {
        val port = CrewsStandIn()
        port.made = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_LIMIT))
        val crews = CrewsModel(port, backgroundScope)
        crews.account("priya", listOf("crews"))
        runCurrent()
        val poster = poster("shrimp law", crews = crews, from = NEW_CREW)
        poster.goOn()
        assertEquals(Copy.crews.new, poster.crewName)
        assertEquals(listOf(NEW_CREW), poster.crews.map { it.crewId })
        assertEquals(emptyList<String>(), port.calls("make"))
        // No crew, and nothing asked of Slop.
        poster.make()
        assertEquals(Copy.crews.error.limit, poster.ask.problem(clock))
        assertTrue(server.asked.isEmpty())
        port.made = CrewsAnswer.Got(Sample.crew("made", name = null))
        server.asks = SlopAnswer.Failed(code(APIErrorCode.SLOP_BUSY))
        poster.make()
        poster.make()
        assertEquals(2, port.calls("make").size)
        assertEquals(listOf<String?>("made", "made"), server.asked.map { it.crewId })
    }

    /** Nobody is asked whose name is not on the screen. */
    @Test
    fun `a crew that is not known is not asked`() = runTest {
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED))
        val poster = poster("shrimp law", crews = crews(), from = "gone")
        assertNull(poster.crew)
        poster.goOn()
        poster.make()
        assertEquals(listOf<String?>(null), server.asked.map { it.crewId })
    }

    @Test
    fun `why a crew was not asked is said until they choose again`() = runTest {
        val crews = crews("sunday", "lunch")
        for ((why, says) in listOf(
            code(APIErrorCode.CREW_NOT_FOUND) to Copy.slop.no.crew, failed(SlopFailure.Why.Often) to Copy.crews.newGame.tooMany,
        )) {
            val poster = poster("shrimp law", crews = crews, from = "sunday")
            server.asks = SlopAnswer.Failed(why)
            poster.goOn()
            poster.make()
            assertEquals(says, poster.ask.problem(clock))
            poster.choose("lunch")
            assertNull(poster.ask.problem(clock))
        }
        // With no crew the same answer is about the person.
        val alone = poster("shrimp law", crews = crews)
        alone.goOn()
        alone.make()
        assertEquals(Copy.slop.no.often, alone.ask.problem(clock))
    }

    // MARK: Who may ask

    @Test
    fun `whoever cannot ask is told before they type, and how many are left only when one is`() = runTest {
        class Case(val standing: SlopAsking, val says: String?, val blocks: Boolean, val last: Boolean)
        for (case in listOf(
            Case(SlopAsking(true, left = 4), null, blocks = false, last = false),
            Case(SlopAsking(true, left = 1), null, blocks = false, last = true),
            Case(SlopAsking(true), null, blocks = false, last = false),
            Case(SlopAsking(false, "closed", left = 1), Copy.slop.no.closed, blocks = true, last = false),
            Case(SlopAsking(false, "busy"), Copy.slop.no.busy, blocks = false, last = false),
            Case(SlopAsking(false, "running", left = 2), null, blocks = false, last = false),
        )) {
            server.standing = SlopAnswer.Got(case.standing)
            val ask = asking()
            ask.load()
            assertEquals(case.says, ask.problem(clock), "${case.standing}")
            assertEquals(case.blocks, ask.isBlocked, "${case.standing}")
            assertEquals(if (case.last) "1 Slop puzzle left." else null, ask.left, "${case.standing}")
        }
    }

    @Test
    fun `no puzzles left says when, by the person's own clock`() {
        fun until(nextAt: String) = says(SlopFailure(APIErrorCode.SLOP_DAY_FULL, nextAt = nextAt))
        // To the minute after, so at that minute it is true.
        assertEquals("You can ask for another puzzle at 4:11 PM.", until("2026-12-24T21:10:20.000Z"))
        assertEquals("You can ask for another puzzle tomorrow at 9:00 AM.", until("2026-12-25T14:00:00.000Z"))
        // A month's count resets weeks from now.
        assertEquals("You can ask for another puzzle on January 20.", until("2027-01-20T15:00:00.000Z"))
        assertEquals(Copy.slop.no.often, until("2026-12-24T14:00:00.000Z"))
    }

    /** The count resets under an open page: the page waits for that and asks again (PROTOCOL.md 12f). */
    @Test
    fun `when the count resets under the page, they can ask again`() = runTest {
        val nextAt = "2026-12-24T16:00:00.000Z"
        server.standing = SlopAnswer.Got(SlopAsking(can = false, why = "dayFull", nextAt = nextAt, left = 0))
        val ask = asking()
        ask.load()
        assertEquals(nextAt, ask.fullUntil)
        assertTrue(ask.isBlocked)
        server.standing = SlopAnswer.Got(SlopAsking(can = true, left = 2))
        backgroundScope.launch { ask.waitUntilOpen() }
        advanceTimeBy(3_600_000)
        assertEquals(1, server.calls.size)
        advanceTimeBy(1_500)
        assertNull(ask.fullUntil)
        assertFalse(ask.isBlocked)
        ask.waitUntilOpen()
        assertEquals(2, server.calls.size, "nothing to wait for")
    }

    /** How many are left is read again after a puzzle is asked for, whatever came of asking. */
    @Test
    fun `asking is told, also when nothing came of it`() = runTest {
        val slop = slop()
        val request = AskSlopRequest("ham", 9, SlopLevel.EASY, keepsWords = false)
        slop.ask(request)
        assertEquals(1, told)
        server.waits(SlopMade.wait(SlopState.STOPPED))
        val room = slop.room("w1")
        room.look()
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED, id = "a2"))
        room.askAgain(request)
        assertEquals(2, told)
    }

    /** Asked on another device: the server says where that puzzle is, and pressing Make leads there. */
    @Test
    fun `a puzzle being made already is where asking leads`() = runTest {
        server.asks = SlopAnswer.Failed(SlopFailure(APIErrorCode.SLOP_RUNNING, waitingRoomId = "w7"))
        assertEquals(SlopAnswer.Got("w7"), slop().ask(AskSlopRequest("ham", 9, SlopLevel.EASY, keepsWords = false)))
    }

    // MARK: Coming back

    @Test
    fun `a running puzzle is found again, and a finished one is forgotten`() = runTest {
        val slop = slop()
        lately.remember(SlopLatelyRoom("w1", SlopMade.token, mine = true), "mara")
        server.waits(SlopMade.wait())
        assertEquals("w1", slop.running())
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1"))
        assertNull(slop.running())
        assertEquals(emptyList<SlopLatelyRoom>(), lately.rooms("mara"))
    }

    @Test
    fun `the row on Puzzles leads back in, then says the puzzle is ready`() = runTest {
        val slop = slop(features = emptyArray())
        lately.remember(SlopLatelyRoom("w1", SlopMade.token, mine = false), "mara")
        server.waits(SlopMade.settled())
        val watching = backgroundScope.launch { slop.watch() }
        runCurrent()
        assertEquals("w1", slop.making?.roomId, "a friend with no Slop of their own finds the waiting room again too")
        assertTrue(slop.hasRow)
        val room = slop.making
        advanceTimeBy(2_001)
        assertSame(room, slop.making)
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1"))
        advanceTimeBy(2_001)
        assertNull(slop.making)
        assertEquals(SlopModel.Ready("g1", "Coo d'État"), slop.ready)
        assertEquals(emptyList<SlopLatelyRoom>(), lately.rooms("mara"))
        assertTrue(watching.isCompleted, "nothing more to watch")
        slop.opened()
        assertFalse(slop.hasRow)
    }

    /** Finished while the app was closed, it is among their rooms like any other. */
    @Test
    fun `a puzzle finished while nobody looked is not announced`() = runTest {
        val slop = slop()
        val room = slop.room("w1")
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1"))
        room.look()
        assertTrue(slop.tell(room))
        assertNull(slop.ready)
    }

    @Test
    fun `without the feature, and in no waiting room, nothing is asked`() = runTest {
        val slop = slop(features = emptyArray())
        assertFalse(slop.isOn)
        slop.watch()
        assertNull(slop.running())
        assertEquals(emptyList<String>(), server.calls)
    }

    @Test
    fun `what this phone keeps is ids for one account, and goes with signing out, INV-S11`() = runTest {
        val slop = slop()
        lately.remember(SlopLatelyRoom("w1", SlopMade.token, mine = true), "mara")
        assertEquals(emptyList<SlopLatelyRoom>(), lately.rooms("ivo"))
        repeat(6) { lately.remember(SlopLatelyRoom("r$it", SlopMade.token, mine = false), "mara") }
        assertEquals(listOf("r5", "r4", "r3", "r2"), lately.rooms("mara").map { it.roomId })
        slop.forget()
        assertEquals(emptyList<SlopLatelyRoom>(), lately.rooms("mara"))
    }

    // MARK: The link

    private fun view(state: SlopLinkView.State, people: List<String?> = listOf("Mara"), host: String? = "Mara", words: String? = null) =
        SlopLinkView(state, host, people, words = words)

    private suspend fun link(state: SlopLinkView.State): SlopLinkModel {
        server.link = SlopAnswer.Got(view(state))
        return SlopLinkModel(SlopMade.token, server).also { it.load() }
    }

    @Test
    fun `the link leads into the waiting room, or the game it became`() = runTest {
        val model = link(SlopLinkView.State.WAITING)
        for (to in listOf(JoinedSlop.WaitingRoom("w1"), JoinedSlop.Game("g1"))) {
            server.joined = SlopAnswer.Got(to)
            assertEquals(to, model.join())
        }
    }

    /** A finished board is the answer, so a stranger never gets a seat in it. A room of their own is another
     *  matter, and takes a press that said so. */
    @Test
    fun `a puzzle solved by others starts a room of one's own only when the button said so, INV-6`() = runTest {
        server.joined = SlopAnswer.Failed(SlopFailure(APIErrorCode.SLOP_OVER, puzzleId = "p1"))
        val model = link(SlopLinkView.State.WAITING)
        server.link = SlopAnswer.Got(view(SlopLinkView.State.SOLVED))
        assertNull(model.join())
        assertEquals(SlopLinkView.State.SOLVED, (model.link as SlopLinkModel.Link.Open).view.state)
        assertFalse("game p1" in server.calls)
        assertEquals(JoinedSlop.Game("game"), model.join())
        assertTrue("game p1" in server.calls)
    }

    @Test
    fun `each end of a link is told from the others`() = runTest {
        val model = link(SlopLinkView.State.WAITING)
        server.joined = SlopStandIn.offline
        model.join()
        assertEquals(failed(SlopFailure.Why.Offline), model.problem)
        server.joined = SlopAnswer.Failed(code(APIErrorCode.DENIED))
        model.join()
        assertEquals(SlopLinkModel.Link.Denied, model.link)
        server.link = SlopAnswer.Failed(code(APIErrorCode.SLOP_LINK_NOT_FOUND))
        model.load()
        assertEquals(SlopLinkModel.Link.NotFound, model.link)
    }

    // MARK: Words

    @Test
    fun `every line has its words, and a friend is never told of a refusal`() {
        val wait = SlopMade.wait { it.copy(ahead = 2, entries = 30) }
        val said = WaitScreen.Line.entries.map { SlopWords.line(it, wait, yours = true, tryNumber = 6) }
        assertEquals(WaitScreen.Line.entries.size, said.toSet().size)
        assertTrue(said.none { it.isEmpty() })
        assertEquals(Copy.slop.over.unfinished, SlopWords.line(WaitScreen.Line.REFUSED, wait, yours = false, tryNumber = null))
        assertEquals(Copy.slop.over.friendBody(name = "Mara Voss"), SlopWords.over(WaitScreen.Line.UNFINISHED, wait, yours = false))
        assertEquals(Copy.slop.over.refusedBody, SlopWords.over(WaitScreen.Line.REFUSED, wait, yours = true))
    }

    @Test
    fun `a time is the server's or none`() {
        assertNull(SlopWords.usual(null))
        assertEquals("Usually takes about 70 seconds", SlopWords.usual(68.0))
        assertEquals("Usually takes about 2 minutes", SlopWords.usual(118.0))
    }

    @Test
    fun `whoever is in the link's room is named and counted`() {
        assertEquals("Mara and Someone", SlopWords.names(listOf("Mara", null)))
        assertTrue(SlopWords.names(listOf("A", "B", "C", "D", "E", "F")).contains(Copy.crews.more(count = 2)))
        assertNull(SlopWords.company(view(SlopLinkView.State.NEVER_MADE, people = emptyList())))
        assertTrue(SlopWords.asked(view(SlopLinkView.State.WAITING, words = "it's ham")).contains("it’s ham"))
    }
}
