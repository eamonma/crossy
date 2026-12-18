// Glaze on a phone (debug only), the twin of the web prototype's node 1b.1.1
// (apps/web/src/demo/reveal: glaze.ts, tree.test.ts) and of the iOS lab's TitlesGlazeTests. Written
// before TitlesGlaze.kt.
//
// The title is Anvil's, step for step; only the deed's squares change. They lift out of the board
// as plain unglazed porcelain (bisque) with the deed, in the replay's order, and hang colourless
// through the beat. At the name the glaze runs over them in the person's colour, in the flood's
// order, and each drops back flush, all within 600 ms of the name. A title for two or more glazes in
// equal diagonal bands of every person's colour; the room's moment, which names nobody, lifts in
// bisque and glazes in no one's colour. At rest
// exactly the earned squares stay glazed. Under Reduce Motion nothing lifts or drops: the squares
// crossfade to bisque, then to glaze at the name.

package crossy.app.titles

import java.io.File
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class TitlesGlazeTest {
    init {
        // The rooms' reader drops a title the catalog cannot say, so it reads the catalog.
        TitlesEnglish.install()
    }

    private val rooms = TitlesFixtures.read(File("src/debug/assets/titles-proto/rooms.json").readText())
    private val groups = rooms.filter { it.people.size > 1 }
    private val solo = rooms.first { it.key == "solo-daily" }

    private fun seqOf(room: TitledRoom) = Anvil.sequence(
        room, if (room.people.size == 1) Anvil.Scene.SOLO.beat else Anvil.BEAT,
        say = { it.key }, closing = { if (it) "closing.solo" else "closing.room" },
    )
    private fun tiles(seq: Anvil.Sequence, t: Double, reduced: Boolean = false) =
        Glaze.tiles(seq, Anvil.position(seq, t), t, reduced)
    private fun Anvil.Sequence.reveals() = cards.filter { it.kind == Anvil.CardKind.REVEAL && it.cells.isNotEmpty() }

    // Anvil's steps and timings, with the squares lifting and glazing on them

    @Test
    fun inv19_glazeKeepsAnvilsStepsAndTimings_liftWithTheDeedDropWithin600msOfTheName() {
        assertTrue(Glaze.DROP_BUDGET <= 0.6)
        for (room in groups + solo) {
            val seq = seqOf(room)
            for (card in seq.reveals()) {
                val deed = card.step(Anvil.Step.DEED)!!
                val beat = card.step(Anvil.Step.BEAT)!!
                // The name, or alone, the title: the reveal's landing.
                val landing = card.steps.last()
                fun own(t: Double) = tiles(seq, t).filter { it.cell in card.cells }
                // Before the deed the squares are the board's own: no tile has come up.
                assertTrue(own(deed.start - 0.01).all { it.opacity == 0.0 }, room.key)
                // Through the beat every one hangs up, bisque, colourless.
                val mid = own((beat.start + beat.end) / 2)
                assertEquals(card.cells.toSet().size, mid.size, room.key)
                for (x in mid) {
                    assertEquals(1.0, x.lift, 1e-9, room.key)
                    assertEquals(1.0, x.opacity, 1e-9, room.key)
                    assertEquals(0.0, x.glaze, room.key)
                    assertEquals(emptyList<String>(), x.who, room.key)
                }
                // The glaze lands with the name, and the drop is done within 600 ms of it.
                val after = own(landing.start + Glaze.DROP_BUDGET)
                assertEquals(card.cells.toSet().size, after.size, room.key)
                for (x in after) {
                    assertEquals(0.0, x.lift, 1e-12, room.key)
                    assertEquals(1.0, x.glaze, 1e-9, room.key)
                    assertEquals(0.0, x.turn, 1e-12, room.key)
                }
                // Still glazed and flush to the landing's end.
                for (x in own(landing.end - 0.01)) {
                    assertEquals(0.0, x.lift, 1e-12, room.key)
                    assertEquals(1.0, x.glaze, 1e-9, room.key)
                }
            }
        }
    }

    @Test
    fun theLiftRunsInTheReplaysOrder() {
        val seq = seqOf(rooms.first { it.key == "five-quick" })
        val card = seq.reveals().first { it.cells.toSet().size > 2 }
        val lift = tiles(seq, card.step(Anvil.Step.DEED)!!.start + 0.15).associate { it.cell to it.lift }
        val order = card.cells.distinct()
        order.zipWithNext { a, b -> assertTrue(lift[a]!! >= lift[b]!!) }
        assertTrue(lift[order.first()]!! > lift[order.last()]!!)
    }

    // Nothing before the name says who

    @Test
    fun nobodysColourShowsBeforeTheName_onTheBoardTheFacesOrTheTiles() {
        val leaks = mutableListOf<String>()
        var seen = 0
        for (room in groups) {
            val seq = seqOf(room)
            for (reduced in listOf(false, true)) for (card in seq.cards.filter { it.kind == Anvil.CardKind.REVEAL }) {
                val name = card.step(Anvil.Step.NAME)!!.start
                var t = card.start - 0.2
                while (t < name) {
                    val pos = Anvil.position(seq, t)
                    if (pos.card == card) {
                        val light = Anvil.light(seq, room, pos, t, reduced, 0.84, Anvil.Tiles.GLAZE)
                        for (cell in 0 until room.rows * room.cols) {
                            val l = light(cell)
                            if (l.who != null || l.tint != 0.0) leaks += "${room.key} cell $cell at $t"
                            // Under Glaze the deed's squares are tiles: the board under them is a plain socket.
                            if (cell in card.cells && l.lit != 0.0) leaks += "${room.key} socket $cell lit at $t"
                        }
                        val face = Anvil.faceLight(seq, pos, t, reduced)
                        for (p in room.people) if (face(p.userId) != 0.0) leaks += "${room.key} ${p.name}'s face at $t"
                        for (x in Glaze.tiles(seq, pos, t, reduced)) {
                            if (x.opacity > 0) seen++
                            if (x.glaze != 0.0 || x.who.isNotEmpty()) leaks += "${room.key} tile ${x.cell} at $t"
                        }
                    }
                    t += 0.05
                }
            }
        }
        assertEquals(emptyList<String>(), leaks)
        // The bisque tiles were there to see: the sweep looked at them, not at nothing.
        assertTrue(seen > 0)
    }

    // At rest, the board keeps the evidence

    @Test
    fun restsGlazedOnExactlyTheEarnedSquares_aSquareEarnedTwiceInTheGlazeItTookLast() {
        for (room in rooms) {
            val seq = seqOf(room)
            val want = mutableMapOf<Int, List<String>>()
            for (c in seq.cards) if (c.kind == Anvil.CardKind.REVEAL) for (cell in c.cells) want[cell] = c.userIds
            for (reduced in listOf(false, true)) {
                val at = seq.restAt + 5
                val rest = tiles(seq, at, reduced)
                assertEquals(want, rest.filter { it.glaze > 0 && it.opacity > 0 }.associate { it.cell to it.who }, room.key)
                for (x in rest) {
                    assertEquals(0.0, x.lift)
                    assertEquals(1.0, x.glaze)
                }
                // The tiles carry the colour: the board under them takes none of its own.
                val light = Anvil.light(seq, room, Anvil.position(seq, at), at, reduced, 0.84, Anvil.Tiles.GLAZE)
                for (cell in 0 until room.rows * room.cols) assertEquals(0.0, light(cell).tint, "${room.key} $cell")
            }
        }
    }

    @Test
    fun aSharedTitleGlazesInEqualDiagonalBandsOfEveryPersonsColour() {
        val shared = groups.filter { r -> r.titles.reveal.any { it.userIds.size > 1 } }
        assertFalse(shared.isEmpty())
        for (room in shared) {
            val seq = seqOf(room)
            for (card in seq.reveals().filter { it.shared }) {
                assertTrue(card.userIds.size > 1)
                for (x in tiles(seq, card.step(Anvil.Step.NAME)!!.start + Glaze.DROP_BUDGET).filter { it.cell in card.cells }) {
                    assertEquals(card.userIds, x.who, room.key)
                }
            }
        }
        // Each band takes an equal length of the tile's diagonal: no one's share is larger.
        for (n in 1..5) {
            val bands = Glaze.bands(n)
            assertEquals(n, bands.size)
            assertEquals(0.0, bands.first().from, 1e-12)
            assertEquals(1.0, bands.last().to, 1e-12)
            for (b in bands) assertEquals(1.0 / n, b.to - b.from, 1e-12)
            bands.zipWithNext { a, b -> assertEquals(a.to, b.from, 1e-12) }
        }
    }

    @Test
    fun theRoomsMomentLiftsInBisqueAndGlazesInNoOnesColour() {
        val withMoment = groups.filter { r -> r.titles.reveal.any { it.userIds.isEmpty() && it.cells.isNotEmpty() } }
        assertFalse(withMoment.isEmpty())
        for (room in withMoment) {
            val seq = seqOf(room)
            val card = seq.reveals().first { it.userIds.isEmpty() }
            val mid = tiles(seq, card.step(Anvil.Step.BEAT)!!.let { (it.start + it.end) / 2 })
            assertEquals(card.cells.toSet().sorted(), mid.map { it.cell }.sorted(), room.key)
            assertTrue(mid.any { it.lift > 0 }, room.key)
            var seen = 0
            var t = card.start
            while (t < card.end) {
                for (x in tiles(seq, t)) {
                    assertEquals(emptyList<String>(), x.who, room.key)
                    seen++
                }
                t += 0.1
            }
            assertTrue(seen > 0)
        }
    }

    @Test
    fun underReduceMotionNothingLiftsOrDrops_theSquaresCrossfadeToBisqueThenGlaze() {
        for (room in groups) {
            val seq = seqOf(room)
            var t = 0.0
            while (t < seq.restAt + 3) {
                for (x in tiles(seq, t, reduced = true)) {
                    assertEquals(0.0, x.lift)
                    assertEquals(0.0, x.turn)
                }
                t += 0.05
            }
            for (card in seq.reveals()) {
                val deed = card.step(Anvil.Step.DEED)!!
                val name = card.step(Anvil.Step.NAME)!!
                fun at(t: Double) = tiles(seq, t, reduced = true).filter { it.cell in card.cells }
                // A crossfade, not a cut: partway in shortly after the deed begins.
                assertEquals(card.cells.toSet().size, at(deed.start + 0.15).size)
                for (x in at(deed.start + 0.15)) {
                    assertTrue(x.opacity > 0 && x.opacity < 1)
                    assertEquals(0.0, x.glaze)
                }
                for (x in at(name.start - 0.01)) {
                    assertEquals(1.0, x.opacity)
                    assertEquals(0.0, x.glaze)
                }
                for (x in at(name.start + 0.6)) assertEquals(1.0, x.glaze)
            }
        }
    }

    // Sound and the lab

    @Test
    fun soundStaysSilent_thePorcelainClickIsNamedAfterTheBellAsTheSquaresDrop() {
        val seq = seqOf(rooms.first { it.key == "five-quick" })
        val name = seq.reveals().first().step(Anvil.Step.NAME)!!.start
        assertEquals(Anvil.Cue.LAND_LABEL, Anvil.cue(seq, name + 0.05, Anvil.Tiles.GLAZE))
        assertEquals(Anvil.Cue.CLICK, Anvil.cue(seq, name + Glaze.DROP_BUDGET / 2 + 0.05, Anvil.Tiles.GLAZE))
        // Anvil's own squares are flat: the bell alone.
        assertEquals(Anvil.Cue.LAND_LABEL, Anvil.cue(seq, name + Glaze.DROP_BUDGET / 2 + 0.05, Anvil.Tiles.FLAT))
        assertEquals(Anvil.Cue.LAND_LABEL, Anvil.cue(seq, name + Glaze.DROP_BUDGET / 2 + 0.05))
    }

    @Test
    fun glazeIsOnByDefault_approved() {
        assertEquals(Anvil.Tiles.GLAZE, Anvil.Options.read(null, null).tiles)
        assertEquals(Anvil.Tiles.GLAZE, Anvil.Options.read(null, null, glaze = true).tiles)
        assertEquals(Anvil.Tiles.FLAT, Anvil.Options.read(null, null, glaze = false).tiles)
    }

    @Test
    fun theStillsAreTheWebKilnsOwnBytes() {
        for (name in Glaze.STILLS) {
            assertArrayEquals(
                File("../../web/src/demo/reveal/kiln/$name.webp").readBytes(),
                File("src/debug/assets/${Glaze.stillPath(name)}").readBytes(),
                name,
            )
        }
    }
}
