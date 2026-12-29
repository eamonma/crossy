// Who stands round the board: apps/web/src/around/everyone.test.ts.

package crossy.ui.around

import crossy.protocol.CrewBrief
import crossy.protocol.CrewPerson
import crossy.ui.RosterMember
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class AroundEveryoneTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun person(id: String, connected: Boolean = true, watches: Boolean = false) =
        RosterMember(id, id, "#000001", avatarUrl = null, isHost = false, isSpectator = watches, connected = connected, cursor = null)

    private fun crew(vararg ids: String) = CrewBrief(
        "c", null,
        ids.mapIndexed { slot, id -> CrewPerson(id, id.takeIf { it != "nameless" }, null, slot, joinedAt = null, asked = id == "asked") },
    )

    private fun all(members: List<RosterMember>, crew: CrewBrief?, isOver: Boolean = false, were: Set<String> = emptySet()) =
        AroundEveryone.of(members, crew, "me", isOver, were)

    /** `name` for somebody in the room and `(name)` for an outline, in the order they stand in. */
    private fun AroundEveryone.said(): List<String> {
        assertEquals(all.size, here.size + toCome.size)
        return all.map { if (it.userId in toCome) "(${it.userId})" else it.userId }
    }

    @Test
    fun `alone with no crew it is you and nobody else`() {
        assertEquals(listOf("me"), all(listOf(person("me")), null).said())
    }

    @Test
    fun `each of the crew who has not come has an outline, somebody asked into the crew too`() {
        assertEquals(listOf("me", "(bo)", "(asked)", "(ada)"), all(listOf(person("me")), crew("ada", "me", "bo", "asked")).said())
    }

    @Test
    fun `an outline is filled where it stands, and nobody moves`() {
        val of = crew("ada", "me", "bo", "cy")
        assertEquals(listOf("me", "(bo)", "(cy)", "ada"), all(listOf(person("me"), person("ada")), of).said())
        assertEquals(listOf("me", "(bo)", "cy", "ada"), all(listOf(person("me"), person("ada"), person("cy")), of).said())
    }

    @Test
    fun `somebody who came and went, or was watching, or was removed, is not still to come`() {
        val members = listOf(person("me"), person("ada", connected = false), person("bo", connected = false, watches = true))
        assertEquals(listOf("me", "ada"), all(members, crew("me", "ada", "bo", "cy"), were = setOf("cy")).said())
    }

    @Test
    fun `somebody of the room who is not in the crew stands after it`() {
        val members = listOf(person("guest"), person("me"), person("bo"))
        assertEquals(listOf("me", "(ada)", "bo", "guest"), all(members, crew("me", "ada", "bo")).said())
    }

    @Test
    fun `once the puzzle is over nobody is waited for`() {
        assertEquals(listOf("me", "bo"), all(listOf(person("me"), person("bo")), crew("me", "ada", "bo"), isOver = true).said())
    }

    @Test
    fun `they wear the crew's colour, and stand as an outline`() {
        val everyone = all(listOf(person("me")), crew("me", "ada", "nameless"))
        assertEquals(listOf(1, 1, 2), everyone.all.map { it.slot })
        assertEquals("Someone", everyone.all.last().displayName)
        assertEquals(listOf(AroundOne.Stands.Here, AroundOne.Stands.ToCome, AroundOne.Stands.ToCome), everyone.standing.map { it.stands })
    }
}
