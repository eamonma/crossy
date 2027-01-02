// What a finished room offers its people once its titles have played (PROTOCOL.md section 12d, "At a
// finish"): the invitation that follows this finish, if somebody has sent one; else the crew these people
// are or nearly are, with whoever is new to add and then its next puzzle; else a crew to make of them.
// The twin of apps/web/src/crews/FinishOffer.tsx and iOS FinishOfferModel.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.crews.NamedPerson
import crossy.crews.NearCrew
import crossy.crews.RoomPerson
import crossy.crews.crewsToOffer
import crossy.crews.nearestCrew
import crossy.protocol.APIErrorCode
import crossy.protocol.AddPeopleRequest
import crossy.protocol.CrewBrief
import crossy.protocol.CrewLimits
import crossy.protocol.Invitation
import crossy.protocol.MakeCrewRequest
import crossy.protocol.Role
import crossy.protocol.RoomCrew
import crossy.protocol.WireTime
import crossy.ui.copy.Copy

/** A finished room, as the room itself knows it. */
data class FinishedRoom(
    val gameId: String,
    val completedAt: String,
    /** The puzzle's name, as a sentence says it. */
    val puzzle: String,
    val people: List<NextGame.Person>,
    /** Its crew and its seats, as the server last said. */
    val room: CrewRoom,
) {
    /** The crew the room is of, for somebody in it. */
    val crew: RoomCrew? get() = room.crew
    val solvers: List<NextGame.Person> get() = people.filter { it.role != Role.SPECTATOR }
    internal val asPuzzle: CrewPuzzle get() = CrewPuzzle(gameId, puzzle)
    internal val seats: List<RoomPerson>
        get() {
            val solvedAt = WireTime.milliseconds(completedAt)
            return people.map { person ->
                val satAt = room.joinedAt[person.userId]?.let(WireTime::milliseconds)
                // Somebody nobody has said anything of was there, until the room is read again.
                RoomPerson(person.userId, person.role, isLate = satAt != null && solvedAt != null && satAt > solvedAt)
            }
        }
}

sealed interface FinishOffer {
    data class OfInvitation(val row: CrewInvitation) : FinishOffer

    /** People who are not a crew yet. */
    data object Make : FinishOffer

    /** People who are neither a crew nor nearly one, and yet are not asked to make one: they share a crew, or it is not
     *  known whether they do. [makes]: making another is their second choice. */
    data class Again(val makes: Boolean) : FinishOffer

    /** A crew, and those of the room who could be added to it. [makes]: making another is their last choice. */
    data class OfCrew(val crew: CrewBrief, val toAdd: List<NextGame.Person>, val makes: Boolean) : FinishOffer
}

/** What there is to do with the puzzle that was solved. */
internal sealed interface PuzzleOffer {
    /** A crew it can be added to, with who in it was not there. */
    data class Place(val crew: CrewBrief, val missing: List<String>)

    data class Add(val crews: List<Place>) : PuzzleOffer

    /** The reader has just added it, and can undo that. */
    data class Added(val crew: RoomCrew) : PuzzleOffer

    /** It is in a crew. */
    data class IsIn(val crew: RoomCrew) : PuzzleOffer

    /** Nothing more to do, and this to say. */
    data class Over(val said: String) : PuzzleOffer
}

@Stable
class FinishOfferModel(val crews: CrewsModel) {
    var isBusy by mutableStateOf(false)
        private set

    /** Why the last press came to nothing, or whom the server would not ask. */
    var problem by mutableStateOf<String?>(null)
        private set

    /** Whoever was asked here, until the crews are read again. */
    private var asked by mutableStateOf<Set<String>>(emptySet())

    /** Whoever the server would not ask. It does not say why, and they are not offered again. */
    private var refused by mutableStateOf<Set<String>>(emptySet())
    private var sent by mutableStateOf<String?>(null)

    /** The form that makes a crew is up. */
    var isMaking by mutableStateOf(false)

    // What a press here made of the puzzle, which is newer than what the room was opened with.
    private class Moved(val crew: RoomCrew?, val isAdded: Boolean = false)

    private var moved by mutableStateOf<Moved?>(null)

    /** The question before the puzzle is taken out of its crew. */
    var question by mutableStateOf<CrewQuestion?>(null)

    /** The puzzle has a press out. */
    internal var isMoving by mutableStateOf(false)
        private set

    /** What became of the last press on the puzzle. */
    internal var puzzleSaid by mutableStateOf<String?>(null)
        private set

    /** Counts the presses on each row that were answered, for the page to show what they came to. */
    internal var puzzleAnswers by mutableIntStateOf(0)
        private set
    internal var nextAnswers by mutableIntStateOf(0)
        private set

    /** The server would not add the puzzle, and says no more. */
    private var isShut by mutableStateOf(false)

    /** The room, read again since it was opened. */
    private var read by mutableStateOf<CrewRoom?>(null)
    private var hasRead = false

    /** People the room was read again for. */
    private val readFor = HashSet<String>()

    /** The reader is on another page, where what a press came to is said over the tabs. */
    var hasLeft = false

    private val you: String get() = crews.you

    // MARK: The room

    /** The room as it is known now: as it was opened, as it was read again, and as a press here left it. */
    private fun now(room: FinishedRoom): FinishedRoom {
        val moved = moved
        val crew = if (moved != null) moved.crew else room.crew ?: read?.crew
        return room.copy(room = CrewRoom(crew, room.room.joinedAt + read?.joinedAt.orEmpty()))
    }

    /** Ask for the room again where there is more to know: it was opened before its solve, since when somebody may have
     *  added the puzzle, or somebody has come since. */
    suspend fun learn(room: FinishedRoom) {
        if (!crews.isOn) return
        val known = now(room).room.joinedAt
        val new = room.people.map { it.userId }.filter { it !in known && it !in readFor }
        if (new.isEmpty() && (room.room.isOver || hasRead)) return
        hasRead = true
        readFor += new
        (crews.port.room(room.gameId) as? CrewsAnswer.Got)?.let { read = it.value }
    }

    /** The crews the reader is in, with the room's own among them whatever else is known. Null while they
     *  are on their way, when a crew these people nearly are could be missed. */
    private fun known(room: FinishedRoom): List<CrewBrief>? {
        val all = crews.known.map { it.brief }
        room.crew?.brief?.let { own -> return if (all.any { it.crewId == own.crewId }) all else listOf(own) + all }
        return if (crews.crews == CrewsModel.Crews.Loading) null else all
    }

    private fun near(room: FinishedRoom): Pair<CrewBrief, NearCrew>? {
        val known = known(room) ?: return null
        val near = nearestCrew(you, room.seats, room.crew?.crewId, known) ?: return null
        return known.firstOrNull { it.crewId == near.crewId }?.let { it to near }
    }

    /** The crew this finish is about, for where an invitation shows. */
    fun crewId(given: FinishedRoom): String? = now(given).let { room -> near(room)?.first?.crewId ?: room.crew?.crewId }

    // MARK: The next puzzle

    fun offer(given: FinishedRoom): FinishOffer? {
        if (!crews.isOn) return null
        val room = now(given)
        crews.placement?.card?.let(crews.rows::get)?.let { return FinishOffer.OfInvitation(it) }
        // To offer a crew before it is known which ones there are could be to offer a second of the same.
        if (known(room) == null) return null
        val others = room.solvers.filter { it.userId != you }
        // One of them has asked the reader into a crew already. To offer a crew of the same people here
        // would be a second answer to one question.
        val isAsked = crews.rows.values.any { row ->
            row is CrewInvitation.Waiting && row.invitation.subject is Invitation.ToCrew &&
                others.any { it.userId == row.invitation.askedBy?.userId }
        }
        near(room)?.let { (crew, near) ->
            val extra = if (near.fits) room.solvers.filter { it.userId in near.extra } else emptyList()
            val toAdd = extra.filter { it.userId !in refused && it.userId !in asked }
            // Some of a larger crew may want one of their own, though not of a puzzle that is that crew's already.
            val isSomeOfIt = room.crew == null && near.missing.isNotEmpty()
            return FinishOffer.OfCrew(crew, toAdd, makes = toAdd.isNotEmpty() || (isSomeOfIt && !isAsked))
        }
        if (others.isEmpty() || others.size == room.solvers.size) return null
        if (crews.crews == CrewsModel.Crews.Failed) return FinishOffer.Again(makes = false)
        val isShared = crews.known.any { crew -> crew.people.any { person -> !person.asked && others.any { it.userId == person.userId } } }
        if (isShared) return FinishOffer.Again(makes = !isAsked)
        return if (isAsked) null else FinishOffer.Make
    }

    // MARK: This puzzle

    internal fun puzzleOffer(given: FinishedRoom): PuzzleOffer? {
        if (!crews.isOn) return null
        val room = now(given)
        room.crew?.let { crew ->
            if (moved?.isAdded == true) return PuzzleOffer.Added(crew)
            // Nothing is said of a crew's own puzzle to somebody who can do nothing about it.
            return if (crew.canRemovePuzzle || puzzleSaid != null) PuzzleOffer.IsIn(crew) else null
        }
        val places = places(room)
        return if (places.isEmpty()) puzzleSaid?.let { PuzzleOffer.Over(it) } else PuzzleOffer.Add(places)
    }

    private fun places(room: FinishedRoom): List<PuzzleOffer.Place> {
        val known = if (isShut) null else known(room)
        return crewsToOffer(you, room.seats, room.crew?.crewId, known.orEmpty()).mapNotNull { offered ->
            known?.firstOrNull { it.crewId == offered.crewId }?.let { PuzzleOffer.Place(it, offered.missing) }
        }
    }

    /** The puzzle is what the page asks about first, and the filled button is its. Not while people wait for an answer:
     *  an invitation's Join is. */
    internal fun asksOfPuzzle(room: FinishedRoom): Boolean =
        offer(room) !is FinishOffer.OfInvitation && (puzzleOffer(room) as? PuzzleOffer.Add)?.crews?.size == 1

    /** One press is one request, and it is answered wherever the reader has gone. */
    internal fun pressToAdd(crew: CrewBrief, room: FinishedRoom) = move { addPuzzle(crew, room) }
    internal fun pressToTakeOut(crew: RoomCrew, room: FinishedRoom) = move { takePuzzleOut(crew, room) }

    private fun move(work: suspend () -> Unit) {
        if (isMoving) return
        isMoving = true
        crews.outliving { work() }
    }

    internal suspend fun addPuzzle(crew: CrewBrief, room: FinishedRoom) {
        isMoving = true
        take(crews.add(room.asPuzzle, crew.crewId), crew, room)
        isMoving = false
        puzzleAnswers += 1
        crews.reload()
    }

    /** What a press made of the puzzle: on the row, and over the tabs for somebody who has gone on. */
    private fun take(join: PuzzleJoin, meant: CrewBrief, room: FinishedRoom) {
        when (join) {
            is PuzzleJoin.Joined -> {
                moved = Moved(join.crew, isAdded = true)
                puzzleSaid = null
            }
            is PuzzleJoin.First -> {
                moved = Moved(join.crew)
                puzzleSaid = Copy.crews.finish.puzzle.first(puzzle = room.puzzle)
            }
            is PuzzleJoin.Was -> {
                moved = Moved(join.crew, isAdded = moved?.isAdded == true)
                return
            }
            PuzzleJoin.Not, PuzzleJoin.Failed -> {
                isShut = join == PuzzleJoin.Not
                puzzleSaid = CrewWords.notAdded(room.puzzle, meant, you)
            }
            PuzzleJoin.Unknown -> return
        }
        if (hasLeft) crews.say(join, room.asPuzzle, meant)
    }

    internal fun askToRemove(crew: RoomCrew, room: FinishedRoom) {
        question = CrewWords.askToRemove(room.asPuzzle, crew.brief, you)
    }

    /** The reader said yes. */
    fun confirm(room: FinishedRoom) {
        question = null
        now(room).crew?.let { pressToTakeOut(it, room) }
    }

    /** Undo, or the way out: the room goes on with no crew. */
    internal suspend fun takePuzzleOut(crew: RoomCrew, room: FinishedRoom) {
        isMoving = true
        val failure = crews.takeOut(room.gameId, crew.crewId)
        isMoving = false
        if (failure == null) moved = Moved(null)
        puzzleSaid = CrewWords.out(room.puzzle, failure)
        puzzleAnswers += 1
        if (hasLeft) crews.say(CrewWords.out(room.puzzle, failure), isFailure = failure != null)
        crews.reload()
    }

    // Words

    fun said(offer: FinishOffer, room: FinishedRoom): CrewSaid {
        val words = Copy.crews.finish
        return when (offer) {
            is FinishOffer.OfInvitation -> offer.row.said(you)
            FinishOffer.Make -> {
                val others = room.solvers.map { it.userId }.filter { it != you }
                CrewSaid(words.title(names = CrewWords.people(others, called(room.solvers))), null)
            }
            is FinishOffer.Again -> CrewSaid(words.again, null)
            is FinishOffer.OfCrew -> {
                val name = CrewWords.name(offer.crew, you)
                val isAlone = offer.crew.name == null && offer.crew.people.size < 2
                if (offer.toAdd.isEmpty()) {
                    return CrewSaid(if (isAlone) words.again else words.againWith(crew = name), sent)
                }
                val names = CrewWords.people(
                    offer.toAdd.map { it.userId },
                    CrewWords.called(offer.crew.people.map { NamedPerson(it.userId, it.name) } + offer.toAdd.map { it.named }),
                )
                val title = when {
                    isAlone -> words.addAlone(names = names)
                    offer.crew.name == null -> words.addUnnamed(names = names, crew = name)
                    else -> words.add(names = names, crew = name)
                }
                CrewSaid(title, null)
            }
        }
    }

    private fun called(people: List<NextGame.Person>): Map<String, String> = CrewWords.called(people.map { it.named })

    /** The one filled button. An invitation has its own. */
    fun mainTitle(offer: FinishOffer): String? = when (offer) {
        is FinishOffer.OfInvitation -> null
        FinishOffer.Make -> Copy.crews.finish.keep
        is FinishOffer.Again -> Copy.crews.finish.next
        is FinishOffer.OfCrew -> if (offer.toAdd.isEmpty()) Copy.crews.finish.next else Copy.crews.finish.addPeople(
            names = CrewWords.people(offer.toAdd.map { it.userId }, called(offer.toAdd)), count = offer.toAdd.size,
        )
    }

    // Presses

    /** Ask the new people into the crew. */
    suspend fun add(offer: FinishOffer.OfCrew, given: FinishedRoom) {
        if (isBusy) return
        val room = now(given)
        isBusy = true
        problem = null
        val people = offer.toAdd
        when (val answer = crews.port.addPeople(offer.crew.crewId, AddPeopleRequest(room.gameId, people.map { it.userId }))) {
            is CrewsAnswer.Failed -> say(answer.failure)
            is CrewsAnswer.Got -> {
                val now = answer.value.crew
                val there = now.people.map { it.userId }.toSet()
                val (went, stayed) = people.map { it.userId }.partition { it in there }
                val names = called(people)
                asked = asked + went
                refused = refused + stayed
                if (went.isNotEmpty()) sent = Copy.crews.finish.invited(names = CrewWords.people(went, names))
                if (stayed.isNotEmpty()) problem = Copy.crews.finish.notInvited(names = CrewWords.people(stayed, names))
                // Asking somebody in adds the puzzle too.
                take(crews.landed(answer.value.puzzleIn, room.gameId, meant = now.crewId, was = room.crew?.crewId), now.brief, room)
                crews.reload()
            }
        }
        isBusy = false
        nextAnswers += 1
    }

    /** Who the next game is for, from this finish. */
    fun next(offer: FinishOffer, given: FinishedRoom): NextGame {
        val room = now(given)
        hasLeft = true
        val after = NextGame.Finished(room.gameId, room.people, room.puzzle, room.crew?.crewId)
        val near = near(room)?.second
        if (offer !is FinishOffer.OfCrew || near == null) return NextGame(crewId = null, after = after)
        // Exactly this crew solved a puzzle in a room of no crew, so the puzzle is one of theirs, unless the reader has
        // just taken it out. Nobody is asked by it, nothing here waits for it, and what became of it is said on the
        // page this leads to.
        val isTheirs = near.extra.isEmpty() && places(room).any { it.crew.crewId == offer.crew.crewId && it.missing.isEmpty() }
        if (isTheirs && !isMoving && room.gameId !in crews.takenOut) crews.addOnTheWay(room.asPuzzle, offer.crew)
        val isEveryone = near.missing.isEmpty() && asked.containsAll(near.extra)
        return NextGame(offer.crew.crewId, if (isEveryone) null else after)
    }

    fun say(failure: CrewsFailure) {
        problem = CrewWords.whyNot(failure)
    }

    /** The form that makes a crew of these people. */
    fun form(room: FinishedRoom): MakeCrewModel = MakeCrewModel(now(room), crews)
}

/** The form that makes a crew of the people at a finish: a name if they want one, and who. */
@Stable
class MakeCrewModel(private val room: FinishedRoom, val crews: CrewsModel) {
    sealed interface Made {
        data class OfCrew(val crewId: String) : Made

        /** Somebody else made these people a crew a moment before, and has asked the reader into it. */
        data object Kept : Made
    }

    var name by mutableStateOf("")
    private var out by mutableStateOf<Set<String>>(emptySet())
    var isBusy by mutableStateOf(false)
        private set
    var problem by mutableStateOf<String?>(null)
        private set

    val people: List<NextGame.Person> get() = room.solvers
    val staying: List<NextGame.Person> get() = people.filter { !isOut(it.userId) }

    fun isOut(userId: String): Boolean = userId in out

    /** What a crew is for, for somebody in none. */
    val purpose: String? get() = Copy.crews.finish.body.takeIf { crews.known.isEmpty() }

    /** What the crew is called with no name, shown where a name would go. */
    val unnamed: String get() = CrewWords.name(null, staying.map { it.named }, crews.you)

    fun toggle(userId: String) {
        if (userId != crews.you) out = if (isOut(userId)) out - userId else out + userId
    }

    private class Near(val name: String, val hasAll: Boolean, val isSame: Boolean)

    /** The reader's crew that these people are, or nearly are: whether they are all in it, and whether they are exactly
     *  that crew. */
    private val near: Near?
        get() {
            val found = nearestCrew(crews.you, staying.map { RoomPerson(it.userId, it.role) }, null, crews.known.map { it.brief })
            val crew = found?.let { crews.crew(it.crewId) } ?: return null
            // A crew with somebody still to answer has these people and another, so it is only nearly this one.
            val isSame = found.missing.isEmpty() && found.extra.isEmpty() && crew.people.size == staying.size
            return Near(CrewWords.name(crew.brief, crews.you), hasAll = found.extra.isEmpty(), isSame)
        }

    val line: String?
        get() = near?.let {
            if (it.hasAll) Copy.crews.finish.name.same(crew = it.name) else Copy.crews.finish.name.near(crew = it.name)
        }

    val canMake: Boolean get() = !isBusy && staying.size > 1 && near?.isSame != true

    suspend fun make(): Made? {
        if (isBusy) return null
        isBusy = true
        problem = null
        val others = staying.map { it.userId }.filter { it != crews.you }
        val answer = crews.port.makeCrew(MakeCrewRequest(name.trim().ifEmpty { null }, room.gameId, others))
        val made = when {
            answer is CrewsAnswer.Got -> {
                val crew = answer.value.crew
                val join = crews.landed(answer.value.puzzleIn, room.gameId, meant = crew.crewId, was = room.crew?.crewId)
                // The crew's page is next, and the finish is not there to say it.
                crews.say(join, room.asPuzzle, crew.brief)
                Made.OfCrew(crew.crewId).also { crews.reload() }
            }
            answer is CrewsAnswer.Failed && answer.failure.has(APIErrorCode.CREW_KEPT) -> Made.Kept
            else -> null.also { problem = (answer as? CrewsAnswer.Failed)?.let { CrewWords.whyNot(it.failure) } }
        }
        isBusy = false
        return made
    }
}
