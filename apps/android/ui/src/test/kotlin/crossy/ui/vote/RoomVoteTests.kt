// A room's check vote with no screen: the store's own events in, and out of it what is felt, read out, said by the clue
// bar and marked on the board (PROTOCOL.md sections 4, 6 and 10; design/check-vote/UX.md U5, U6, U9, U10). What the
// screen shows of it is VoteRoomTests', and whose hands are on the keys VoteKeysTests'.

package crossy.ui.vote

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CheckVoteCastMessage
import crossy.protocol.CheckVoteClosedMessage
import crossy.protocol.CheckVoteOpenedMessage
import crossy.protocol.CheckVoteSnapshot
import crossy.protocol.ClientMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.PuzzleCheckedMessage
import crossy.protocol.Role
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.SolveHaptic
import crossy.ui.SolveHapticPlayer
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.ClueBarState
import java.time.Instant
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
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

@OptIn(ExperimentalCoroutinesApi::class)
class RoomVoteTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val store = GameStore()
    private val bar = ClueBarState()
    private val felt = mutableListOf<SolveHaptic>()
    private val told = mutableListOf<String>()
    private var wordsTaken = 0
    private var isStill = false
    private var seq = 1
    private lateinit var vote: RoomVote

    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            felt += haptic
        }

        override fun keyTick() = Unit
    }

    /** In a room of nine squares, with [filled] of them filled in. */
    private fun room(filled: Int = 9, found: CheckVoteSnapshot? = null, test: TestScope.() -> Unit) = runTest {
        welcome(filled, found)
        val face = VoteFace(backgroundScope, clock = { currentTime / 1000.0 }, frame = { delay(8); currentTime / 1000.0 })
        vote = RoomVote(
            store, squares = 9, bar, backgroundScope, haptics = { hand }, tell = { told += it }, takeWords = { wordsTaken++ }, isStill = { isStill },
            keys = VoteKeys(backgroundScope, face), wallMillis = { START.toEpochMilli() + currentTime },
        )
        vote.listen()
        backgroundScope.launch { vote.follow() }
        runCurrent()
        test()
    }

    private fun TestScope.pass(seconds: Double) {
        advanceTimeBy((seconds * 1000).toLong())
        runCurrent()
    }

    private fun welcome(filled: Int = 9, found: CheckVoteSnapshot? = null) = store.receive(
        ServerMessage.Welcome(
            WelcomeMessage(
                1, WelcomeMessage.SelfIdentity("me", Role.HOST),
                Board(
                    seq = ++seq, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null,
                    cells = List(9) { if (it < filled) Cell("A", "leon") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
                    participants = listOf("me", "mara", "leon").mapIndexed { i, id -> Participant(id, id, RoomColour.wire(i), Role.SOLVER, connected = true) },
                    cursors = emptyList(), recentCommandIds = emptyList(), stats = null, checkVote = found,
                ),
            ),
        ),
    )

    private fun TestScope.time(after: Long) = START.plusMillis(currentTime).plusSeconds(after).toString()

    private fun TestScope.open(by: String = "mara", of: List<String> = listOf("leon", "mara", "me")): Int {
        store.receive(ServerMessage.CheckVoteOpened(CheckVoteOpenedMessage(++seq, by, of, of.size / 2 + 1, time(30), "o", time(0))))
        runCurrent()
        return seq
    }

    private fun TestScope.cast(id: Int, by: String, approve: Boolean) {
        store.receive(ServerMessage.CheckVoteCast(CheckVoteCastMessage(++seq, id, by, approve, "b", time(0))))
        runCurrent()
    }

    private fun TestScope.close(id: Int, outcome: String, reason: String? = null) {
        store.receive(ServerMessage.CheckVoteClosed(CheckVoteClosedMessage(++seq, id, outcome, time(0), reason)))
        runCurrent()
    }

    private fun TestScope.marks(vararg wrong: Int) {
        store.receive(ServerMessage.PuzzleChecked(PuzzleCheckedMessage(++seq, wrong.toList(), 1, "c", time(0), by = "me")))
        runCurrent()
    }

    private fun ballots() = store.outbox.filterIsInstance<ClientMessage.CastCheckVote>().map { it.message.voteSeq to it.message.approve }

    // MARK: Asking

    @Test
    fun theRoomIsAskedOfAFullBoard() = room {
        vote.propose()
        assertEquals(1, store.outbox.count { it is ClientMessage.CheckPuzzle })
    }

    /** A friend emptied a square as the hold filled. */
    @Test
    fun aSquareEmptiedInTheLastMomentAsksNothing() = room(filled = 8) {
        vote.propose()
        assertEquals(0, store.outbox.count { it is ClientMessage.CheckPuzzle })
    }

    // MARK: The vote

    @Test
    fun aVoteThatOpensIsFeltAndReadOut_andOneThatWasFoundIsNot() = room {
        open()
        assertTrue(vote.keys.hasAnswerToGive)
        assertEquals(listOf(SolveHaptic.VOTE_OPENED), felt)
        assertEquals(listOf(Copy.check.vote.announce.elector(name = "mara")), told)
    }

    @Test
    fun aVoteFoundOnArriving() = room(found = CheckVoteSnapshot(7, "mara", listOf("leon", "mara", "me"), listOf("mara"), emptyList(), 2, START.plusSeconds(20).toString())) {
        assertEquals(7, vote.open?.voteSeq)
        assertTrue(vote.keys.hasAnswerToGive)
        assertEquals(20.0, vote.keys.vote?.end)
        assertEquals(emptyList<SolveHaptic>(), felt)
        assertEquals(emptyList<String>(), told)
    }

    @Test
    fun aVoteOfOneIsNone_D32() = room {
        val alone = open(by = "me", of = listOf("me"))
        assertNull(vote.open)
        close(alone, "passed")
        marks()
        assertNull(vote.result)
        assertEquals(listOf(SolveHaptic.CHECK_LANDED), felt)
        assertEquals(emptyList<String>(), told)
    }

    /** Given while there is nobody to give it to, it goes as the room is back. */
    @Test
    fun aBallotLostWithTheConnectionIsSentAgain() = room {
        val id = open()
        store.connectionLost()
        vote.keys.give(true)
        runCurrent()
        assertEquals(emptyList<Pair<Int, Boolean>>(), ballots())
        welcome(found = CheckVoteSnapshot(id, "mara", listOf("leon", "mara", "me"), listOf("mara"), emptyList(), 2, time(20)))
        runCurrent()
        assertEquals(listOf(id to true), ballots())
    }

    /** A server that lost its last moments takes up a vote that had closed here. */
    @Test
    fun aVoteTheServerTakesUpAgainCanBeAnswered() = room {
        val id = open()
        close(id, "failed", "REJECTED")
        welcome(found = CheckVoteSnapshot(id, "mara", listOf("leon", "mara", "me"), listOf("mara"), emptyList(), 2, time(20)))
        runCurrent()
        assertNull(vote.result)
        vote.keys.give(true)
        assertEquals(listOf(id to true), ballots())
    }

    @Test
    fun everyBallotIsFeltOnce() = room {
        val id = open()
        felt.clear()
        vote.keys.give(true)
        cast(id, "me", true)
        assertEquals(listOf(SolveHaptic.VOTE_BALLOT), felt)
        cast(id, "leon", false)
        assertEquals(listOf(SolveHaptic.VOTE_BALLOT, SolveHaptic.VOTE_BALLOT), felt)
    }

    @Test
    fun theLastTenSecondsAreReadOut_toWhoeverStillOwesAnAnswer() = room {
        val id = open()
        pass(19.0)
        assertEquals(1, told.size)
        pass(1.5)
        assertEquals(Copy.check.vote.announce.tenSeconds, told.last())
        close(id, "failed", "EXPIRED")
        told.clear()
        open()
        vote.keys.give(false)
        pass(25.0)
        assertFalse(Copy.check.vote.announce.tenSeconds in told)
    }

    // MARK: What it came to

    /** There until the person does something, and long enough to be read whatever they do. */
    @Test
    fun whatItCameToStandsUntilTheNextThingThePersonDoes() = room {
        vote.act()
        close(open(), "failed", "REJECTED")
        val ended = Copy.check.vote.ended(reason = "rejected")
        assertEquals(ended, vote.result?.text)
        assertEquals(1, wordsTaken)
        assertTrue(bar.isSaying)
        pass(60.0)
        assertEquals(ended, vote.result?.text)
        vote.act()
        assertNull(vote.result)
        assertFalse(bar.isSaying)
        close(open(), "failed", "REJECTED")
        vote.act()
        pass(1.5)
        assertEquals(ended, vote.result?.text)
        pass(0.2)
        assertNull(vote.result)
    }

    @Test
    fun theNextVoteTakesTheWordsOfTheLast() = room {
        close(open(), "failed", "EXPIRED")
        open()
        assertNull(vote.result)
        assertFalse(bar.isSaying)
    }

    // MARK: The marks of a pass

    @Test
    fun theMarksAreHeldForABreath_andWashIn_andAreThenCounted_U6() = room {
        val id = open()
        felt.clear()
        close(id, "passed")
        assertEquals(CheckMarks.STANDING, vote.marks)
        assertEquals(Copy.check.vote.checking, vote.result?.text)
        marks(0, 4)
        assertEquals(CheckMarks.HELD, vote.marks)
        pass(0.59)
        assertEquals(CheckMarks.HELD, vote.marks)
        assertEquals(emptyList<SolveHaptic>(), felt)
        pass(0.02)
        assertEquals(CheckMarks.WASHING, vote.marks)
        assertEquals(listOf(SolveHaptic.VOTE_PASSED), felt)
        pass(0.9)
        assertEquals(CheckMarks.STANDING, vote.marks)
        assertEquals(Copy.check.vote.toFix(count = 2), vote.result?.text)
        assertEquals(Copy.check.vote.announce.toFix(count = 2), told.last())
    }

    @Test
    fun withLessMotionTheyAreThereAtOnce() = room {
        isStill = true
        close(open(), "passed")
        marks(0, 4)
        assertEquals(CheckMarks.STANDING, vote.marks)
        assertEquals(Copy.check.vote.toFix(count = 2), vote.result?.text)
        assertEquals(SolveHaptic.VOTE_PASSED, felt.last())
    }

    /** Nothing goes on saying that the marks will come, and a check that comes later is only a check. */
    @Test
    fun marksThatDoNotComeAreNotWaitedFor() = room {
        close(open(), "passed")
        vote.act()
        pass(4.9)
        assertEquals(Copy.check.vote.checking, vote.result?.text)
        pass(0.2)
        assertNull(vote.result)
        marks(4)
        assertEquals(SolveHaptic.CHECK_LANDED, felt.last())
        assertNull(vote.result)
    }

    @Test
    fun norAreMarksLostWithTheConnection() = room {
        close(open(), "passed")
        store.connectionLost()
        runCurrent()
        assertNull(vote.result)
        welcome()
        runCurrent()
        marks(4)
        assertEquals(SolveHaptic.CHECK_LANDED, felt.last())
        assertEquals(CheckMarks.STANDING, vote.marks)
    }

    @Test
    fun theNextVoteStopsAReveal_andSoDoesLeavingTheRoom() = room {
        close(open(), "passed")
        marks(0, 4)
        open()
        assertEquals(CheckMarks.STANDING, vote.marks)
        pass(3.0)
        assertFalse(SolveHaptic.VOTE_PASSED in felt)
        close(seq, "passed")
        marks(0, 4)
        vote.leave()
        pass(3.0)
        assertFalse(SolveHaptic.VOTE_PASSED in felt)
    }

    private companion object {
        val START: Instant = Instant.parse("2027-01-01T20:00:00Z")
    }
}
