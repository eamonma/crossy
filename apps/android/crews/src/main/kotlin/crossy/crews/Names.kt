// What a crew nobody named is called (PROTOCOL.md section 12d, "Names"), pinned by
// vectors/crews/names.json; the twin of packages/protocol/src/crews/names.ts. Names out, never a sentence:
// the app joins them by its own list rules and has its own words for "Someone", "2 more" and a crew of one.

package crossy.crews

import crossy.protocol.CrewBrief
import crossy.protocol.DisplayName

/** A name somebody gave, or the names to say with how many more there are. A null name is "Someone". */
sealed interface CrewTitle {
    data class Named(val name: String) : CrewTitle
    data class People(val names: List<String?>, val more: Int) : CrewTitle
}

data class NamedPerson(val userId: String, val name: String?)

/** The most names a title says before it counts the rest. */
private const val TITLE_NAMES = 5

/** A crew's title for one reader: its other people, so nobody reads their own name and everybody reads
 *  whoever made it. [you] is null for someone looking in from the link. */
fun crewTitle(name: String?, people: List<NamedPerson>, you: String?): CrewTitle {
    if (name != null) return CrewTitle.Named(name)
    val others = people.filter { it.userId != you }
    val said = if (others.size > TITLE_NAMES) others.take(TITLE_NAMES - 1) else others
    return CrewTitle.People(said.map { DisplayName.whole(it.name) }, more = others.size - said.size)
}

fun CrewBrief.title(you: String?): CrewTitle = crewTitle(name, people.map { NamedPerson(it.userId, it.name) }, you)
