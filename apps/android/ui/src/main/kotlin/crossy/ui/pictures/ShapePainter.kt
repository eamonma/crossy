// Shapes onto a canvas: the whole of what this app knows of how a drawing is drawn (vectors/boards/README.md, "A
// drawing"). It is handed what :boards says is painted, and knows no look by name. The twin of
// apps/web/src/art/drawn/paint.ts.

package crossy.ui.pictures

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import crossy.boards.BoardPath
import crossy.boards.Drawing
import crossy.boards.Mark
import crossy.boards.Matrix
import crossy.boards.Shape
import crossy.boards.shapes

/** A drawing with its paths read, once. Nothing changes a path, which is what makes this safe to hand about. */
internal class ReadDrawing private constructor(val drawing: Drawing, val paths: List<Path>) {
    constructor(drawing: Drawing) : this(drawing, drawing.paths.map(::read))

    /** The same with some of its marks. */
    fun with(marks: List<Mark>) = ReadDrawing(drawing.copy(marks = marks), paths)

    private companion object {
        fun read(path: BoardPath) = Path().apply {
            for ((letter, numbers) in path.words) {
                val n = FloatArray(numbers.size) { numbers[it].toFloat() }
                when (letter) {
                    'M' -> moveTo(n[0], n[1])
                    'L' -> lineTo(n[0], n[1])
                    'Q' -> quadTo(n[0], n[1], n[2], n[3])
                    'C' -> cubicTo(n[0], n[1], n[2], n[3], n[4], n[5])
                    'Z' -> close()
                }
            }
        }
    }
}

/** It has paints of its own, so one is used from one thread at a time. */
internal class ShapePainter {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeJoin = Paint.Join.ROUND
    }
    private val glow = Paint(Paint.ANTI_ALIAS_FLAG)
    private val glows = HashMap<Int, RadialGradient>()
    private val matrix = android.graphics.Matrix()
    private val window = Path()

    /** A drawing when it is [state] of its way, laid on [frame]. What passes its box is not drawn. [colors] are those
     *  of one light. */
    fun paint(canvas: Canvas, read: ReadDrawing, state: Double, colors: List<Int>, frame: RectF) {
        val box = read.drawing.box
        val shapes = read.drawing.shapes(state, colors)
        if (shapes.isEmpty()) return
        canvas.saved {
            translate(frame.left, frame.top)
            scale(frame.width() / box.w.toFloat(), frame.height() / box.h.toFloat())
            translate(-box.x.toFloat(), -box.y.toFloat())
            clipRect(box.x.toFloat(), box.y.toFloat(), (box.x + box.w).toFloat(), (box.y + box.h).toFloat())
            // Marks that are cut alike come one after another, so the cut is made once for all of them.
            var from = 0
            while (from < shapes.size) {
                val cuts = shapes[from].inside
                var to = from + 1
                while (to < shapes.size && shapes[to].inside == cuts) to++
                saved {
                    for (cut in cuts) {
                        read.paths[cut.path].transform(matrix.of(cut.m), window)
                        clipPath(window)
                    }
                    for (i in from until to) saved {
                        concat(matrix.of(shapes[i].m))
                        shape(this, read, shapes[i])
                    }
                }
                from = to
            }
        }
    }

    private fun shape(canvas: Canvas, read: ReadDrawing, shape: Shape) = when (val body = shape.body) {
        is Shape.Body.Fill -> canvas.drawPath(read.paths[body.path], fill.apply { color = solid(shape.color, shape.see) })
        is Shape.Body.Line -> {
            line.color = solid(shape.color, shape.see)
            line.strokeWidth = body.width.toFloat()
            line.strokeCap = if (body.isCut) Paint.Cap.BUTT else Paint.Cap.ROUND
            canvas.drawPath(read.paths[body.path], line)
        }
        is Shape.Body.Glow -> {
            // A light that turns from one colour to another is a new one at every frame.
            if (glows.size > MOST_GLOWS) glows.clear()
            glow.shader = glows.getOrPut(shape.color) { softLight(shape.color) }
            glow.alpha = alpha(shape.see)
            canvas.scale(body.far.toFloat(), body.far.toFloat())
            canvas.drawCircle(0f, 0f, 1f, glow)
        }
    }

    /** Soft light from a middle out to 1: whole there, 0.4 of that at 0.35 of the way out, and nothing at its edge. */
    private fun softLight(color: Int) = RadialGradient(
        0f, 0f, 1f, intArrayOf(solid(color), solid(color, 0.4), solid(color, 0.0)), floatArrayOf(0f, 0.35f, 1f), Shader.TileMode.CLAMP,
    )

    private fun android.graphics.Matrix.of(m: Matrix) = apply {
        setValues(floatArrayOf(m.a.toFloat(), m.c.toFloat(), m.e.toFloat(), m.b.toFloat(), m.d.toFloat(), m.f.toFloat(), 0f, 0f, 1f))
    }

    private companion object {
        const val MOST_GLOWS = 64
    }
}
