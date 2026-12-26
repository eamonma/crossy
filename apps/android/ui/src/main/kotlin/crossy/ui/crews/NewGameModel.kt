// Who a new game is with, and starting it: one of the reader's crews, the people of the room they have
// just finished, or anyone with the room's link. Starting with the people of a finished room makes them a
// crew. The twin of apps/web/src/newGame/company.ts and iOS NewGameModel.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.crews.NamedPerson
import crossy.crews.NearCrew
import crossy.crews.RoomPerson
import crossy.crews.nearestCrew
import crossy.protocol.Crew
import crossy.protocol.CrewPerson
import crossy.protocol.MakeCrewRequest
import crossy.protocol.Role
import crossy.ui.copy.Copy

/** What a next game was asked for from: a crew's page, or a finish. */
data class NextGame(
    /** The crew that was chosen, if one was. */
    val crewId: String?,
    val after: Finished? = null,
) {
    /** Somebody who had a seat in the finished room. */
    data class Person(val userId: String, val name: String?, val avatarUrl: String?, val slot: Int, val role: Role) {
        val named: NamedPerson get() = NamedPerson(userId, name)

        /** Somebody as a crew would have them. */
        internal fun inCrew(slot: Int = this.slot, asked: Boolean = false): CrewPerson =
            CrewPerson(userId, name, avatarUrl, slot, joinedAt = null, asked = asked)
    }

    /** [people]: everyone with a seat, the reader too. */
    data class Finished(val gameId: String, val people: List<Person>) {
        /** Those who solved. A spectator's seat is a guest's, or somebody's who came to look. */
        val solvers: List<Person> get() = people.filter { it.role != Role.SPECTATOR }
    }
}

@Stable
class NewGameModel(val puzzleId: String, private val crews: CrewsModel, val next: NextGame?) {
    sealed interface Whom {
        data class OfCrew(val crewId: String) : Whom

        /** The people of a finished room, who are not exactly a crew yet. */
        data object Same : Whom
        data object Anyone : Whom
    }

    /** [note]: who, where the title does not say. */
    data class Choice(val whom: Whom, val title: String, val note: String?, val chairs: List<CrewChair>)

    var starting by mutableStateOf<Whom?>(null)
        private set
    var problem by mutableStateOf<String?>(null)
        private set

    /** The crew this sheet made for a game that then did not start, which is who the next press is for. */
    private var made by mutableStateOf<Crew?>(null)

    val you: String get() = crews.you

    private val known: List<Crew>
        get() = listOfNotNull(made?.takeIf { crews.crew(it.crewId) == null }) + crews.toChoose(next?.crewId)

    /** The crew whose page this was asked for from. */
    private val asked: String? get() = next?.crewId?.let(crews::idNow)

    private val near: NearCrew?
        get() = next?.after?.let { after ->
            nearestCrew(you, after.people.map { RoomPerson(it.userId, it.role) }, null, known.map { it.brief })
        }

    /** Everyone from the last puzzle, unless they are one of the crews already. */
    private val same: Choice?
        get() {
            val after = next?.after
            if (made != null || after == null) return null
            val me = after.solvers.firstOrNull { it.userId == you } ?: return null
            val others = after.solvers.filter { it.userId != you }
            if (others.isEmpty() || near?.let { it.missing.isEmpty() && it.extra.isEmpty() } == true) return null
            val people = (listOf(me) + others).map { it.inCrew() }
            return Choice(
                Whom.Same, Copy.crews.newGame.same, CrewWords.people(others.map { it.userId }, CrewWords.calledInCrew(people)),
                CrewChair.of(people, you, here = null),
            )
        }

    /** Every choice but the link: whoever the way in chose first, then the crews played last. */
    val choices: List<Choice>
        get() {
            val all = listOfNotNull(same) + known.map { crew ->
                Choice(Whom.OfCrew(crew.crewId), CrewWords.name(crew.brief, you), null, CrewChair.of(crew.people, you, here = null))
            }
            val opening = opening
            return all.sortedBy { it.whom != opening }
        }

    /** Who was chosen before anybody pressed anything here. */
    private val opening: Whom
        get() = (made?.crewId ?: asked ?: near?.crewId)?.let(Whom::OfCrew) ?: Whom.Same

    /** What the reader has to be told before they press: that starting makes a crew, or that the crew they
     *  opened is not one of theirs. */
    val line: String?
        get() {
            val asked = asked
            if (asked != null && crews.crews is CrewsModel.Crews.Ready && known.none { it.crewId == asked }) return Copy.crews.newGame.missing
            return if (same == null) null else Copy.crews.newGame.sameLine
        }

    /** Start the game. Answers the room, or null with [problem] set. */
    suspend fun start(whom: Whom): String? {
        if (starting != null) return null
        starting = whom
        problem = null
        val answer = started(whom)
        starting = null
        return answer
    }

    private suspend fun started(whom: Whom): String? {
        val crewId = when (whom) {
            is Whom.OfCrew -> if (whom.crewId != NEW_CREW) whom.crewId else when (val crew = crews.keepNewCrew()) {
                is CrewsAnswer.Got -> crew.value.crewId.also { starting = Whom.OfCrew(it) }
                is CrewsAnswer.Failed -> {
                    problem = CrewWords.whyNot(crew.failure)
                    return null
                }
            }
            Whom.Anyone -> null
            Whom.Same -> {
                val after = next?.after ?: return null
                // One press makes the crew and starts its puzzle, and each of the others hears of it once.
                val others = after.solvers.map { it.userId }.filter { it != you }
                when (val crew = crews.port.makeCrew(MakeCrewRequest(fromGameId = after.gameId, people = others))) {
                    is CrewsAnswer.Got -> crew.value.also { made = it }.crewId
                    is CrewsAnswer.Failed -> {
                        problem = CrewWords.whyNotStarted(crew.failure, forCrew = false)
                        return null
                    }
                }
            }
        }
        val answer = crews.port.startGame(puzzleId, crewId)
        if (whom == Whom.Same) crews.reload()
        return when (answer) {
            is CrewsAnswer.Got -> answer.value
            is CrewsAnswer.Failed -> {
                problem = CrewWords.whyNotStarted(answer.failure, forCrew = crewId != null)
                null
            }
        }
    }
}

/** Whether a new game has anybody to choose between. */
fun CrewsModel.hasChoice(next: NextGame?): Boolean = isOn && (known.isNotEmpty() || next?.after != null || next?.crewId == NEW_CREW)
