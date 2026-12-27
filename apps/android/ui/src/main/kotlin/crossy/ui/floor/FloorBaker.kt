// When the back of a puzzle is baked (:longplayer), and which are kept. It is baked away from the main thread as the
// puzzle leaves the floor, one at a time, and after it only the last that was asked for, since only one puzzle is in the
// hand. The twin of apps/web/src/crews/floor/back/baker.ts.

package crossy.ui.floor

import android.os.Handler
import android.os.Looper
import android.util.Log
import crossy.longplayer.BackFacts
import crossy.longplayer.Baked
import crossy.longplayer.Somebody
import crossy.longplayer.There
import crossy.longplayer.bake
import crossy.longplayer.planOf
import java.util.concurrent.Executors

/** A back and no other's: what it says, and by which light. */
internal data class FloorBack(val facts: BackFacts, val isDark: Boolean)

internal interface FloorOven {
    /** [done] is told on the thread this was asked on, with nothing where it did not come out. */
    fun bake(back: FloorBack, done: (Baked?) -> Unit)
    fun close()
}

/** All of it: laid out, its strange letters drawn, and baked. */
internal fun bakeWhole(back: FloorBack): Baked {
    val plan = planOf(back.facts, FloorBackFace)
    return bake(plan, back.isDark, FloorBackFace.draw(plan))
}

/** A phone runs new code slowly until it has been compiled there, and the first back took some seven times as long as the
 *  next. So a small one that nobody sees is baked first, a few times over, while the floor comes up. */
internal fun warmBakery() {
    val cells = List(9) { it }
    val there = There(listOf(Somebody("A", 0), Somebody("B", 1)), emptyList(), 0, "")
    val facts = BackFacts("No. 1", "A B", listOf("1 2", "3"), there, 3, 3, List(3) { "..." }, listOf(0, 1), cells.map { it % 2 }, cells.take(6))
    val plan = planOf(facts, FloorBackFace)
    repeat(4) { bake(plan, isDark = false, points = 200) }
}

/** On a thread of its own, there from the start so that the first back does not wait for one. */
internal class FloorBackOven : FloorOven {
    private val main = Handler(Looper.getMainLooper())
    private val thread = Executors.newSingleThreadExecutor { Thread(it, "crossy-floor-back") }

    init {
        thread.execute { runCatching { warmBakery() } }
    }
    override fun bake(back: FloorBack, done: (Baked?) -> Unit) = thread.execute {
        val baked = runCatching { bakeWhole(back) }.onFailure { Log.e(FloorSteps.TAG, "a back", it) }.getOrNull()
        main.post { done(baked) }
    }
    override fun close() = thread.shutdown()
}

internal class FloorBaker(private val oven: FloorOven, private val out: (FloorBack, Baked) -> Unit) {
    private var baking: FloorBack? = null
    private var next: FloorBack? = null
    private var isClosed = false

    fun want(back: FloorBack) {
        next = back.takeIf { it != baking }
        if (baking == null) bakeNext()
    }
    private fun bakeNext() {
        val back = next.also { next = null }
        baking = back
        if (back == null) return
        oven.bake(back) { baked ->
            if (isClosed) return@bake
            if (baked != null) out(back, baked)
            bakeNext()
        }
    }
    fun close() {
        isClosed = true
        next = null
        oven.close()
    }
}

/** Which backs are on the graphics chip, by the number each is known by there: the last three used. Their pictures are
 *  nowhere else. */
internal class FloorShelf {
    /** [gone]: the one whose place it takes. */
    class Kept(val id: Int, val gone: Int?)

    private val ids = LinkedHashMap<FloorBack, Int>(8, 0.75f, true)
    private var last = 0

    operator fun get(back: FloorBack): Int? = ids[back]
    fun keep(back: FloorBack): Kept {
        val id = ++last
        val was = ids.put(back, id)
        return Kept(id, was ?: if (ids.size > MOST) ids.remove(ids.keys.first()) else null)
    }
    fun clear() = ids.clear()

    private companion object {
        const val MOST = 3
    }
}
