// One crew's page: what the server says of the crew, its link and its solved puzzles, and what the person
// changes there (PROTOCOL.md section 12d). The crew as Rooms already has it stands while the page loads.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.APIErrorCode
import crossy.protocol.Crew
import crossy.protocol.CrewGames
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewLink
import crossy.protocol.CrewMaking
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleOn
import crossy.ui.copy.Copy
import crossy.ui.floor.CrewFloorModel
import crossy.ui.inplace.Place
import crossy.ui.inplace.Places

/** Something asked before it is done, because it is grave. [instead]: a quieter thing the person may have come
 *  for, beside the answer. */
data class CrewQuestion(val title: String, val body: String, val yes: String, val act: Act, val instead: String? = null) {
    sealed interface Act {
        data object Leave : Act
        data class Remove(val person: CrewPerson) : Act
        data object NewLink : Act
        data class RemovePuzzle(val puzzle: CrewPuzzle) : Act
    }
}

@Stable
class CrewPageModel(opened: String, private val crews: CrewsModel) {
    enum class Load {
        LOADING,
        READY,

        /** There is no such crew, or the reader is not in it. The two are not told apart. */
        MISSING,
        FAILED,
    }

    /** Whose page it is. The new crew's becomes the page of the crew that was made, under the reader's hand. */
    var crewId by mutableStateOf(crews.idNow(opened))
        private set
    val hockey get() = crews.hockey

    /** False for the new crew while there is nothing to keep: nobody to invite, no link, and nothing to leave. */
    val isMade: Boolean get() = crewId != NEW_CREW

    var load by mutableStateOf(if (isMade) Load.LOADING else Load.READY)
        private set
    var games by mutableStateOf<CrewGames?>(null)
        private set
    var link by mutableStateOf<CrewLink?>(null)
        private set

    var isBusy by mutableStateOf(false)
        private set
    var question by mutableStateOf<CrewQuestion?>(null)

    private var read by mutableStateOf<Crew?>(null)

    /** The switch as the person put it, until the server has answered. */
    private var switched by mutableStateOf<Boolean?>(null)

    val you: String get() = crews.you
    internal val places: Places get() = crews.places
    val crew: Crew? get() = if (isMade) read ?: crews.crew(crewId) else crews.theNewCrew
    val name: String get() = crew?.let { CrewWords.name(it.brief, you) }.orEmpty()

    /** Somebody alone in a crew has nobody to be invited by. */
    val hasSwitch: Boolean get() = (crew?.people?.size ?: 0) > 1
    val invitationsAreOn: Boolean get() = switched ?: (crew?.you?.invitations == CrewInvitations.On)

    /** Under the switch, only while it is not doing what it says: off, or stopped by the server. */
    val invitationsNote: String?
        get() {
            switched?.let { return if (it) null else Copy.crews.settings.invitationsMuted }
            return when (crew?.you?.invitations) {
                CrewInvitations.Muted -> Copy.crews.settings.invitationsMuted
                CrewInvitations.Quiet -> Copy.crews.settings.invitationsQuiet
                else -> null
            }
        }

    suspend fun reload() {
        if (!isMade) return
        fetch()
        lookAtFloor()
    }

    // MARK: The floor

    /** The crew's solved puzzles where they lie round its table. Null until there is a floor to go to. */
    val floor: CrewFloorModel? get() = if (isMade) crews.floor(crewId).takeIf { it.isThere } else null

    /** The puzzles solved last, for the row. Their colours come with the floor's own answer. */
    internal val latest: List<CrewLatest>
        get() {
            val games = games?.takeIf { isMade } ?: return emptyList()
            val gone = crews.takenOut
            return CrewLatest.of(games, crews.floor(crewId).tiles.values.filter { it.face.gameId !in gone })
        }

    /** What the crew had solved when the floor was last looked at: the last solve, and the page's puzzles, which change
     *  when somebody adds an older one or takes one out. A puzzle is laid when somebody asks after it. */
    private data class Solved(val last: String?, val games: List<String>)

    private var lookedAfter: Solved? = null
    private var newest: List<String> = emptyList()

    /** Asks where the puzzles lie once, and again only when the crew has others. */
    private suspend fun lookAtFloor() {
        val solved = Solved(read?.lastSolvedAt, newest)
        val floor = crews.floor(crewId)
        if (solved.last == null && !floor.isThere) return
        if (solved == lookedAfter && !floor.isStale) return
        lookedAfter = solved
        floor.look()
    }

    /** Read the page. Answers why it could not be, or null. */
    private suspend fun fetch(): CrewsFailure? {
        when (val answer = crews.port.crew(crewId)) {
            is CrewsAnswer.Got -> {
                val page = answer.value
                read = page.crew
                link = page.link
                val first = CrewGames(page.games, page.nextBefore)
                newest = page.games.map { it.face.gameId }
                // An older page is not read again, and may have one that was taken out since.
                games = games?.let { first.readAgainOver(it.without(crews.takenOut)) } ?: first
                load = Load.READY
            }
            is CrewsAnswer.Failed -> {
                // What is on the page stays through one read that failed.
                if (answer.failure.has(APIErrorCode.CREW_NOT_FOUND)) load = Load.MISSING
                else if (load != Load.READY) load = Load.FAILED
                return answer.failure
            }
        }
        return null
    }

    // MARK: Something to keep

    /** Make the new crew and be its page. Answers why there is no crew, or null. */
    private suspend fun keep(name: String? = null): CrewsFailure? {
        val answer = crews.keepNewCrew(name)
        // A crew that would not take its name is made all the same.
        crews.theNewCrew.takeIf { it.crewId != NEW_CREW }?.let {
            read = it
            crewId = it.crewId
        }
        return (answer as? CrewsAnswer.Failed)?.failure
    }

    /** The crew's link. The new crew is made for it. Null when there is none to share, which is then said. */
    suspend fun linkToShare(): String? {
        link?.let { return it.address }
        working {
            val why = (if (isMade) null else keep()) ?: fetch()
            if (why != null) crews.say(CrewWords.whyNot(why), isFailure = true)
        }
        return link?.address
    }

    suspend fun older() {
        val listed = games ?: return
        val before = listed.nextBefore ?: return
        if (isBusy) return
        working {
            crews.port.crewGames(crewId, before).orSay(Place.Older(crewId)) { games = listed.withOlder(it) }
        }
    }

    // MARK: Changing the crew

    suspend fun setInvitations(on: Boolean) {
        switched = on
        try {
            crews.places.again(Place.Invitations(crewId))
            crews.port.updateMe(crewId, CrewMeRequest.invitations(on)).orSay(Place.Invitations(crewId)) {}
            changed()
        } finally {
            // The page may be left before there is an answer, and somebody come back to it (CrewsModel.page).
            switched = null
        }
    }

    /** Give the crew a name, or take the name off with a blank one. */
    suspend fun rename(text: String) {
        val name = text.trim()
        if (name == crew?.name.orEmpty()) return
        if (!isMade) {
            working { keep(name)?.let { crews.say(CrewWords.whyNot(it), isFailure = true) } }
            return reload()
        }
        working { crews.port.nameCrew(crewId, name.ifEmpty { null }).orSay { read = it } }
        crews.reload()
    }

    fun ask(act: CrewQuestion.Act) {
        val crew = crew ?: return
        val called = CrewWords.calledInCrew(crew.people)
        question = when (act) {
            CrewQuestion.Act.Leave -> {
                val next = crew.successor(you)
                val after = if (crew.canRemove == you) next?.let { called[it] } else null
                val body = if (next == null) Copy.crews.confirm.leave.last
                else listOfNotNull(Copy.crews.confirm.leave.body, after?.let { Copy.crews.confirm.leave.successor(name = it) }).joinToString(" ")
                CrewQuestion(
                    Copy.crews.confirm.leave.title(crew = name), body, Copy.crews.confirm.leave.yes, act,
                    // Where the page has the switch, and the switch is on.
                    instead = Copy.crews.confirm.leave.instead.takeIf { hasSwitch && invitationsAreOn },
                )
            }
            is CrewQuestion.Act.Remove -> {
                val who = called[act.person.userId] ?: Copy.common.someone
                if (act.person.asked) {
                    CrewQuestion(Copy.crews.confirm.takeBack.title(name = who), Copy.crews.confirm.takeBack.body(name = who), Copy.crews.confirm.takeBack.yes, act)
                } else {
                    CrewQuestion(
                        Copy.crews.confirm.remove.title(name = who, crew = name), Copy.crews.confirm.remove.body(name = who),
                        Copy.crews.confirm.remove.yes(name = who), act,
                    )
                }
            }
            is CrewQuestion.Act.RemovePuzzle -> CrewWords.askToRemove(act.puzzle, crew.brief, you)
            CrewQuestion.Act.NewLink ->
                CrewQuestion(Copy.crews.confirm.newLink.title(crew = name), Copy.crews.confirm.newLink.body, Copy.crews.confirm.newLink.yes, act)
        }
    }

    /** Turn the crew's invitations off, which may be all that somebody leaving wants. */
    suspend fun instead() {
        question = null
        setInvitations(false)
    }

    /** Do what was asked. True when the reader has left, and the page has nobody to show itself to. */
    suspend fun confirm(question: CrewQuestion): Boolean {
        this.question = null
        working {
            when (val act = question.act) {
                CrewQuestion.Act.Leave -> {
                    crew?.let { crews.leave(it, link) }
                    return true
                }
                is CrewQuestion.Act.Remove -> {
                    val who = CrewWords.calledInCrew(crew?.people.orEmpty())[act.person.userId] ?: Copy.common.someone
                    crews.port.remove(act.person.userId, crewId).orSay {
                        crews.say(if (act.person.asked) Copy.crews.said.takenBack(name = who) else Copy.crews.said.removed(name = who))
                    }
                }
                is CrewQuestion.Act.RemovePuzzle -> {
                    val failure = crews.takeOut(act.puzzle.gameId, crewId)
                    if (failure == null) games = games?.without(setOf(act.puzzle.gameId))
                    crews.say(CrewWords.out(act.puzzle.name, failure), Place.Puzzle(act.puzzle.gameId), isFailure = failure != null, leavesRoom = failure == null)
                }
                CrewQuestion.Act.NewLink -> crews.port.newLink(crewId).orSay {
                    link = it
                    crews.say(Copy.crews.said.newLink)
                }
            }
        }
        changed()
        return false
    }

    /** Into a puzzle of the crew's, with or without an invitation. Answers the room, or null. */
    suspend fun enter(puzzle: CrewPuzzleOn): String? {
        if (puzzle.inRoom) return puzzle.face.gameId
        val place = Place.Puzzle(puzzle.face.gameId)
        crews.places.again(place)
        var room: String? = null
        working {
            when (val answer = crews.port.joinPuzzle(puzzle.face.gameId, crewId)) {
                is CrewsAnswer.Got -> room = answer.value
                is CrewsAnswer.Failed -> crews.say(CrewsModel.whyNotIn(answer.failure), place, isFailure = true)
            }
        }
        if (room == null) {
            changed()
            if (crew?.on?.any { it.face.gameId == puzzle.face.gameId } != true) crews.places.moveToHeading(place)
        }
        return room
    }

    /** Into a puzzle being made for the crew, with or without an invitation: the waiting room, or the puzzle's
     *  room when the puzzle has landed since the page was read. Null when there is nothing to go into. */
    suspend fun enter(making: CrewMaking): CrewDestination? {
        if (making.inRoom) return CrewDestination.WaitingRoom(making.waitingRoomId)
        val place = Place.Making(making.waitingRoomId)
        crews.places.again(place)
        var to: CrewDestination? = null
        working {
            when (val answer = crews.port.joinMaking(making.waitingRoomId, crewId)) {
                is CrewsAnswer.Got -> to = CrewDestination.of(answer.value)
                is CrewsAnswer.Failed -> crews.say(CrewsModel.whyNotIn(answer.failure), place, isFailure = true)
            }
        }
        if (to == null) {
            changed()
            if (crew?.making?.any { it.waitingRoomId == making.waitingRoomId } != true) crews.places.moveToHeading(place)
        }
        return to
    }

    /** [at]: where what was pressed is, for one that is still there to say why it came to nothing. */
    private inline fun <T> CrewsAnswer<T>.orSay(at: Place = Place.Heading, got: (T) -> Unit) = when (this) {
        is CrewsAnswer.Got -> got(value)
        is CrewsAnswer.Failed -> crews.say(CrewWords.whyNot(failure), at, isFailure = true)
    }

    private inline fun working(body: () -> Unit) {
        isBusy = true
        crews.places.again(Place.Heading)
        try {
            body()
        } finally {
            isBusy = false
        }
    }

    private suspend fun changed() {
        reload()
        crews.reload()
    }
}
