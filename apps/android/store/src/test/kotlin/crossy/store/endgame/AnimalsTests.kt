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

    // At rest: the nearest free black square to the deed, four fifths size, never on a letter. The
    // cases are vectors/endgame/titles/rest-spots.json's, ported; RestSpotsVectorTests runs the file.

    private fun board(vararg rows: String) =
        Kiln.Board(rows[0].length, rows.size, rows.joinToString("").withIndex().filter { it.value == '#' }.map { it.index }.toSet())

    private val starter = board("#DASH", "FORCE", "ANGEL", "SOUND", "TREE#")
    private val night = board(
        "MESA#SPACE#GLOW", "AURA#GLEAM#NEON", "ECHO#EAMES#LOOM", "ION#ORBS#ELM#NO", "###GALAXY#ORBIT",
        "EAME#OWL#NEBULA", "AIR#STAR#COMET#", "UP#MOON#GLEE#MU", "#LUNAR#ARIA#GEM", "COSMOS#SUN#LUNA",
        "GLIDE#METEOR###", "AH#ARC#OPAL#SEA", "MESA#AURAL#GLOW", "AURA#MESAS#NEON", "ECHO#PANEL#LOOM",
    )
    private fun block(c: Int) = Animals.Place.Block(c)
    private fun shelf(i: Int) = Animals.Place.Shelf(i)

    @Test
    fun eachAnimalStandsOnTheFreeBlackSquareNearestItsDeedsLastSquare() {
        val places = Animals.rest(
            listOf(
                "sprinter" to listOf(5, 6, 7, 8, 9, 24, 39), "seesaw" to listOf(63, 64, 65, 66, 67, 68), "closer" to listOf(188),
                "all-hands" to listOf(135, 136, 137, 138, 139, 140), "slow-cooker" to emptyList(),
            ),
            night,
        )
        assertEquals(listOf(block(40), block(53), block(190), block(141), block(112)), places)
    }

    @Test
    fun aSquarelessTitleWaitsForTheTitlesWithSquares_thenStandsNearestTheMiddle() {
        val places = Animals.rest(listOf("slow-cooker" to emptyList(), "potluck" to listOf(127, 142, 157), "hinge" to listOf(111)), night)
        assertEquals(listOf(block(98), block(141), block(112)), places)
    }

    @Test
    fun aTieGoesToTheLowerSquare_andTheBlocksRunOutToTheShelf() {
        val places = Animals.rest(
            listOf("sprinter" to listOf(1, 2, 3, 4), "closer" to listOf(23), "slow-burn" to emptyList(), "proofreader" to listOf(12)),
            starter,
        )
        assertEquals(listOf(block(0), block(24), shelf(1), shelf(0)), places)
    }

    @Test
    fun aBoardWithNoBlackSquaresPutsEveryAnimalOnTheShelf() {
        val open = board("HEART", "EMBER", "ABUSE", "RESIN", "TREND")
        val places = Animals.rest(listOf("full-house" to emptyList(), "sprinter" to listOf(5, 6, 7, 8, 9), "closer" to listOf(24)), open)
        assertEquals(listOf(shelf(2), shelf(0), shelf(1)), places)
    }

    @Test
    fun aKindWithNoAnimalStandsNowhere_andTakesNothing() {
        assertEquals(listOf(null, block(0)), Animals.rest(listOf("zz-unknown" to listOf(5), "closer" to listOf(1)), starter))
    }

    @Test
    fun theMiddleOfAnEvenBoardIsAPointBetweenSquares() {
        val even = board("#AB#", "CDEF", "GHIJ", "#KL#")
        assertEquals(listOf(block(0), block(3)), Animals.rest(listOf("veto" to emptyList(), "blitz" to emptyList()), even))
    }

    @Test
    fun theNearerDiagonalNeighbourWins() {
        val b = board("ABCDE", "FGH#J", "KL#NO", "PQRST", "UVWXY")
        assertEquals(listOf(block(12)), Animals.rest(listOf("jinx" to listOf(6)), b))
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
