package crossy.ui.floor

import android.graphics.Bitmap
import androidx.test.platform.app.InstrumentationRegistry
import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.V3
import crossy.floor.stand
import crossy.ui.GridGround
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/** A made-up floor with something to draw it with and nothing on the screen. The twin of what iOS FloorRendererTests
 *  sets up for each. */
internal class FloorBench(val count: Int, val isDark: Boolean, animals: Boolean = true, private val shop: FloorShop = shop()) {
    val look = FloorLook(if (isDark) GridGround.OBSERVATORY else GridGround.STUDIO)
    val laid = FloorFixture.laid(count)
    private val kinds = laid.standing().map { it.kind }.withIndex().associate { it.value to it.index }.takeIf { animals }.orEmpty()
    private var renderer: FloorRenderer? = null
    private var hasWords = false

    fun world(change: FloorWorld.() -> Unit = {}): FloorWorld = FloorWorld(laid.plan, laid.puzzles.map { it?.tone(look.people) }).apply {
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
    fun press(words: FloorPressed) = on {
        renderer().press(FloorPicture.words(words, look))
        hasWords = true
    }

    fun draw(world: FloorWorld, scale: Float = 2f, chairs: List<FloorChair> = FloorFixture.chairs): Bitmap {
        val numbers = FloorNumbers().apply { fill(world, look, laid.puzzles, chairs, kinds, hasWords) }
        val wide = (world.frame.size.x * scale).roundToInt()
        val high = (world.frame.size.y * scale).roundToInt()
        val read = on { renderer().draw(numbers, wide, high, onScreen = false).read() }
        return FloorGlimpse.bitmap(read, wide, high)
    }
    fun close() = on { renderer?.close() }

    private fun <T> on(body: () -> T): T {
        val out = CompletableFuture<T>()
        shop.run { runCatching(body).fold(out::complete, out::completeExceptionally) }
        return out.get(120, TimeUnit.SECONDS)
    }

    companion object {
        val context get() = InstrumentationRegistry.getInstrumentation().targetContext
        val FRAME = FloorFrame(V2(411f, 914f), top = 116f, left = 12f, bottom = 136f, right = 12f)

        /** With everything made, the finish too. */
        fun shop(sources: Map<String, FloorShaders.Source> = FloorKit.SOURCES): FloorShop = state(sources).also { (shop, state) ->
            check(state == FloorShop.State.WHOLE) { shop.steps.steps.filter { it.error != null }.joinToString("\n") }
        }.first

        fun state(sources: Map<String, FloorShaders.Source>): Pair<FloorShop, FloorShop.State> {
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
