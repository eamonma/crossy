package crossy.ui.floor

import crossy.floor.HockeyScore
import crossy.floor.HockeyStyle
import crossy.store.endgame.Animals
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

/** The twin of iOS FloorHockeyWordsTests. */
class FloorHockeyWordsTests {
    @BeforeEach
    fun words() = EnglishCopy.install()

    @Test
    fun everyAnimalHasAName_andStandsUnderTheWayItPlays() {
        for (kind in Animals.KINDS.keys) assertNotNull(FloorHockeyWords.animal(kind), kind)
        val ways = FloorHockeyWords.players(Animals.KINDS.keys.toList())
        assertEquals(4, ways.size)
        assertEquals(Animals.KINDS.size, ways.flatMap { it.animals }.size)
        for (way in ways) {
            assertEquals(1, way.animals.map { HockeyStyle.of(it.kind) }.toSet().size)
            assertEquals(way.animals.map { it.name }.sorted(), way.animals.map { it.name })
        }
    }

    @Test
    fun aCrewWithTwoAnimals_choosesBetweenThoseAlone_andAKindThisBuildDoesNotKnowIsLeftOut() {
        val ways = FloorHockeyWords.players(listOf("sprinter", "closer", "a title of next year"))
        assertEquals(listOf("Tortoise", "Hare"), ways.flatMap { it.animals }.map { it.name })
    }

    @Test
    fun theScoreIsSaidWhole_alsoWithNoAnimal() {
        assertEquals("You 3, Hare 2", FloorHockeyWords.spoken(FloorSight.Hockey("sprinter", HockeyScore(3, 2))))
        assertEquals("You 0, Far mallet 1", FloorHockeyWords.spoken(FloorSight.Hockey(null, HockeyScore(0, 1))))
    }
}
