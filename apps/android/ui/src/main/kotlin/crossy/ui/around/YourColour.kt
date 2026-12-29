// Your colour while your own place is pressed (PROTOCOL.md section 12g): the free ones to stand round the board, and
// the change to one of them. What is free is asked as the board steps back, so that a press finds the answer here. The
// room paints it at once, as a letter is, and puts it back if the answer is no. The twin of
// apps/web/src/around/useYourColour.ts. The server says what is free, since a colour can be held by somebody
// of the room's crew who is not here.

package crossy.ui.around

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.design.IdentityRoster
import crossy.protocol.CrewBrief
import crossy.protocol.RoomColour
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewWords

/** What became of a change. */
sealed interface RoomColourChange {
    data class Changed(val colour: RoomColour) : RoomColourChange

    /** Somebody has it. What is free now comes with the refusal. */
    data class Taken(val colour: RoomColour) : RoomColourChange

    /** Nothing changed, and nothing is known of why. */
    data object Failed : RoomColourChange
}

/** The two routes, closed over by the composition root. */
class RoomColours(
    /** The room's crew, for somebody in it: a change there is the crew's too. */
    val crew: CrewBrief?,
    /** Null when nobody could say, a server from before this included. */
    val ask: suspend () -> RoomColour?,
    val change: suspend (Int) -> RoomColourChange,
)

/** What a room brings to stepping back from its board. */
class AroundRoom(
    /** The room, to remember that it has been looked round; null where it never opens that way. */
    val opensAs: String?,
    /** Null offers no colour. */
    val colours: RoomColours?,
)

internal object ColourWords {
    private fun key(slot: Int): String = IdentityRoster.colors[Math.floorMod(slot, IdentityRoster.colors.size)].name

    /** A colour in a sentence, and on its own. */
    fun name(slot: Int): String = Copy.room.colour.name(colour = key(slot))
    fun title(slot: Int): String = Copy.room.colour.title(colour = key(slot))
}

@Stable
internal class YourColour(private val port: RoomColours?) {
    /** The free colours, in the order they stand in. */
    var free by mutableStateOf<List<Int>>(emptyList())
        private set

    /** Said once, for somebody who cannot see it. */
    var heard by mutableStateOf<String?>(null)
        private set
    private var known by mutableStateOf<RoomColour?>(null)
    private var note by mutableStateOf<String?>(null)
    private var asked = 0

    /** The turn of an ask that has not been answered. */
    private var asking: Int? = null
    private var isChanging = false

    private fun learn(colour: RoomColour?) {
        known = colour
        free = colour?.let { AroundPlaces.standing(free, it.free) }.orEmpty()
    }

    /** The board has stepped back, or somebody's colour changed while it was: ask what is free. */
    suspend fun open() {
        if (isChanging || port == null) return
        asked += 1
        val turn = asked
        asking = turn
        val colour = try {
            port.ask()
        } finally {
            if (asking == turn) asking = null
        }
        // Nobody could say: what was free a moment ago is the best there is.
        if (colour != null && turn == asked && !isChanging) learn(colour)
    }

    /** Your own place is pressed. Asked again where nobody has said and nobody is about to. */
    suspend fun press() {
        if (known == null && asking == null) open()
    }

    /** What was said is over with the press it was said of. */
    fun letGo() {
        note = null
        heard = null
    }

    /** The board is back. */
    fun close() {
        asked += 1
        known = null
        free = emptyList()
        letGo()
    }

    /** Change to one of the free ones. [paint] colours this phone's own room. */
    suspend fun take(slot: Int, from: Int, paint: (Int) -> Unit) {
        if (isChanging || port == null || slot !in free) return
        isChanging = true
        try {
            asked += 1
            val turn = asked
            note = null
            heard = null
            paint(slot)
            learn(RoomColour(slot, (free - slot + from).sorted()))
            val answer = port.change(slot)
            // Their place may have been let go of meanwhile. The room is painted all the same.
            val isOpen = turn == asked
            when (answer) {
                is RoomColourChange.Changed -> {
                    if (answer.colour.slot != slot) paint(answer.colour.slot)
                    if (!isOpen) return
                    learn(answer.colour)
                    heard = Copy.room.around.now(colour = ColourWords.name(answer.colour.slot))
                }
                is RoomColourChange.Taken -> {
                    paint(from)
                    if (!isOpen) return
                    learn(answer.colour)
                    note = Copy.room.around.taken(colour = ColourWords.name(slot))
                    heard = note
                }
                RoomColourChange.Failed -> {
                    paint(from)
                    if (!isOpen) return
                    note = Copy.room.around.failed
                    heard = note
                    val colour = port.ask()
                    if (turn == asked) learn(colour)
                }
            }
        } finally {
            isChanging = false
        }
    }

    /** What the line says of your colour. */
    fun says(slot: Int, you: String?): String {
        note?.let { return it }
        val title = ColourWords.title(slot)
        val known = known ?: return title
        val of = port?.crew
        val crew = of?.let { CrewWords.name(it, you) }
        return when {
            known.free.isEmpty() && of != null && crew != null && of.people.size >= FULL_CREW -> Copy.room.around.fullCrew(crew = crew)
            known.free.isEmpty() -> Copy.room.around.full
            // Not said where nothing can be changed: a server from before this.
            crew != null -> Copy.room.around.inCrew(colour = title, crew = crew)
            else -> title
        }
    }

    private companion object {
        /** The most people a crew has, and so how many colours its people can hold. */
        const val FULL_CREW = 12
    }
}
