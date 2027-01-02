package crossy.studio.ui

import crossy.studio.desk.DeskStory
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** What a search did, played into the grid: every step once and in order, with the time at the end for the letters that lasted. */
class FillPlayTests {
    /** On a 3 by 3: CAT goes in across the top, APE can't go down from it, CAT comes out, and COT goes in to stay. */
    private val story = DeskStory(
        steps = listOf(0, 0, 3, 0, 67, 1, 65, 2, 84, 0) + listOf(1, 1, 0, 3, 65, 80, 69, 0, 0, 3, 0, 0, 1, 0, 2, 0, 0) +
            listOf(0, 0, 3, 0, 67, 1, 79, 2, 84, 0),
        next = 4, entries = listOf(listOf(0, 1, 2), listOf(1, 4, 7)), settled = listOf(3, 3, 3, -1, -1, -1, -1, -1, -1),
    )
    private fun play(own: Set<Int> = emptySet()) = FillPlay(cols = 3, own).apply { tell(story) }

    @Test
    fun theStoryIsReadFromItsNumbers() {
        val steps = play().steps
        assertEquals(4, steps.size)
        assertEquals(listOf(0 to "C", 1 to "A", 2 to "T"), steps[0].changes)
        assertEquals("APE", steps[1].failed)
        assertEquals(listOf("", "", ""), steps[2].changes.map { it.second })
    }

    @Test
    fun theTimeAtTheEndGoesToTheLettersThatLasted() {
        val at = play().schedule(1_000f)
        assertEquals(at.sorted(), at)
        assertEquals(1_000f, at.last(), 0.01f)
        assertTrue(at[2] < at[3] - at[2], "three steps that did not last take less than the one that did")
    }

    @Test
    fun everyStepIsPlayedOnce_andTheLastLettersStay() {
        val (play, scene) = play() to GridScene(9)
        play.finish()
        var ticks = 0
        while (!play.isDone && ticks++ < 400) {
            play.step(16f, scene)
            scene.step(16f)
        }
        assertTrue(play.isDone)
        repeat(240) { scene.step(16f) }
        assertEquals(listOf("C", "O", "T", ""), scene.letter.take(4))
        assertEquals(0f, scene.own[0])
    }

    @Test
    fun aRunningSearchIsFollowedToWhereItIs_andIsNotOver() {
        val (play, scene) = play() to GridScene(9)
        repeat(400) { play.step(16f, scene) }
        assertEquals(4 to false, play.at to play.isDone)
    }

    /** With less motion they are there at once, and the maker's letters are never autofill's to draw. */
    @Test
    fun withLessMotionItGoesStraightToTheEnd() {
        val (play, scene) = play(own = setOf(0)) to GridScene(9)
        scene.write(0, "C", isOwn = true)
        play.jump(scene)
        assertTrue(play.isDone)
        scene.settle()
        assertEquals(listOf("C", "O", "T"), scene.letter.take(3))
        assertEquals(1f to 0f, scene.own[0] to scene.own[1])
    }

    /** A search that was told of before this grid was on screen goes on from there. */
    @Test
    fun whatWasPlayedBeforeIsPassedOver() {
        val (play, scene) = play() to GridScene(9)
        play.passOver()
        play.finish()
        play.step(16f, scene)
        assertTrue(play.isDone && scene.isStill)
        assertFalse(scene.letter.any { it.isNotEmpty() })
    }
}
