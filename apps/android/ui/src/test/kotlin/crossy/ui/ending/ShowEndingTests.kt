// A show as it is drawn over the solved board (PROTOCOL.md section 12, "Playing one"), to pixels. The twin of iOS
// ShowBoardTests.

package crossy.ui.ending

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RectF
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.unit.dp
import crossy.design.RGBColor
import crossy.stage.StageFace
import crossy.ui.CrossyGrid
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.hands.cross
import crossy.ui.pictures.Shot
import crossy.ui.pictures.Shots
import crossy.ui.pictures.WrittenOutlines
import crossy.ui.pictures.saved
import crossy.ui.toColor
import kotlin.math.abs
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h860dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ShowEndingTests {
    @get:Rule val compose = createEmptyComposeRule()
    private val grounds = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)
    private val board = solvedBoard(listOf("CAT", "O#A", "WEB"))

    /** The board in the middle of [AIR] on every side, where a dp is a module unit. */
    private fun shot(events: String, ms: Double, props: String = "[]", on: SolvedBoard = board, ground: GridGround = GridGround.STUDIO, isStill: Boolean = false): Shot {
        val piece = ShowEnding(show(events, props), on, readFace)
        runBlocking { piece.ready(ground) }
        val pixels = Bitmap.createBitmap((SIDE * SCALE).toInt(), (SIDE * SCALE).toInt(), Bitmap.Config.ARGB_8888)
        pixels.eraseColor(ground.tokens.canvas.argb)
        Canvas(pixels).saved {
            scale(SCALE, SCALE)
            translate(AIR, AIR)
            piece.draw(this, EndingFrame(ms, isStill, RectF(-AIR, -AIR, SIDE - AIR, SIDE - AIR)))
        }
        return Shot(pixels, SCALE)
    }

    /** In squares from the grid's corner. */
    private fun Shot.on(x: Float, y: Float): RGBColor = at(AIR + x * GridModule.UNIT, AIR + y * GridModule.UNIT)

    /** How unlike two are at every unit of them: 0 for the same colour and 1 for black and white. */
    private fun apart(one: Shot, other: Shot): List<Double> =
        (0 until SIDE.toInt()).flatMap { x -> (0 until SIDE.toInt()).map { y -> apart(one.at(x + 0.5f, y + 0.5f), other.at(x + 0.5f, y + 0.5f)) } }

    private fun apart(one: RGBColor, other: RGBColor): Double = maxOf(abs(one.red - other.red), abs(one.green - other.green), abs(one.blue - other.blue)) / 255.0
    private fun assertColor(wanted: RGBColor, actual: RGBColor) = assertTrue("$actual, not $wanted", apart(wanted, actual) < 0.02)

    @Test
    fun theSquaresItDrawsAreTheBoardsOwn_soNothingJumps_PROTOCOL12() {
        // The second has black squares that touch, and some at its edge.
        for (ground in grounds) for (on in listOf(board, solvedBoard(listOf("CAT", "##A", "WE#")))) {
            // Every letter and every black square is drawn again, a hair from its own size.
            val events = """{"at":1,"for":0,"who":["letters","squares"],"size":1.001}"""
            val apart = apart(shot(events, 0.0, on = on, ground = ground), shot(events, 2000.0, on = on, ground = ground))
            assertTrue("$ground: ${apart.max()}", apart.average() < 0.01 && apart.count { it > 0.12 } < apart.size / 100)
        }
    }

    /** The board that people solved on, and the show's first moment over it. */
    @Test
    fun itsFirstMomentIsTheRoomsOwnBoard_PROTOCOL12() {
        val geometry = GridGeometry(rows = 3, cols = 3, blocks = setOf(4), circles = setOf(2), shadedCircles = setOf(6), numbers = mapOf(0 to 1, 1 to 12, 3 to 13))
        val letters = mapOf(0 to "C", 1 to "A", 2 to "T", 3 to "O", 5 to "HEART", 6 to "W", 7 to "STAR", 8 to "B")
        for (ground in grounds) {
            val own = Shots(compose, width = SIDE.toInt(), density = SCALE).of {
                CrossyGrid(
                    geometry, letters, selection = null, activeWord = emptySet(), presence = emptyMap(), ground = ground, cursorTint = RGBColor(0),
                    modifier = Modifier.fillMaxSize().background(ground.tokens.canvas.toColor()).padding(AIR.dp),
                )
            }
            val first = shot("", 0.0, on = SolvedBoard(geometry, letters, closest = 108), ground = ground)
            val apart = apart(own, first)
            // A letter is an outline here and type there, which stands on whole points, so its edges may differ: by as
            // much as iOS ShowBoardTests lets them.
            assertTrue("$ground: ${apart.average()}", apart.average() < 0.02)
            assertTrue("$ground: ${apart.count { it > 0.15 }} of ${apart.size}", apart.count { it > 0.15 } < 0.035 * apart.size)
            // The frame inside and out, a line, paper, the black square, the shade and the ring.
            for ((x, y) in listOf(50f to 0.5f, 50f to -0.5f, 36f to 20f, 40f to 33f, 54f to 54f, 18f to 76f, 107f to 18f, 90f to 1.5f)) {
                assertColor(own.at(AIR + x, AIR + y), first.at(AIR + x, AIR + y))
            }
        }
    }

    /** As it was written, where it was written, until it is cut out of a magazine. */
    @Test
    fun aHandIsTheBoardsOwn_movesAsItIs_andIsInPrintOnceItIsCutOut_D54() {
        val written = SolvedBoard(board.geometry, board.letters, board.closest, hands = mapOf(0 to cross(null)))
        for (ground in grounds) {
            val ink = ground.tokens.ink
            val own = Shots(compose, width = SIDE.toInt(), density = SCALE).of {
                CrossyGrid(
                    board.geometry, board.letters, selection = null, activeWord = emptySet(), presence = emptyMap(), ground = ground, cursorTint = RGBColor(0),
                    hands = written.hands, modifier = Modifier.fillMaxSize().background(ground.tokens.canvas.toColor()).padding(AIR.dp),
                )
            }
            val first = shot("", 0.0, on = written, ground = ground)
            for ((x, y) in listOf(0.15f to 0.5f, 0.5f to 0.25f, 0.5f to 0.5f, 0.84f to 0.5f, 0.5f to 0.78f)) {
                assertColor(ink, own.on(x, y))
                assertColor(ink, first.on(x, y))
            }
            // Its long arm is upright now.
            val turned = shot("""{"at":1,"for":0.2,"who":["letter 0 0"],"turn":90}""", 2000.0, on = written, ground = ground)
            assertColor(ink, turned.on(0.5f, 0.17f))
            assertColor(ground.board.cell, first.on(0.5f, 0.17f))
            val cut = """{"at":1,"for":0.2,"who":["letter 0 0"],"paper":1}"""
            assertTrue(shot(cut, 2000.0, on = written, ground = ground).pixels.sameAs(shot(cut, 2000.0, ground = ground).pixels))
        }
    }

    @Test
    fun aBlackSquareOpensItsEyes() {
        val now = shot("""{"at":1,"for":0.2,"who":["square 1 1"],"eyes":1,"look":[2,1]}""", 2000.0)
        assertColor(RGBColor(0xF1EDE2), now.on(1.16f, 1.45f))
        assertColor(RGBColor(0x141317), now.on(1.38f, 1.45f))
    }

    @Test
    fun theDarkLiesOnTheBoardAlone_andATorchShinesThroughIt() {
        val now = shot("""{"at":1,"for":0.2,"dark":1,"torch":[2,2,1]}""", 3000.0)
        val cell = GridGround.STUDIO.board.cell
        assertColor(cell.mixed(RGBColor(0x0B0D1A), 0.84), now.on(0.15f, 0.6f))
        assertColor(cell, now.on(2.15f, 2.15f))
        assertColor(GridGround.STUDIO.tokens.canvas, now.on(-0.3f, 0.5f))
    }

    @Test
    fun whatPassesTheGridIsSeenWhereThereIsRoom_PROTOCOL12() {
        val red = """[{"id":"a","at":[-1,0],"shapes":[{"path":"M0 0 L1 0 L1 1 L0 1 Z","color":"#ff0000"}]}]"""
        assertColor(RGBColor(0xFF0000), shot("""{"at":1,"for":0.2,"who":["a"],"see":1}""", 2000.0, props = red).on(-0.3f, 0.5f))
    }

    @Test
    fun theBoardTurnsAboutItsMiddle() {
        val now = shot("""{"at":1,"for":0.2,"who":["board"],"turn":90},{"at":1,"for":0,"who":["cell 0 0"],"color":"#22aa44"}""", 2000.0)
        assertColor(RGBColor(0x22AA44), now.on(2.9f, 0.5f))
        assertColor(GridGround.STUDIO.board.block, now.on(1.5f, 1.5f))
    }

    /** The one that the show names, which is the last before it goes home where it names none. */
    @Test
    fun withLessMotionItIsTheOneMomentThatStandsForIt_PROTOCOL12() {
        val events = """{"at":1,"for":0.2,"who":["letter 0 0"],"to":[1,1],"paper":1}"""
        assertTrue(shot(events, 0.0, isStill = true).pixels.sameAs(shot(events, 5000.0).pixels))
    }

    /** Every letter of a rebus is there, on two lines and inside the scrap. */
    @Test
    fun aRebusIsCutOutWhole() {
        fun size(value: String, face: StageFace) = RectF().also { WrittenOutlines.letter(value, readFace(face)).computeBounds(it, true) }
        for (face in StageFace.entries) {
            val one = size("H", face)
            val all = size("HEART", face)
            assertTrue("$face: $one, $all", all.width() > one.width() && all.width() < 0.92 * GridModule.UNIT && all.height() > 0)
            assertEquals("$face stands in the middle", GridModule.UNIT / 2, all.centerX(), 1.5f)
        }
    }

    @Test
    fun anAnswerWithAShowIsOne_andWhatCannotBeReadIsNone_PROTOCOL12() {
        fun answer(text: String) = EndingAnswer.of(Json.parseToJsonElement(text))
        assertEquals(EndingAnswer.OfAShow(show("")), answer("""{"art":[],"show":{"props":[],"events":[],"home":5}}"""))
        assertEquals(EndingAnswer.None, answer("""{"art":[],"show":7}"""))
    }

    @Test
    fun itTakesAsLongAsItSays_andSaysThatItIsAShow() {
        EnglishCopy.install()
        val piece = ShowEnding(show(""), board, readFace)
        assertEquals(5900.0, piece.length, 0.0)
        assertEquals(0.0, piece.tail(again = true), 0.0)
        assertEquals(listOf(Copy.solve.ending.show), piece.words)
        assertEquals(EndingPiece.Leaves.IN_A_WAVE_IF_WHOLE, piece.leaves)
    }

    private companion object {
        const val SCALE = 3f
        const val AIR = 18f
        const val SIDE = 3 * GridModule.UNIT + 2 * AIR
    }
}
