// Where somebody who opened a crew's link stands: what the link is, then what pressing Join came to
// (PROTOCOL.md section 12d, "The link"). The twin of apps/web/src/crews/useCrewLink.ts.

package crossy.ui.crews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.crews.NamedPerson
import crossy.protocol.APIErrorCode
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewToken
import crossy.ui.copy.Copy

@Stable
class CrewLinkModel(val token: CrewToken, private val port: CrewsPort) {
    sealed interface Link {
        data object Loading : Link

        /** A place in the crew, or a full crew that may have a place of the reader's own. */
        data class Open(val view: CrewLinkView) : Link
        data object Replaced : Link
        data object NotFound : Link

        /** Removed from this crew. Known only once they press Join. */
        data object Denied : Link
        data class Failed(val failure: CrewsFailure) : Link
    }

    var link by mutableStateOf<Link>(Link.Loading)
        private set
    var isJoining by mutableStateOf(false)
        private set

    /** The last press came to nothing, for a reason that may pass. */
    var problem by mutableStateOf<String?>(null)
        private set

    suspend fun load() {
        link = Link.Loading
        link = when (val answer = port.linkView(token)) {
            is CrewsAnswer.Got -> Link.Open(answer.value)
            is CrewsAnswer.Failed -> settled(answer.failure) ?: Link.Failed(answer.failure)
        }
    }

    /** Into the crew. Answers its id, also for somebody in it already. */
    suspend fun join(): String? {
        if (isJoining) return null
        isJoining = true
        problem = null
        val answer = port.joinCrew(token)
        isJoining = false
        if (answer is CrewsAnswer.Got) return answer.value
        val failure = (answer as CrewsAnswer.Failed).failure
        val settled = settled(failure)
        if (settled != null) {
            link = settled
        } else {
            problem = CrewWords.whyNot(failure)
            // Somebody took the last place while this was open.
            val open = link as? Link.Open
            if (failure.has(APIErrorCode.CREW_FULL) && open != null) link = Link.Open(open.view.copy(full = true))
        }
        return null
    }

    companion object {
        /** An answer that settles what the link is, whichever call gave it. */
        private fun settled(failure: CrewsFailure): Link? = when ((failure.why as? CrewsFailure.Why.Code)?.code) {
            APIErrorCode.CREW_LINK_REPLACED -> Link.Replaced
            APIErrorCode.CREW_LINK_NOT_FOUND -> Link.NotFound
            APIErrorCode.DENIED -> Link.Denied
            else -> null
        }

        /** Who the crew is, to somebody looking in. */
        fun line(view: CrewLinkView): String {
            val people = view.people.mapIndexed { index, person -> NamedPerson("$index", person.name) }
            val names = CrewWords.name(null, people, you = null)
            return view.name?.let { Copy.crews.link.named(crew = it, names = names) }
                ?: Copy.crews.link.unnamed(names = names, count = people.size)
        }

        /** The crew's chairs, with one in gold for the reader where there is one. */
        fun chairs(view: CrewLinkView): List<CrewChair> {
            val people = view.people.mapIndexed { index, person ->
                val name = CrewWords.whole(person.name)
                CrewChair(id = "$index", name = name, initial = CrewChair.initial(name), slot = person.slot, stands = CrewChair.Stands.UP)
            }
            if (view.full) return people
            return people + CrewChair(id = YOU, name = Copy.crews.you, initial = "", slot = 0, stands = CrewChair.Stands.YOURS)
        }

        const val YOU = "you"
    }
}
