// What each open square holds back at any moment of a strip, so that its letter can be read at every one (PROTOCOL.md
// section 12, "Letters win"). Something may cross a square in a tenth of a second. So the strip is measured before it
// plays, and a square begins to hold back before anything reaches it, slowly enough not to be seen, and lets go as
// slowly. The twin of apps/web/src/art/drawn/hold.ts and calm.ts.

package crossy.ui.ending

import crossy.boards.BoardColors
import crossy.boards.Ink
import crossy.boards.Mark
import crossy.boards.Strip
import crossy.boards.inks
import crossy.boards.isMoving
import crossy.boards.length
import crossy.boards.moment
import crossy.ui.GridGround
import crossy.ui.pictures.BoardNeeds
import crossy.ui.pictures.DressedPainter
import crossy.ui.pictures.DressedThing
import crossy.ui.pictures.SquareNeed
import crossy.ui.pictures.colors
import crossy.ui.pictures.rect
import kotlin.math.ceil

internal class StripHold(strip: Strip, painter: DressedPainter, ground: GridGround) {
    /** One for all of it, or one for each time measured. */
    private val held: List<FloatArray>

    init {
        val grid = painter.squares.grid
        val needs = BoardNeeds(painter, ground, SquareNeed.What.LETTER)
        val still = CalmStrip(strip, painter, ground).underneath()
        held = if (still != null) {
            val first = strip.moment(0.0, grid)
            val under = BoardNeeds(DressedPainter(painter.squares, still), ground, SquareNeed.What.LETTER)
            listOf(most(needs.at(first), under.at(first)))
        } else {
            smooth((0..ceil(strip.length / EVERY).toInt()).map { needs.at(strip.moment(it * EVERY, grid)) })
        }
    }

    fun at(ms: Double): FloatArray {
        val along = (ms / EVERY).coerceIn(0.0, (held.size - 1).toDouble())
        val i = along.toInt()
        val t = (along - i).toFloat()
        if (t == 0f) return held[i]
        return FloatArray(held[i].size) { held[i][it] + (held[i + 1][it] - held[i][it]) * t }
    }

    private companion object {
        /** How often a strip is measured, in ms. */
        const val EVERY = 100.0

        /** How long before and after it is needed a square holds back whole, and over how long it comes to that, in times
         *  measured. */
        const val WHOLE = 3
        const val EASED = 2

        fun most(a: FloatArray, b: FloatArray) = FloatArray(a.size) { maxOf(a[it], b[it]) }

        /** The most of its neighbours, and then the middle of those: never less than it needs. */
        fun smooth(measured: List<FloatArray>): List<FloatArray> {
            fun near(all: List<FloatArray>, i: Int, far: Int) = (i - far..i + far).map { all[it.coerceIn(all.indices)] }
            val most = measured.indices.map { near(measured, it, WHOLE).reduce(::most) }
            return most.indices.map { i ->
                val around = near(most, i, EASED)
                FloatArray(most[i].size) { cell -> around.sumOf { it[cell].toDouble() }.toFloat() / around.size }
            }
        }
    }
}

/** Whether anything that will ever lie under a letter needs the letter's square to hold back, worked out from the strip
 *  alone: most strips move in colours that any letter can be read on, and those are measured once. A colour that is laid
 *  over a square for a while, in part or whole, never makes it worse than what is there without it or than the colour
 *  itself. */
private class CalmStrip(private val strip: Strip, private val painter: DressedPainter, private val ground: GridGround) {
    private val need = SquareNeed(SquareNeed.What.LETTER, ground)

    /** The strip's things as they are under everything that moves or comes, or null where something that does is in a
     *  colour a letter cannot be read on. */
    fun underneath(): List<DressedThing>? {
        val found = mutableListOf<DressedThing>()
        for (thing in painter.things) {
            if (!isEverUnder(thing)) continue
            val said = strip.boards.map { it.things[thing.id] }
            // It comes, goes, or is different on a later board in some other way than along its own.
            val changes = said.drop(1).any { it != null && (it.shown != null || it.strength != null || it.colors != null || it.frame != null) }
            when {
                thing.body is DressedThing.Body.Picture -> if (changes) return null else found += thing
                thing.body !is DressedThing.Body.Drawn -> Unit
                changes -> if (!isFine(said.flatMap { light(it?.colors) })) return null
                else -> {
                    val (still, moving) = parted(thing.body.drawing.drawing.marks)
                    val colors = light(said.first()?.colors)
                    if (!isFine(moving.mapNotNull(colors::getOrNull))) return null
                    found += thing.copy(body = DressedThing.Body.Drawn(thing.body.drawing.with(still)))
                }
            }
        }
        return found
    }

    private fun light(colors: BoardColors?): List<Int> = ground.colors(colors)
    private fun isFine(colors: List<Int>): Boolean = colors.all { need.of(it) == 0f }

    /** Comes under a letter, and is on the grid on some board of the strip or on its way from one to the next. */
    private fun isEverUnder(thing: DressedThing): Boolean {
        val frames = strip.boards.mapNotNull { it.things[thing.id]?.frame?.rect }
        if (!thing.comesUnder || frames.isEmpty()) return false
        return frames.reduce { all, one -> all.apply { union(one) } }.intersect(painter.squares.bounds)
    }

    /** A drawing's marks in two: the ones that never move, and the inks of the rest. */
    private fun parted(marks: List<Mark>): Pair<List<Mark>, List<Int>> {
        val still = mutableListOf<Mark>()
        val moving = mutableListOf<Int>()
        for (mark in marks) {
            val ink = mark.ink
            if (mark.isMoving) {
                moving += mark.inks
            } else if (ink is Ink.Group) {
                val (within, inks) = parted(ink.marks)
                moving += inks
                if (within.isNotEmpty()) still += mark.copy(ink = Ink.Group(within))
            } else {
                still += mark
            }
        }
        return still to moving
    }
}
