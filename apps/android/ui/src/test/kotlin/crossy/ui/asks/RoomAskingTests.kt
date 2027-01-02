// The board's side of asking with no screen (RoomAsking.kt): a held square and its menu, whose turn the line is, and
// what an ask hears of the room (design/solve/ASKING.md). In the room it is AskRoomTests', and where it meets the rest of
// the room AskBesideTests'.

package crossy.ui.asks

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.AskRequest
import crossy.protocol.AskedNotice
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.RoomAsks
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.GridSelection
import crossy.ui.RoomFlare
import crossy.ui.RoomNotice
import crossy.ui.SolveHaptic
import crossy.ui.SolveHapticPlayer
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RoomAskingTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val store = GameStore()
    private val port = AskStandIn()
    private val clues = AskClues(AskSample.puzzle)
    private val felt = mutableListOf<SolveHaptic>()
    private val told = mutableListOf<String>()
    private val said = mutableListOf<RoomNotice>()
    private var waysMade = 0
    private var cursor by mutableStateOf(GridSelection(0, isAcross = true))
    private var room by mutableStateOf(
        AskSight(
            listOf(AskSample.member("me", connected = true), AskSample.member("ana", "Ana", connected = true), AskSample.member("leon", "Leon")), me = "me",
            filled = emptySet(), isOngoing = true, canAsk = true, isBoardInSight = true,
        ),
    )
    private lateinit var asks: AskRoomModel
    private lateinit var flare: RoomFlare
    private lateinit var asking: RoomAsking

    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            felt += haptic
        }

        override fun keyTick() = Unit
    }

    private fun room(isWelcomed: Boolean = true, waits: RoomAsks = RoomAsks(muted = false, asks = emptyList()), test: TestScope.() -> Unit) = runTest {
        if (isWelcomed) welcome()
        port.waits = waits
        val clock = { currentTime / 1000.0 }
        asks = AskRoomModel(port, backgroundScope, clock = clock, gameId = "g1").also { it.say = said::add }
        flare = RoomFlare(
            store, clues, backgroundScope, haptics = { hand }, tell = {}, post = { said += it }, isBoardInSight = { true }, cursor = { cursor }, moveTo = { cursor = it }, away = { emptyList() },
            onKeyUsed = {}, isStill = { true }, clock = clock, onFrame = { then -> delay(8); then() },
        )
        asking = RoomAsking(
            asks, store, clues, flare, backgroundScope, haptics = { hand }, tell = { told += it }, cursor = { cursor }, moveTo = { cursor = it }, makeWay = { waysMade++ }, sight = { room },
        )
        asking.listen()
        backgroundScope.launch { flare.follow() }
        backgroundScope.launch { asking.follow() }
        asking.refresh()
        news()
        test()
    }

    /** The screen has been drawn again. */
    private fun TestScope.news() {
        runCurrent()
        asking.catchUp()
        runCurrent()
    }

    private fun TestScope.pass(seconds: Double) {
        advanceTimeBy((seconds * 1000).toLong())
        news()
    }

    private fun welcome() = store.receive(
        ServerMessage.Welcome(
            WelcomeMessage(
                1, WelcomeMessage.SelfIdentity("me", Role.SOLVER),
                Board(
                    seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(9) { Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                    participants = listOf("me", "ana").mapIndexed { i, id -> Participant(id, id, RoomColour.wire(i), Role.SOLVER, connected = true) }, cursors = emptyList(),
                    recentCommandIds = emptyList(), stats = null,
                ),
            ),
        ),
    )

    private fun TestScope.receive(clue: ClueName = ClueName(2, Direction.DOWN), wasFilled: Boolean = false) {
        store.receive(ServerMessage.Asked(AskedNotice("leon", clue, AskSample.time(1), wasFilled)))
        news()
    }

    private fun tile() = asking.tile(isClueThere = true)

    // MARK: A held square

    @Test
    fun aHeldSquareHasItsCluesMenu_andTheCursor_A1() = room {
        assertTrue(asking.hold(4))
        assertEquals("4 Across", asking.menu?.clue?.label)
        assertEquals(GridSelection(4, isAcross = true), cursor)
        assertEquals(listOf(SolveHaptic.SQUARE_HELD), felt)
        assertEquals(0, waysMade)
    }

    @Test
    fun byNameNoCursorMoves_andWhatIsOverTheBoardGoes_A5() = room {
        asking.openMenu(asking.clueAt(GridSelection(1, isAcross = false))!!)
        assertEquals("2 Down", asking.menu?.clue?.label)
        assertNull(asking.menu?.cell)
        assertEquals(GridSelection(0, isAcross = true), cursor)
        assertEquals(1, waysMade)
    }

    @Test
    fun whoeverCannotAskHoldsASquareForNothing_A4() = room {
        room = room.copy(canAsk = false)
        assertFalse(asking.hold(4))
        assertFalse(asking.isOffered)
        room = room.copy(canAsk = true, members = room.members.take(1))
        assertFalse(asking.hold(4))
        assertFalse(asking.isOffered)
        assertEquals(GridSelection(0, isAcross = true), cursor)
        assertEquals(emptyList<SolveHaptic>(), felt)
    }

    @Test
    fun theMenuGoesWithTheGame_A4() = room {
        asking.hold(4)
        news()
        assertNotNull(asking.menu)
        room = room.copy(isOngoing = false, canAsk = false)
        news()
        assertNull(asking.menu)
    }

    @Test
    fun aNameAsksThem_andEveryoneIsACall_A6_A7() = room {
        asking.hold(4)
        val menu = asking.menu!!
        asking.choose(AskMenu.Choice.Person(menu.people.person("leon")!!), menu)
        runCurrent()
        assertNull(asking.menu)
        assertEquals(listOf(AskRequest("leon", ClueName(4, Direction.ACROSS), filled = false)), port.asked)
        room = room.copy(filled = setOf(3, 4, 5))
        cursor = GridSelection(0, isAcross = true)
        asking.choose(AskMenu.Choice.Everyone, menu)
        assertEquals(1, store.outbox.count { it is ClientMessage.Flare })
        asking.openMenu(menu.clue)
        assertTrue(asking.menu!!.isResting, "the key and the menu have one rest")
    }

    // MARK: The line

    @Test
    fun anAskIsReadOut_andIsALineUntilTheReaderGoesOn_A14_A25() = room {
        receive()
        assertEquals(listOf(Copy.asking.askedClue(names = "Leon", label = "2 Down", clue = "Tea, in Tours")), told)
        assertEquals("2 Down", asking.line?.clue?.label)
        assertNull(tile())
        asks.act()
        assertNull(asking.line)
        assertNotNull(tile())
        assertNull(asking.tile(isClueThere = false), "it is a guest of the clue's")
        tile()!!.onOpen()
        assertNotNull(asking.line)
    }

    @Test
    fun aCallGoesFirst_andTheLineIsAsItWas_A14() = room {
        receive()
        store.receive(ServerMessage.Flare(FlareNotice("ana", 6, Direction.ACROSS)))
        news()
        assertNull(asking.line)
        assertNull(tile())
        pass(6.0)
        assertNotNull(asking.line)
    }

    @Test
    fun underAListItWaits_andTheWayBackDoesNot_A14() = room {
        receive()
        room = room.copy(isBoardInSight = false)
        news()
        assertNull(asking.line)
        room = room.copy(isBoardInSight = true)
        news()
        asking.press()
        assertEquals(GridSelection(1, isAcross = false), cursor)
        assertTrue(asking.lineAction is AskLine.Action.Back)
        room = room.copy(isBoardInSight = false)
        news()
        room = room.copy(isBoardInSight = true)
        news()
        assertNull(asking.line)
    }

    @Test
    fun theWayBackGoesBack() = room {
        receive()
        asking.press()
        news()
        asking.press()
        assertEquals(GridSelection(0, isAcross = true), cursor)
        assertNull(asking.line)
    }

    /** The mark and the line go the instant the clue is filled in, though nothing was drawn between the two. */
    @Test
    fun anAskWhoseClueIsFilledInAtOnce_leavesNoLine_A13() = room {
        store.receive(ServerMessage.Asked(AskedNotice("leon", ClueName(2, Direction.DOWN), AskSample.time(1), wasFilled = false)))
        runCurrent()
        assertEquals(1, asking.marks.size)
        room = room.copy(filled = setOf(1, 4, 7))
        news()
        assertEquals(0, asking.marks.size)
        assertNull(asking.line)
    }

    // MARK: What it hears

    @Test
    fun leavingAClueThatWasFilledIn_endsTheAsk_A13() = room(waits = RoomAsks(muted = false, asks = listOf(AskSample.ask(AskSample.fourAcross, by = "leon", wasFilled = true)))) {
        room = room.copy(filled = setOf(3, 4, 5))
        cursor = GridSelection(3, isAcross = true)
        news()
        assertEquals(1, asking.marks.size)
        cursor = GridSelection(0, isAcross = true)
        news()
        assertEquals(0, asking.marks.size)
        assertEquals(listOf(AskSample.fourAcross), port.visited.map { it.clue })
    }

    @Test
    fun whoeverCameByAnAskIsOnItsClue_onceThereIsABoard_A18() = room(isWelcomed = false) {
        asks.land(AskSample.oneDown)
        news()
        assertEquals(GridSelection(0, isAcross = true), cursor)
        welcome()
        news()
        assertEquals(GridSelection(0, isAcross = false), cursor)
        assertEquals(1, waysMade)
        cursor = GridSelection(4, isAcross = true)
        news()
        assertEquals(GridSelection(4, isAcross = true), cursor, "once")
    }

    @Test
    fun aFinishedRoomOpensAsOne_A19() = room(isWelcomed = false) {
        room = room.copy(isOngoing = false, canAsk = false)
        asks.land(AskSample.oneDown)
        welcome()
        news()
        assertEquals(GridSelection(0, isAcross = true), cursor)
        assertEquals(0, waysMade)
        assertNull(asks.landing)
    }

    @Test
    fun theEndOfTheGameLeavesNothing_A13() = room(waits = RoomAsks(muted = false, asks = listOf(AskSample.ask(AskSample.fourAcross, by = "leon")))) {
        receive()
        room = room.copy(isOngoing = false, canAsk = false)
        news()
        assertEquals(0, asking.marks.size)
        assertNull(asking.line)
        assertTrue(asks.book.asks.isEmpty())
    }

    @Test
    fun aGuestHasNoSwitch_A21() = room {
        assertEquals(false, asking.isMuted)
        asking.mute(true)
        runCurrent()
        assertEquals(true, asking.isMuted)
        asks.hasPhone = false
        assertNull(asking.isMuted)
    }
}
