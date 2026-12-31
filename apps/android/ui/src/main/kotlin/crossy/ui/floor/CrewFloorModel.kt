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
    /** Every puzzle's place, in the order they were solved. Null until it is known, and from a server with none. */
    var stones by mutableStateOf<List<CrewStone>?>(null)
        private set

    /** The first page is wanted: it did not come, or a puzzle has joined the crew or left it since. */
    internal var isStale = false

    /** Counts the pages asked for, so that one asked for before another is not taken after it. */
    private var asked = 0
    private var taken = 0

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
        isStale = false
        val page = when (val read = read(before = null)) {
            is Page.Came -> read.page
            Page.Overtaken -> return
            Page.None -> {
                isStale = true
                return
            }
        }
        val stones = page.stones
        if (stones == null) {
            this.stones = null
            tiles = emptyMap()
        } else {
            take(page, stones, before = null)
        }
    }

    /** The other pages, the last solved first, until every puzzle has its colours or one does not come. */
    suspend fun fill() {
        if (isFilling) return
        isFilling = true
        try {
            while (true) {
                val last = missing ?: return
                when (val read = read(before = last + 1)) {
                    is Page.Came -> take(read.page, read.page.stones ?: return, before = last + 1)
                    Page.Overtaken -> continue
                    Page.None -> return
                }
            }
        } finally {
            isFilling = false
        }
    }

    private sealed interface Page {
        data class Came(val page: CrewTiles) : Page

        /** One asked for later is here already, and may say another number for each puzzle. */
        data object Overtaken : Page
        data object None : Page
    }

    private suspend fun read(before: Int?): Page {
        asked += 1
        val mine = asked
        val page = (port.crewTiles(crewId, before) as? CrewsAnswer.Got)?.value ?: return Page.None
        if (mine <= taken) return Page.Overtaken
        taken = mine
        return Page.Came(page)
    }

    /** The last solved of those with no colours yet. */
    private val missing: Int? get() = stones?.lastOrNull { it.number !in tiles && it.number !in unread }?.number

    private fun take(page: CrewTiles, stones: List<CrewStone>, before: Int?) {
        val sorted = stones.sortedBy { it.number }
        if (sorted != this.stones) {
            forget(sorted)
            this.stones = sorted
        }
        val known = tiles + page.tiles.associateBy { it.number }
        if (known != tiles) tiles = known
        val read = (page.nextBefore ?: 0) until (before ?: Int.MAX_VALUE)
        for (stone in sorted) if (stone.number in read && stone.number !in known) unread += stone.number
    }

    /** A puzzle that joins the crew late, or is taken out, has each one solved after it counted and laid again. So what
     *  was read under a number still holds while its stone lies where it did and is the same puzzle's. From a server
     *  that does not say whose it is, the place alone tells (PROTOCOL.md section 12d). */
    private fun forget(next: List<CrewStone>) {
        val was = stones.orEmpty().associateBy { it.number }
        val now = next.associateBy { it.number }
        fun holds(number: Int, game: String?): Boolean {
            val stone = now[number] ?: return false
            return stone.copy(gameId = null) == was[number]?.copy(gameId = null) &&
                (stone.gameId == null || game == null || stone.gameId == game)
        }
        val held = tiles.filter { (number, tile) -> holds(number, tile.face.gameId) }
        if (held.size < tiles.size) tiles = held
        unread.retainAll { holds(it, was[it]?.gameId) }
    }
}
