// Which of the catalog's lines an ask reads (copy/asking.yaml), and a person as a face at full strength. A
// person is called by their whole name.

package crossy.ui.asks

import crossy.protocol.APIErrorCode
import crossy.protocol.Asker
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.ClueName
import crossy.protocol.CrewPerson
import crossy.protocol.Direction
import crossy.protocol.RoomColour
import crossy.protocol.isFilledIn
import crossy.ui.ArrivalFailure
import crossy.ui.CopyLists
import crossy.ui.FlareClue
import crossy.ui.GridSelection
import crossy.ui.RosterMember
import crossy.ui.copy.Copy
import crossy.ui.directionCode
import crossy.ui.prose

object AskWords {
    fun name(name: String?): String = name?.takeIf { it.isNotBlank() } ?: Copy.common.someone

    fun names(people: List<RosterMember>): String = CopyLists.names(people.map { name(it.displayName) })

    /** "36 Down". */
    fun label(clue: ClueName): String = Copy.solve.clueName(number = clue.number, direction = directionCode(clue.direction == Direction.ACROSS))

    /** Why nobody was asked (A10). None of them says anything of the person but that they cannot be asked. */
    fun refusal(failure: ArrivalFailure, name: String, isSoon: Boolean): String = when (failure.known) {
        APIErrorCode.RATE_LIMITED -> if (isSoon) Copy.asking.failed.soon(name = name) else Copy.asking.failed.often
        APIErrorCode.CANNOT_ASK -> Copy.asking.failed.person(name = name)
        else -> failure.plain
    }

    /** Why a press on home or on a notification led nowhere (A19). */
    fun whyNotIn(failure: ArrivalFailure): String = when (failure.known) {
        APIErrorCode.ASK_ENDED -> Copy.asking.ended
        APIErrorCode.DENIED -> Copy.common.removedByHost
        else -> failure.plain
    }

    private val ArrivalFailure.known: APIErrorCode? get() = code?.let(APIErrorCode::fromWire)
    private val ArrivalFailure.plain: String get() = if (code == null) Copy.common.errors.network else Copy.common.errors.unknown
}

/** The clue as the wire names it. */
internal val FlareClue.named: ClueName get() = ClueName(number, if (isAcross) Direction.ACROSS else Direction.DOWN)

internal val FlareClue.label: String get() = AskWords.label(named)

internal fun FlareClue.isFilledIn(filled: Set<Int>): Boolean = isFilledIn(cells, filled)

/** Where going to a clue puts the cursor: on its first empty square, or the first of a full one. */
internal fun FlareClue.entrance(filled: Set<Int>): GridSelection = GridSelection(cells.firstOrNull { it !in filled } ?: cells.first(), isAcross)

/** The puzzle's clues, by name and by square. */
class AskClues(private val across: List<FlareClue>, private val down: List<FlareClue>) {
    constructor(puzzle: ClientPuzzle) : this(puzzle.clues.across.of(isAcross = true), puzzle.clues.down.of(isAcross = false))

    fun of(name: ClueName): FlareClue? = side(name.direction == Direction.ACROSS).firstOrNull { it.number == name.number }

    fun at(cell: Int, isAcross: Boolean): FlareClue? = side(isAcross).firstOrNull { cell in it.cells }

    /** The word a held square is about (A1): the one through it the way the reader is going, or the only one it has. */
    fun held(cell: Int, isAcross: Boolean): FlareClue? = at(cell, isAcross) ?: at(cell, !isAcross)

    private fun side(isAcross: Boolean) = if (isAcross) across else down

    private companion object {
        fun List<Clue>.of(isAcross: Boolean) = filter { it.cellIndices.isNotEmpty() }.map { FlareClue(it.number, isAcross, it.prose, it.cellIndices) }
    }
}

/** A person as a face at full strength. Being away is no reason to be drawn faint where everybody is asked alike
 *  (A22). */
internal fun askFace(userId: String, name: String?, avatarUrl: String?, wireColor: String) = RosterMember(
    userId = userId, displayName = AskWords.name(name), wireColor = wireColor, avatarUrl = avatarUrl,
    isHost = false, isSpectator = false, connected = true, cursor = null,
)

internal fun CrewPerson.askFace(): RosterMember = askFace(userId, name, avatarUrl, RoomColour.wire(slot))

/** Somebody the room knows is drawn as the room draws them, so a colour changed since is the one shown. */
internal fun Asker.askFace(roster: List<RosterMember>): RosterMember {
    val known = roster.firstOrNull { it.userId == userId }
    return askFace(
        userId, known?.displayName?.takeIf { it.isNotBlank() } ?: name, known?.avatarUrl ?: avatarUrl,
        known?.wireColor ?: slot?.let(RoomColour::wire).orEmpty(),
    )
}
