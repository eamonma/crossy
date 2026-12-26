// What a notification says of a room its person is away from (copy/liveUpdate.yaml): how much of the grid is
// filled and who is there. Never what fills it (INV-6).

package crossy.ui

import crossy.protocol.WireTime
import crossy.ui.copy.Copy

object LiveRoomWords {
    fun title(roomName: String?, cols: Int, rows: Int): String = roomTitle(roomName, cols = cols, rows = rows)

    /** [here] are the others who have the room open, by name, null for one with none. */
    fun line(filled: Int, total: Int, here: List<String?>): String {
        val progress = Copy.liveUpdate.progress(filled = filled, total = total)
        val names = here.map { name -> name?.takeIf { it.isNotBlank() } ?: Copy.common.someone }
        val people = when (names.size) {
            0 -> return progress
            1 -> Copy.liveUpdate.here.one(name = names[0])
            2 -> Copy.liveUpdate.here.two(name = names[0], other = names[1])
            else -> Copy.liveUpdate.here.more(name = names[0], other = names[1])
        }
        return Copy.liveUpdate.line(progress = progress, here = people)
    }

    val solved: String get() = Copy.completion.solved(company = "together")

    /** The origin of the room's clock, in milliseconds. */
    fun clockFrom(firstFillAt: String): Long? = WireTime.milliseconds(firstFillAt)
}
