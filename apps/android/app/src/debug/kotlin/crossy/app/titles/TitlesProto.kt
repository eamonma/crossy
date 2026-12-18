// PROTOTYPE, debug builds only. The endgame's titles (design/post-game/ENDGAME.md section 5.9,
// version 2) on Android, for review: the wire's `titles` body read into plain values, the order they
// play in, how long each one stands, and each name and line said from the generated catalog. The twin of the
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

/**
 * One title: its kind's name over the counted fact said aloud, the people it names (none for a
 * moment that is the whole room's), its moment and the squares it lifts.
 */
data class Title(
    /** For drawing only; never chooses words. */
    val kind: String,
    val userIds: List<String>,
    val atSeconds: Double,
    val cells: List<Int>,
    val name: Sentence,
    val line: Sentence,
)

/** Up to five titles in playing order, the rarest last. */
data class Titles(val reveal: List<Title>)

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
 * The order the titles play in: the server's, the rarest last (ENDGAME.md 5.9). Rooms may be
 * compared, people never (ENDGAME-SURFACE.md rule 19), so nothing here re-sorts them by moment,
 * person or count. A title naming one person is a credit; naming two or more, or nobody (the
 * room's moment), a shared card. There are no bows and no room title in version 2.
 */
object Bill {
    sealed interface Card {
        data class Person(val index: Int) : Card
        data class Together(val index: Int) : Card
    }

    fun cards(titles: Titles): List<Card> =
        titles.reveal.mapIndexed { i, t -> if (t.userIds.size == 1) Card.Person(i) else Card.Together(i) }

    /**
     * What the share card and the Rooms card carry until the owner rules on it (ENDGAME.md section
     * 11, question 11): the rarest title that names nobody, or none.
     */
    fun roomMoment(titles: Titles): Int? = titles.reveal.indexOfLast { it.userIds.isEmpty() }.takeIf { it >= 0 }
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

/**
 * The wire's `titles` body (ENDGAME.md section 7.2, version 2) read into [Titles]:
 * `{ reveal: [{ kind, userIds, atSeconds, cells, name, line }] }`. A device reads titles as it reads
 * picks: a title this build cannot read, or whose key, value type or argument it does not know, is
 * dropped and the rest stand, in the order sent.
 */
object TitlesWire {
    /** [says] is whether this build can say a name or a line; the catalog's, by default. */
    fun read(body: JsonElement?, says: (Sentence) -> Boolean = { TitleWords.say(it) != null }): Titles? {
        val b = body as? JsonObject ?: return null
        val raw = b["reveal"] as? JsonArray ?: return null
        val reveal = raw.mapNotNull { r ->
            val t = r as? JsonObject ?: return@mapNotNull null
            val ids = t["userIds"] as? JsonArray ?: return@mapNotNull null
            val users = ids.mapNotNull { string(it) }
            if (users.size != ids.size) return@mapNotNull null
            val name = sentence(t["name"])?.takeIf(says) ?: return@mapNotNull null
            val line = sentence(t["line"])?.takeIf(says) ?: return@mapNotNull null
            Title(
                kind = string(t["kind"]) ?: return@mapNotNull null,
                userIds = users,
                atSeconds = number(t["atSeconds"]) ?: return@mapNotNull null,
                cells = cells(t["cells"]) ?: return@mapNotNull null,
                name = name,
                line = line,
            )
        }
        return Titles(reveal)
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

/**
 * The web prototype's sample rooms (apps/web/src/demo/titles/rooms.json), from the debug asset
 * titles-proto/rooms.json: the titles voice sheet's seeded simulations, each with the same
 * hand-written version 2 reveal, beside what a device holds.
 */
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
 * A title's name and line, said from the generated catalog (copy/endgame.yaml, endgame.title,
 * version 2). The server chose the words; this looks the key up and formats each value by its
 * type, with the one value type titles add: a numeral, written out from endgame.numeral under ten
 * and as digits from ten. Spans and moments read in rounded prose (endgame.reveal.duration,
 * endgame.reveal.moment), rounded by vectors/endgame/titles/durations.json. A key, value type or
 * argument this build does not know says nothing (null). One row per key in use in
 * vectors/endgame/titles/keys.json; the first titles' retired keys are not read.
 */
object TitleWords {
    enum class V { COUNT, NUMBER, NUMERAL, CLUE, DURATION, TIME, USER }

    class Arg(val text: String, val int: Int = 0)

    class Line(val types: Map<String, V>, val format: (Map<String, Arg>) -> String)

    val table: Map<String, Line> = mapOf(
        "sprinter.name" to Line(emptyMap()) { Copy.endgame.title.sprinter.name },
        "sprinter.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.sprinter.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "headliner.name" to Line(emptyMap()) { Copy.endgame.title.headliner.name },
        "headliner.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE, "span" to V.DURATION)) { Copy.endgame.title.headliner.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text, it.getValue("span").text) },
        "iceBreaker.name" to Line(emptyMap()) { Copy.endgame.title.iceBreaker.name },
        "iceBreaker.line" to Line(mapOf("clue" to V.CLUE, "span" to V.DURATION)) { Copy.endgame.title.iceBreaker.line(it.getValue("clue").text, it.getValue("span").text) },
        "canOpener.name" to Line(emptyMap()) { Copy.endgame.title.canOpener.name },
        "canOpener.line" to Line(mapOf("clue" to V.CLUE, "span" to V.DURATION, "count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.canOpener.line(it.getValue("clue").text, it.getValue("span").text, it.getValue("count").int, it.getValue("amount").text) },
        "saboteur.name" to Line(emptyMap()) { Copy.endgame.title.saboteur.name },
        "saboteur.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.saboteur.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "proofreader.name" to Line(emptyMap()) { Copy.endgame.title.proofreader.name },
        "proofreader.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.proofreader.line(it.getValue("count").int, it.getValue("amount").text) },
        "referee.name" to Line(emptyMap()) { Copy.endgame.title.referee.name },
        "referee.line" to Line(mapOf("time" to V.TIME, "count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.referee.line(it.getValue("time").text, it.getValue("count").int, it.getValue("amount").text) },
        "houseSitter.name" to Line(emptyMap()) { Copy.endgame.title.houseSitter.name },
        "houseSitter.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.houseSitter.line(it.getValue("count").int, it.getValue("amount").text) },
        "bloodhound.name" to Line(emptyMap()) { Copy.endgame.title.bloodhound.name },
        "bloodhound.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.bloodhound.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "closer.name" to Line(emptyMap()) { Copy.endgame.title.closer.name },
        "closer.line" to Line(mapOf("clue" to V.CLUE, "span" to V.DURATION)) { Copy.endgame.title.closer.line(it.getValue("clue").text, it.getValue("span").text) },
        "safecracker.name" to Line(emptyMap()) { Copy.endgame.title.safecracker.name },
        "safecracker.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.safecracker.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "cavalry.name" to Line(emptyMap()) { Copy.endgame.title.cavalry.name },
        "cavalry.line" to Line(mapOf("time" to V.TIME, "count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.cavalry.line(it.getValue("time").text, it.getValue("count").int, it.getValue("amount").text) },
        "seesaw.name" to Line(emptyMap()) { Copy.endgame.title.seesaw.name },
        "seesaw.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.seesaw.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "seesaw.lineEvery" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.seesaw.lineEvery(it.getValue("clue").text) },
        "pillowFight.name" to Line(emptyMap()) { Copy.endgame.title.pillowFight.name },
        "pillowFight.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.pillowFight.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "jinx.name" to Line(emptyMap()) { Copy.endgame.title.jinx.name },
        "jinx.line" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.jinx.line(it.getValue("clue").text) },
        "potluck.name" to Line(emptyMap()) { Copy.endgame.title.potluck.name },
        "potluck.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "clue" to V.CLUE)) { Copy.endgame.title.potluck.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("clue").text) },
        "potluck.lineOneEach" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.potluck.lineOneEach(it.getValue("clue").text) },
        "hinge.name" to Line(emptyMap()) { Copy.endgame.title.hinge.name },
        "hinge.line" to Line(mapOf("clue" to V.CLUE, "other" to V.CLUE)) { Copy.endgame.title.hinge.line(it.getValue("clue").text, it.getValue("other").text) },
        "dominoes.name" to Line(emptyMap()) { Copy.endgame.title.dominoes.name },
        "dominoes.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.dominoes.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "allHands.name" to Line(emptyMap()) { Copy.endgame.title.allHands.name },
        "allHands.line" to Line(mapOf("clue" to V.CLUE)) { Copy.endgame.title.allHands.line(it.getValue("clue").text) },
        "hunt.name" to Line(emptyMap()) { Copy.endgame.title.hunt.name },
        "hunt.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.hunt.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "secondWind.name" to Line(emptyMap()) { Copy.endgame.title.secondWind.name },
        "secondWind.line" to Line(mapOf("span" to V.DURATION)) { Copy.endgame.title.secondWind.line(it.getValue("span").text) },
        "secondWind.lineSolo" to Line(mapOf("span" to V.DURATION)) { Copy.endgame.title.secondWind.lineSolo(it.getValue("span").text) },
        "slowCooker.name" to Line(emptyMap()) { Copy.endgame.title.slowCooker.name },
        "slowCooker.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.slowCooker.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "slowCooker.lineSolo" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.slowCooker.lineSolo(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "blitz.name" to Line(emptyMap()) { Copy.endgame.title.blitz.name },
        "blitz.line" to Line(mapOf("squares" to V.NUMBER, "span" to V.DURATION)) { Copy.endgame.title.blitz.line(it.getValue("squares").int, it.getValue("span").text) },
        "rushHour.name" to Line(emptyMap()) { Copy.endgame.title.rushHour.name },
        "rushHour.line" to Line(mapOf("squares" to V.NUMBER, "count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.rushHour.line(it.getValue("squares").int, it.getValue("count").int, it.getValue("amount").text) },
        "wave.name" to Line(emptyMap()) { Copy.endgame.title.wave.name },
        "wave.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL, "span" to V.DURATION)) { Copy.endgame.title.wave.line(it.getValue("count").int, it.getValue("amount").text, it.getValue("span").text) },
        "slowBurn.name" to Line(emptyMap()) { Copy.endgame.title.slowBurn.name },
        "slowBurn.line" to Line(mapOf("span" to V.DURATION)) { Copy.endgame.title.slowBurn.line(it.getValue("span").text) },
        "fullHouse.name" to Line(emptyMap()) { Copy.endgame.title.fullHouse.name },
        "fullHouse.line" to Line(mapOf("count" to V.COUNT, "amount" to V.NUMERAL)) { Copy.endgame.title.fullHouse.line(it.getValue("count").int, it.getValue("amount").text) },
        "veto.name" to Line(emptyMap()) { Copy.endgame.title.veto.name },
        "veto.line" to Line(mapOf("time" to V.TIME)) { Copy.endgame.title.veto.line(it.getValue("time").text) },
    )

    fun say(s: Sentence): String? {
        val line = table[s.key] ?: return null
        // An argument this build does not know is as unsayable as a key it does not know.
        if (s.args.keys.any { it !in line.types }) return null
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
