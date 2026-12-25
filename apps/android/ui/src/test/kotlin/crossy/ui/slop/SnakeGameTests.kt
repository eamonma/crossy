// The snake as it is played: the time between two squares, and where it leaves the cursor. The rules have
// vectors' worth of tests in :slop.

package crossy.ui.slop

import crossy.slop.SlopPattern
import crossy.slop.SnakeWay
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SnakeGameTests {
    private val felt = ArrayList<SnakeFeel>()
    private val pattern = SlopPattern(List(9) { "........." })
    private val game = SnakeGame(pattern, roll = { 0.0 }, feel = { felt += it })

    @Test
    fun `nothing moves until the first swipe, which is answered at once`() {
        val from = game.snake.head
        game.advance(1f)
        assertEquals(from, game.snake.head)
        game.steer(SnakeWay.RIGHT)
        game.advance(0.001f)
        assertEquals(from + 1, game.snake.head)
        game.advance(0.2f)
        assertEquals(from + 2, game.snake.head)
    }

    @Test
    fun `whoever never played has no square of the snake's`() {
        assertNull(game.freeze())
        game.steer(SnakeWay.UP)
        assertFalse("a game that is over takes no more swipes", game.hasMoved)
    }

    @Test
    fun `the cursor starts where the snake stopped`() {
        game.steer(SnakeWay.DOWN)
        game.advance(0.3f)
        val head = game.snake.head
        assertEquals(head, game.freeze())
        game.advance(1f)
        assertEquals(head, game.snake.head)
    }

    @Test
    fun `it can begin on another square, before the first move only`() {
        assertTrue(game.press(3))
        assertEquals(3, game.snake.head)
        game.steer(SnakeWay.DOWN)
        assertFalse(game.press(40))
        assertEquals(listOf(SnakeFeel.PLACE, SnakeFeel.TURN), felt)
    }
}
