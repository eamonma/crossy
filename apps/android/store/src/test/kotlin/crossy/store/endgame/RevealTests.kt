// The titles reveal's clock (design/post-game/ENDGAME.md section 5.9, ENDGAME-SURFACE.md rules 17 and
// 19): what plays when, how the title lands and settles, what light each square and tile takes, and
// what a phone does in each scene. Pure, so its rules run on CI. Twin of the iOS and web reveals.

package crossy.store.endgame

import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs

class RevealTests {
    private fun said(kind: String, users: List<String>, cells: List<Int>, name: String, line: String) =
        SaidTitle(WireTitle(kind, users, 10.0, cells, WireSentence("$kind.name", emptyMap()), WireSentence("$kind.line", emptyMap())), name, line)

    private val five = listOf("zoe", "ari", "bea", "cy", "dot")
    private val titles = listOf(
        said("proofreader", listOf("zoe"), listOf(174, 173, 36, 51, 66, 81), "The proofreader", "For fixing 14 of our wrong letters in one pass."),
        said("potluck", listOf("bea", "ari", "dot"), listOf(90, 91, 92), "The potluck", "For chipping in on 33 Across, one letter each."),
        said("blitz", emptyList(), listOf(10, 11), "The blitz", "All 186 squares in nine minutes."),
    )
    private fun seq(beat: Double = Reveal.BEAT, list: List<SaidTitle> = titles, solo: Boolean = false, members: List<String> = five) =
        Reveal.sequence(list, members, solo, beat, closing = if (solo) "You solved the puzzle." else "We solved the puzzle.", closingLine = "nine minutes")!!

    private fun times(s: Reveal.Sequence, step: Double = 0.01): List<Double> {
        val out = mutableListOf<Double>()
        var t = 0.0
        while (t < s.restAt + 2) { out += t; t += step }
        return out
    }

    // The sequence

    @Test
    fun noTitlesPlayNoReveal() {
        assertNull(Reveal.sequence(emptyList(), five, false, Reveal.BEAT, "We solved the puzzle.", null))
    }

    @Test
    fun everyTitleIsItsNameThenItsLineThenABeatThenWhoInTheOrderSent_rule19() {
        val s = seq()
        assertEquals(listOf("The proofreader", "The potluck", "The blitz", "We solved the puzzle."), s.cards.map { it.title })
        assertEquals(Reveal.LEAD, s.cards[0].start, 1e-9)
        for ((i, t) in titles.withIndex()) {
            val card = s.cards[i]
            assertEquals(Reveal.CardKind.TITLE, card.kind)
            assertEquals(listOf(Reveal.Step.TITLE, Reveal.Step.DEED, Reveal.Step.BEAT, Reveal.Step.NAME), card.steps.map { it.step })
            fun len(st: Reveal.Step) = card.step(st)!!.let { it.end - it.start }
            assertEquals(Reveal.readFor(t.name), len(Reveal.Step.TITLE), 1e-6)
            assertEquals(Reveal.readFor(t.line), len(Reveal.Step.DEED), 1e-6)
            assertEquals(1.0, len(Reveal.Step.BEAT), 1e-6)
            assertEquals(Reveal.NAME, len(Reveal.Step.NAME), 1e-6)
            assertEquals(t.title.userIds, card.userIds)
            assertEquals(t.title.cells, card.cells)
        }
        val closing = s.cards.last()
        assertEquals(Reveal.CardKind.CLOSING, closing.kind)
        assertEquals(five, closing.userIds)
        assertEquals("nine minutes", closing.deed)
        assertTrue(s.restAt > closing.end)
    }

    @Test
    fun theReadingRuleIsHalfASecondPlusWordsAtTwoPointEightBetweenOnePointSixAndFourPointFive() {
        assertEquals(1.6, Reveal.readFor("The blitz"), 1e-9)
        assertEquals(1.6, Reveal.readFor(null), 1e-9)
        assertEquals(0.5 + 10 / 2.8, Reveal.readFor("For fixing 14 of our wrong letters in one pass."), 1e-9)
        assertEquals(4.5, Reveal.readFor((1..40).joinToString(" ") { "word" }), 1e-9)
    }

    @Test
    fun soloFlipsItTheLineThenABeatThenTheTitleWhichStaysBig() {
        val s = seq(list = listOf(titles[0].copy(title = titles[0].title.copy(userIds = listOf("june")))), solo = true, members = listOf("june"))
        val card = s.cards[0]
        assertEquals(listOf(Reveal.Step.DEED, Reveal.Step.BEAT, Reveal.Step.TITLE), card.steps.map { it.step })
        val title = card.step(Reveal.Step.TITLE)!!
        assertTrue(title.end - title.start >= Reveal.NAME - 1e-9)
        assertNull(Reveal.settleAt(card, solo = true))
        assertEquals("You solved the puzzle.", s.cards.last().title)
    }

    @Test
    fun upToFiveTitlesPlay() {
        val many = (0 until 7).map { said("k$it", listOf("zoe"), listOf(it), "Name $it", "Line $it") }
        assertEquals(5, seq(list = many).cards.count { it.kind == Reveal.CardKind.TITLE })
    }

    @Test
    fun nextTakesTheClockToTheNextStepThenTheNextCardThenRest() {
        val s = seq()
        val card = s.cards[0]
        assertEquals(card.step(Reveal.Step.DEED)!!.start, Reveal.next(s, card.start + 0.1), 1e-9)
        assertEquals(s.cards[1].start, Reveal.next(s, card.step(Reveal.Step.NAME)!!.start + 0.1), 1e-9)
        assertEquals(s.restAt, Reveal.next(s, s.cards.last().start + 0.1), 1e-9)
        assertEquals(s.restAt + 3, Reveal.next(s, s.restAt + 3), 1e-9)
    }

    // The anvil

    @Test
    fun theTitleLandsBigOvershootsAndTheBoardFlinchesOnce() {
        val card = seq().cards[0]
        val titleAt = card.step(Reveal.Step.TITLE)!!.start - card.start
        val settle = Reveal.settleAt(card, solo = false)!!
        fun pose(dt: Double) = Reveal.pose(titleAt + dt, titleAt, settle, reduced = false)
        assertTrue(pose(0.0).drop < 0) // from above
        assertEquals(1.0, pose(0.0).big, 1e-9)
        val overshoot = (1..40).map { pose(Reveal.IMPACT + it * 0.005).drop }.maxOrNull()!!
        assertTrue(overshoot > 0) // past its place, then back
        assertEquals(0.0, pose(Reveal.STILL_AT + 0.01).drop, 1e-9)
        // The flinch: one bump, then still.
        val flinch = (0..200).map { pose(it * 0.005).flinch }
        val rises = flinch.zipWithNext().count { (a, b) -> a == 0.0 && b > 0 }
        assertEquals(1, rises)
        assertEquals(0.0, pose(1.0).flinch, 1e-9)
    }

    @Test
    fun theTitleHoldsStillAtLeastASecondThenSettlesIntoTheBandWithinSixHundredMilliseconds() {
        for (card in seq().cards.filter { it.kind == Reveal.CardKind.TITLE }) {
            val title = card.step(Reveal.Step.TITLE)!!
            val settle = Reveal.settleAt(card, solo = false)!!
            assertEquals(card.step(Reveal.Step.DEED)!!.start - card.start, settle, 1e-9)
            val still = title.start - card.start + Reveal.STILL_AT
            assertTrue(settle - still >= 1.0 - 1e-9, "held ${settle - still}")
            assertTrue(Reveal.SETTLE <= Reveal.SETTLE_BUDGET && Reveal.SETTLE_BUDGET <= 0.6)
            val titleAt = title.start - card.start
            assertEquals(1.0, Reveal.pose(settle, titleAt, settle, false).big, 1e-9)
            assertTrue(Reveal.pose(settle + 0.3, titleAt, settle, false).big in 0.01..0.99)
            assertEquals(Reveal.Pose.BAND, Reveal.pose(settle + Reveal.SETTLE_BUDGET, titleAt, settle, false))
        }
    }

    @Test
    fun underReduceMotionTheTitleIsSimplyThereBigThenCrossfadesToTheBand() {
        val card = seq().cards[0]
        val titleAt = card.step(Reveal.Step.TITLE)!!.start - card.start
        val settle = Reveal.settleAt(card, false)!!
        var t = 0.0
        while (t < settle + 2) {
            val p = Reveal.pose(t, titleAt, settle, reduced = true)
            assertEquals(0.0, p.drop, 0.0)
            assertEquals(0.0, p.flinch, 0.0)
            assertEquals(1.0, p.sx, 0.0)
            assertEquals(1.0, p.sy, 0.0)
            t += 0.01
        }
        assertEquals(0.0, Reveal.pose(settle - 0.01, titleAt, settle, true).cross, 0.0)
        assertTrue(Reveal.pose(settle + Reveal.CROSSFADE / 2, titleAt, settle, true).cross in 0.1..0.9)
        assertEquals(1.0, Reveal.pose(settle + Reveal.CROSSFADE, titleAt, settle, true).cross, 1e-9)
    }

    // No guessing: no colour anywhere before the name

    @Test
    fun nothingTakesAColourBeforeTheName_noGuessing() {
        val s = seq()
        for (reduced in listOf(false, true)) for (t in times(s)) {
            val pos = Reveal.position(s, t)
            val card = pos.card ?: continue
            if (card.kind != Reveal.CardKind.TITLE) continue
            val landing = card.steps.last()
            if (pos.phase != Reveal.Phase.CARD || t >= landing.start) continue
            val light = Reveal.light(s, pos, t, reduced) { "zoe" }
            for (cell in 0 until 225) {
                val l = light(cell)
                assertTrue(l.who == null && l.tint == 0.0, "square $cell at $t")
            }
            for (tile in Reveal.tiles(s, pos, t, reduced)) {
                assertTrue(tile.who.isEmpty() && tile.glaze == 0.0, "tile ${tile.cell} at $t")
            }
            for (me in five) assertFalse(Reveal.view(Reveal.Scene.REMOTE, s, t, me).mine, "$me at $t")
            assertEquals(0.0, Reveal.lines(s, pos, t, reduced).name, 0.0, "name at $t")
        }
    }

    @Test
    fun atTheNameTheTilesGlazeInTheirPeoplesColoursAndTheOwnersScreenIsTheirs() {
        val s = seq()
        val card = s.cards[0]
        val name = card.step(Reveal.Step.NAME)!!
        val t = name.start + 0.5
        val pos = Reveal.position(s, t)
        val tiles = Reveal.tiles(s, pos, t, false)
        assertEquals(card.cells.toSet(), tiles.map { it.cell }.toSet())
        assertTrue(tiles.all { it.who == listOf("zoe") && it.glaze > 0.99 })
        assertTrue(Reveal.view(Reveal.Scene.REMOTE, s, t, "zoe").mine)
        assertFalse(Reveal.view(Reveal.Scene.REMOTE, s, t, "ari").mine)
        assertTrue(Reveal.lines(s, pos, t, false).name > 0.99)
        // A shared title glazes in all of its people's colours.
        val shared = s.cards[1]
        val st = shared.step(Reveal.Step.NAME)!!.start + 0.5
        assertTrue(Reveal.tiles(s, Reveal.position(s, st), st, false).all { it.who == listOf("bea", "ari", "dot") })
    }

    @Test
    fun aSharedGlazeIsEqualDiagonalBandsOneAPerson() {
        assertEquals(listOf(Reveal.Band(0.0, 1.0)), Reveal.bands(1))
        val three = Reveal.bands(3)
        assertEquals(3, three.size)
        for (b in three) assertEquals(1.0 / 3, b.to - b.from, 1e-9)
        assertEquals(0.0, three.first().from, 0.0)
        assertEquals(1.0, three.last().to, 1e-9)
    }

    @Test
    fun aRoomsMomentGlazesNoOneAndNoScreenIsSingledOut() {
        val s = seq()
        val room = s.cards[2]
        assertEquals(emptyList<String>(), room.userIds)
        for (t in times(s).filter { it >= room.start && it < room.end }) {
            val pos = Reveal.position(s, t)
            assertTrue(Reveal.tiles(s, pos, t, false).all { it.who.isEmpty() && it.glaze == 0.0 }, "at $t")
            for (me in five) {
                val v = Reveal.view(Reveal.Scene.REMOTE, s, t, me)
                assertFalse(v.mine || v.buzz, "$me at $t")
            }
        }
        // The whole cast lands with it.
        assertEquals(five, Reveal.named(room, s.members))
    }

    @Test
    fun theTilesLiftWithTheDeedInReplayOrderAndAreAllFlushWithinSixHundredMillisecondsOfTheName() {
        val s = seq()
        for (card in s.cards.filter { it.kind == Reveal.CardKind.TITLE }) {
            val deed = card.step(Reveal.Step.DEED)!!
            val landing = card.steps.last()
            val before = deed.start - 0.01
            assertTrue(Reveal.tiles(s, Reveal.position(s, before), before, false).isEmpty())
            // In the order sent: each tile no higher than the one before it while they rise.
            val rising = deed.start + 0.15
            val lifts = Reveal.tiles(s, Reveal.position(s, rising), rising, false).associate { it.cell to it.lift }
            val order = card.cells.distinct().map { lifts[it] ?: 0.0 }
            assertTrue(order.zipWithNext().all { (a, b) -> a >= b - 1e-9 }, "$order")
            // Up through the beat.
            val beat = card.step(Reveal.Step.BEAT)!!.start + 0.5
            assertTrue(Reveal.tiles(s, Reveal.position(s, beat), beat, false).all { it.lift > 0.99 })
            var t = landing.start + Reveal.DROP_BUDGET
            while (t < card.end) {
                assertTrue(Reveal.tiles(s, Reveal.position(s, t), t, false).all { it.lift == 0.0 }, "at $t")
                t += 0.02
            }
        }
    }

    @Test
    fun underReduceMotionNothingLiftsTurnsDropsOrFlinches() {
        val s = seq()
        for (t in times(s)) {
            val pos = Reveal.position(s, t)
            for (tile in Reveal.tiles(s, pos, t, reduced = true)) {
                assertEquals(0.0, tile.lift, 0.0)
                assertEquals(0.0, tile.turn, 0.0)
            }
        }
    }

    @Test
    fun atRestExactlyTheEarnedSquaresStayGlazed() {
        val s = seq()
        val t = s.restAt + 2
        val tiles = Reveal.tiles(s, Reveal.position(s, t), t, false)
        // The room's moment's squares rest in no one's colour, so they are not tiles at rest.
        assertEquals((titles[0].title.cells + titles[1].title.cells).toSet(), tiles.map { it.cell }.toSet())
        assertTrue(tiles.all { it.glaze == 1.0 && it.lift == 0.0 && it.opacity == 1.0 })
        assertEquals(Reveal.restTiles(titles), tiles.map { Reveal.RestTile(it.cell, it.who) })
        // A square earned twice rests in the glaze it took last.
        val twice = listOf(titles[0], said("closer", listOf("cy"), listOf(36), "The closer", "For getting the very last square."))
        assertEquals(listOf("cy"), Reveal.restTiles(twice).first { it.cell == 36 }.who)
        assertEquals(emptyList<Reveal.RestTile>(), Reveal.restTiles(emptyList()))
    }

    @Test
    fun theFullHouseLiftsEachPersonsFirstSquareInBisqueAndRestsNoTile() {
        // Each person's first square, in the order they got in (vectors/endgame/titles/detect.json).
        val firsts = listOf(7, 0, 20, 13, 24, 2)
        val list = listOf(said("full-house", emptyList(), firsts, "The whole gang", "All six of us got a square on the board."))
        val s = seq(list = list)
        val card = s.cards.first { it.kind == Reveal.CardKind.TITLE }
        val beat = card.step(Reveal.Step.BEAT)!!.let { (it.start + it.end) / 2 }
        val up = Reveal.tiles(s, Reveal.position(s, beat), beat, false)
        assertEquals(firsts, up.map { it.cell })
        assertTrue(up.all { it.lift > 0.99 && it.who.isEmpty() })
        assertEquals(emptyList<Reveal.RestTile>(), Reveal.restTiles(list))
    }

    @Test
    fun theRoomsMomentsLiftTheirSquaresInBisqueAndRestNoTile() {
        // vectors/endgame/titles/detect.json: each sitting's first, the longest sitting's first and
        // last, the wrong squares when the check was voted down, the run's first and last.
        val four = listOf(
            "slow-cooker" to listOf(0, 6, 12, 18),
            "slow-burn" to listOf(5, 24),
            "veto" to listOf(3, 11),
            "blitz" to listOf(70, 100),
        )
        for ((kind, cells) in four) {
            assertTrue(Animals.KINDS.getValue(kind).squares, kind)
            val list = listOf(said(kind, emptyList(), cells, "The $kind", "A line."))
            val s = seq(list = list)
            val card = s.cards.first { it.kind == Reveal.CardKind.TITLE }
            val beat = card.step(Reveal.Step.BEAT)!!.let { (it.start + it.end) / 2 }
            val up = Reveal.tiles(s, Reveal.position(s, beat), beat, false)
            assertEquals(cells, up.map { it.cell }, kind)
            assertTrue(up.all { it.lift > 0.99 && it.who.isEmpty() }, kind)
            assertEquals(emptyList<Reveal.RestTile>(), Reveal.restTiles(list), kind)
        }
    }

    @Test
    fun namesGoInTheBandWhenTheSquaresLeaveTheBoardNoRoom() {
        // On a 5 by 5: the full house's squares run from the top row to the bottom one.
        assertNull(Reveal.nameTag(listOf(7, 0, 20, 13, 24, 2), cols = 5, rows = 5))
        assertNull(Reveal.nameTag(emptyList(), cols = 5, rows = 5))
        // Near the top and clear of the bottom: under the squares. Lower down: above them.
        assertEquals(Reveal.NameTag(x = 1.5, row = 2, below = true), Reveal.nameTag(listOf(1, 6), cols = 5, rows = 5))
        assertEquals(Reveal.NameTag(x = 1.5, row = 3, below = false), Reveal.nameTag(listOf(16, 21), cols = 5, rows = 5))
    }

    // Each scene

    @Test
    fun theSceneFollowsTheRoom() {
        assertEquals(Reveal.Scene.SOLO, Reveal.scene(solo = true, live = true, screens = 1))
        assertEquals(Reveal.Scene.TV, Reveal.scene(solo = false, live = true, screens = 1))
        assertEquals(Reveal.Scene.REMOTE, Reveal.scene(solo = false, live = true, screens = 0))
    }

    // The ceremony at the finish (owner ruling 2026-12-19, ENDGAME-SURFACE.md 2.8 rule 21)

    @Test
    fun aRoomOpenedAfterwardsPlaysNothingByItself() {
        for (solo in listOf(false, true)) for (screens in listOf(0, 1)) {
            assertNull(Reveal.scene(solo = solo, live = false, screens = screens))
        }
    }

    @Test
    fun aPhoneThatCatchesUpOnceTheCeremonyIsOverNeverStartsIt() {
        val s = seq()
        val end = Reveal.AFTER_FINISH + s.restAt + Reveal.REST_IN
        assertFalse(Reveal.missed(s, sinceFinish = Reveal.AFTER_FINISH), "on time")
        assertFalse(Reveal.missed(s, sinceFinish = end - 1), "late, but it is still the finish")
        assertTrue(Reveal.missed(s, sinceFinish = end + 0.001))
        assertTrue(Reveal.missed(s, sinceFinish = 3600.0))
    }

    @Test
    fun aPhoneThatCaughtUpWithTheFinishRunsFromTheServersFinish() {
        assertEquals(100.0, Reveal.finishClock(firedAt = 130.0, heardLive = false, completedAt = 100.0), 0.0)
        assertEquals(130.0, Reveal.finishClock(firedAt = 130.0, heardLive = true, completedAt = 100.0), 0.0, "it heard it land")
        assertEquals(130.0, Reveal.finishClock(firedAt = 130.0, heardLive = false, completedAt = null), 0.0)
    }

    @Test
    fun theQuietPhonesPageIsPlainUntilItsRevealIsOver_rulings50And52() {
        assertTrue(Reveal.plainPage(Reveal.Scene.TV, over = false), "while the TV says the names")
        assertFalse(Reveal.plainPage(Reveal.Scene.TV, over = true), "the colours come back at rest")
        for (scene in listOf(Reveal.Scene.REMOTE, Reveal.Scene.SOLO)) {
            assertFalse(Reveal.plainPage(scene, over = false), "a stage covers the page itself")
        }
        assertFalse(Reveal.plainPage(null, over = false), "no reveal: the page as it was")
    }

    @Test
    fun aPhoneInARoomWithATvStaysQuietButForItsOwnersBuzzAndColour_rule17() {
        assertTrue(Reveal.Scene.TV.quiet)
        assertFalse(Reveal.Scene.REMOTE.quiet || Reveal.Scene.SOLO.quiet)
        val s = seq()
        val card = s.cards[0]
        val beat = card.step(Reveal.Step.BEAT)!!.start + 0.2
        assertTrue(Reveal.view(Reveal.Scene.TV, s, beat, "zoe").buzz)
        assertFalse(Reveal.view(Reveal.Scene.TV, s, beat, "ari").buzz)
        // The buzz is the beat's alone: never at the title, the deed or the name.
        for (t in times(s)) {
            val v = Reveal.view(Reveal.Scene.TV, s, t, "zoe")
            if (v.buzz) assertEquals(Reveal.Step.BEAT, v.pos.step)
        }
        val name = card.step(Reveal.Step.NAME)!!.start + 0.2
        assertTrue(Reveal.view(Reveal.Scene.TV, s, name, "zoe").mine)
        // Quiet, the page is the phone's: the stage never covers it.
        for (t in times(s)) assertEquals(0.0, Reveal.cover(Reveal.Scene.TV, s, t, false), 0.0)
    }

    @Test
    fun aloneNothingBuzzes() {
        val s = seq()
        for (t in times(s)) for (me in five) assertFalse(Reveal.view(Reveal.Scene.SOLO, s, t, me).buzz)
    }

    @Test
    fun aStagingPhoneIsCoveredThroughTheCardsAndGivenBackAtRest() {
        val s = seq()
        assertEquals(0.0, Reveal.cover(Reveal.Scene.REMOTE, s, 0.0, false), 1e-9)
        assertEquals(1.0, Reveal.cover(Reveal.Scene.REMOTE, s, s.cards[0].start, false), 1e-9)
        assertEquals(1.0, Reveal.cover(Reveal.Scene.REMOTE, s, s.cards.last().end, false), 1e-9)
        assertEquals(0.0, Reveal.cover(Reveal.Scene.REMOTE, s, s.restAt + Reveal.REST_IN, false), 1e-9)
        assertFalse(Reveal.done(s, s.restAt))
        assertTrue(Reveal.done(s, s.restAt + Reveal.REST_IN))
    }

    @Test
    fun theSoundIsSilentButItsCuePointsAreKept() {
        val s = seq()
        val card = s.cards[0]
        val title = card.step(Reveal.Step.TITLE)!!.start
        assertEquals(Reveal.Cue.IMPACT, Reveal.cue(s, title + Reveal.IMPACT + 0.01))
        assertEquals(Reveal.Cue.SWELL, Reveal.cue(s, card.steps.last().start - 0.2))
        assertEquals(Reveal.Cue.BELL, Reveal.cue(s, card.steps.last().start + 0.05))
        assertEquals(Reveal.Cue.CLICK, Reveal.cue(s, card.steps.last().start + 0.4))
        assertEquals(Reveal.Cue.CLOSE, Reveal.cue(s, s.cards.last().start + 0.1))
        assertNull(Reveal.cue(s, 0.1))
    }

    @Test
    fun theBoardStepsBackForTheTitlesAndComesBackAtRest() {
        val s = seq()
        val owners = { cell: Int -> if (cell < 100) "zoe" else "ari" }
        val first = s.cards[0].start + 0.2
        val l = Reveal.light(s, Reveal.position(s, first), first, false, owners)
        assertEquals(Reveal.DIM, l(5).veil, 1e-9)
        // The closing line names everyone: the board in its people's colours.
        val closing = s.cards.last().start + 0.8
        val c = Reveal.light(s, Reveal.position(s, closing), closing, false, owners)
        assertEquals("ari", c(120).who)
        assertTrue(c(120).tint > 0)
        val rest = s.restAt + Reveal.REST_IN
        val r = Reveal.light(s, Reveal.position(s, rest), rest, false, owners)
        assertEquals(0.0, r(5).veil, 1e-9)
        assertEquals(0.0, r(5).tint, 1e-9)
    }

    @Test
    fun aTileTurnsAtMostADegreeAndAHalfTheSameEveryTime() {
        assertTrue(Reveal.tiles(seq(), Reveal.position(seq(), 0.0), 0.0, false).isEmpty())
        assertEquals(Reveal.turnOf(3), Reveal.turnOf(3), 0.0)
        assertTrue((0 until 300).all { abs(Reveal.turnOf(it)) <= 1.5 })
    }
}
