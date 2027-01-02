// The whole solve screen, asking and being asked (design/solve/ASKING.md). What no unit can say: that the pieces
// are joined, and that nothing else in the solve moves.

package crossy.ui.asks

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.getBoundsInRoot
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.AskRequest
import crossy.protocol.AskedNotice
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientMessage
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.protocol.FlareMessage
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.MoveCursorMessage
import crossy.protocol.Participant
import crossy.protocol.RoomAsks
import crossy.protocol.RoomColour
import crossy.protocol.ServerMessage
import crossy.protocol.EndAsksRequest
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.ui.GridCamera
import crossy.ui.GridModule
import crossy.ui.RoomScreen
import crossy.ui.RoomNoticeModel
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.gridCursorDescription
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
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
class AskRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private lateinit var port: AskStandIn
    private lateinit var asks: AskRoomModel
    private lateinit var store: GameStore
    private lateinit var places: Places

    /** The clues the server has heard are dismissed. */
    private val told = mutableListOf<ClueName>()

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

    // MARK: Holding a square

    @Test
    fun aHeldSquare_opensItsCluesMenu_andMovesTheCursorThere_A1() {
        open()
        hold(cell = 4)
        node("4 Across").assertExists()
        node("Cat's cry", inMenu = true).assertExists()
        assertEquals(cursor(row = 2, column = 2), gridState())
        assertTrue(store.outbox.contains(ClientMessage.MoveCursor(MoveCursorMessage(4, Direction.ACROSS))))
    }

    @Test
    fun theMenuHasTheRoom_awayFirst_underWholeNames_A3() {
        open()
        hold(cell = 4)
        node(Copy.asking.menu.everyone).assertExists()
        node(Copy.asking.menu.people).assertExists()
        val away = person("Leon Fischer").fetchSemanticsNode().boundsInRoot
        val here = person("Ana").fetchSemanticsNode().boundsInRoot
        assertTrue("$away over $here", away.top < here.top)
        person("You").assertDoesNotExist()
        node(Copy.asking.menu.crews).assertDoesNotExist()
    }

    @Test
    fun thePeopleOfTheCrews_areAPageFurtherIn_A3() {
        open()
        compose.runOnIdle { asks.crews = listOf(AskSample.crew("c", AskSample.person("me"), AskSample.person("ivo"))) }
        hold(cell = 4)
        person("ivo").assertDoesNotExist()
        node(Copy.asking.menu.crews).performClick()
        node(Copy.asking.crews.note).assertExists()
        person("ivo").performClick()
        compose.waitForIdle()
        assertEquals(listOf(AskRequest("ivo", AskSample.fourAcross, filled = false)), port.asked)
    }

    @Test
    fun aName_asksOnce_theMenuCloses_andOneLineSaysSo_A6_A9() {
        open()
        hold(cell = 4)
        person("Leon Fischer").performClick()
        compose.mainClock.advanceTimeBy(500)
        assertEquals(listOf(AskRequest("leon", AskSample.fourAcross, filled = false)), port.asked)
        node("Asked Leon Fischer about 4 Across").assertExists()
        node(Copy.asking.menu.people).assertDoesNotExist()
    }

    @Test
    fun aFilledWord_isAskedAboutAsAnyOther_andTheAskSaysSo_A1_A6() {
        open(letters = "...CAT...")
        hold(cell = 4)
        person("Leon Fischer").performClick()
        compose.waitForIdle()
        assertEquals(listOf(AskRequest("leon", AskSample.fourAcross, filled = true)), port.asked)
    }

    @Test
    fun aSpectator_aFinishedRoom_andAReaderAlone_haveNoMenu_A4() {
        open(role = SeatRole.SPECTATOR)
        val was = gridState()
        hold(cell = 4)
        node(Copy.asking.menu.people).assertDoesNotExist()
        assertEquals(was, gridState())
        scenario?.close()
        open(alone = true)
        hold(cell = 4)
        node("Cat's cry").assertDoesNotExist()
    }

    @Test
    fun aMenuThatIsOpenWhenTheGameEnds_closes_A4() {
        open()
        hold(cell = 4)
        compose.runOnIdle { store.receive(welcome(status = GameStatus.ABANDONED)) }
        compose.waitForIdle()
        node(Copy.asking.menu.people).assertDoesNotExist()
    }

    @Test
    fun aTapStillMovesTheCursor_andAFingerThatMovesFirstOpensNothing_A2() {
        open()
        board().performTouchInput { down(centre(4)); up() }
        compose.waitForIdle()
        assertEquals(cursor(row = 2, column = 2), gridState())
        board().performTouchInput { down(centre(4)); moveTo(centre(4) + Offset(90f, 0f)); advanceEventTime(700); up() }
        compose.waitForIdle()
        node(Copy.asking.menu.people).assertDoesNotExist()
    }

    // MARK: Without holding

    @Test
    fun aClueHasItsMenuByName_movingNoCursor_A5() {
        open()
        val was = gridState()
        custom(board(), Copy.asking.menu.ask(label = "1 Across"))
        node("Sharp turn", inMenu = true).assertExists()
        assertEquals(was, gridState())
        assertTrue(port.asked.isEmpty())
    }

    @Test
    fun aRowOfTheClueList_hasItToo_A5() {
        open()
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)).performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        custom(compose.onNode(hasContentDescription(Copy.solve.speech.clue(label = "2 Down", clue = "Tea, in Tours"))), Copy.asking.menu.ask(label = "2 Down"))
        person("Leon Fischer", about = "2 Down").assertExists()
    }

    // MARK: The call

    @Test
    fun everyoneHere_callsTheHeldClue_andTheFacesOfWhoeverIsAwayStandWithTheLine_A7_A8() {
        open()
        hold(cell = 4)
        manual()
        node(Copy.asking.menu.everyone).performClick()
        step()
        step(400)
        assertEquals(listOf(FlareMessage(4, Direction.ACROSS)), store.outbox.filterIsInstance<ClientMessage.Flare>().map { it.message })
        node(Copy.room.flare.sent(label = "4 Across")).assertExists()
        step(4_000)
        person("Leon Fischer").performClick()
        step(200)
        assertEquals(listOf(AskRequest("leon", AskSample.fourAcross, filled = false)), port.asked)
        node("Asked Leon Fischer about 4 Across").assertExists()
        hold(cell = 4)
        compose.onNode(hasText(Copy.asking.menu.everyone)).assertIsNotEnabled()
    }

    // MARK: Being asked

    @Test
    fun anAsk_movesNoCursor_andAKeyStillGoesInTheReadersOwnSquare_A14() {
        open()
        val was = gridState()
        val sent = store.outbox.size
        receive()
        node("Leon Fischer asked you about 2 Down").assertExists()
        assertEquals(was, gridState())
        assertEquals(sent, store.outbox.size)
        compose.onNode(hasContentDescription("Q") and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)).performClick()
        step()
        assertEquals("Q", store.render.value.renderValue(0))
    }

    @Test
    fun theLineGoesToTheClue_offersTheWayBack_andLeavesByItself_A14() {
        open()
        receive()
        line().performSemanticsAction(SemanticsActions.OnClick)
        step()
        assertEquals(cursor(row = 1, column = 2, across = false), gridState())
        node(Copy.room.flare.back(label = "1 Across")).assertExists()
        line().performSemanticsAction(SemanticsActions.OnClick)
        step(300)
        assertEquals(cursor(row = 1, column = 1), gridState())
        node("Leon Fischer asked you about 2 Down").assertDoesNotExist()
    }

    @Test
    fun aKeyMakesTheLineSmall_andTheKeyTypes_andPressingTheSmallOneMovesNoCursor_A25_A27() {
        open()
        receive()
        node("Leon Fischer asked you about 2 Down").assertExists()
        key("Q").performClick()
        // The press is heard, and then the line goes all the way.
        step()
        step(600)
        assertEquals("Q", store.render.value.renderValue(0))
        node("Leon Fischer asked you about 2 Down").assertDoesNotExist()
        val was = gridState()
        small().assertExists().performSemanticsAction(SemanticsActions.OnClick)
        step(300)
        step(300)
        assertEquals(was, gridState())
        node("Leon Fischer asked you about 2 Down").assertExists()
        board().performTouchInput { down(centre(4)); up() }
        step()
        step(600)
        node("Leon Fischer asked you about 2 Down").assertDoesNotExist()
        small().assertExists()
    }

    @Test
    fun theSmallLineStandsOnTheClueBar_aFingerWide_clearOfTheCluesWords_A25() {
        open()
        receive()
        key("Q").performClick()
        step(300)
        val tile = small().getBoundsInRoot()
        val bar = compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)).getBoundsInRoot()
        assertTrue("$tile in $bar", tile.top >= bar.top && tile.bottom <= bar.bottom && tile.right <= bar.right)
        assertTrue("$tile", tile.right - tile.left >= 48.dp)
        val words = compose.onNode(hasText("Sharp turn"), useUnmergedTree = true).getBoundsInRoot()
        assertTrue("$words and $tile", words.right <= tile.left)
    }

    @Test
    fun theLinesCross_dismissesTheClue_everywhereInTheRoom_A26() {
        open(waits = listOf(AskSample.ask(2, Direction.DOWN, by = "leon", at = 1)))
        receive()
        compose.onNode(hasContentDescription(Copy.asking.dismiss.clue(label = "2 Down")), useUnmergedTree = true).performClick()
        step(300)
        node("Leon Fischer asked you about 2 Down").assertDoesNotExist()
        small().assertDoesNotExist()
        assertTrue(asks.book.asks.isEmpty())
        assertEquals(Copy.asking.dismiss.done(label = "2 Down"), places.said[Place.Room("g1")]?.text)
    }

    /** Asked, they go, and then they press the ×: to read the clue. By a finger and by name, as TalkBack does. */
    @Test
    fun theClueCanBeReadAtOnceAfterIt_andUndoIsStillThere_A26() {
        val dismiss = Copy.asking.dismiss.clue(label = "2 Down")
        val presses = listOf(
            { compose.onNode(hasContentDescription(dismiss), useUnmergedTree = true).performClick() },
            { custom(line(), dismiss) },
        )
        for (press in presses) {
            scenario?.close()
            open()
            receive()
            line().performClick()
            step(300)
            assertEquals(cursor(row = 1, column = 2, across = false), gridState())
            press()
            step(300)
            val inTheBar = SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)
            val bar = compose.onNode(inTheBar).assertIsDisplayed()
            val words = compose.onNode(hasText("Tea, in Tours") and hasAnyAncestor(inTheBar), useUnmergedTree = true).assertIsDisplayed().getBoundsInRoot()
            val undo = compose.onNode(hasContentDescription("${Copy.asking.dismiss.undo}. ${Copy.asking.dismiss.done(label = "2 Down")}"))
            // It has come up into its place.
            step(700)
            val tile = undo.assertIsDisplayed().getBoundsInRoot()
            assertTrue("$words and $tile", words.right <= tile.left)
            assertTrue("$tile in the bar, so over no letter and no key", tile.top >= bar.getBoundsInRoot().top && tile.bottom <= bar.getBoundsInRoot().bottom)
            undo.performClick()
            step(300)
            assertEquals(1, asks.book.asks.size)
        }
    }

    /** On a screen so short that the list is longer than the room under the clue. */
    @Test
    @Config(qualifiers = "w411dp-h480dp-xxhdpi")
    fun aRowOfTheClueList_hasDismissByName_onlyWhereSomebodyAsked_andTheRowItselfSaysSo_A26() {
        open(waits = listOf(AskSample.ask(2, Direction.DOWN, by = "leon", at = 1)))
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)).performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
        val dismiss = Copy.asking.dismiss.clue(label = "2 Down")
        fun offers() = compose.onAllNodes(SemanticsMatcher("$dismiss") { node -> node.config.getOrNull(SemanticsActions.CustomActions).orEmpty().any { it.label == dismiss } })
        custom(offers()[0], dismiss)
        assertEquals(0, offers().fetchSemanticsNodes().size)
        assertTrue(asks.book.asks.isEmpty())
        // Under the clue's own words. The clue bar, which is the list's header now, says it once the list is closed.
        val said = compose.onAllNodes(hasText(Copy.asking.dismiss.done(label = "2 Down")))
        assertEquals(1, said.fetchSemanticsNodes().size)
        val row = compose.onAllNodes(hasText("Tea, in Tours"), useUnmergedTree = true)
        val undo = compose.onAllNodes(hasText(Copy.asking.dismiss.undo))
        assertTrue(row.fetchSemanticsNodes().isNotEmpty())
        undo[0].performScrollTo().performClick()
        compose.waitForIdle()
        assertEquals(1, offers().fetchSemanticsNodes().size)
        assertEquals(0, undo.fetchSemanticsNodes().size)
    }

    private fun toggleList(now: String = Copy.solve.clueList.show) {
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, now)).performSemanticsAction(SemanticsActions.OnClick)
        // The press is heard, and then the list goes all the way.
        step()
        step(1_500)
    }

    /** The row says so in the clue list, so its Undo has its time there and the server hears with the list still out. */
    @Test
    fun aClueDismissedInTheList_hasItsUndoOnItsRow_forItsOwnTime_A26_A27() {
        open(waits = listOf(AskSample.ask(2, Direction.DOWN, by = "leon", at = 1)))
        manual()
        toggleList()
        val dismiss = Copy.asking.dismiss.clue(label = "2 Down")
        custom(compose.onAllNodes(SemanticsMatcher(dismiss) { node -> node.config.getOrNull(SemanticsActions.CustomActions).orEmpty().any { it.label == dismiss } })[0], dismiss)
        step(7_000)
        compose.onNode(hasText(Copy.asking.dismiss.undo)).assertExists()
        assertEquals(emptyList<ClueName>(), told)
        step(1_500)
        assertEquals(listOf(ClueName(2, Direction.DOWN)), told)
        step(600)
        compose.onNode(hasText(Copy.asking.dismiss.undo)).assertDoesNotExist()
    }

    /** Nobody can see that one while the list is out. */
    @Test
    fun anUndoUnderTheList_waitsForTheListToClose_A27() {
        open()
        manual()
        var undone = 0
        compose.runOnIdle { places.post("Inviting Sunday crew", Place.Room("g1")) { undone += 1 } }
        step(300)
        key("Q").performClick()
        step(300)
        toggleList()
        step(20_000)
        toggleList(Copy.solve.clueList.hide)
        compose.onNode(hasContentDescription("${Copy.asking.dismiss.undo}. Inviting Sunday crew")).assertIsDisplayed().performClick()
        step(300)
        assertEquals(1, undone)
    }

    /** Choosing a clue is a press: the clue chosen can be read, and the ask that came meanwhile is small. */
    @Test
    fun anAskUnderTheList_isSmallOnceAClueIsChosen_A25_A27() {
        open()
        manual()
        toggleList()
        receive()
        line().assertDoesNotExist()
        compose.onNode(hasContentDescription(Copy.solve.speech.clue(label = "4 Across", clue = "Cat's cry"))).performSemanticsAction(SemanticsActions.OnClick)
        step(900)
        line().assertDoesNotExist()
        small().assertIsDisplayed()
        val inTheBar = SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)
        compose.onNode(hasText("Cat's cry") and hasAnyAncestor(inTheBar), useUnmergedTree = true).assertIsDisplayed()
    }

    @Test
    fun anAskAndACall_takeTurns_theCallFirst_A14() {
        open()
        manual()
        compose.runOnIdle { store.receive(ServerMessage.Flare(FlareNotice("ana", 6, Direction.ACROSS))) }
        receive()
        node("Leon Fischer asked you about 2 Down").assertDoesNotExist()
        step(6_000)
        node("Leon Fischer asked you about 2 Down").assertExists()
    }

    @Test
    fun theClueIsMarked_untilItIsFilledIn_A11_A13() {
        open(waits = listOf(AskSample.ask(1, Direction.ACROSS, by = "leon")))
        val mark = Copy.asking.asked(names = "Leon Fischer", label = "1 Across")
        compose.onNode(hasContentDescription(mark)).assertExists()
        for ((cell, letter) in listOf(0 to "A", 1 to "B", 2 to "C")) compose.runOnIdle { store.placeLetter(cell, letter) }
        compose.waitForIdle()
        compose.onNode(hasContentDescription(mark)).assertDoesNotExist()
        compose.runOnIdle { store.clearCell(1) }
        compose.waitForIdle()
        compose.onNode(hasContentDescription(mark)).assertExists()
    }

    @Test
    fun theMarkOnAFilledClue_goesWhenTheCursorLeaves_andTheServerIsTold_A13_A19() {
        val waits = AskSample.ask(4, Direction.ACROSS, by = "leon", at = 1, wasFilled = true)
        open(letters = "...CAT...", waits = listOf(waits), landing = AskSample.fourAcross)
        assertEquals(cursor(row = 2, column = 1, letter = "C"), gridState())
        node(Copy.asking.arrived.filledIn(label = "4 Across")).assertDoesNotExist()
        assertTrue(port.visited.isEmpty())
        board().performTouchInput { down(centre(7)); up() }
        compose.waitForIdle()
        assertEquals(listOf(EndAsksRequest(AskSample.fourAcross, waits.askedAt)), port.visited)
    }

    // MARK: Arriving

    @Test
    fun theRoomOpensOnTheClue_atItsFirstEmptySquare_andTheCursorGoesOut_A18() {
        open(letters = "...C.....", landing = AskSample.fourAcross)
        assertEquals(cursor(row = 2, column = 2), gridState())
        assertTrue(store.outbox.contains(ClientMessage.MoveCursor(MoveCursorMessage(4, Direction.ACROSS))))
    }

    @Test
    fun aClueFilledInMeanwhile_isSaidOnce_A19() {
        open(letters = "...CAT...", landing = AskSample.fourAcross)
        node(Copy.asking.arrived.filledIn(label = "4 Across")).assertExists()
    }

    @Test
    fun whatWaitsIsReadAfterEveryWelcome_A15() {
        open()
        val reads = port.reads
        compose.runOnIdle { store.receive(welcome()) }
        compose.waitForIdle()
        assertEquals(reads + 1, port.reads)
    }

    // MARK: Mute

    @Test
    fun theRoomsMenuHasTheSwitch_onceItIsKnown_andAGuestHasNone_A21() {
        open()
        compose.onNode(hasContentDescription(Copy.room.clock.live(connection = "live", time = "0:00"), substring = true)).performClick()
        compose.waitForIdle()
        node(Copy.asking.mute.mute).performClick()
        compose.waitForIdle()
        assertEquals(listOf(true), port.muted)
        assertEquals(true, asks.isMuted)
        compose.runOnIdle { asks.hasPhone = false }
        compose.waitForIdle()
        node(Copy.asking.mute.mute).assertDoesNotExist()
    }

    // MARK: Harness

    private fun open(
        role: SeatRole = SeatRole.SOLVER, letters: String = ".........", waits: List<ClueAsk> = emptyList(), landing: ClueName? = null, alone: Boolean = false,
    ) {
        port = AskStandIn(RoomAsks(muted = false, asks = waits))
        store = GameStore().also { it.receive(welcome(role, letters, alone = alone)) }
        val clock = { compose.mainClock.currentTime / 1000.0 }
        val notices = RoomNoticeModel(Places(scope), "g1")
        places = notices.places
        val dismissals = AskDismissals(scope, places = notices.places) { _, clue, _ -> told.add(clue) }
        asks = AskRoomModel(port, scope, clock = clock, gameId = "g1", dismissals = dismissals)
        landing?.let(asks::land)
        asks.say = notices::post
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                RoomScreen(store, AskSample.puzzle, "Asking", notices = notices, flareClock = clock, asks = asks)
            }
        }
        compose.waitForIdle()
    }

    private fun welcome(role: SeatRole = SeatRole.SOLVER, letters: String = ".........", status: GameStatus = GameStatus.ONGOING, alone: Boolean = false): ServerMessage {
        val me = Participant("me", "You", RoomColour.wire(1), role, connected = true)
        val others = listOf(
            Participant("ana", "Ana", RoomColour.wire(2), SeatRole.SOLVER, connected = true),
            Participant("leon", "Leon Fischer", RoomColour.wire(3), SeatRole.HOST, connected = false),
        )
        return ServerMessage.Welcome(
            WelcomeMessage(
                1, WelcomeMessage.SelfIdentity("me", role),
                Board(
                    seq = 1, status = status, firstFillAt = null, completedAt = null, abandonedAt = null,
                    cells = letters.map { if (it == '.') Cell(null, null) else Cell("$it", "ana") }, checkedWrongCells = emptyList(), checkCount = 0,
                    participants = if (alone) listOf(me) else listOf(me) + others, cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
                ),
            ),
        )
    }

    private fun manual() {
        compose.mainClock.autoAdvance = false
    }

    private fun step(millis: Long = 64) {
        compose.mainClock.advanceTimeBy(millis)
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(millis))
        compose.waitForIdle()
    }

    private fun receive() {
        manual()
        compose.runOnIdle { store.receive(ServerMessage.Asked(AskedNotice("leon", ClueName(2, Direction.DOWN), AskSample.time(1)))) }
        step()
    }

    private fun node(text: String, inMenu: Boolean = false) =
        if (inMenu) compose.onNode(hasText(text) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)) else compose.onNode(hasText(text))

    private fun person(name: String, about: String = "4 Across") = compose.onNode(hasContentDescription(Copy.asking.menu.person(name = name, label = about)))

    private fun key(letter: String) = compose.onNode(hasContentDescription(letter) and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))

    private fun small() = compose.onNode(hasContentDescription(Copy.asking.asked(names = "Leon Fischer", label = "2 Down")))

    private fun line() = compose.onNode(hasContentDescription(Copy.asking.askedClue(names = "Leon Fischer", label = "2 Down", clue = "Tea, in Tours")))

    private fun custom(on: SemanticsNodeInteraction, label: String) {
        val action = on.fetchSemanticsNode().config[SemanticsActions.CustomActions].single { it.label == label }
        compose.runOnIdle { action.action() }
        compose.waitForIdle()
    }

    private fun board() = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))

    private fun gridState(): String? = board().fetchSemanticsNode().config.getOrNull(SemanticsProperties.StateDescription)

    private fun cursor(row: Int, column: Int, across: Boolean = true, letter: String? = null) = gridCursorDescription(row, column, letter, across)

    private fun centre(cell: Int): Offset {
        val size = board().fetchSemanticsNode().size
        val d = ApplicationProvider.getApplicationContext<android.app.Application>().resources.displayMetrics.density
        val cam = GridCamera.initial(size.width / d, size.height / d, 3, 3)
        val side = GridModule.UNIT * cam.scale
        return Offset((cam.offsetX + (cell % 3 + 0.5f) * side) * d, (cam.offsetY + (cell / 3 + 0.5f) * side) * d)
    }

    private fun hold(cell: Int) {
        val at = centre(cell)
        board().performTouchInput { down(at); advanceEventTime(700); up() }
        compose.mainClock.advanceTimeBy(400)
        compose.waitForIdle()
    }
}
