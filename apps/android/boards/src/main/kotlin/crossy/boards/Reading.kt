// What came over the wire, read as though anybody had written it. What cannot be read was never said, and a name nobody
// knows is passed over, so no part of a board can take the board with it.
package crossy.boards

import kotlin.math.floor
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull

object BoardReading {
    /** A strip to play, or null where there is none: the puzzle then finishes as it does without one. */
    fun strip(sent: JsonElement?): Strip? {
        val boards = sent["boards"].list?.takeIf { it.size <= StripLimit.BOARDS.most } ?: return null
        val things = things(sent["things"])
        return Strip(things, boards.mapIndexed { k, board -> board(board, k, things) }).takeIf { it.over.isEmpty() }
    }

    /** The layers of `art`, a maker's pictures and drawings alike. One that nothing known draws is passed over. */
    fun layers(sent: JsonElement?): List<ArtLayer> = sent.list.orEmpty().mapNotNull(::layer)

    internal fun drawing(sent: JsonElement?): Drawing? = unmeasured(sent)?.takeIf { it.fits }

    private fun layer(sent: JsonElement): ArtLayer? {
        val frame = frame(sent["frame"]) ?: return null
        val alt = words(sent["alt"])
        val on = name<SquaresKept>(sent["on"])
        val strength = share(sent["strength"])
        hash(sent["picture"])?.let { return ArtLayer.Picture(it, alt, frame, on, strength) }
        val drawing = drawing(sent["drawing"]) ?: return null
        val colors = colors(sent["colors"]) ?: return null
        return ArtLayer.Drawn(drawing.copy(marks = drawing.marks.map(::still)), colors, alt, frame, on, strength)
    }

    /** Only what never moves: a layer that said otherwise would say how the board will end. */
    private fun still(mark: Mark): Mark {
        fun first(track: Track?) = track?.let { Track.One(it.first) }
        return Mark(
            ink = (mark.ink as? Ink.Group)?.let { Ink.Group(it.marks.map(::still)) } ?: mark.ink,
            color = first(mark.color), line = first(mark.line), isCut = mark.isCut, see = first(mark.see), at = mark.at,
            inside = mark.inside,
        )
    }

    // MARK: A drawing

    private fun unmeasured(sent: JsonElement?): Drawing? {
        val box = numbers(sent["box"])?.takeIf { it.size == 4 && it[2] > 0 && it[3] > 0 } ?: return null
        val marks = sent["marks"].list ?: return null
        val paths = sent["paths"].list.orEmpty().map { it.text?.let(BoardPath::of) ?: BoardPath(emptyList()) }
        return Drawing(Box(box[0], box[1], box[2], box[3]), paths, marks.mapNotNull { mark(it, paths.size, deep = 1) })
    }

    private fun mark(sent: JsonElement, paths: Int, deep: Int): Mark? {
        val ink = ink(sent, paths, deep) ?: return null
        val at = sent["at"].list?.mapNotNull { one -> numbers(one)?.takeIf { it.size in 2..5 }?.let(::Place) }
        if (at?.isEmpty() == true) return null
        return Mark(
            ink = ink, color = track(sent["color"])?.takeIf(::isCounting), line = track(sent["line"]),
            isCut = (sent["cut"] as? JsonPrimitive)?.takeUnless { it.isString }?.booleanOrNull == true, see = track(sent["see"]), at = at,
            inside = count(sent["in"])?.takeIf { it < paths }, x = track(sent["x"]), y = track(sent["y"]), turn = track(sent["turn"]),
            size = track(sent["size"]), moves = part(sent["when"]), ease = name<Ease>(sent["ease"]),
        )
    }

    private fun ink(sent: JsonElement, paths: Int, deep: Int): Ink? {
        count(sent["path"])?.takeIf { it < paths }?.let { return Ink.Path(it) }
        sent["glow"].number?.takeIf { it > 0 }?.let { return Ink.Glow(it) }
        if (deep >= DrawingLimit.DEEP) return null
        return sent["marks"].list?.mapNotNull { mark(it, paths, deep + 1) }?.takeIf { it.isNotEmpty() }?.let(Ink::Group)
    }

    private fun track(sent: JsonElement?): Track? {
        sent.number?.let { return Track.One(it) }
        return numbers(sent)?.takeIf { it.size in 1..DrawingLimit.VALUES }?.let(Track::Through)
    }

    /** Each of its values can count into a list. */
    private fun isCounting(track: Track): Boolean = when (track) {
        is Track.One -> isCount(track.value)
        is Track.Through -> track.values.all(::isCount)
    }

    // MARK: A strip

    private fun things(sent: JsonElement?): List<Thing> =
        sent.list.orEmpty().mapNotNull(::thing).distinctBy { it.id }

    private fun thing(sent: JsonElement): Thing? {
        val id = sent["id"].text?.takeIf { it.isNotEmpty() } ?: return null
        val body = hash(sent["picture"])?.let(Thing.Body::Picture)
            ?: unmeasured(sent["drawing"])?.let(Thing.Body::Drawn) ?: return null
        return Thing(id, body, name<SquaresKept>(sent["on"]), name<Thing.Over>(sent["over"]), time(sent["ms"]))
    }

    private fun board(sent: JsonElement, k: Int, things: List<Thing>): StripBoard = StripBoard(
        ms = time(sent["ms"]).takeIf { k > 0 }, hold = time(sent["hold"]).takeIf { k > 0 },
        things = things.mapNotNull { thing -> (sent["things"][thing.id] as? JsonObject)?.let { thing.id to change(it) } }.toMap(),
        dark = share(sent["dark"]["to"])?.let { DarkChange(it, part(sent["dark"]["when"])) },
        gone = squares(sent["gone"]), lit = squares(sent["lit"])?.copy(line = words(sent["lit"]["line"])),
    )

    private fun change(sent: JsonObject): ThingChange = ThingChange(
        shown = share(sent["shown"]), way = name<Way>(sent["way"]), state = share(sent["state"]), strength = share(sent["strength"]),
        colors = colors(sent["colors"]), frame = frame(sent["frame"]), alt = words(sent["alt"]), changes = part(sent["when"]),
        moves = part(sent["moves"]),
    )

    private fun squares(sent: JsonElement?): SquaresChange? {
        val cells = sent["cells"].list ?: return null
        return SquaresChange(cells.mapNotNull(::count).distinct(), name<Way>(sent["way"]), part(sent["when"]))
    }

    // MARK: Values

    private operator fun JsonElement?.get(key: String): JsonElement? = (this as? JsonObject)?.get(key)
    private val JsonElement?.list: List<JsonElement>? get() = this as? JsonArray
    private val JsonElement?.text: String? get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

    /** A number that is one: not too large to hold. */
    private val JsonElement?.number: Double?
        get() = (this as? JsonPrimitive)?.takeUnless { it.isString }?.doubleOrNull?.takeIf { it.isFinite() }

    private inline fun <reified Name : Enum<Name>> name(sent: JsonElement?): Name? =
        sent.text?.let { text -> enumValues<Name>().find { it.wire == text } }

    private fun time(sent: JsonElement?): Double? = sent.number?.coerceAtLeast(0.0)
    private fun share(sent: JsonElement?): Double? = sent.number?.coerceIn(0.0, 1.0)
    private fun isCount(value: Double): Boolean = value >= 0 && value == floor(value)
    private fun count(sent: JsonElement?): Int? = sent.number?.takeIf(::isCount)?.toInt()
    private fun numbers(sent: JsonElement?): List<Double>? = sent.list?.map { it.number ?: return null }
    private fun part(sent: JsonElement?): Part? =
        numbers(sent)?.takeIf { it.size == 2 && it[0] <= it[1] }?.let { Part(it[0], it[1]) }

    private const val MOST_WORDS = 500

    private fun words(sent: JsonElement?): String? {
        val text = sent.text?.trim(::isSpace)?.takeIf { it.isNotEmpty() } ?: return null
        val isLong = text.codePointCount(0, text.length) > MOST_WORDS
        return if (isLong) text.substring(0, text.offsetByCodePoints(0, MOST_WORDS)) else text
    }

    private fun frame(sent: JsonElement?): ArtFrame? {
        val (x, y, w, h) = listOf("x", "y", "w", "h").map { sent[it].number ?: return null }
        return ArtFrame(x, y, w, h).takeIf { it.isSound }
    }

    private val HASH = Regex("[0-9a-f]{64}")
    private val COLOR = Regex("#[0-9A-Fa-f]{6}")

    private fun hash(sent: JsonElement?): String? = sent.text?.takeIf(HASH::matches)

    private fun colors(sent: JsonElement?): BoardColors? {
        fun light(sent: JsonElement?): List<Int>? = sent.list?.takeIf { it.size <= DrawingLimit.COLORS }?.map { one ->
            one.text?.takeIf(COLOR::matches)?.drop(1)?.toInt(16) ?: return null
        }
        val day = light(sent["day"]) ?: return null
        val night = light(sent["night"])?.takeIf { it.size == day.size } ?: return null
        return BoardColors(day, night)
    }
}
