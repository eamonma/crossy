// The Marquee (owner ruling 2026-12-19, ENDGAME.md 5.9): after the finish the room's titles live as a
// credits row in the room's head, in the order they played, each one playing its moment alone on
// the reveal stage. On a phone, the lead title and +N, which opens the rest. The ordering is shared
// ground (the web writes it as a vector under vectors/endgame/titles/); until that lands, these
// cases port its rule.

package crossy.store.endgame

import crossy.protocol.WireSentence
import crossy.protocol.WireTitle
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class MarqueeTests {
    private fun said(kind: String, users: List<String>, cells: List<Int>) =
        SaidTitle(WireTitle(kind, users, 10.0, cells, WireSentence("$kind.name", emptyMap()), WireSentence("$kind.line", emptyMap())), "The $kind", "For something.")

    private val titles = listOf(
        said("sprinter", listOf("ana"), listOf(0, 1)),
        said("seesaw", listOf("ben", "cy"), listOf(5, 6)),
        said("all-hands", emptyList(), listOf(10)),
        said("closer", listOf("cy"), listOf(24)),
    )

    // vectors/endgame/titles/marquee.json's cases, ported; MarqueeVectorTests runs the file.

    @Test
    fun theMarqueeLeadsWithTheRarest_thePlayingOrderReversed() {
        val credits = Marquee.credits(titles)
        assertEquals(listOf("closer", "all-hands", "seesaw", "sprinter"), credits.map { it.kind })
        assertEquals(listOf(3, 2, 1, 0), credits.map { it.index }, "each carries its place in the reveal")
        assertEquals(listOf("ben", "cy"), credits[2].userIds)
        assertTrue(credits[1].room, "the room's moment names nobody")
    }

    @Test
    fun noMoreThanTheRevealPlays() {
        val many = (0 until 7).map { said("k$it", listOf("ana"), listOf(it)) }
        assertEquals(Reveal.MOST, Marquee.credits(many).size)
    }

    @Test
    fun onAPhoneTheLeadShows_andPlusNOpensTheRest() {
        val phone = Marquee.phone(Marquee.credits(titles))!!
        assertEquals("closer", phone.lead.kind)
        assertEquals(3, phone.lead.index)
        assertEquals(3, phone.more)
        assertEquals(listOf("closer", "all-hands", "seesaw", "sprinter"), phone.all.map { it.kind }, "+N opens every title, as the Marquee orders them")
        assertEquals(0, Marquee.phone(Marquee.credits(titles.take(1)))!!.more)
        assertNull(Marquee.phone(emptyList()))
    }

    // One title's moment, played again alone

    @Test
    fun aMomentIsOneTitleAlone_quickerToTheName_withNoClosingLine() {
        val members = listOf("ana", "ben", "cy")
        val seq = Reveal.moment(titles[1], members, solo = false)
        assertEquals(1, seq.cards.size)
        val card = seq.cards[0]
        assertEquals(Reveal.CardKind.TITLE, card.kind)
        assertEquals("seesaw", card.titleKind)
        assertEquals(Reveal.MOMENT_LEAD, card.start, 1e-9)
        assertEquals(Reveal.MOMENT_BEAT, card.step(Reveal.Step.BEAT)!!.let { it.end - it.start }, 1e-6)
        assertTrue(Reveal.MOMENT_BEAT < Reveal.BEAT)
        assertTrue(seq.restAt > card.end)
        assertTrue(seq.moment)
    }
}
