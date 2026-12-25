// What a finished room offers its people once its titles have played (PROTOCOL.md section 12d, "At a
// finish"): the invitation that follows this finish, if somebody has sent one; else the crew these people
// are or nearly are, with whoever is new to add and then its next puzzle; else a crew to make of them.
// The twin of apps/web/src/crews/FinishOffer.tsx and iOS FinishOfferModel.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.crews.NamedPerson
import crossy.crews.NearCrew
import crossy.crews.RoomPerson
import crossy.crews.nearestCrew
import crossy.protocol.APIErrorCode
import crossy.protocol.AddPeopleRequest
import crossy.protocol.CrewBrief
import crossy.protocol.CrewLimits
import crossy.protocol.Invitation
import crossy.protocol.MakeCrewRequest
import crossy.protocol.Role
import crossy.ui.copy.Copy

/** A finished room, as the room itself knows it. */
data class FinishedRoom(
    val gameId: String,
    val completedAt: String,
    val people: List<NextGame.Person>,
    /** The crew the room is of, for somebody in it. */
    val crew: CrewBrief?,
) {
    val solvers: List<NextGame.Person> get() = people.filter { it.role != Role.SPECTATOR }
    internal val seats: List<RoomPerson> get() = people.map { RoomPerson(it.userId, it.role) }
}

sealed interface FinishOffer {
    data class OfInvitation(val row: CrewInvitation) : FinishOffer

    /** People who are not a crew yet. */
    data object Make : FinishOffer

    /** A crew, and those of the room who could be added to it. */
    data class OfCrew(val crew: CrewBrief, val toAdd: List<NextGame.Person>) : FinishOffer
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
    private var isHidden by mutableStateOf(false)

    private val you: String get() = crews.you

    /** The crews the reader is in, with the room's own among them whatever else is known. Null while they
     *  are on their way, when a crew these people nearly are could be missed. */
    private fun known(room: FinishedRoom): List<CrewBrief>? {
        val all = crews.known.map { it.brief }
        room.crew?.let { own -> return if (all.any { it.crewId == own.crewId }) all else listOf(own) + all }
        return if (crews.crews == CrewsModel.Crews.Loading) null else all
    }

    private fun near(room: FinishedRoom): Pair<CrewBrief, NearCrew>? {
        val known = known(room) ?: return null
        val near = nearestCrew(you, room.seats, room.crew?.crewId, known) ?: return null
        return known.firstOrNull { it.crewId == near.crewId }?.let { it to near }
    }

    /** The crew this finish is about, for where an invitation shows. */
    fun crewId(room: FinishedRoom): String? = near(room)?.first?.crewId ?: room.crew?.crewId

    fun offer(room: FinishedRoom): FinishOffer? {
        if (!crews.isOn || isHidden) return null
        crews.placement?.card?.let(crews.rows::get)?.let { return FinishOffer.OfInvitation(it) }
        // To offer a crew before it is known which ones there are could be to offer a second of the same.
        if (known(room) == null) return null
        near(room)?.let { (crew, near) ->
            val extra = if (near.fits) room.solvers.filter { it.userId in near.extra } else emptyList()
            return FinishOffer.OfCrew(crew, extra.filter { it.userId !in refused && it.userId !in asked })
        }
        val others = room.solvers.filter { it.userId != you }
        if (others.isEmpty() || others.size == room.solvers.size) return null
        // One of them has asked the reader into a crew already. To offer a crew of the same people here
        // would be a second answer to one question.
        val isAsked = crews.rows.values.any { row ->
            row is CrewInvitation.Waiting && row.invitation.subject is Invitation.ToCrew &&
                others.any { it.userId == row.invitation.askedBy?.userId }
        }
        return if (isAsked) null else FinishOffer.Make
    }

    fun hide() {
        isHidden = true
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
        is FinishOffer.OfCrew -> if (offer.toAdd.isEmpty()) Copy.crews.finish.next else Copy.crews.finish.addPeople(
            names = CrewWords.people(offer.toAdd.map { it.userId }, called(offer.toAdd)), count = offer.toAdd.size,
        )
    }

    fun chairs(offer: FinishOffer, room: FinishedRoom): List<CrewChair> = when (offer) {
        is FinishOffer.OfInvitation -> offer.row.chairs(you)
        FinishOffer.Make -> CrewChair.of(room.solvers.map { it.inCrew() }, you, here = null)
        is FinishOffer.OfCrew -> {
            val people = offer.crew.people
            val taken = people.mapTo(HashSet()) { it.slot }
            // In their own colour from this room, where nobody in the crew has that one.
            val new = room.solvers.filter { person -> person.userId !in refused && people.none { it.userId == person.userId } }
                .map { person ->
                    val slot = if (person.slot !in taken) person.slot else (0 until CrewLimits.CHAIRS).firstOrNull { it !in taken } ?: person.slot
                    taken += slot
                    person.inCrew(slot, asked = true)
                }
            CrewChair.of(if (people.size + new.size <= CrewLimits.CHAIRS) people + new else people, you, here = null)
        }
    }

    // Presses

    /** Ask the new people into the crew. */
    suspend fun add(offer: FinishOffer.OfCrew, room: FinishedRoom) {
        if (isBusy) return
        isBusy = true
        problem = null
        val people = offer.toAdd
        when (val answer = crews.port.addPeople(offer.crew.crewId, AddPeopleRequest(room.gameId, people.map { it.userId }))) {
            is CrewsAnswer.Failed -> say(answer.failure)
            is CrewsAnswer.Got -> {
                val there = answer.value.people.map { it.userId }.toSet()
                val (went, stayed) = people.map { it.userId }.partition { it in there }
                val names = called(people)
                asked = asked + went
                refused = refused + stayed
                if (went.isNotEmpty()) sent = Copy.crews.finish.invited(names = CrewWords.people(went, names))
                if (stayed.isNotEmpty()) problem = Copy.crews.finish.notInvited(names = CrewWords.people(stayed, names))
                crews.reload()
            }
        }
        isBusy = false
    }

    /** Who the next game is for, from this finish. */
    fun next(offer: FinishOffer, room: FinishedRoom): NextGame {
        val after = NextGame.Finished(room.gameId, room.people)
        val near = near(room)?.second
        if (offer !is FinishOffer.OfCrew || near == null) return NextGame(crewId = null, after = after)
        // Exactly this crew solved a puzzle in a room of no crew, so the puzzle is one of theirs. Adding
        // somebody has said so already. Nobody is asked by it, and nothing here waits for it.
        if (near.missing.isEmpty() && near.extra.isEmpty() && room.crew == null && asked.isEmpty()) {
            crews.solvedBy(offer.crew.crewId, room.gameId)
        }
        val isEveryone = near.missing.isEmpty() && asked.containsAll(near.extra)
        return NextGame(offer.crew.crewId, if (isEveryone) null else after)
    }

    fun say(failure: CrewsFailure) {
        problem = CrewWords.whyNot(failure)
    }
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

    /** The reader's crew that these people are, or nearly are, and whether they are exactly that crew. */
    private val near: Pair<String, Boolean>?
        get() {
            val found = nearestCrew(crews.you, staying.map { RoomPerson(it.userId, it.role) }, null, crews.known.map { it.brief })
            val crew = found?.let { crews.crew(it.crewId) } ?: return null
            // A crew with somebody still to answer has these people and another, so it is only nearly this one.
            val isSame = found.missing.isEmpty() && found.extra.isEmpty() && crew.people.size == staying.size
            return CrewWords.name(crew.brief, crews.you) to isSame
        }

    val line: String?
        get() = near?.let { (name, isSame) ->
            if (isSame) Copy.crews.finish.name.same(crew = name) else Copy.crews.finish.name.near(crew = name)
        }

    val canMake: Boolean get() = !isBusy && staying.size > 1 && near?.second != true

    suspend fun make(): Made? {
        if (isBusy) return null
        isBusy = true
        problem = null
        val others = staying.map { it.userId }.filter { it != crews.you }
        val answer = crews.port.makeCrew(MakeCrewRequest(name.trim().ifEmpty { null }, room.gameId, others))
        val made = when {
            answer is CrewsAnswer.Got -> Made.OfCrew(answer.value.crewId).also { crews.reload() }
            answer is CrewsAnswer.Failed && answer.failure.has(APIErrorCode.CREW_KEPT) -> Made.Kept
            else -> null.also { problem = (answer as? CrewsAnswer.Failed)?.let { CrewWords.whyNot(it.failure) } }
        }
        isBusy = false
        return made
    }
}
