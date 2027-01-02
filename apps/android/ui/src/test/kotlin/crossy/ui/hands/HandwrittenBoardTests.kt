// The boards that draw a handwritten letter (D54), drawn for real under Robolectric's native graphics and read back as
// pixels, light and dark: the solve board, the finish's bloom, the endgame's stage and the titles' tiles. The hand in
// these is a cross of two thick lines, which no printed letter is, so a square says which it holds.

package crossy.ui.hands

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.hand.Hand
import crossy.hand.HandPoint
import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse
import crossy.store.endgame.Kiln
import crossy.store.endgame.PlayLog
import crossy.ui.BoardMarkStyle
import crossy.ui.CrossyGrid
import crossy.ui.EndgameBoard
import crossy.ui.EndgamePeople
import crossy.ui.EndgamePerson
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.KilnCanvas
import crossy.ui.KilnPaint
import crossy.ui.KilnPicture
import crossy.ui.MosaicWash
import crossy.ui.PresenceMark
import crossy.ui.StageMotion
import crossy.ui.StageState
import crossy.ui.reactionNow
import crossy.ui.toColor
import kotlin.math.abs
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
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class HandwrittenBoardTests {
    @get:Rule val compose = createEmptyComposeRule()

    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(
            android.content.ComponentName(context, ComponentActivity::class.java),
        )
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    @Test
    fun aHandTakesThePrintedLettersPlace_andItsLinesAreWholeWhereTheyCross() = everyGround { ground ->
        val board = grid(ground, hands = mapOf(0 to cross(null)))
        assertTrue(board.holdsCross(0, ground.tokens.ink.toColor()))
        assertFalse("the square beside it is in print", board.holdsCross(1, ground.tokens.ink.toColor()))
    }

    @Test
    fun aFriendsIsInTheirColour_aGuessInGraphite() = everyGround { ground ->
        val bees = ground.rosterColor(IdentityRoster.orange)
        val board = grid(ground, hands = mapOf(0 to cross(bees), 1 to cross(bees)), pencil = setOf(1))
        assertTrue(board.holdsCross(0, bees.mixed(ground.tokens.ink, HandPaint.INK).toColor()))
        assertTrue(board.holdsCross(1, ground.graphite.toColor()))
    }

    @Test
    fun aSquareMarkedWrong_orWithAFriendInIt_keepsItsHand() = everyGround { ground ->
        val bees = ground.rosterColor(IdentityRoster.orange)
        val board = grid(ground, hands = mapOf(0 to cross(bees), 1 to cross(bees)), wrong = setOf(0), here = 1)
        val inks = HandInks(ground, BoardMarkStyle.TINT, bees)
        assertTrue(board.holdsCross(0, HandPaint.color(bees, ground.board.check, ground.tokens.ink).toColor()))
        assertTrue(board.holdsCross(1, inks.on(inks.paper(crossy.ui.CellFill.TEAMMATE, bees, 0f), bees).toColor()))
    }

    @Test
    fun theFinishsBloomColoursTheHand() = everyGround { ground ->
        val bees = ground.rosterColor(IdentityRoster.orange)
        val board = grid(ground, hands = mapOf(0 to cross(null)), bloom = bees)
        assertFalse(near(ground.tokens.ink.toColor(), board.at(0, 18f, 18f)))
        assertTrue(board.holdsCross(0, board.at(0, 18f, 18f)))
    }

    @Test
    fun theStageKeepsTheHandOfTheLetterThatStands_andPrintsOneWrittenOverSince() = everyGround { ground ->
        val log = PlayLog(
            KeystrokesResponse(
                9.0,
                listOf(
                    EndgameKeystroke(0, "ann", "I", 1.0, correct = true, first = true),
                    EndgameKeystroke(0, "bee", "I", 5.0, correct = true, first = false),
                ),
                emptyList(),
            ),
        )
        val stage = StageState(log)
        fun stage(at: Double) = draw {
            stage.show(at, StageMotion.INSTANT)
            CompositionLocalProvider(LocalFinishedHands provides mapOf(0 to cross(null))) {
                EndgameBoard(GEOMETRY, ground, log, stage, people(ground), board)
            }
        }
        val ink = ground.tokens.ink.toColor()
        assertTrue(stage(2.0).holdsCross(0, ink))
        assertFalse(stage(1.0).holdsCross(0, ink))
    }

    @Test
    fun theFinishedBoardWithNoPlayLogKeepsItsHands() = everyGround { ground ->
        val drawn = draw {
            CompositionLocalProvider(LocalFinishedHands provides mapOf(0 to cross(null))) {
                EndgameBoard(GEOMETRY, ground, null, StageState(null), people(ground), board, letters = LETTERS)
            }
        }
        assertTrue(drawn.holdsCross(0, ground.tokens.ink.toColor()))
        assertFalse(drawn.holdsCross(1, ground.tokens.ink.toColor()))
    }

    @Test
    fun aTitlesTileHasTheHandOfItsSquare() = everyGround { ground ->
        val tiles = listOf(0, 1).map { Kiln.Tile(it, opacity = 1.0, lift = 0.0, glaze = 0.0, Kiln.Coat.Clay, turn = 0.0) }
        val drawn = draw {
            CompositionLocalProvider(LocalFinishedHands provides mapOf(0 to cross(null))) {
                KilnCanvas(
                    GEOMETRY, ground, people(ground), LETTERS, 0f, 0f, GridModule.UNIT * SCALE, setOf(Kiln.Coat.Clay), emptyList(), board,
                ) { KilnPicture(Kiln.Frame(emptyList(), tiles)) }
            }
        }
        assertTrue(drawn.holdsCross(0, Color(KilnPaint.TILE_INK)))
        assertFalse(drawn.holdsCross(1, Color(KilnPaint.TILE_INK)))
    }

    /** A board that moves draws each hand's mask, and nobody sees the letter change as the board comes to rest. */
    @Test
    fun theMaskIsTheShape_inTheSameColourAndPlace() {
        val hand = cross(null).also { it.shape.makeMask() }
        val violet = GridGround.STUDIO.rosterColor(IdentityRoster.violet).toColor()
        fun drawn(isMoving: Boolean) = draw {
            androidx.compose.foundation.Canvas(board) { drawHand(hand, 0f, 0f, GridModule.UNIT * SCALE, violet, isMoving = isMoving) }
        }
        val (still, moving) = drawn(isMoving = false) to drawn(isMoving = true)
        assertTrue(still.holdsCross(0, violet))
        assertTrue(moving.holdsCross(0, violet))
        // No further than two pixels past it on any side.
        for ((x, y) in listOf(18f to 6.6f, 18f to 31.2f, 3f to 18f, 33f to 18f)) assertEquals(0f, moving.at(0, x, y).alpha)
    }

    private fun everyGround(check: (GridGround) -> Unit) = listOf(GridGround.STUDIO, GridGround.OBSERVATORY).forEach(check)

    private fun people(ground: GridGround) = EndgamePeople(listOf(EndgamePerson("ann", "Ann", ""), EndgamePerson("bee", "Bee", "")), ground)

    private fun grid(
        ground: GridGround, hands: Map<Int, BoardHand>, pencil: Set<Int> = emptySet(), wrong: Set<Int> = emptySet(), here: Int? = null,
        bloom: RGBColor? = null,
    ) = draw {
        CrossyGrid(
            geometry = GEOMETRY, values = LETTERS, selection = null, activeWord = emptySet(),
            presence = here?.let { mapOf(it to listOf(PresenceMark("bee", "B", ground.rosterColor(IdentityRoster.orange), isAcross = true))) }.orEmpty(),
            ground = ground, cursorTint = ground.rosterColor(IdentityRoster.violet), checkedWrong = wrong, pencil = pencil, hands = hands,
            mosaic = bloom?.let { MosaicWash(mapOf(0 to it), startedAt = reactionNow() - 1.0) }, reduceMotion = true, modifier = board,
        )
    }

    private val board = Modifier.size((COLS * GridModule.UNIT).dp, GridModule.UNIT.dp)

    private fun draw(content: @Composable () -> Unit): Drawn {
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent { CompositionLocalProvider(LocalDensity provides Density(SCALE), content = content) }
        }
        compose.waitForIdle()
        val pixels = Bitmap.createBitmap((COLS * GridModule.UNIT * SCALE).toInt(), (GridModule.UNIT * SCALE).toInt(), Bitmap.Config.ARGB_8888)
        scenario!!.onActivity { it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0).draw(Canvas(pixels)) }
        return Drawn(pixels)
    }

    private class Drawn(val pixels: Bitmap) {
        /** The colour at a point of a square, in module units. */
        fun at(cell: Int, x: Float, y: Float) = Color(pixels.getPixel(((cell * GridModule.UNIT + x) * SCALE).toInt(), (y * SCALE).toInt()))

        /** Whole along both lines, where they cross and in their round ends, and nothing between them. */
        fun holdsCross(cell: Int, color: Color): Boolean =
            listOf(6.3f to 18f, 13f to 18f, 18f to 18f, 24f to 18f, 18f to 12f, 18f to 28f).all { (x, y) -> near(color, at(cell, x, y)) } &&
                listOf(12f to 12f, 12f to 25f).none { (x, y) -> near(color, at(cell, x, y)) }
    }

    private companion object {
        const val COLS = 2
        const val SCALE = 4f
        val LETTERS = mapOf(0 to "I", 1 to "I")
        val GEOMETRY = GridGeometry(rows = 1, cols = COLS, blocks = emptySet(), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap())

        fun near(a: Color, b: Color): Boolean {
            val (x, y) = a.toArgb() to b.toArgb()
            return listOf(16, 8, 0).all { abs((x shr it and 0xff) - (y shr it and 0xff)) <= 3 }
        }
    }
}

/** Two lines across each other in the middle of a square, 3.6 module units wide. */
internal fun cross(color: RGBColor?): BoardHand {
    fun line(x1: Double, y1: Double, x2: Double, y2: Double) = listOf(HandPoint(x1, y1, 0.1, 0.0), HandPoint(x2, y2, 0.1, 0.2))
    return BoardHand("cross", Hand(listOf(line(0.15, 0.5, 0.85, 0.5), line(0.5, 0.25, 0.5, 0.8))).path().let(::HandShape), color)
}
