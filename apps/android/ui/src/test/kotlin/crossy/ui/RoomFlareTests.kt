// The flare through the real RoomScreen (design/solve/FLARE.md): the call key at the end of the fan,
// hold to send, the rest after it, and on the receiving side the line that says who is here, go and
// back, and that a flare never moves the viewer or swallows a key. Every press goes through the keys'
// own pointer input under Robolectric; the room's flare clock is the test's main clock, so the five
// seconds pass when the test says so.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.Direction
import crossy.protocol.FlareMessage
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.MoveCursorMessage
import crossy.protocol.Participant
import crossy.protocol.Role as SeatRole
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.inplace.Places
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
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@OptIn(ExperimentalTestApi::class)
class RoomFlareTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    // MARK: Sending

    @Test
    fun theCallKeyStandsAtTheEndOfTheFan_F1() {
        open()
        openFan()
        callKey().assertExists()
    }

    /** The key's own size is the same at every text size, so its letter is too, in the middle and whole. */
    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun atTheLargestText_theLetterOnTheCallKeyIsWholeAndInItsMiddle() {
        RuntimeEnvironment.setFontScale(2f)
        open()
        openFan()
        step(600)
        val letter = compose.onNode(hasText("Y") and hasAnyAncestor(hasContentDescription(Copy.room.flare.button)), useUnmergedTree = true)
        val laid = mutableListOf<TextLayoutResult>()
        compose.runOnIdle { letter.fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action!!(laid) }
        val words = laid.single()
        assertFalse("cut off", words.didOverflowHeight)
        assertEquals("in the middle", words.size.height / 2f, (words.getLineTop(0) + words.getLineBottom(0)) / 2, 1f)
    }

    @Test
    fun aSpectatorHasNoCallKey_F2() {
        open(role = SeatRole.SPECTATOR)
        openFan()
        callKey().assertDoesNotExist()
    }

    @Test
    fun aFinishedGameHasNoCallKey_F2() {
        open(status = GameStatus.COMPLETED)
        openFan()
        callKey().assertDoesNotExist()
    }

    @Test
    fun aHoldSendsExactlyOneFlare_atTheCursorsSquareAndDirection_F3_F4() {
        val store = open()
        openFan()
        hold(callKey(), millis = 700)
        assertEquals(listOf(FlareMessage(0, Direction.ACROSS)), flares(store))
        compose.onNode(hasText(Copy.room.flare.sent(label = "1 Across"))).assertExists()
    }

    @Test
    fun aTapSendsNothing_andTeachesTheHold_F3() {
        val store = open()
        openFan()
        hold(callKey(), millis = 60)
        assertTrue(flares(store).isEmpty())
        compose.onNode(hasText(Copy.room.flare.holdHint)).assertExists()
    }

    // One bar and one clock: the newest line is the one that stands.
    @Test
    fun theCallsLineTakesThePlaceOfTheRoomsNotice_F5() {
        val notices = RoomNoticeModel(Places(scope))
        open(notices = notices)
        openFan()
        compose.runOnIdle { notices.post(RoomNotice.END_GAME_FAILED) }
        step(millis = 600)
        compose.onNode(hasText(Copy.room.endGame.failed)).assertExists()
        activate(callKey())
        step(millis = 600)
        compose.onNode(hasText(Copy.room.flare.sent(label = "1 Across"))).assertExists()
        compose.onNode(hasText(Copy.room.endGame.failed)).assertDoesNotExist()
        compose.runOnIdle { notices.post(RoomNotice.END_GAME_FAILED) }
        step(millis = 600)
        compose.onNode(hasText(Copy.room.endGame.failed)).assertExists()
        compose.onNode(hasText(Copy.room.flare.sent(label = "1 Across"))).assertDoesNotExist()
    }

    @Test
    fun anEarlyReleaseSendsNothing_F3() {
        val store = open()
        openFan()
        hold(callKey(), millis = 300)
        assertTrue(flares(store).isEmpty())
    }

    @Test
    fun assistiveActivationSendsAtOnce_F3() {
        val store = open()
        openFan()
        activate(callKey())
        assertEquals(listOf(FlareMessage(0, Direction.ACROSS)), flares(store))
    }

    @Test
    fun afterACallTheKeyRests_andSendsNothing_F5() {
        val store = open()
        openFan()
        activate(callKey())
        compose.onNode(hasContentDescription(Copy.room.flare.button) and hasStateDescription(Copy.room.flare.resting)).assertExists()
        activate(callKey())
        assertEquals(1, flares(store).size)
    }

    @Test
    fun sendingMovesNothingOnTheSendersBoard_F4_F5() {
        open()
        press(Copy.solve.nextClue)
        val before = gridState()
        openFan()
        activate(callKey())
        assertEquals(before, gridState())
    }

    // MARK: Receiving

    @Test
    fun aFlareSaysWhoIsHere_andMovesNoCursor_F7_F11_F13() {
        val store = open()
        val before = gridState()
        receive(store, "mara", cell = 4, Direction.DOWN)
        compose.onNode(hasText(Copy.room.flare.here(names = "Mara", count = 1))).assertExists()
        compose.onNode(hasText("2D")).assertExists()
        assertEquals(before, gridState())
        assertTrue(store.outbox.none { it is ClientMessage.MoveCursor })
    }

    @Test
    fun aKeyPressedWhileAFlareShowsTypesAsIfItWereNotThere_F13() {
        val store = open()
        receive(store, "mara", cell = 4, Direction.DOWN)
        press("B")
        assertEquals("B", store.render.value.renderValue(0))
        assertEquals(null, store.render.value.renderValue(4))
    }

    @Test
    fun goMovesTheViewersCursor_andBackReturnsIt_F12() {
        val store = open()
        receive(store, "mara", cell = 4, Direction.DOWN)
        activate(line(Copy.room.flare.goTo(label = "2 Down")))
        assertEquals(gridCursorDescription(row = 2, column = 2, letter = null, isAcross = false), gridState())
        assertTrue(store.outbox.contains(ClientMessage.MoveCursor(MoveCursorMessage(4, Direction.DOWN))))
        activate(line(Copy.room.flare.back(label = "1 Across")))
        assertEquals(gridCursorDescription(row = 1, column = 1, letter = null, isAcross = true), gridState())
    }

    @Test
    fun onTheCalledWordAlreadyTheLineOffersNoGo_F12() {
        val store = open()
        receive(store, "mara", cell = 2, Direction.ACROSS)
        compose.onNode(hasText(Copy.room.flare.here(names = "Mara", count = 1))).assertExists()
        line(Copy.room.flare.goTo(label = "1 Across")).assertDoesNotExist()
    }

    @Test
    fun dismissClearsTheLine_onThisScreenOnly_F12() {
        val store = open()
        receive(store, "mara", cell = 4, Direction.DOWN)
        activate(line(Copy.room.flare.dismiss))
        compose.onNode(hasText(Copy.room.flare.here(names = "Mara", count = 1))).assertDoesNotExist()
        assertTrue(store.outbox.none { it is ClientMessage.Flare })
    }

    @Test
    fun theLineLeavesByItselfAfterAboutFiveSeconds_F10() {
        val store = open()
        receive(store, "mara", cell = 4, Direction.DOWN)
        step(4_000)
        compose.onNode(hasText(Copy.room.flare.here(names = "Mara", count = 1))).assertExists()
        step(1_600)
        compose.onNode(hasText(Copy.room.flare.here(names = "Mara", count = 1))).assertDoesNotExist()
    }

    @Test
    fun aSecondCallerOnTheSameWordJoinsTheLine_F14() {
        val store = open()
        receive(store, "mara", cell = 4, Direction.DOWN)
        receive(store, "jun", cell = 7, Direction.DOWN)
        compose.onNode(hasText(Copy.room.flare.here(names = "Mara and Jun", count = 2))).assertExists()
    }

    @Test
    fun aFlareFromTheViewersOwnOtherDeviceShowsNothing_F15() {
        val store = open()
        receive(store, SELF, cell = 4, Direction.DOWN)
        compose.onNode(hasText(Copy.room.flare.here(names = "You", count = 1))).assertDoesNotExist()
    }

    @Test
    fun aFlareThatArrivesUnderTheClueListShowsNothing_F16() {
        val store = open()
        activate(compose.onNode(hasStateDescription(Copy.solve.clueList.show)))
        receive(store, "mara", cell = 4, Direction.DOWN)
        compose.onNode(hasText(Copy.room.flare.here(names = "Mara", count = 1))).assertDoesNotExist()
    }

    // --- Harness ---

    private fun open(
        role: SeatRole = SeatRole.SOLVER,
        status: GameStatus = GameStatus.ONGOING,
        notices: RoomNoticeModel? = null,
    ): GameStore {
        val store = GameStore().also {
            it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(SELF, role), board(role, status))))
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CrossyTheme(GridGround.STUDIO) {
                    RoomScreen(
                        store = store,
                        puzzle = PUZZLE,
                        roomName = "Flare",
                        flareClock = { compose.mainClock.currentTime / 1000.0 },
                        notices = notices,
                    )
                }
            }
        }
        compose.waitForIdle()
        return store
    }

    /** Let the room take what just happened: a few frames on the test's clock. */
    private fun step(millis: Long = 64) {
        compose.mainClock.advanceTimeBy(millis)
        compose.waitForIdle()
    }

    /** From here the test owns the clock: the call's rest, the marks' five seconds and the quiet
     *  lines pass only when the test advances it. */
    private fun manual() {
        compose.mainClock.autoAdvance = false
    }

    /** Stand the fan open, then take the clock. */
    private fun openFan() {
        press(Copy.room.reactions.react)
        manual()
    }

    private fun receive(store: GameStore, user: String, cell: Int, direction: Direction) {
        manual()
        compose.runOnIdle { store.receive(ServerMessage.Flare(FlareNotice(user, cell, direction))) }
        step()
    }

    private fun callKey() =
        compose.onNode(hasContentDescription(Copy.room.flare.button) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun line(label: String) = compose.onNode(hasContentDescription(label))

    private fun hold(node: androidx.compose.ui.test.SemanticsNodeInteraction, millis: Long) {
        node.performTouchInput { down(center) }
        compose.mainClock.advanceTimeBy(millis)
        node.performTouchInput { up() }
        step(100)
    }

    private fun activate(node: androidx.compose.ui.test.SemanticsNodeInteraction) {
        node.performSemanticsAction(SemanticsActions.OnClick)
        step()
    }

    private fun flares(store: GameStore): List<FlareMessage> =
        store.outbox.filterIsInstance<ClientMessage.Flare>().map { it.message }

    private fun press(label: String) {
        compose.onNode(hasContentDescription(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
            .performClick()
        step()
    }

    private fun gridState(): String? =
        compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))
            .fetchSemanticsNode().config.getOrElseNullable(SemanticsProperties.StateDescription) { null }

    private fun board(role: SeatRole, status: GameStatus) = Board(
        seq = 1,
        status = status,
        firstFillAt = null,
        completedAt = null,
        abandonedAt = null,
        cells = List(9) { Cell(null, null) },
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = listOf(
            Participant(SELF, "You", "#6F66D4", role, connected = true),
            Participant("mara", "Mara", "#DE5722", SeatRole.SOLVER, connected = true),
            Participant("jun", "Jun", "#2E9E6B", SeatRole.SOLVER, connected = true),
        ),
        cursors = emptyList(),
        recentCommandIds = emptyList(),
        stats = null,
    )

    private companion object {
        const val SELF = "me"

        /** A 3 by 3 open square: three across words over three down words. */
        val PUZZLE = ClientPuzzle(
            rows = 3,
            cols = 3,
            blocks = emptyList(),
            circles = emptyList(),
            clues = Clues(
                across = listOf(Clue(1, "Pet", listOf(0, 1, 2)), Clue(4, "Middle", listOf(3, 4, 5)), Clue(5, "Last", listOf(6, 7, 8))),
                down = listOf(Clue(1, "Left", listOf(0, 3, 6)), Clue(2, "Centre", listOf(1, 4, 7)), Clue(3, "Right", listOf(2, 5, 8))),
            ),
        )
    }
}
