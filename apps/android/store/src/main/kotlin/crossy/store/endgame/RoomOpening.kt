// What opening a room from its card asks of it (twin of iOS RoomOpening). A card opens its room as it
// stands; Watch replay on a recently solved card opens the room and plays its replay from the top.
// The composition root carries the opening on the route, and the endgame takes it once, when it
// first stands with a play.

package crossy.store.endgame

/** How a room is opened from the Rooms screen. */
enum class RoomOpening {
    /** The room as it stands: a live room to solve, a finished one at rest on its board. */
    ROOM,

    /** A solved room, its replay playing from the top. */
    REPLAY,
}

/** The endgame's arrival. For Watch replay, press play as the person would: from the finished board
 *  that starts at the top, and the press is heard, so a room following a TV plays too. A replay
 *  already playing is left alone, since a press would pause it. Returns whether it pressed. */
fun Player.arrive(opening: RoomOpening, t: Double): Boolean {
    if (opening != RoomOpening.REPLAY || playState != PlayState.PAUSED) return false
    pressToggle(t)
    return true
}

/** The opening, for the endgame's one read: what the route asked, then [RoomOpening.ROOM] after, so a
 *  second look (a rebuild, reduced motion turned off) never plays the replay again. */
class OpeningSlot(private var opening: RoomOpening) {
    /** What the route asked, whether or not the play has taken it. */
    val asked: RoomOpening = opening

    fun take(): RoomOpening {
        val now = opening
        opening = RoomOpening.ROOM
        return now
    }
}
