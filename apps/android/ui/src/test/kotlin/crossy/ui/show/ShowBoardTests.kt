package crossy.ui.show

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.RGBColor
import crossy.stage.StageFace
import crossy.ui.CrossyGrid
import crossy.ui.GridCamera
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.faceOutline
import crossy.ui.toColor
import kotlin.math.abs
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** A show as it is drawn over the solved board, read back as pixels (PROTOCOL.md section 12, "Playing one"). The twin of
 *  iOS ShowBoardTests. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ShowBoardTests {
    @get:Rule val compose = createEmptyComposeRule()
    private val context = ApplicationProvider.getApplicationContext<android.app.Application>()
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val rows = listOf("CAT", "O#A", "WEB")
    private val grounds = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)

    @Before
    fun setUp() {
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    @Test
    fun theSquaresItDrawsAreTheBoardsOwn_soNothingJumps() {
        // The second has black squares that touch, and some at its edge.
        for (ground in grounds) for (rows in listOf(rows, listOf("CAT", "##A", "WE#"))) {
            // Every letter and its square is drawn, a hair from its own size, and the black squares with them.
            val staged = stagedShow(
                rows, """{"at":1,"for":0,"who":["letters","squares"],"size":1.001}""",
            )
            val rest = draw(staged, ms = 0.0, ground)
            val drawn = draw(staged, ms = 2000.0, ground)
            assertEquals(9, staged.momentAt(2000.0, isDay = true).floor.size)
            val apart = rest.everyUnit().map { (x, y) -> apart(rest.at(x, y), drawn.at(x, y)) }
            assertTrue("$ground: ${apart.max()}", apart.average() < 0.01 && apart.count { it > 0.12 } < apart.size / 100)
        }
    }

    /** The board that people solved on, and the show's first moment over it. */
    @Test
    fun itsFirstMomentIsTheRoomsOwnBoard() {
        val staged = StagedShow(
            stagedShow(rows, "").show, letters = mapOf(0 to "C", 1 to "A", 2 to "T", 3 to "O", 5 to "HEART", 6 to "W", 7 to "STAR", 8 to "B"),
            geometry = GridGeometry(rows = 3, cols = 3, blocks = setOf(4), circles = setOf(2), shadedCircles = setOf(6), numbers = mapOf(0 to 1, 1 to 12, 3 to 13)),
        )
        for (ground in grounds) {
            val own = draw(ground) {
                CrossyGrid(staged.geometry, values = staged.letters, selection = null, activeWord = emptySet(), presence = emptyMap(), ground = ground, cursorTint = RGBColor(0), modifier = it.padding(AIR.dp))
            }
            val first = draw(staged, ms = 0.0, ground)
            val apart = own.everyUnit().map { (x, y) -> apart(own.at(x, y), first.at(x, y)) }
            // A letter is an outline here and type there, which stands on whole points, so its edges may differ: by as
            // much as iOS ShowBoardTests lets them.
            assertTrue("$ground: ${apart.average()}", apart.average() < 0.02)
            assertTrue("$ground: ${apart.count { it > 0.15 }} of ${apart.size}", apart.count { it > 0.15 } < 0.035 * apart.size)
            // The frame inside and out, a line, paper, the black square, the shade and the ring.
            for ((x, y) in listOf(50f to 0.5f, 50f to -0.5f, 36f to 20f, 40f to 33f, 54f to 54f, 18f to 76f, 107f to 18f, 90f to 1.5f)) {
                assertColor(own.at(x, y), first.at(x, y))
            }
        }
    }

    @Test
    fun aBlackSquareOpensItsEyes() {
        val now = draw(stagedShow(rows, """{"at":1,"for":0.2,"who":["square 1 1"],"eyes":1,"look":[2,1]}"""), ms = 2000.0)
        assertColor(RGBColor(0xF1EDE2), now.at(1.16f * UNIT, 1.45f * UNIT))
        assertColor(RGBColor(0x141317), now.at(1.38f * UNIT, 1.45f * UNIT))
    }

    @Test
    fun theDarkLiesOnTheBoardAlone_andATorchShinesThroughIt() {
        val now = draw(stagedShow(rows, """{"at":1,"for":0.2,"dark":1,"torch":[2,2,1]}"""), ms = 3000.0)
        val canvas = GridGround.STUDIO.tokens.canvas
        val cell = GridGround.STUDIO.board.cell
        assertColor(cell.mixed(RGBColor(0x0B0D1A), 0.84), now.at(0.15f * UNIT, 0.6f * UNIT))
        assertColor(cell, now.at(2.15f * UNIT, 2.15f * UNIT))
        assertColor(canvas, now.at(-0.3f * UNIT, 0.5f * UNIT))
    }

    @Test
    fun whatPassesTheGridIsSeenWhereThereIsRoom() {
        val red = """[{"id":"a","at":[-1,0],"shapes":[{"path":"M0 0 L1 0 L1 1 L0 1 Z","color":"#ff0000"}]}]"""
        val now = draw(stagedShow(rows, """{"at":1,"for":0.2,"who":["a"],"see":1}""", props = red), ms = 2000.0)
        assertColor(RGBColor(0xFF0000), now.at(-0.3f * UNIT, 0.5f * UNIT))
    }

    @Test
    fun theBoardTurnsAboutItsMiddle() {
        val now = draw(stagedShow(rows, """{"at":1,"for":0.2,"who":["board"],"turn":90},{"at":1,"for":0,"who":["cell 0 0"],"color":"#22aa44"}"""), ms = 2000.0)
        assertColor(RGBColor(0x22AA44), now.at(2.9f * UNIT, 0.5f * UNIT))
        assertColor(GridGround.STUDIO.board.block, now.at(1.5f * UNIT, 1.5f * UNIT))
    }

    /** Every letter of a rebus is there, on two lines and inside the scrap. */
    @Test
    fun aRebusIsCutOutWhole() {
        val type = ShowPen.type().apply { textAlign = Paint.Align.CENTER }
        fun size(value: String, face: StageFace) = RectF().also { box ->
            faceOutline(value, type.apply { typeface = ShowFaces(context.assets)[face] }).computeBounds(box, true)
        }
        for (face in StageFace.entries) {
            val one = size("H", face)
            val all = size("HEART", face)
            assertTrue("$face: $one, $all", all.width() > one.width() && all.width() < 0.92 * UNIT && all.height() > 0)
            assertEquals("$face stands about its middle", 0f, all.centerX(), 1.5f)
        }
    }

    private class Drawn(private val pixels: Bitmap) {
        /** In module units from the board's corner. */
        fun at(x: Float, y: Float): RGBColor = RGBColor(pixels.getPixel(((x + AIR) * SCALE).toInt(), ((y + AIR) * SCALE).toInt()) and 0xFFFFFF)

        fun everyUnit(): List<Pair<Float, Float>> = (-1 until 110).flatMap { x -> (-1 until 110).map { x + 0.5f to it + 0.5f } }
    }

    /** At its place, as the screen draws it, with air round it. */
    private fun draw(staged: StagedShow, ms: Double, ground: GridGround = GridGround.STUDIO): Drawn =
        draw(ground) { ShowBoard(staged, ground, GridCamera(scale = 1f, offsetX = AIR, offsetY = AIR), it) { ms } }

    private fun draw(ground: GridGround, content: @Composable (Modifier) -> Unit): Drawn {
        scenario?.close()
        val side = 3 * UNIT + 2 * AIR
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity {
            it.setContent {
                CompositionLocalProvider(LocalDensity provides Density(SCALE)) { content(Modifier.size(side.dp).background(ground.tokens.canvas.toColor())) }
            }
        }
        compose.waitForIdle()
        val pixels = Bitmap.createBitmap((side * SCALE).toInt(), (side * SCALE).toInt(), Bitmap.Config.ARGB_8888)
        scenario!!.onActivity { it.findViewById<ViewGroup>(android.R.id.content).getChildAt(0).draw(Canvas(pixels)) }
        return Drawn(pixels)
    }

    /** 0 for the same color and 1 for black and white. */
    private fun apart(one: RGBColor, other: RGBColor): Double =
        maxOf(abs(one.red - other.red), abs(one.green - other.green), abs(one.blue - other.blue)) / 255.0

    private fun assertColor(wanted: RGBColor, actual: RGBColor) = assertTrue("$actual, not $wanted", apart(wanted, actual) < 0.02)

    private companion object {
        const val UNIT = GridModule.UNIT
        const val SCALE = 3f

        /** In module units, and a dp is one here. */
        const val AIR = 18f
    }
}
