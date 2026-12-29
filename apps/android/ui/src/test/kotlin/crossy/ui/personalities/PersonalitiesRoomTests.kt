// What everyone was like, on the finished room's own page (design/post-game/PERSONALITIES.md, Where they
// show): a press lights a person's squares and a second puts the board back, playing does too, nothing is
// said while the titles play, and the sentence, the play's controls and the finish's offer all stand on a
// small phone, at the largest text too. Drawn for real under Robolectric's native graphics.

package crossy.ui.personalities

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.ClueRef
import crossy.protocol.Clues
import crossy.protocol.Direction
import crossy.protocol.EndgameKeystroke
import crossy.protocol.FinishedRow
import crossy.protocol.KeystrokesResponse
import crossy.protocol.WirePersonality
import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import crossy.protocol.WireTitles
import crossy.protocol.WireValue
import crossy.store.endgame.EndgameData
import crossy.store.endgame.Reveal
import crossy.ui.CrossyTheme
import crossy.ui.EndgameFrame
import crossy.ui.EndgamePeople
import crossy.ui.EndgamePerson
import crossy.ui.EndgameRoom
import crossy.ui.GridGround
import crossy.ui.SlotTextSize
import crossy.ui.TitlesStaging
import crossy.ui.copy.Copy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w420dp-h900dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PersonalitiesRoomTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
        crossy.ui.copy.CopyRuntime.install(context)
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    private fun show(
        width: Dp = 411.dp, height: Dp = 760.dp, fontScale: Float = 1f, me: String? = "u1", live: Boolean = false, offer: Dp? = null,
        data: EndgameData = PLAY, titles: TitlesStaging? = null, reduceMotion: Boolean = false, ground: GridGround = GridGround.STUDIO,
    ) {
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(1f, fontScale)) {
                    CrossyTheme(ground) {
                        EndgameRoom(
                            PUZZLE, data, ROSTER, LETTERS, ground, reduceMotion, Modifier.size(width, height), owners = OWNERS, titles = titles,
                            personalities = PersonalitiesStaging(PEOPLE, me, "2026-12-01T12:00:00Z", live),
                            foot = { offer?.let { tall -> Box(Modifier.fillMaxWidth().height(tall).testTag("offer")) } },
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun square(cell: Int, width: Dp = 411.dp, height: Dp = 760.dp): Int {
        var out = 0
        compose.waitForIdle()
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            val pixels = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
            val frame = EndgameFrame.of(width, height, PUZZLE.cols, PUZZLE.rows, SlotTextSize.LARGE)
            val side = frame.boardW.value / PUZZLE.cols
            out = pixels.getPixel(
                (frame.boardX.value + side * (cell % PUZZLE.cols + 0.1f)).toInt(), (frame.boardY.value + side * (cell / PUZZLE.cols + 0.9f)).toInt(),
            )
        }
        return out
    }

    private fun part(said: String) = compose.onNodeWithContentDescription(said)
    private val mine get() = part("You were a meddler in this puzzle. Finished five answers someone else started.")
    private val play get() = compose.onNodeWithContentDescription(Copy.endgame.play.start)

    @Test
    fun aPressLightsThatPersonsSquares_andASecondPutsTheBoardBack() {
        show()
        val before = square(0) to square(24)
        mine.assertIsDisplayed()
        mine.performClick()
        assertNotEquals("mine are lit", before.first, square(0))
        assertNotEquals("and the rest step back", before.second, square(24))
        mine.assertIsSelected()
        mine.performClick()
        assertEquals(before, square(0) to square(24))
    }

    @Test
    fun justAfterTheFinishTheReadersOwnAreLit() {
        show()
        val before = square(0)
        show(live = true)
        assertNotEquals(before, square(0))
        show(live = true, me = "u9")
        assertEquals("somebody who placed nothing lights nobody", before, square(0))
    }

    @Test
    fun everyoneOpensTheWholeSentence_andWhoeverIsPressedSaysWhy() {
        show()
        part(Copy.personality.everyone).performClick()
        val sena = part("Sena was a metronome")
        assertEquals(Copy.personality.light, sena.fetchSemanticsNode().config.getOrNull(SemanticsActions.OnClick)?.label)
        // As TalkBack presses it: a part's box can hold another part's words where both run over a line.
        sena.performSemanticsAction(SemanticsActions.OnClick)
        sena.assertIsSelected()
        part("Sena Placed at least four squares in every tenth of the solve.").assertIsDisplayed()
        part("Ivo was a homebody").performSemanticsAction(SemanticsActions.OnClick)
        part("Ivo Put all 8 squares in the same corner.").assertIsDisplayed()
        part("Sena Placed at least four squares in every tenth of the solve.").assertDoesNotExist()
        part(Copy.personality.everyone).performClick()
        mine.assertIsDisplayed()
    }

    @Test
    fun playingTakesTheSentenceAway() {
        show()
        mine.performClick()
        // The play runs on the wall clock, so it never ends under the test's.
        compose.mainClock.autoAdvance = false
        play.performClick()
        compose.mainClock.advanceTimeBy(1000)
        mine.assertDoesNotExist()
        compose.onNodeWithContentDescription(Copy.endgame.play.pause).assertIsDisplayed()
    }

    @Test
    fun aDragOnTheSentenceBringsTheLogBack() {
        show()
        mine.performClick()
        compose.mainClock.autoAdvance = false
        mine.performTouchInput {
            down(center)
            moveBy(Offset(0f, 40f))
            moveBy(Offset(0f, 60f))
            up()
        }
        compose.mainClock.advanceTimeBy(1000)
        mine.assertDoesNotExist()
    }

    @Test
    fun nothingIsSaidWhileTheTitlesPlay() {
        val title = WireTitle("sprinter", listOf("u1"), 3.0, listOf(0, 1), said("wanderer.name"), said("wanderer.name")).copy(
            name = said("sprinter.name"), line = said("sprinter.line", "count" to WireValue.Count(2), "amount" to WireValue.Numeral(2), "span" to WireValue.Duration(3.0)),
        )
        show(live = true, titles = TitlesStaging(WireTitles(listOf(title)), Reveal.Scene.REMOTE, "u1", 25.0, holdAt = 2.0))
        mine.assertDoesNotExist()
        show(live = true, titles = TitlesStaging(WireTitles(listOf(title)), Reveal.Scene.REMOTE, "u1", 25.0, holdAt = 500.0))
        mine.assertIsDisplayed()
    }

    // MARK: On every phone

    @Test
    fun withNoOfferTheControlsKeepTheirPlace_andTheSentenceIsUnderThem() {
        for ((width, height) in PHONES) {
            show(width, height)
            assertTrue("$width", mine.getBoundsInRoot().top >= play.getBoundsInRoot().bottom)
            part(Copy.personality.everyone).performClick()
            assertTrue("$width", part("Dario was a late bloomer").getBoundsInRoot().bottom <= height - ACTIONS)
        }
    }

    @Test
    fun theSentenceTheControlsAndTheOfferAllStand() {
        for ((width, height) in PHONES) {
            show(width, height, offer = OFFER)
            val offer = compose.onNodeWithTag("offer").getBoundsInRoot()
            assertEquals("$width: the offer is whole", height - ACTIONS - OFFER, offer.top)
            val (words, controls) = mine.getBoundsInRoot() to play.getBoundsInRoot()
            assertTrue("$width: $words over $controls", words.bottom <= controls.top)
            assertTrue("$width: $controls over $offer", controls.bottom <= offer.top)
            assertTrue("$width: the way to everyone is in sight", part(Copy.personality.everyone).getBoundsInRoot().bottom <= controls.top)
        }
    }

    @Test
    fun atTheLargestTextThePartsAreReached_withTheOfferUp() {
        val (width, height) = PHONES.first()
        for (offer in listOf(null, 300.dp)) {
            show(width, height, fontScale = 2f, offer = offer)
            mine.assertIsDisplayed()
            play.assertIsDisplayed()
            mine.performClick()
            mine.assertIsSelected()
            offer?.let { compose.onNodeWithTag("offer").assertIsDisplayed() }
        }
    }

    @Test
    fun thePlaysCountIsWholeBesideTheControls_atTheLargestText() {
        show(PHONES.first().first, PHONES.first().second, fontScale = 2f)
        val count = compose.onNodeWithText(Copy.endgame.play.placed(placed = 25, total = 25))
        val laid = ArrayList<androidx.compose.ui.text.TextLayoutResult>()
        count.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(laid) }
        assertEquals(1, laid.single().lineCount)
        assertTrue("${laid.single().getLineRight(0)}", laid.single().getLineRight(0) <= count.getBoundsInRoot().run { right - left }.value + 1)
        assertTrue(count.getBoundsInRoot().right <= PHONES.first().first)
    }

    // MARK: The list

    @Test
    fun aLaterJoinerReadsEveryoneElsesAtOnce_andLightsTheirSquares() {
        show(me = "u9", data = EndgameData.List(emptyList()))
        val before = square(24)
        part(Copy.personality.everyone).assertDoesNotExist()
        part("Mara was a meddler").assertIsDisplayed()
        part("Dario was a late bloomer").performSemanticsAction(SemanticsActions.OnClick)
        assertNotEquals(before, square(24))
    }

    @Test
    fun theSteppedListHasItToo() {
        show(reduceMotion = true)
        val before = square(0)
        mine.performClick()
        assertNotEquals(before, square(0))
        assertEquals(true, mine.fetchSemanticsNode().config.getOrNull(SemanticsProperties.Selected))
    }

    private companion object {
        val ACTIONS = 56.dp

        /** The tight offer at its tallest: two lines of words, its button, its padding and the air round it. */
        val OFFER = 122.dp

        /** The room under its bar on a small phone, an ordinary one and a tall one. */
        val PHONES = listOf(360.dp to 536.dp, 393.dp to 690.dp, 411.dp to 760.dp)

        fun said(key: String, vararg args: Pair<String, WireValue>) = WireSentence(key, args.toMap())
        fun counted(key: String, n: Int) = said(key, "count" to WireValue.Count(n), "amount" to WireValue.Numeral(n))

        val ROSTER = listOf("u1" to "Mara", "u2" to "Sena", "u3" to "Ivo", "u4" to "Dario").mapIndexed { i, (id, name) -> EndgamePerson(id, name, "#00000${i * 3}") }
        val PEOPLE = listOf(
            WirePersonality("u2", "metronome", said("metronome.name"), counted("metronome.line", 4)),
            WirePersonality("u1", "meddler", said("meddler.name"), counted("meddler.line", 5)),
            WirePersonality("u3", "homebody", said("homebody.name"), said("homebody.lineAll", "count" to WireValue.Count(8))),
            WirePersonality("u4", "late-bloomer", said("lateBloomer.name"), said("lateBloomer.line", "part" to WireValue.Number(20), "count" to WireValue.Count(40))),
            WirePersonality("u5", "from-the-future", said("juggler.name"), said("juggler.line")),
        )
        val LETTERS = (0 until 25).associateWith { ('A' + it).toString() }
        val OWNERS = (0 until 25).associateWith { "u${it / 7 + 1}" }
        val PUZZLE = ClientPuzzle(
            rows = 5, cols = 5, blocks = emptyList(), circles = emptyList(),
            clues = Clues(
                across = (0 until 5).map { r -> Clue(if (r == 0) 1 else r + 5, "Across", (0 until 5).map { r * 5 + it }) },
                down = (0 until 5).map { c -> Clue(c + 1, "Down", (0 until 5).map { it * 5 + c }) },
            ),
        )
        val PLAY = EndgameData.Play(
            KeystrokesResponse(
                25.0,
                (0 until 25).map { EndgameKeystroke(it, OWNERS.getValue(it), LETTERS.getValue(it), it.toDouble(), correct = true, first = true) },
                (0 until 5).map { FinishedRow(it * 5 + 4, listOf(ClueRef(if (it == 0) 1 else it + 5, Direction.ACROSS))) },
            ),
            emptyList(),
        )
    }
}
