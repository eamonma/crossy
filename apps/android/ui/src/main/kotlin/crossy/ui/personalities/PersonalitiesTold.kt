// What everyone was like as this phone says it (design/post-game/PERSONALITIES.md): the reader first, then
// everyone else in the order the server sent, which is by first square and never by a number.

package crossy.ui.personalities

import crossy.protocol.WirePersonality
import crossy.store.endgame.PersonalityTonight
import crossy.store.endgame.PersonalityWords
import crossy.store.endgame.SaidPersonality
import crossy.ui.CopyLists
import crossy.ui.copy.Copy
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

/** What a finished room's page is handed to say it. */
class PersonalitiesStaging(
    /** As the picks route sent them. */
    val people: List<WirePersonality>,
    /** This phone's person; null for one not known yet. */
    val me: String?,
    /** The room's finish as the server sends it. */
    val finishedAt: String?,
    /** This phone saw the finish land: the reader's own squares are lit as the ceremony ends. */
    val live: Boolean,
) {
    internal fun told(now: LocalDateTime = LocalDateTime.now()): PersonalitiesTold? {
        val finished = finishedAt?.let { runCatching { LocalDateTime.ofInstant(Instant.parse(it), ZoneId.systemDefault()) }.getOrNull() }
        return PersonalitiesTold.of(PersonalityWords.sayAll(people, PersonalityCatalog), me, PersonalityTonight.isTonight(finished, now))
    }
}

internal class PersonalitiesTold private constructor(
    /** The reader's own; null for somebody who placed nothing. */
    val mine: SaidPersonality?,
    val others: List<SaidPersonality>,
    private val tonight: Boolean,
) {
    /** "You were a wanderer tonight." */
    val yours: String?
        get() = mine?.let { if (tonight) Copy.personality.yours(personality = it.name) else Copy.personality.yoursAnyTime(personality = it.name) }

    /** Whether everyone's rows stand: opened, or the reader has none of their own. */
    fun shows(open: Boolean): Boolean = open || mine == null

    /** What opens everyone's: the other person's name in a room of two. Null with nothing to open. */
    fun opens(nameOf: (String) -> String?): String? = when {
        mine == null || others.isEmpty() -> null
        others.size == 1 -> name(others.single(), nameOf)
        else -> Copy.personality.everyone
    }

    /** The one button under the rows: to everyone's, and back. */
    fun button(open: Boolean, nameOf: (String) -> String?): String? = opens(nameOf)?.let { if (open) Copy.personality.onlyYou else it }

    /** Whose counted line stands on the page: one person's at a time, and until somebody is lit the reader's. */
    fun whose(open: Boolean, lit: String?): String? = (if (shows(open)) lit else null) ?: mine?.userId

    fun person(userId: String): SaidPersonality? = mine?.takeIf { it.userId == userId } ?: others.firstOrNull { it.userId == userId }

    /** One other person's row: "Sena was an early bird". */
    fun theirs(person: SaidPersonality, nameOf: (String) -> String?): String =
        Copy.personality.theirs(name = name(person, nameOf), personality = person.name)

    companion object {
        /** Null where there is nobody to say. */
        fun of(people: List<SaidPersonality>, me: String?, tonight: Boolean): PersonalitiesTold? =
            if (people.isEmpty()) null else PersonalitiesTold(people.firstOrNull { it.userId == me }, people.filter { it.userId != me }, tonight)

        fun name(person: SaidPersonality, nameOf: (String) -> String?): String = nameOf(person.userId) ?: Copy.common.someone
    }
}
