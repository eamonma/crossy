package crossy.ui.floor

import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.crystalPose
import crossy.floor.hand
import crossy.floor.letGoHand
import crossy.floor.pressHand
import crossy.floor.putBack
import crossy.floor.dim
import crossy.floor.raiseTable
import crossy.floor.setMonths
import crossy.floor.showMonth
import crossy.floor.stand
import crossy.floor.takeUp
import crossy.floor.turnBack
import crossy.floor.turnHand
import crossy.floor.turnOver
import crossy.longplayer.Numbers
import crossy.ui.GridGround
import kotlin.math.abs
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** One frame as the numbers the graphics chip is sent: what is there, how many of each, and where. */
class FloorNumbersTests {
    private val frame = FloorFrame(V2(411f, 914f), top = 116f, left = 12f, bottom = 136f, right = 12f)
    private val look = FloorLook(GridGround.STUDIO)

    private fun world(count: Int, change: FloorWorld.() -> Unit = {}): Pair<FloorWorld, FloorLaid> {
        val laid = FloorFixture.laid(count)
        val world = FloorWorld(laid.plan, laid.puzzles.map { it?.tone(look.people) }, laid.inHand)
        world.frame = frame
        world.stand(laid.standing())
        world.change()
        repeat(1200) { world.step(1f / 120) }
        return world to laid
    }
    private fun numbers(world: FloorWorld, laid: FloorLaid, kinds: List<String> = laid.standing().map { it.kind }) = FloorNumbers().apply {
        fill(world, look, laid.puzzles, FloorFixture.chairs, kinds.withIndex().associate { it.value to it.index })
    }

    @Test
    fun `at rest there is a slab and its shade for every puzzle, the table, its chairs and a bell`() {
        val (world, laid) = world(25)
        val now = numbers(world, laid)
        assertEquals(25, now.slabs.count)
        assertEquals(28, now.shades.count, "and the table's and the bell's two")
        assertEquals(1 + 4 + 3, now.solids.count, "the bell's foot, its dome and its button")
        assertEquals(4, now.chairs)
        assertEquals(0, now.held.count)
        assertEquals(laid.standing().size, now.figures.count + now.inFront.count)
    }

    @Test
    fun `a puzzle in the hand is in the crystal, and not in its place`() {
        val (world, laid) = world(25) { takeUp(6) }
        val now = numbers(world, laid)
        assertEquals(24, now.slabs.count)
        assertEquals(1, now.held.count)
    }

    /** As it leaves the floor and as it is set down it is there twice, one over the other: on the floor, and in the glass,
     *  which has little of it yet. So nothing is seen of the crystal taking it or handing it back. */
    @Test
    fun `a puzzle just off the floor is on it still, at its own size and place`() {
        // The crystal stands on it, as it does when it hands one back.
        val (world, laid) = world(25) { takeUp(6) }
        world.putBack()
        repeat(1200) { world.step(1f / 120) }
        val before = numbers(world, laid).slabs.row(6)
        world.takeUp(6)
        while (world.held == null) world.step(1f / 120)
        val now = numbers(world, laid)
        assertEquals(25, now.slabs.count)
        assertEquals(1, now.held.count)
        val row = now.slabs.row(6)
        fun seen(row: FloatArray) = world.camera.see(V3(row[0], row[1], row[2]), world.frame)
        assertEquals(0f, (seen(before).at - seen(row).at).long, 6f, "its place, in points of the screen")
        assertEquals(1f, seen(row).scale * row[12] / (seen(before).scale * before[12]), 0.04f, "and as large there")
        assertEquals(1f, row[23], "all of it")
        assertTrue(now.page[PAGE_HOLDS] < 0.3f, "and little in the glass yet")
        repeat(240) { world.step(1f / 120) }
        val up = numbers(world, laid)
        assertEquals(24, up.slabs.count)
        assertEquals(1f, up.page[PAGE_HOLDS])
        assertEquals(1f, up.page[PAGE_HOLDS + 10], "as large as it is in the hand")
    }

    /** Turned over it is a back, lit as it is turned, and until that is baked the clay alone. */
    @Test
    fun `a puzzle in the hand turned over has its back lit`() {
        val (world, laid) = world(25) { takeUp(6) }
        fun now(back: Int?) = FloorNumbers().apply { fill(world, look, laid.puzzles, FloorFixture.chairs, emptyMap(), back = back) }
        assertTrue(!now(back = 3).isOver, "not yet")
        world.turnOver()
        repeat(600) { world.step(1f / 120) }
        val over = now(back = 3)
        assertTrue(over.isUp && over.isOver)
        assertEquals(3, over.back)
        assertEquals(1f, over.backLight[35], "all of it is there")
        assertEquals(0f, now(back = null).backLight[35], "the clay alone")
        assertEquals(1f, over.backLight[14], 1e-3f, "and it faces the reader")
    }

    /** It is seen through until it is gone. With less motion nothing else happens to it. */
    @Test
    fun `turned back, a puzzle fades as it sinks, and with less motion where it lies`() {
        val (world, laid) = world(8)
        fun gone(calm: Boolean): Pair<FloatArray, Boolean> {
            world.isCalm = calm
            world.turnBack(8)
            repeat(600) { world.step(1f / 120) }
            world.turnBack(7)
            var frames = 0
            while (world.here[7] > 0.5f && frames++ < 600) world.step(1f / 120)
            return numbers(world, laid).let { it.slabs.row(7) to it.fades }
        }
        val (calm, fades) = gone(calm = true)
        assertTrue(fades && calm[23] in 0.1f..0.9f && calm[2] < 0.05f && calm[12] == 1f, calm.toList().toString())
        val (sinks, fades2) = gone(calm = false)
        assertTrue(fades2 && sinks[23] in 0.1f..0.9f && sinks[2] < -0.1f && sinks[12] in 0.9f..0.96f, sinks.toList().toString())
    }

    /** One that is kept for somebody who has not come is whole, in that person's own colour, and the shader is told that
     *  it is of glass. */
    @Test
    fun `a chair kept for somebody is a chair of glass`() {
        val (world, laid) = world(10)
        fun chair(isAsked: Boolean) = FloorNumbers().apply {
            fill(world, look, laid.puzzles, listOf(FloorChair(3, 1f, isAsked)), emptyMap())
        }.solids.row(1)
        val kept = chair(isAsked = true)
        val taken = chair(isAsked = false)
        assertEquals(4f, kept[11])
        assertEquals(0f, taken[11])
        kept[11] = 0f
        assertEquals(taken.toList(), kept.toList(), "the same chair, whole")
    }

    /** Close up there are puzzles where it would stand. */
    @Test
    fun `close up there is no bell`() {
        val (world, laid) = world(25) { look(200f, V2.ZERO, frame.size / 2f) }
        val now = numbers(world, laid)
        assertEquals(1 + 4, now.solids.count)
        assertEquals(4, now.chairs)
    }

    @Test
    fun `an animal with no picture yet is not drawn`() {
        val (world, laid) = world(25)
        assertEquals(1, numbers(world, laid, kinds = laid.standing().take(1).map { it.kind }).let { it.figures.count + it.inFront.count })
    }

    /** A slab says which squares are its own among everybody's, by the order they are given in. */
    @Test
    fun `each slab reads its own squares`() {
        val (world, laid) = world(10)
        val now = numbers(world, laid)
        var first = 0
        for ((i, puzzle) in laid.puzzles.withIndex()) {
            val row = now.slabs.row(i)
            assertEquals(i.toFloat(), row[10], "its layer")
            assertEquals(first.toFloat(), row[20])
            assertEquals(puzzle!!.stone.cols.toFloat(), row[21])
            assertEquals(puzzle.order.size.toFloat(), row[15])
            first += puzzle.squares.size
        }
    }

    /** What of the light each slab has goes to the chip with that, and none of it is a colour. An animal has as much as the
     *  puzzle it stands on. */
    @Test
    fun `while a month is lit the others are let down, and at rest every slab is as it was`() {
        val (world, laid) = world(40)
        fun row(i: Int) = numbers(world, laid).slabs.row(i)
        val before = row(20)
        assertEquals(listOf(1f, 0f, 0f, 0f), before.toList().drop(24))
        world.setMonths(List(40) { it / 10 })
        assertEquals(before.toList(), row(20).toList(), "at rest nothing says so")
        fun tint() = numbers(world, laid).let { now -> (0 until now.figures.count).map { now.figures.row(it) } }.associate { it[3] to it[12] }
        val still = tint()
        world.showMonth(2)
        repeat(240) { world.step(1f / 120) }
        val lit = row(20)
        val down = row(5)
        assertTrue(lit[24] * (1 - world.dim) in 0.99f..1.01f && lit[25] > 0.1f, lit.toList().toString())
        assertEquals(1f, lit[11], "and all of its own colour")
        assertTrue(down[24] * (1 - world.dim) < 0.3f && down[25] == 0f, down.toList().toString())
        assertEquals(before[11], down[11])
        for ((layer, light) in tint()) {
            val kind = laid.standing()[layer.toInt()]
            val share = light / still.getValue(layer)
            assertTrue(if (kind.slab / 10 == 2) share > 0.95f else share < 0.6f, "${kind.kind}: $share")
        }
    }

    /** A chip has room for so many puzzles' colours, and some have it for no more than 256. */
    @Test
    fun `where there are more than the chip has room for, the first solved are white`() {
        val (world, laid) = world(25)
        val now = FloorNumbers().apply { fill(world, look, laid.puzzles, FloorFixture.chairs, emptyMap(), layers = 20) }
        assertEquals(List(5) { -1f } + List(20) { it.toFloat() }, List(25) { now.slabs.row(it)[10] })
    }

    /** The chairs are seen round the crystal, so they stand clear of the table as it is now. */
    @Test
    fun `the chairs go out with the table as it comes up`() {
        val (world, laid) = world(200)
        val small = numbers(world, laid).solids.row(1)
        world.raiseTable(true)
        repeat(600) { world.step(1f / 120) }
        val large = numbers(world, laid).solids.row(1)
        assertTrue(V2(large[0], large[1]).long > V2(small[0], small[1]).long * 1.03f)
        assertEquals(1.12f, V2(large[0], large[1]).long * 1f / world.table.radius, 0.01f)
    }

    @Test
    fun `nothing is asked of the chip that is not a number`() {
        for (count in FloorFixture.COUNTS) {
            val (world, laid) = world(count)
            val now = numbers(world, laid)
            for (part in listOf(now.shades, now.slabs, now.solids, now.thrown, now.figures, now.inFront)) {
                for (i in 0 until part.count) assertTrue(part.row(i).all { it.isFinite() }, "$count")
            }
            assertTrue(now.page.all { it.isFinite() && abs(it) < 1e6f })
        }
    }

    @Test
    fun `the view the board in the crystal is drawn by is square on to it`() {
        val m = FloorNumbers.BOARD_VIEW
        fun at(p: V3) = V3(
            m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13], m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
        ) / (m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15])
        assertTrue(at(V3(0.5f, 0.5f, 0f)).x in 0.9f..1.1f)
        assertEquals(0f, at(V3.ZERO).y, 1e-6f)
        assertTrue(at(V3(0f, 0f, 0.1f)).z < at(V3.ZERO).z, "what is nearer has less depth")
        for (z in listOf(-0.1f, 0f, 0.2f)) assertTrue(at(V3(0f, 0f, z)).z in -1f..1f)
    }

    /** The corners of its back go out over the crystal's rim. However far a hand turns it they stay on the smallest screen,
     *  over the bell and over the card with its way in. */
    @Test
    fun `the back of a puzzle stays on the screen, clear of the card and the bell`() {
        val frames = listOf(
            frame, FloorFrame(V2(440f, 956f), top = 116f, left = 12f, bottom = 162f, right = 12f, strip = 138f),
            FloorFrame(V2(320f, 568f), top = 96f, left = 12f, bottom = 138f, right = 12f, strip = 138f),
            FloorFrame(V2(360f, 640f), top = 96f, left = 12f, bottom = 162f, right = 12f, strip = 138f),
        )
        for (of in frames) {
            val (world, _) = world(25) {
                this.frame = of
                takeUp(6)
            }
            world.turnOver()
            repeat(600) { world.step(1f / 120) }
            // Any further round and it is on its way to its front.
            val reach = V2(1f, Numbers.hand.tips)
            for (x in listOf(-1f, 0f, 1f)) for (y in listOf(-1f, 0f, 1f)) {
                world.pressHand(world.hand.middle)
                // Its skin goes with the finger (FloorHeld).
                world.turnHand(V2(reach.x * x * 0.92f, reach.y * y * 1.5f) * world.hand.radius)
                val pose = world.crystalPose
                val half = FloorNumbers.backHalf(world)
                for (i in listOf(-1, 1)) for (j in listOf(-1, 1)) {
                    val at = world.camera.see(pose.at + pose.turn.act(V3(i * half.wide.toFloat(), j * half.tall.toFloat(), 0f)) * pose.size, of).at
                    val what = "$at on ${of.size}, turned ${world.held!!.turn}"
                    assertTrue(at.x > 0 && at.x < of.size.x && at.y > 24, what)
                    // The card has a title, two lines and the way in, 18 points over what is the phone's own.
                    assertTrue(at.y < of.size.y - (of.bottom - of.strip) - 18 - 152, what)
                }
                world.letGoHand(V2.ZERO, wasTap = false)
                repeat(600) { world.step(1f / 120) }
            }
        }
    }

    private companion object {
        /** Where the page says how much of a puzzle is in the crystal: after a matrix and fifteen rows. */
        const val PAGE_HOLDS = 16 + 15 * 4
    }
}
