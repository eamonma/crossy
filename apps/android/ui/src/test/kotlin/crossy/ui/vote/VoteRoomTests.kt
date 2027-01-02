// A check vote in a whole room, on the store's own events and snapshots (PROTOCOL.md sections 4, 6 and 10): the twin of
// iOS VoteRoomTests by name, on what the screen says and where it is.

package crossy.ui.vote

import android.graphics.Bitmap
import android.graphics.Canvas
import android.provider.Settings
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.CellSetMessage
import crossy.protocol.CheckVoteCastMessage
import crossy.protocol.CheckVoteClosedMessage
import crossy.protocol.CheckVoteOpenedMessage
import crossy.protocol.CheckVoteSnapshot
import crossy.protocol.ClientMessage
import crossy.protocol.ErrorCode
import crossy.protocol.ErrorMessage
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.PlayerConnectedMessage
import crossy.protocol.PlayerDisconnectedMessage
import crossy.protocol.PuzzleCheckedMessage
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.AmbientClock
import crossy.ui.GridGround
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.RoomScreen
import crossy.ui.SolveHaptic
import crossy.ui.SolveHapticPlayer
import crossy.ui.asks.AskSample
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Places
import crossy.ui.toColor
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import crossy.protocol.Role as SeatRole

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
class VoteRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var store: GameStore
    private lateinit var notices: RoomNoticeModel
    private var seq = 0

    /** What the vote was felt as, in order. */
    private val felt = mutableListOf<SolveHaptic>()

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    // MARK: The turn

    @Test
    fun theKeyboardTurns_andNothingAboveItMoves_andTheLettersComeBack() {
        room()
        val above = places()
        val vote = open()
        step(800)
        answer(CHECK).assertExists()
        answer(KEEP).assertExists()
        text(Copy.check.vote.proposal(name = MARA)).assertExists()
        letter("Q").assertDoesNotExist()
        pair().assertDoesNotExist()
        assertEquals("the board is to be read, and so is the clue", above, places())
        close(vote, "cancelled", "TERMINAL")
        step(1_500)
        letter("Q").assertExists()
        answer(CHECK).assertDoesNotExist()
        assertEquals("completion has its own words", above, places())
        text(Copy.check.vote.checking).assertDoesNotExist()
    }

    @Test
    fun whoeverIsTypingKeepsTheirLetters_andHasTheSmallPair() {
        room()
        letter("Q").performClick()
        open()
        step(300)
        letter("Q").assertExists()
        pair().assertExists()
        // Every key begins the rest again.
        letter("W").performClick()
        step(600)
        letter("Q").assertExists()
        step(1_200)
        answer(CHECK).assertExists()
        pair().assertDoesNotExist()
    }

    @Test
    fun aKeyPressedWhileTheKeyboardTurns_isALetter_andTurnsItBack() {
        room()
        open()
        // The turn is under way, and not half done.
        for (i in 1..3) step(16)
        letter("Q").performTouchInput { down(center); up() }
        step(500)
        assertEquals("Q", store.render.value.renderValue(0))
        letter("Q").assertExists()
        pair().assertExists()
        assertEquals(emptyList<String>(), ballots())
    }

    @Test
    fun whoeverIsInTheClueList_keepsWhatTheyHave() {
        room()
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)).performSemanticsAction(SemanticsActions.OnClick)
        step(800)
        open()
        step(1_500)
        answer(CHECK).assertDoesNotExist()
        // The letter keys are still there under the list, where no reader goes.
        compose.onNode(hasText(Copy.solve.direction.name(direction = "across")), useUnmergedTree = true).assertExists()
        pair().assertExists()
    }

    @Test
    fun whoeverIsInTheMiddleOfARebus_keepsIt() {
        room()
        letter(Copy.solve.rebus.start).performClick()
        letter("Q").performClick()
        letter("W").performClick()
        step(1_200)
        open()
        step(1_500)
        answer(CHECK).assertDoesNotExist()
        pair().assertExists()
        letter(Copy.solve.rebus.commit).performClick()
        assertEquals("QW", store.render.value.renderValue(0))
        step(1_200)
        answer(CHECK).assertExists()
    }

    /** And once the fan has folded by itself, the keyboard turns. */
    @Test
    fun whoeverHasTheFanOpen_keepsIt() {
        room()
        button(Copy.room.reactions.react).performClick()
        open()
        step(1_500)
        answer(CHECK).assertDoesNotExist()
        pair().assertExists()
        step(3_000)
        answer(CHECK).assertExists()
    }

    // MARK: Asking the room

    /** The board is full, the hold is for the whole of its time, and one proposal goes. */
    @Test
    fun aHoldOnCheckPuzzle_asksTheRoom_U3() {
        room(isFull = true)
        facts().performClick()
        step(1_000)
        // The room's facts have it, and behind them the words over the full board, whose own is a Button to TalkBack.
        val check = compose.onNode(hasContentDescription(Copy.check.action) and SemanticsMatcher.keyNotDefined(SemanticsProperties.Role))
        check.performTouchInput { down(center) }
        step(300)
        check.performTouchInput { up() }
        step(600)
        assertEquals("let go of too soon", 0, proposals())
        check.performTouchInput { down(center) }
        step(700)
        assertEquals(1, proposals())
        step(1_000)
        check.assertDoesNotExist()
        open(by = "me")
        step(1_000)
        text(Copy.check.vote.waitingTwo(first = "Leon", second = MARA)).assertExists()
        // The asker sees everybody's faces a moment, and has the letters back.
        step(2_500)
        letter("Q").assertExists()
        pair().assertExists()
    }

    @Test
    fun aBoardWithAnEmptySquare_hasNothingToAsk() {
        room()
        facts().performClick()
        step(1_000)
        compose.onNode(hasContentDescription(Copy.check.unavailable(count = 9))).assertExists()
        compose.onNode(hasContentDescription(Copy.check.action)).assertDoesNotExist()
    }

    // MARK: Answering

    /** From the finger to the wire: dragged one way, back the other way, and let go. */
    @Test
    fun theFaceIsDraggedBothWays_andOnlyWhereItIsLeftIsSent() {
        room()
        val vote = open()
        step(1_000)
        val keep = answer(KEEP)
        val far = keep.fetchSemanticsNode().size.width.toFloat()
        val face = Offset(far - 30f, keep.fetchSemanticsNode().size.height * 0.6f)
        keep.performTouchInput { down(face) }
        for (x in (1..10).map { far * 1.6f * it / 10 } + (1..10).map { far * 1.6f - far * 1.3f * it / 10 }) {
            keep.performTouchInput { moveTo(face + Offset(x, 0f)) }
            step(16)
        }
        step(1_500)
        assertEquals("nothing goes while a finger is down", emptyList<String>(), ballots())
        for (i in 1..10) {
            keep.performTouchInput { moveTo(face + Offset(far * 0.3f - far * 0.8f * i / 10, 0f)) }
            step(16)
        }
        step(200)
        keep.performTouchInput { up() }
        step(400)
        assertEquals(emptyList<String>(), ballots())
        step(1_000)
        assertEquals(listOf("$vote false"), ballots())
        answer(KEEP).assertIsSelected()
    }

    @Test
    fun aPressOnAKeyAnswers_andTheLettersAreBack_withThePairInTheClueBar() {
        room()
        val vote = open()
        step(1_000)
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        assertEquals(listOf("$vote true"), ballots())
        text(Copy.check.vote.waitingOne(name = "Leon")).assertExists()
        step(2_500)
        letter("Q").assertExists()
        pair().assertExists()
        // A look at it again changes nothing.
        pair().performClick()
        step(900)
        answer(CHECK).assertIsSelected()
        answer(KEEP).performTouchInput { down(center); up() }
        step(300)
        text(Copy.check.vote.given).assertExists()
        step(1_500)
        assertEquals(1, ballots().size)
        button(Copy.check.vote.letters).performClick()
        step(900)
        letter("Q").assertExists()
    }

    @Test
    fun anAnswerTheServerRefuses_isToBeGivenAgain() {
        room()
        val vote = open()
        step(1_000)
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        val sent = store.outbox.filterIsInstance<ClientMessage.CastCheckVote>().last().message.commandId
        receive(ServerMessage.Error(ErrorMessage(ErrorCode.RATE_LIMITED, "slow down", fatal = false, commandId = sent)))
        step(400)
        text(Copy.check.vote.notSent).assertExists()
        answer(KEEP).performTouchInput { down(center); up() }
        step(1_200)
        assertEquals(listOf("$vote true", "$vote false"), ballots())
    }

    /** Android's own: back puts a keyboard away. */
    @Test
    fun backPutsTheTwoKeysAway_andTheRoomStays() {
        room()
        open()
        step(1_000)
        scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        step(900)
        letter("Q").assertExists()
        pair().assertExists()
        assertEquals(Lifecycle.State.RESUMED, scenario!!.state)
        pair().performClick()
        step(900)
        answer(CHECK).assertExists()
        assertEquals(emptyList<String>(), ballots())
    }

    /** A screen reader's keyboard stays under its hands, with the question and both answers on the small pair. */
    @Test
    fun aScreenReaderKeepsTheLetters_andAnswersFromThePair_U10() {
        val access = ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(android.view.accessibility.AccessibilityManager::class.java)
        shadowOf(access).setEnabled(true)
        shadowOf(access).setTouchExplorationEnabled(true)
        room()
        val vote = open()
        step(1_500)
        assertTrue(
            "the question is read out as it is asked",
            shadowOf(access).sentAccessibilityEvents.any { event -> event.text.any { it.toString() == Copy.check.vote.announce.elector(name = MARA) } },
        )
        letter("Q").assertExists()
        val actions = pair().fetchSemanticsNode().config[SemanticsActions.CustomActions]
        assertEquals(listOf(Copy.check.vote.checkIt, Copy.check.vote.keepSolving), actions.map { it.label })
        compose.runOnIdle { actions[1].action() }
        step(300)
        assertEquals(listOf("$vote false"), ballots())
        letter("Q").assertExists()
        shadowOf(access).setTouchExplorationEnabled(false)
        shadowOf(access).setEnabled(false)
    }

    /** Everything that is said of a vote to somebody who does not see it, in its order and once each. */
    @Test
    fun whatAScreenReaderHears_fromTheQuestionToWhatItCameTo_U10() {
        isHeard()
        val words = Copy.check.vote.announce
        room()
        val asked = open()
        step(21_000)
        assertEquals(listOf(words.elector(name = MARA), words.tenSeconds), spoken())
        close(asked, "failed", "EXPIRED")
        step(500)
        assertEquals(listOf(words.closed(reason = "expired")), spoken())
        val mine = open(by = "me")
        step(500)
        cast(mine, "leon", false)
        close(mine, "failed", "REJECTED")
        step(500)
        assertEquals(listOf(words.proposed, words.closedTally(reason = "rejected", approvals = 1, needed = 2)), spoken())
        val passed = open(of = listOf("leon", "mara", "ana"))
        step(500)
        close(passed, "passed", null)
        marks(4)
        step(2_500)
        assertEquals(listOf(words.observer(name = MARA), Copy.check.vote.checking, words.toFix(count = 1)), spoken())
    }

    /** Whoever has answered is not hurried. */
    @Test
    fun nobodyWhoHasAnsweredIsToldOfTheTenSeconds() {
        isHeard()
        room()
        val vote = open()
        step(1_000)
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        cast(vote, "me", true)
        step(20_000)
        assertEquals(listOf(Copy.check.vote.announce.elector(name = MARA)), spoken())
    }

    // MARK: What it came to

    @Test
    fun whatItCameTo_isInTheClueBar_untilThePersonDoesSomething() {
        room()
        val vote = open()
        step(500)
        cast(vote, "me", false)
        cast(vote, "leon", false)
        close(vote, "failed", "REJECTED")
        step(3_200)
        text(Copy.check.vote.ended(reason = "rejected")).assertExists()
        text("said check").assertDoesNotExist()
        letter("Q").performClick()
        step(400)
        text(Copy.check.vote.ended(reason = "rejected")).assertDoesNotExist()
    }

    @Test
    fun whoeverAsked_isToldHowManySaidCheck_U5() {
        room()
        val vote = open(by = "me")
        step(500)
        cast(vote, "leon", false)
        cast(vote, "mara", false)
        close(vote, "failed", "REJECTED")
        step(400)
        text(Copy.check.vote.saidCheck(approvals = 1, needed = 2)).assertExists()
    }

    @Test
    fun aPassIsChecking_thenHowManyToFix_andNeverStandsWithoutItsMarks_U6() {
        room()
        val vote = open()
        step(500)
        cast(vote, "me", true)
        close(vote, "passed", null)
        receive(ServerMessage.PuzzleChecked(PuzzleCheckedMessage(next(), listOf(0, 4), 1, "c", time(0.0), by = "me")))
        step(300)
        text(Copy.check.vote.checking).assertExists()
        step(2_000)
        text(Copy.check.vote.toFix(count = 2)).assertExists()
        step(6_000)
        text(Copy.check.vote.toFix(count = 2)).assertExists("it stands for whoever looked away")
        // The clue comes first (design/solve/ASKING.md A27).
        letter("Q").performClick()
        step(600)
        text(Copy.check.vote.toFix(count = 2)).assertDoesNotExist()

        val lost = open()
        step(500)
        close(lost, "passed", null)
        step(300)
        text(Copy.check.vote.checking).assertExists()
        step(6_000)
        text(Copy.check.vote.checking).assertDoesNotExist()
    }

    /** The one vote from its question to its marks, as it is felt: one beat each, and the reader's own ballot once. */
    @Test
    fun whatAVoteIsFeltAs_U9() {
        room()
        val vote = open()
        step(1_000)
        assertEquals(listOf(SolveHaptic.VOTE_OPENED), beats())
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        assertEquals(listOf(SolveHaptic.VOTE_BALLOT), beats())
        cast(vote, "me", true)
        assertEquals("it was felt as it was given", emptyList<SolveHaptic>(), beats())
        cast(vote, "leon", true)
        assertEquals(listOf(SolveHaptic.VOTE_BALLOT), beats())
        close(vote, "passed", null)
        marks(0, 4)
        assertEquals("a pass is felt as its marks come", emptyList<SolveHaptic>(), beats())
        step(2_500)
        assertEquals(listOf(SolveHaptic.VOTE_PASSED), beats())
        val next = open()
        step(500)
        close(next, "failed", "EXPIRED")
        step(500)
        assertEquals(listOf(SolveHaptic.VOTE_OPENED, SolveHaptic.VOTE_FAILED), beats())
        val over = open()
        step(500)
        close(over, "cancelled", "TERMINAL")
        step(500)
        assertEquals("completion has its own", listOf(SolveHaptic.VOTE_OPENED), beats())
    }

    /** The marks are held through the breath, and come in over the wash (U6). */
    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun theMarksOfAPassWaitForTheBreath_thenWashIn() {
        room(isFull = true)
        pass()
        marks(0, 4)
        step(400)
        assertEquals(0, coat())
        step(500)
        val coming = coat()
        step(1_500)
        assertTrue("$coming, then ${coat()}", coming < coat())
        assertTrue(coat() > 1_000)
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun withLessMotion_theMarksAndTheCountAreThereAtOnce() {
        val resolver = ApplicationProvider.getApplicationContext<android.app.Application>().contentResolver
        Settings.Global.putFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        room(isFull = true)
        pass()
        marks(0, 4)
        step(200)
        assertTrue(coat() > 1_000)
        text(Copy.check.vote.toFix(count = 2)).assertExists()
        assertEquals(listOf(SolveHaptic.VOTE_OPENED, SolveHaptic.VOTE_PASSED), beats())
    }

    /** The marks were lost with the connection, so the room's next check is no part of this vote. */
    @Test
    fun theConnectionDropsBetweenAPassAndItsMarks() {
        room()
        pass()
        step(300)
        text(Copy.check.vote.checking).assertExists()
        compose.runOnIdle { store.connectionLost() }
        step(900)
        text(Copy.check.vote.checking).assertDoesNotExist()
        welcome(null)
        step(300)
        beats()
        marks(4)
        step(2_500)
        assertEquals(listOf(SolveHaptic.CHECK_LANDED), beats())
        text(Copy.check.vote.toFix(count = 1)).assertDoesNotExist()
    }

    /** A new question stops the last one's reveal where it is. */
    @Test
    fun aVoteOpensWhileTheLastOnesMarksAreWashingIn() {
        room()
        pass()
        marks(0, 4)
        step(900)
        beats()
        open()
        step(3_000)
        assertEquals(listOf(SolveHaptic.VOTE_OPENED), beats())
        answer(CHECK).assertExists()
        text(Copy.check.vote.checking).assertDoesNotExist()
        text(Copy.check.vote.toFix(count = 2)).assertDoesNotExist()
    }

    // MARK: A real room

    /** A vote that was there before the reader was is no beat and is not read out, and can be answered. */
    @Test
    fun somebodyArrivesInTheMiddleOfAVote() {
        isHeard()
        room(vote = CheckVoteSnapshot(7, "mara", listOf("leon", "mara", "me"), listOf("mara"), emptyList(), 2, time(20.0)))
        answer(CHECK).assertExists()
        text(Copy.check.vote.proposal(name = MARA)).assertExists()
        assertEquals(emptyList<SolveHaptic>(), beats())
        assertEquals(emptyList<String>(), spoken())
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        assertEquals(listOf("7 true"), ballots())
    }

    @Test
    fun somebodyComesBackToAVoteTheyHaveAnswered() {
        room(vote = CheckVoteSnapshot(7, "mara", listOf("leon", "mara", "me"), listOf("mara", "me"), emptyList(), 3, time(20.0)))
        letter("Q").assertExists()
        pair().performClick()
        step(900)
        answer(CHECK).assertIsSelected()
        text(Copy.check.vote.waitingOne(name = "Leon")).assertExists()
        assertEquals(emptyList<String>(), ballots())
    }

    /** The electorate is of the vote's opening, so whoever comes or goes changes no key and no count. */
    @Test
    fun somebodyJoinsAndLeavesInTheVote() {
        room()
        val vote = open()
        step(1_000)
        val keys = listOf(answer(KEEP), answer(CHECK)).map { it.fetchSemanticsNode().boundsInRoot }
        receive(ServerMessage.PlayerDisconnected(PlayerDisconnectedMessage("leon")))
        receive(ServerMessage.PlayerConnected(PlayerConnectedMessage("ana", "Ana", RoomColour.wire(3), SeatRole.SOLVER)))
        step(400)
        assertEquals(keys, listOf(answer(KEEP), answer(CHECK)).map { it.fetchSemanticsNode().boundsInRoot })
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        text(Copy.check.vote.waitingOne(name = "Leon")).assertExists()
        cast(vote, "leon", true)
        step(200)
        text(Copy.check.vote.checking).assertExists()
    }

    /** The snapshot has the vote, and what was answered in it (PROTOCOL.md section 4). */
    @Test
    fun theConnectionDropsAndComesBackInTheVote() {
        room()
        val vote = open()
        step(1_000)
        compose.runOnIdle { store.connectionLost() }
        step(400)
        answer(CHECK).assertExists()
        // Given while there is nobody to give it to.
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        assertEquals(emptyList<String>(), ballots())
        welcome(CheckVoteSnapshot(vote, "mara", listOf("leon", "mara", "me"), listOf("mara"), listOf("leon"), 2, time(20.0)))
        step(400)
        assertEquals("it is sent as the connection is back", listOf("$vote true"), ballots())
        // And once more, with the vote over.
        compose.runOnIdle { store.connectionLost() }
        welcome(null)
        step(900)
        letter("Q").assertExists()
        pair().assertDoesNotExist()
    }

    @Test
    fun theVoteEndsUnderAFinger_andTheNextOneHasNothingOfIt() {
        room()
        val vote = open()
        step(1_000)
        val key = answer(KEEP)
        val from = key.fetchSemanticsNode().boundsInRoot
        val board = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))
        val root = board.fetchSemanticsNode().boundsInRoot.topLeft
        // The finger stays down through what is under it going away, so it is the screen's and not the key's.
        board.performTouchInput { down(from.center - root) }
        step(32)
        board.performTouchInput { moveTo(from.center - root + Offset(-40f, 0f)) }
        step(32)
        close(vote, "failed", "EXPIRED")
        step(200)
        val again = open()
        step(1_000)
        board.performTouchInput { moveTo(from.center - root + Offset(-60f, 0f)) }
        step(32)
        board.performTouchInput { up() }
        step(1_500)
        assertEquals(emptyList<String>(), ballots())
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        assertEquals(listOf("$again true"), ballots())
    }

    @Test
    fun aRoomOfTwelve_andOneWhoOnlyWatches() {
        val twelve = VoteSample.people.map { it.first }
        room(12)
        val vote = open(by = "will", of = twelve)
        step(1_000)
        answer(CHECK).assertExists()
        text(Copy.check.vote.proposal(name = "Wilhelmina Fitzwilliam-Oyelaran")).assertExists()
        for ((i, id) in twelve.withIndex()) if (id != "me" && id != "will" && i < 8) cast(vote, id, i % 2 == 0)
        cast(vote, "me", true)
        step(700)
        text(Copy.check.vote.waitingMany(count = 4)).assertExists()
        assertEquals(emptyList<String>(), ballots())
        scenario?.close()

        room(4)
        open(of = listOf("ana", "leon", "mara"))
        step(1_500)
        letter("Q").assertExists()
        assertFalse(SemanticsActions.CustomActions in pair().fetchSemanticsNode().config)
    }

    /** Alone, a check is a check, and nothing is asked for a frame. */
    @Test
    fun aVoteOfOne_showsNothing_D32() {
        room(1)
        val vote = open(by = "me", of = listOf("me"))
        step(300)
        letter("Q").assertExists()
        answer(CHECK).assertDoesNotExist()
        close(vote, "passed", null)
        step(300)
        text(Copy.check.vote.checking).assertDoesNotExist()
    }

    /** Behind another app the finger is gone, and what the face was let go over is not lost. */
    @Test
    fun theAppGoesToTheBackInTheVote_andComesBack() {
        room()
        open()
        step(1_000)
        val keep = answer(KEEP)
        keep.performTouchInput { down(center) }
        step(32)
        keep.performTouchInput { cancel() }
        scenario!!.moveToState(Lifecycle.State.CREATED)
        step(3_000)
        scenario!!.moveToState(Lifecycle.State.RESUMED)
        step(1_500)
        assertEquals("a press the system took is no answer", emptyList<String>(), ballots())
        answer(CHECK).performTouchInput { down(center); up() }
        step(1_200)
        assertEquals(1, ballots().size)
    }

    /** With the app behind another nothing is drawn, so the whole of a vote can go by between two frames. */
    @Test
    fun aVoteOpensAndEndsWhileNothingIsDrawn() {
        room()
        scenario!!.moveToState(Lifecycle.State.CREATED)
        close(open(), "failed", "EXPIRED")
        scenario!!.moveToState(Lifecycle.State.RESUMED)
        step(1_500)
        letter("Q").assertExists()
        answer(CHECK).assertDoesNotExist()
        text(Copy.check.vote.ended(reason = "expired")).assertExists()
    }

    // MARK: Beside what else the clue bar says

    /** Whoever is pressed round the board has the clue's place, and what the vote came to is there after them. */
    @Test
    fun aVoteEndsWhileSomebodyIsPressed() {
        room()
        pressLeon()
        val vote = open()
        step(1_000)
        close(vote, "failed", "EXPIRED")
        step(1_500)
        text("Leon").assertExists()
        text(Copy.check.vote.ended(reason = "expired")).assertDoesNotExist()
        button(Copy.room.around.back).performClick()
        step(1_500)
        text(Copy.check.vote.ended(reason = "expired")).assertExists()
    }

    /** A message waits for them as well, and none of its time goes by where nobody can read it. */
    @Test
    fun aMessageComesWhileSomebodyIsPressed() {
        room()
        pressLeon()
        compose.runOnIdle { notices.post(RoomNotice.LINK_COPIED) }
        step(600)
        text("Leon").assertExists()
        text(Copy.room.share.copied).assertDoesNotExist()
        step(6_000)
        button(Copy.room.around.back).performClick()
        step(1_000)
        text(Copy.room.share.copied).assertExists()
        step(6_000)
        text(Copy.room.share.copied).assertDoesNotExist()
    }

    @Test
    fun aMessageInTheVote_leavesThePairItsEnd() {
        room(4)
        open(of = listOf("ana", "leon", "mara"))
        step(600)
        val at = pair().fetchSemanticsNode().boundsInRoot
        var undone = 0
        compose.runOnIdle { notices.keep(INVITING, onHeld = {}, onAway = {}, onUndo = { undone++ }) }
        step(600)
        assertEquals(at, pair().fetchSemanticsNode().boundsInRoot)
        val undo = compose.onNode(hasText(Copy.crews.said.undo) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        assertTrue(undo.fetchSemanticsNode().boundsInRoot.right <= at.left)
        letter("Q").performClick()
        step(600)
        assertEquals(at, pair().fetchSemanticsNode().boundsInRoot)
        val small = compose.onNode(hasContentDescription(INVITING, substring = true) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        assertTrue(small.fetchSemanticsNode().boundsInRoot.right <= at.left)
        small.performClick()
        assertEquals(1, undone)
    }

    /** The question has the keyboard and the invitation keeps the bar and its time; what the vote comes to is newer, and
     *  has the words. */
    @Test
    fun aVoteOpensWhileAnInvitationCanBeUndone() {
        room()
        compose.runOnIdle { notices.keep(INVITING, onHeld = {}, onAway = {}, onUndo = {}) }
        step(400)
        val vote = open()
        step(1_000)
        text(INVITING).assertExists()
        answer(CHECK).assertExists()
        cast(vote, "me", false)
        cast(vote, "leon", false)
        close(vote, "failed", "REJECTED")
        step(1_000)
        text(Copy.check.vote.ended(reason = "rejected")).assertExists()
        compose.onNode(hasContentDescription(INVITING, substring = true) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)).assertExists()
        // Something newer than the result has the words in its turn, and the result is there after it.
        compose.runOnIdle { notices.post(RoomNotice.LINK_COPIED) }
        step(600)
        text(Copy.check.vote.ended(reason = "rejected")).assertDoesNotExist()
    }

    // MARK: A full board that is wrong (UX.md U12)

    @Test
    fun theLastLetterSaysTheBoardIsWrong_andCheckPuzzleAsksTheRoom_andAVoteTakesItsPlace() {
        room()
        fill(except = 8)
        step(300)
        text(FULL).assertDoesNotExist()
        place(8, "B", isWrong = true)
        step(600)
        text(FULL).assertExists()
        assertEquals("said once", listOf(FULL), announced)
        check().performTouchInput { down(center) }
        step(700)
        assertEquals(1, proposals())
        step(400)
        text(FULL).assertDoesNotExist()
        close(open(by = "me"), "failed", "REJECTED")
        step(6_000)
        text(FULL).assertDoesNotExist()
    }

    @Test
    fun aShortPressBesideTheWordsAsksNobody_andTheWordsStay() {
        room(isFull = true)
        check().performClick()
        step(1_000)
        assertEquals(0, proposals())
        text(FULL).assertExists()
        check().performTouchInput { down(center) }
        step(500)
        check().performTouchInput { up() }
        step(1_000)
        assertEquals("let go before it filled", 0, proposals())
        text(FULL).assertExists()
    }

    @Test
    fun aScreenReadersOnePressAsksTheRoom() {
        room(isFull = true)
        check().performSemanticsAction(SemanticsActions.OnClick)
        step(300)
        assertEquals(1, proposals())
    }

    @Test
    fun theButtonIsHeldOnlyWhileThereIsSomebodyToAsk() {
        room(2, isFull = true)
        receive(ServerMessage.PlayerDisconnected(PlayerDisconnectedMessage(people[1].first)))
        step(600)
        text(Copy.check.action).performClick()
        step(600)
        assertEquals(0, proposals())
        compose.onNode(hasText(Copy.check.confirm.title)).assertExists()
        assertEquals("the same words, and not said again", listOf(FULL), announced)
    }

    @Test
    fun aRightBoardSaysNothing_howeverLongTheFinishTakes() {
        room()
        fill(except = 8)
        place(8, "B")
        step(10_000)
        text(FULL).assertDoesNotExist()
    }

    @Test
    fun aKeyGivesTheClueBack_andTheSmallOneOpensTheWords_andAsksNothing() {
        room()
        fill(except = 8)
        place(8, "B", isWrong = true)
        step(600)
        letter("Q").performClick()
        step(600)
        text(FULL).assertDoesNotExist()
        button(FULL).performClick()
        step(600)
        text(FULL).assertExists()
        assertEquals(0, proposals())
    }

    /** Before the room has said so. */
    @Test
    fun aSquareClearedHereTakesTheWordsAway_andTheNextFullBoardSaysThemAgain() {
        room()
        fill(except = 8)
        place(8, "B", isWrong = true)
        step(600)
        compose.runOnIdle { store.clearCell(8, commandId = "mine") }
        step(600)
        text(FULL).assertDoesNotExist()
        place(8, null, by = "me", id = "mine")
        place(8, "C", isWrong = true)
        step(600)
        text(FULL).assertExists()
        place(8, "D")
        step(600)
        text(FULL).assertDoesNotExist()
    }

    @Test
    fun somebodyAloneIsAskedBeforeTheCheck() {
        room(1, isFull = true)
        text(FULL).assertExists()
        text(Copy.check.action).performClick()
        step(600)
        assertEquals(0, proposals())
        compose.onNode(hasText(Copy.check.confirm.title)).assertExists()
        compose.onNode(hasText(Copy.check.confirm.action)).performClick()
        step(600)
        assertEquals(1, proposals())
    }

    @Test
    fun whoeverOnlyWatchesIsNotTold() {
        room(isFull = true, seat = SeatRole.SPECTATOR)
        text(FULL).assertDoesNotExist()
    }

    /** For a person to look at, where FULL_BOARD_PICTURES names a folder. */
    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun pictures() {
        val folder = System.getenv("FULL_BOARD_PICTURES")
        assumeTrue(folder != null)
        for ((name, phone, text) in listOf(
            Triple("large-day", "w411dp-h860dp-notnight-xhdpi", 1f), Triple("large-night", "w411dp-h860dp-night-xhdpi", 1f),
            Triple("small-day", "w320dp-h640dp-notnight-xhdpi", 1f), Triple("large-largest", "w411dp-h860dp-notnight-xhdpi", 2f),
            Triple("small-largest", "w320dp-h640dp-notnight-xhdpi", 2f),
        )) {
            RuntimeEnvironment.setQualifiers(phone)
            RuntimeEnvironment.setFontScale(text)
            room()
            fill(except = 8)
            step(1_000)
            picture(folder, "$name-before")
            place(8, "B", isWrong = true)
            step(1_500)
            picture(folder, "$name-says")
            check().performTouchInput { down(center) }
            step(330)
            picture(folder, "$name-held")
            check().performTouchInput { up() }
            step(300)
            letter("Q").performClick()
            step(1_500)
            picture(folder, "$name-small")
            scenario?.close()
            compose.mainClock.autoAdvance = true
        }
    }

    private fun picture(folder: String, name: String) = scenario!!.onActivity {
        val view = it.findViewById<View>(android.R.id.content)
        val drawn = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { to -> view.draw(Canvas(to)) }
        java.io.File(folder, "$name.png").outputStream().use { to -> drawn.compress(Bitmap.CompressFormat.PNG, 100, to) }
    }

    /** Check puzzle beside the words, where it is held. */
    private fun check() = button(Copy.check.action)

    private fun place(cell: Int, value: String?, isWrong: Boolean = false, by: String = "leon", id: String = "theirs") =
        receive(ServerMessage.CellSet(CellSetMessage(next(), cell, value, by, id, time(0.0), fullButWrong = isWrong)))

    private fun fill(except: Int) = (0 until 9).filter { it != except }.forEach { place(it, "A") }

    // MARK: Harness

    private val people get() = VoteSample.people
    private var count = 3

    private var isFull = false
    private val hand = object : SolveHapticPlayer {
        override fun play(haptic: SolveHaptic) {
            if (haptic in VOTES) felt += haptic
        }

        override fun keyTick() = Unit
    }

    private var seat = SeatRole.HOST

    /** What the clue bar's messages told a screen reader. */
    private val announced = mutableListOf<String>()

    private fun room(count: Int = 3, vote: CheckVoteSnapshot? = null, isFull: Boolean = false, seat: SeatRole = SeatRole.HOST) {
        this.seat = seat
        this.count = count
        this.isFull = isFull
        seq = vote?.openedSeq ?: 1
        store = GameStore().also { it.receive(ServerMessage.Welcome(welcomeMessage(vote))) }
        announced.clear()
        notices = RoomNoticeModel(Places(scope, announce = { announced += it }), "g1")
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { RoomScreen(store, AskSample.puzzle, "Voting", notices = notices, supportsRoomCheck = true, haptics = hand) }
        }
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        step(1_000)
    }

    private fun welcomeMessage(vote: CheckVoteSnapshot?) = WelcomeMessage(
        1, WelcomeMessage.SelfIdentity("me", seat),
        Board(
            seq = seq, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(9) { if (isFull) Cell("A", "leon") else Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = people.take(count).mapIndexed { i, (id, name) -> Participant(id, name, RoomColour.wire(i % 12), if (i == 0) seat else SeatRole.SOLVER, connected = true) },
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null, checkVote = vote,
        ),
    )

    private fun welcome(vote: CheckVoteSnapshot?) {
        next()
        receive(ServerMessage.Welcome(welcomeMessage(vote)))
    }

    private fun next(): Int = ++seq

    private fun time(after: Double) = Instant.now().plusMillis((after * 1000).toLong()).toString()

    private fun receive(message: ServerMessage) = compose.runOnIdle { store.receive(message) }

    private fun open(by: String = "mara", of: List<String> = listOf("me", "mara", "leon")): Int {
        val vote = next()
        receive(ServerMessage.CheckVoteOpened(CheckVoteOpenedMessage(vote, by, of.sorted(), of.size / 2 + 1, time(30.0), "o", time(0.0))))
        return vote
    }

    private fun cast(vote: Int, by: String, approve: Boolean) = receive(ServerMessage.CheckVoteCast(CheckVoteCastMessage(next(), vote, by, approve, "b", time(0.0))))

    private fun close(vote: Int, outcome: String, reason: String?) = receive(ServerMessage.CheckVoteClosed(CheckVoteClosedMessage(next(), vote, outcome, time(0.0), reason)))

    /** A vote that the room says yes to, short of its marks. */
    private fun pass() {
        val vote = open()
        step(500)
        close(vote, "passed", null)
    }

    private fun marks(vararg wrong: Int) = receive(ServerMessage.PuzzleChecked(PuzzleCheckedMessage(next(), wrong.toList(), 1, "c", time(0.0), by = "me")))

    private fun proposals() = store.outbox.count { it is ClientMessage.CheckPuzzle }

    /** The vote's beats since this was last asked. */
    private fun beats() = felt.toList().also { felt.clear() }

    private val access get() = shadowOf(ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(AccessibilityManager::class.java))

    /** Somebody listens, whose hands are on the screen as anybody's are. */
    private fun isHeard() = access.setEnabled(true)
    private var heard = 0

    /** What was said of the vote since this was last asked. */
    private fun spoken(): List<String> {
        val all = access.sentAccessibilityEvents.filter { it.eventType == AccessibilityEvent.TYPE_ANNOUNCEMENT }.flatMap { event -> event.text.map { it.toString() } }
        return all.drop(heard).also { heard = all.size }
    }

    /** How much of the screen has a wrong square's own colour. */
    private fun coat(): Int {
        val colour = GridGround.STUDIO.board.check.toColor().toArgb()
        lateinit var pixels: IntArray
        scenario!!.onActivity {
            val view = it.findViewById<View>(android.R.id.content)
            val picture = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { to -> view.draw(Canvas(to)) }
            pixels = IntArray(picture.width * picture.height).also { to -> picture.getPixels(to, 0, picture.width, 0, 0, picture.width, picture.height) }
        }
        return pixels.count { it == colour }
    }

    private fun ballots() = store.outbox.filterIsInstance<ClientMessage.CastCheckVote>().map { "${it.message.voteSeq} ${it.message.approve}" }

    private fun step(millis: Long) {
        // In frames, as a screen has them: what one of them brings is there for the next.
        var left = millis
        while (left > 0) {
            val by = minOf(left, 48)
            compose.mainClock.advanceTimeBy(by)
            shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMillis(by))
            left -= by
        }
        compose.waitForIdle()
    }

    private fun text(words: String) = compose.onNode(hasText(words))

    private fun button(name: String): SemanticsNodeInteraction = compose.onNode(hasContentDescription(name) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun letter(letter: String) = button(letter)

    /** Steps back from the board and presses Leon, who then has the clue's place. */
    private fun pressLeon() {
        button(Copy.room.roster.label(count = 3)).performClick()
        step(1_000)
        compose.onNode(hasContentDescription("Leon, ", substring = true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)).performClick()
        step(500)
        text("Leon").assertExists()
    }

    /** The time at the top, which opens the room's facts. */
    private fun facts() = button(Copy.room.clock.live(connection = "live", time = AmbientClock.display(0)))

    private fun answer(name: String) = compose.onNode(hasContentDescription(name) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))

    private fun pair() = compose.onNode(
        SemanticsMatcher("the small pair") { node ->
            node.config.contains(SemanticsActions.OnClick) && node.config[SemanticsActions.OnClick].label == Copy.check.vote.pairHint
        },
    )

    /** Where the board and the clue are. */
    private fun places() = listOf(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)), SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show))
        .map { compose.onNode(it).fetchSemanticsNode().boundsInRoot }

    private companion object {
        const val MARA = "Mara Lindqvist-Hughes"
        val FULL get() = Copy.check.full.notRight
        const val INVITING = "Inviting Sunday crew"
        val VOTES = setOf(SolveHaptic.VOTE_OPENED, SolveHaptic.VOTE_BALLOT, SolveHaptic.VOTE_PASSED, SolveHaptic.VOTE_FAILED, SolveHaptic.CHECK_LANDED)
        val CHECK get() = Copy.check.vote.checkIt
        val KEEP get() = Copy.check.vote.keepSolving
    }
}
