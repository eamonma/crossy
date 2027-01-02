// What a drawing paints at any point of its way: a flat list, in order, that a canvas fills and strokes.
package crossy.boards

import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin

/** As SVG's `matrix`. Every one is a move, a turn and a size, so a circle stays round and a line even. */
data class Matrix(val a: Double, val b: Double, val c: Double, val d: Double, val e: Double, val f: Double) {
    internal operator fun times(n: Matrix): Matrix = Matrix(
        a = a * n.a + c * n.b, b = b * n.a + d * n.b, c = a * n.c + c * n.d, d = b * n.c + d * n.d,
        e = a * n.e + c * n.f + e, f = b * n.e + d * n.f + f,
    )

    internal companion object {
        val STILL = Matrix(1.0, 0.0, 0.0, 1.0, 0.0, 0.0)

        /** [turn] is in degrees, clockwise. */
        fun of(x: Double, y: Double, turn: Double, size: Double): Matrix {
            val angle = Math.toRadians(turn)
            val c = cos(angle) * size
            val s = sin(angle) * size
            return Matrix(a = c, b = s, c = -s, d = c, e = x, f = y)
        }
    }
}

data class Shape(
    val body: Body,
    val m: Matrix,
    /** `0xRRGGBB`. */
    val color: Int,
    val see: Double,
    /** What it is seen through, the outermost first. */
    val inside: List<Cut>,
) {
    sealed interface Body {
        /** One of the drawing's paths, by number, filled. */
        data class Fill(val path: Int) : Body

        /** The same, drawn along with a line this wide before [m]. */
        data class Line(val path: Int, val width: Double, val isCut: Boolean) : Body

        /** How far soft light goes. */
        data class Glow(val far: Double) : Body
    }

    data class Cut(val path: Int, val m: Matrix)
}

/** What it paints when it is [state] of its way, 0 to 1. [colors] are those of one light. */
fun Drawing.shapes(state: Double, colors: List<Int>): List<Shape> = Painting(state, colors).of(marks)

private class Painting(private val state: Double, private val colors: List<Int>) {
    private val found = mutableListOf<Shape>()

    fun of(marks: List<Mark>): List<Shape> {
        marks.forEach { paint(it, Matrix.STILL, seen = 1.0, inside = emptyList(), late = 0.0) }
        return found
    }

    private fun paint(mark: Mark, under: Matrix, seen: Double, inside: List<Shape.Cut>, late: Double) {
        for (place in mark.at ?: ONE_PLACE) {
            val turned = late + place.late
            val u = mark.went(turned, state)
            val size = mark.size.at(u, plain = 1.0)
            val see = seen * mark.see.at(u, plain = 1.0).coerceIn(0.0, 1.0)
            if (see <= NOTHING || size <= NOTHING || place.size <= NOTHING) continue
            val here = under * Matrix.of(place.x, place.y, place.turn, place.size)
            val m = here * Matrix.of(mark.x.at(u, 0.0), mark.y.at(u, 0.0), mark.turn.at(u, 0.0), size)
            val cuts = mark.inside?.let { inside + Shape.Cut(it, here) } ?: inside
            if (mark.ink is Ink.Group) {
                mark.ink.marks.forEach { paint(it, m, see, cuts, turned) }
                continue
            }
            val color = mark.colorAt(u) ?: continue
            val body = mark.body(u) ?: continue
            found += Shape(body, m, color, see, cuts)
        }
    }

    /** Null for a colour that is not in the list. It stops at the last. */
    private fun Mark.colorAt(u: Double): Int? = (color ?: FIRST_COLOR).between(u) { a, b, t ->
        val from = colors.getOrNull(a.toInt()) ?: return null
        val to = colors.getOrNull(b.toInt()) ?: return null
        mixed(from, to, t.coerceIn(0.0, 1.0))
    }

    private fun Mark.body(u: Double): Shape.Body? = when (ink) {
        is Ink.Group -> null
        is Ink.Glow -> Shape.Body.Glow(ink.far)
        is Ink.Path -> if (line == null) Shape.Body.Fill(ink.path) else {
            line.at(u, 0.0).takeIf { it > NOTHING }?.let { Shape.Body.Line(ink.path, it, isCut) }
        }
    }

    private companion object {
        val ONE_PLACE = listOf(Place(listOf(0.0, 0.0)))
        val FIRST_COLOR = Track.One(0.0)

        /** Less than this nobody sees. */
        const val NOTHING = 0.0005
    }
}

/** How far it is on its own way, where its turn comes this [late]. */
private fun Mark.went(late: Double, state: Double): Double {
    val part = moves ?: Part.WHOLE
    return (ease ?: Ease.EVEN).at(Part(part.from + late, part.to + late).along(state))
}

private fun Track?.at(u: Double, plain: Double): Double = this?.between(u, ::lerp) ?: plain

/** What [mix] makes of the two values it is between, and how far from the one to the other. Past the last it goes on as
 *  it was going. */
private inline fun <Mixed> Track.between(u: Double, mix: (Double, Double, Double) -> Mixed): Mixed {
    val last = (this as? Track.Through)?.values?.lastIndex ?: 0
    if (last == 0) return mix(first, first, 0.0)
    val values = (this as Track.Through).values
    val i = floor(u * last).toInt().coerceIn(0, last - 1)
    return mix(values[i], values[i + 1], u * last - i)
}

/** Whether how far on it is makes any difference to the mark itself. */
val Mark.isMoving: Boolean get() = listOf(x, y, turn, size, see, line, color).any { it is Track.Through }

/** Every colour it is ever in, by its number, and those of all the marks in it. */
val Mark.inks: List<Int>
    get() = when {
        ink is Ink.Group -> ink.marks.flatMap { it.inks }
        color is Track.Through -> color.values.map { it.toInt() }
        else -> listOf(color?.first?.toInt() ?: 0)
    }

/** How many shapes there are at most: each mark that is no group, once for each place it is drawn at. */
internal val Drawing.count: Int get() = count(marks)

private fun count(marks: List<Mark>): Int = marks.sumOf { mark ->
    (mark.at?.size ?: 1) * (if (mark.ink is Ink.Group) count(mark.ink.marks) else 1)
}
