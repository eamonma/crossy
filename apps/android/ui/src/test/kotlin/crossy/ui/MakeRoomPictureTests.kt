// The picture over "Make room for cross-references" (design/settings/UX.md, "Board"), held to the facts
// every client draws (vectors/settings/makeRoom.json): its squares, its colours by name, what it shows at
// rest and through Replay, and that one thing is seen first in each state, on every ground.

package crossy.ui

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.float
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cbrt
import kotlin.math.pow
import kotlin.math.sqrt

class MakeRoomPictureTests {
    private val facts: JsonObject by lazy {
        val file = generateSequence(File(System.getProperty("user.dir")!!).absoluteFile) { it.parentFile }
            .map { File(it, "vectors/settings/makeRoom.json") }
            .first { it.isFile }
        Json.parseToJsonElement(file.readText()).jsonObject
    }

    private fun JsonObject.text(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull

    /** A frame in the file's words. */
    private fun MakeRoomFrame.said(): Map<String, Any> = mapOf(
        "you" to if (you == MakeRoomFacts.YOU) "you" else "before",
        "clue" to arrived,
        "named" to when {
            !arrived -> "plain"
            level == 0f -> "light"
            level == 1f -> "full"
            else -> "between"
        },
        "friends" to when (friends) {
            1f -> "strong"
            MakeRoomFacts.FRIENDS_LEFT -> "faint"
            else -> "between"
        },
    )

    private fun JsonObject.said(over: Map<String, Any>): Map<String, Any> = over + listOf("you", "named", "friends")
        .mapNotNull { k -> text(k)?.let { k to it } } + (this["clue"]?.let { mapOf("clue" to it.jsonPrimitive.boolean) } ?: emptyMap())

    @Test
    fun `the facts are the file's, makeRoom json`() {
        assertEquals(
            setOf("grid", "you", "before", "clue", "named", "friends", "friendsLeft", "legs", "replay", "rest"),
            facts.keys,
            "a fact this picture does not read",
        )
        val grid = facts.getValue("grid").jsonObject
        assertEquals(grid.getValue("columns").jsonPrimitive.int, MakeRoomFacts.COLUMNS)
        assertEquals(grid.getValue("rows").jsonPrimitive.int, MakeRoomFacts.ROWS)
        assertEquals(facts.getValue("you").jsonPrimitive.int, MakeRoomFacts.YOU)
        assertEquals(facts.getValue("before").jsonPrimitive.int, MakeRoomFacts.BEFORE)
        val named = facts.getValue("named").jsonObject
        assertEquals(named.getValue("number").jsonPrimitive.int, MakeRoomFacts.NAMED_NUMBER)
        assertEquals(named.getValue("squares").jsonArray.map { it.jsonPrimitive.int }, MakeRoomFacts.NAMED)
        assertEquals(
            facts.getValue("friends").jsonArray.map { it.jsonObject }.map { it.text("color") to it.getValue("square").jsonPrimitive.int },
            MakeRoomFacts.FRIENDS.map { it.color.name to it.square },
        )
        assertEquals(facts.getValue("friendsLeft").jsonPrimitive.float, MakeRoomFacts.FRIENDS_LEFT)
        val legs = facts.getValue("legs").jsonObject
        assertEquals(legs.getValue("on").jsonPrimitive.long, MakeRoomFacts.ON_MILLIS)
        assertEquals(legs.getValue("off").jsonPrimitive.long, MakeRoomFacts.OFF_MILLIS)
        EnglishCopy.install()
        assertEquals(facts.text("clue"), Copy.settings.solving.board.makeRoom.clue)
    }

    @Test
    fun `at rest it is the finished picture for each value, makeRoom json`() {
        val rest = facts.getValue("rest").jsonObject
        for (on in listOf(true, false)) {
            val want = rest.getValue(if (on) "on" else "off").jsonObject.said(emptyMap())
            assertEquals(want, MakeRoomPlay(on).frame(now = 5_000).said(), "on=$on")
            assertNull(MakeRoomPlay(on).endsAt)
        }
    }

    @Test
    fun `Replay shows each step at its time, and ends on the picture at rest, makeRoom json`() {
        for (on in listOf(true, false)) {
            val steps = facts.getValue("replay").jsonArray.map { it.jsonObject }.filter { it.text("only") in listOf(null, if (on) "on" else "off") }
            val play = MakeRoomPlay(on).replayed(now = 10_000, reduceMotion = false)
            var want: Map<String, Any> = mapOf("friends" to "strong")
            for ((i, step) in steps.withIndex()) {
                val at = 10_000 + step.getValue("at").jsonPrimitive.long
                // The step before holds to the last instant.
                if (i > 0) assertEquals(want, play.frame(at - 1).said(), "on=$on, just before $at")
                want = step.said(want)
                val leg = step.text("leg")?.let { facts.getValue("legs").jsonObject.getValue(it).jsonPrimitive.long } ?: 0
                assertEquals(want, play.frame(at + leg).said(), "on=$on at ${at + leg}")
                if (leg > 0) assertTrue(play.frame(at + leg / 2).level in 0.01f..0.99f, "it moves by its leg")
                if (i == steps.lastIndex) assertEquals(at + leg, play.endsAt)
            }
            assertEquals(MakeRoomPlay(on).frame(0), play.frame(20_000))
        }
    }

    @Test
    fun `the switch moves the picture at once, for as long as its leg`() {
        val off = MakeRoomPlay(on = true).pressed(on = false, now = 1_000, reduceMotion = false)
        assertEquals(1f, off.frame(1_000).level)
        assertTrue(off.frame(1_032).level < 1f, "no wait")
        assertEquals(0f, off.frame(1_250).level)
        assertEquals(1_250L, off.endsAt)
        val on = MakeRoomPlay(on = false).pressed(on = true, now = 1_000, reduceMotion = false)
        assertTrue(on.frame(1_032).level > 0f)
        assertEquals(1f, on.frame(1_200).level)
        assertTrue(on.frame(1_000).arrived)
    }

    @Test
    fun `a press halfway turns the picture round from where it is`() {
        val going = MakeRoomPlay(on = false).pressed(on = true, now = 0, reduceMotion = false)
        val half = going.frame(80).level
        assertTrue(half in 0.2f..0.9f)
        val back = going.pressed(on = false, now = 80, reduceMotion = false)
        assertEquals(half, back.frame(80).level)
        assertTrue(back.frame(160).level < half)
        assertEquals(0f, back.frame(330).level)
        // During Replay too: you are on the clue, and the picture goes to what the switch says.
        val replay = MakeRoomPlay(on = true).replayed(now = 0, reduceMotion = false).pressed(on = false, now = 1_000, reduceMotion = false)
        assertTrue(replay.frame(1_000).arrived && replay.frame(1_000).level > 0f)
        assertEquals(MakeRoomPlay(on = false).frame(0), replay.frame(1_250))
    }

    @Test
    fun `under Reduce Motion the switch cuts and there is no Replay`() {
        val cut = MakeRoomPlay(on = true).pressed(on = false, now = 1_000, reduceMotion = true)
        assertEquals(MakeRoomPlay(on = false), cut)
        assertEquals(MakeRoomPlay(on = true), MakeRoomPlay(on = true).replayed(now = 0, reduceMotion = true))
    }

    // --- One thing is seen first (UX.md): the blur test, as numbers. A square's weight is its distance from
    // the plain square averaged over its area, which is what is left of it when the shapes blur.

    @Test
    fun `on, the named word is seen first, off, friends are, on every ground and for every colour`() {
        var on = Double.MAX_VALUE
        var off = Double.MAX_VALUE
        var light = Double.MAX_VALUE
        var kept = Double.MAX_VALUE
        for (ground in GridGround.entries) for (identity in IdentityRoster.colors) {
            val paint = MakeRoomPaint(ground, ground.rosterColor(identity))
            val plain = paint.plain
            fun column(level: Float) = distance(paint.named(MakeRoomFrame(true, level)), plain)
            fun friends(level: Float) = MakeRoomFacts.FRIENDS.map { f ->
                val frame = MakeRoomFrame(true, level)
                val coat = paint.friend(f, frame)
                val dot = coat.mixed(ground.rosterColor(f.color), frame.friends.toDouble())
                val share = PI * MakeRoomPaint.DOT_RADIUS.pow(2) / GridModule.UNIT.pow(2)
                (1 - share) * distance(coat, plain) + share * distance(dot, plain)
            }
            on = minOf(on, column(1f) / friends(1f).max())
            off = minOf(off, friends(0f).min() / column(0f))
            light = minOf(light, column(0f))
            kept = minOf(kept, friends(1f).min())
        }
        println("make room picture: on, word to friend $on; off, friend to word $off; light tint $light; faint friend $kept")
        assertTrue(on >= 2.0, "on, the word leads by $on")
        assertTrue(off >= 1.2, "off, friends lead by $off")
        assertTrue(light >= 2.0, "the light tint is seen: $light")
        assertTrue(kept >= 1.0, "nobody vanishes: $kept")
    }

    private fun distance(a: RGBColor, b: RGBColor): Double {
        val (x, y) = oklab(a) to oklab(b)
        return 100 * sqrt(x.zip(y).sumOf { (p, q) -> abs(p - q).pow(2) })
    }

    private fun oklab(c: RGBColor): List<Double> {
        val (r, g, b) = listOf(c.unitRed, c.unitGreen, c.unitBlue).map { if (it <= 0.04045) it / 12.92 else ((it + 0.055) / 1.055).pow(2.4) }
        val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return listOf(
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        )
    }
}
