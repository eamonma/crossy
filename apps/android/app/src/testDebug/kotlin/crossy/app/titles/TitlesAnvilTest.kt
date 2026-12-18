// The titles reveal's Anvil on a phone (debug only), the twin of the web prototype's 1b.1
// (apps/web/src/demo/reveal: sequence.ts, arrive.ts, moment.ts, tree.test.ts) and of the iOS lab's
// TitlesAnvilTests. Written before TitlesAnvil.kt.
//
// One title is a delayed reveal: the title, read; the deed, its squares replaying in neutral ink;
// a held beat; then the name in the person's colour. Nothing before the name says who. The title
// lands big (a drop, a slight overshoot, the board flinches once), holds at least a second, and
// settles into the band in at most 600 ms as the deed's squares replay. Solo flips it and keeps
// its title big. Every title gets the same steps (ENDGAME-SURFACE.md rule 19).

package crossy.app.titles

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class TitlesAnvilTest {
    init {
        // The rooms' reader drops a title the catalog cannot say, so it reads the catalog.
        TitlesEnglish.install()
    }

    private val rooms = TitlesFixtures.read(File("src/debug/assets/titles-proto/rooms.json").readText())
    private val groups = rooms.filter { it.people.size > 1 }
    private val five = rooms.first { it.key == "five-quick" }
    private val solo = rooms.first { it.key == "solo-daily" }

    /** The test's "copy": a line's key is its words, and the closing line names its kind. */
    private fun seqOf(room: TitledRoom, beat: Double = Anvil.BEAT) = Anvil.sequence(
        room, beat, say = { it.key }, closing = { if (it) "closing.solo" else "closing.room" },
    )

    private fun Anvil.Sequence.reveals() = cards.filter { it.kind == Anvil.CardKind.REVEAL }

    // 1b's steps and timings

    @Test
    fun inv19_everyTitleGetsTheSameStepsAndTimingsAsTheWeb1b() {
        assertEquals(0.8 + 2.75 + 1.5, Anvil.FIRST, 1e-9)
        for (room in groups) {
            val seq = seqOf(room)
            assertFalse(seq.solo)
            assertEquals(Anvil.FIRST, seq.cards.first().start, 1e-9)
            for (card in seq.reveals()) {
                assertEquals(listOf(Anvil.Step.TITLE, Anvil.Step.DEED, Anvil.Step.BEAT, Anvil.Step.NAME), card.steps.map { it.step })
                fun span(s: Anvil.Step) = card.step(s)!!.let { it.end - it.start }
                assertEquals(Anvil.readFor(card.title), span(Anvil.Step.TITLE), 1e-6)
                assertEquals(Anvil.readFor(card.deed), span(Anvil.Step.DEED), 1e-6)
                assertEquals(1.0, span(Anvil.Step.BEAT), 1e-6)
                assertEquals(1.5, span(Anvil.Step.NAME), 1e-6)
            }
            seq.cards.zipWithNext { a, b -> assertEquals(a.end + Anvil.GAP, b.start, 1e-6, room.key) }
        }
    }

    @Test
    fun aLineStandsItsReadingTime() {
        assertEquals(1.6, Anvil.readFor("The saboteur"), 1e-9)
        assertEquals(0.5 + 8 / 2.8, Anvil.readFor("They fixed three wrong letters in 23 Down."), 1e-9)
        assertEquals(4.5, Anvil.readFor(List(40) { "w" }.joinToString(" ")), 1e-9)
        assertEquals(1.6, Anvil.readFor(null), 1e-9)
    }

    @Test
    fun laterAloneTheBeatIsShorter() {
        assertEquals(0.4, Anvil.Scene.LATER.beat, 1e-9)
        for (card in seqOf(five, Anvil.Scene.LATER.beat).reveals()) {
            assertEquals(0.4, card.step(Anvil.Step.BEAT)!!.let { it.end - it.start }, 1e-6)
        }
    }

    @Test
    fun inv19_titlesPlayInTheServersOrder_theRarestLast_neverResorted() {
        for (room in rooms) {
            val reveals = seqOf(room).reveals()
            assertEquals(room.titles.reveal.map { it.name.key }, reveals.map { it.title }, room.key)
            assertEquals(room.titles.reveal.map { it.userIds }, reveals.map { it.userIds }, room.key)
            assertEquals(room.titles.reveal.map { it.userIds.size > 1 }, reveals.map { it.shared }, room.key)
        }
    }

    @Test
    fun theRoomClosesOnTheRoomsLineNamingEveryone_noRoomTitleAndNoBows() {
        val seq = seqOf(five)
        assertEquals(listOf(Anvil.CardKind.CLOSING), seq.cards.dropWhile { it.kind == Anvil.CardKind.REVEAL }.map { it.kind })
        val last = seq.cards.last()
        assertEquals("closing.room", last.title)
        assertEquals(five.people.map { it.userId }, last.userIds)
        assertTrue(seq.restAt > last.end)
    }

    @Test
    fun aRoomThatEarnedNoTitleClosesOnEveryoneWithNothingBefore() {
        val empty = five.copy(titles = Titles(emptyList()))
        assertEquals(listOf(Anvil.CardKind.CLOSING), seqOf(empty).cards.map { it.kind })
    }

    // The room's moment: it names nobody

    private val roomMoments: List<Triple<TitledRoom, Anvil.Sequence, Anvil.Card>>
        get() = groups.flatMap { room ->
            val seq = seqOf(room, 1.0)
            seq.reveals().filter { it.userIds.isEmpty() }.map { Triple(room, seq, it) }
        }

    @Test
    fun inv19_theRoomsMomentGetsTheSameStepsAndNamesNobody() {
        assertFalse(roomMoments.isEmpty())
        for ((room, _, card) in roomMoments) {
            assertEquals(listOf(Anvil.Step.TITLE, Anvil.Step.DEED, Anvil.Step.BEAT, Anvil.Step.NAME), card.steps.map { it.step }, room.key)
            assertFalse(card.shared, room.key)
        }
    }

    @Test
    fun theRoomsMomentBuzzesNobodyAndWashesNoScreen_theWholeCastStandsAtItsLanding() {
        for ((room, seq, card) in roomMoments) {
            val beat = card.step(Anvil.Step.BEAT)!!.let { (it.start + it.end) / 2 }
            val landed = card.step(Anvil.Step.NAME)!!.start + 1
            for (p in room.people) for (scene in listOf(Anvil.Scene.TV, Anvil.Scene.REMOTE)) {
                assertFalse(Anvil.view(scene, seq, beat, p.userId).buzz, room.key)
                assertFalse(Anvil.view(scene, seq, landed, p.userId).mine, room.key)
            }
            for (reduced in listOf(false, true)) {
                val face = Anvil.faceLight(seq, Anvil.position(seq, landed), landed, reduced)
                for (p in room.people) assertEquals(1.0, face(p.userId), 1e-6, room.key)
            }
            assertEquals(room.people.map { it.userId }, Anvil.named(card, room.people.map { it.userId }))
            // Its squares light no one's colour.
            val light = Anvil.light(seq, room, Anvil.position(seq, landed), landed, false, 0.84)
            for (cell in card.cells) assertNull(light(cell).who, room.key)
        }
    }

    @Test
    fun soloFlipsItKeepsItsTitleBigAndClosesOnItsOwnLine() {
        val seq = seqOf(solo, Anvil.Scene.SOLO.beat)
        assertTrue(seq.solo)
        for (card in seq.reveals()) {
            assertEquals(listOf(Anvil.Step.DEED, Anvil.Step.BEAT, Anvil.Step.TITLE), card.steps.map { it.step })
            assertTrue(card.step(Anvil.Step.TITLE)!!.let { it.end - it.start } >= 1.5 - 1e-9)
            assertNull(Anvil.settleAt(card, solo = true))
        }
        assertEquals("closing.solo", seq.cards.last().title)
    }

    // The anvil: lands, holds, settles

    @Test
    fun theAnvilLandsInsideTheTitleStepHoldsASecondAndSettlesWithTheDeedInBudget() {
        for (room in groups) for (card in seqOf(room).reveals()) {
            val title = card.step(Anvil.Step.TITLE)!!
            val deed = card.step(Anvil.Step.DEED)!!
            val settle = Anvil.settleAt(card, solo = false)!!
            assertEquals(deed.start, card.start + settle, 1e-6)
            assertTrue(title.start + Anvil.STILL_AT < title.end)
            assertTrue(card.start + settle + Anvil.SETTLE_BUDGET <= deed.end + 1e-9)
            assertTrue(settle - (title.start - card.start + Anvil.STILL_AT) >= 1 - 1e-9, room.key)
        }
    }

    @Test
    fun theTitleDropsFromAboveOvershootsSlightlyAndTheBoardFlinchesOnce() {
        val poses = (0..160).map { Anvil.pose(it / 100.0, 0.0, 1.6, reduced = false) }
        poses.forEach { assertEquals(1.0, it.big, 1e-12) }
        assertTrue(poses[0].drop < -0.5)
        assertTrue(poses[20].drop < 0)
        val over = poses.maxOf { it.drop }
        assertTrue(over > 0 && over <= 0.02)
        assertEquals(0.0, Anvil.pose(Anvil.STILL_AT, 0.0, 1.6, false).drop, 1e-12)
        assertEquals(0.0, poses[120].drop, 1e-12)
        val rises = poses.zipWithNext().count { (a, b) -> a.flinch == 0.0 && b.flinch > 0 }
        assertEquals(1, rises)
        assertEquals(0.0, poses[(Anvil.IMPACT * 100).toInt() - 1].flinch, 1e-12)
        assertEquals(0.0, poses[100].flinch, 1e-12)
    }

    @Test
    fun theSettleTakesAtMost600msMovingAndUnderReduceMotionAndIsStillAfter() {
        val settle = 1.6
        for (reduced in listOf(false, true)) {
            val before = Anvil.pose(settle - 0.001, 0.0, settle, reduced)
            assertEquals(1.0, before.big, 1e-12)
            assertEquals(0.0, before.cross, 1e-12)
            val mid = Anvil.pose(settle + 0.3, 0.0, settle, reduced)
            val moved = if (reduced) mid.cross else 1 - mid.big
            assertTrue(moved > 0 && moved < 1)
            for (d in listOf(0.0, 0.2, 2.0, 9.0)) {
                assertEquals(Anvil.Pose.BAND, Anvil.pose(settle + Anvil.SETTLE_BUDGET + d, 0.0, settle, reduced))
            }
        }
    }

    @Test
    fun reduceMotionHasNoDropOvershootOrFlinch() {
        for (s in listOf(0.0, 0.1, 0.3, 0.34, 0.4, 0.5, 1.0, 1.59)) {
            val p = Anvil.pose(s, 0.0, 1.6, reduced = true)
            assertEquals(1.0, p.big)
            assertEquals(1.0, p.opacity)
            assertEquals(0.0, p.drop)
            assertEquals(1.0, p.sx)
            assertEquals(1.0, p.sy)
            assertEquals(0.0, p.flinch)
        }
    }

    // Nothing before the name says who

    @Test
    fun nobodysColourShowsBeforeTheName_onTheBoardTheFacesOrTheScreen() {
        val leaks = mutableListOf<String>()
        for (room in groups) {
            val seq = seqOf(room)
            for (reduced in listOf(false, true)) for (card in seq.reveals()) {
                val name = card.step(Anvil.Step.NAME)!!.start
                var t = card.start - 0.2
                while (t < name) {
                    val pos = Anvil.position(seq, t)
                    if (pos.card == card) {
                        val light = Anvil.light(seq, room, pos, t, reduced, 0.84)
                        for (cell in 0 until room.rows * room.cols) {
                            val l = light(cell)
                            if (l.who != null || l.tint != 0.0) leaks += "${room.key} cell $cell at $t"
                        }
                        val face = Anvil.faceLight(seq, pos, t, reduced)
                        for (p in room.people) {
                            if (face(p.userId) != 0.0) leaks += "${p.name}'s face at $t"
                            if (Anvil.view(Anvil.Scene.REMOTE, seq, t, p.userId).mine) leaks += "${p.name}'s screen at $t"
                        }
                    }
                    t += 0.05
                }
            }
        }
        assertEquals(emptyList<String>(), leaks)
    }

    @Test
    fun theFacesStayDarkThroughTheFinish() {
        val seq = seqOf(five)
        var t = 0.0
        while (t < seq.cards.first().start) {
            val face = Anvil.faceLight(seq, Anvil.position(seq, t), t, false)
            five.people.forEach { assertEquals(0.0, face(it.userId)) }
            t += 0.1
        }
    }

    @Test
    fun theNameFloodsTheDeedsSquaresInTheNamedPersonsColour() {
        val seq = seqOf(five)
        val card = seq.reveals().first { !it.shared }
        val t = card.step(Anvil.Step.NAME)!!.start + 1
        val light = Anvil.light(seq, five, Anvil.position(seq, t), t, false, 0.84)
        for (cell in card.cells) {
            assertEquals(card.userIds[0], light(cell).who)
            assertEquals(1.0, light(cell).tint, 1e-6)
        }
    }

    // Scenes, the buzz and Next

    @Test
    fun theBuzzIsPrivateInTheBeatAndNeverLaterOrAlone() {
        val seq = seqOf(five)
        val card = seq.reveals().first { !it.shared }
        val who = card.userIds[0]
        val other = five.people.first { it.userId != who }.userId
        val beat = card.step(Anvil.Step.BEAT)!!.let { (it.start + it.end) / 2 }
        val name = card.step(Anvil.Step.NAME)!!.start + 0.5
        for (scene in listOf(Anvil.Scene.TV, Anvil.Scene.REMOTE)) {
            assertTrue(Anvil.view(scene, seq, beat, who).buzz)
            assertFalse(Anvil.view(scene, seq, beat, other).buzz)
            assertFalse(Anvil.view(scene, seq, beat, who).mine)
            assertTrue(Anvil.view(scene, seq, name, who).mine)
            assertFalse(Anvil.view(scene, seq, name, other).mine)
        }
        assertFalse(Anvil.view(Anvil.Scene.LATER, seq, beat, who).buzz)
        assertTrue(Anvil.Scene.TV.quiet)
        assertFalse(Anvil.Scene.REMOTE.quiet)
    }

    @Test
    fun nextMovesTheClockToTheNextStepThenTheNextCardThenTheRest() {
        val seq = seqOf(five)
        val card = seq.cards.first()
        assertEquals(card.step(Anvil.Step.DEED)!!.start, Anvil.next(seq, card.start + 0.1), 1e-9)
        assertEquals(seq.cards[1].start, Anvil.next(seq, card.step(Anvil.Step.NAME)!!.start), 1e-9)
        assertEquals(seq.restAt, Anvil.next(seq, seq.cards.last().start + 0.01), 1e-9)
        assertEquals(seq.restAt + 3, Anvil.next(seq, seq.restAt + 3), 1e-9)
    }

    // The lab's choices

    @Test
    fun facesAreOffByDefault() {
        assertFalse(Anvil.Options.read(scene = null, faces = null).faces)
        assertEquals(Anvil.Scene.REMOTE, Anvil.Options.read(scene = null, faces = null).scene)
        assertTrue(Anvil.Options.read(scene = "tv", faces = true).faces)
        assertEquals(Anvil.Scene.TV, Anvil.Options.read(scene = "tv", faces = false).scene)
    }

    // Durations: vectors/endgame/titles/durations.json

    @Test
    fun vectors_everySpanRoundsToItsUnitAndAmount() {
        val cases = Json.parseToJsonElement(File("../../../vectors/endgame/titles/durations.json").readText())
            .jsonObject["cases"]!!.jsonArray
        assertTrue(cases.isNotEmpty())
        for (c in cases) {
            val o = c.jsonObject
            val seconds = o["seconds"]!!.jsonPrimitive.doubleOrNull!!
            val span = TitleWords.span(seconds)
            assertEquals(o["unit"]!!.jsonPrimitive.content, span.unit.key, "$seconds")
            assertEquals(o["amount"]!!.jsonPrimitive.int, span.amount, "$seconds")
        }
    }
}
