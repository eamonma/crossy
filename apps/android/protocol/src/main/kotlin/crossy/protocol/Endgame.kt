// The endgame's two reads (design/post-game/ENDGAME.md section 7; PROTOCOL.md section 12):
// GET /games/{id}/keystrokes, the play log with every letter anyone typed, and
// GET /games/{id}/picks, the few moments worth a sentence, letter-free. The server decides what
// is told; this file only checks the shape of the answer. Twin of apps/web src/endgame/wire.ts.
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
    public fun readPicks(body: String): List<WirePick>? {
        val root = parse(body) as? JsonObject ?: return null
        val list = root["picks"] as? JsonArray ?: return null
        return list.mapNotNull { pick(it) }
    }

    private fun pick(raw: JsonElement): WirePick? {
        val p = raw as? JsonObject ?: return null
        val slot = string(p["slot"]) ?: return null
        val kind = string(p["kind"]) ?: return null
        val at = seconds(p["atSeconds"]) ?: return null
        val playFrom = seconds(p["playFromSeconds"]) ?: return null
        val cells = (p["cells"] as? JsonArray ?: return null).map { index(it) ?: return null }
        val sentences = (p["sentences"] as? JsonArray ?: return null).map { s ->
            val obj = s as? JsonObject ?: return null
            val key = string(obj["key"]) ?: return null
            val args = obj["args"] as? JsonObject ?: return null
            WireSentence(key, args.mapValues { (_, v) -> value(v) })
        }
        return WirePick(slot, kind, at, playFrom, cells, sentences)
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
