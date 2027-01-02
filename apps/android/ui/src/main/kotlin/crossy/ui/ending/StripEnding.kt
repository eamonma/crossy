// A strip of boards as an ending (PROTOCOL.md section 12, "Playing one"). Where everything is at a moment is for :boards
// to say. It is made ready before it plays, away from the main thread: what each square holds back is measured, and what
// never moves is drawn into a picture, so that a frame draws only what does.

package crossy.ui.ending

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.RectF
import crossy.boards.Ink
import crossy.boards.Mark
import crossy.boards.Strip
import crossy.boards.Thing
import crossy.boards.board
import crossy.boards.isMoving
import crossy.boards.length
import crossy.boards.moment
import crossy.ui.GridGround
import crossy.ui.GridModule
import crossy.ui.pictures.BoardReach
import crossy.ui.pictures.BoardSquares
import crossy.ui.pictures.DressedPainter
import crossy.ui.pictures.DressedThing
import crossy.ui.pictures.PictureFile
import crossy.ui.pictures.ReadDrawing
import crossy.ui.pictures.ReadPicture
import crossy.ui.pictures.ShapePainter
import crossy.ui.pictures.SquareCanvas
import crossy.ui.pictures.colors
import crossy.ui.pictures.rect

/** [pictures] are by the id of their thing. One that did not come is not there. */
internal class StripEnding(private val strip: Strip, private val solved: SolvedBoard, pictures: Map<String, Bitmap>) : EndingPiece {
    private val squares = BoardSquares(solved.geometry)
    private val things = strip.things.mapNotNull { thing ->
        val body = when (val body = thing.body) {
            is Thing.Body.Drawn -> DressedThing.Body.Drawn(ReadDrawing(body.drawing))
            is Thing.Body.Picture -> DressedThing.Body.Picture(pictures[thing.id] ?: return@mapNotNull null)
        }
        DressedThing(thing.id, body, thing.on, thing.over)
    }

    @Volatile
    private var scene: StripScene? = null

    override val length = strip.length
    override val reach = BoardReach.of(strip.boards.flatMap { board -> board.things.values.mapNotNull { it.frame } }, squares.bounds)

    /** Its last board has been held already. */
    override fun tail(again: Boolean): Double = if (reach.passes) EndingMotion.BACK_MS else 0.0

    /** What is on the last board, the lowest first, and then what its letters spell. */
    override val words: List<String?>
        get() = strip.board(strip.boards.lastIndex).let { it.alts + it.line }.filterNotNull().ifEmpty { listOf(null) }
    override val leaves = EndingPiece.Leaves.IN_A_WAVE

    override suspend fun ready(ground: GridGround) {
        if (scene?.ground == ground) return
        scene = StripScene(strip, things, squares, solved, reach, ground)
    }

    override fun draw(canvas: Canvas, frame: EndingFrame) {
        scene?.draw(canvas, frame)
    }

    companion object {
        /** Its shapes came with the answer. A maker's own picture on one of its boards is fetched, and stands still. */
        suspend fun open(strip: Strip, on: SolvedBoard, read: ReadPicture): StripEnding {
            val pictures = HashMap<String, Bitmap>()
            for (thing in strip.things) {
                val file = thing.picture?.let { read(it) } ?: continue
                val largest = strip.boards.mapNotNull { it.things[thing.id]?.frame }.maxByOrNull { it.w * it.h } ?: continue
                PictureFile.open(file, largest, on.closest)?.let { pictures[thing.id] = it }
            }
            return StripEnding(strip, on, pictures)
        }
    }
}

/** One strip on one ground, ready to be drawn at any moment of it. */
private class StripScene(
    private val strip: Strip, things: List<DressedThing>, private val squares: BoardSquares, solved: SolvedBoard, private val reach: BoardReach,
    val ground: GridGround,
) {
    private val hold = StripHold(strip, DressedPainter(squares, things), ground)
    private val painter = DressedPainter(squares, things.flatMap { kept(it, solved.closest) })
    private val board = WrittenBoard(
        squares, solved.letters, moving = strip.boards.flatMap { it.gone?.cells.orEmpty() + it.lit?.cells.orEmpty() }.toSet(), ground,
    )

    /** All of it, with what passes the grid. */
    private val whole = RectF(squares.bounds).apply { inset(-maxOf(reach.left, reach.right), -maxOf(reach.top, reach.bottom)) }

    /** From the lowest up: the squares, the things, what the letters need and the dark; the light round letters that
     *  shine; the board's own lines, numbers and letters; and whatever lies over the letters. Past the strip's length it
     *  is its last board, with the time since for what is past the grid. */
    fun draw(canvas: Canvas, frame: EndingFrame) {
        val at = if (frame.isStill) strip.length else frame.ms.coerceAtMost(strip.length)
        val moment = strip.moment(at, squares.grid)
        val past = if (reach.passes && !frame.isStill) pastSeen(frame.ms) else 1.0
        canvas.byItself { painter.under(this, moment, ground, hold.at(at), past) }
        board.light(canvas, moment)
        board.written(canvas, moment)
        if (painter.things.any { it.over == Thing.Over.LETTERS }) canvas.byItself { painter.over(this, moment, ground, past) }
    }

    /** The dark and what is past the grid are only where something is, and that is not the paper under all of it. */
    private inline fun Canvas.byItself(draw: Canvas.() -> Unit) {
        if (!reach.passes) return draw()
        val count = saveLayer(whole, null)
        draw()
        restoreToCount(count)
    }

    /** What is past the grid comes up as the board makes room for it, and is gone before the board is back. */
    private fun pastSeen(ms: Double): Double {
        fun gently(t: Double) = t.coerceIn(0.0, 1.0).let { it * it * (3 - 2 * it) }
        return if (ms > strip.length) 1 - gently((ms - strip.length) / 380) else gently((ms - 260) / 620)
    }

    // MARK: What never moves

    /** The marks a drawing begins with that never move, as a picture, and the rest as they are. Only of a thing that is
     *  on every board as it is on the first. */
    private fun kept(thing: DressedThing, closest: Int): List<DressedThing> {
        val read = (thing.body as? DressedThing.Body.Drawn)?.drawing ?: return listOf(thing)
        val first = strip.board(0).things.find { it.id == thing.id } ?: return listOf(thing)
        val later = strip.boards.drop(1).mapNotNull { it.things[thing.id] }
        val stays = later.all { it.shown == null && it.strength == null && it.colors == null && it.frame == null }
        val marks = read.drawing.marks
        val still = marks.takeWhile(::isStill)
        val frame = first.frame.rect
        val pixels = frame.width() * frame.height() / (GridModule.UNIT * GridModule.UNIT) * closest * closest
        if (!stays || first.strength < 1 || still.isEmpty() || pixels > MOST_PIXELS) return listOf(thing)
        val picture = SquareCanvas(frame, closest).also {
            // Cut to its squares here, once, and not at every frame.
            thing.on?.let { on -> it.canvas.clipPath(squares.path(on)) }
            ShapePainter().paint(it.canvas, read.with(still), 0.0, ground.colors(first.colors), frame)
        }.bitmap
        picture.prepareToDraw()
        val rest = marks.drop(still.size)
        return listOf(thing.copy(body = DressedThing.Body.Picture(picture), on = null)) +
            listOf(thing.copy(body = DressedThing.Body.Drawn(read.with(rest)))).filter { rest.isNotEmpty() }
    }

    private fun isStill(mark: Mark): Boolean = !mark.isMoving && (mark.ink as? Ink.Group)?.marks?.all(::isStill) != false

    private companion object {
        /** No picture larger than this is kept. */
        const val MOST_PIXELS = 6_000_000f
    }
}
