// What the board does when your clue names another clue (design/solve/SALIENCE.md): friends' marks and
// the stickers step back by half, and the entries it names come forward, for as long as you are on the
// clue. Two pure values, pinned by vectors/salience:
//
// - the decision: a board's facts in ([SalienceFacts]), the squares that stay forward out ([Salience]),
//   or null for a board at rest. It knows no room, store or view, so a small made-up board can run on it.
// - the clock ([SalienceClock]): told what the board wants and when, it says where the board stands.
//   The time is passed in, in milliseconds.
//
// rememberBoardSalience runs the two for a composable and CrossyGrid paints them. A call's duck
// (BoardDuck) is separate, and nothing here changes it.

package crossy.ui

import kotlin.math.min

data class SalienceFacts(
    /** The setting (Y4). */
    val on: Boolean,
    /** A live board in an ongoing game (Y3). */
    val live: Boolean,
    /** Your square, or null on a board drawn without a cursor (Y3), and the word through it. */
    val cell: Int?,
    val word: Set<Int>,
    /** The squares of the entries your clue names (D26). */
    val linked: Set<Int>,
    /** How many squares have a friend's cursor on them; zero is a quiet board (Y5). */
    val friends: Int,
    /** The squares a call to the room is marking (Y6, Y17). */
    val called: Set<Int> = emptySet(),
) {
    /** Whether the rule is at work on this board at all (Y3, Y4). */
    val applies: Boolean get() = on && live && cell != null

    /** Whether there is something to make room for, and someone to make it from (Y2, Y5). */
    val wants: Boolean get() = linked.isNotEmpty() && friends > 0

    /** What a stepped-back board keeps forward, or null for a board at rest. [leaving] is the squares
     *  that were linked while the board waits to come forward (Y14), null at any other time. */
    fun decide(leaving: Set<Int>? = null): Salience? {
        if (!applies || cell == null) return null
        if (leaving == null && !wants) return null
        return Salience(cell, word, asks = if (called.isEmpty()) linked else linked + called, kept = leaving ?: emptySet())
    }
}

/** The forward squares of a board that has stepped back (Y6). */
data class Salience(val cell: Int, val word: Set<Int>, val asks: Set<Int>, val kept: Set<Int>) {
    /** A square's place: yours, asking for room, kept until the board comes forward (Y14), or among the
     *  rest, whose marks step back. */
    enum class Place { OWN, ASKS, KEPT, REST }

    fun place(square: Int): Place = when (square) {
        cell -> Place.OWN
        in asks -> Place.ASKS
        in word -> Place.OWN
        in kept -> Place.KEPT
        else -> Place.REST
    }

    /** The strength [layer]'s mark on one square keeps with the board [level] of the way back. */
    fun strength(layer: BoardLayer, square: Int, level: Float): Float =
        if (layer.tier != LayerTier.BACK || place(square) != Place.REST) 1f else layerStrength(level)

    /** The same for a mark over several squares, which stays only if every one is forward (Y6). */
    fun strength(layer: BoardLayer, squares: Set<Int>, level: Float): Float =
        if (layer.tier != LayerTier.BACK || squares.all { place(it) != Place.REST }) 1f else layerStrength(level)

    /** The strength of a layer that steps back as one, the stickers (Y6, Y9). */
    fun layerStrength(level: Float): Float = 1f - STEP_BACK * level

    companion object {
        /** How much of its strength a layer that steps back gives up (Y9). */
        const val STEP_BACK: Float = 0.5f
    }
}

/** Where the board stands: at rest, on the way back, stepped back, or on the way forward. */
enum class SalienceStage(val id: String) {
    FORWARD("forward"),
    STEPPING("stepping"),
    BACK("back"),
    RETURNING("returning"),
}

/**
 * When the board steps back and comes forward (Y12 to Y16). [applies] is whether the rule is at work,
 * [wants] the answer to Y2 and [since] when that last changed; [back] is which side the board is on or
 * heading for and [turnedAt] when it last turned, null at rest with no leg behind it (Y15).
 */
data class SalienceClock(
    val applies: Boolean = false,
    val wants: Boolean = false,
    val since: Long = 0,
    val back: Boolean = false,
    val turnedAt: Long? = null,
) {
    /** The clock at [now], with an answer that has stood long enough taken (Y12). */
    fun settled(now: Long): SalienceClock =
        if (!applies || wants == back || now - since < WAIT_MILLIS) this
        else copy(back = wants, turnedAt = since + WAIT_MILLIS)

    /** Told what the board wants at [now]. The same thing again changes nothing; a rule that stops
     *  applying ends at once, with no wait and no leg (Y15). */
    fun told(applies: Boolean, wants: Boolean, now: Long): SalienceClock {
        val was = settled(now)
        return when {
            !applies -> if (was.applies) SalienceClock(since = now) else was
            was.applies && was.wants == wants -> was
            else -> was.copy(applies = true, wants = wants, since = now)
        }
    }

    fun stage(now: Long, reduceMotion: Boolean): SalienceStage {
        val c = settled(now)
        val moving = c.legEnd(reduceMotion)?.let { now < it } ?: false
        return when {
            c.back -> if (moving) SalienceStage.STEPPING else SalienceStage.BACK
            else -> if (moving) SalienceStage.RETURNING else SalienceStage.FORWARD
        }
    }

    /** How far back the board is, 0 to 1: eased out on the way down, in and out on the way up (Y13). */
    fun level(now: Long, reduceMotion: Boolean): Float {
        val c = settled(now)
        val t = now - (c.turnedAt ?: now)
        return when (stage(now, reduceMotion)) {
            SalienceStage.FORWARD -> 0f
            SalienceStage.STEPPING -> BoardDuck.easeOut(t / STEP_MILLIS.toDouble())
            SalienceStage.BACK -> 1f
            SalienceStage.RETURNING -> 1f - BoardDuck.easeInOut(t / RETURN_MILLIS.toDouble())
        }
    }

    /** When the stage next changes if nothing more is told, or null for never. */
    fun nextChange(now: Long, reduceMotion: Boolean): Long? {
        val c = settled(now)
        val turn = if (c.applies && c.wants != c.back) c.since + WAIT_MILLIS else null
        val end = c.legEnd(reduceMotion)?.takeIf { now < it } ?: return turn
        return if (turn == null) end else min(end, turn)
    }

    /** When the leg from the last turn ends. Under Reduce Motion a leg is a cut (Y16). */
    private fun legEnd(reduceMotion: Boolean): Long? = turnedAt?.let {
        it + if (reduceMotion) 0 else if (back) STEP_MILLIS else RETURN_MILLIS
    }

    companion object {
        /** How long an answer must stand before the board changes (Y12). */
        const val WAIT_MILLIS: Long = 300

        /** The legs (Y13). Neither is longer than the wait, so no leg is ever cut short by the next. */
        const val STEP_MILLIS: Long = 200
        const val RETURN_MILLIS: Long = 250
    }
}
