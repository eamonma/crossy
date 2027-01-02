// A check vote in a whole room, on the store's own events and snapshots (PROTOCOL.md sections 4, 6 and 10): the twin of
// iOS VoteRoomTests by name, on what the screen says and where it is.

package crossy.ui.vote

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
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
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.RoomScreen
import crossy.ui.asks.AskSample
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Places
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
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
        // Long enough to be read by somebody who was looking, though the next key comes at once.
        letter("Q").performClick()
        step(200)
        text(Copy.check.vote.toFix(count = 2)).assertExists()
        step(1_600)
        text(Copy.check.vote.toFix(count = 2)).assertDoesNotExist()

        val lost = open()
        step(500)
        close(lost, "passed", null)
        step(300)
        text(Copy.check.vote.checking).assertExists()
        step(6_000)
        text(Copy.check.vote.checking).assertDoesNotExist()
    }

    // MARK: A real room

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

    // MARK: Beside what else the clue bar says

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

    // MARK: Harness

    private val people get() = VoteSample.people
    private var count = 3

    private fun room(count: Int = 3) {
        this.count = count
        seq = 1
        store = GameStore().also { it.receive(ServerMessage.Welcome(welcomeMessage(null))) }
        notices = RoomNoticeModel(Places(scope), "g1")
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { RoomScreen(store, AskSample.puzzle, "Voting", notices = notices, supportsRoomCheck = true) }
        }
        compose.waitForIdle()
        compose.mainClock.autoAdvance = false
        step(1_000)
    }

    private fun welcomeMessage(vote: CheckVoteSnapshot?) = WelcomeMessage(
        1, WelcomeMessage.SelfIdentity("me", SeatRole.HOST),
        Board(
            seq = seq, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(9) { Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = people.take(count).mapIndexed { i, (id, name) -> Participant(id, name, RoomColour.wire(i % 12), if (i == 0) SeatRole.HOST else SeatRole.SOLVER, connected = true) },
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
        const val INVITING = "Inviting Sunday crew"
        val CHECK get() = Copy.check.vote.checkIt
        val KEEP get() = Copy.check.vote.keepSolving
    }
}
