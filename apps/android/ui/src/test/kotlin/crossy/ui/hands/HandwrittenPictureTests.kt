// A handwritten letter where a puzzle is dressed (D54; PROTOCOL.md section 12): over a maker's picture it stands on a rim
// of the square's colour as a printed one does, and the rim is the hand's own outline; and an ending is written with it,
// where it rests and where a strip does something to it.

package crossy.ui.hands

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import crossy.boards.ArtFrame
import crossy.boards.ArtLayer
import crossy.boards.BoardMoment
import crossy.boards.SquareAt
import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.ui.CrossyGrid
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.ending.SolvedBoard
import crossy.ui.ending.WrittenBoard
import crossy.ui.pictures.BoardSquares
import crossy.ui.pictures.LetterRims
import crossy.ui.pictures.NIGHT
import crossy.ui.pictures.Shots
import crossy.ui.pictures.artOf
import crossy.ui.pictures.flat
import crossy.ui.pictures.isNear
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
class HandwrittenPictureTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val grounds = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)

    @Test
    fun overAPictureAHandStandsOnARimOfItsOwnShape() {
        for (ground in grounds) {
            val bees = ground.rosterColor(IdentityRoster.orange)
            val layer = ArtLayer.Picture("a".repeat(64), alt = null, frame = ArtFrame(-1.0, -1.0, 4.0, 4.0))
            val art = artOf(GEOMETRY, listOf(layer), ground) { flat(NIGHT) }
            val drawn = Shots(compose, width = 72, density = SCALE).of {
                CrossyGrid(
                    geometry = GEOMETRY, values = mapOf(0 to "W"), selection = null, activeWord = emptySet(), presence = emptyMap(), ground = ground,
                    cursorTint = bees, hands = mapOf(0 to cross(bees)), art = art, modifier = Modifier.fillMaxSize(),
                )
            }
            fun at(x: Float, y: Float) = drawn.at(0, 2, x / GridModule.UNIT, y / GridModule.UNIT)
            assertTrue("the line, in their colour", at(10f, 18f).isNear(bees.mixed(ground.tokens.ink, HandPaint.INK)))
            for (y in listOf(15.2f, 20.8f)) assertTrue("the rim beside the line", at(10f, y).isNear(ground.board.cell))
            // Where a printed W would have its own.
            for (x in listOf(8f, 28f)) assertFalse("nothing between the lines", at(x, 11f).isNear(ground.board.cell))
        }
    }

    /** A drawing holds back what ink needs. */
    @Test
    fun overADrawingOnlyAHandThatIsFainterThanInkHasARim() {
        val ground = GridGround.STUDIO
        val hands = mapOf(0 to cross(null), 1 to cross(ground.rosterColor(IdentityRoster.orange)), 2 to cross(null), 3 to cross(null))
        val rows = LetterRims(GEOMETRY).paths(mapOf(0 to "A", 1 to "B", 2 to "C", 3 to "D"), pencil = setOf(2), hands, ground, faintAlone = true)
        val bounds = rows.map { row -> android.graphics.RectF().also { row.computeBounds(it, true) } }
        assertEquals("their square alone, and not yours beside it", GridModule.UNIT * 1.5f, bounds[0].centerX(), 0.1f)
        assertEquals("a guess alone", GridModule.UNIT * 0.5f, bounds[1].centerX(), 0.1f)
    }

    @Test
    fun anEndingIsWrittenWithTheHands_restingOrNot() {
        for (ground in grounds) {
            val solved = SolvedBoard(GEOMETRY, mapOf(0 to "W", 1 to "W", 2 to "W"), closest = 40, hands = mapOf(0 to cross(null), 1 to cross(null)))
            val board = WrittenBoard(BoardSquares(GEOMETRY), solved, moving = setOf(1), ground)
            fun written(lit: List<SquareAt>): Bitmap = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888).also { pixels ->
                val canvas = Canvas(pixels)
                canvas.scale(SCALE, SCALE)
                board.written(canvas, BoardMoment(k = 0, things = emptyList(), dark = 0.0, gone = emptyList(), lit = lit))
            }
            fun Bitmap.holdsLine(cell: Int, y: Float, ink: RGBColor) =
                listOf(7f, 12f, 25f, 29f).all { x -> RGBColor(getPixel(((cell % 2 * GridModule.UNIT + x) * SCALE).toInt(), ((cell / 2 * GridModule.UNIT + y) * SCALE).toInt())).isNear(ink) }
            val still = written(lit = emptyList())
            for (cell in 0..1) assertTrue("$cell", still.holdsLine(cell, 18f, ground.tokens.ink))
            assertFalse("in print", still.holdsLine(2, 18f, ground.tokens.ink))
            // One that shines stands in the middle of its square, in the lamp's own ink.
            assertTrue(written(lit = listOf(SquareAt(1, 1.0))).holdsLine(1, 15.5f, RGBColor(0x2A1C04)))
        }
    }

    private companion object {
        const val SCALE = 4f
        const val SIDE = 2 * 36 * 4
        val GEOMETRY = GridGeometry(rows = 2, cols = 2, blocks = emptySet(), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap())
    }
}
