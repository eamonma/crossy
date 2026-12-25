// Snake on the settled pattern, as rules and nothing else (apps/web/src/slop/snake/snake.ts): no screen, no
// clock, and no chance of its own (a roll comes in). The black squares are walls and the edges wrap round. A
// crash costs the length and never the game, since the only thing at stake is where a cursor starts. Nothing
// here knows a letter.

package crossy.slop

public enum class SnakeWay {
    UP, RIGHT, DOWN, LEFT;

    internal val back: SnakeWay get() = entries[(ordinal + 2) % 4]
}

public enum class SnakeTreat { HAM, SHRIMP, CAN }

public data class Snake(
    val size: Int,
    val walls: Set<Int>,
    /** Head first. A square can be in the list twice while the snake uncoils. */
    val cells: List<Int>,
    /** Null until the first swipe. */
    val way: SnakeWay? = null,
    private val turns: List<SnakeWay> = emptyList(),
    /** Squares still to grow by. */
    private val grow: Int = 0,
    val food: List<Food> = emptyList(),
    val best: Int = FIRST_LENGTH,
    /** It stands at a wall. One step's grace to turn, and then it is a crash. */
    val isStalled: Boolean = false,
    val crashes: Int = 0,
    val eaten: Int = 0,
    /** The squares the last crash cost, for showing the loss. */
    val lost: List<Int> = emptyList(),
) {
    public data class Food(val cell: Int, val treat: SnakeTreat)

    val head: Int get() = cells[0]

    public fun ahead(cell: Int, way: SnakeWay): Int {
        val row = cell / size
        val col = cell % size
        return when (way) {
            SnakeWay.UP -> (row + size - 1) % size * size + col
            SnakeWay.DOWN -> (row + 1) % size * size + col
            SnakeWay.LEFT -> row * size + (col + size - 1) % size
            SnakeWay.RIGHT -> row * size + (col + 1) % size
        }
    }

    /** How many squares it can go that way before a wall. */
    internal fun run(cell: Int, way: SnakeWay): Int =
        generateSequence(ahead(cell, way)) { ahead(it, way) }.take(size).takeWhile { it !in walls }.count()

    private fun fed(roll: () -> Double): Snake {
        val food = food.toMutableList()
        val most = if (size > 10) 2 else 1
        while (food.size < most) {
            val taken = cells + food.map { it.cell }
            val open = (0 until size * size).filter { it !in walls && it !in taken }
            if (open.isEmpty()) break
            val cell = open[(roll() * open.size).toInt()]
            food += Food(cell, SnakeTreat.entries[(roll() * 3).toInt()])
        }
        return copy(food = food)
    }

    /** A swipe. Two are remembered, so a quick turn and turn again both count. Null when it was not taken. */
    public fun turned(next: SnakeWay): Snake? {
        // A first swipe into a wall is not a first move.
        if (way == null) return if (ahead(head, next) in walls) null else copy(way = next)
        val last = turns.lastOrNull() ?: way
        if (next == last || (next == last.back && cells.toSet().size > 1) || turns.size >= 2) return null
        return copy(turns = turns + next)
    }

    /** One square on. */
    public fun step(roll: () -> Double): Snake {
        if (way == null) return this
        // A turn into a wall is not taken, so a swipe a little early does no harm.
        val asked = turns.firstOrNull()?.takeIf { ahead(head, it) !in walls }
        val go = asked ?: way
        val next = ahead(head, go)
        if (next in walls) {
            if (!isStalled) return copy(way = go, isStalled = true, lost = emptyList())
            // It costs the length and never the game: it goes on at once, the way with the most room.
            return shrunk(SnakeWay.entries.filter { it != go }.maxBy { run(head, it) - if (it == go.back) 0.5 else 0.0 })
        }
        val body = if (grow > 0) cells else cells.dropLast(1)
        if (next in body.dropLast(1) && next != head) return shrunk(go)
        val meal = food.firstOrNull { it.cell == next }
        val on = copy(
            cells = listOf(next) + body,
            way = go,
            turns = if (asked != null || turns.size > 1) turns.drop(1) else turns,
            grow = maxOf(0, grow - 1) + if (meal == null) 0 else 1,
            best = maxOf(best, cells.size + if (grow > 0) 1 else 0),
            isStalled = false,
            lost = emptyList(),
        )
        return if (meal == null) on else on.copy(food = food - meal, eaten = eaten + 1).fed(roll)
    }

    private fun shrunk(way: SnakeWay): Snake = copy(
        lost = cells.drop(1).filter { it != head }, cells = listOf(head), way = way, grow = FIRST_LENGTH - 1, isStalled = false,
        crashes = crashes + 1, turns = emptyList(),
    )

    public companion object {
        /** How long it is before it has eaten. */
        public const val FIRST_LENGTH: Int = 3

        public fun on(size: Int, walls: Set<Int>, start: Int? = null, roll: () -> Double): Snake {
            val empty = Snake(size, walls, cells = emptyList())
            return empty.copy(cells = List(FIRST_LENGTH) { start ?: empty.fairest() }).fed(roll)
        }

        /** The fairest square to begin on: whichever way is first, the wall is as far off as it can be. */
        private fun Snake.fairest(): Int {
            val middle = (size - 1) / 2.0
            return (0 until size * size).filter { it !in walls }.maxBy { cell ->
                val least = SnakeWay.entries.minOf { run(cell, it) }
                val rows = cell / size - middle
                val cols = cell % size - middle
                minOf(least, 5) * 100 - kotlin.math.sqrt(rows * rows + cols * cols)
            }
        }
    }
}
