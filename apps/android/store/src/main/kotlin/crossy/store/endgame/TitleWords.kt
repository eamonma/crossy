// A title's words (design/post-game/ENDGAME.md sections 5.9 and 7.2). The server chooses each title's
// name and line and sends each as a catalog key under `endgame.title` with typed values. This file
// holds the table of what this build can say (one row per key of vectors/endgame/titles/keys.json,
// with each argument's value type) and formats each value by its type. A title it cannot say whole is
// dropped: a key, a value type or an argument it does not know, or an argument missing. It never reads
// a title's kind to choose words.
//
// Titles add one value type to a pick's: a numeral, a whole number written out (0 to 9 as the word
// `endgame.numeral` gives, 10 up as digits). A duration and a time read in rounded prose
// (`endgame.reveal.duration`, `endgame.reveal.moment`), rounded by vectors/endgame/titles/durations.json.
//
// The words come from a [TitleCatalog], which :ui binds to the generated Copy accessors, so this stays
// JVM-pure and its rules run on CI. Twin of the web's and iOS's title readers.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import crossy.protocol.WireTitles
import crossy.protocol.WireValue
import kotlin.math.floor

/** The value types of a title's arguments (keys.json `valueTypes`). */
enum class TitleValue { USER, CLUE, DURATION, TIME, COUNT, NUMBER, NUMERAL }

/** The unit a span reads in, as durations.json names it. */
enum class SpanUnit(val wire: String) {
    UNDER_SECOND("underSecond"),
    SECOND("second"),
    MINUTE("minute"),
    HOUR("hour"),
    DAY("day"),
}

/** A span rounded to the largest unit it reaches. [amount] is 0 under a second. */
data class Span(val unit: SpanUnit, val amount: Int)

/** Where a title's words come from: the copy catalog, bound by the platform. */
interface TitleCatalog {
    /** The message for `key` (without the `endgame.title.` prefix) with its arguments: a count or a
     *  number as an Int, everything else as a String. Null when the catalog has no such message. */
    fun format(key: String, args: Map<String, Any>): String?

    /** `endgame.numeral`: a digit, 0 to 9, as a word. */
    fun digit(n: Int): String

    /** `endgame.reveal.duration`: a span in its unit; [amount] is [count] already written out. */
    fun span(unit: SpanUnit, count: Int, amount: String): String

    /** `endgame.reveal.moment`: a time on the solve clock, a span in prose and then "in". */
    fun moment(span: String): String

    /** `solve.clueName`, "17 Across". */
    fun clueName(clue: ClueRef): String

    /** `endgame.reveal.closing`: the room's closing line, or the solver's alone. */
    fun closing(solo: Boolean): String
}

/** A title this build can say: the wire's title with its name and line in words. */
data class SaidTitle(val title: WireTitle, val name: String, val line: String)

object TitleWords {
    private val C = TitleValue.CLUE
    private val D = TitleValue.DURATION
    private val T = TitleValue.TIME
    private val N = TitleValue.COUNT
    private val X = TitleValue.NUMBER
    private val W = TitleValue.NUMERAL

    /** Every key this build can say, with each argument's value type. Held equal to
     *  vectors/endgame/titles/keys.json by TitleWordsTests, and every key to a Copy accessor by :ui's
     *  EndgameTitleCopyTests. */
    val KEYS: Map<String, Map<String, TitleValue>> = linkedMapOf(
        "sprinter.name" to emptyMap(),
        "sprinter.line" to mapOf("count" to N, "amount" to W, "span" to D),
        "headliner.name" to emptyMap(),
        "headliner.line" to mapOf("count" to N, "amount" to W, "clue" to C, "span" to D),
        "iceBreaker.name" to emptyMap(),
        "iceBreaker.line" to mapOf("clue" to C, "span" to D),
        "canOpener.name" to emptyMap(),
        "canOpener.line" to mapOf("clue" to C, "span" to D, "count" to N, "amount" to W),
        "saboteur.name" to emptyMap(),
        "saboteur.line" to mapOf("count" to N, "amount" to W, "span" to D),
        "proofreader.name" to emptyMap(),
        "proofreader.line" to mapOf("count" to N, "amount" to W),
        "referee.name" to emptyMap(),
        "referee.line" to mapOf("time" to T, "count" to N, "amount" to W),
        "houseSitter.name" to emptyMap(),
        "houseSitter.line" to mapOf("count" to N, "amount" to W),
        "bloodhound.name" to emptyMap(),
        "bloodhound.line" to mapOf("count" to N, "amount" to W, "span" to D),
        "closer.name" to emptyMap(),
        "closer.line" to mapOf("clue" to C, "span" to D),
        "safecracker.name" to emptyMap(),
        "safecracker.line" to mapOf("count" to N, "amount" to W, "clue" to C),
        "cavalry.name" to emptyMap(),
        "cavalry.line" to mapOf("time" to T, "count" to N, "amount" to W),
        "seesaw.name" to emptyMap(),
        "seesaw.line" to mapOf("count" to N, "amount" to W, "clue" to C),
        "seesaw.lineEvery" to mapOf("clue" to C),
        "pillowFight.name" to emptyMap(),
        "pillowFight.line" to mapOf("count" to N, "amount" to W, "clue" to C),
        "jinx.name" to emptyMap(),
        "jinx.line" to mapOf("clue" to C),
        "potluck.name" to emptyMap(),
        "potluck.line" to mapOf("count" to N, "amount" to W, "clue" to C),
        "potluck.lineOneEach" to mapOf("clue" to C),
        "hinge.name" to emptyMap(),
        "hinge.line" to mapOf("clue" to C, "other" to C),
        "dominoes.name" to emptyMap(),
        "dominoes.line" to mapOf("count" to N, "amount" to W, "span" to D),
        "allHands.name" to emptyMap(),
        "allHands.line" to mapOf("clue" to C),
        "hunt.name" to emptyMap(),
        "hunt.line" to mapOf("count" to N, "amount" to W, "span" to D),
        "secondWind.name" to emptyMap(),
        "secondWind.line" to mapOf("span" to D),
        "secondWind.lineSolo" to mapOf("span" to D),
        "slowCooker.name" to emptyMap(),
        "slowCooker.line" to mapOf("count" to N, "amount" to W, "span" to D),
        "slowCooker.lineSolo" to mapOf("count" to N, "amount" to W, "span" to D),
        "blitz.name" to emptyMap(),
        "blitz.line" to mapOf("squares" to X, "span" to D),
        "rushHour.name" to emptyMap(),
        "rushHour.line" to mapOf("squares" to X, "count" to N, "amount" to W),
        "wave.name" to emptyMap(),
        "wave.line" to mapOf("count" to N, "amount" to W, "span" to D),
        "slowBurn.name" to emptyMap(),
        "slowBurn.line" to mapOf("span" to D),
        "fullHouse.name" to emptyMap(),
        "fullHouse.line" to mapOf("count" to N, "amount" to W),
        "veto.name" to emptyMap(),
        "veto.line" to mapOf("time" to T),
    )

    /**
     * The largest unit a span reaches, rounded to nearest with ties up: seconds from 1 s, minutes at
     * 60 rounded seconds, hours at 60 rounded minutes, days at 48 rounded hours. Each scale rounds from
     * the original seconds, so rounding the seconds never carries a minute across its midpoint.
     */
    fun span(seconds: Double): Span {
        if (!(seconds >= 1.0)) return Span(SpanUnit.UNDER_SECOND, 0)
        fun at(scale: Double) = floor(seconds / scale + 0.5).toInt()
        return when {
            at(1.0) < 60 -> Span(SpanUnit.SECOND, at(1.0))
            at(60.0) < 60 -> Span(SpanUnit.MINUTE, at(60.0))
            at(3600.0) < 48 -> Span(SpanUnit.HOUR, at(3600.0))
            else -> Span(SpanUnit.DAY, at(86400.0))
        }
    }

    /** A whole number for prose: 0 to 9 as a word, 10 up as digits. */
    fun numeral(n: Int, catalog: TitleCatalog): String = if (n in 0..9) catalog.digit(n) else n.toString()

    /** A span in rounded prose, like "four minutes". */
    fun duration(seconds: Double, catalog: TitleCatalog): String {
        val (unit, amount) = span(seconds)
        return catalog.span(unit, amount, numeral(amount, catalog))
    }

    /**
     * One name or line in words, or null when this build cannot say it: a key it does not know, an
     * argument the key does not declare, one it declares and the sentence lacks, or a value that is
     * not the declared type. A person (`user`) is in the contract's value types but in no title key,
     * and a name never passes through a format, so a title that names one in its words is not said.
     * [keys] is the table it is looked up in: the personalities have their own ([PersonalityWords]).
     */
    fun say(sentence: WireSentence, catalog: TitleCatalog, keys: Map<String, Map<String, TitleValue>> = KEYS): String? {
        val types = keys[sentence.key] ?: return null
        if (sentence.args.keys.any { it !in types }) return null
        val args = HashMap<String, Any>()
        for ((name, type) in types) {
            val value = sentence.args[name] ?: return null
            args[name] = when {
                type == TitleValue.COUNT && value is WireValue.Count -> value.value
                type == TitleValue.NUMBER && value is WireValue.Number -> value.value
                type == TitleValue.NUMERAL && value is WireValue.Numeral -> numeral(value.value, catalog)
                type == TitleValue.CLUE && value is WireValue.Clue -> catalog.clueName(value.clue)
                type == TitleValue.DURATION && value is WireValue.Duration -> duration(value.seconds, catalog)
                type == TitleValue.TIME && value is WireValue.Time -> catalog.moment(duration(value.seconds, catalog))
                else -> return null
            }
        }
        return catalog.format(sentence.key, args)
    }

    /** A title in words, or null when either its name or its line cannot be said. */
    fun say(title: WireTitle, catalog: TitleCatalog): SaidTitle? {
        val name = say(title.name, catalog) ?: return null
        val line = say(title.line, catalog) ?: return null
        return SaidTitle(title, name, line)
    }

    /** The titles this build can say, in the order sent. None for a room without titles. */
    fun sayAll(titles: WireTitles?, catalog: TitleCatalog): List<SaidTitle> =
        titles?.reveal.orEmpty().mapNotNull { say(it, catalog) }
}
