// How many loading cards a list draws on its first load (docs/design/loading.md rule 4; twin of the
// web's skeletonCount.ts). The composition root remembers a list's shape when a load lands and hands
// it back on the next first load; this file turns that memory into a plan: clamped to about one
// phone screen, a remembered zero drawing none (the empty state is what will land), and a small
// default only when nothing is remembered. Pure, so the arithmetic pins headlessly.

package crossy.ui

import crossy.protocol.GameSummary

/** The rooms list's shape: how many rooms each shelf holds, in shelf order. */
data class RoomShelfCounts(val live: Int, val solved: Int, val ended: Int) {
    val total: Int get() = live + solved + ended

    companion object {
        /** The shape of a loaded list, through the same split the shelves render. */
        fun of(games: List<GameSummary>): RoomShelfCounts {
            val shelves = partitionRooms(games)
            return RoomShelfCounts(shelves.live.size, shelves.solved.size, shelves.ended.size)
        }
    }
}

object LoadingPlan {
    /** Room cards drawn at most: the 2x2 featured wall plus two compact rows, about one phone
     *  screen under the title and its buttons. */
    const val ROOMS_CAP = 6

    /** Nothing remembered: one row of the featured wall, no trailing sections. */
    val roomsDefault = RoomShelfCounts(live = 2, solved = 0, ended = 0)

    /** Library cards drawn at most: about one phone screen of the list under its title. */
    const val PUZZLES_CAP = 7

    /** Nothing remembered: three library cards. */
    const val PUZZLES_DEFAULT = 3

    /** The rooms list's loading shelf: live first, then solved, then ended, at most [cap] cards in
     *  all. A section left with zero draws nothing, its header included. */
    fun rooms(remembered: RoomShelfCounts?, cap: Int = ROOMS_CAP): RoomShelfCounts {
        val shape = remembered ?: roomsDefault
        val live = shape.live.coerceIn(0, cap)
        val solved = shape.solved.coerceIn(0, cap - live)
        val ended = shape.ended.coerceIn(0, cap - live - solved)
        return RoomShelfCounts(live, solved, ended)
    }

    /** The library's loading cards: the remembered count clamped to [cap], or the default. */
    fun puzzles(remembered: Int?, cap: Int = PUZZLES_CAP): Int =
        (remembered ?: PUZZLES_DEFAULT).coerceIn(0, cap)

    /** How [live] loading cards split between the featured wall and the compact rows below it, the
     *  same split the loaded list makes. */
    fun featuredSplit(live: Int): Pair<Int, Int> {
        val featured = live.coerceIn(0, FeaturedCount)
        return featured to (live - featured).coerceAtLeast(0)
    }
}
