// A pick's words (design/post-game/ENDGAME.md section 6). The server chooses the sentences and sends
// each as a catalog key with typed values. This file holds the table of what this build can say (one
// row per key of vectors/endgame/sentence-keys.json, with each argument's value type), formats each
// value by its type, and joins the sentences in order. It holds no branching by a pick's kind and
// applies no threshold: a device that finds itself choosing a sentence has left the contract.
//
// The words come from a [SentenceCatalog], which :ui binds to the generated Copy accessors, so this
// stays JVM-pure and its rules run on CI. People pass through the catalog as markers and come back
// as their own parts, so a name sits beside its colour dot and never passes through a format (a
// display name may hold message syntax). Twin of apps/web src/endgame/sentences.ts.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.WirePick
import crossy.protocol.WireValue

/** The value types of ENDGAME.md section 6.2. */
enum class ValueType { USER, CLUE, DURATION, TIME, COUNT, NUMBER }

/** Where the words come from: the copy catalog, bound by the platform. */
interface SentenceCatalog {
    /** The message for `key` (without the `endgame.pick.` prefix) with its arguments: a count or a
     *  number as an Int, everything else as a String. Null when the catalog has no such message. */
    fun format(key: String, args: Map<String, Any>): String?

    /** `endgame.sentenceJoin`: the paragraph so far and the next sentence. */
    fun join(before: String, after: String): String

    /** `solve.clueName`, "17 Across". */
    fun clueName(clue: ClueRef): String

    /** `analysis.unknownSolver`, for a person the roster no longer holds. */
    val unknownPerson: String
}

/** One piece of a rendered paragraph: text as it is, or a person, drawn as their display name with
 *  their colour dot beside it. */
sealed interface SentencePart {
    data class Text(val text: String) : SentencePart
    data class Person(val userId: String, val name: String) : SentencePart
}

/** A pick as this build draws it: the paragraph in parts for drawing, the same paragraph as plain
 *  text (for speech, and for the time it takes to read), and the words its sentences name. A pick
 *  this build cannot say is not [said]: no parts, no text and no words, only its squares and its
 *  moment ([unsaidPick]). */
data class RenderedPick(
    val pick: WirePick,
    val parts: List<SentencePart>,
    val text: String,
    val clues: List<ClueRef>,
    val said: Boolean = true,
    /** The first sentence as rendered: the one line the strip says in play, and the words the clock
     *  times its reading by (ENDGAME-SURFACE.md section 2.8, rule 5). */
    val lead: String = text,
)

object PickSentences {
    private val U = ValueType.USER
    private val C = ValueType.CLUE
    private val D = ValueType.DURATION
    private val T = ValueType.TIME
    private val N = ValueType.COUNT
    private val X = ValueType.NUMBER

    /** Every key this build can say, with each argument's value type. Held equal to
     *  vectors/endgame/sentence-keys.json by PickSentencesTests, and every key to a Copy accessor
     *  by :ui's EndgameSentenceCopyTests. */
    val KEYS: Map<String, Map<String, ValueType>> = linkedMapOf(
        "opening.square" to mapOf("user" to U, "clue" to C),
        "opening.word" to mapOf("clue" to C, "time" to T),
        "silence.gap" to mapOf("span" to D),
        "silence.next" to mapOf("user" to U, "clue" to C),
        "silence.nextFollowed" to mapOf("user" to U, "clue" to C, "count" to N, "window" to D),
        "silence.erased" to mapOf("user" to U, "clue" to C),
        "silence.erasedFollowed" to mapOf("user" to U, "clue" to C, "count" to N, "window" to D),
        "noPlacement.gap" to mapOf("span" to D, "count" to N),
        "noPlacement.next" to mapOf("user" to U, "clue" to C),
        "noPlacement.nextFollowed" to mapOf("user" to U, "clue" to C, "count" to N, "window" to D),
        "wrongLetter.stood" to mapOf("clue" to C, "span" to D),
        "wrongLetter.passedReplaced" to mapOf("count" to N, "user" to U),
        "wrongLetter.passedErased" to mapOf("count" to N, "user" to U),
        "wrongLetter.replaced" to mapOf("user" to U),
        "wrongLetter.erased" to mapOf("user" to U),
        "wrongLetter.passedReplacedPlain" to mapOf("count" to N),
        "wrongLetter.passedErasedPlain" to mapOf("count" to N),
        "wrongLetter.replacedPlain" to emptyMap(),
        "wrongLetter.erasedPlain" to emptyMap(),
        "wrongLetter.finished" to mapOf("count" to N, "window" to D),
        "writtenOver.squares" to mapOf("user" to U, "count" to N),
        "writtenOver.squaresOf" to mapOf("user" to U, "count" to N, "owner" to U),
        "writtenOver.rightAgain" to mapOf("count" to N, "span" to D),
        "writtenOver.wrongFor" to mapOf("count" to N, "span" to D),
        "traded" to mapOf("first" to U, "second" to U, "count" to N, "clue" to C),
        "run.placed" to mapOf("user" to U, "count" to N, "span" to D),
        "run.finished" to mapOf("count" to N),
        "check.called" to mapOf("user" to U, "time" to T),
        "check.tally" to mapOf("approvals" to X, "electorate" to X),
        "check.plain" to mapOf("time" to T),
        "check.marked" to mapOf("count" to N, "span" to D),
        "vote.failed" to emptyMap(),
        "vote.cancelled" to emptyMap(),
        "sittingBreak.stopped" to mapOf("span" to D),
        "sittingBreak.first" to mapOf("user" to U, "sitting" to X),
        "sittingBreak.firstFollowed" to mapOf("user" to U, "sitting" to X, "count" to N, "window" to D),
        "finish.two" to mapOf("user" to U, "time" to T, "first" to C, "second" to C),
        "finish.one" to mapOf("user" to U, "time" to T, "clue" to C),
        "finish.plain" to mapOf("user" to U, "clue" to C, "time" to T),        "quiet.gap" to mapOf("span" to D),
        "quiet.typed" to mapOf("count" to N, "span" to D),
        "quiet.next" to mapOf("user" to U, "clue" to C),
        "quiet.nextFollowed" to mapOf("user" to U, "count" to N, "window" to D),
        "quiet.beatTyped" to mapOf("span" to D),
        "surge.squares" to mapOf("count" to N, "span" to D),
        "surge.everyone" to mapOf("count" to N),
        "surge.pair" to mapOf("first" to U, "second" to U),
        "surge.more" to mapOf("first" to U, "second" to U, "count" to N),
        "manyHands.all" to mapOf("clue" to C, "count" to N, "span" to D),
        "manyHands.both" to mapOf("clue" to C, "span" to D),
        "wiped.squares" to mapOf("user" to U, "count" to N),
        "wiped.squaresOf" to mapOf("user" to U, "count" to N, "owner" to U),
        "wiped.back" to mapOf("span" to D),
        "wiped.beat" to mapOf("user" to U, "count" to N, "span" to D),
        "check.markedSquares" to mapOf("count" to N),
        "check.rightLater" to mapOf("count" to N, "span" to D),
        "check.calledIt" to mapOf("user" to U),
        "vote.down" to emptyMap(),
        "vote.off" to emptyMap(),
        "sittingBreak.back" to mapOf("span" to D),
        "sittingBreak.typedFirst" to mapOf("user" to U),
        "finish.beat" to mapOf("user" to U),
        "finish.fullWrong" to mapOf("time" to T, "count" to N),
        "finish.lastAfter" to mapOf("user" to U, "span" to D),
        "finish.twoHands" to mapOf("first" to U, "second" to U, "time" to T),
        "everyoneIn.all" to mapOf("count" to N),
        "everyoneIn.late" to mapOf("user" to U, "time" to T),
        "halfway.time" to mapOf("time" to T),
        "longOne.squares" to mapOf("clue" to C, "count" to N),
        "twoAtOnce.words" to mapOf("first" to C, "second" to C),
        "toGo.squares" to mapOf("count" to N),
    )
}

/** A moment on the solve clock as clock digits: `M:SS` under an hour, `H:MM:SS` from an hour,
 *  floored to a second (ENDGAME.md section 6.2). */
fun clockDigits(seconds: Double): String {
    val safe = if (seconds.isFinite()) seconds else 0.0
    val total = maxOf(0, kotlin.math.floor(safe).toInt())
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val secs = total % 60
    val ss = secs.toString().padStart(2, '0')
    return if (hours > 0) "$hours:${minutes.toString().padStart(2, '0')}:$ss" else "$minutes:$ss"
}

/** A span as clock digits, floored to a second and never under `0:01`. */
fun spanDigits(seconds: Double): String = clockDigits(maxOf(1.0, kotlin.math.floor(seconds)))

/** The words in a caption: its runs of non-space characters. A script that sets no spaces needs its
 *  own rate, with translations. */
fun wordsIn(caption: String): Int {
    val trimmed = caption.trim()
    return if (trimmed.isEmpty()) 0 else trimmed.split(Regex("\\s+")).size
}

// A marker is a private-use character pair around an index. It never occurs in catalog text, and a
// display name never passes through a format, so a marker in the output is always ours.
private const val OPEN = ''
private const val CLOSE = ''
private fun marker(index: Int) = "$OPEN$index$CLOSE"
private val MARKED = Regex("$OPEN(\\d+)$CLOSE")

/** Text with markers, split into the text between them and the markers' indices. */
private sealed interface Piece {
    data class Text(val text: String) : Piece
    data class Mark(val index: Int) : Piece
}

private fun pieces(text: String): List<Piece> {
    val out = mutableListOf<Piece>()
    var at = 0
    for (m in MARKED.findAll(text)) {
        if (m.range.first > at) out += Piece.Text(text.substring(at, m.range.first))
        out += Piece.Mark(m.groupValues[1].toInt())
        at = m.range.last + 1
    }
    if (at < text.length) out += Piece.Text(text.substring(at))
    return out
}

private fun merged(parts: List<SentencePart>): List<SentencePart> {
    val out = mutableListOf<SentencePart>()
    for (part in parts) {
        val last = out.lastOrNull()
        if (part is SentencePart.Text && last is SentencePart.Text) out[out.size - 1] = SentencePart.Text(last.text + part.text)
        else if (part !is SentencePart.Text || part.text.isNotEmpty()) out += part
    }
    return out
}

/**
 * The pick's paragraph, or null when this build cannot say it: no sentences, a key it does not know,
 * a value that is unreadable or not the type its argument declares, or an argument the message
 * declares and the sentence lacks. Such a pick still has its row ([renderPicks]). `kind` and `slot`
 * are never read.
 *
 * `nameOf` resolves a person to their display name, or null for someone the roster no longer holds.
 * The viewer is named like everyone else.
 */
fun renderPick(wire: WirePick, nameOf: (String) -> String?, catalog: SentenceCatalog): RenderedPick? {
    if (wire.sentences.isEmpty()) return null
    val clues = mutableListOf<ClueRef>()
    var parts: List<SentencePart> = emptyList()
    var lead = ""

    wire.sentences.forEachIndexed { index, sentence ->
        val types = PickSentences.KEYS[sentence.key] ?: return null
        val args = HashMap<String, Any>()
        val people = mutableListOf<String>()
        for ((name, type) in types) {
            val value = sentence.args[name] ?: return null
            // A value must be the type the contract declares for its argument
            // (vectors/endgame/sentence-keys.json); anything else is malformed and drops the pick.
            when {
                type == ValueType.COUNT && value is WireValue.Count -> args[name] = value.value
                type == ValueType.NUMBER && value is WireValue.Number -> args[name] = value.value
                type == ValueType.DURATION && value is WireValue.Duration -> args[name] = spanDigits(value.seconds)
                type == ValueType.TIME && value is WireValue.Time -> args[name] = clockDigits(value.seconds)
                type == ValueType.USER && value is WireValue.User -> {
                    args[name] = marker(people.size)
                    people += value.userId
                }
                type == ValueType.CLUE && value is WireValue.Clue -> {
                    args[name] = catalog.clueName(value.clue)
                    clues += value.clue
                }
                else -> return null
            }
        }
        val text = catalog.format(sentence.key, args) ?: return null
        val sentenceParts = pieces(text).map { piece ->
            when (piece) {
                is Piece.Text -> SentencePart.Text(piece.text)
                is Piece.Mark -> {
                    val userId = people.getOrNull(piece.index) ?: return null
                    SentencePart.Person(userId, nameOf(userId) ?: catalog.unknownPerson)
                }
            }
        }
        // Sentences join through a catalog key, so a language that sets no space between sentences
        // can say so.
        parts = if (index == 0) {
            lead = plain(merged(sentenceParts))
            sentenceParts
        } else {
            val before = parts
            pieces(catalog.join(marker(0), marker(1))).flatMap { piece ->
                when (piece) {
                    is Piece.Text -> listOf(SentencePart.Text(piece.text))
                    is Piece.Mark -> if (piece.index == 0) before else sentenceParts
                }
            }
        }
    }

    val paragraph = merged(parts)
    return RenderedPick(pick = wire, parts = paragraph, text = plain(paragraph), clues = clues, lead = lead)
}

/** The pieces as plain text, each person by name. */
private fun plain(parts: List<SentencePart>): String = parts.joinToString("") {
    when (it) {
        is SentencePart.Text -> it.text
        is SentencePart.Person -> it.name
    }
}

/** A pick this build cannot say: its squares and its moment, and no words. It plays as a moment
 *  with its squares lit, and draws no caption text and no stand-in copy. */
fun unsaidPick(wire: WirePick): RenderedPick = RenderedPick(wire, emptyList(), "", emptyList(), said = false)

/** Every pick the server sent, in the order sent, said or not: a pick this build cannot say keeps its
 *  row, so every build and every platform builds the same rows (vectors/endgame/log-rows.json). */
fun renderPicks(picks: List<WirePick>, nameOf: (String) -> String?, catalog: SentenceCatalog): List<RenderedPick> =
    picks.map { renderPick(it, nameOf, catalog) ?: unsaidPick(it) }
