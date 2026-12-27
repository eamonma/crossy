// A still picture of a crew's floor, for the crew's page: the last puzzle they solved with the crystal on it, and the
// table beside. It is drawn once for what is there, by the floor's own renderer. The twin of iOS FloorGlimpse.

package crossy.ui.floor

import android.content.Context
import android.graphics.Bitmap
import crossy.floor.FloorCamera
import crossy.floor.FloorFrame
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.stand
import java.nio.ByteBuffer
import kotlin.coroutines.resume
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

internal object FloorGlimpse {
    /** Milliseconds a phone has for it. The page is whole without it. */
    private const val PATIENCE = 12_000L

    /** [size] in the phone's points, [scale] pixels to a point. Null where the phone cannot draw it. Main thread. */
    suspend fun draw(context: Context, laid: FloorLaid, chairs: List<FloorChair>, look: FloorLook, size: V2, scale: Float): Bitmap? {
        val shop = FloorShop.take()
        try {
            return withTimeoutOrNull(PATIENCE) {
                // It is drawn once, so with everything.
                if (!shop.isWhole()) return@withTimeoutOrNull null
                val kinds = laid.standing().map { it.kind }.withIndex().associate { it.value to it.index }
                val (numbers, animals) = withContext(Dispatchers.Default) {
                    FloorNumbers().apply { fill(posed(laid, look, size), look, laid.puzzles, chairs, kinds, hasWords = false) } to
                        kinds.mapNotNull { (kind, layer) -> FloorPicture.porcelain(context, kind)?.let { layer to it } }
                }
                val wide = (size.x * scale).roundToInt()
                val high = (size.y * scale).roundToInt()
                val read = suspendCancellableCoroutine<ByteBuffer?> { done ->
                    shop.run(failed = { done.resume(null) }) {
                        val renderer = FloorRenderer(shop)
                        val read = try {
                            renderer.lay(laid.puzzles)
                            for ((layer, picture) in animals) renderer.add(layer, picture)
                            renderer.draw(numbers, wide, high, onScreen = false).read()
                        } finally {
                            renderer.close()
                        }
                        done.resume(read)
                    }
                } ?: return@withTimeoutOrNull null
                withContext(Dispatchers.Default) { bitmap(read, wide, high) }
            }
        } finally {
            shop.leave()
        }
    }

    private suspend fun FloorShop.isWhole(): Boolean = suspendCancellableCoroutine<Boolean> { done ->
        lateinit var told: (FloorShop.State) -> Unit
        told = { state ->
            if (state == FloorShop.State.WHOLE || state == FloorShop.State.FAILED) {
                unwatch(told)
                if (done.isActive) done.resume(state == FloorShop.State.WHOLE)
            }
        }
        done.invokeOnCancellation { unwatch(told) }
        watch(told)
    }

    fun posed(laid: FloorLaid, look: FloorLook, size: V2): FloorWorld {
        val world = FloorWorld(laid.plan, laid.puzzles.map { it?.tone(look.people) })
        world.isDark = look.isDark
        world.isCalm = true
        world.stand(laid.standing())
        world.paint(laid.puzzles.map { it != null })
        world.frame = FloorFrame(size)
        // Close enough to make out, whatever the size of the floor.
        val newest = laid.plan.slabs.lastOrNull()?.middle ?: V2.ZERO
        val far = newest.long
        world.camera = FloorCamera(newest - newest / max(far, 0.01f) * min(far * 0.38f, 0.55f), size.y / 2.6f)
        if (laid.plan.slabs.isNotEmpty()) world.send(laid.plan.slabs.lastIndex)
        repeat(1200) { if (!world.step(1f / 60)) return world }
        return world
    }

    /** What was read, which starts at the bottom, the right way up. */
    fun bitmap(read: ByteBuffer, wide: Int, high: Int): Bitmap {
        val upright = bytes(wide * high * 4)
        val row = ByteArray(wide * 4)
        for (y in high - 1 downTo 0) {
            read.position(y * wide * 4)
            read.get(row)
            upright.put(row)
        }
        upright.rewind()
        return Bitmap.createBitmap(wide, high, Bitmap.Config.ARGB_8888).apply {
            copyPixelsFromBuffer(upright)
            setHasAlpha(false)
        }
    }
}
