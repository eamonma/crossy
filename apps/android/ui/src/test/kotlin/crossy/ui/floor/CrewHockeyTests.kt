package crossy.ui.floor

import crossy.floor.HockeyKept
import crossy.floor.HockeyMatch
import crossy.floor.HockeyResult
import crossy.floor.HockeyRink
import crossy.floor.HockeyScore
import crossy.floor.HockeyStopped
import crossy.floor.HockeyStyle
import crossy.ui.floor.CrewHockey.Row
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What the phone keeps of air hockey: whose it is, for how long, and what the crew's menu has of it. The twin of iOS
 *  CrewHockeyTests. */
class CrewHockeyTests {
    private val shelf = HockeyShelf.InMemory()
    private var time = 1000.0

    private fun hockey(userId: String = "ada") = CrewHockey(shelf) { time }.also { it.belongs(userId) }
    private fun match() = HockeyStopped("sprinter", HockeyMatch(HockeyRink(), HockeyStyle.of("sprinter"), seed = 3))
    private val both = listOf(Row.PLAY, Row.TURN_OFF)

    @Test
    fun untilTheMalletsAreFound_theMenuHasNothing_butForSomebodyWhoListens() {
        val hockey = hockey()
        assertEquals(emptyList<Row>(), hockey.rows(isSpoken = false))
        assertEquals(both, hockey.rows(isSpoken = true))
        hockey.find()
        assertEquals(both, hockey.rows(isSpoken = false))
        assertTrue(hockey().hasFound, "and for good")
    }

    @Test
    fun turnedOff_theOnlyRowTurnsItOnAgain_whoeverListens() {
        val hockey = hockey()
        hockey.find()
        hockey.turn(on = false)
        for (isSpoken in listOf(false, true)) assertEquals(listOf(Row.TURN_ON), hockey.rows(isSpoken))
        assertFalse(hockey().isOn)
        hockey.turn(on = true)
        assertEquals(both, hockey().rows(isSpoken = false), "and what was found stays found")
    }

    @Test
    fun whatOnePersonFindsOrTurnsOff_isNotAnothers() {
        val hockey = hockey("ada")
        hockey.find()
        hockey.turn(on = false)
        hockey.keep(match(), "crew")
        hockey.belongs("ben")
        assertFalse(hockey.hasFound)
        assertTrue(hockey.isOn)
        assertNull(hockey.stopped("crew"))
        hockey.belongs("ada")
        assertTrue(hockey.hasFound)
        assertFalse(hockey.isOn)
        assertNotNull(hockey.stopped("crew"))
    }

    /** Signed out: what somebody without an account finds is nobody's. */
    @Test
    fun nobodysHockey_keepsNothing() {
        val hockey = hockey("")
        hockey.find()
        hockey.turn(on = false)
        hockey.keep(match(), "crew")
        hockey.ended(HockeyScore(5, 1), "closer", "crew")
        assertTrue(shelf.kept.isEmpty(), shelf.kept.keys.toString())
    }

    @Test
    fun aMatchGoesOnForADay_andAtItsOwnTable() {
        hockey().keep(match(), "crew")
        time += 86_399
        assertEquals("sprinter", hockey().stopped("crew")?.kind)
        assertNull(hockey().stopped("another"))
        time += 1
        assertNull(hockey().stopped("crew"))
        time -= 90_000
        assertNull(hockey().stopped("crew"), "nor from a time that has not come")
    }

    @Test
    fun aMatchThisBuildCannotRead_isNoMatch() {
        assertNotNull(HockeyKept.read(HockeyKept("crew", 1000.0, match()).written()))
        shelf["hockey.match.ada"] = "{\"crewId\":\"crew\",\"at\":1000,\"match\":{}}"
        assertNull(hockey().stopped("crew"))
        shelf["hockey.results.ada"] = "{"
        hockey().ended(HockeyScore(5, 1), "closer", "crew")
        assertEquals(1, HockeyResult.read(shelf["hockey.results.ada"]!!)?.size)
    }

    @Test
    fun howEachEnded_isKept_andNotForEver() {
        for (k in 0 until CrewHockey.MOST + 5) {
            time = k.toDouble()
            hockey().ended(HockeyScore(5, k % 5), "closer", "crew")
        }
        val results = HockeyResult.read(shelf["hockey.results.ada"]!!)!!
        assertEquals(CrewHockey.MOST, results.size)
        assertEquals(HockeyResult("crew", "closer", HockeyScore(5, (CrewHockey.MOST + 4) % 5), (CrewHockey.MOST + 4).toDouble()), results.last())
    }

    @Test
    fun theAccountIsDeleted_andNothingIsLeft() {
        val hockey = hockey()
        hockey.find()
        hockey.turn(on = false)
        hockey.keep(match(), "crew")
        hockey.ended(HockeyScore(5, 1), null, "crew")
        assertEquals(4, shelf.kept.size)
        hockey.forget("ada")
        assertTrue(shelf.kept.isEmpty())
        hockey.belongs("ada")
        assertFalse(hockey.hasFound)
        assertTrue(hockey.isOn)
    }
}
