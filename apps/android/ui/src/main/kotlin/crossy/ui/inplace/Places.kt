// What is being said and where it stands (apps/ios/DESIGN.md section 4, "In place"). A message belongs to a place and
// not to a queue: whatever was pressed says what came of the press, so three things pressed fast are three messages,
// each with its own Undo and its own time. The time runs wherever the person goes, and the message is there if they
// come back within it. What nothing was pressed for, or whose place has gone, is said in the heading of the page the
// person is on, which in a room is the clue bar. The twin of iOS Places.

package crossy.ui.inplace

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.ClueName
import crossy.ui.RoomCalled
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Where a message stands. */
sealed interface Place {
    /** The note under a room's card on Rooms, or the card of its own of a room the reader is not in. By game. */
    data class Note(val gameId: String) : Place

    /** A crew's picture on Rooms. */
    data class Crew(val crewId: String) : Place

    /** An invitation, and one that was put off, further down the page. */
    data class Invitation(val id: String) : Place
    data class Passed(val id: String) : Place

    /** Something Rooms says once about a crew. */
    data class Notice(val id: String) : Place

    /** On a crew's page: a puzzle, one being made, the way to older ones, and the switch for invitations. */
    data class Puzzle(val gameId: String) : Place
    data class Making(val waitingRoomId: String) : Place
    data class Older(val crewId: String) : Place
    data class Invitations(val crewId: String) : Place

    /** The button that gives a watcher a seat, by game. */
    data class JoinIn(val gameId: String) : Place

    /** What a room itself says, by game: its clue bar. */
    data class Room(val gameId: String) : Place

    /** A crew that is about to be invited to a room's puzzle, by game: the room's clue bar too. */
    data class Inviting(val gameId: String) : Place

    /** That a room's board is full and wrong, by game: the room's clue bar too. */
    data class FullBoard(val gameId: String) : Place

    /** The heading of whatever page the person is on. */
    data object Heading : Place

    /** An invite to a room that waits while the person is somewhere else: the heading too, wherever they are. */
    data object HeldInvite : Place
}

data class PlaceMessage(
    val id: Int,
    val text: String,
    val hasUndo: Boolean = false,
    val isFailure: Boolean = false,
    /** Undo stands where it stood, and does nothing more. */
    val isTooLate: Boolean = false,
    /** The room was called and somebody of it is away: their faces stand with the words. */
    val called: RoomCalled? = null,
    /** The clue somebody is done with, for its row in the clue list. */
    val clue: ClueName? = null,
    /** What to press instead of Undo: where the message leads. */
    val way: String? = null,
    /** What it says is over and done with, so a room's clue keeps its bar and only the button is there. */
    val standsAside: Boolean = false,
    /** Its button does more than lead somewhere, so a small one is the words again and not the button. */
    val opensFirst: Boolean = false,
    /** Its button is held, and a short press on it does nothing. */
    val isHeld: Boolean = false,
) {
    val hasButton: Boolean get() = hasUndo || way != null
}

@Stable
class Places(
    private val scope: CoroutineScope,
    /** How long something to press, meant to stand for so many milliseconds, stands for whoever is reading now. */
    private val stands: (Long) -> Long = { it },
    /** Tells a screen reader. */
    private val announce: (String) -> Unit = {},
) {
    /** Who says how long a message stands. */
    sealed interface Time {
        data class Millis(val ms: Long) : Time

        /** As long as a message of its kind stands where nothing says. */
        data object Usual : Time

        /** Its owner's, which ends the message, and is told of a finger on it. */
        class Owners(val held: (Boolean) -> Unit) : Time
    }

    /** What can be on a message, and stops its time. [COVER] is another message over it, and [ASIDE] is somebody's line
     *  where the message stands. */
    enum class Hold { FINGER, FOCUS, COVER, ASIDE }

    var said by mutableStateOf<Map<Place, PlaceMessage>>(emptyMap())
        private set

    /** Places whose thing is gone, and whose room on the page is kept until the page next moves. */
    var spent by mutableStateOf<Set<Place>>(emptySet())
        private set

    private class Ends(
        val time: Time,
        /** What the button does: Undo, or where the message leads. */
        val act: (() -> Unit)?,
        val gone: (() -> Unit)?,
        /** The thing went as this was said, and leaves its room behind. */
        val leavesRoom: Boolean,
    ) {
        val holds = HashSet<Hold>()
        var clock: Job? = null
    }

    private val ends = HashMap<Place, Ends>()
    private var count = 0

    /** Say this in this place. [gone] is called once, as the message goes by any way but its button. A newer message in
     *  the same place ends the one before, and what that one could undo is done. */
    fun post(
        text: String, at: Place = Place.Heading, isFailure: Boolean = false, time: Time = Time.Usual, leavesRoom: Boolean = false,
        standsAside: Boolean = false, called: RoomCalled? = null, clue: ClueName? = null, gone: (() -> Unit)? = null, undo: (() -> Unit)? = null,
    ) = say(PlaceMessage(++count, text, hasUndo = undo != null, isFailure = isFailure, called = called, clue = clue, standsAside = standsAside), at, Ends(time, undo, gone, leavesRoom))

    /** The same with somewhere to go in place of Undo. */
    fun lead(text: String, way: String, at: Place, ms: Long, onWay: () -> Unit) =
        say(PlaceMessage(++count, text, way = way), at, Ends(Time.Millis(ms), onWay, null, leavesRoom = false))

    /** The same in a place of its own, for as long as whoever says it does not withdraw it. [isHeld]: the button asks
     *  other people, so it is held. */
    fun offer(text: String, way: String, at: Place, isHeld: Boolean = false, gone: () -> Unit, onWay: () -> Unit) =
        say(PlaceMessage(++count, text, way = way, opensFirst = true, isHeld = isHeld), at, Ends(Time.Owners {}, onWay, gone, leavesRoom = false))

    /** Whoever the button asks has come, or the last of them has gone. */
    fun isHeld(place: Place, isHeld: Boolean) {
        val now = said[place] ?: return
        if (now.isHeld != isHeld) said = said + (place to now.copy(isHeld = isHeld))
    }

    private fun say(message: PlaceMessage, at: Place, of: Ends) {
        val before = ends[at]
        before?.clock?.cancel()
        spent = spent - at
        ends[at] = of
        said = said + (at to message)
        before?.gone?.invoke()
        announce(message.text)
        run(at)
        cover()
    }

    /** A finger or the focus is on the message, or has gone from it. Its time starts again then. */
    fun hold(place: Place, isHeld: Boolean, by: Hold) {
        val one = ends[place] ?: return
        val was = one.holds.isEmpty()
        if (!(if (isHeld) one.holds.add(by) else one.holds.remove(by))) return
        val isFree = one.holds.isEmpty()
        if (isFree == was) return
        if (one.time is Time.Owners) return one.time.held(!isFree)
        if (isFree) run(place) else one.clock?.cancel()
    }

    /** The button beside the words. */
    fun press(place: Place) {
        val act = ends[place]?.act ?: return
        if (said[place]?.isTooLate != false) return
        take(place)
        act()
    }

    /** The message is over: its time is up, or it was put away. */
    fun finish(place: Place) {
        val one = ends[place] ?: return
        take(place)
        if (one.leavesRoom) spent = spent + place
        one.gone?.invoke()
    }

    /** The message goes, and nobody is told: whoever said it knows. */
    fun withdraw(place: Place) {
        if (place in said) take(place)
    }

    fun tooLate(place: Place) {
        val message = said[place] ?: return
        if (!message.isTooLate) said = said + (place to message.copy(isTooLate = true))
    }

    /** What was pressed is not on the page any more, so its heading says it for the time that is left. */
    fun moveToHeading(place: Place) {
        val message = said[place] ?: return
        val one = ends[place] ?: return
        finish(Place.Heading)
        one.clock?.cancel()
        ends -= place
        ends[Place.Heading] = Ends(one.time, one.act, one.gone, leavesRoom = false)
        said = said - place + (Place.Heading to message)
        run(Place.Heading)
    }

    /** Another press on the same thing: why the last one failed is over. */
    fun again(place: Place) {
        if (said[place]?.isFailure == true) finish(place)
    }

    private fun take(place: Place) {
        ends.remove(place)?.clock?.cancel()
        said = said - place
        cover()
    }

    /** Whoever cannot see Undo has no time to press it. */
    private fun cover() {
        for (place in said.keys.toList()) if (place is Place.Inviting) hold(place, heading(place.gameId)?.first != place, Hold.COVER)
    }

    /** The page is moving under the person's own finger, or is being left: what was kept can close now. */
    fun pageMoved() {
        if (spent.isNotEmpty()) spent = emptySet()
    }

    /** The app goes behind another and may not be back, so nothing that waits on Undo waits any longer. */
    fun appLeaves() {
        // Whoever keeps the time themselves hears of it themselves.
        for ((place, one) in ends.toMap()) if (one.act != null && one.gone != null && one.time !is Time.Owners) finish(place)
    }

    /** Whoever these were said to has signed out. */
    fun forget() {
        for (place in said.keys.toList()) finish(place)
        spent = emptySet()
    }

    /** The place of a thing that is gone still has its room on the page. */
    fun isKept(place: Place): Boolean = place in spent || (place in said && ends[place]?.leavesRoom == true)

    /** Something is said here, or was and has left its room. */
    fun stands(place: Place): Boolean = place in said || place in spent

    /** What the heading of a page says. In a room that is the clue bar, which the room's own things share. */
    fun heading(gameId: String?): Pair<Place, PlaceMessage>? =
        (listOf(Place.Heading, Place.HeldInvite) + if (gameId == null) emptyList() else listOf(Place.Room(gameId), Place.Inviting(gameId), Place.FullBoard(gameId)))
            .mapNotNull { place -> said[place]?.let { place to it } }.maxByOrNull { it.second.id }

    private fun run(place: Place) {
        val one = ends[place] ?: return
        val message = said[place] ?: return
        val ms = when (val time = one.time) {
            is Time.Owners -> return
            is Time.Millis -> time.ms
            Time.Usual -> if (message.hasUndo) UNDO_MS else if (message.isFailure) FAILURE_MS else PLAIN_MS
        }
        one.clock?.cancel()
        // Words alone were spoken as they came, and are over what was pressed for no longer than anybody's.
        val time = if (message.hasButton || message.called != null) stands(ms) else ms
        one.clock = scope.launch {
            delay(time)
            finish(place)
        }
    }

    companion object {
        const val UNDO_MS = 8_000L
        const val FAILURE_MS = 5_000L
        const val PLAIN_MS = 3_000L

        /** [now] with those of [was] that have gone and whose place is kept, each after the neighbour it stood after. */
        fun <T> keeping(was: List<T>, now: List<T>, isKept: (T) -> Boolean): List<T> {
            val all = now.toMutableList()
            was.forEachIndexed { i, one ->
                if (one in all || !isKept(one)) return@forEachIndexed
                val before = was.subList(0, i).lastOrNull { it in all }
                all.add(if (before == null) 0 else all.indexOf(before) + 1, one)
            }
            return all
        }
    }
}
