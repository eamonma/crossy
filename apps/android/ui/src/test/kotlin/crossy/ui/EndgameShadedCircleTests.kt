// Shaded circles on the finished board (DESIGN.md section 7: a render variant of circles): the solve
// board's soft ink wash, over the square and its owner's colour, under a wrong letter's ring. Drawn for
// real under Robolectric's native graphics and read back as pixels, light and dark.

package crossy.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.EndgameKeystroke
import crossy.protocol.KeystrokesResponse
import crossy.store.endgame.PlayLog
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
import kotlin.math.abs

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class EndgameShadedCircleTests {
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
    fun aShadedSquare_wearsTheSolveBoardsInkWash_andOnlyThatSquare() {
        for (ground in GROUNDS) {
            val board = draw(ground, log = null)
            assertColor(shade(ground, ground.board.cell.toColor()), board.at(SHADED, 18f, 18f))
            // The wash is the circle: the square's corner stays paper.
            assertColor(ground.board.cell.toColor(), board.at(SHADED, 3f, 33f))
            assertColor(ground.board.cell.toColor(), board.at(PLAIN, 18f, 18f))
            assertColor(ground.board.block.toColor(), board.at(BLOCK, 18f, 18f))
        }
    }

    @Test
    fun theShadeLiesOverTheOwnersWash() {
        for (ground in GROUNDS) {
            val board = draw(ground, log(EndgameKeystroke(SHADED, "ann", "I", 1.0, correct = true, first = true)))
            val wash = people(ground).colorOf("ann").toColor().copy(alpha = Stage.WASH_ALPHA)
                .compositeOver(ground.board.cell.toColor())
            // Beside the letter, inside the circle.
            assertColor(shade(ground, wash), board.at(SHADED, 5f, 18f))
            assertColor(wash, board.at(SHADED, 3f, 33f))
        }
    }

    @Test
    fun aWrongLettersRing_andTheLetter_staySolidOverTheShade() {
        for (ground in GROUNDS) {
            val board = draw(ground, log(EndgameKeystroke(SHADED, "ann", "I", 1.0, correct = false, first = false)))
            val ring = Stage.RING_INSET + Stage.RING_STROKE / 2
            assertColor(people(ground).colorOf("ann").toColor(), board.at(SHADED, 18f, ring))
            assertColor(shade(ground, ground.board.cell.toColor()), board.at(SHADED, 8f, 18f))
            val ink = ground.tokens.ink.toColor()
            assertTrue("the letter is drawn in full ink", board.square(SHADED).any { near(ink, it) })
        }
    }

    @Test
    fun theShadeReadsOnBothGrounds() {
        for (ground in GROUNDS)
            assertNotEquals(
                ground.board.cell.toColor().toArgb(),
                draw(ground, log = null).at(SHADED, 18f, 18f).toArgb(),
            )
    }

    // --- Harness ---

    private class Drawn(val pixels: Bitmap) {
        /** The colour at a point of a square, in module units. */
        fun at(cell: Int, x: Float, y: Float): Color =
            Color(pixels.getPixel(((cell * GridModule.UNIT + x) * SCALE).toInt(), (y * SCALE).toInt()))

        fun square(cell: Int): List<Color> = buildList {
            val side = (GridModule.UNIT * SCALE).toInt()
            for (x in 0 until side step 2) for (y in 0 until side step 2) add(Color(pixels.getPixel(cell * side + x, y)))
        }
    }

    private fun shade(ground: GridGround, under: Color): Color =
        ground.tokens.ink.toColor().copy(alpha = GridModule.SHADE_ALPHA).compositeOver(under)

    private fun people(ground: GridGround) = EndgamePeople(listOf(EndgamePerson("ann", "Ann", "")), ground)

    private fun log(vararg events: EndgameKeystroke) = PlayLog(KeystrokesResponse(1.0, events.toList(), emptyList()))

    /** The board three squares wide, a pixel ratio of [SCALE] to a module unit. */
    private fun draw(ground: GridGround, log: PlayLog?): Drawn {
        scenario?.close()
        var pixels: Bitmap? = null
        val width = (COLS * GridModule.UNIT * SCALE).toInt()
        val height = (GridModule.UNIT * SCALE).toInt()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(1f)) {
                    EndgameBoard(
                        geometry = GEOMETRY,
                        ground = ground,
                        log = log,
                        stage = StageState(log),
                        people = people(ground),
                        modifier = Modifier.size(width.dp, height.dp),
                    )
                }
            }
        }
        compose.waitForIdle()
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            pixels = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { b -> view.draw(Canvas(b)) }
        }
        return Drawn(pixels!!)
    }

    private fun near(a: Color, b: Color): Boolean {
        val (x, y) = a.toArgb() to b.toArgb()
        return listOf(16, 8, 0).all { abs((x shr it and 0xff) - (y shr it and 0xff)) <= 2 }
    }

    private fun assertColor(expected: Color, actual: Color) {
        if (!near(expected, actual))
            assertEquals(Integer.toHexString(expected.toArgb()), Integer.toHexString(actual.toArgb()))
    }

    private companion object {
        const val COLS = 3
        const val SCALE = 4f
        const val SHADED = 0
        const val PLAIN = 1
        const val BLOCK = 2
        val GROUNDS = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)
        val GEOMETRY = GridGeometry(
            rows = 1, cols = COLS, blocks = setOf(BLOCK), circles = emptySet(),
            shadedCircles = setOf(SHADED, BLOCK), numbers = emptyMap(),
        )
    }
}
