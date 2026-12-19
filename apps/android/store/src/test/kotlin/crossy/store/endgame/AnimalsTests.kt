// The porcelain animals (owner ruling 2026-12-19, Fable's 28 with Fable's defaults; ENDGAME.md 5.9):
// which animal each kind is and what it wears, the Thrown arrival, and where each stands at rest.
// The rest placement is shared ground (the web writes it as a vector under vectors/endgame/titles/);
// until that lands, these cases port its rule.

package crossy.store.endgame

import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

class AnimalsTests {
    // The kinds

    /** The manifest the 256 px stills ship with, in :ui's assets. */
    private val manifest: String by lazy {
        var d: File? = File(System.getProperty("user.dir")).absoluteFile
        while (d != null) {
            val f = File(d, "apps/android/ui/src/main/assets/animals/manifest.json")
            if (f.exists()) return@lazy f.readText()
            val g = File(d, "ui/src/main/assets/animals/manifest.json")
            if (g.exists()) return@lazy g.readText()
            d = d.parentFile
        }
        error("animals/manifest.json not found")
    }

    @Test
    fun everyTitleKindHasItsAnimal_asTheShippedManifestSays() {
        val kinds = Regex("\"([a-z-]+)\": \\{\\s*\"animal\": \"([a-z ]+)\",\\s*\"wears\": \"([a-z]+)\",\\s*\"squares\": (true|false),\\s*\"glazed\": \\[\\s*([0-9.]+),\\s*([0-9.]+)\\s*]")
            .findAll(manifest).map { it.groupValues }.toList()
        assertEquals(28, kinds.size)
        assertEquals(kinds.map { it[1] }.toSet(), Animals.KINDS.keys)
        for (k in kinds) {
            val ours = Animals.KINDS.getValue(k[1])
            assertEquals(k[2], ours.animal, k[1])
            assertEquals(Animals.Wears.valueOf(k[3].uppercase()), ours.wears, k[1])
            assertEquals(k[4].toBoolean(), ours.squares, k[1])
            assertEquals(k[5].toDouble(), ours.glazedFrom, 1e-9, k[1])
            assertEquals(k[6].toDouble(), ours.glazedTo, 1e-9, k[1])
        }
        assertTrue(manifest.contains("\"frames\": 30") && manifest.contains("\"columns\": 6"))
        assertTrue(manifest.contains("0.6554"), "the foot, as FOOT_Y")
    }

    @Test
    fun anAnimalWearsEveryoneItsTitleNames_theRoomsWearsEveryone_theVetoNobody() {
        val members = listOf("ana", "ben", "cy")
        assertEquals(listOf("ana"), Animals.wears("sprinter", listOf("ana"), members))
        assertEquals(listOf("ben", "cy"), Animals.wears("seesaw", listOf("ben", "cy"), members))
        assertEquals(members, Animals.wears("all-hands", emptyList(), members))
        assertEquals(members, Animals.wears("slow-cooker", emptyList(), members))
        assertEquals(emptyList<String>(), Animals.wears("veto", emptyList(), members))
    }

    @Test
    fun sharedBandsAreEqualAcrossTheFigure() {
        val bands = Animals.bands(3)
        assertEquals(3, bands.size)
        assertEquals(0.0, bands.first().from, 1e-9)
        assertEquals(1.0, bands.last().to, 1e-9)
        for (b in bands) assertEquals(1.0 / 3, b.to - b.from, 1e-9)
    }

    // At rest: the nearest free black square to the deed, four fifths size, never on a letter

    // A 5 by 5: blocks at 4 (top right), 12 (the middle) and 20 (bottom left).
    private val board = Kiln.Board(5, 5, setOf(4, 12, 20))

    @Test
    fun eachAnimalStandsOnTheFreeBlackSquareNearestItsDeedsLastSquare() {
        val places = Animals.rest(listOf(listOf(0, 1, 2, 3), listOf(22, 21)), board)
        assertEquals(listOf(Animals.Place.Block(4), Animals.Place.Block(20)), places)
    }

    @Test
    fun aTakenBlockIsSkipped_inTheOrderTheTitlesPlayed() {
        // Both deeds end beside the top right block: the first takes it, the second the next nearest.
        val places = Animals.rest(listOf(listOf(3), listOf(9)), board)
        assertEquals(Animals.Place.Block(4), places[0])
        assertEquals(Animals.Place.Block(12), places[1])
    }

    @Test
    fun aTieGoesToTheLowerSquare() {
        // From 8 (row 1, col 3): block 4 is one away; from 16 (row 3, col 1) blocks 12 and 20 are both
        // one away diagonally... 12 is (2,2): dx 1, dy 1; 20 is (4,0): dx 1, dy 1. The lower index wins.
        val places = Animals.rest(listOf(listOf(16)), board)
        assertEquals(listOf(Animals.Place.Block(12)), places)
    }

    @Test
    fun aSquarelessTitleStandsNearestTheMiddle() {
        assertEquals(listOf(Animals.Place.Block(12)), Animals.rest(listOf(emptyList()), board))
        // With the middle taken, the next nearest to it.
        val places = Animals.rest(listOf(listOf(11), emptyList()), board)
        assertEquals(Animals.Place.Block(12), places[0])
        assertEquals(Animals.Place.Block(4), places[1])
    }

    @Test
    fun aBoardWithNoBlackSquaresGetsAShelf_andSoDoesOneThatRunsOut() {
        val open = Kiln.Board(5, 5, emptySet())
        assertEquals(listOf(Animals.Place.Shelf(0), Animals.Place.Shelf(1)), Animals.rest(listOf(listOf(0), emptyList()), open))
        val one = Kiln.Board(5, 5, setOf(12))
        assertEquals(listOf(Animals.Place.Block(12), Animals.Place.Shelf(0)), Animals.rest(listOf(listOf(0), listOf(24)), one))
    }

    // The Thrown arrival

    private fun said(kind: String, users: List<String>, cells: List<Int>) =
        SaidTitle(WireTitle(kind, users, 10.0, cells, WireSentence("$kind.name", emptyMap()), WireSentence("$kind.line", emptyMap())), "The $kind", "For something.")

    private val members = listOf("ana", "ben")
    private val seq = Reveal.sequence(
        listOf(said("sprinter", listOf("ana"), listOf(0, 1, 2)), said("slow-cooker", emptyList(), emptyList())),
        members, false, Reveal.BEAT, "We solved it.", null,
    )!!
    private val card = seq.cards[0]
    private val deed = card.step(Reveal.Step.DEED)!!
    private val name = card.step(Reveal.Step.NAME)!!

    @Test
    fun theDeedsLastTileIsThrownIntoTheAnimal_turningAsItRises_thenTheGlazeRunsDownItAtTheName() {
        val rise = Animals.riseAt(card)
        assertTrue(rise > deed.start && rise < name.start, "it rises while the deed is read")
        assertNull(Animals.arrival(seq, card, rise - 0.01, members, false), "nothing before")
        val first = Animals.arrival(seq, card, rise + 0.001, members, false)!!
        assertEquals(2, first.cell)
        assertEquals(0, first.frame)
        val last = Animals.arrival(seq, card, rise + Animals.RISE_FOR - 0.001, members, false)!!
        assertEquals(Animals.FRAMES - 1, last.frame)
        // Standing in bisque through the beat: nobody's colour before the name.
        val beat = Animals.arrival(seq, card, name.start - 0.01, members, false)!!
        assertNull(beat.frame)
        assertEquals(0.0, beat.pour, 1e-9)
        // At the name the glaze runs down it, in its people's colour.
        val glazed = Animals.arrival(seq, card, name.start + 1.0, members, false)!!
        assertEquals(1.0, glazed.pour, 1e-9)
        assertEquals(listOf("ana"), glazed.wears)
        // The tile it was made from gives way as it comes.
        assertEquals(1.0, Animals.clayLeft(card, rise), 1e-9)
        assertEquals(0.0, Animals.clayLeft(card, rise + 0.3), 1e-9)
    }

    @Test
    fun aTitleWithNoSquaresBringsItsOwnSpareTile() {
        val c = seq.cards[1]
        val a = Animals.arrival(seq, c, Animals.riseAt(c) + 0.5, members, false)!!
        assertNull(a.cell, "in the caption band, on its spare tile")
        assertEquals(members, Animals.arrival(seq, c, c.end - 0.01, members, false)!!.wears)
        val spare = Animals.spare(c, c.step(Reveal.Step.DEED)!!.start + 0.2, false)
        assertTrue(spare.opacity > 0 && spare.lift > 0)
    }

    @Test
    fun underReduceMotionNothingIsThrown_theAnimalIsThereAtTheNameGlazed() {
        for (t in generateSequence(card.start) { it + 0.02 }.takeWhile { it < card.end }) {
            val a = Animals.arrival(seq, card, t, members, true) ?: continue
            assertNull(a.frame, "never thrown at $t")
            assertTrue(t >= name.start, "nothing before the name under Reduce Motion")
            assertEquals(1.0, a.pour, 1e-9)
        }
        assertEquals(1.0, Animals.clayLeft(card, name.start + 1, reduced = true), 1e-9, "its tile stays")
    }

    @Test
    fun theAnimalGoesWithItsCard_andComesBackAtRestOnItsBlackSquare() {
        val gap = card.end + Reveal.GAP * 0.9
        val going = Animals.arrival(seq, card, gap, members, false)
        assertTrue(going == null || going.opacity < 0.2)
        assertNull(Animals.arrival(seq, card, seq.cards[1].start + 0.01, members, false))
    }
}
