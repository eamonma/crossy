// The reader's side of a check vote (PROTOCOL.md section 10), with nothing drawn: the twin of iOS VoteKeysTests by name.

package crossy.ui.vote

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import crossy.protocol.ErrorCode
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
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
class VoteKeysTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val sent = mutableListOf<String>()
    private lateinit var keys: VoteKeys

    private fun vote(test: TestScope.() -> Unit) = runTest {
        var ids = 0
        val face = VoteFace(backgroundScope, clock = { currentTime / 1000.0 }, frame = { delay(8); currentTime / 1000.0 })
        keys = VoteKeys(backgroundScope, face, newId = { "c${++ids}" })
        keys.cast = { vote, approve, id -> sent += "$vote $approve $id" }
        test()
    }

    private fun TestScope.pass(seconds: Double) {
        advanceTimeBy((seconds * 1000).toLong())
        runCurrent()
    }

    private fun wants(busy: Boolean = false, rested: Boolean = true, reader: Boolean = false) = keys.wantsKeys(isBusy = busy, isRested = rested, hasReader = reader)

    private val seats = VoteFaceSeats(
        socket = Offset(200f, 160f), keep = Offset(90f, 160f), check = Offset(310f, 160f), radius = 23f, half = 30f, bounds = Rect(27f, 90f, 373f, 210f),
    )

    // MARK: Who has the keys

    @Test
    fun theLettersComeFirst_andOnlyWhoeverHasAnAnswerToGiveLosesThem() = vote {
        assertFalse(wants())
        keys.stand(OpenVote(7), isNew = true)
        assertTrue(wants())
        assertFalse(wants(rested = false), "somebody is typing")
        assertFalse(wants(busy = true), "half a rebus, or the clue list")
        assertFalse(wants(reader = true), "a screen reader's hands are not moved")
        keys.open()
        assertTrue(wants(busy = true, rested = false, reader = true), "but whoever asks for the keys has them")
        keys.stand(OpenVote(8, isElector = false), isNew = true)
        assertFalse(wants(), "whoever watches keeps what they have")
        assertTrue(keys.showsSides)
    }

    @Test
    fun whoeverOwesAnAnswerHasNoButtonBackButTheOneTheyCameBy() = vote {
        keys.stand(OpenVote(7), isNew = true)
        assertNull(keys.toLetters)
        keys.open()
        keys.toLetters?.invoke()
        assertFalse(wants())
        keys.open()
        assertTrue(wants())
    }

    /** Android's own: back puts a keyboard away, and never the question. */
    @Test
    fun backPutsTheTwoKeysAway_andTheQuestionWaitsInTheClueBar() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.putAway()
        assertFalse(wants())
        assertTrue(keys.hasAnswerToGive)
        keys.open()
        assertTrue(wants())
        keys.putAway()
        keys.stand(OpenVote(9), isNew = true)
        assertTrue(wants(), "another vote asks again")
    }

    /** Not from under an answer that is on its way. */
    @Test
    fun backWithAnAnswerOnItsWay_stopsTheAnswerToo() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.face.stand(seats, isStill = true)
        keys.face.choose(true)
        pass(0.3)
        assertTrue(wants(rested = false))
        keys.putAway()
        assertFalse(wants())
        pass(5.0)
        assertEquals(emptyList<String>(), sent)
    }

    // MARK: One ballot

    @Test
    fun anAnswerIsSentOnce_andHowTheRestAnsweredIsSeenFromThen_PROTOCOL10() = vote {
        keys.stand(OpenVote(7), isNew = true)
        assertFalse(keys.showsSides)
        keys.give(true)
        assertEquals(listOf("7 true c1"), sent)
        assertTrue(keys.showsSides)
        keys.give(false)
        keys.give(true)
        keys.stand(OpenVote(7, ballot = true))
        keys.give(false)
        assertEquals(1, sent.size)
        assertTrue(wants(), "a look at who is where")
        pass(VoteKeys.ANSWER_SEES + 0.01)
        assertFalse(wants(), "and the letters are back")
    }

    /** From the finger to the server: the face rests on a key, and 0.7 seconds later it is sent. */
    @Test
    fun aFaceLeftOnAKey_isSentAMomentLater_andTakingHoldOfItStopsThat() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.face.stand(seats, isStill = false)
        keys.face.down(seats.socket)
        for (i in 1..20) keys.face.move(Offset(200f + 110f * i / 20, 160f))
        keys.face.up(Offset(310f, 160f), Offset.Zero)
        pass(0.5)
        assertEquals(emptyList<String>(), sent)
        keys.face.down(seats.check)
        pass(3.0)
        assertEquals(emptyList<String>(), sent, "held")
        for (i in 1..20) keys.face.move(Offset(310f - 220f * i / 20, 160f))
        keys.face.up(Offset(90f, 160f), Offset.Zero)
        pass(0.9)
        assertEquals(listOf("7 false c1"), sent)
    }

    /** The contract does not let an answer be moved, and whoever tries is told. */
    @Test
    fun whoeverTriesToMoveASentAnswer_isToldThatItIsIn_PROTOCOL10() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.face.stand(seats, isStill = true)
        keys.give(true)
        pass(10.0)
        keys.open()
        keys.face.down(seats.check)
        assertEquals(VoteKeys.Word.GIVEN, keys.word)
        assertTrue(wants())
        keys.face.up(seats.keep, Offset.Zero)
        assertEquals(true, keys.answer)
        assertEquals(1, sent.size)
        pass(VoteKeys.WORD_STANDS + 0.01)
        assertNull(keys.word)
        keys.face.choose(false)
        assertEquals(VoteKeys.Word.GIVEN, keys.word, "by name as well")
    }

    // MARK: The asker

    @Test
    fun whoeverAsked_hasAnsweredBySayingSo_andGetsTheirLettersBack() = vote {
        keys.stand(OpenVote(7, isAsker = true, ballot = true), isNew = true)
        assertFalse(keys.hasAnswerToGive)
        assertTrue(wants(), "their own face on Check puzzle")
        pass(VoteKeys.ASKER_SEES + 0.01)
        assertFalse(wants())
        keys.give(false)
        assertEquals(emptyList<String>(), sent)
    }

    // MARK: The connection

    @Test
    fun aVoteFoundInASnapshot_isTheVoteItIs_andOneThatWasAnsweredIsAnswered() = vote {
        keys.stand(OpenVote(7, ballot = false))
        assertEquals(false, keys.answer)
        assertFalse(wants(), "nothing is new, so nothing takes the letters")
        keys.stand(OpenVote(9))
        assertTrue(wants(), "but one that still waits for an answer asks")
    }

    @Test
    fun theConnectionTookTheBallotWithIt_soItIsSentAgain_andOnlyThen() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.reconnected()
        assertEquals(emptyList<String>(), sent)
        keys.give(false)
        keys.stand(OpenVote(7))
        keys.reconnected()
        assertEquals(listOf("7 false c1", "7 false c2"), sent)
        assertEquals(false, keys.answer, "it never looked as though it had gone")
        // It had arrived after all, and the server took one of the two.
        keys.refused(ErrorCode.ALREADY_VOTED, "c2")
        assertEquals(false, keys.answer)
        keys.stand(OpenVote(7, ballot = false))
        keys.reconnected()
        assertEquals(2, sent.size)
    }

    @Test
    fun theVoteEndedWhileTheConnectionWasDown_soTheLettersAreBack() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.stand(null)
        assertFalse(wants())
        assertFalse(keys.isOpen)
        keys.give(true)
        assertEquals(emptyList<String>(), sent)
    }

    @Test
    fun answeredOnAnotherDevice_theFaceGoesThere_andNothingIsSent() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.face.stand(seats, isStill = true)
        keys.face.down(seats.socket)
        keys.stand(OpenVote(7, ballot = true))
        assertFalse(keys.face.isHeld)
        assertEquals(VoteFaceHold.Rest.CHECK, keys.face.hold?.counted)
        pass(3.0)
        assertEquals(emptyList<String>(), sent)
    }

    // MARK: Refusals

    @Test
    fun aRefusedBallot_isTheirsToGiveAgain_andTheySeeThat() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.face.stand(seats, isStill = true)
        keys.give(true)
        keys.refused(ErrorCode.RATE_LIMITED, "another")
        assertEquals(true, keys.answer, "of some other command")
        keys.refused(ErrorCode.RATE_LIMITED, "c1")
        assertTrue(keys.hasAnswerToGive)
        assertEquals(VoteKeys.Word.NOT_SENT, keys.word)
        assertNull(keys.face.hold?.counted)
        assertTrue(wants())
        keys.give(true)
        assertNull(keys.word)
        assertEquals(listOf("7 true c1", "7 true c2"), sent)
    }

    @Test
    fun aBallotForAVoteThatHasJustEnded_saysNothing_theEndIsComing() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.give(true)
        keys.refused(ErrorCode.NO_VOTE_OPEN, "c1")
        assertNull(keys.word)
        assertEquals(true, keys.answer)
        keys.stand(null)
        assertFalse(wants())
    }

    @Test
    fun somebodyTheServerCountsOut_watches() = vote {
        for (code in listOf(ErrorCode.NOT_ELECTOR, ErrorCode.ROLE_FORBIDDEN)) {
            keys.stand(OpenVote(sent.size + 7), isNew = true)
            keys.give(true)
            val given = sent.size
            keys.refused(code, sent.last().substringAfterLast(" "))
            assertFalse(keys.hasAnswerToGive)
            pass(VoteKeys.ANSWER_SEES + 0.01)
            assertFalse(wants())
            keys.give(true)
            assertEquals(given, sent.size)
        }
    }

    // MARK: A finger as the vote ends, and two in a row

    @Test
    fun theVoteEndsUnderAFinger_andTheFingerHasNothingOfTheNext() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.face.stand(seats, isStill = true)
        keys.face.down(seats.socket)
        keys.face.move(seats.check)
        assertTrue(wants(rested = false), "never from under a finger")
        keys.stand(null)
        assertFalse(wants())
        assertFalse(keys.face.isHeld)
        keys.face.up(seats.check, Offset.Zero)
        pass(3.0)
        assertEquals(emptyList<String>(), sent)
        keys.stand(OpenVote(12), isNew = true)
        keys.face.move(seats.check)
        assertEquals(seats.socket, keys.face.hold?.at)
        assertNull(keys.answer)
    }

    @Test
    fun twoVotesInARow_haveNothingOfEachOther() = vote {
        keys.stand(OpenVote(7), isNew = true)
        keys.give(true)
        keys.stand(OpenVote(12), isNew = true)
        assertTrue(keys.hasAnswerToGive)
        assertFalse(keys.showsSides)
        pass(5.0)
        assertTrue(wants(), "the first one's moment does not end the second")
        keys.refused(ErrorCode.RATE_LIMITED, "c1")
        assertNull(keys.word)
        keys.give(false)
        assertEquals(listOf("7 true c1", "12 false c2"), sent)
    }

    // MARK: Time

    /** The face falls by itself as the time runs out, though nobody has touched it, and sends nothing. */
    @Test
    fun theLastSeconds_wakeAFaceNobodyMoved_andSilenceSendsNothing() = vote {
        keys.stand(OpenVote(7, end = 30.0), isNew = true)
        keys.face.stand(seats, isStill = false)
        pass(21.5)
        assertEquals(seats.socket, keys.face.hold?.at)
        pass(3.0)
        assertTrue(keys.face.hold!!.at.x < seats.socket.x - 4)
        pass(10.0)
        assertEquals(emptyList<String>(), sent)
    }

    @Test
    fun theEndIsBetweenTheServersOwnTimes_soAWrongClockChangesNothing() {
        assertEquals(1_030.0, OpenVote.endOfNew("2026-12-29T10:00:00.000Z", "2026-12-29T10:00:30.000Z", now = 1_000.0))
        assertEquals(1_030.0, OpenVote.endOfNew("2026-12-29T10:00:00.000Z", "2026-12-29T11:00:00.000Z", now = 1_000.0), "no vote is longer")
        assertNull(OpenVote.endOfNew("2026-12-29T10:00:00.000Z", "soon", now = 1_000.0))
    }

    @Test
    fun aVoteFoundInASnapshot_isHurriedOnlyByAClockThatAgrees() {
        val wall = 1_800_000_000_000L
        fun end(after: Int) = OpenVote.endOfFound(java.time.Instant.ofEpochMilli(wall + after * 1000L).toString(), wall, now = 50.0)
        assertEquals(62.0, end(12))
        assertNull(end(-40), "this phone's clock is ahead, or the vote is over, which the server says")
        assertNull(end(90), "behind")
    }

    // MARK: Words

    @Test
    fun theQuestion_thenWhoIsWaitedFor_byName() {
        fun model(voted: Int, of: Int) = CheckVoteModel(
            "mara", "Mara", (0 until of).map { ElectorChip(VoteSample.people[it].first, if (it < voted) ElectorBallot.APPROVED else ElectorBallot.UNVOTED) }, CheckVoteRole.ELECTOR,
        )
        fun says(voted: Int, count: Int, answered: Boolean = true, word: VoteKeys.Word? = null) =
            VoteWords.question(model(voted, count), word, answered) { id -> VoteSample.people.first { it.first == id }.second }
        assertEquals(Copy.check.vote.proposal(name = "Mara"), says(1, 3, answered = false))
        assertEquals("Waiting for Leon", says(2, 3))
        assertEquals("Waiting for Leon and Ana", says(2, 4))
        assertEquals("Waiting for 10 people", says(2, 12))
        assertEquals(Copy.check.vote.checking, says(3, 3))
        assertEquals("Your answer is in", says(2, 3, word = VoteKeys.Word.GIVEN))
        assertEquals("Your answer didn't go through. Answer again.", says(1, 3, answered = false, word = VoteKeys.Word.NOT_SENT))
    }

    @Test
    fun theReadersOwnAnswerIsInBeforeTheRoomSaysItBack() {
        val model = CheckVoteModel("mara", "Mara", listOf(ElectorChip("mara", ElectorBallot.APPROVED), ElectorChip("me", ElectorBallot.UNVOTED)), CheckVoteRole.ELECTOR)
        assertEquals(0, model.answered("me").electors.count { !it.ballot.hasVoted })
        assertEquals(1, model.electors.count { !it.ballot.hasVoted })
    }

    // MARK: The keyboard's turn

    @Test
    fun aKeyPressed_keepsTheLetters_untilTheyHaveRested() = runTest {
        val turn = KeyTurn(backgroundScope)
        assertTrue(turn.isRested)
        turn.press()
        assertFalse(turn.isRested)
        advanceTimeBy(700)
        turn.press()
        advanceTimeBy(700)
        assertFalse(turn.isRested, "every key begins it again")
        advanceTimeBy(150)
        assertTrue(turn.isRested)
    }
}
