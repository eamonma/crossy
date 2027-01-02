// A dressed board at one moment (PROTOCOL.md section 12, "A strip of boards"). What it paints, from the lowest up: the
// bare squares, the things, what the letters need between them and the things, the dark, and the things that lie over
// it. What lies over the letters is painted by itself (`over`), since lines, numbers and letters are the board's own and
// stand between the two. Everything is in module units, down from the grid's corner. The twin of
// apps/web/src/art/drawn/board.ts.

package crossy.ui.pictures

import android.graphics.Bitmap
import android.graphics.BlendMode
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import crossy.boards.BoardColors
import crossy.boards.BoardMoment
import crossy.boards.SquaresKept
import crossy.boards.Thing
import crossy.boards.ThingAt
import crossy.boards.Way
import crossy.ui.GridGround
import crossy.ui.GridModule
import kotlin.math.ceil
import kotlin.math.floor

/** A thing of a board: what it is drawn by, and where it may be seen. */
internal data class DressedThing(val id: String, val body: Body, val on: SquaresKept? = null, val over: Thing.Over? = null) {
    sealed interface Body {
        class Drawn(val drawing: ReadDrawing) : Body
        class Picture(val image: Bitmap) : Body
    }

    /** Anything that can come under a letter. */
    val comesUnder: Boolean get() = over == null && on != SquaresKept.BLACK
}

/** A drawing has colours for a board whose letters are lighter than its squares. */
internal fun GridGround.colors(colors: BoardColors?): List<Int> {
    val isNight = tokens.ink.relativeLuminance > board.cell.relativeLuminance
    return (if (isNight) colors?.night else colors?.day).orEmpty()
}

/** It has paints of its own, so one is used from one thread at a time. [paper] is the bare squares and all that lies still
 *  on them under [things], where they were drawn before (StripEnding): they are then that one picture. */
internal class DressedPainter(val squares: BoardSquares, val things: List<DressedThing>, private val paper: Bitmap? = null) {
    private val shapes = ShapePainter()
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val picture = Paint(Paint.FILTER_BITMAP_FLAG)
    private val night = Paint().apply { blendMode = BlendMode.SRC_ATOP }
    private val away = Paint().apply { blendMode = BlendMode.DST_OUT }
    private val windows = Path()

    /** All that is under the lines and the letters. [held] is how much of each open square's own colour the letters
     *  need over what is under them, and [past] how solid what passes the grid is. The canvas has a layer of its own. */
    fun under(canvas: Canvas, moment: BoardMoment, ground: GridGround, held: FloatArray, past: Double = 1.0) {
        bare(canvas, moment, ground)
        if (moment.dark < 1) hold(canvas, ground, held, 1 - moment.dark)
        if (moment.dark > 0) {
            // Only where something is: what is past the grid goes dark with the rest.
            canvas.drawRect(reached(moment), night.apply { color = solid(DARK, DARKEST * moment.dark) })
        }
        lay(canvas, moment, ground, Thing.Over.DARK)
        fadePast(canvas, moment, past)
    }

    /** What lies over the letters, on a layer of its own. */
    fun over(canvas: Canvas, moment: BoardMoment, ground: GridGround, past: Double = 1.0) {
        lay(canvas, moment, ground, Thing.Over.LETTERS)
        fadePast(canvas, moment, past)
    }

    /** The bare squares and the things on them, for whoever measures them. */
    fun bare(canvas: Canvas, moment: BoardMoment, ground: GridGround) {
        if (paper == null) {
            canvas.drawPath(squares.path(SquaresKept.OPEN), fill.apply { color = ground.board.cell.solid() })
            canvas.drawPath(squares.path(SquaresKept.BLACK), fill.apply { color = ground.board.block.solid() })
        } else {
            canvas.drawBitmap(paper, null, squares.bounds, picture.apply { alpha = 255 })
        }
        lay(canvas, moment, ground, over = null)
    }

    private fun hold(canvas: Canvas, ground: GridGround, held: FloatArray, share: Double) {
        for ((cell, much) in held.withIndex()) {
            if (much > 0) canvas.drawRect(squares.square(cell), fill.apply { color = ground.board.cell.solid(much * share) })
        }
    }

    /** The grid, and as far as anything passes it. */
    private fun reached(moment: BoardMoment) = RectF(squares.bounds).apply { moment.things.forEach { union(it.frame.rect) } }

    /** What is past the grid, fainter: for a board that is at its place and has no room for it. */
    private fun fadePast(canvas: Canvas, moment: BoardMoment, see: Double) {
        if (see >= 1) return
        val all = reached(moment).apply { inset(-1f, -1f) }
        canvas.saved {
            clipOutRect(squares.bounds)
            drawRect(all, away.apply { color = solid(0, 1 - see) })
        }
    }

    private fun lay(canvas: Canvas, moment: BoardMoment, ground: GridGround, over: Thing.Over?) {
        for (thing in things) {
            if (thing.over == over) for (at in moment.things) if (at.id == thing.id) lay(canvas, thing, at, ground)
        }
    }

    private fun lay(canvas: Canvas, thing: DressedThing, at: ThingAt, ground: GridGround) {
        val opens = at.way != Way.ONCE && at.shown < 1
        val see = at.strength * (if (opens) 1.0 else squares.grid.square(0, 0, Way.ONCE, at.shown))
        if (see <= 0) return
        val frame = at.frame.rect
        canvas.saved {
            thing.on?.let { clipPath(squares.path(it)) }
            if (opens) clipPath(windowsOn(at))
            when (thing.body) {
                is DressedThing.Body.Drawn -> asOne(see, frame) { shapes.paint(this, thing.body.drawing, at.state, ground.colors(at.colors), frame) }
                is DressedThing.Body.Picture -> drawBitmap(thing.body.image, null, frame, picture.apply { alpha = alpha(see) })
            }
        }
    }

    /** What comes over the squares: each is a window on it, open from its middle. */
    private fun windowsOn(at: ThingAt): Path = windows.apply {
        rewind()
        val frame = at.frame
        for (row in floor(frame.y).toInt() until ceil(frame.y + frame.h).toInt()) {
            for (column in floor(frame.x).toInt() until ceil(frame.x + frame.w).toInt()) {
                val open = squares.grid.square(column, row, at.way, at.shown)
                if (open <= 0) continue
                val shut = ((1 - open) * GridModule.UNIT / 2).toFloat()
                addRect(squareAt(column, row).apply { inset(shut, shut) }, Path.Direction.CW)
            }
        }
    }

    private companion object {
        /** The board's own night, over all of it: not black, so that what is in the dark is still there. */
        const val DARK = 0x0D0C18
        const val DARKEST = 0.93
    }
}
