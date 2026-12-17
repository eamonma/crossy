// PROTOTYPE, debug builds only. The endgame's titles (design/post-game/ENDGAME.md section 5.9) on
// Android, for review: the wire's `titles` body read into plain values, the order the credits run
// in, how long each one stands, and each line said from the generated catalog. The twin of the
// iOS prototype (apps/ios/Sources/CrossyUI/TitlesProto). Nothing here is wired to a server, and the
// release build carries none of it.

package crossy.app.titles

import crossy.design.IdentityColor
import crossy.design.IdentityRoster
import crossy.ui.copy.Copy
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** A catalog key under endgame.title with its typed values, as the wire sends a line. */
data class Sentence(val key: String, val args: Map<String, JsonElement>)

data class Credit(
    val userId: String,
    /** For drawing only; never chooses words. */
    val kind: String,
    val atSeconds: Double,
    val cells: List<Int>,
    val name: Sentence,
    val detail: Sentence,
)

data class Shared(
    val kind: String,
    val userIds: List<String>,
    val atSeconds: Double,
    val cells: List<Int>,
    val name: Sentence,
    val detail: Sentence,
)

data class RoomTitle(
    val kind: String,
    val atSeconds: Double,
    val cells: List<Int>,
    val name: Sentence,
    val detail: Sentence,
)

data class Titles(
    val credits: List<Credit>,
    val shared: List<Shared>,
    /** People at the finish with no title: a name and a colour, no words. */
    val bows: List<String>,
    val room: RoomTitle?,
)

data class Person(val userId: String, val name: String, val color: IdentityColor)

/** A finished room as a device holds it, with its titles. */
data class TitledRoom(
    val key: String,
    val label: String,
    val rows: Int,
    val cols: Int,
    /** The finished board's letters, row-major; null for a black square. */
    val letters: List<Char?>,
    val people: List<Person>,
    /** Each square's owner, an index into [people], or -1. */
    val owners: List<Int>,
    val finishSeconds: Double,
    val titles: Titles,
    /** When each square went in, as a share of the solve, or -1. */
    val filled: List<Double> = emptyList(),
) {
    fun person(id: String): Person? = people.firstOrNull { it.userId == id }
    fun isBlock(cell: Int): Boolean = letters.getOrNull(cell) == null
    val isMini: Boolean get() = rows <= 7

    /** A display headline, as the Rooms list would carry the puzzle's title. Prototype text. */
    val headline: String get() = if (isMini) "Thursday mini" else "Thursday daily"
}

/**
 * The order the credits run in. Rooms may be compared, people never (ENDGAME-SURFACE.md rule 19):
 * the people's credits run in the order their acts happened, as the wire sends them, never by a
 * count; then what two or more made together, in the same order; then the bows. The room title
 * opens or closes the bill, by direction.
 */
object Bill {
    enum class RoomAt { FIRST, LAST }

    sealed interface Card {
        data object Room : Card
        data class Person(val index: Int) : Card
        data class Together(val index: Int) : Card
        data object Bows : Card
    }

    fun cards(titles: Titles, roomAt: RoomAt): List<Card> {
        // A stable sort on the moment: two acts at one moment keep the order the server sent.
        val credits = titles.credits.indices.sortedBy { titles.credits[it].atSeconds }.map { Card.Person(it) }
        val shared = titles.shared.indices.sortedBy { titles.shared[it].atSeconds }.map { Card.Together(it) }
        val out = mutableListOf<Card>()
        out += credits
        out += shared
        if (titles.bows.isNotEmpty()) out += Card.Bows
        if (titles.room != null) {
            if (roomAt == RoomAt.FIRST) out.add(0, Card.Room) else out += Card.Room
        }
        return out
    }
}

/**
 * How long each card stands, by the reading rule (ENDGAME-SURFACE.md rules 5 and 25): READ_LEAD to
 * find it and its words at READ_RATE, between STAND_MIN and STAND_MAX, in wall seconds, never cut
 * short. The words are what the screen says on the card: the names, the title and its detail.
 */
object Reel {
    const val READ_LEAD = 0.5
    const val READ_RATE = 2.8
    const val STAND_MIN = 1.6
    const val STAND_MAX = 4.5

    /** The change between two cards, a cross-fade, which belongs to neither card's reading. */
    const val GAP = 0.6

    data class Slot(val start: Double, val stand: Double) {
        val end: Double get() = start + stand
    }

    /** The runs of non-space characters. */
    fun words(line: String): Int = line.split(Regex("\\s+")).count { it.isNotEmpty() }

    fun readTime(words: Int): Double = (READ_LEAD + words / READ_RATE).coerceIn(STAND_MIN, STAND_MAX)

    fun schedule(lines: List<String>, gap: Double = GAP): List<Slot> {
        var at = 0.0
        return lines.map { line ->
            val stand = readTime(words(line))
            Slot(at, stand).also { at += stand + gap }
        }
    }

    /** The card up at [t]: the last one started; the last holds. Null before the first. */
    fun up(t: Double, slots: List<Slot>): Int? =
        slots.indexOfLast { it.start <= t + 1e-9 }.takeIf { it >= 0 }

    fun length(slots: List<Slot>): Double = slots.lastOrNull()?.end ?: 0.0
}

/** The wire's `titles` body read into [Titles]. A title this build cannot read is dropped. */
object TitlesWire {
    fun read(body: JsonElement?): Titles? {
        val b = body as? JsonObject ?: return null
        val rawCredits = b["credits"] as? JsonArray ?: return null
        val credits = rawCredits.mapNotNull { raw ->
            val c = raw as? JsonObject ?: return@mapNotNull null
            Credit(
                userId = string(c["userId"]) ?: return@mapNotNull null,
                kind = string(c["kind"]) ?: return@mapNotNull null,
                atSeconds = number(c["atSeconds"]) ?: return@mapNotNull null,
                cells = cells(c["cells"]) ?: return@mapNotNull null,
                name = sentence(c["name"]) ?: return@mapNotNull null,
                detail = sentence(c["detail"]) ?: return@mapNotNull null,
            )
        }
        val shared = (b["shared"] as? JsonArray).orEmpty().mapNotNull { raw ->
            val s = raw as? JsonObject ?: return@mapNotNull null
            val ids = (s["userIds"] as? JsonArray)?.mapNotNull { string(it) } ?: return@mapNotNull null
            if (ids.size < 2) return@mapNotNull null
            Shared(
                kind = string(s["kind"]) ?: return@mapNotNull null,
                userIds = ids,
                atSeconds = number(s["atSeconds"]) ?: return@mapNotNull null,
                cells = cells(s["cells"]) ?: return@mapNotNull null,
                name = sentence(s["name"]) ?: return@mapNotNull null,
                detail = sentence(s["detail"]) ?: return@mapNotNull null,
            )
        }
        val bows = (b["bows"] as? JsonArray).orEmpty().mapNotNull { string(it) }
        val room = (b["room"] as? JsonObject)?.let { r ->
            RoomTitle(
                kind = string(r["kind"]) ?: return@let null,
                atSeconds = number(r["atSeconds"]) ?: return@let null,
                cells = cells(r["cells"]) ?: return@let null,
                name = sentence(r["name"]) ?: return@let null,
                detail = sentence(r["detail"]) ?: return@let null,
            )
        }
        return Titles(credits, shared, bows, room)
    }

    private fun string(e: JsonElement?): String? =
        (e as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun number(e: JsonElement?): Double? =
        (e as? JsonPrimitive)?.takeIf { !it.isString && it.booleanOrNull == null }?.doubleOrNull
            ?.takeIf { it.isFinite() && it >= 0 }

    private fun cells(e: JsonElement?): List<Int>? {
        val a = e as? JsonArray ?: return null
        return a.map { (it as? JsonPrimitive)?.intOrNull ?: return null }
    }

    private fun sentence(e: JsonElement?): Sentence? {
        val s = e as? JsonObject ?: return null
        val key = string(s["key"]) ?: return null
        val args = s["args"] as? JsonObject ?: return null
        return Sentence(key, args)
    }
}

/** The realistic rooms of the titles voice sheet, from the debug asset titles-proto/rooms.json. */
object TitlesFixtures {
    private val roster = IdentityRoster.colors.associateBy { it.name }

    fun read(text: String): List<TitledRoom> =
        Json.parseToJsonElement(text).jsonArray.mapNotNull { room(it.jsonObject) }

    private fun room(d: JsonObject): TitledRoom? {
        val titles = TitlesWire.read(d["titles"]) ?: return null
        val letters = d["letters"]!!.jsonPrimitive.content.map { if (it == '#') null else it }
        val people = d["people"]!!.jsonArray.map {
            val p = it.jsonObject
            Person(
                p["userId"]!!.jsonPrimitive.content,
                p["name"]!!.jsonPrimitive.content,
                roster.getValue(p["color"]!!.jsonPrimitive.content),
            )
        }
        return TitledRoom(
            key = d["key"]!!.jsonPrimitive.content,
            label = d["label"]!!.jsonPrimitive.content,
            rows = d["rows"]!!.jsonPrimitive.intOrNull!!,
            cols = d["cols"]!!.jsonPrimitive.intOrNull!!,
            letters = letters,
            people = people,
            owners = d["owners"]!!.jsonArray.map { it.jsonPrimitive.intOrNull ?: -1 },
            finishSeconds = d["finishSeconds"]!!.jsonPrimitive.doubleOrNull ?: 0.0,
            titles = titles,
            filled = (d["filled"] as? JsonArray)?.map { it.jsonPrimitive.doubleOrNull ?: -1.0 }.orEmpty(),
        )
    }
}

/**
 * A title's name and detail, said from the generated catalog (copy/endgame.yaml, endgame.title).
 * The server chose the words; this looks the key up and formats each value by its type, with the
 * two value types titles add: a region, passed to the message's select as it is, and a numeral,
 * written out from endgame.numeral under ten and as digits from ten. Spans and moments read in rounded
 * prose (endgame.reveal.duration, endgame.reveal.moment), rounded by
 * vectors/endgame/titles/durations.json. A key, value type or argument this build does not know says
 * nothing (null). One row per key of vectors/endgame/titles/keys.json.
 */
object TitleWords {
    enum class V { COUNT, NUMBER, NUMERAL, REGION, CLUE, DURATION, TIME, USER }

    class Arg(val text: String, val int: Int = 0)

    class Line(val types: Map<String, V>, val format: (Map<String, Arg>) -> String)

    private val regions = setOf(
        "northwest", "north", "northeast", "west", "middle", "east", "southwest", "south", "southeast",
    )


    val table: Map<String, Line> = mapOf(
        "name.run.a" to Line(emptyMap()) { Copy.endgame.title.name.run.a },
        "name.run.b" to Line(emptyMap()) { Copy.endgame.title.name.run.b },
        "name.run.c" to Line(emptyMap()) { Copy.endgame.title.name.run.c },
        "name.brokeQuiet.a" to Line(emptyMap()) { Copy.endgame.title.name.brokeQuiet.a },
        "name.brokeQuiet.b" to Line(emptyMap()) { Copy.endgame.title.name.brokeQuiet.b },
        "name.brokeQuiet.c" to Line(emptyMap()) { Copy.endgame.title.name.brokeQuiet.c },
        "name.fixed.a" to Line(emptyMap()) { Copy.endgame.title.name.fixed.a },
        "name.fixed.b" to Line(emptyMap()) { Copy.endgame.title.name.fixed.b },
        "name.fixed.c" to Line(emptyMap()) { Copy.endgame.title.name.fixed.c },
        "name.wroteOver.a" to Line(emptyMap()) { Copy.endgame.title.name.wroteOver.a },
        "name.wroteOver.b" to Line(emptyMap()) { Copy.endgame.title.name.wroteOver.b },
        "name.wroteOver.c" to Line(emptyMap()) { Copy.endgame.title.name.wroteOver.c },
        "name.calledCheck.a" to Line(emptyMap()) { Copy.endgame.title.name.calledCheck.a },
        "name.calledCheck.b" to Line(emptyMap()) { Copy.endgame.title.name.calledCheck.b },
        "name.calledCheck.c" to Line(emptyMap()) { Copy.endgame.title.name.calledCheck.c },
        "name.firstBack.a" to Line(emptyMap()) { Copy.endgame.title.name.firstBack.a },
        "name.firstBack.b" to Line(emptyMap()) { Copy.endgame.title.name.firstBack.b },
        "name.firstBack.c" to Line(emptyMap()) { Copy.endgame.title.name.firstBack.c },
        "name.lastSquare.a" to Line(emptyMap()) { Copy.endgame.title.name.lastSquare.a },
        "name.lastSquare.b" to Line(emptyMap()) { Copy.endgame.title.name.lastSquare.b },
        "name.lastSquare.c" to Line(emptyMap()) { Copy.endgame.title.name.lastSquare.c },
        "name.openedRegion.a" to Line(mapOf("region" to V.REGION)) { Copy.endgame.title.name.openedRegion.a(it.getValue("region").text) },
        "name.openedRegion.b" to Line(mapOf("region" to V.REGION)) { Copy.endgame.title.name.openedRegion.b(it.getValue("region").text) },
        "name.tookRegion.a" to Line(mapOf("region" to V.REGION)) { Copy.endgame.title.name.tookRegion.a(it.getValue("region").text) },
        "name.tookRegion.b" to Line(mapOf("region" to V.REGION)) { Copy.endgame.title.name.tookRegion.b(it.getValue("region").text) },
        "name.wholeWord.a" to Line(emptyMap()) { Copy.endgame.title.name.wholeWord.a },
        "name.wholeWord.b" to Line(emptyMap()) { Copy.endgame.title.name.wholeWord.b },
        "name.wholeWord.c" to Line(emptyMap()) { Copy.endgame.title.name.wholeWord.c },
        "name.inARow.a" to Line(emptyMap()) { Copy.endgame.title.name.inARow.a },
        "name.inARow.b" to Line(emptyMap()) { Copy.endgame.title.name.inARow.b },
        "name.inARow.c" to Line(emptyMap()) { Copy.endgame.title.name.inARow.c },
        "name.closedRegion.a" to Line(mapOf("region" to V.REGION)) { Copy.endgame.title.name.closedRegion.a(it.getValue("region").text) },
        "name.closedRegion.b" to Line(mapOf("region" to V.REGION)) { Copy.endgame.title.name.closedRegion.b(it.getValue("region").text) },
        "name.startedWord.a" to Line(emptyMap()) { Copy.endgame.title.name.startedWord.a },
        "name.startedWord.b" to Line(emptyMap()) { Copy.endgame.title.name.startedWord.b },
        "name.startedWord.c" to Line(emptyMap()) { Copy.endgame.title.name.startedWord.c },
        "name.squaresIn.a" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.name.squaresIn.a(it.getValue("clue").text) },
        "name.squaresIn.b" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.name.squaresIn.b(it.getValue("clue").text) },
        "name.hands.a" to Line(emptyMap()) { Copy.endgame.title.name.hands.a },
        "name.hands.b" to Line(emptyMap()) { Copy.endgame.title.name.hands.b },
        "name.hands.c" to Line(emptyMap()) { Copy.endgame.title.name.hands.c },
        "name.backAndForth.a" to Line(emptyMap()) { Copy.endgame.title.name.backAndForth.a },
        "name.backAndForth.b" to Line(emptyMap()) { Copy.endgame.title.name.backAndForth.b },
        "name.backAndForth.c" to Line(emptyMap()) { Copy.endgame.title.name.backAndForth.c },
        "name.tugOfWar.a" to Line(emptyMap()) { Copy.endgame.title.name.tugOfWar.a },
        "name.tugOfWar.b" to Line(emptyMap()) { Copy.endgame.title.name.tugOfWar.b },
        "name.tugOfWar.c" to Line(emptyMap()) { Copy.endgame.title.name.tugOfWar.c },
        "name.lastTwo.a" to Line(emptyMap()) { Copy.endgame.title.name.lastTwo.a },
        "name.lastTwo.b" to Line(emptyMap()) { Copy.endgame.title.name.lastTwo.b },
        "credit.run" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.credit.run(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "credit.brokeQuiet" to Line(mapOf("clue" to V.CLUE, "span" to V.DURATION)) { Copy.endgame.title.credit.brokeQuiet(it.getValue("clue").text, it.getValue("span").text) },
        "credit.brokeDrought" to Line(mapOf("clue" to V.CLUE, "span" to V.DURATION)) { Copy.endgame.title.credit.brokeDrought(it.getValue("clue").text, it.getValue("span").text) },
        "credit.fixed" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.credit.fixed(it.getValue("count").int, it.getValue("amount").text) },
        "credit.fixedIn" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.credit.fixedIn(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "credit.wroteOver" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.credit.wroteOver(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "credit.calledCheck" to Line(mapOf("time" to V.TIME, "count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.credit.calledCheck(it.getValue("time").text, it.getValue("count").int, it.getValue("amount").text) },
        "credit.firstBack" to Line(mapOf("span" to V.DURATION)) { Copy.endgame.title.credit.firstBack(it.getValue("span").text) },
        "credit.lastSquare" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.credit.lastSquare(it.getValue("clue").text) },
        "credit.lastSquareFound" to Line(mapOf("span" to V.DURATION)) { Copy.endgame.title.credit.lastSquareFound(it.getValue("span").text) },
        "credit.openedRegion" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.credit.openedRegion(it.getValue("clue").text) },
        "credit.tookRegion" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.credit.tookRegion(it.getValue("count").int, it.getValue("amount").text) },
        "credit.wholeWord" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.credit.wholeWord(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "credit.inARow" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.credit.inARow(it.getValue("count").int, it.getValue("amount").text) },
        "credit.closedRegion" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.credit.closedRegion(it.getValue("count").int, it.getValue("amount").text) },
        "credit.closedRegionLast" to Line(emptyMap()) { Copy.endgame.title.credit.closedRegionLast },
        "credit.startedWord" to Line(mapOf("clue" to V.CLUE, "time" to V.TIME)) { Copy.endgame.title.credit.startedWord(it.getValue("clue").text, it.getValue("time").text) },
        "credit.squaresIn" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.credit.squaresIn(it.getValue("count").int, it.getValue("amount").text) },
        "shared.hands" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.shared.hands(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "shared.backAndForth" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.shared.backAndForth(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "shared.tugOfWar" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.shared.tugOfWar(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "shared.lastTwo" to Line(emptyMap()) { Copy.endgame.title.shared.lastTwo },
        "room.backIn" to Line(mapOf("squares" to V.NUMBER, "count" to V.COUNT)) { Copy.endgame.title.room.backIn(it.getValue("squares").int, it.getValue("count").int) },
        "room.backAtOnce" to Line(mapOf("count" to V.COUNT)) { Copy.endgame.title.room.backAtOnce(it.getValue("count").int) },
        "room.backInDetail" to Line(mapOf("count" to V.COUNT, "span" to V.DURATION)) { Copy.endgame.title.room.backInDetail(it.getValue("count").int, it.getValue("span").text) },
        "room.everybodyIn" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.room.everybodyIn(it.getValue("clue").text) },
        "room.everybodyInDetail" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.room.everybodyInDetail(it.getValue("count").int, it.getValue("amount").text) },
        "room.intermission" to Line(mapOf("count" to V.COUNT)) { Copy.endgame.title.room.intermission(it.getValue("count").int) },
        "room.intermissionDays" to Line(mapOf("count" to V.COUNT)) { Copy.endgame.title.room.intermissionDays(it.getValue("count").int) },
        "room.intermissionDetail" to Line(mapOf("span" to V.DURATION)) { Copy.endgame.title.room.intermissionDetail(it.getValue("span").text) },
        "room.hunt" to Line(mapOf("count" to V.COUNT)) { Copy.endgame.title.room.hunt(it.getValue("count").int) },
        "room.huntDetail" to Line(mapOf("full" to V.TIME, "done" to V.TIME)) { Copy.endgame.title.room.huntDetail(it.getValue("full").text, it.getValue("done").text) },
    )

    fun say(s: Sentence): String? {
        val line = table[s.key] ?: return null
        val args = mutableMapOf<String, Arg>()
        for ((name, type) in line.types) args[name] = format(s.args[name], type) ?: return null
        return line.format(args)
    }

    /** A span's unit, as vectors/endgame/titles/durations.json names it. */
    enum class SpanUnit(val key: String) { UNDER_SECOND("underSecond"), SECOND("second"), MINUTE("minute"), HOUR("hour"), DAY("day") }

    data class Span(val unit: SpanUnit, val amount: Int)

    /**
     * The largest unit reached, rounded to nearest with ties up; 60 seconds, 60 minutes and 48 hours
     * promote (vectors/endgame/titles/durations.json). Each scale rounds from the original span, so
     * rounding seconds never pushes a minute across its midpoint.
     */
    fun span(seconds: Double): Span {
        if (seconds < 1) return Span(SpanUnit.UNDER_SECOND, 0)
        fun at(scale: Double) = kotlin.math.floor(seconds / scale + 0.5).toInt()
        return when {
            at(1.0) < 60 -> Span(SpanUnit.SECOND, at(1.0))
            at(60.0) < 60 -> Span(SpanUnit.MINUTE, at(60.0))
            at(3600.0) < 48 -> Span(SpanUnit.HOUR, at(3600.0))
            else -> Span(SpanUnit.DAY, at(86400.0))
        }
    }

    /** A span in rounded prose, like four minutes. */
    fun duration(seconds: Double): String {
        val (unit, count) = span(seconds)
        val amount = numeral(count)
        val d = Copy.endgame.reveal.duration
        return when (unit) {
            SpanUnit.UNDER_SECOND -> d.underSecond
            SpanUnit.SECOND -> d.second(count, amount)
            SpanUnit.MINUTE -> d.minute(count, amount)
            SpanUnit.HOUR -> d.hour(count, amount)
            SpanUnit.DAY -> d.day(count, amount)
        }
    }

    /** A number under ten as a word, ten up in digits. */
    fun numeral(n: Int): String = if (n < 10) Copy.endgame.numeral("d$n") else n.toString()

    /** The reveal's closing line: the room's, or the solver's alone. */
    fun closing(solo: Boolean): String =
        if (solo) Copy.endgame.reveal.closing.solo else Copy.endgame.reveal.closing.room

    /** Clock digits: M:SS under an hour, H:MM:SS from an hour, floored to a second. */
    fun clockDigits(seconds: Double): String {
        val n = seconds.toLong()
        val h = n / 3600
        val m = (n % 3600) / 60
        val s = n % 60
        return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%d:%02d".format(m, s)
    }

    private fun format(e: JsonElement?, type: V): Arg? {
        val o = e as? JsonObject ?: return null
        if (o.size != 1) return null
        val (tag, value) = o.entries.first()
        val p = value as? JsonPrimitive
        return when {
            (type == V.COUNT && tag == "count") || (type == V.NUMBER && tag == "number") ->
                whole(p)?.let { Arg(it.toString(), it) }
            type == V.NUMERAL && tag == "numeral" ->
                whole(p)?.let { Arg(numeral(it), it) }
            type == V.REGION && tag == "region" ->
                p?.takeIf { it.isString && it.content in regions }?.let { Arg(it.content) }
            type == V.CLUE && tag == "clue" -> {
                val c = value as? JsonObject ?: return null
                val n = whole(c["number"] as? JsonPrimitive) ?: return null
                val d = (c["direction"] as? JsonPrimitive)?.content?.takeIf { it == "across" || it == "down" }
                    ?: return null
                Arg(Copy.solve.clueName(n, d))
            }
            type == V.DURATION && tag == "duration" ->
                p?.doubleOrNull?.takeIf { it >= 0 }?.let { Arg(duration(it)) }
            type == V.TIME && tag == "time" ->
                p?.doubleOrNull?.takeIf { it >= 0 }?.let { Arg(Copy.endgame.reveal.moment(duration(it))) }
            else -> null
        }
    }

    private fun whole(p: JsonPrimitive?): Int? {
        if (p == null || p.isString || p == JsonNull) return null
        val d = p.doubleOrNull ?: return null
        return if (d >= 0 && d == kotlin.math.floor(d) && d < 1e9) d.toInt() else null
    }
}
