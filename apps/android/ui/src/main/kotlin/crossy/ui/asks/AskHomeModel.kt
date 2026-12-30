// Being asked, on home (design/solve/ASKING.md A18 to A21): the one read, `GET /asks`, while a person looks at
// home, the way into a room by an ask, and muting a room. A card that arrives waits for the page to be at its top
// with no finger on it, as an invitation's does. The twin of iOS AskHomeModel.

package crossy.ui.asks

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.AskedRoom
import crossy.protocol.Asks
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.ui.ArrivalFailure
import crossy.ui.RosterMember
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewWords
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** `GET /asks`: what waits with its tag, or that nothing changed. */
sealed interface AsksAnswer {
    data class Listed(val asks: Asks, val tag: String?) : AsksAnswer
    data object Unchanged : AsksAnswer
}

interface AskHomePort {
    /** Null when nobody could say. */
    suspend fun asks(tag: String?): AsksAnswer?

    /** `POST /games/{id}/asks/join`. Null is in. */
    suspend fun join(gameId: String): ArrivalFailure?
    suspend fun mute(muted: Boolean, gameId: String): Boolean
}

@Stable
class AskHomeModel(
    private val port: AskHomePort,
    private val scope: CoroutineScope,
    /** Milliseconds. */
    private val now: () -> Long = System::currentTimeMillis,
    /** What the reader is done with, here and in a room (A26). */
    private val dismissals: AskDismissals = AskDismissals(scope) { _, _, _ -> true },
) {
    /** The rooms on the page, the room asked in last first, with what the reader is done with. */
    private var drawn by mutableStateOf<List<AskedRoom>>(emptyList())

    /** As drawn. */
    val rooms: List<AskedRoom> get() = drawn.undismissed()

    /** The rooms with a press out. */
    var busy by mutableStateOf<Set<String>>(emptySet())
        private set

    /** Into a room, on a clue. */
    var onOpen: (String, ClueName) -> Unit = { _, _ -> }

    /** Where what a press came to is said: on the note itself. Somebody who pressed a notification pressed nothing on
     *  the page, and is told in its heading. */
    val places: Places get() = dismissals.places

    /** The rooms something waits in, each time they are read: a notification of any other is out of date. */
    var onRead: (Set<String>) -> Unit = {}
    var onMuted: (String, Boolean) -> Unit = { _, _ -> }

    /** The page is scrolled to its top. */
    var isAtTop = true
        set(value) {
            val was = field
            field = value
            if (value && !was) settle()
        }

    private var latest = emptyList<AskedRoom>()
    private var tag: String? = null

    /** The clues the reader has been on in each room, with the latest ask of each: a read that was out as they left
     *  the room still has it. */
    private val visits = HashMap<String, HashMap<ClueName, String>>()
    private var pressedAt: Long? = null
    private var isHome = false
    private var isFront = false
    private var isSignedIn = false
    private var hasRead = false
    private var reading = 0
    private var looking: Job? = null
    private var settling: Job? = null

    // MARK: Where the person is

    /** Nobody reads before somebody has signed in, a guest included. */
    fun account(isSignedIn: Boolean) {
        if (isSignedIn == this.isSignedIn) return
        this.isSignedIn = isSignedIn
        if (!isSignedIn) {
            drawn = emptyList()
            dismissals.forget()
            latest = emptyList()
            tag = null
            busy = emptySet()
            hasRead = false
            visits.clear()
            reading += 1
        }
        look()
    }

    fun stand(isHome: Boolean) {
        if (isHome == this.isHome) return
        this.isHome = isHome
        look()
    }

    fun inFront(isFront: Boolean) {
        if (isFront == this.isFront) return
        this.isFront = isFront
        // It may not be back, so nothing is left to undo.
        if (!isFront) dismissals.send()
        look()
    }

    /** A hand is on the page. Only when, never what. */
    fun pressed() {
        pressedAt = now()
    }

    /** Read now and every 30 seconds, for as long as home is looked at. */
    private fun look() {
        looking?.cancel()
        if (!isHome || !isFront || !isSignedIn) return settle()
        looking = scope.launch {
            while (true) {
                read()
                delay(EVERY_MS)
            }
        }
    }

    suspend fun read() {
        if (!isSignedIn) return
        reading += 1
        val mine = reading
        val answer = port.asks(tag) as? AsksAnswer.Listed ?: return
        if (mine != reading) return
        tag = answer.tag
        latest = answer.asks.rooms.unvisited()
        onRead(latest.undismissed().map { it.face.gameId }.toSet())
        settle()
        hasRead = true
    }

    /** They have been on a clue in the room, and what was asked about it as it stood filled in is over (A13). */
    fun visited(clue: ClueName, askedAt: String, gameId: String) {
        visits.getOrPut(gameId, ::HashMap)[clue] = askedAt
        drawn = drawn.unvisited()
        latest = latest.unvisited()
    }

    private fun List<AskedRoom>.unvisited(): List<AskedRoom> = mapNotNull { room ->
        val been = visits[room.face.gameId].orEmpty()
        room.without { ask -> been[ask.clue]?.let(ask::isGone) == true }
    }

    private fun List<AskedRoom>.undismissed(): List<AskedRoom> = mapNotNull { room -> room.without { dismissals.isDone(it, room.face.gameId) } }

    /** Null where nothing is left. */
    private fun AskedRoom.without(isOver: (ClueAsk) -> Boolean): AskedRoom? =
        if (asks.none(isOver)) this else asks.filterNot(isOver).takeIf { it.isNotEmpty() }?.let { copy(asks = it) }

    // MARK: Dismissing (A26)

    /** Done with everything that waits in a room, answered or not. Several notes have an Undo each, wherever the person
     *  goes meanwhile. */
    fun dismiss(room: AskedRoom) = dismissals.dismiss(room.asks, room.face.gameId, Place.Note(room.face.gameId), leavesRoom = true)

    /** What was read is drawn, unless that would move the page under a finger. */
    private fun settle() {
        settling?.cancel()
        if (drawn == latest) return
        val isLookedAt = isHome && isFront && hasRead
        val isStill = pressedAt?.let { now() - it >= STILL_MS } ?: true
        if (!isLookedAt || (isAtTop && isStill)) {
            drawn = latest
        } else if (isAtTop) {
            settling = scope.launch {
                delay(STILL_MS)
                settle()
            }
        }
    }

    // MARK: Into a room (A18, A19)

    /** A card's line, on its newest clue. */
    suspend fun press(room: AskedRoom) {
        open(room.face.gameId, room.asks.firstOrNull()?.clue ?: return, Place.Note(room.face.gameId))
    }

    /** Pressing a notification. The same for somebody with a seat and somebody without one. */
    suspend fun open(gameId: String, clue: ClueName) = open(gameId, clue, Place.Heading)

    private suspend fun open(gameId: String, clue: ClueName, pressed: Place) {
        if (gameId in busy) return
        busy = busy + gameId
        val failure = try {
            port.join(gameId)
        } finally {
            busy = busy - gameId
        }
        if (failure == null) onOpen(gameId, clue) else places.post(AskWords.whyNotIn(failure), pressed, isFailure = true)
        read()
    }

    // MARK: Mute (A21)

    suspend fun mute(muted: Boolean, gameId: String) {
        if (!port.mute(muted, gameId)) return places.post(Copy.common.errors.network, Place.Note(gameId), isFailure = true)
        wasMuted(muted, gameId)
        onMuted(gameId, muted)
        if (muted) places.post(Copy.asking.mute.muted, Place.Note(gameId))
    }

    /** Muted in the room itself, or from its notification. */
    fun wasMuted(muted: Boolean, gameId: String) {
        // The next read says so too, and is not to be told that nothing changed.
        tag = null
        fun List<AskedRoom>.turned() = map { if (it.face.gameId == gameId) it.copy(muted = muted) else it }
        drawn = drawn.turned()
        latest = latest.turned()
    }

    companion object {
        /** Between two reads while a person looks at home. */
        const val EVERY_MS = 30_000L

        /** After a finger, before anything moves under it. */
        const val STILL_MS = 1_000L
    }
}

/** Whoever asked, the latest first, each once. */
internal val AskedRoom.people: List<RosterMember> get() = asks.distinctBy { it.by.userId }.map { it.by.askFace(emptyList()) }

private val AskedRoom.oneClue: ClueName? get() = asks.map { it.clue }.distinct().singleOrNull()

/** `asking.asked` for one clue, `asking.home.many` for more (A20). */
internal val AskedRoom.line: String
    get() {
        val names = AskWords.names(people)
        val clue = oneClue ?: return Copy.asking.home.many(names = names, count = asks.map { it.clue }.distinct().size)
        return Copy.asking.asked(names = names, label = AskWords.label(clue))
    }

/** The clue's own words, where there is one clue. */
internal val AskedRoom.words: String? get() = if (oneClue == null) null else asks.first().text.takeIf { it.isNotBlank() }

/** The room's own name, or its puzzle's. */
internal val AskedRoom.called: String get() = name?.takeIf { it.isNotBlank() } ?: CrewWords.puzzle(face)

/** What home draws of the asks beside its rooms (A20). */
internal data class AskedOnHome(
    /** The rooms with a card of their own on the shelf, which says it. */
    val onCards: Map<String, AskedRoom>,
    /** The rest: rooms the reader is not in, and any of theirs too far down to be on the page yet. */
    val own: List<AskedRoom>,
) {
    companion object {
        /** [shelf] is null until the rooms have been read: a card for a room that is about to have its own would come
         *  and go. */
        fun of(rooms: List<AskedRoom>, shelf: Set<String>?): AskedOnHome {
            val (on, off) = rooms.partition { shelf != null && it.face.gameId in shelf }
            return AskedOnHome(on.associateBy { it.face.gameId }, off.filter { !it.inRoom || shelf != null })
        }
    }
}
