// A crew's floor as it is read (PROTOCOL.md section 12d, "Puzzles laid out"). Every page says where all the puzzles
// lie, and has the colours of fifty. The first is read for the crew's page, which has a way in only when there is a
// floor to go to, and the rest once somebody goes. The twin of iOS CrewFloorModel.

package crossy.ui.floor

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.CrewStone
import crossy.protocol.CrewTile
import crossy.protocol.CrewTiles
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsPort

@Stable
class CrewFloorModel(val crewId: String, private val port: CrewsPort) {
    /** Every puzzle's place, in the order they were laid. Null until it is known, and from a server with none. */
    var stones by mutableStateOf<List<CrewStone>?>(null)
        private set

    /** The server has answered, if only to say that it has no floor. */
    internal var isTold = false
        private set

    /** The puzzles whose page has come, by number. */
    var tiles by mutableStateOf<Map<Int, CrewTile>>(emptyMap())
        private set

    /** Numbers a page should have had. It had one this build cannot read, so there is no asking again. */
    private val unread = HashSet<Int>()
    private var isFilling = false

    /** There is a floor, with something on it. */
    val isThere: Boolean get() = !stones.isNullOrEmpty()

    /** The first page: what is laid now, and the colours of the last of it. */
    suspend fun look() {
        val page = (port.crewTiles(crewId, before = null) as? CrewsAnswer.Got)?.value ?: return
        isTold = true
        val stones = page.stones
        if (stones == null) {
            this.stones = null
            tiles = emptyMap()
        } else {
            take(page, stones, before = null)
        }
    }

    /** The other pages, the last laid first, until every puzzle has its colours or one does not come. */
    suspend fun fill() {
        if (isFilling) return
        isFilling = true
        try {
            while (true) {
                val last = missing ?: return
                val page = (port.crewTiles(crewId, before = last + 1) as? CrewsAnswer.Got)?.value ?: return
                take(page, page.stones ?: return, before = last + 1)
            }
        } finally {
            isFilling = false
        }
    }

    /** The last laid of those with no colours yet. */
    private val missing: Int? get() = stones?.lastOrNull { it.number !in tiles && it.number !in unread }?.number

    private fun take(page: CrewTiles, stones: List<CrewStone>, before: Int?) {
        val sorted = stones.sortedBy { it.number }
        if (sorted != this.stones) this.stones = sorted
        val known = tiles + page.tiles.associateBy { it.number }
        if (known != tiles) tiles = known
        val read = (page.nextBefore ?: 0) until (before ?: Int.MAX_VALUE)
        for (stone in sorted) if (stone.number in read && stone.number !in known) unread += stone.number
    }
}
