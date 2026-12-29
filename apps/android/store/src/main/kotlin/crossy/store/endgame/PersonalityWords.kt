// What everyone was like, in words (design/post-game/PERSONALITIES.md; the `personalities` of
// GET /games/{id}/picks, PROTOCOL.md section 12). The server chooses each one and sends its name and its
// counted line as catalog keys under `personality` with typed values. This is the table of what this build
// can say (one row per key of vectors/endgame/personalities/keys.json); a value is formatted as a title's is
// ([TitleWords.say]). Nobody's words are chosen from their `kind`, and somebody this build cannot say whole
// is left out.

package crossy.store.endgame

import crossy.protocol.WirePersonality
import crossy.protocol.WireSentence
import java.time.LocalDate
import java.time.LocalDateTime

/** One person's, in this build's words: "a wanderer", and the line that says why. */
data class SaidPersonality(val userId: String, val name: String, val line: String)

object PersonalityWords {
    private val NAME = emptyMap<String, TitleValue>()

    /** "Placed twelve squares": the count picks the plural, the amount is printed. */
    private val COUNTED = mapOf("count" to TitleValue.COUNT, "amount" to TitleValue.NUMERAL)

    /** "9 of 14": both in digits. */
    private val PART = mapOf("part" to TitleValue.NUMBER, "count" to TitleValue.COUNT)
    private val WHOLE = mapOf("count" to TitleValue.COUNT)

    val KEYS: Map<String, Map<String, TitleValue>> = linkedMapOf(
        "steadyHand.name" to NAME,
        "steadyHand.line" to COUNTED,
        "regular.name" to NAME,
        "regular.line" to COUNTED,
        "regular.lineBoth" to NAME,
        "cameo.name" to NAME,
        "cameo.line" to COUNTED + ("clue" to TitleValue.CLUE),
        "metronome.name" to NAME,
        "metronome.line" to COUNTED,
        "homebody.name" to NAME,
        "homebody.line" to PART,
        "homebody.lineAll" to WHOLE,
        "workhorse.name" to NAME,
        "workhorse.line" to COUNTED,
        "lateBloomer.name" to NAME,
        "lateBloomer.line" to PART,
        "lateBloomer.lineAll" to WHOLE,
        "earlyBird.name" to NAME,
        "earlyBird.line" to PART,
        "earlyBird.lineAll" to WHOLE,
        "openingAct.name" to NAME,
        "openingAct.line" to COUNTED,
        "wanderer.name" to NAME,
        "wanderer.line" to PART,
        "wanderer.lineAll" to NAME,
        "meddler.name" to NAME,
        "meddler.line" to COUNTED,
        "topBilling.name" to NAME,
        "topBilling.line" to COUNTED,
        "scribbler.name" to NAME,
        "scribbler.line" to COUNTED,
        "allRounder.name" to NAME,
        "allRounder.line" to COUNTED,
    )

    fun say(sentence: WireSentence, catalog: TitleCatalog): String? = TitleWords.say(sentence, catalog, KEYS)

    /** Everyone this build can say, in the order sent. */
    fun sayAll(people: List<WirePersonality>, catalog: TitleCatalog): List<SaidPersonality> = people.mapNotNull { person ->
        val name = say(person.name, catalog) ?: return@mapNotNull null
        val line = say(person.line, catalog) ?: return@mapNotNull null
        SaidPersonality(person.userId, name, line)
    }
}

/** Whether a person's own sentence may say tonight (vectors/endgame/personalities/tonight.json). Both times
 *  are the phone's own wall clock: the evening runs from five in the afternoon to four in the morning, and
 *  the small hours belong to the evening before. */
object PersonalityTonight {
    private const val BEGINS = 17
    private const val ENDS = 4

    fun isTonight(finishedAt: LocalDateTime?, now: LocalDateTime): Boolean {
        if (finishedAt == null || finishedAt > now) return false
        val evening = evening(finishedAt) ?: return false
        return evening == evening(now)
    }

    /** The evening a moment is in, by the day it began on; null in the daytime. */
    private fun evening(at: LocalDateTime): LocalDate? = when {
        at.hour >= BEGINS -> at.toLocalDate()
        at.hour < ENDS -> at.toLocalDate().minusDays(1)
        else -> null
    }
}
