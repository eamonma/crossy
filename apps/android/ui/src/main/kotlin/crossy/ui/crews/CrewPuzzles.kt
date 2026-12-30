// A puzzle joining a crew and being taken out of one (PROTOCOL.md section 12d, "Adding a puzzle", "Inviting a crew midway"
// and "Taking a puzzle out"), for every place that does either: a room's share sheet, a finish, the form that makes a crew,
// New game and a crew's page.
// Whatever was pressed, what became of the puzzle is said, and that is worked out here once. The twin of iOS
// CrewPuzzles.

package crossy.ui.crews

import crossy.protocol.APIErrorCode
import crossy.protocol.AddPeopleRequest
import crossy.protocol.CrewBrief
import crossy.protocol.GameEnding
import crossy.protocol.GameView
import crossy.protocol.PuzzleIn
import crossy.protocol.RoomCrew
import crossy.ui.copy.Copy

/** What a finish needs of the room it is in: its crew, and who was there for the solve. */
data class CrewRoom(
    /** Null for none, and for one the reader is not in: they are not told that there is one. */
    val crew: RoomCrew? = null,
    /** When each person took their seat, by user id. */
    val joinedAt: Map<String, String> = emptyMap(),
    /** The puzzle was solved when this was read. Before that there may be more to know. */
    val isOver: Boolean = true,
) {
    companion object {
        fun of(view: GameView) = CrewRoom(view.crew, view.members.associate { it.userId to it.joinedAt }, isOver = view.ending is GameEnding.Completed)
    }
}

/** A puzzle, as a sentence names it. */
data class CrewPuzzle(val gameId: String, val name: String)

/** What became of a puzzle that was to join a crew. */
internal sealed interface PuzzleJoin {
    /** It is in that crew. */
    data class Joined(val crew: RoomCrew) : PuzzleJoin

    /** Another press was first, and put it in another of the reader's crews. */
    data class First(val crew: RoomCrew) : PuzzleJoin

    /** It is in the crew it was in before. */
    data class Was(val crew: RoomCrew) : PuzzleJoin

    /** It was not added. The server does not say why, and it would not be another time either: another crew may have
     *  it, which the reader is not told. */
    data object Not : PuzzleJoin

    /** Nobody answered, or the server refused. Another press may do it. */
    data object Failed : PuzzleJoin

    /** It cannot be known. */
    data object Unknown : PuzzleJoin
}

/** Add a solved puzzle to a crew, and do nothing else. */
internal suspend fun CrewsModel.add(puzzle: CrewPuzzle, crewId: String): PuzzleJoin =
    when (val answer = port.addPeople(crewId, AddPeopleRequest(puzzle.gameId, emptyList()))) {
        is CrewsAnswer.Got -> landed(answer.value.puzzleIn, puzzle.gameId, meant = crewId)
        is CrewsAnswer.Failed -> PuzzleJoin.Failed
    }

/** What an answer says of a room's puzzle that was meant for a crew. [was] is the crew that had it before. */
internal suspend fun CrewsModel.landed(answer: PuzzleIn, gameId: String, meant: String, was: String? = null): PuzzleJoin {
    val puzzleIn = if (answer != PuzzleIn.Unsaid) answer else when (val room = port.room(gameId)) {
        is CrewsAnswer.Got -> room.value.crew?.let(PuzzleIn::InCrew) ?: PuzzleIn.Nowhere
        is CrewsAnswer.Failed -> PuzzleIn.Unsaid
    }
    return when (puzzleIn) {
        PuzzleIn.Unsaid -> PuzzleJoin.Unknown
        PuzzleIn.Nowhere -> PuzzleJoin.Not
        is PuzzleIn.InCrew -> if (puzzleIn.crew.crewId == was) PuzzleJoin.Was(puzzleIn.crew) else {
            moved(gameId, puzzleIn.crew.crewId, isOut = false)
            if (puzzleIn.crew.crewId == meant) PuzzleJoin.Joined(puzzleIn.crew) else PuzzleJoin.First(puzzleIn.crew)
        }
    }
}

/** Take a puzzle out of a crew. Answers why it is still there, or null. */
internal suspend fun CrewsModel.takeOut(gameId: String, crewId: String): CrewsFailure? =
    when (val answer = port.removePuzzle(gameId, crewId)) {
        is CrewsAnswer.Failed -> answer.failure
        is CrewsAnswer.Got -> null.also { moved(gameId, crewId, isOut = true) }
    }

/** Choosing the next puzzle adds this one, and the finish has gone by the time there is an answer. */
internal fun CrewsModel.addOnTheWay(puzzle: CrewPuzzle, crew: CrewBrief) = outliving {
    say(add(puzzle, crew.crewId), puzzle, crew)
    reload()
}

/** Say over the tabs what became of a puzzle, with Undo where the reader's own press put it there. */
internal fun CrewsModel.say(join: PuzzleJoin, puzzle: CrewPuzzle, meant: CrewBrief) {
    val text = CrewWords.said(join, puzzle.name, meant, you) ?: return
    when (join) {
        is PuzzleJoin.Joined -> if (join.crew.canRemovePuzzle) say(CrewMessage(text, added = CrewMessage.Added(puzzle, join.crew.crewId))) else say(text, CrewMessage.Stands.NEWS)
        PuzzleJoin.Not, PuzzleJoin.Failed -> say(text)
        else -> say(text, CrewMessage.Stands.NEWS)
    }
}

/** Undo was pressed on a line. */
suspend fun CrewsModel.undo(message: CrewMessage) {
    message.undo?.let { return undo(it) }
    val added = message.added ?: return
    dismissMessage()
    val failure = takeOut(added.puzzle.gameId, added.crewId)
    sayOut(added.puzzle.name, failure)
    reload()
}

/** Say over the tabs that a puzzle is out of its crew, or is still there. */
internal fun CrewsModel.sayOut(puzzle: String, failure: CrewsFailure?) =
    if (failure == null) say(CrewWords.out(puzzle, null), CrewMessage.Stands.NEWS) else say(CrewWords.out(puzzle, failure))

// MARK: - Words

/** The most names a button says. The question over it, or the crew itself, says the rest. */
private const val NAMES_ON_A_BUTTON = 3

/** A sentence with a crew in it, in the words for what the crew is called: its name, its other people's names, or
 *  neither where nobody else is in it. */
private inline fun <T> CrewBrief.inWords(you: String, named: (String) -> T, unnamed: (String) -> T, alone: () -> T): T {
    name?.let { return named(it) }
    return if (people.any { it.userId != you }) unnamed(CrewWords.name(this, you)) else alone()
}

internal fun CrewWords.askToAdd(puzzle: String, crew: CrewBrief, you: String): String = with(Copy.crews.finish.puzzle) {
    crew.inWords(you, { title(puzzle = puzzle, crew = it) }, { titleUnnamed(puzzle = puzzle, crew = it) }) { titleMany(puzzle = puzzle) }
}

private fun CrewWords.othersOnAButton(crew: CrewBrief, you: String): String =
    people(crew.people.map { it.userId }.filter { it != you }, calledInCrew(crew.people), max = NAMES_ON_A_BUTTON)

/** The button. A crew nobody named says two of its people and counts the rest. */
internal fun CrewWords.addTo(crew: CrewBrief, you: String): String = with(Copy.crews.finish.puzzle) {
    crew.inWords(you, { add(crew = it) }, { addUnnamed(crew = othersOnAButton(crew, you)) }) { add(crew = name(crew, you)) }
}

/** The button that invites a crew midway. Nobody is offered a crew of themselves alone, here and below. */
internal fun CrewWords.invite(crew: CrewBrief, you: String): String = with(Copy.crews.invite) {
    crew.name?.let { action(crew = it) } ?: actionUnnamed(crew = othersOnAButton(crew, you))
}

internal fun CrewWords.inviting(crew: CrewBrief, you: String): String = with(Copy.crews.invite) {
    crew.name?.let { inviting(crew = it) } ?: invitingUnnamed(crew = name(crew, you))
}

internal fun CrewWords.invited(crew: CrewBrief, you: String): String = with(Copy.crews.invite) {
    crew.name?.let { invited(crew = it) } ?: invitedUnnamed(crew = name(crew, you))
}

/** Why a crew was not invited, where the reader can do something about it. [failure] is null where the server said no
 *  more than that another crew has the puzzle. */
internal fun CrewWords.notInvited(failure: CrewsFailure?, crew: CrewBrief, you: String): String {
    val plain = with(Copy.crews.invite) { crew.name?.let { failed(crew = it) } ?: failedUnnamed(crew = name(crew, you)) }
    return when (val why = failure?.why) {
        // The crew's day or the reader's hour is full, which has words of its own.
        CrewsFailure.Why.Busy -> Copy.crews.newGame.tooMany
        CrewsFailure.Why.Offline, CrewsFailure.Why.SignedOut -> whyNot(failure)
        is CrewsFailure.Why.Code -> if (why.code == APIErrorCode.GAME_ENDED || why.code == APIErrorCode.CREW_NOT_FOUND) whyNot(failure) else plain
        else -> plain
    }
}

internal fun CrewWords.isIn(puzzle: String, crew: CrewBrief, you: String): String = with(Copy.crews.finish.puzzle) {
    crew.inWords(you, { joined(puzzle = puzzle, crew = it) }, { joinedUnnamed(puzzle = puzzle, crew = it) }) { joinedAlone(puzzle = puzzle) }
}

internal fun CrewWords.notAdded(puzzle: String, crew: CrewBrief, you: String): String = with(Copy.crews.finish.puzzle) {
    crew.inWords(you, { failed(puzzle = puzzle, crew = it) }, { failedUnnamed(puzzle = puzzle, crew = it) }) { Copy.common.errors.unknown }
}

internal fun CrewWords.out(puzzle: String, failure: CrewsFailure?): String =
    if (failure == null) Copy.crews.said.puzzleRemoved(puzzle = puzzle) else Copy.crews.error.removePuzzle(puzzle = puzzle)

/** What became of a puzzle, whole. Null where it is not known. */
internal fun CrewWords.said(join: PuzzleJoin, puzzle: String, meant: CrewBrief, you: String): String? = when (join) {
    is PuzzleJoin.Joined -> isIn(puzzle, join.crew.brief, you)
    is PuzzleJoin.Was -> isIn(puzzle, join.crew.brief, you)
    is PuzzleJoin.First -> isIn(puzzle, join.crew.brief, you) + " " + Copy.crews.finish.puzzle.first(puzzle = puzzle)
    PuzzleJoin.Not, PuzzleJoin.Failed -> notAdded(puzzle, meant, you)
    PuzzleJoin.Unknown -> null
}

/** The question before a puzzle is taken out of a crew. [isOn]: it is still being solved. */
internal fun CrewWords.askToRemove(puzzle: CrewPuzzle, crew: CrewBrief, you: String, isOn: Boolean = false): CrewQuestion = with(Copy.crews.confirm.removePuzzle) {
    CrewQuestion(
        crew.inWords(you, { title(puzzle = puzzle.name, crew = it) }, { titleUnnamed(puzzle = puzzle.name, crew = it) }) { titleAlone(puzzle = puzzle.name) },
        if (isOn) bodyOn else body, yes, CrewQuestion.Act.RemovePuzzle(puzzle),
    )
}
