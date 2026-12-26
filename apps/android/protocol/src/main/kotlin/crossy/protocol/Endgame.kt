// The endgame's two reads (design/post-game/ENDGAME.md section 7; PROTOCOL.md section 12):
// GET /games/{id}/keystrokes, the play log with every letter anyone typed, and
// GET /games/{id}/picks, the few moments worth a sentence, letter-free, and the room's titles
// (section 5.9). The server decides what is told; this file only checks the shape of the answer. Twin of apps/web src/endgame/wire.ts.
//
// The readers are strict and hand-written rather than @Serializable: a keystroke log is refused
// whole when any part of it is unreadable (it cannot be played in order), while a pick this build
// cannot read is dropped and the rest stand. A sentence's value that the reader cannot take is
// kept as Unreadable, because only the sentence table knows which arguments a message declares,
// and an argument the message does not use must never sink its pick.
//
// INV-6: every `value` below was typed by a member and broadcast when it was typed; no field is
// read from a solution, and none of these types has a place to hold one.

package crossy.protocol

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** A word, named as the wire names it: a clue number and an axis. */
public data class ClueRef(val number: Int, val direction: Direction)

/** One keystroke: a letter (or rebus string) written to a square, or an erasure. Its index in
 *  [KeystrokesResponse.events] is its identity. */
public data class EndgameKeystroke(
    val cell: Int,
    val userId: String,
    /** What was typed; null for an erasure. */
    val value: String?,
    /** The solve clock: active seconds from the first keystroke, non-decreasing along the log. */
    val atSeconds: Double,
    val correct: Boolean,
    /** The square's first correct entry. Its `userId` owns the square. */
    val first: Boolean,
)

/** The keystroke that finished one or two words, and the words. Sent, never derived. */
public data class FinishedRow(val event: Int, val clues: List<ClueRef>)

/** `GET /games/{id}/keystrokes`. */
public data class KeystrokesResponse(
    /** The solve length: the last keystroke's time. */
    val durationSeconds: Double,
    val events: List<EndgameKeystroke>,
    val rows: List<FinishedRow>,
)

/** A sentence's typed value (ENDGAME.md section 6.2): an object with exactly one member, named for
 *  its type. [Unreadable] is a value this build cannot take: an unknown type, no member or more
 *  than one, or a member that is not what its type says. */
public sealed interface WireValue {
    public data class User(val userId: String) : WireValue
    public data class Clue(val clue: ClueRef) : WireValue
    public data class Duration(val seconds: Double) : WireValue
    public data class Time(val seconds: Double) : WireValue
    public data class Count(val value: Int) : WireValue
    public data class Number(val value: Int) : WireValue
    /** A whole number a title's line prints (ENDGAME.md section 7.2): the device writes 0 to 9 out
     *  as words and 10 up as digits. Titles only; no pick sentence declares one. */
    public data class Numeral(val value: Int) : WireValue
    public data object Unreadable : WireValue
}

public data class WireSentence(
    /** A message under `endgame.pick` in the copy catalog, without the prefix. */
    val key: String,
    val args: Map<String, WireValue>,
)

public data class WirePick(
    /** Information for drawing and accessibility. Never used to choose words. */
    val slot: String,
    val kind: String,
    /** Where the pick sits on the solve clock. */
    val atSeconds: Double,
    /** Where its lead-in starts. */
    val playFromSeconds: Double,
    /** The squares to light; the first is the one to look at. Empty for a vote. */
    val cells: List<Int>,
    val sentences: List<WireSentence>,
    /** Version 3, additive: a beat or a full moment. A pick without one, or with a tier this build
     *  does not know, is full, as every pick was before. */
    val tier: WireTier = WireTier.FULL,
    /** Version 3, additive: the pick's one-line short form, when the server sent one this build can
     *  read. A beat's sentences already say it. */
    val short: WireSentence? = null,
) {
    /** Told in one line at its own moment, for that line's reading time, never told live. */
    val isBeat: Boolean get() = tier == WireTier.BEAT
}

/** Picker version 3's two tiers (ENDGAME.md section 5.8). A full moment keeps today's treatment; a
 *  beat is one short line at its own moment that never stops or slows the play. */
public enum class WireTier { FULL, BEAT }

/** One title (ENDGAME.md section 5.9): a moment and the people in it, said as a name over a line. */
public data class WireTitle(
    /** For drawing only. Never used to choose words. */
    val kind: String,
    /** Whom it names; empty for a moment that is the whole room's. */
    val userIds: List<String>,
    /** Its moment on the solve clock. */
    val atSeconds: Double,
    /** The squares it lifts, in the order sent; may be empty. */
    val cells: List<Int>,
    /** A key under `endgame.title` without the prefix, and its typed values. */
    val name: WireSentence,
    val line: WireSentence,
)

/** The room's titles: up to five, in playing order, the rarest last. */
public data class WireTitles(val reveal: List<WireTitle>)

/** What one person was like over the whole game (design/post-game/PERSONALITIES.md): a name, and one
 *  counted line that says why. */
public data class WirePersonality(
    val userId: String,
    /** Information. Never used to choose words, and empty where it was not sent. */
    val kind: String,
    /** A key under `personality` without the prefix, and its typed values, as a title's are. */
    val name: WireSentence,
    val line: WireSentence,
)

/** `GET /games/{id}/picks` whole: the picks, and the titles when the room has them. [titles] is null
 *  for a room stored before titles, or a `titles` this build cannot read as a body. [personalities] are
 *  in the order sent, none from a server that predates them. */
public data class PicksResponse(
    val picks: List<WirePick>,
    val titles: WireTitles?,
    val personalities: List<WirePersonality> = emptyList(),
)

/** One route's answer. [Forbidden] is the server's 403, an ordinary answer for a person who joined
 *  after the game completed. [Absent] is everything else that is not a usable body: a 404 past its
 *  retries, an older server, a failed fetch, a shape this build cannot read. */
public sealed interface RouteResult<out T> {
    public data class Ok<T>(val data: T) : RouteResult<T>
    public data object Forbidden : RouteResult<Nothing>
    public data object Absent : RouteResult<Nothing>
}

public object EndgameWire {
    /** The keystrokes body, or null when it is not the contract's shape. Whole or nothing. */
    public fun readKeystrokes(body: String): KeystrokesResponse? {
        val root = parse(body) as? JsonObject ?: return null
        val duration = seconds(root["durationSeconds"]) ?: return null
        val rawEvents = root["events"] as? JsonArray ?: return null
        val rawRows = root["rows"] as? JsonArray ?: return null
        val events = ArrayList<EndgameKeystroke>(rawEvents.size)
        var clock = 0.0
        for (raw in rawEvents) {
            val e = raw as? JsonObject ?: return null
            val cell = index(e["cell"]) ?: return null
            val userId = string(e["userId"]) ?: return null
            val valueElement = e["value"] ?: return null
            val value = if (valueElement is JsonNull) null else string(valueElement) ?: return null
            val at = seconds(e["atSeconds"]) ?: return null
            // The clock never steps back (ENDGAME.md section 4), and play relies on it.
            if (at < clock) return null
            val correct = boolean(e["correct"]) ?: return null
            val first = boolean(e["first"]) ?: return null
            clock = at
            events += EndgameKeystroke(cell, userId, value, at, correct, first)
        }
        val rows = ArrayList<FinishedRow>(rawRows.size)
        for (raw in rawRows) {
            val r = raw as? JsonObject ?: return null
            val event = index(r["event"]) ?: return null
            if (event >= events.size) return null
            val clues = r["clues"] as? JsonArray ?: return null
            rows += FinishedRow(event, clues.map { clue(it) ?: return null })
        }
        return KeystrokesResponse(duration, events, rows)
    }

    /** The picks, in the order sent, or null when the body carries no list. A pick this build
     *  cannot read is dropped and the rest stand: a pick is dropped whole, never a game's picks. */
    public fun readPicks(body: String): List<WirePick>? = readPicksResponse(body)?.picks

    /** The picks and the titles, or null when the body carries no list of picks. Titles are
     *  additive: a body without them, or with a `titles` that is not the contract's shape, reads its
     *  picks exactly as [readPicks] does. A title this build cannot read is dropped and the rest
     *  stand, in the order sent; so is a person of `personalities`. */
    public fun readPicksResponse(body: String): PicksResponse? {
        val root = parse(body) as? JsonObject ?: return null
        val list = root["picks"] as? JsonArray ?: return null
        val reveal = ((root["titles"] as? JsonObject)?.get("reveal") as? JsonArray)?.mapNotNull { title(it) }
        val people = (root["personalities"] as? JsonArray)?.mapNotNull { personality(it) }.orEmpty()
        return PicksResponse(list.mapNotNull { pick(it) }, reveal?.let { WireTitles(it) }, people)
    }

    private fun personality(raw: JsonElement): WirePersonality? {
        val p = raw as? JsonObject ?: return null
        val userId = string(p["userId"]) ?: return null
        val name = sentence(p["name"]) ?: return null
        val line = sentence(p["line"]) ?: return null
        return WirePersonality(userId, string(p["kind"]).orEmpty(), name, line)
    }

    private fun title(raw: JsonElement): WireTitle? {
        val t = raw as? JsonObject ?: return null
        val kind = string(t["kind"]) ?: return null
        val userIds = (t["userIds"] as? JsonArray ?: return null).map { string(it) ?: return null }
        val at = seconds(t["atSeconds"]) ?: return null
        val cells = (t["cells"] as? JsonArray ?: return null).map { index(it) ?: return null }
        val name = sentence(t["name"]) ?: return null
        val line = sentence(t["line"]) ?: return null
        return WireTitle(kind, userIds, at, cells, name, line)
    }

    private fun sentence(raw: JsonElement?): WireSentence? {
        val obj = raw as? JsonObject ?: return null
        val key = string(obj["key"]) ?: return null
        val args = obj["args"] as? JsonObject ?: return null
        return WireSentence(key, args.mapValues { (_, v) -> value(v) })
    }

    private fun pick(raw: JsonElement): WirePick? {
        val p = raw as? JsonObject ?: return null
        val slot = string(p["slot"]) ?: return null
        val kind = string(p["kind"]) ?: return null
        val at = seconds(p["atSeconds"]) ?: return null
        val playFrom = seconds(p["playFromSeconds"]) ?: return null
        val cells = (p["cells"] as? JsonArray ?: return null).map { index(it) ?: return null }
        val sentences = (p["sentences"] as? JsonArray ?: return null).map { sentence(it) ?: return null }
        // Additive fields (PROTOCOL.md section 14): an unknown tier is full, and a short form that is
        // not a sentence is none. Any field this build has never heard of is ignored.
        val tier = if (string(p["tier"]) == "beat") WireTier.BEAT else WireTier.FULL
        return WirePick(slot, kind, at, playFrom, cells, sentences, tier, sentence(p["short"]))
    }

    private fun value(raw: JsonElement): WireValue {
        val obj = raw as? JsonObject ?: return WireValue.Unreadable
        if (obj.size != 1) return WireValue.Unreadable
        val (type, member) = obj.entries.first()
        return when (type) {
            "user" -> string(member)?.let { WireValue.User(it) }
            "clue" -> clue(member)?.let { WireValue.Clue(it) }
            "duration" -> seconds(member)?.let { WireValue.Duration(it) }
            "time" -> seconds(member)?.let { WireValue.Time(it) }
            "count" -> whole(member)?.let { WireValue.Count(it) }
            "number" -> whole(member)?.let { WireValue.Number(it) }
            "numeral" -> whole(member)?.let { WireValue.Numeral(it) }
            else -> null
        } ?: WireValue.Unreadable
    }

    private fun clue(raw: JsonElement?): ClueRef? {
        val obj = raw as? JsonObject ?: return null
        val number = index(obj["number"]) ?: return null
        val direction = when (string(obj["direction"])) {
            "across" -> Direction.ACROSS
            "down" -> Direction.DOWN
            else -> return null
        }
        return ClueRef(number, direction)
    }

    private fun parse(body: String): JsonElement? =
        runCatching { ProtocolJson.parseToJsonElement(body) }.getOrNull()

    private fun string(raw: JsonElement?): String? =
        (raw as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun boolean(raw: JsonElement?): Boolean? {
        val p = raw as? JsonPrimitive ?: return null
        if (p.isString) return null
        return when (p.content) {
            "true" -> true
            "false" -> false
            else -> null
        }
    }

    private fun number(raw: JsonElement?): Double? {
        val p = raw as? JsonPrimitive ?: return null
        if (p.isString || p is JsonNull) return null
        return p.content.toDoubleOrNull()?.takeIf { it.isFinite() }
    }

    /** Finite seconds, 0 or more. */
    private fun seconds(raw: JsonElement?): Double? = number(raw)?.takeIf { it >= 0.0 }

    /** A whole number, 0 or more (a JSON `4.0` is whole). */
    private fun whole(raw: JsonElement?): Int? {
        val n = number(raw) ?: return null
        if (n < 0.0 || n != kotlin.math.floor(n) || n > Int.MAX_VALUE) return null
        return n.toInt()
    }

    private fun index(raw: JsonElement?): Int? = whole(raw)
}
