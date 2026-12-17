// The titles prototype (debug only): the order the credits run in and how long each one stands.
// Rooms may be compared, people never (ENDGAME-SURFACE.md rule 19), so the order is the moment each
// act happened, never a count; and a line is never cut short of its reading time (rules 5 and 25).

package crossy.app.titles

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class TitlesProtoTest {
    private fun sentence(key: String) = Sentence(key, emptyMap())

    private fun credit(user: String, at: Double, count: Int) = Credit(
        userId = user, kind = "took-region", atSeconds = at, cells = listOf(0),
        name = sentence("name.tookRegion.a"),
        detail = Sentence("credit.tookRegion", mapOf("count" to JsonObject(mapOf("count" to JsonPrimitive(count))))),
    )

    private fun shared(at: Double) = Shared(
        kind = "last-two", userIds = listOf("a", "b"), atSeconds = at, cells = listOf(1),
        name = sentence("name.lastTwo.a"), detail = sentence("shared.lastTwo"),
    )

    private val room = RoomTitle("intermission", 10.0, emptyList(), sentence("room.intermission"), sentence("room.intermissionDetail"))

    @Test
    fun inv19_creditsRunInTheOrderTheirActsHappenedNeverByCount() {
        val titles = Titles(
            credits = listOf(credit("a", 300.0, 3), credit("b", 100.0, 40), credit("c", 200.0, 1)),
            shared = emptyList(), bows = emptyList(), room = null,
        )
        assertEquals(
            listOf(Bill.Card.Person(1), Bill.Card.Person(2), Bill.Card.Person(0)),
            Bill.cards(titles, Bill.RoomAt.LAST),
        )
    }

    @Test
    fun inv19_sharedCreditsFollowThePeopleAndTheBowsFollowThem() {
        val titles = Titles(
            credits = listOf(credit("a", 50.0, 5), credit("b", 10.0, 5)),
            shared = listOf(shared(400.0), shared(20.0)), bows = listOf("w", "x"), room = room,
        )
        assertEquals(
            listOf(
                Bill.Card.Person(1), Bill.Card.Person(0), Bill.Card.Together(1), Bill.Card.Together(0),
                Bill.Card.Bows, Bill.Card.Room,
            ),
            Bill.cards(titles, Bill.RoomAt.LAST),
        )
        assertEquals(Bill.Card.Room, Bill.cards(titles, Bill.RoomAt.FIRST).first())
    }

    @Test
    fun twoActsAtOneMomentKeepTheOrderTheServerSent() {
        val titles = Titles(listOf(credit("a", 90.0, 5), credit("b", 90.0, 50)), emptyList(), emptyList(), null)
        assertEquals(listOf(Bill.Card.Person(0), Bill.Card.Person(1)), Bill.cards(titles, Bill.RoomAt.LAST))
    }

    @Test
    fun eachCardStandsItsReadingTimeBetweenTheFloorAndTheCeiling() {
        val nine = "Bea Mayor of the southeast Solved 17 squares there."
        val thirty = List(30) { "word" }.joinToString(" ")
        val slots = Reel.schedule(listOf(nine, "Wren", thirty), gap = 0.5)
        assertEquals(3, slots.size)
        assertEquals(0.0, slots[0].start, 1e-9)
        assertEquals(0.5 + 9 / 2.8, slots[0].stand, 1e-9)
        assertEquals(0.5 + 9 / 2.8 + 0.5, slots[1].start, 1e-9)
        assertEquals(1.6, slots[1].stand, 1e-9)
        assertEquals(slots[1].start + 1.6 + 0.5, slots[2].start, 1e-9)
        assertEquals(4.5, slots[2].stand, 1e-9)
    }

    @Test
    fun theReelSaysWhichCardIsUpAndNeverCutsOneShort() {
        val slots = Reel.schedule(listOf("a b c d e f", "g"), gap = 0.4)
        assertEquals(0, Reel.up(0.0, slots))
        assertEquals(0, Reel.up(slots[0].stand + 0.2, slots))
        assertEquals(1, Reel.up(slots[1].start, slots))
        assertEquals(1, Reel.up(999.0, slots))
        assertNull(Reel.up(-1.0, slots))
    }

    @Test
    fun theWireBodyReadsWithEveryKindItCarries() {
        val body = Json.parseToJsonElement(
            """
            {"credits":[{"userId":"u1","kind":"fixed","atSeconds":12.5,"cells":[3,4],
              "name":{"key":"name.fixed.a","args":{}},
              "detail":{"key":"credit.fixedIn","args":{"count":{"count":3}}}}],
             "shared":[{"kind":"last-two","userIds":["u1","u2"],"atSeconds":40,"cells":[9,8],
              "name":{"key":"name.lastTwo.b","args":{}},"detail":{"key":"shared.lastTwo","args":{}}}],
             "bows":["u3"],"room":null}
            """.trimIndent(),
        )
        val titles = TitlesWire.read(body)!!
        assertEquals(listOf(3, 4), titles.credits.single().cells)
        assertEquals(listOf("u1", "u2"), titles.shared.single().userIds)
        assertEquals(listOf("u3"), titles.bows)
        assertNull(titles.room)
    }
}
