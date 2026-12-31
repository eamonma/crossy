// What a crew's floor is being looked at for, told by whoever moves it (FloorStage) and read by whatever says it: the
// card under the floor, and a screen reader.

package crossy.ui.floor

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.floor.FloorHandAt
import crossy.floor.HockeyScore
import crossy.protocol.CrewTile
import crossy.ui.copy.Copy

@Stable
internal class FloorSight {
    /** Puzzles are by their place in the plan, which is one less than their number. */
    sealed interface Looking {
        data class Puzzle(val index: Int) : Looking

        /** An animal, on the puzzle it stands for. */
        data class Animal(val index: Int) : Looking

        /** The table, turned to when so many were solved. */
        data class Table(val shown: Int) : Looking
    }

    var looking by mutableStateOf<Looking?>(null)

    /** The puzzle in the hand, or on its way there. */
    var held by mutableStateOf<Int?>(null)
    var isOver by mutableStateOf(false)

    /** How many of its squares are in, while it is played. */
    var placed by mutableStateOf<Int?>(null)

    /** It is being pressed. */
    var isPressed by mutableStateOf(false)

    /** The whole floor plays. */
    var isPlaying by mutableStateOf(false)

    /** The month that has the light (FloorMonths). */
    var month by mutableStateOf<Int?>(null)

    /** Only some of the floor is in view. */
    var isNear by mutableStateOf(false)
    var hasSound by mutableStateOf(false)

    /** The bell has just been pressed, and the card says what that did. */
    var hasRung by mutableStateOf(false)

    /** The table is up, and not turned: the card says that it can be. */
    var isTableFresh by mutableStateOf(false)

    /** Air hockey, while its wall is up: whoever has the far end, by the title it stands for, and the score. [hasWon]: whether
     *  the reader has won, once somebody has. */
    data class Hockey(val kind: String?, val score: HockeyScore = HockeyScore(), val hasWon: Boolean? = null)
    var hockey by mutableStateOf<Hockey?>(null)

    /** Where the far mallet is, while somebody else may be chosen for it. */
    var chooses by mutableStateOf<FloorHandAt?>(null)

    /** A frame has come since the floor was last put on the screen. Until then its ground is drawn over it. */
    var hasDrawn by mutableStateOf(false)

    /** Seconds that the first frame has been waited for. None once it has come. */
    var waited by mutableDoubleStateOf(0.0)

    /** None will. The puzzles are shown as a list. */
    var hasGivenUp by mutableStateOf(false)

    /** Each step on the way to the first frame. Debug builds only. */
    var steps by mutableStateOf<List<String>>(emptyList())

    fun look(at: Looking?) {
        if (looking == at) return
        looking = at
        hasRung = false
    }

    /** What the card says now, and null for no card. */
    fun said(words: FloorWords, tiles: Map<Int, CrewTile>, count: Int): FloorSaid? {
        if (isPlaying || hasGivenUp || hockey != null) return null
        if (hasRung) return FloorSaid(if (hasSound) Copy.crews.laid.soundOn else Copy.crews.laid.soundOff)
        return when (val at = looking) {
            is Looking.Puzzle -> tiles[at.index + 1]?.let { tile ->
                val placed = placed
                when {
                    isPressed && !tile.open -> words.closed(tile)
                    placed != null -> words.played(tile, placed)
                    else -> words.puzzle(tile, isUp = held == at.index)
                }
            }
            is Looking.Animal -> tiles[at.index + 1]?.let(words::animal)
            is Looking.Table -> if (isTableFresh) FloorWords.table(count) else FloorWords.night(at.shown, count, tiles[at.shown])
            null -> null
        }
    }
}
