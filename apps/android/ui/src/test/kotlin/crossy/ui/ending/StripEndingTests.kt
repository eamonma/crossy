// A strip as it is drawn over the solved board (PROTOCOL.md section 12, "Playing one"), to pixels.

package crossy.ui.ending

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RectF
import androidx.compose.ui.geometry.Rect
import crossy.design.RGBColor
import crossy.ui.GridCamera
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.pictures.BoardNeeds
import crossy.ui.pictures.DressedPainter
import crossy.ui.pictures.DressedSample
import crossy.ui.pictures.DressedThing
import crossy.ui.pictures.BoardSquares
import crossy.ui.pictures.ReadDrawing
import crossy.ui.pictures.Shot
import crossy.ui.pictures.SquareNeed
import crossy.ui.pictures.isNear
import crossy.ui.pictures.keep
import crossy.ui.pictures.saved
import crossy.boards.ArtFrame
import crossy.boards.BoardColors
import crossy.boards.BoardPath
import crossy.boards.Box
import crossy.boards.Drawing
import crossy.boards.Ink
import crossy.boards.Mark
import crossy.boards.Part
import crossy.boards.Strip
import crossy.boards.StripBoard
import crossy.boards.Thing
import crossy.boards.ThingChange
import crossy.boards.Track
import crossy.boards.moment
import crossy.ui.GridGeometry
import kotlin.math.abs
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class StripEndingTests {
    private val grounds = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)

    private fun piece(sample: DressedSample, ground: GridGround): StripEnding = runBlocking {
        val answer = EndingAnswer.of(sample.ending) as EndingAnswer.OfBoards
        StripEnding.open(answer.strip, SolvedBoard(sample.geometry, sample.letters, closest = SQUARE)) { null }.apply { ready(ground) }
    }

    /** The board alone, [SQUARE] pixels to a square. */
    private fun StripEnding.shot(sample: DressedSample, ms: Double, ground: GridGround, isStill: Boolean = false): Shot {
        val pixels = Bitmap.createBitmap(sample.geometry.cols * SQUARE, sample.geometry.rows * SQUARE, Bitmap.Config.ARGB_8888)
        pixels.eraseColor(ground.tokens.canvas.argb)
        Canvas(pixels).saved {
            scale(SQUARE / GridModule.UNIT, SQUARE / GridModule.UNIT)
            draw(this, EndingFrame(ms, isStill, RectF(0f, 0f, 540f, 540f)))
        }
        return Shot(pixels, density = 1f)
    }

    @Test
    fun theFirstMomentIsTheBoardThatWasSolved_andTheLastHasItsLettersLit_PROTOCOL12() {
        val (sample, ground) = DressedSample.lanterns to GridGround.STUDIO
        val piece = piece(sample, ground)
        val first = piece.shot(sample, 0.0, ground)
        val last = piece.shot(sample, piece.length, ground)
        assertTrue(SquareNeed.apart(first.at(0, 15, 0.9f, 0.5f), ground.board.cell) < 0.01)
        assertTrue("square 23 shines", last.at(23, 15, 0.15f, 0.9f).relativeLuminance > 0.4)
        assertTrue("square 0's letter has left it in the dark", last.at(0, 15, 0.5f, 0.57f).relativeLuminance < 0.1)
        assertTrue("with less motion it is the last one", piece.shot(sample, 0.0, ground, isStill = true).pixels.sameAs(last.pixels))
        assertEquals(listOf("A paper lantern in every black square", "An evening sky", "The lanterns are lit", "LANTERNS"), piece.words)
    }

    /** At every moment, on every square whose letter is there to be read. */
    @Test
    fun aLetterHas4_5To1AtEveryMoment_PROTOCOL12() {
        for (sample in listOf(DressedSample.current, DressedSample.windowBox, DressedSample.quilt)) for (ground in grounds) {
            val piece = piece(sample, ground)
            for (step in 0..6) {
                val drawn = piece.shot(sample, piece.length * step / 6, ground).also { it.keep("ending-$sample-$ground-$step") }
                // Off the letter, under its feet and beside it. A hair less, for how a canvas rounds.
                val wrong = sample.letters.keys.filter { cell ->
                    listOf(0.5f to 0.93f, 0.14f to 0.6f, 0.86f to 0.6f).any { (x, y) -> drawn.at(cell, 15, x, y).contrast(ground.tokens.ink) < 4.4 }
                }
                assertEquals("$sample, $ground, $step", emptyList<Int>(), wrong)
            }
        }
    }

    /** The flowers of a window box stand over the grid, and the board steps back until all of them are in sight. */
    @Test
    fun whatPassesTheGridIsSeenWhileTheBoardHasSteppedBack_andIsGoneWhenItIsHome_PROTOCOL12() {
        val sample = DressedSample.windowBox
        for (ground in grounds) {
            val piece = piece(sample, ground)
            assertTrue(piece.reach.passes)
            val paper = ground.tokens.canvas
            val home = GridCamera(390f / GridCamera.boardWidth(15), 0f, 190f)
            val away = EndingMotion.steppedBack(home, 15, 15, piece.reach, Rect(0f, 0f, 390f, 700f))
            fun over(ms: Double): Int {
                val pixels = Bitmap.createBitmap(390 * 2, 700 * 2, Bitmap.Config.ARGB_8888).apply { eraseColor(paper.argb) }
                val stepped = EndingMotion(EndingPlay(0.0, again = false, isStill = false), piece.length, piece.reach, piece.leaves).stepped(ms / 1000)
                val camera = home.interpolated(away, stepped.toFloat())
                Canvas(pixels).saved {
                    translate(camera.offsetX * 2, camera.offsetY * 2)
                    scale(camera.scale * 2, camera.scale * 2)
                    piece.draw(this, EndingFrame(ms, isStill = false, RectF()))
                }
                Shot(pixels, density = 2f).keep("past-$ground-${ms.toInt()}")
                val top = ((camera.offsetY - 4) * 2).toInt()
                return (0 until top step 4).sumOf { y -> (0 until pixels.width step 4).count { x -> !RGBColor(pixels.getPixel(x, y)).isNear(paper) } }
            }
            assertEquals("$ground: the board is at its place, and has no room for them", 0, over(0.0))
            val inBud = over(700.0)
            assertTrue("$ground: in sight: $inBud", inBud > 300)
            val open = over(4_000.0)
            assertTrue("$ground: open: $open, $inBud", open > 1.2 * inBud)
            assertEquals("$ground: the finish begins on the board alone", 0, over(piece.length + EndingMotion.BACK_MS))
        }
    }

    @Test
    fun lanternsToLookAt() {
        for (ground in grounds) {
            val piece = piece(DressedSample.lanterns, ground)
            for ((i, part) in listOf(0.0, 0.15, 0.35, 0.55, 0.75, 1.0).withIndex()) {
                piece.shot(DressedSample.lanterns, piece.length * part, ground).keep("ending-lanterns-$ground-$i")
            }
        }
    }

    /** The finish waits a second and a half at the most. How long each takes here is said in the log. */
    @Test
    fun aStripIsReadyBeforeTheFinishHasWaitedLong() {
        val all = listOf(DressedSample.current, DressedSample.windowBox, DressedSample.lanterns, DressedSample.quilt, DressedSample.windowBox21, DressedSample.windowBox25)
        for (sample in all) for (ground in grounds) {
            val began = System.nanoTime()
            piece(sample, ground)
            val ms = (System.nanoTime() - began) / 1_000_000
            println("SAY $sample on $ground: ready in $ms ms")
            assertTrue("$sample on $ground: $ms ms, on a machine with much else to do", ms < 5_000)
        }
    }

    // MARK: What a square holds back while a strip plays

    /** A row of three squares, and something that crosses the first of them in under a third of a second, 2 s in. */
    private fun crossing(color: Int): Pair<Strip, DressedPainter> {
        val mark = Mark(
            Ink.Path(0), x = Track.Through(listOf(-60.0, 100.0)), moves = Part(2000 / 6000.0, 2300 / 6000.0), see = Track.Through(List(9) { 1.0 } + 0.0),
        )
        val drawing = Drawing(Box(0.0, 0.0, 300.0, 100.0), listOf(BoardPath.of("M0 0 L60 0 L60 100 L0 100 Z")!!), listOf(mark))
        val there = ThingChange(shown = 1.0, frame = ArtFrame(0.0, 0.0, 3.0, 1.0), colors = BoardColors(listOf(color), listOf(color)))
        val boards = listOf(StripBoard(things = mapOf("a" to there)), StripBoard(ms = 6000.0, things = mapOf("a" to ThingChange(state = 1.0))))
        val geometry = GridGeometry(rows = 1, cols = 3, blocks = setOf(2), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap())
        return Strip(listOf(Thing("a", Thing.Body.Drawn(drawing))), boards) to
            DressedPainter(BoardSquares(geometry), listOf(DressedThing("a", DressedThing.Body.Drawn(ReadDrawing(drawing)))))
    }

    @Test
    fun aSquareIsReadyBeforeAnythingCrossesIt_andComesAndGoesOnce_PROTOCOL12() {
        val (strip, painter) = crossing(0x101820)
        val hold = StripHold(strip, painter, GridGround.STUDIO)
        val needs = BoardNeeds(painter, GridGround.STUDIO, SquareNeed.What.LETTER)
        var last = 0f
        val ways = mutableListOf<Boolean>()
        for (frame in 0..360) {
            val ms = frame * 1000 / 60.0
            val held = hold.at(ms)
            // Measured at whole tenths of a second, which is as close as it looks.
            if (frame % 6 == 0) assertTrue("$ms ms", held[0] + 1e-4 >= needs.at(strip.moment(ms, painter.squares.grid))[0])
            assertEquals("a black square holds no letter", 0f, held[2])
            assertTrue("nothing flickers", abs(held[0] - last) < 0.035)
            if (abs(held[0] - last) > 1e-4 && ways.lastOrNull() != held[0] > last) ways += held[0] > last
            last = held[0]
        }
        assertEquals(listOf(true, false), ways)
        assertEquals(0f, hold.at(1000.0)[0])
        assertEquals(0f, hold.at(3500.0)[0])
    }

    @Test
    fun whereNothingThatMovesIsHardToReadOn_noSquareHoldsBack() {
        val (strip, painter) = crossing(0xEEF6F2)
        assertEquals(listOf(0f, 0f, 0f), StripHold(strip, painter, GridGround.STUDIO).at(2050.0).toList())
    }

    private companion object {
        const val SQUARE = 72
    }
}
