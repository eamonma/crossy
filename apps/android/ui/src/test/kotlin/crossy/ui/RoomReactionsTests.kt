// A room's reactions with no screen: what is sent, what is felt, how long a sticker and a standing fan last
// (PROTOCOL.md section 9; D24). What the screen shows of it is ReactionRoomTests'.

package crossy.ui

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.ReactionMessage
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RoomReactionsTests {
    private val store = GameStore()
    private val felt = mutableListOf<SolveHaptic>()
    private var feelsFriends = true
    private var cursor = GridSelection(0, isAcross = true)
    private var opened = 0
    private lateinit var reactions: RoomReactions

    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            felt += haptic
        }

        override fun keyTick() = Unit
    }

    private fun room(isWelcomed: Boolean = true, test: TestScope.() -> Unit) = runTest {
        if (isWelcomed) welcome()
        reactions = RoomReactions(
            store, GridGeometry(cols = 5, rows = 5, blocks = emptySet(), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap()), ReactionPolicy.defaultSet, backgroundScope, haptics = { hand }, feelsFriends = { feelsFriends },
            cursor = { cursor }, onOpen = { opened++ }, clock = { currentTime / 1000.0 },
        )
        backgroundScope.launch { reactions.follow() }
        runCurrent()
        test()
    }

    private fun TestScope.pass(seconds: Double) {
        advanceTimeBy((seconds * 1000).toLong())
        runCurrent()
    }

    private fun welcome() = store.receive(
        ServerMessage.Welcome(
            WelcomeMessage(
                1, WelcomeMessage.SelfIdentity("me", Role.SOLVER),
                Board(
                    seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(25) { Cell(null, null) }, checkedWrongCells = emptyList(),
                    checkCount = 0, participants = listOf(Participant("me", "me", RoomColour.wire(0), Role.SOLVER, connected = true)), cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                ),
            ),
        ),
    )

    private fun TestScope.receive(cell: Int) {
        store.receive(ServerMessage.Reaction(ReactionMessage("leon", "🎉", cell)))
        runCurrent()
    }

    private fun stand() = reactions.turn(reactions.fan.holdBegan().holdEnded(over = null, onButton = true, now = 0.0).model)

    private fun sent() = store.outbox.filterIsInstance<ClientMessage.React>().map { it.message.emoji to it.message.cell }

    // MARK: Sending

    @Test
    fun oneIsSentFromTheCursor_orToTheSquareThatIsSaid() = room {
        cursor = GridSelection(7, isAcross = true)
        reactions.send("🔥")
        reactions.send("🐐", cell = 3)
        assertEquals(listOf("🔥" to 7, "🐐" to 3), sent())
        assertEquals(listOf(7, 3), reactions.stickers.map { it.cell })
        assertEquals(listOf("me", "me"), reactions.stickers.map { it.userId })
        assertEquals(listOf(SolveHaptic.REACTION_SENT, SolveHaptic.REACTION_SENT), felt)
    }

    @Test
    fun moreThanFiveInASecondAreNeitherSentNorShown() = room {
        for (cell in 0..6) reactions.send("🔥", cell)
        assertEquals(5, sent().size)
        assertEquals(5, reactions.stickers.size)
        assertEquals(5, felt.size)
        pass(1.0)
        reactions.send("🔥", 9)
        assertEquals(6, sent().size)
    }

    @Test
    fun nobodySendsBeforeTheRoomKnowsThem() = room(isWelcomed = false) {
        reactions.send("🔥")
        assertEquals(emptyList<Any>(), sent())
        assertTrue(reactions.stickers.isEmpty())
        assertTrue(felt.isEmpty())
    }

    // MARK: Receiving

    @Test
    fun aFriendsIsFeltBesideTheWord_whereverThatIsNow() = room {
        receive(17)
        assertTrue(felt.isEmpty())
        receive(6)
        assertEquals(1, felt.size)
        cursor = GridSelection(20, isAcross = true)
        receive(1)
        assertEquals(1, felt.size)
        receive(17)
        assertEquals(2, felt.size)
        feelsFriends = false
        receive(21)
        assertEquals(2, felt.size)
        assertEquals(4, reactions.stickers.size, "the same friend's same one in the same square is one")
    }

    /** Each has its own five seconds, and one sent again starts over. */
    @Test
    fun everyStickerHasItsFiveSeconds() = room {
        receive(1)
        pass(2.0)
        receive(2)
        pass(1.0)
        receive(1)
        pass(3.9)
        assertEquals(listOf(1, 2), reactions.stickers.map { it.cell }.sorted())
        pass(0.2)
        assertEquals(listOf(1), reactions.stickers.map { it.cell })
        pass(1.0)
        assertTrue(reactions.stickers.isEmpty())
    }

    @Test
    fun noSnapshotTakesAStickerAway_D24() = room {
        receive(1)
        store.connectionLost()
        welcome()
        runCurrent()
        assertEquals(1, reactions.stickers.size)
    }

    // MARK: The fan

    @Test
    fun aStandingFanFoldsAfterThreeSeconds_andFromWhenItWasLastUsed() = room {
        stand()
        assertEquals(1, opened)
        pass(2.0)
        reactions.keep()
        pass(2.9)
        assertTrue(reactions.isOpen)
        pass(0.2)
        assertFalse(reactions.isOpen)
        assertEquals(1, opened)
    }

    @Test
    fun aFanUnderAFingerStaysAsLongAsTheFingerDoes() = room {
        reactions.turn(reactions.fan.holdBegan())
        reactions.tapAway()
        pass(10.0)
        assertTrue(reactions.isOpen)
        reactions.close()
        assertFalse(reactions.isOpen)
    }

    @Test
    fun aTouchBesideAStandingFanClosesIt() = room {
        stand()
        reactions.tapAway()
        assertFalse(reactions.isOpen)
    }

    /** Another five are offered at once, and the same five change nothing under a hand. */
    @Test
    fun theReadersFiveMayChange() = room {
        stand()
        reactions.offer(ReactionPolicy.defaultSet)
        assertTrue(reactions.isOpen)
        val five = listOf("🦆", "🧀", "🎈", "🌵", "🍋")
        reactions.offer(five)
        assertFalse(reactions.isOpen)
        assertEquals(five, reactions.fan.emojis)
    }
}
