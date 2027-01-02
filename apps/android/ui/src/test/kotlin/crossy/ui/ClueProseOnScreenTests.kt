// Everywhere a clue is read, its italics, bold, superscripts and subscripts are drawn: the clue bar, the
// clue list, the line of a call, asking and being asked, and the finished room's three ways to open a word.
// The line keeps its height, the bar fits the words as they are drawn, and TalkBack reads what it read before.

package crossy.ui

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.createFontFamilyResolver
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.AskedNotice
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.ClueName
import crossy.protocol.ClueRun
import crossy.protocol.Clues
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.FlareNotice
import crossy.protocol.GameStatus
import crossy.protocol.KeystrokesResponse
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.store.endgame.EndgameData
import crossy.ui.asks.AskRoomModel
import crossy.ui.asks.AskStandIn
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
@Config(sdk = [35], qualifiers = "w411dp-h860dp-mdpi")
// Real text measurement: the legacy shadows measure every string as next to nothing.
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ClueProseOnScreenTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null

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

    // MARK: Where a clue is read

    @Test
    fun theClueBar_andEveryRowOfTheClueList_drawTheStyles() {
        solving()
        assertStyled(ONE_ACROSS)
        openList()
        for (clue in PUZZLE.clues.across + PUZZLE.clues.down) assertStyled(clue)
        assertEquals("the bar and its row", 2, drawn(ONE_ACROSS).size)
    }

    @Test
    fun theLineOfACall_drawsTheStyles() {
        val store = solving()
        receive(store, ServerMessage.Flare(FlareNotice("leon", 4, Direction.DOWN)))
        assertStyled(TWO_DOWN)
    }

    @Test
    fun theLineThatSaysSomebodyAsked_drawsTheStyles() {
        val store = solving()
        receive(store, ServerMessage.Asked(AskedNotice("leon", ClueName(2, Direction.DOWN), "2026-12-27T20:00:01.000Z")))
        assertStyled(TWO_DOWN)
    }

    @Test
    fun theMenuOfAClue_drawsTheStyles() {
        solving()
        val board = compose.onNode(hasContentDescription(Copy.solve.grid.name(cols = 3, rows = 3)))
        val ask = board.fetchSemanticsNode().config[SemanticsActions.CustomActions].single { it.label == Copy.asking.menu.ask(label = "1 Across") }
        compose.runOnIdle { ask.action() }
        compose.waitForIdle()
        assertEquals("the bar and the menu", 2, drawn(ONE_ACROSS).size)
        assertStyled(ONE_ACROSS)
    }

    @Test
    fun aWordOfAFinishedRoom_drawsTheStyles_inItsReplay_inItsSteps_andWithNoReplay() {
        val typed = (0 until 9).map { EndgameKeystroke(it, "ann", "A", it.toDouble(), correct = true, first = true) }
        val play = EndgameData.Play(KeystrokesResponse(9.0, typed, emptyList()), emptyList())
        for ((data, still) in listOf(play to false, play to true, EndgameData.List(emptyList()) to true)) {
            show {
                EndgameRoom(
                    PUZZLE, data, listOf(EndgamePerson("ann", "Ann", "#000000")), (0 until 9).associateWith { "A" }, GridGround.STUDIO,
                    reduceMotion = still, Modifier.size(411.dp, 780.dp),
                )
            }
            compose.onNode(hasText(Copy.solve.clueList.title)).performClick()
            compose.waitForIdle()
            assertStyled(TWO_DOWN)
            // A word's replay goes round for as long as it is open, so from here the clock is the test's.
            compose.mainClock.autoAdvance = false
            compose.onNode(hasContentDescription(Copy.solve.speech.clue(label = "2 Down", clue = TWO_DOWN.text))).performSemanticsAction(SemanticsActions.OnClick)
            // The sheet is gone, and the word's own page has the clue.
            compose.waitUntil { compose.mainClock.advanceTimeByFrame(); drawn(ONE_ACROSS).isEmpty() && drawn(TWO_DOWN).isNotEmpty() }
            assertStyled(TWO_DOWN)
            scenario?.close()
            compose.mainClock.autoAdvance = true
        }
    }

    // MARK: What stays as it was

    @Test
    fun talkBackReadsTheWords_asItDidBefore() {
        solving()
        compose.onNode(hasContentDescription("1 Across, The 2 in E=mc2")).assertExists()
        openList()
        compose.onNode(hasContentDescription("2 Down, Rocky, for one")).assertExists()
    }

    @Test
    fun aSuperscriptOrASubscript_movesNoLine_atAnyTextSize() {
        for (scale in listOf(1f, 1.3f, 2f)) {
            solving(scale)
            openList()
            val bare = drawn(THREE_DOWN).map { it.laid() }
            assertEquals(scale, bare.last().layoutInput.density.fontScale)
            for (clue in listOf(ONE_ACROSS, FOUR_ACROSS)) {
                val rows = drawn(clue).map { it.laid() }
                val row = rows.last()
                assertEquals("$scale ${clue.text}", bare.last().size.height, row.size.height)
                assertEquals("$scale ${clue.text}", bare.last().firstBaseline, row.firstBaseline, 0.01f)
                for (laid in rows) assertEquals("$scale ${clue.text}", laid.withoutStyles().size.height, laid.size.height)
            }
        }
    }

    /** At every size on every kind of screen the words stand where they did. A lowered letter's tail may
     *  round up to one pixel more below the last line, and nothing else. */
    @Test
    fun noStyleMovesALine_atAnySizeOnAnyScreen() {
        val fonts = createFontFamilyResolver(ApplicationProvider.getApplicationContext<android.app.Application>())
        for (density in listOf(1.5f, 2f, 2.625f, 3f, 3.5f)) for (size in 13..40) {
            val measurer = TextMeasurer(fonts, Density(density), LayoutDirection.Ltr)
            val style = TextStyle(fontSize = size.sp)
            val plain = measurer.measure("The 2 in H2O", style)
            for (styles in listOf(listOf("sup"), listOf("sub"), listOf("i"), listOf("b"), listOf("b", "i", "sup"))) {
                val laid = measurer.measure(clueProse("The 2 in H2O", listOf(ClueRun("The 2 in H"), ClueRun("2", styles), ClueRun("O"))), style)
                val what = "$styles at $size on $density"
                assertEquals(what, plain.firstBaseline, laid.firstBaseline, 0f)
                assertTrue(what, laid.size.height - plain.size.height in 0..(if ("sub" in styles) 1 else 0))
            }
        }
    }

    /** Raised words are narrower than plain ones, so they stay at the bar's own size where plain ones go down a size. */
    @Test
    fun theBarFitsTheWordsAsTheyAreDrawn() {
        val layout = SolveLayout.make(411f, 860f, SolveSafeArea(0f, 0f))
        var clue by mutableStateOf(ActiveClue(1, true, AnnotatedString("")))
        val nobody = ClueRowAsks(RosterAvatars.none, onAsk = null, onDismiss = {}, places = null, gameId = "")
        show {
            ClueSlot(
                layout, clue, GridGround.STUDIO, maxClueNumber = 9, rememberClueListMotion(),
                Modifier.size(layout.clueSlot.width.dp, layout.clueSlot.height.dp), asks = nobody,
            )
        }
        fun drawn(text: String, vararg styles: String): TextLayoutResult {
            clue = ActiveClue(1, true, clueProse(text, listOf(ClueRun(text, styles.toList()))))
            compose.waitForIdle()
            return compose.onNode(hasText(text), useUnmergedTree = true).fetchSemanticsNode().laid()
        }
        val first = drawn("mm").layoutInput.style.fontSize
        val long = (2..90).map { "mm ".repeat(it).trim() }.first { drawn(it).layoutInput.style.fontSize != first }
        val raised = drawn(long, "sup")
        assertEquals(first, raised.layoutInput.style.fontSize)
        assertFalse(raised.multiParagraph.didExceedMaxLines)
    }

    // MARK: The room

    private fun show(fontScale: Float = 1f, content: @Composable () -> Unit) {
        scenario?.close()
        // The phone's own setting: the list is a window of its own, which a density given to the page does not reach.
        RuntimeEnvironment.setFontScale(fontScale)
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { CrossyTheme(GridGround.STUDIO) { content() } }
        }
        compose.waitForIdle()
    }

    private fun solving(fontScale: Float = 1f): GameStore {
        val people = listOf(
            Participant("me", "You", "#000001", Role.SOLVER, connected = true),
            Participant("leon", "Leon", "#000002", Role.SOLVER, connected = true),
        )
        val store = GameStore().also {
            val board = Board(
                seq = 1, status = GameStatus.ONGOING, firstFillAt = null, completedAt = null, abandonedAt = null, cells = List(9) { Cell(null, null) },
                checkedWrongCells = emptyList(), checkCount = 0, participants = people, cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
            )
            it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.SOLVER), board)))
        }
        val clock = { compose.mainClock.currentTime / 1000.0 }
        val notices = RoomNoticeModel(Places(scope), "g1")
        val asks = AskRoomModel(AskStandIn(), scope, clock = clock, gameId = "g1")
        show(fontScale) { RoomScreen(store, PUZZLE, "Clues", notices = notices, flareClock = clock, asks = asks) }
        return store
    }

    private fun openList() {
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, Copy.solve.clueList.show)).performSemanticsAction(SemanticsActions.OnClick)
        compose.waitForIdle()
    }

    private fun receive(store: GameStore, message: ServerMessage) {
        compose.mainClock.autoAdvance = false
        compose.runOnIdle { store.receive(message) }
        compose.mainClock.advanceTimeBy(64)
        compose.waitForIdle()
    }

    // MARK: What is drawn

    /** Every text on the screen that is this clue's words. */
    private fun drawn(clue: Clue) = compose.onAllNodes(SemanticsMatcher("the words of $clue") { node ->
        node.config.getOrElseNullable(SemanticsProperties.Text) { null }?.any { it.text == clue.text } == true
    }, useUnmergedTree = true).fetchSemanticsNodes()

    private fun assertStyled(clue: Clue) {
        val drawn = drawn(clue)
        assertTrue("${clue.text} is nowhere", drawn.isNotEmpty())
        assertTrue("${clue.text} has no style", clue.prose.spanStyles.isNotEmpty())
        for (node in drawn) assertEquals(clue.prose.spanStyles, node.config[SemanticsProperties.Text].single { it.text == clue.text }.spanStyles)
    }

    private fun androidx.compose.ui.semantics.SemanticsNode.laid(): TextLayoutResult =
        ArrayList<TextLayoutResult>().also { config[SemanticsActions.GetTextLayoutResult].action!!(it) }.single()

    /** The same words in the same place, were they plain. */
    private fun TextLayoutResult.withoutStyles(): TextLayoutResult = layoutInput.run {
        TextMeasurer(fontFamilyResolver, density, layoutDirection).measure(AnnotatedString(text.text), style, overflow, softWrap, maxLines, constraints = constraints)
    }

    private companion object {
        fun clue(number: Int, cells: List<Int>, vararg runs: ClueRun) = Clue(number, runs.joinToString("") { it.t }, cells, runs.toList())

        val ONE_ACROSS = clue(1, listOf(0, 1, 2), ClueRun("The 2 in E=mc"), ClueRun("2", listOf("sup")))
        val FOUR_ACROSS = clue(4, listOf(3, 4, 5), ClueRun("H"), ClueRun("2", listOf("sub")), ClueRun("O"))
        val TWO_DOWN = clue(2, listOf(1, 4, 7), ClueRun("Rocky", listOf("i")), ClueRun(", for one"))
        val THREE_DOWN = clue(3, listOf(2, 5, 8), ClueRun("Loud", listOf("b")), ClueRun(" one"))

        /** A 3 by 3 open square whose every clue has a style. */
        val PUZZLE = ClientPuzzle(
            rows = 3, cols = 3, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = listOf(ONE_ACROSS, FOUR_ACROSS, clue(5, listOf(6, 7, 8), ClueRun("So ", listOf("i")), ClueRun("there", listOf("b", "i")))),
                down = listOf(clue(1, listOf(0, 3, 6), ClueRun("Oui", listOf("i"))), TWO_DOWN, THREE_DOWN),
            ),
        )
    }
}
