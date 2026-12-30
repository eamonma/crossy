// Inviting a crew to the puzzle this room is solving (PROTOCOL.md section 12d, "Inviting a crew midway"), from the room's
// share sheet. A notification cannot be taken back, so the server hears of a press only once the time to undo it has
// passed, as with leaving a crew (CrewLeavings). When the app may not be here to say so later (it goes behind another, or
// the reader goes out of the room) the server hears at once. When the puzzle is over first it never does. The twin of
// apps/web/src/crews/inviting.ts and InviteCrew.tsx.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.crews.RoomPerson
import crossy.crews.crewsToInvite
import crossy.protocol.CrewAndPuzzle
import crossy.protocol.CrewBrief
import crossy.protocol.RoomCrew
import crossy.ui.RoomNotice
import crossy.ui.RoomNoticeModel
import crossy.ui.copy.Copy
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** A crew in the share sheet. */
internal data class CrewInviteRow(val crew: CrewBrief, val says: String, val line: String?, val stands: Stands) {
    enum class Stands {
        /** A press invites the crew. */
        OFFERED,

        /** Another crew's press is out. */
        RESTS,

        /** Pressed, and nobody has heard. Undo stands beside it. */
        HELD,
        SENDING,

        /** The puzzle is this crew's. */
        HAS,
    }
}

/** What the share sheet has of crews. */
internal data class CrewInvites(
    /** Said once over several crews. */
    val heading: String?,
    val rows: List<CrewInviteRow>,
    /** The reader may take the puzzle out of the crew that has it. */
    val canRemove: Boolean,
    /** What the last press came to, where the rows do not say. */
    val note: String?,
)

@Stable
class CrewInviteModel internal constructor(
    private val crews: CrewsModel,
    private val puzzle: CrewPuzzle,
    /** The crew the room was of as it was opened. */
    opened: RoomCrew?,
    /** The room's. The clock runs here. */
    private val scope: CoroutineScope,
    /** Everyone with a seat, and nobody until that is known. */
    private val people: () -> List<RoomPerson>,
    /** Solved or closed: there is nothing to invite anybody to. */
    private val isOver: () -> Boolean,
    /** The room's own place, which says what came of a press, and has the Undo, where the sheet is not there to. */
    private val notice: RoomNoticeModel,
) {
    private sealed interface Press {
        data object None : Press
        data class Held(val crew: CrewBrief) : Press
        data class Sending(val crew: CrewBrief) : Press

        /** The puzzle has a crew by it. [isFirst]: by somebody else's, which was before. */
        data class Done(val crewId: String, val isFirst: Boolean) : Press
    }

    private var press by mutableStateOf<Press>(Press.None)
    private var note by mutableStateOf<String?>(null)

    /** The crew the puzzle is in as far as is known, for somebody in it. */
    var crew by mutableStateOf(opened)
        private set

    /** The question before the puzzle is taken out of its crew. */
    internal var question by mutableStateOf<CrewQuestion?>(null)

    /** The puzzle is being taken out. */
    internal var isMoving by mutableStateOf(false)
        private set

    internal val you: String get() = crews.you

    private var clock: Job? = null

    /** Counts what is learnt of the room, so an answer from before a press does not undo what the press did. */
    private var turn = 0
    private var isOpen = false
    private var isBehind = false
    private var hasLeft = false

    /** What came of a press while the app was behind another. */
    private var owed: Pair<String, Boolean>? = null

    // MARK: What the sheet shows

    /** Null when there is nothing to do and nothing to say. */
    internal fun shown(): CrewInvites? {
        if (!crews.isOn || isOver()) return null
        val words = Copy.crews.invite
        crew?.let { has ->
            val done = press as? Press.Done
            // Nothing is said of a crew's puzzle to somebody who has been told, or can do nothing about it.
            if (done == null && !has.canRemovePuzzle) return null
            val isMine = done?.crewId == has.crewId && !done.isFirst
            val row = CrewInviteRow(
                has.brief, if (isMine) CrewWords.invited(has.brief, you) else CrewWords.isIn(puzzle.name, has.brief, you),
                if (done?.isFirst == true) words.first else words.body, CrewInviteRow.Stands.HAS,
            )
            return CrewInvites(null, listOf(row), has.canRemovePuzzle, note)
        }
        val going = (press as? Press.Held)?.crew ?: (press as? Press.Sending)?.crew
        val known = crews.known.map { it.brief }
        val ids = crewsToInvite(you, people(), null, known)
        // The one that was pressed stays whatever becomes of it, and Undo with it.
        val offered = known.filter { it.crewId in ids || it.crewId == going?.crewId }
        if (offered.isEmpty()) return note?.let { CrewInvites(null, emptyList(), canRemove = false, it) }
        val isOne = offered.size == 1
        val rows = offered.map { one ->
            val stands = when {
                going == null -> CrewInviteRow.Stands.OFFERED
                going.crewId != one.crewId -> CrewInviteRow.Stands.RESTS
                press is Press.Held -> CrewInviteRow.Stands.HELD
                else -> CrewInviteRow.Stands.SENDING
            }
            val says = if (one.crewId == going?.crewId) CrewWords.inviting(one, you) else CrewWords.invite(one, you)
            CrewInviteRow(one, says, words.body.takeIf { isOne }, stands)
        }
        return CrewInvites(words.body.takeUnless { isOne }, rows, canRemove = false, note)
    }

    /** The sheet is up: somebody else may have invited a crew. */
    internal fun opened() {
        isOpen = true
        notice.unkeep()
        if (!crews.isOn) return
        scope.launch { crews.reload() }
        scope.launch { read() }
    }

    /** The sheet has gone, and whatever was on Undo with it. What it said has been read. */
    internal fun closed() {
        isOpen = false
        note = null
        hold(false)
        // The room says it from here, for the time that is left to undo it, and while the server is hearing.
        val going = (press as? Press.Held)?.crew ?: (press as? Press.Sending)?.crew ?: return
        if (hasLeft) return
        notice.keep(CrewWords.inviting(going, you), onHeld = ::hold, onAway = ::send, onUndo = ::undo)
        if (press is Press.Sending) notice.keepTooLate()
    }

    // MARK: The press

    internal fun invite(crew: CrewBrief) {
        if (press is Press.Held || press is Press.Sending || this.crew != null || isMoving || isOver()) return
        note = null
        press = Press.Held(crew)
        startClock()
    }

    internal fun undo() {
        if (press !is Press.Held) return
        clock?.cancel()
        press = Press.None
        notice.unkeep()
    }

    /** A finger or the focus came onto the row, or went. The time does not run out under it. */
    internal fun hold(isHeld: Boolean) {
        if (press !is Press.Held || isHeld == (clock == null)) return
        clock?.cancel()
        clock = null
        if (!isHeld) startClock()
    }

    /** The puzzle is solved or closed. What was not sent never is: a finish has its own way to add a crew. */
    fun over() {
        undo()
        note = null
        question = null
    }

    fun inFront(isInFront: Boolean) {
        isBehind = !isInFront
        if (!isInFront) return send()
        owed?.let { (sentence, isFailure) -> notice.post(RoomNotice.ofCrews(sentence, isFailure)) }
        owed = null
    }

    /** The reader is out of the room, which is not Undo. */
    fun left() {
        hasLeft = true
        send()
        notice.unkeep()
    }

    private fun startClock() {
        clock = scope.launch {
            delay(crews.undoFor())
            send()
        }
    }

    private fun send() {
        val held = press as? Press.Held ?: return
        if (isOver()) return undo()
        press = Press.Sending(held.crew)
        notice.keepTooLate()
        crews.farewell { took(crews.port.inviteCrew(puzzle.gameId, held.crew.crewId), held.crew) }
        clock?.cancel()
    }

    private suspend fun took(answer: CrewsAnswer<CrewAndPuzzle>, meant: CrewBrief) {
        val join = when (answer) {
            is CrewsAnswer.Got -> crews.landed(answer.value.puzzleIn, puzzle.gameId, meant.crewId)
            is CrewsAnswer.Failed -> PuzzleJoin.Failed
        }
        turn += 1
        notice.unkeep()
        when (join) {
            is PuzzleJoin.Joined -> {
                has(join.crew, isFirst = false)
                tell(CrewWords.invited(join.crew.brief, you))
            }
            is PuzzleJoin.First -> {
                has(join.crew, isFirst = true)
                tell("${CrewWords.isIn(puzzle.name, join.crew.brief, you)} ${Copy.crews.invite.first}")
            }
            else -> {
                press = Press.None
                val why = CrewWords.notInvited((answer as? CrewsAnswer.Failed)?.failure, meant, you)
                note = why.takeIf { isOpen }
                tell(why, isFailure = true)
                // Another crew may have it.
                if (!hasLeft) scope.launch { read() }
            }
        }
        crews.reload()
    }

    private fun has(crew: RoomCrew, isFirst: Boolean) {
        this.crew = crew
        press = Press.Done(crew.crewId, isFirst)
    }

    /** Where the sheet is not there to say it. */
    private fun tell(sentence: String, isFailure: Boolean = false) {
        when {
            hasLeft -> crews.sayInFront(sentence, isFailure = isFailure)
            isOpen -> Unit
            isBehind -> owed = sentence to isFailure
            else -> notice.post(RoomNotice.ofCrews(sentence, isFailure))
        }
    }

    // MARK: The room

    private suspend fun read() {
        turn += 1
        val mine = turn
        val room = (crews.port.room(puzzle.gameId) as? CrewsAnswer.Got)?.value ?: return
        if (mine == turn) learn(room.crew)
    }

    private fun learn(next: RoomCrew?) {
        val held = press as? Press.Held
        if (next == null) {
            if (press is Press.Done) press = Press.None
        } else if (held != null) {
            // Somebody else has invited a crew under the reader's hand, so there is nothing to send.
            clock?.cancel()
            press = Press.Done(next.crewId, isFirst = next.crewId != held.crew.crewId)
            notice.unkeep()
        }
        crew = next
    }

    // MARK: The way out

    internal fun askToRemove() {
        question = crew?.let { CrewWords.askToRemove(puzzle, it.brief, you, isOn = true) }
    }

    /** The reader said yes. */
    internal fun confirm() {
        question = null
        val from = crew ?: return
        if (isMoving) return
        isMoving = true
        note = null
        crews.outliving {
            val failure = crews.takeOut(puzzle.gameId, from.crewId)
            isMoving = false
            turn += 1
            if (failure == null) {
                crew = null
                press = Press.None
            }
            val sentence = CrewWords.out(puzzle.name, failure)
            note = sentence.takeIf { isOpen }
            tell(sentence, isFailure = failure != null)
            crews.reload()
        }
    }
}
