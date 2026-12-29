// What everyone was like as this phone says it (design/post-game/PERSONALITIES.md): the reader's own
// sentence, a row for everyone else, whose counted line stands, and whose squares are lit.

package crossy.ui.personalities

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.protocol.WirePersonality
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import crossy.store.endgame.Kiln
import crossy.store.endgame.PersonalityWords
import crossy.store.endgame.SaidPersonality
import crossy.ui.GridGround
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class PersonalitiesToldTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun said(id: String, name: String, line: String = "Placed 12 squares.") = SaidPersonality(id, name, line)

    private val names = mapOf("u1" to "Mara", "u2" to "Sena", "u3" to "Ivo", "u4" to "Dario")
    private val four = listOf(said("u2", "a metronome"), said("u1", "a meddler"), said("u3", "a homebody"), said("u4", "a late bloomer"))

    private fun told(people: List<SaidPersonality>, me: String?, tonight: Boolean = false) = PersonalitiesTold.of(people, me, tonight)!!
    private fun rows(told: PersonalitiesTold) = told.others.map { told.theirs(it, names::get) }

    // MARK: The words

    @Test
    fun yoursSaysTonightOnTheEvening_andThisPuzzleAnyOtherTime() {
        assertEquals("You were a meddler tonight.", told(four, "u1", tonight = true).yours)
        assertEquals("You were a meddler in this puzzle.", told(four, "u1").yours)
    }

    @Test
    fun everyoneElseIsARowEach_inTheOrderSent() {
        assertEquals(listOf("Sena was a metronome", "Ivo was a homebody", "Dario was a late bloomer"), rows(told(four, "u1", tonight = true)))
    }

    @Test
    fun somebodyWhoPlacedNothingReadsEveryoneElsesAtOnce() {
        val told = told(four, "u9", tonight = true)
        assertNull(told.mine)
        assertEquals(listOf("Sena was a metronome", "Mara was a meddler"), rows(told).take(2))
        assertTrue(told.shows(open = false))
    }

    @Test
    fun somebodyWhoLeftIsSomeone() {
        assertEquals(listOf("Someone was a cameo"), rows(told(listOf(said("gone", "a cameo"), said("u1", "a wanderer")), "u1")))
    }

    @Test
    fun nobodyIsNothingToSay() = assertNull(PersonalitiesTold.of(emptyList(), "u1", tonight = true))

    @Test
    fun whoeverThisPhoneCannotSayIsLeftOut_neverShownRaw() {
        fun s(key: String, args: Map<String, WireValue> = emptyMap()) = WireSentence(key, args)
        val people = listOf(
            WirePersonality("u2", "wanderer", s("juggler.name"), s("wanderer.lineAll")),
            WirePersonality("u3", "wanderer", s("wanderer.name"), s("wanderer.lineAll", mapOf("colour" to WireValue.Count(1)))),
            // A title's key is not a personality's.
            WirePersonality("u4", "sprinter", s("sprinter.name"), s("wanderer.lineAll")),
            WirePersonality("u1", "one-from-the-future", s("wanderer.name"), s("wanderer.lineAll")),
        )
        assertEquals(listOf(said("u1", "a wanderer", "Left squares in every row of the grid.")), PersonalityWords.sayAll(people, PersonalityCatalog))
    }

    @Test
    fun theOtherPersonsNameOpensTheSentenceInARoomOfTwo() {
        assertEquals("Sena", told(listOf(said("u1", "a cameo"), said("u2", "a wanderer")), "u1").opens(names::get))
        assertEquals("Everyone", told(four, "u1").opens(names::get))
        assertNull(told(listOf(said("u1", "a cameo")), "u1").opens(names::get))
        assertNull(told(four, null).opens(names::get))
    }

    @Test
    fun theSameButtonIsTheWayBack() {
        assertEquals("Everyone", told(four, "u1").button(open = false, names::get))
        assertEquals("Only you", told(four, "u1").button(open = true, names::get))
        assertEquals("Only you", told(four.take(2), "u1").button(open = true, names::get))
        assertNull(told(four, null).button(open = true, names::get))
    }

    @Test
    fun onePersonsLineStandsAtATime_whoeverIsLit_andUntilThenTheReaders() {
        val told = told(four, "u1")
        assertEquals("u1", told.whose(open = false, lit = null))
        assertEquals("u3", told.whose(open = true, lit = "u3"))
        assertEquals("u1", told.whose(open = true, lit = null))
        assertEquals("u1", told.whose(open = false, lit = "u3"), "the row that says it is closed")
        assertNull(told(four, null).whose(open = false, lit = null))
        assertEquals("u4", told(four, null).whose(open = false, lit = "u4"))
    }

    // MARK: Who is lit

    @Test
    fun aPressLights_oneAtATime_andASecondPressPutsTheBoardBack() {
        var press = PersonalityPress()
        assertNull(press.lit(live = false, mine = "u1"))
        press = press.press("u3", lit = null)
        assertEquals("u3", press.lit(live = false, mine = "u1"))
        press = press.press("u4", lit = "u3")
        assertEquals("u4", press.lit(live = false, mine = "u1"))
        assertNull(press.press("u4", lit = "u4").lit(live = false, mine = "u1"))
    }

    @Test
    fun justAfterTheCeremonyTheReadersOwnAreLit_andPlayingPutsTheBoardBackForGood() {
        assertEquals("u1", PersonalityPress().lit(live = true, mine = "u1"))
        assertNull(PersonalityPress().lit(live = true, mine = null))
        assertNull(PersonalityPress().press("u1", lit = "u1").lit(live = true, mine = "u1"))
        assertNull(PersonalityPress().released().lit(live = true, mine = "u1"))
    }

    @Test
    fun theLightIsThatPersonsPlacedSquares() {
        val owners = mapOf(0 to "u1", 1 to "u2", 4 to "u1")
        val gold = RGBColor(0xC29C0C)
        assertEquals(PersonalityLight("u1", gold, setOf(0, 4)), PersonalityLight.of("u1", owners) { gold })
        assertNull(PersonalityLight.of("u3", owners) { gold })
        assertNull(PersonalityLight.of(null, owners) { gold })
    }

    @Test
    fun onlyTheGlazedSquaresTheyEarnedAndPlacedStayGlazed_inTheirColourAlone() {
        fun tile(cell: Int, vararg who: String) = Kiln.Tile(cell, 1.0, 0.0, 1.0, Kiln.Coat.Worn(who.toList()), 0.0)
        val tiles = listOf(tile(3, "u1", "u2"), tile(4, "u1"), tile(5, "u2"), tile(6, "u1"))
        val light = PersonalityLight("u1", RGBColor(0xC29C0C), setOf(3, 4, 5))
        assertEquals(listOf(tile(3, "u1"), tile(4, "u1")), PersonalityLight.glazes(tiles, light))
        assertEquals(tiles, PersonalityLight.glazes(tiles, null))
    }

    @Test
    fun aLitLetterAndAPressedPartRead_everyColour_everyGround() {
        for (ground in GridGround.entries) for (identity in IdentityRoster.colors) for (lit in listOf(false, true)) {
            val paint = PersonalityPaint.of(ground.rosterColor(identity), lit, ground)
            assertTrue(paint.fill.contrast(paint.ink) >= 4.5, "$ground ${identity.name} lit $lit")
        }
    }
}
