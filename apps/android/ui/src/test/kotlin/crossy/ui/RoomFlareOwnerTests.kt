// Calling the room and being called with no screen (RoomFlare.kt): what is sent and told, what a call shows and for how
// long, and going there and back (design/solve/FLARE.md). In the room it is RoomFlareTests', and where it meets the rest
// of the room RoomCallTests'.

package crossy.ui

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.Direction
import crossy.protocol.FlareNotice
import crossy.protocol.GameAbandonedMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.asks.AskClues
import crossy.ui.asks.AskSample
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.CompletableDeferred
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
class RoomFlareOwnerTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val store = GameStore()
    private val felt = mutableListOf<SolveHaptic>()
    private val told = mutableListOf<String>()
    private val posted = mutableListOf<RoomNotice>()
    private var isInSight = true
    private var isStill = false
    private var cursor = GridSelection(0, isAcross = true)
    private var away = emptyList<RosterMember>()
    private var used = 0

    /** How far the clock is ahead of whatever waits, as where the phone is busy or asleep, and how far each reading takes it. */
    private var ahead = 0.0
    private var creep = 0.0

    /** Nothing is drawn until it is, as while the reader is somewhere else on their phone. */
    private var isBack = CompletableDeferred(Unit)
    private lateinit var flare: RoomFlare

    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            felt += haptic
        }

        override fun keyTick() = Unit
    }

    private fun room(role: Role = Role.SOLVER, test: TestScope.() -> Unit) = runTest {
        welcome(role)
        flare = RoomFlare(
            store, AskClues(AskSample.puzzle), backgroundScope, haptics = { hand }, tell = { told += it }, post = { posted += it }, isBoardInSight = { isInSight }, cursor = { cursor },
            moveTo = { cursor = it }, away = { away }, onKeyUsed = { used++ }, isStill = { isStill }, clock = { (currentTime / 1000.0 + ahead).also { ahead += creep } },
            onFrame = { then -> isBack.await(); delay(8); then() },
        )
        backgroundScope.launch { flare.follow() }
        runCurrent()
        test()
    }

    private fun TestScope.pass(seconds: Double) {
        advanceTimeBy((seconds * 1000).toLong())
        runCurrent()
    }

    private fun welcome(role: Role = Role.SOLVER) = store.receive(
        ServerMessage.Welcome(
            WelcomeMessage(
                1, WelcomeMessage.SelfIdentity("me", role),
                Board(
                    seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(9) { Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                    participants = listOf("me", "mara", "jun").mapIndexed { i, id -> Participant(id, id, RoomColour.wire(i), if (i == 0) role else Role.SOLVER, connected = true) },
                    cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                ),
            ),
        ),
    )

    private fun TestScope.calls(who: String, cell: Int, direction: Direction = Direction.ACROSS) {
        store.receive(ServerMessage.Flare(FlareNotice(who, cell, direction)))
        runCurrent()
    }

    private fun TestScope.abandon() {
        store.receive(ServerMessage.GameAbandoned(GameAbandonedMessage(2, AskSample.time(0), by = "mara")))
        runCurrent()
    }

    private fun key(): CallKey = flare.key(store.render.value, GridGround.STUDIO)!!

    private fun sent() = store.outbox.filterIsInstance<ClientMessage.Flare>().map { it.message.cell to it.message.direction }

    // MARK: The key

    @Test
    fun aHoldCallsOnce_keepsTheFan_andRests_F3_F5() = room {
        key().onDown()
        assertEquals(1, used)
        pass(0.4)
        assertEquals(emptyList<Any>(), sent())
        pass(0.2)
        assertEquals(listOf(0 to Direction.ACROSS), sent())
        assertEquals(listOf(SolveHaptic.FLARE_SENT), felt)
        assertEquals(listOf(Copy.room.flare.sent(label = "1 Across")), posted.map { it.text })
        assertEquals(2, used)
        pass(3.0)
        key().onUp()
        key().onActivate()
        assertEquals(1, sent().size)
        assertEquals(1, posted.size)
        assertTrue(flare.isResting)
        pass(6.0)
        assertFalse(flare.isResting)
    }

    @Test
    fun aTapSaysHow_andCallsNobody_F3() = room {
        key().onDown()
        pass(0.1)
        key().onUp()
        pass(2.0)
        assertEquals(emptyList<Any>(), sent())
        assertEquals(listOf(Copy.room.flare.holdHint), posted.map { it.text })
    }

    @Test
    fun aKeyThatGoesFromUnderTheFinger_orAGameThatEnds_callsNobody_F2() = room {
        key().onDown()
        pass(0.2)
        flare.letGo()
        pass(1.0)
        key().onDown()
        pass(0.2)
        abandon()
        pass(1.0)
        assertEquals(emptyList<Any>(), sent())
        assertNull(flare.key(store.render.value, GridGround.STUDIO))
    }

    @Test
    fun whoeverWatchesHasNoKey_F2() = room(role = Role.SPECTATOR) {
        assertNull(flare.key(store.render.value, GridGround.STUDIO))
    }

    @Test
    fun aCallFromAClueGoesThere_andSharesTheKeysRest_A7() = room {
        flare.callEveryone(GridSelection(4, isAcross = false))
        flare.callEveryone(GridSelection(4, isAcross = false))
        assertEquals(listOf(4 to Direction.DOWN), sent())
        assertEquals(0, used)
    }

    @Test
    fun whoeverIsAwayIsInWhatTheSenderIsTold_A8() = room {
        away = listOf(AskSample.member("leon", "Leon"))
        flare.callEveryone(cursor)
        assertEquals(away, posted.single().called?.away)
    }

    // MARK: Being called

    @Test
    fun aCallStandsFiveSeconds_andIsGoneWithItsFade_F10() = room {
        calls("mara", 4)
        assertTrue(flare.isStanding && flare.isLineUp)
        pass(0.2)
        assertEquals(1f, flare.motion.opacity)
        assertEquals(1f, flare.motion.depth)
        pass(1.0)
        assertEquals(0f, flare.motion.depth)
        pass(3.7)
        assertTrue(flare.isLineUp)
        pass(0.2)
        assertFalse(flare.isLineUp)
        assertTrue(flare.isStanding)
        assertTrue(flare.motion.opacity in 0.01f..0.99f)
        pass(0.3)
        assertFalse(flare.isStanding)
        assertEquals(FlareFrame.REST, flare.motion)
    }

    /** Its end comes between the clock being read for what is over and being read for what is next. */
    @Test
    fun itIsGone_whenItsEndPassesInTheMiddleOfALook_F10() = room {
        calls("mara", 4)
        pass(4.9)
        // No frame reads the clock meanwhile. The wake as the line begins to go is late: it reads the time just before the
        // end of its fade, and any second reading is after it.
        isBack = CompletableDeferred()
        pass(0.1)
        ahead = FlareClock.FADE_OUT_SECONDS - 0.006
        creep = 0.01
        pass(0.002)
        creep = 0.0
        isBack.complete(Unit)
        pass(1.0)
        assertFalse(flare.isStanding)
    }

    /** A press just after the end, before anything has woken for it. */
    @Test
    fun itIsGone_whenTheReaderPressesAsItEnds_F10() = room {
        calls("mara", 4)
        pass(5.1)
        ahead = FlareClock.FADE_OUT_SECONDS
        flare.go()
        assertFalse(flare.isStanding)
        assertEquals(GridSelection(0, isAcross = true), cursor, "there is nothing to go to")
        pass(1.0)
        assertFalse(flare.isStanding)
    }

    /** Its time was up while nothing was drawn here. */
    @Test
    fun itIsGone_whenTheReaderComesBackAfterIt_F10() = room {
        calls("mara", 4)
        pass(0.2)
        isBack = CompletableDeferred()
        pass(60.0)
        isBack.complete(Unit)
        pass(0.1)
        assertFalse(flare.isStanding)
        assertEquals(FlareFrame.REST, flare.motion)
    }

    @Test
    fun withLessMotionTheBoardDoesNotStepBack_F17() = room {
        isStill = true
        calls("mara", 4)
        pass(0.2)
        assertEquals(1f, flare.motion.opacity)
        assertEquals(0f, flare.motion.depth)
    }

    @Test
    fun aCallNobodyCanSeeIsNotKept_F16() = room {
        isInSight = false
        calls("mara", 4)
        isInSight = true
        pass(0.1)
        assertFalse(flare.isStanding)
        assertEquals(emptyList<String>(), told)
    }

    @Test
    fun theEndOfTheGameTakesItAtOnce_F10() = room {
        calls("mara", 4)
        pass(0.2)
        abandon()
        assertFalse(flare.isStanding)
        assertEquals(FlareFrame.REST, flare.motion)
        calls("jun", 4)
        assertFalse(flare.isStanding)
    }

    @Test
    fun whoeverJoinsStartsTheTimeOver_andIsReadOut_F14_F18() = room {
        calls("mara", 4)
        pass(3.0)
        calls("jun", 5)
        pass(3.0)
        assertEquals(listOf("mara", "jun"), flare.shown?.callers?.map { it.userId })
        assertTrue(flare.isLineUp)
        assertEquals(2, told.size)
    }

    /** Somebody who calls again moves their square and starts the time over, and is not read out again. */
    @Test
    fun whoeverCallsAgainIsNotReadOutAgain_F14_F18() = room {
        calls("mara", 4)
        calls("mara", 5)
        assertEquals(listOf(FlareCaller("mara", 5)), flare.shown?.callers)
        assertEquals(1, told.size)
        calls("jun", 3)
        calls("mara", 4)
        assertEquals(2, told.size)
    }

    // MARK: Going there (F12)

    @Test
    fun goingOffersTheWayBackForFourSeconds() = room {
        calls("mara", 4)
        pass(3.0)
        flare.go()
        assertEquals(GridSelection(4, isAcross = true), cursor)
        assertEquals(GridSelection(0, isAcross = true), flare.wayBack)
        pass(3.9)
        assertTrue(flare.isLineUp)
        assertNotNull(flare.wayBack)
        assertEquals(0f, flare.motion.opacity, "the marks have gone in their own time")
        pass(0.2)
        assertNull(flare.wayBack)
        assertFalse(flare.isLineUp)
        pass(0.4)
        assertFalse(flare.isStanding)
        flare.goBack()
        assertEquals(GridSelection(4, isAcross = true), cursor)
    }

    @Test
    fun goingBackIsWhereTheyWere_andTheCallStaysItsTime() = room {
        calls("mara", 4)
        flare.go()
        pass(1.0)
        flare.goBack()
        assertEquals(GridSelection(0, isAcross = true), cursor)
        assertNull(flare.wayBack)
        assertTrue(flare.isLineUp)
    }

    @Test
    fun aDismissIsAtOnce() = room {
        calls("mara", 4)
        pass(0.2)
        flare.dismiss()
        assertFalse(flare.isStanding)
        assertEquals(0f, flare.motion.opacity)
        pass(1.0)
        assertEquals(FlareFrame.REST, flare.motion, "and the board comes back in its own time")
    }
}
