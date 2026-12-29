package crossy.ui.crews

import crossy.crews.NamedPerson
import crossy.protocol.BoardFilled
import crossy.protocol.APIErrorCode
import crossy.protocol.CrewInvitations
import crossy.protocol.CrewName
import crossy.protocol.CrewNotice
import crossy.protocol.CrewSolve
import crossy.protocol.EndedInvitation
import crossy.protocol.Invitation
import crossy.ui.copy.Copy
import java.time.Instant
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// What crews, their people and their invitations are called. Which names are said is
// vectors/crews/names.json (CrewsVectorTests); this holds the words round them. Twin of iOS CrewWordsTests
// and the web's words.test.ts.

class CrewWordsTests {
    private fun people(vararg names: String?) = names.mapIndexed { i, name -> NamedPerson("u$i", name) }

    @Test
    fun `a crew is the name somebody gave, or its other people`() {
        assertEquals("Sunday crew", CrewWords.name("Sunday crew", people("Maya"), "u0"))
        val three = people("Maya Lin", "Theo", "Priya")
        assertEquals("Theo and Priya", CrewWords.name(null, three, "u0"))
        assertEquals("Maya Lin, Theo, and Priya", CrewWords.name(null, three, null))
        assertEquals(Copy.crews.new, CrewWords.name(null, people("Wes"), "u0"))
        assertEquals(Copy.common.someone, CrewWords.name(null, people("Wes", null), "u0"))
        assertEquals("B, C, D, E, and 2 more", CrewWords.name(null, people("A", "B", "C", "D", "E", "F", "G"), "u0"))
    }

    @Test
    fun `a person is called by the whole of their name, and Someone for none`() {
        val called = CrewWords.called(people("Sam Hill", "Sam Reed", "Bea Fox", ""))
        assertEquals(listOf("Sam Hill", "Sam Reed", "Bea Fox", Copy.common.someone), called.values.toList())
    }

    @Test
    fun `in a sentence the reader comes first, and past five are counted`() {
        val called = CrewWords.called(people("Ana", "Ben", "Cleo", "Dot", "Eve", "Fin"))
        assertEquals("You and Ben", CrewWords.people(listOf("u1", "u0"), called, you = "u0"))
        assertEquals("Ana, Ben, Cleo, Dot, and 2 more", CrewWords.people(List(6) { "u$it" }, called))
    }

    @Test
    fun `how long a puzzle took is what a person would say`() {
        assertEquals("under a minute", CrewWords.time(20.0))
        assertEquals("1 minute", CrewWords.time(61.0))
        assertEquals("41 minutes", CrewWords.time(41 * 60.0))
        assertEquals("1 hour", CrewWords.time(3599.0))
        assertEquals("1 hour 12 minutes", CrewWords.time(3600 + 12 * 60.0))
    }

    @Test
    fun `how long ago is the web's`() {
        val now = Instant.parse("2026-12-22T20:00:00Z").toEpochMilli()
        assertEquals("just now", CrewWords.ago("2026-12-22T19:59:30.000Z", now))
        assertEquals("5 minutes ago", CrewWords.ago("2026-12-22T19:55:00.000Z", now))
        assertEquals("yesterday", CrewWords.ago("2026-12-21T20:00:00.000Z", now))
        assertEquals("2 weeks ago", CrewWords.ago("2026-12-10T20:00:00.000Z", now))
    }

    @Test
    fun `a puzzle with no name is its size`() {
        assertEquals("Loose Change", CrewWords.puzzle(Sample.face()))
        assertEquals(Copy.common.untitledRoom(cols = 3, rows = 3), CrewWords.puzzle(Sample.face(title = "  ")))
    }

    /** Making takes minutes, and a puzzle on the table can stay for days. */
    @Test
    fun `under a crew's name, what is being made comes before what is being solved, and both before the reader's switch`() {
        val now = Instant.parse("2026-12-22T20:00:00Z").toEpochMilli()
        val muted = Sample.crew(invitations = CrewInvitations.Muted)
        val solving = muted.copy(on = listOf(Sample.on()))
        val making = solving.copy(making = listOf(Sample.making()))
        assertEquals("Maya Lindqvist is making a puzzle", CrewWords.line(making, "priya", now))
        assertEquals("You're making a puzzle", CrewWords.line(making, "maya", now))
        assertEquals("Solving Loose Change", CrewWords.line(solving, "priya", now))
        assertEquals(Copy.crews.card.muted, CrewWords.line(muted, "priya", now))
        assertEquals("Last solved yesterday", CrewWords.line(Sample.crew(lastSolvedAt = "2026-12-21T20:00:00.000Z"), "priya", now))
    }

    // MARK: The page's line says only what the picture does not

    @Test
    fun `the crew's page says nothing where the picture has said everything`() {
        assertNull(CrewWords.pageLine(Sample.crew(), "priya", chairsAreNamed = true))
        val alone = Sample.crew(name = null, people = listOf(Sample.priya))
        assertEquals(Copy.crews.page.alone, CrewWords.pageLine(alone, "priya", chairsAreNamed = true))
        val asked = Sample.crew(name = null, people = listOf(Sample.priya, Sample.person("theo", "Theo", asked = true)))
        // Each chair of a small crew says so itself.
        assertNull(CrewWords.pageLine(asked, "priya", chairsAreNamed = true))
        assertEquals("Theo has been invited.", CrewWords.pageLine(asked, "priya", chairsAreNamed = false))
        val on = Sample.crew(on = listOf(Sample.on(here = listOf("maya", "priya"))))
        assertEquals("Maya Lindqvist is solving Loose Change.", CrewWords.pageLine(on, "priya", chairsAreNamed = true))
    }

    /** Null is not nobody: the server could not find out who is there, and nothing is said about it. */
    @Test
    fun `who is there, not known, is left unsaid, PROTOCOL 12d`() {
        assertEquals(
            CrewSaid("Maya Lindqvist started Loose Change", "For Sunday crew."),
            CrewWords.say(Sample.puzzle("p", here = null), "priya"),
        )
        assertEquals(
            "For Sunday crew. Maya Lindqvist is solving now.",
            CrewWords.say(Sample.puzzle("p", here = listOf("maya", "priya")), "priya").line,
        )
        assertEquals("Loose Change is in progress.", CrewWords.pageLine(Sample.crew(on = listOf(Sample.on(here = null))), "priya", true))
    }

    @Test
    fun `an invitation ends on how full the board is, where that is known, PROTOCOL 12d`() {
        fun line(filled: BoardFilled?) = CrewWords.say(Sample.puzzle("p", here = listOf("maya"), filled = filled), "priya").line
        val before = "For Sunday crew. Maya Lindqvist is solving now."
        assertEquals(before, line(null))
        val said = listOf(
            "About a quarter filled in.", "About a third filled in.", "About half filled in.", "About two thirds filled in.",
            "About three quarters filled in.", "Nearly done.",
        )
        assertEquals(said.map { "$before $it" }, BoardFilled.entries.map(::line))
    }

    @Test
    fun `an invitation from somebody who has gone`() {
        assertEquals("Loose Change is in progress", CrewWords.say(Sample.puzzle("p", by = null), "priya").title)
        val left = CrewWords.say(Sample.question("q", by = Invitation.Asker("wes", "Wes", inCrew = false)), "x")
        assertEquals("You're invited to Sunday crew", left.title)
        assertEquals("Wes invited you, then left the crew. With Maya Lindqvist, Theo Adeyemi, and Priya Raman.", left.line)
    }

    @Test
    fun `what ended says who and how long, INV-6`() {
        val solved = EndedInvitation(Sample.puzzle("e"), EndedInvitation.End.Solved(CrewSolve(2460.0, listOf("maya", "theo"), 1)))
        assertEquals(
            CrewSaid("Loose Change is solved", "Maya Lindqvist, Theo Adeyemi, and 1 other finished in 41 minutes."),
            CrewWords.say(solved),
        )
        assertEquals(Copy.crews.over.closedByNobody, CrewWords.say(EndedInvitation(Sample.puzzle("e"), EndedInvitation.End.Closed(null))).line)
        assertEquals(Copy.crews.over.goneBody, CrewWords.say(EndedInvitation(Sample.question("q"), EndedInvitation.End.CrewGone)).line)
    }

    @Test
    fun `a notice about a crew with no name still says something`() {
        assertEquals(Copy.crews.removed.titleUnnamed, CrewWords.say(CrewNotice.Removed(CrewName("x", null)), "maya").title)
        assertEquals(Copy.crews.quiet.title(crew = "Sunday crew"), CrewWords.say(CrewNotice.Quiet(Sample.brief()), "maya").title)
    }

    // MARK: A puzzle being made (PROTOCOL.md section 12e)

    @Test
    fun `an invitation to a puzzle being made says who makes the puzzle, and the words once they may be read, INV-6`() {
        val bare = CrewWords.say(Sample.wait("w"), "priya")
        assertEquals("Maya Lindqvist is making a puzzle", bare.title)
        assertEquals("For Sunday crew.", bare.line)
        val told = CrewWords.say(Sample.wait("w", words = "it's a goose", here = listOf("maya", "priya")), "priya")
        assertEquals("For Sunday crew. About “it’s a goose”. ${Copy.slop.link.waiting(names = "Maya Lindqvist", count = 1)}", told.line)
        assertEquals("You chose Not now for Maya Lindqvist's puzzle", CrewWords.passed(listOf(Sample.wait("w"))))
    }

    @Test
    fun `on the crew's page a puzzle being made says whose the puzzle is, and what the puzzle will be`() {
        val crew = Sample.crew()
        assertEquals(CrewSaid("Maya Lindqvist is making a puzzle", "9 × 9, Hard."), CrewWords.say(Sample.making(), crew, "priya"))
        assertEquals(CrewSaid("You're making a puzzle", "9 × 9, Hard. About “ham”."), CrewWords.say(Sample.making(words = "ham"), crew, "maya"))
    }

    // MARK: Every code of section 12d has something to say

    @Test
    fun `every crews code has a sentence of its own, PROTOCOL 12d`() {
        val codes = listOf(
            APIErrorCode.CREW_NOT_FOUND, APIErrorCode.CREW_LINK_NOT_FOUND, APIErrorCode.INVITATION_NOT_FOUND, APIErrorCode.CREW_KEPT,
            APIErrorCode.GAME_ENDED, APIErrorCode.INVITATION_ENDED, APIErrorCode.CREW_LINK_REPLACED, APIErrorCode.CREW_FULL,
            APIErrorCode.CREW_LIMIT, APIErrorCode.NAME_TOO_LONG, APIErrorCode.NAME_INVALID, APIErrorCode.DENIED,
            APIErrorCode.FULL_ACCOUNT_REQUIRED, APIErrorCode.SLOP_NOT_FOUND, APIErrorCode.SLOP_OVER,
        )
        for (code in codes) assertNotEquals(Copy.common.errors.unknown, CrewWords.whyNot(CrewsFailure(code)), code.name)
        assertEquals(Copy.crews.error.neverMade, CrewWords.whyNot(CrewsFailure(APIErrorCode.INVITATION_ENDED, how = "neverMade")))
        assertEquals(Copy.crews.error.puzzleSolved, CrewWords.whyNot(CrewsFailure(APIErrorCode.SLOP_OVER, how = "solved")))
        for (how in listOf("solved", "closed", "crewGone", "withdrawn")) {
            assertNotEquals(Copy.common.errors.unknown, CrewWords.whyNot(CrewsFailure(APIErrorCode.INVITATION_ENDED, how = how)))
        }
        assertEquals(Copy.crews.error.notYet, CrewWords.whyNot(CrewsFailure(CrewsFailure.Why.NotOpen)))
    }

    // MARK: The chairs

    /** Null is not nobody here too: nobody's chair is pushed back on a guess. */
    @Test
    fun `a chair is pushed back only when its person is known to be away, PROTOCOL 12d`() {
        fun stands(here: List<String>?) = CrewChair.of(Sample.brief().people, "priya", here).map { it.stands }
        assertEquals(List(3) { CrewChair.Stands.UP }, stands(null))
        assertEquals(listOf(CrewChair.Stands.UP, CrewChair.Stands.BACK, CrewChair.Stands.BACK), stands(listOf("maya")))
        val yours = CrewChair.of(Sample.brief().people, "priya", listOf("maya"), waitsForYou = true)
        assertEquals(CrewChair.Stands.YOURS, yours.last().stands)
        assertEquals(Copy.crews.you, yours.last().name)
    }
}
