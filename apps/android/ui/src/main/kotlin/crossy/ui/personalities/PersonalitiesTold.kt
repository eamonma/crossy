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
    /** Whether this build has anybody to say. */
    internal val saysAnybody: Boolean get() = PersonalityWords.sayAll(people, PersonalityCatalog).isNotEmpty()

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
    /** A stretch of the sentence: a person's own part, which can be pressed, or the text between. */
    data class Piece(val text: String, val userId: String? = null)

    /** "You were a wanderer tonight." */
    val yours: String?
        get() = mine?.let { if (tonight) Copy.personality.yours(personality = it.name) else Copy.personality.yoursAnyTime(personality = it.name) }

    /** Whether everyone's sentence stands: opened, or the reader has none of their own. */
    fun shows(open: Boolean): Boolean = open || mine == null

    /** What opens everyone's: the other person's name in a room of two. Null with nothing to open. */
    fun opens(nameOf: (String) -> String?): String? = when {
        mine == null || others.isEmpty() -> null
        others.size == 1 -> name(others.single(), nameOf)
        else -> Copy.personality.everyone
    }

    fun person(userId: String): SaidPersonality? = mine?.takeIf { it.userId == userId } ?: others.firstOrNull { it.userId == userId }

    /** One other person's part: "Sena was an early bird". */
    fun theirs(person: SaidPersonality, nameOf: (String) -> String?): String =
        Copy.personality.theirs(name = name(person, nameOf), personality = person.name)

    /** The whole sentence in pieces. The catalog orders and joins the parts, so it is asked for with a mark
     *  in each part's place and a name is set after the split: nothing in one can break it. */
    fun everyone(nameOf: (String) -> String?): List<Piece> {
        val out = ArrayList<Piece>()
        val own = yours
        if (mine != null && own != null) out += Piece(own, mine.userId)
        if (others.isEmpty()) return out
        if (out.isNotEmpty()) out += Piece(" ")
        val marked = Copy.personality.others(people = CopyLists.names(others.indices.map { "$OPENS$it$CLOSES" }))
        var at = 0
        for (mark in MARK.findAll(marked)) {
            if (mark.range.first > at) out += Piece(marked.substring(at, mark.range.first))
            others.getOrNull(mark.groupValues[1].toInt())?.let { out += Piece(theirs(it, nameOf), it.userId) }
            at = mark.range.last + 1
        }
        if (at < marked.length) out += Piece(marked.substring(at))
        return out
    }

    companion object {
        private const val OPENS = ''
        private const val CLOSES = ''
        private val MARK = Regex("$OPENS([0-9]+)$CLOSES")

        /** Null where there is nobody to say. */
        fun of(people: List<SaidPersonality>, me: String?, tonight: Boolean): PersonalitiesTold? =
            if (people.isEmpty()) null else PersonalitiesTold(people.firstOrNull { it.userId == me }, people.filter { it.userId != me }, tonight)

        fun name(person: SaidPersonality, nameOf: (String) -> String?): String = nameOf(person.userId) ?: Copy.common.someone
    }
}
