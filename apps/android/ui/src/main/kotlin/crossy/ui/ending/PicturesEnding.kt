// A maker's pictures that the solved board turns into, played once by the ending's clock (PROTOCOL.md section 12, "Showing
// an ending"): the board that was solved, the pictures under its letters, and those over them. These files say to repeat
// for ever, and an ending stops on its last frame.

package crossy.ui.ending

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import crossy.boards.ArtLayer
import crossy.boards.BoardMoment
import crossy.boards.BoardReading
import crossy.boards.SquaresKept
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.PastSeen
import crossy.ui.pictures.BoardArt
import crossy.ui.pictures.BoardReach
import crossy.ui.pictures.BoardSquares
import crossy.ui.pictures.DressedBoard
import crossy.ui.pictures.PictureVeil
import crossy.ui.pictures.ReadPicture
import crossy.ui.pictures.alpha
import crossy.ui.pictures.rect
import crossy.ui.pictures.solid
import kotlin.math.ceil
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** [over]: it lies over the letters. */
internal data class EndingPicture(val layer: ArtLayer.Picture, val over: Boolean) {
    companion object {
        /** One that cannot be read takes no other with it. */
        fun of(sent: JsonElement): EndingPicture? {
            val layer = BoardReading.layers(JsonArray(listOf(sent))).firstOrNull() as? ArtLayer.Picture ?: return null
            return EndingPicture(layer, over = (sent as? JsonObject)?.get("over") == JsonPrimitive(true))
        }
    }
}

/** [films] are those that came, each with its picture. */
internal class PicturesEnding(films: List<Pair<EndingPicture, Film>>, private val solved: SolvedBoard) : EndingPiece {
    private val squares = BoardSquares(solved.geometry)
    private val pictures = films.map { (picture, film) -> PlayedPicture(picture, film, solved.closest, squares) }

    /** What is under and over the pictures, on one ground. */
    private class Around(val ground: GridGround, val art: BoardArt?, val board: WrittenBoard)

    @Volatile
    private var around: Around? = null
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)

    override val length = pictures.maxOf { it.length }

    /** The last frame of one asked for again is all there is to go back to, so it is held longer. */
    override fun tail(again: Boolean): Double = if (again) PuzzleEnding.STILL else TAIL
    override val words get() = pictures.map { it.picture.layer.alt }
    override val reach = BoardReach.of(pictures.map { it.picture.layer.frame }, squares.bounds)
    override val leaves = EndingPiece.Leaves.FADING

    override suspend fun ready(ground: GridGround) {
        surround(ground)
        pictures.forEach { it.rewind(ground) }
    }

    override suspend fun readyStill(ground: GridGround) {
        surround(ground)
        pictures.forEach { it.toLast(ground) }
    }

    private fun surround(ground: GridGround) {
        val was = around?.takeIf { it.ground == ground }
        // The room lets go of what was on the board once it is finished.
        around = Around(ground, solved.art(ground) ?: was?.art, was?.board ?: WrittenBoard(squares, solved.letters, moving = emptySet(), ground))
    }

    override fun draw(canvas: Canvas, frame: EndingFrame) {
        val around = around ?: return
        val paper = around.ground.board
        if (around.art == null) {
            canvas.drawPath(squares.path(SquaresKept.BLACK), fill.apply { color = paper.block.solid() })
            canvas.drawPath(squares.path(SquaresKept.OPEN), fill.apply { color = paper.cell.solid() })
        } else {
            around.art.lay(canvas, scale = solved.closest / GridModule.UNIT, PastSeen(), drawnIn = 0f)
        }
        val (over, under) = pictures.partition { it.picture.over }
        under.forEach { lay(canvas, it, frame) }
        val veil = under.maxOfOrNull { it.veil(frame, around.ground) } ?: 0.0
        if (veil > 0) canvas.drawPath(squares.path(SquaresKept.OPEN), fill.apply { color = paper.cell.solid(veil) })
        around.board.rims(canvas)
        around.board.written(canvas, PLAIN)
        over.forEach { lay(canvas, it, frame) }
    }

    private fun lay(canvas: Canvas, picture: PlayedPicture, frame: EndingFrame) {
        val rect = picture.picture.layer.frame.rect
        picture.at(frame) { image, see -> canvas.drawBitmap(image, null, rect, paint.apply { alpha = alpha(see) }) }
    }

    companion object {
        /** The last frame is seen before the finish comes over it. */
        private const val TAIL = 600.0
        private val PLAIN = BoardMoment(k = 0, things = emptyList(), dark = 0.0, gone = emptyList(), lit = emptyList())

        suspend fun open(pictures: List<EndingPicture>, on: SolvedBoard, read: ReadPicture): PicturesEnding? {
            val films = pictures.mapNotNull { picture -> read(picture.layer.hash)?.let(Film::of)?.let { picture to it } }
            return if (films.isEmpty()) null else PicturesEnding(films, on)
        }
    }
}

private class PlayedPicture(val picture: EndingPicture, private val film: Film, closest: Int, private val squares: BoardSquares) {
    private val points = ceil(maxOf(picture.layer.frame.w, picture.layer.frame.h) * closest).toInt()
    private val isCut = film.length > CUT
    val length: Double = if (isCut) CUT + CUT_FADE else film.length.toDouble()

    /** For the next play. One that is on goes on with its own. */
    @Volatile
    private var fresh: Run? = null
    private var playing: Run? = null
    private var playedTo = 0.0

    @Volatile
    private var last: Last? = null

    fun rewind(ground: GridGround) {
        if (isCut) toLast(ground)
        fresh = Run(ground).apply { reel.open() }
    }

    fun toLast(ground: GridGround) {
        if (last?.measured?.ground == ground) return
        val image = last?.image ?: PictureReel(film, points).run() ?: return
        last = Last(image, Measured(ground).apply { take(image) })
    }

    /** What is laid, and how solid each is: one frame, or the last over the one it was cut at. */
    fun at(frame: EndingFrame, lay: (Bitmap, Double) -> Unit) {
        val last = last
        if (frame.isStill) {
            last?.let { lay(it.image, 1.0) }
            return
        }
        val mix = if (isCut && last != null) ((frame.ms - CUT) / CUT_FADE).coerceIn(0.0, 1.0) else 0.0
        if (mix < 1) runAt(frame.ms)?.reel?.at(if (isCut) minOf(frame.ms, CUT) else frame.ms)?.let { lay(it, 1.0) }
        if (mix > 0) last?.let { lay(it.image, mix) }
    }

    /** How much of the open squares' own colour the letters need over what is laid. */
    fun veil(frame: EndingFrame, ground: GridGround): Double {
        if (picture.over) return 0.0
        val measured = if (frame.isStill) listOf(last?.measured) else listOf(runAt(frame.ms)?.measured, last?.measured?.takeIf { isCut && frame.ms > CUT })
        // For a ground it was not measured on, enough over any picture.
        return measured.filterNotNull().maxOfOrNull { if (it.ground == ground) it.veil else PictureVeil.FULL } ?: 0.0
    }

    /** A play begins where the one before had gone past. */
    private fun runAt(ms: Double): Run? {
        if (playing == null || ms < playedTo) {
            playing = fresh ?: playing
            fresh = null
        }
        playedTo = ms
        return playing
    }

    private class Last(val image: Bitmap, val measured: Measured)

    /** A frame is measured before it is laid, a few times a second, and the last. */
    private inner class Run(ground: GridGround) {
        val measured = Measured(ground)
        private var measuredAt = Double.NEGATIVE_INFINITY
        private var end = 0.0
        val reel = PictureReel(film, points) { i, image ->
            end += film.frames[i].ms
            if (i == film.frames.lastIndex || end - measuredAt >= MEASURED_EVERY) {
                measuredAt = end
                measured.take(image)
            }
        }
    }

    /** What the letters need on one ground. While a picture moves it only ever grows, so that it never flickers. */
    private inner class Measured(val ground: GridGround) {
        @Volatile
        var veil = 0.0
            private set

        fun take(image: Bitmap) {
            if (!picture.over) veil = maxOf(veil, DressedBoard(squares, listOf(picture.layer), mapOf(0 to image)).veil(ground))
        }
    }

    private companion object {
        /** The longest a round is played, in ms. It is cut there, by a fade into its last frame. */
        const val CUT = 15_000.0
        const val CUT_FADE = 600.0
        const val MEASURED_EVERY = 250.0
    }
}
