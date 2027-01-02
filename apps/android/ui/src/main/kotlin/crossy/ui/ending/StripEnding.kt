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
import crossy.boards.ThingAt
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
    private val painter: DressedPainter
    private val board = WrittenBoard(
        squares, solved.letters, moving = strip.boards.flatMap { it.gone?.cells.orEmpty() + it.lit?.cells.orEmpty() }.toSet(), ground, solved.closest,
    )

    init {
        val paper = mutableListOf<DressedThing>()
        val rest = mutableListOf<DressedThing>()
        for (thing in things) {
            // What never moves, and is right on the bare squares, is one picture with them.
            val (under, moving, over) = parted(thing)
            if (under != null) {
                val isLowest = under.over == null && rest.none { it.over == null } && !reachOf(under).passes
                if (isLowest) paper += under else rest += pictured(under, solved.closest)
            }
            if (moving != null) rest += moving
            if (over != null) rest += pictured(over, solved.closest)
        }
        val squared = SquareCanvas(squares.bounds, solved.closest)
        DressedPainter(squares, paper).bare(squared.canvas, strip.moment(0.0, squares.grid), ground)
        squared.bitmap.prepareToDraw()
        painter = DressedPainter(squares, rest, squared.bitmap)
    }

    /** All of it, with what passes the grid. */
    private val whole = RectF(squares.bounds).apply { inset(-maxOf(reach.left, reach.right), -maxOf(reach.top, reach.bottom)) }

    /** From the lowest up: the squares, the things, what the letters need and the dark; the light round letters that
     *  shine; the board's own lines, numbers and letters; and whatever lies over the letters. Past the strip's length it
     *  is its last board, with the time since for what is past the grid. */
    fun draw(canvas: Canvas, frame: EndingFrame) {
        val at = if (frame.isStill) strip.length else frame.ms.coerceAtMost(strip.length)
        val moment = strip.moment(at, squares.grid)
        val past = if (reach.passes && !frame.isStill) pastSeen(frame.ms) else 1.0
        // The dark and a fainter flower are only where something is, and that is not the paper under all of it.
        val isApart = reach.passes && (moment.dark > 0 || past < 1)
        canvas.asOneIf(isApart) { painter.under(this, moment, ground, hold.at(at), past) }
        board.light(canvas, moment)
        board.written(canvas, moment)
        if (painter.things.any { it.over == Thing.Over.LETTERS }) canvas.asOneIf(isApart) { painter.over(this, moment, ground, past) }
    }

    private inline fun Canvas.asOneIf(isApart: Boolean, draw: Canvas.() -> Unit) {
        if (!isApart) return draw()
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

    /** The marks a drawing begins with that never move, those between, and the ones it ends with that never move. Only of
     *  a thing that is on every board as it is on the first. */
    private fun parted(thing: DressedThing): Triple<DressedThing?, DressedThing?, DressedThing?> {
        val whole = Triple(null, thing, null)
        val read = (thing.body as? DressedThing.Body.Drawn)?.drawing ?: return whole
        val first = firstOf(thing) ?: return whole
        val later = strip.boards.drop(1).mapNotNull { it.things[thing.id] }
        val stays = later.all { it.shown == null && it.strength == null && it.colors == null && it.frame == null }
        if (first.strength < 1 || !stays) return whole
        val marks = read.drawing.marks
        val under = marks.takeWhile(::isStill)
        val over = marks.drop(under.size).takeLastWhile(::isStill)
        fun with(some: List<Mark>) = if (some.isEmpty()) null else thing.copy(body = DressedThing.Body.Drawn(read.with(some)))
        return Triple(with(under), with(marks.subList(under.size, marks.size - over.size)), with(over))
    }

    private fun firstOf(thing: DressedThing): ThingAt? = strip.board(0).things.find { it.id == thing.id }
    private fun reachOf(thing: DressedThing): BoardReach = BoardReach.of(listOfNotNull(firstOf(thing)?.frame), squares.bounds)

    /** One that never moves, drawn once and cut to its squares. */
    private fun pictured(thing: DressedThing, closest: Int): DressedThing {
        val read = (thing.body as? DressedThing.Body.Drawn)?.drawing ?: return thing
        val first = firstOf(thing) ?: return thing
        val frame = first.frame.rect
        val pixels = frame.width() * frame.height() / (GridModule.UNIT * GridModule.UNIT) * closest * closest
        if (pixels > MOST_PIXELS) return thing
        val picture = SquareCanvas(frame, closest).also {
            thing.on?.let { on -> it.canvas.clipPath(squares.path(on)) }
            ShapePainter().paint(it.canvas, read, 0.0, ground.colors(first.colors), frame)
        }.bitmap
        picture.prepareToDraw()
        return thing.copy(body = DressedThing.Body.Picture(picture), on = null)
    }

    private fun isStill(mark: Mark): Boolean = !mark.isMoving && (mark.ink as? Ink.Group)?.marks?.all(::isStill) != false

    private companion object {
        /** No picture larger than this is kept. */
        const val MOST_PIXELS = 6_000_000f
    }
}
