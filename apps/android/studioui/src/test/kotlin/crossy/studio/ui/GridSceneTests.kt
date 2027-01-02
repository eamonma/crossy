package crossy.studio.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.math.abs
import kotlin.random.Random

/** The moving grid. A letter that changes its mind halfway does not jump, and everything ends where the puzzle has it. */
class GridSceneTests {
    private fun GridScene.rest() {
        repeat(240) { step(16f) }
        assertTrue(isStill)
    }

    @Test
    fun aLetterComesInAndComesToRest() {
        val scene = GridScene(9)
        scene.write(4, "A", isOwn = true)
        assertFalse(scene.isStill)
        scene.step(16f)
        assertTrue(scene.ink[4] > 0 && scene.ink[4] < 1)
        scene.rest()
        assertEquals(1f to 0f, scene.ink[4] to scene.fresh[4])
    }

    @Test
    fun aLetterTakenOutHalfwayFadesFromWhereItWas() {
        val scene = GridScene(9)
        scene.write(4, "A", isOwn = false)
        scene.step(40f)
        val was = scene.ink[4]
        scene.write(4, "", isOwn = false)
        scene.step(1f)
        assertEquals("A", scene.letter[4])
        assertTrue(abs(scene.ink[4] - was) < 0.05f)
        scene.rest()
        assertEquals("", scene.letter[4])
    }

    @Test
    fun aSuggestedBlackSquareIsLoose_andGrowsIntoItsSquareWhenItIsTheMakers() {
        val scene = GridScene(9)
        scene.blacken(4, isOn = true, isLoose = true)
        scene.rest()
        assertEquals(GridScene.LOOSE, scene.side(4), 0.001f)
        scene.blacken(4, isOn = true, isLoose = false)
        scene.step(16f)
        assertTrue(scene.side(4) > GridScene.LOOSE && scene.side(4) < 1, "it goes from where it was")
        scene.rest()
        assertEquals(1f, scene.side(4))
    }

    @Test
    fun aLooseBlackSquareLeavesAsItWas() {
        val scene = GridScene(9)
        scene.blacken(4, isOn = true, isLoose = true)
        scene.settle()
        scene.blacken(4, isOn = false, isLoose = false)
        scene.step(16f)
        assertEquals(1f, scene.loose[4])
        scene.rest()
        assertEquals(0f, scene.side(4))
    }

    @Test
    fun aLaterWriteWaitsItsTurn_andTheLastWordWins() {
        val scene = GridScene(9)
        scene.write(2, "B", isOwn = false, delay = 100f)
        assertEquals("B" to 0f, scene.wanted(2) to scene.ink[2])
        scene.step(50f)
        assertEquals("", scene.letter[2])
        scene.write(2, "C", isOwn = false)
        scene.step(60f)
        assertEquals("C", scene.letter[2])
        scene.rest()
        assertEquals("C", scene.letter[2])
    }

    /** Whatever was said, and however it was interrupted, the grid ends as it was last told. */
    @Test
    fun whereverItIsInterruptedItEndsAsItWasTold() {
        for (seed in 1..60) {
            val chance = Random(seed)
            val scene = GridScene(6)
            val letters = Array(6) { "" }
            val own = BooleanArray(6) { true }
            val black = BooleanArray(6)
            val loose = BooleanArray(6)
            repeat(40) {
                val square = chance.nextInt(6)
                val delay = if (chance.nextBoolean()) 0f else chance.nextInt(0, 300).toFloat()
                when (chance.nextInt(4)) {
                    0, 1 -> {
                        letters[square] = listOf("", "A", "B").random(chance)
                        own[square] = chance.nextBoolean()
                        scene.write(square, letters[square], own[square], delay)
                    }
                    2 -> if (letters[square].isNotEmpty()) {
                        own[square] = chance.nextBoolean()
                        scene.keep(square, own[square], delay)
                    }
                    else -> {
                        black[square] = chance.nextBoolean()
                        loose[square] = chance.nextBoolean()
                        scene.blacken(square, black[square], loose[square], delay)
                    }
                }
                if (chance.nextInt(5) == 0) scene.whisper(listOf(0, 1, 2), "APE", 0.3f)
                repeat(chance.nextInt(0, 6)) { scene.step(chance.nextInt(1, 40).toFloat()) }
            }
            if (chance.nextBoolean()) scene.settle() else scene.rest()
            for (square in 0 until 6) {
                val at = "seed $seed, square $square"
                assertEquals(letters[square], scene.letter[square], at)
                if (letters[square].isNotEmpty()) assertEquals(1f to if (own[square]) 1f else 0f, scene.ink[square] to scene.own[square], at)
                assertEquals(if (!black[square]) 0f else if (loose[square]) GridScene.LOOSE else 1f, scene.side(square), 0.001f, at)
            }
        }
    }
}
