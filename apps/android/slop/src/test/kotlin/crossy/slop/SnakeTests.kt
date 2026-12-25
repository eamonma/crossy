package crossy.slop

import crossy.slop.Snake.Food
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The snake's rules, case for case with apps/web/src/slop/snake/snake.test.ts.
class SnakeTests {
    /** Patterns the builder has settled on: black squares alone. */
    private val patterns = listOf(
        listOf("....#...#", ".........", ".........", "...#.....", "#...#...#", ".....#...", ".........", ".........", "#...#...."),
        listOf("###......", ".........", ".........", ".........", "#.......#", ".........", ".........", ".........", "......###"),
        listOf("....#....", "....#....", "....#....", ".....#...", "#.......#", "...#.....", "....#....", "....#....", "....#...."),
        listOf(
            "...#.....#.....", "...#.....#.....", "...#.....#.....", "...#...#...#...", ".....#.....#...", "###..........##",
            "......#...#....", "....#.....#....", "....#...#......", "##..........###", "...#.....#.....", "...#...#...#...",
            ".....#.....#...", ".....#.....#...", ".....#.....#...",
        ),
    )

    private fun dice(seed: Int) = SlopDice(seed.toUInt())::roll
    private fun snake(vararg cells: Int, way: SnakeWay, walls: Set<Int> = emptySet(), food: List<Food> = emptyList()) =
        Snake.on(size = 5, walls = walls, roll = dice(1)).copy(cells = cells.toList(), way = way, food = food)

    @Test
    fun `the edges wrap round`() {
        val open = snake(12, way = SnakeWay.UP)
        assertEquals(22, open.ahead(2, SnakeWay.UP))
        assertEquals(2, open.ahead(22, SnakeWay.DOWN))
        assertEquals(9, open.ahead(5, SnakeWay.LEFT))
        assertEquals(5, open.ahead(9, SnakeWay.RIGHT))
    }

    @Test
    fun `the snake begins where no first swipe meets a wall soon`() {
        for (mask in patterns) {
            val snake = Snake.on(mask.size, SlopPattern(mask).blocks, roll = dice(1))
            assertFalse(snake.head in snake.walls)
            for (way in SnakeWay.entries) assertTrue(snake.run(snake.head, way) >= 2)
        }
    }

    @Test
    fun `nothing moves until the first swipe`() {
        val still = Snake.on(5, emptySet(), roll = dice(1))
        assertEquals(still, still.step(dice(1)))
    }

    @Test
    fun `a treat makes the snake one longer, and the best is remembered`() {
        val fed = snake(12, 11, 10, way = SnakeWay.RIGHT, food = listOf(Food(13, SnakeTreat.HAM))).step(dice(1))
        val snake = fed.copy(food = listOf(Food(0, SnakeTreat.CAN))).step(dice(1))
        assertEquals(4, snake.cells.size)
        assertEquals(4, snake.best)
        assertEquals(1, snake.eaten)
    }

    @Test
    fun `the snake cannot turn back on itself`() {
        assertNull(snake(12, 11, 10, way = SnakeWay.RIGHT).turned(SnakeWay.LEFT))
    }

    @Test
    fun `a wall is waited at for one step, then costs the length, and the snake goes on`() {
        val stalled = snake(12, 11, 10, 5, way = SnakeWay.RIGHT, walls = setOf(13)).step(dice(1))
        assertTrue(stalled.isStalled)
        assertEquals(4, stalled.cells.size)
        val crashed = stalled.step(dice(1))
        assertEquals(1, crashed.crashes)
        assertEquals(listOf(12), crashed.cells)
        assertNotEquals(12, crashed.step(dice(1)).head)
    }

    @Test
    fun `the snake shrinks to its head when it meets itself, and goes on the same way`() {
        val snake = snake(12, 7, 8, 13, 18, 17, 16, way = SnakeWay.RIGHT).step(dice(1))
        assertEquals(1, snake.crashes)
        assertEquals(listOf(12), snake.cells)
        assertEquals(SnakeWay.RIGHT, snake.way)
    }

    @Test
    fun `a turn made too early is kept until there is room for it`() {
        val once = snake(12, way = SnakeWay.RIGHT, walls = setOf(7)).turned(SnakeWay.UP)!!.step(dice(1))
        assertEquals(13, once.head)
        assertEquals(8, once.step(dice(1)).head)
    }

    @Test
    fun `the snake is never put on a wall, and no treat is either`() {
        for (mask in patterns) {
            val roll = dice(mask.size)
            var snake = Snake.on(mask.size, SlopPattern(mask).blocks, roll = roll)
            repeat(400) {
                snake = (snake.turned(SnakeWay.entries[(roll() * 4).toInt()]) ?: snake).step(roll)
                assertFalse(snake.head in snake.walls)
                assertTrue(snake.food.none { it.cell in snake.walls })
            }
        }
    }
}
