// Every number that decides how the back of a solved puzzle looks, as this app's copy of the one file has them
// (packages/long-player/long-player.json). None is written down here.

package crossy.longplayer

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

object Numbers {
    private val file: JsonObject =
        checkNotNull(Numbers::class.java.getResourceAsStream("long-player.json")) { "the numbers are not in the app" }
            .use { Json.parseToJsonElement(it.reader().readText()).jsonObject }

    /** Points to the puzzle's longer side. */
    val points = file.n("points").toInt()
    val slab = Slab(file.o("slab"))
    val names = Names(file.o("names"))
    val number = Number(file.o("number"))
    val disc = Disc(file.o("disc"))
    val line = Line(file.o("line"))
    val label = Label(file.o("label"))
    val pin = Pin(file.o("pin"))
    val cutter = Cutter(file.o("cutter"))
    internal val letters = Letters(file.o("letters"))
    val sheen = Sheen(file.o("sheen"))
    val light = Light(file.o("light"))
    val baked = InBytes(file.o("baked"))
    val hand = Hand(file.o("hand"))
    val held = Held(file.o("held"))
    val ownFace = Face(file.o("ownFace"))
    private val day = Colours(file.o("colours").o("day"))
    private val night = Colours(file.o("colours").o("night"))

    fun colours(isDark: Boolean): Colours = if (isDark) night else day

    class Slab internal constructor(o: JsonObject) {
        val corner = o.n("corner")
        val over = o.o("roll").n("over")
        val down = o.o("roll").n("down")
        val least = o.n("least")
    }
    class Names internal constructor(o: JsonObject) {
        val high = o.n("high")
        val edge = o.n("edge")
        val lines = o.n("lines")
        val arc = o.n("arc")
        val between = o.n("between")
        val drop = Drop(o.o("drop"))
        val middle = o.n("middle")
        val narrower = o.n("narrower")
    }
    class Drop internal constructor(o: JsonObject) {
        val r = o.n("r")
        val deep = o.n("deep")
        val apart = o.n("apart")
        val most = o.n("most").toInt()
    }
    class Number internal constructor(o: JsonObject) {
        val high = o.n("high")
        val x = o.n("x")
        val y = o.n("y")
    }
    class Disc internal constructor(o: JsonObject) {
        val under = o.n("under")
        val bedWide = o.o("bed").n("wide")
        val bedDeep = o.o("bed").n("deep")
        val up = o.n("up")
        val edgeFrom = o.o("edge").n("from")
        val edgeDown = o.o("edge").n("down")
    }
    class Line internal constructor(o: JsonObject) {
        val edge = o.n("edge")
        val inner = o.n("inner")
        val long = o.n("long")
        val most = o.n("most")
        val wide = o.n("wide")
        val deep = o.n("deep")
        val gap = o.n("gap")
        val emptyWide = o.o("empty").n("wide")
        val emptyDeep = o.o("empty").n("deep")
        val emptyDark = o.o("empty").n("dark")
        val corner = o.n("corner")
    }
    class Label internal constructor(o: JsonObject) {
        val r = o.n("r")
        val share = o.n("share")
        val single = o.n("single")
        val apart = o.n("apart")
        val up = o.n("up")
        val holeR = o.o("hole").n("r")
        val holeDeep = o.o("hole").n("deep")
        val edge = o.n("edge")
        val title = Title(o.o("title"))
        val facts = Facts(o.o("facts"))
    }

    /** [sizes]: the largest and the smallest of one line, of two, and so on. */
    class Title internal constructor(o: JsonObject) {
        val from = o.n("from")
        val lines = o.n("lines")
        val sizes = o.getValue("sizes").jsonArray.map { it.numbers() }
    }
    class Facts internal constructor(o: JsonObject) {
        val from = o.n("from")
        val lines = o.n("lines")
        val sizes = o.getValue("sizes").numbers()
        val wrapped = o.n("wrapped")
    }
    class Pin internal constructor(o: JsonObject) {
        val r = o.n("r")
        val apart = o.n("apart")
        val bedWide = o.o("bed").n("wide")
        val bedDeep = o.o("bed").n("deep")
        val up = o.n("up")
        val round = o.n("round")
    }
    class Cutter internal constructor(o: JsonObject) {
        val wide = o.n("wide")
        val deep = o.n("deep")
    }
    class Sheen internal constructor(o: JsonObject) {
        val clay = o.n("clay")
        val disc = o.n("disc")
        val line = o.n("line")
        val empty = o.n("empty")
        val label = o.n("label")
        val ink = o.n("ink")
        val drop = o.n("drop")
    }

    /** What a back is painted with: red, green and blue, 0 to 255. */
    class Colours internal constructor(o: JsonObject) {
        /** The twelve, and somebody whose colour nobody remembers. */
        val people = o.getValue("people").jsonArray.map { rgb(it.jsonPrimitive.content) }
        val clay = rgb(o.s("clay"))
        val disc = rgb(o.s("disc"))
        val label = rgb(o.s("label"))
        val ink = rgb(o.s("ink"))
        val brass = rgb(o.s("brass"))
    }

    /** The lights on a puzzle in the hand, as the reader has them: right, up and toward the reader. */
    class Light internal constructor(o: JsonObject) {
        val sun = o.getValue("sun").numbers()
        val key = o.getValue("key").numbers()
        val bar = o.getValue("bar").numbers()
        val day = Lit(o.o("day"))
        val night = Lit(o.o("night"))
    }
    class Lit internal constructor(o: JsonObject) {
        val sun = o.getValue("sun").numbers()
        val sky = o.getValue("sky").numbers()
        val earth = o.getValue("earth").numbers()
    }

    /** How the two pictures hold it, a byte to a channel. */
    class InBytes internal constructor(o: JsonObject) {
        val facing = o.n("facing")
        val high = High(o.o("high"))
        val open = Open(o.o("open"))
    }
    class High internal constructor(o: JsonObject) {
        val under = o.n("under")
        val times = o.n("times")
    }
    class Open internal constructor(o: JsonObject) {
        val times = o.n("times")
        val blur = o.n("blur")
        val over = o.n("over")
        val least = o.n("least")
        val most = o.n("most")
    }

    /** How far a finger turns it past its back and tips it, in radians, and the seconds its back takes to come up. */
    class Hand internal constructor(o: JsonObject) {
        val past = o.n("past").toFloat()
        val tips = o.n("tips").toFloat()
        val comes = o.n("comes").toFloat()
    }

    /** How large the back is in the hand, in the crystal's radii. [half]: the longer half of a puzzle on the crystal's foot, and
     *  [shows] the share of that the front's picture has room for. [near], [far] and [deep]: how the front is seen through the
     *  glass over it. [middle]: how far the point it is turned about is over the foot. */
    class Held internal constructor(o: JsonObject) {
        val half = o.n("half")
        val shows = o.n("shows")
        internal val near = o.o("lens").n("near")
        internal val far = o.o("lens").n("far")
        internal val deep = o.o("lens").n("deep")
        val middle = o.n("middle")
        internal val grown = o.n("grown")
    }

    /** The phone's own face, in heights of these letters. */
    class Face internal constructor(o: JsonObject) {
        val size = o.n("size")
        val weight = o.n("weight").toInt()
    }

    internal class Cut(val wide: Double, val sides: String, val cut: String)
    internal class Mark(val cut: String, val isUnder: Boolean)
    internal class Letters(o: JsonObject) {
        val step = o.n("step")
        val space = o.n("space")
        val unspaced = o.n("unspaced")
        val room = o.o("room").entries.associate { (side, wide) -> side.single() to wide.jsonPrimitive.double }
        val tallOf = o.o("tall").s("of")
        val tallBy = o.o("tall").n("by")
        val middle = o.o("middle").mapValues { it.value.jsonPrimitive.double }
        val cuts = o.o("cuts").mapValues { (_, it) -> it.jsonObject.let { Cut(it.n("wide"), it.s("sides"), it.s("cut")) } }

        /** The letter, and the stroke through it. */
        val crossed = o.o("crossed").mapValues { (_, it) -> it.jsonArray.pair() }
        val marks = o.o("marks").mapValues { (_, it) -> it.jsonObject.let { Mark(it.s("cut"), it.getValue("under").jsonPrimitive.boolean) } }

        /** The letter, and its mark's name. */
        val accented = o.o("accented").mapValues { (_, it) -> it.jsonArray.pair() }
        val closer = o.o("closer").mapValues { it.value.jsonPrimitive.double }
    }
}

/** Somebody whose colour nobody remembers, among the people's. */
internal const val NOBODY = 12

private fun JsonObject.o(key: String): JsonObject = getValue(key).jsonObject
private fun JsonObject.n(key: String): Double = getValue(key).jsonPrimitive.double
private fun JsonObject.s(key: String): String = getValue(key).jsonPrimitive.content
private fun JsonElement.numbers(): List<Double> = jsonArray.map { it.jsonPrimitive.double }
private fun JsonArray.pair(): Pair<String, String> = this[0].jsonPrimitive.content to this[1].jsonPrimitive.content
private fun rgb(hex: String) = IntArray(3) { hex.substring(1 + it * 2, 3 + it * 2).toInt(16) }
