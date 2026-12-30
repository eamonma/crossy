// Asking, and being asked, in one room (design/solve/ASKING.md). The composition root makes one for each room it
// opens and hands it down, so the room's screen, its quiet line and a pressed notification all speak to the same
// one. It asks the server through a port and never says anything of the person asked: a `204` is one quiet line,
// and there is no state between the press and that line (A9, A22). The twin of iOS AskRoomModel.

package crossy.ui.asks

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.AskedNotice
import crossy.protocol.ClueAsk
import crossy.protocol.ClueName
import crossy.protocol.Crew
import crossy.protocol.RoomAsks
import crossy.ui.ArrivalFailure
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RoomNotice
import crossy.ui.inplace.Place
import crossy.ui.RosterMember
import crossy.ui.copy.Copy
import crossy.ui.reactionNow
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** The room's routes, answered by the composition root with the REST client and by a test with a stand-in. */
interface AskPort {
    /** `GET /games/{id}/asks`. Null when nobody could say. */
    suspend fun waiting(): RoomAsks?

    /** `POST /games/{id}/asks`. [filled] is whether the clue is filled in on this app's live board. Null is asked. */
    suspend fun ask(userId: String, clue: ClueName, filled: Boolean?): ArrivalFailure?

    /** `POST /games/{id}/asks/visited`. Whether it arrived. */
    suspend fun visited(clue: ClueName, askedAt: String): Boolean

    /** `PATCH /games/{id}/asks`. Whether it was written. */
    suspend fun mute(muted: Boolean): Boolean
}

/** What the room knows as an ask lands. */
data class AskContext(val clues: AskClues, val filled: Set<Int>, val roster: List<RosterMember>, val isOngoing: Boolean)

@Stable
class AskRoomModel(
    private val port: AskPort,
    /** The room's: the line's own clock runs here. */
    private val scope: CoroutineScope,
    /** Where a visit is sent from. It outlives the room, which may be closing. */
    private val farewells: CoroutineScope = scope,
    private val clock: () -> Double = ::reactionNow,
    private val gameId: String = "",
    /** What the reader is done with, here and on home (A26). */
    private val dismissals: AskDismissals = AskDismissals(scope) { _, _, _ -> true },
) {
    /** The reader's crews, as home last had them (`GET /crews`). */
    var crews by mutableStateOf<List<Crew>>(emptyList())

    /** A guest has no phone that is told, so there is nothing to mute. */
    var hasPhone by mutableStateOf(true)

    /** The reader's own switch for this room. Null until it is known, and nothing offers to turn it. */
    var isMuted by mutableStateOf<Boolean?>(null)
        private set

    /** Where a pressed notification or home's card is to put the cursor (A18). */
    var landing by mutableStateOf<ClueName?>(null)
        private set

    /** As it was read and added to, what the reader is done with included. */
    private var all by mutableStateOf(AskBook())
    val book: AskBook get() = all.without { dismissals.isDone(it, gameId) }
    var line by mutableStateOf(AskLine())
        private set

    /** What the room says, in its clue bar. */
    var say: (RoomNotice) -> Unit = {}

    /** Somebody was asked: one light haptic. */
    var onAsked: () -> Unit = {}

    /** The room's switch was turned here, for home to have as well. */
    var onMuted: (Boolean) -> Unit = {}

    /** The reader has been on a clue asked about as it stood filled in, for home to have as well. */
    var onVisited: (ClueName, String) -> Unit = { _, _ -> }

    /** Whether a clue is filled in on the room's live board. Null for one it does not have. */
    var isFilled: (ClueName) -> Boolean? = { null }

    /** When this app last asked each person (A10). */
    private val askedAt = HashMap<String, Double>()
    private var read = 0
    private var arrivedInRead = emptyList<ClueAsk>()
    private var hasRead = false

    /** The clue the reader's cursor is on. */
    private var isOn: ClueName? = null

    /** The clues they have been on, with the latest ask of each. A read that was out meanwhile still has it. */
    private val visits = HashMap<ClueName, String>()
    private val unsent = LinkedHashSet<ClueName>()

    /** A clue arrived on and found filled in, until it is known whether it was when it was asked about. */
    private var arrivedFilled: ClueName? = null
    private var lineEnds: Job? = null

    // MARK: Asking

    /** One press, one request (A6). What comes of it is one line, the same whatever the person has done (A22). */
    suspend fun ask(person: RosterMember, clue: ClueName) {
        val now = clock()
        val had = askedAt[person.userId]
        askedAt[person.userId] = now
        val name = AskWords.name(person.displayName)
        val failure = port.ask(person.userId, clue, isFilled(clue))
        if (failure == null) {
            onAsked()
            say(RoomNotice.asked(name, clue))
            return
        }
        if (had == null) askedAt -= person.userId else askedAt[person.userId] = had
        say(RoomNotice.notAsked(AskWords.refusal(failure, name, isSoon = had != null && now - had < 60)))
    }

    // MARK: What waits

    /** After every `welcome` (A15). */
    suspend fun refresh() {
        read += 1
        val mine = read
        arrivedInRead = emptyList()
        for (clue in unsent.toList()) send(clue)
        val answer = port.waiting()
        if (mine != read) return
        if (answer == null) {
            arrivedFilled = null
            return
        }
        hasRead = true
        all = AskBook().replaced(answer.asks.filterNot { ask -> visits[ask.clue]?.let(ask::isGone) == true }, since = arrivedInRead)
        isMuted = answer.muted
        sayIfFilledSince()
    }

    // MARK: On a clue, and off it (A13)

    /** Where the reader's cursor is. Null as they leave the room. Going from a clue is what ends an ask about it that
     *  found it filled in. */
    fun stand(on: ClueName?) {
        val left = isOn
        if (on == left) return
        isOn = on
        line = line.stoodOn(on)
        timeLine()
        val (_, time) = left?.let(book::visited) ?: return
        all = all.visited(left)?.first ?: all
        arrivedInRead = arrivedInRead.filterNot { it.clue == left && it.wasFilled }
        visits[left] = time
        unsent += left
        onVisited(left, time)
        farewells.launch { send(left) }
    }

    private suspend fun send(clue: ClueName) {
        val time = visits[clue] ?: return
        if (port.visited(clue, time) && visits[clue] == time) unsent -= clue
    }

    /** Somebody asked while the room is open (A14). Answers what a screen reader says, null when there is nothing to
     *  say. */
    fun receive(notice: AskedNotice, room: AskContext): String? {
        val ask = notice.ask(room.roster)
        arrivedInRead = arrivedInRead + ask
        all = all.added(ask)
        val clue = room.clues.of(notice.clue)
        if (!room.isOngoing || clue == null || (!notice.wasFilled && clue.isFilledIn(room.filled))) return null
        val person = ask.by.askFace(room.roster)
        line = line.arrived(clue, person, clock())
        timeLine()
        return Copy.asking.askedClue(names = person.displayName, label = clue.label, clue = clue.text)
    }

    /** The puzzle is over: every mark and line goes (A13). */
    fun end() {
        lineEnds?.cancel()
        dismissals.send(gameId)
        line = line.cleared()
        all = AskBook()
    }

    // MARK: Dismissing (A26)

    /** Done with a clue, answered or not. It is gone from everywhere at once, and the server hears once the message with
     *  Undo has gone. */
    fun dismiss(clue: ClueName) {
        val asks = book.asks.filter { it.clue == clue }
        val (rest, gone) = line.dismissed(clue)
        line = rest
        timeLine()
        dismissals.dismiss(asks, gameId, Place.Room(gameId)) {
            line = line.restored(gone)
            timeLine()
        }
    }

    /** They leave the room. What was dismissed in it can still be undone, by whoever comes back in time. */
    fun leave() = stand(null)

    // MARK: The line

    fun freeLine(isFree: Boolean) {
        line = line.seen(isFree, clock())
        timeLine()
    }

    /** A key, or a press on the board (A25). */
    fun act() {
        line = line.acted(isOn, clock())
        timeLine()
    }

    fun openLine() {
        line = line.opened()
    }

    /** The marks as they stand on the board. */
    fun keepLine(marks: Map<ClueName, AskMark>) {
        line = line.kept(marks)
        timeLine()
    }

    fun lineAction(selection: GridSelection, filled: Set<Int>): AskLine.Action = line.action(selection, filled, clock())

    fun pressLine(selection: GridSelection, filled: Set<Int>): GridSelection? {
        val (next, target) = line.pressed(selection, filled, clock()) ?: return null
        line = next
        timeLine()
        return target
    }

    private fun timeLine() {
        lineEnds?.cancel()
        val ends = line.ends ?: return
        lineEnds = scope.launch {
            delay(((ends - clock()).coerceAtLeast(0.0) * 1000).toLong() + 20)
            line = line.expired(clock())
        }
    }

    // MARK: Arriving on a clue

    /** The app pressed its way here by an ask (A18). The room puts the cursor there once it has a board. */
    fun land(on: ClueName) {
        landing = on
    }

    /** Where the cursor goes, and the clue where it is filled in. Null when nothing waits to land, or the puzzle has
     *  no such clue. */
    fun takeLanding(clues: AskClues, filled: Set<Int>): Landing? {
        val clue = landing ?: return null
        landing = null
        val entry = clues.of(clue) ?: return null
        return Landing(entry.entrance(filled), entry.takeIf { it.isFilledIn(filled) })
    }

    data class Landing(val at: GridSelection, val filled: FlareClue?)

    /** They came by an ask and the clue is filled in. That is said only of one filled in since (A19), which the
     *  room's own read knows. */
    fun arrivedOnFilled(clue: ClueName) {
        arrivedFilled = clue
        if (hasRead) sayIfFilledSince()
    }

    private fun sayIfFilledSince() {
        val clue = arrivedFilled ?: return
        arrivedFilled = null
        if (clue !in visits && !book.waitsFilled(clue)) say(RoomNotice.clueFilledIn(clue))
    }

    // MARK: Mute

    /** The switch moves with the finger, and back if it was not written. */
    suspend fun mute(muted: Boolean) {
        val was = isMuted ?: return
        if (was == muted) return
        isMuted = muted
        if (port.mute(muted)) onMuted(muted) else if (isMuted == muted) isMuted = was
    }

    /** Muted from home or from a notification. */
    fun wasMuted(muted: Boolean) {
        isMuted = muted
    }
}
