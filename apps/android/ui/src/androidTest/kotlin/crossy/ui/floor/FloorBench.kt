package crossy.ui.floor

import android.graphics.Bitmap
import android.opengl.GLES30
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.stand
import crossy.ui.GridGround
import crossy.ui.copy.CopyRuntime
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/** A made-up floor with something to draw it with and nothing on the screen. The twin of what iOS FloorRendererTests
 *  sets up for each. */
internal class FloorBench(
    val count: Int, val isDark: Boolean, animals: Boolean = true, private val shop: FloorShop = shop(), val laid: FloorLaid = FloorFixture.laid(count),
) {
    val look = FloorLook(if (isDark) GridGround.OBSERVATORY else GridGround.STUDIO)
    private val kinds = laid.standing().map { it.kind }.withIndex().associate { it.value to it.index }.takeIf { animals }.orEmpty()
    private var renderer: FloorRenderer? = null
    private var back: Int? = null

    fun world(change: FloorWorld.() -> Unit = {}): FloorWorld = FloorWorld(laid.plan, laid.puzzles.map { it?.tone(look.people) }, laid.inHand).apply {
        frame = FRAME
        isDark = this@FloorBench.isDark
        if (kinds.isNotEmpty()) stand(laid.standing())
        runOut()
        change()
    }

    private fun renderer() = renderer ?: FloorRenderer(shop).also { made ->
        renderer = made
        made.lay(laid.puzzles)
        for ((kind, layer) in kinds) made.add(layer, FloorPicture.porcelain(context, kind)!!)
    }

    /** Baked and sent, for whatever puzzle is in the hand from now on. */
    fun back(back: FloorBack) {
        val baked = bakeWhole(back)
        val id = (this.back ?: 0) + 1
        on { renderer().keep(id, baked) }
        this.back = id
    }

    /** The back alone, as the crystal is given it to look at. */
    fun seen(turn: Float, tip: Float, size: V2): Bitmap {
        val light = FloatArray(FloorBackLight.NUMBERS).also { FloorBackLight.fill(it, FloorFixture.held(turn, tip), isDark, size, there = 1f) }
        return FloorGlimpse.bitmap(on { renderer().readBack(back, light) }, FloorBacks.SIDE, FloorBacks.SIDE)
    }

    fun draw(world: FloorWorld, scale: Float = 2f, chairs: List<FloorChair> = FloorFixture.chairs, isHeld: Boolean = true): Bitmap {
        val numbers = FloorNumbers().apply { fill(world, look, laid.puzzles, chairs, kinds, back = this@FloorBench.back) }
        if (!isHeld) numbers.emptyHand()
        val wide = (world.frame.size.x * scale).roundToInt()
        val high = (world.frame.size.y * scale).roundToInt()
        val read = on { renderer().draw(numbers, wide, high, onScreen = false).read() }
        return FloorGlimpse.bitmap(read, wide, high)
    }

    /** One frame of a phone's screen, and nanoseconds until the chip was done with it. */
    fun time(numbers: FloorNumbers, world: FloorWorld, scale: Float): Long {
        val wide = (world.frame.size.x * scale).roundToInt()
        val high = (world.frame.size.y * scale).roundToInt()
        return on {
            val began = System.nanoTime()
            renderer().draw(numbers, wide, high, onScreen = false)
            GLES30.glFinish()
            System.nanoTime() - began
        }
    }
    fun fill(numbers: FloorNumbers, world: FloorWorld) = numbers.fill(world, look, laid.puzzles, FloorFixture.chairs, kinds)
    fun close() = on { renderer?.close() }

    private fun <T> on(body: () -> T): T {
        val out = CompletableFuture<T>()
        shop.run { runCatching(body).fold(out::complete, out::completeExceptionally) }
        return out.get(120, TimeUnit.SECONDS)
    }

    companion object {
        init {
            CopyRuntime.install(InstrumentationRegistry.getInstrumentation().targetContext)
        }
        val context get() = InstrumentationRegistry.getInstrumentation().targetContext
        val FRAME = FloorFrame(V2(411f, 914f), top = 116f, left = 12f, bottom = 136f, right = 12f)

        /** With everything made, the finish too. */
        fun shop(sources: Map<String, FloorShaders.Source>? = null): FloorShop = state(sources).also { (shop, state) ->
            check(state == FloorShop.State.WHOLE) { shop.steps.steps.filter { it.error != null }.joinToString("\n") }
        }.first

        fun state(sources: Map<String, FloorShaders.Source>?): Pair<FloorShop, FloorShop.State> {
            val made = CompletableFuture<FloorShop.State>()
            lateinit var shop: FloorShop
            InstrumentationRegistry.getInstrumentation().runOnMainSync {
                shop = FloorShop.take(sources)
                shop.watch { if (it == FloorShop.State.WHOLE || it == FloorShop.State.FAILED) made.complete(it) }
            }
            return shop to made.get(120, TimeUnit.SECONDS)
        }
    }
}

/** Until nothing moves, or for twenty seconds. */
internal fun FloorWorld.runOut() {
    repeat(2400) { if (!step(1f / 120)) return }
}
internal fun FloorWorld.run(seconds: Float) = repeat((seconds * 120).toInt()) { step(1f / 120) }

/** Red, green and blue at a point of the screen. */
internal fun Bitmap.at(p: V2, scale: Float = 2f): V3 = getColor((p.x * scale).toInt(), (p.y * scale).toInt()).let { V3(it.red(), it.green(), it.blue()) }
internal val V3.light: Float get() = dot(V3(0.3f, 0.5f, 0.2f))
internal val V3.least: Float get() = minOf(x, y, z)
internal val V3.most: Float get() = maxOf(x, y, z)
