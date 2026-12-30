package crossy.floor

import org.junit.jupiter.api.Assertions.assertTrue

/** Small floors to test on. */
internal object Floors {
    /** The table's own squares, one stone right of them, one left, one toward the reader and a far one past that. */
    val few = FloorPlan(
        listOf(
            FloorStone(1, x = 12, y = -7, cols = 15, rows = 15),
            FloorStone(2, x = -27, y = -7, cols = 15, rows = 15),
            FloorStone(3, x = -7, y = 12, cols = 15, rows = 15),
            FloorStone(4, x = -2, y = 28, cols = 5, rows = 5),
        ),
    )
    val inHand = FloorInHand(tips = 0.5f, half = 0.62225f)
    val phone = FloorFrame(V2(440f, 956f), top = 116f, left = 12f, bottom = 60f, right = 12f)

    /** So many dailies in rows, as wide as they are high, with the table's own place in the middle. */
    fun crew(count: Int): FloorPlan {
        val places = (1..200).flatMap { r -> (-r..r).flatMap { x -> listOf(x to -r, x to r) } + (-r + 1 until r).flatMap { y -> listOf(-r to y, r to y) } }
        return FloorPlan(places.take(count).mapIndexed { i, (x, y) -> FloorStone(i + 1, x * 19 - 7, y * 19 - 7, 15, 15) })
    }

    /** So many round the table, the nearest first, as iOS Floors.crew has them. */
    fun round(count: Int): FloorPlan {
        val places = (-9..9).flatMap { y -> (-9..9).map { x -> x to y } }.filter { it != 0 to 0 }.sortedBy { (x, y) -> x * x + y * y }
        return FloorPlan(places.take(count).mapIndexed { i, (x, y) -> FloorStone(i + 1, x * 18 - 7, y * 18 - 7, 15, 15) })
    }

    fun world(plan: FloorPlan = few, animals: List<FloorWorld.Standing> = emptyList()) = FloorWorld(plan, emptyList(), inHand).apply {
        frame = phone
        stand(animals)
    }
}

/** Runs it for so many seconds at 120 frames a second, and says what was felt. */
internal fun FloorWorld.run(seconds: Float): List<FloorTold> = buildList {
    repeat((seconds * 120).toInt()) {
        step(1f / 120)
        addAll(takeTold())
    }
}

/** Where on the screen the rim is, this far round. */
internal fun FloorWorld.rim(angle: Float): V2 =
    onScreen(V2(kotlin.math.cos(angle), kotlin.math.sin(angle)) * (table.radius * 0.8f), high = table.top)

/** Runs it until nothing moves, or for [most] seconds. */
internal fun FloorWorld.runOut(most: Float = 20f): Boolean {
    repeat((most * 120).toInt()) { if (!step(1f / 120)) return true }
    return false
}

/** Presses the crystal and draws it to a point of the floor over so many seconds. */
internal fun FloorWorld.drawTo(end: V2, over: Float): List<FloorTold> {
    val from = crystal.at
    assertTrue(takesCrystal(onScreen(from)))
    press()
    val n = (over * 120).toInt()
    return buildList {
        for (i in 1..n) {
            drag(from + (end - from) * (i.toFloat() / n))
            step(1f / 120)
            addAll(takeTold())
        }
    }
}

internal fun assertNear(want: Float, got: Float, by: Float, why: String = "") =
    assertTrue(kotlin.math.abs(want - got) <= by, "$why wanted $want within $by, got $got")
