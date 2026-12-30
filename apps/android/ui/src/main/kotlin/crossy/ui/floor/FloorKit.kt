// Everything the floor is drawn with, compiled on the phone from FloorShaders, once for every floor there is, and the
// one thread that has the chip. What a floor cannot do without is made first. The rest is only finish, comes after, and
// is done without where it cannot be made. The twin of iOS FloorKit.

package crossy.ui.floor

import android.opengl.GLES30
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import crossy.floor.FloorShape
import crossy.floor.FloorShapes
import crossy.floor.HockeyRink

/** What was done on the way to the first frame, and how long each step took: for a debug build to show, and for the
 *  phone's own log. */
internal class FloorSteps {
    /** [error]: why it could not be done. */
    data class Step(val name: String, val seconds: Double, val error: String?)

    private val all = ArrayList<Step>()
    val steps: List<Step> @Synchronized get() = all.toList()

    fun <T> step(name: String, body: () -> T): T {
        val began = SystemClock.elapsedRealtimeNanos()
        fun add(error: String?) {
            synchronized(this) { all += Step(name, (SystemClock.elapsedRealtimeNanos() - began) / 1e9, error) }
            if (error != null) Log.e(TAG, "$name: $error")
        }
        return try {
            body().also { add(null) }
        } catch (e: Exception) {
            add(e.message ?: e.toString())
            throw e
        }
    }

    companion object {
        const val TAG = "CrossyFloor"
    }
}

/** A shape in the chip's memory. */
internal class FloorSolid(shape: FloorShape) {
    val corners: Int = glName(GLES30::glGenBuffers)
    val count = shape.count

    /** The corners that are drawn finer than the rest. */
    val fine: IntRange = shape.run(2f)

    init {
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, corners)
        val numbers = floats(shape.corners.size).put(shape.corners).rewind()
        GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, shape.corners.size * 4, numbers, GLES30.GL_STATIC_DRAW)
    }
}

/** What there is on the chip for every floor. Made and used on [FloorShop]'s thread alone. */
internal class FloorKit(private val steps: FloorSteps, sources: Map<String, FloorShaders.Source>) {
    enum class Name(val samplers: List<String>) {
        GROUND(listOf("uCaustic")), SHADE(emptyList()),
        SLAB(listOf("uCaustic", "uField", "uBlocks", "uPictures", "uSquares")), SOLID(listOf("uCaustic")),
        THROWN(listOf("uPictures")), FIGURE(listOf("uPictures")), COPY(listOf("uScene")), GEM(listOf("uScene", "uBoard")),
        FIELD(listOf("uSquares")), BLOCKS(listOf("uSquares")),

        // What is on the back of a puzzle, the crystal's shoulder drawn finer, and the light and shade it throws on the floor.
        BACK(listOf("uShape", "uCoat")), EDGE(listOf("uScene", "uBoard")), CAUSTIC(emptyList()), KEPT(emptyList()), SOFT(listOf("uNet")),

        // Air hockey, which there is none of without all four.
        ICE(listOf("uCaustic")), LID(emptyList()), VEIL(emptyList()), WALL(listOf("uCaustic")),
        ;

        val key = name.lowercase()
        val isFinish: Boolean get() = this >= BACK
    }

    private val sources = HashMap(sources)
    private val made = HashMap<Name, FloorProgram>()
    lateinit var slab: FloorSolid
        private set
    lateinit var table: FloorSolid
        private set
    lateinit var chair: FloorSolid
        private set
    lateinit var foot: FloorSolid
        private set
    lateinit var dome: FloorSolid
        private set
    lateinit var button: FloorSolid
        private set
    lateinit var crystal: FloorSolid
        private set
    lateinit var plate: FloorSolid
        private set

    /** Air hockey's: a mallet, the one an animal stands on, a goal's pin, and the wall with what fills its two gaps. */
    class Rink {
        val mallet = FloorSolid(FloorShapes.mallet())
        val flat = FloorSolid(FloorShapes.mallet(hasKnob = false))
        val post = FloorSolid(FloorShapes.post())
        val wall = FloorSolid(FloorShapes.rink(HockeyRink()))
        val gaps = FloorSolid(FloorShapes.rink(HockeyRink(), gaps = true))
    }
    var rink: Rink? = null
        private set

    /** Air hockey can be drawn: its ice, its wall and all that goes with them. */
    val hasIce: Boolean get() = rink != null && has(Name.ICE) && has(Name.LID) && has(Name.VEIL) && has(Name.WALL)

    fun has(name: Name): Boolean = name in made
    fun program(name: Name): FloorProgram = made.getValue(name)

    /** The light the crystal gathers can be drawn whole or not at all. */
    val gathers: Boolean get() = has(Name.CAUSTIC) && has(Name.KEPT) && has(Name.SOFT)

    fun shapes() = steps.step("shapes") {
        slab = FloorSolid(FloorShapes.slab())
        table = FloorSolid(FloorShapes.table())
        chair = FloorSolid(FloorShapes.chair())
        foot = FloorSolid(FloorShapes.foot())
        dome = FloorSolid(FloorShapes.dome())
        button = FloorSolid(FloorShapes.button())
        crystal = FloorSolid(FloorShapes.crystal())
        plate = FloorSolid(FloorShapes.plate())
    }

    /** One program. It throws what kept it from being. */
    fun make(name: Name) {
        if (name == Name.WALL) steps.step("rink") { rink = Rink() }
        steps.step(name.key) { made[name] = FloorProgram(sources.remove(name.key) ?: throw FloorWrong("no shader"), name.samplers) }
    }

    companion object {
        val SOURCES: Map<String, FloorShaders.Source> = with(FloorShaders) {
            mapOf(
                "ground" to ground, "shade" to shade, "slab" to slab, "solid" to solid, "thrown" to thrown, "figure" to figure, "copy" to copy,
                "gem" to gem, "field" to field, "blocks" to blocks, "back" to back, "edge" to edge, "caustic" to caustic, "kept" to kept, "soft" to soft,
                "ice" to ice, "lid" to lid, "veil" to veil, "wall" to wall,
            )
        }
    }
}

/** The one thread that has the graphics chip, with the kit it has made on it. The picture on the crew's page and the
 *  floor itself share one, so the floor opens with its shaders ready. The last to leave takes it down, a while after. */
internal class FloorShop private constructor(private val sources: Map<String, FloorShaders.Source>?) {
    enum class State { MAKING, READY, WHOLE, FAILED, CLOSED }

    val steps = FloorSteps()
    private val thread = HandlerThread("crossy-floor", android.os.Process.THREAD_PRIORITY_DISPLAY).apply { start() }
    private val handler = Handler(thread.looper)
    private val main = Handler(Looper.getMainLooper())

    // On its own thread alone.
    lateinit var egl: FloorEgl
        private set
    lateinit var kit: FloorKit
        private set

    // On the main thread alone.
    var state = State.MAKING
        private set
    private var users = 0
    private val waiting = ArrayList<(State) -> Unit>()
    private val farewell = Runnable { if (users == 0) forget() }

    init {
        handler.post {
            val isMade = runCatching {
                egl = steps.step("context") { FloorEgl() }
                // Written out here, away from the main thread, unless a test has others.
                kit = FloorKit(steps, sources ?: FloorKit.SOURCES)
                kit.shapes()
                for (name in FloorKit.Name.entries) if (!name.isFinish) kit.make(name)
            }.isSuccess
            if (!isMade) return@post become(State.FAILED)
            become(State.READY)
            // One at a time, with a frame let in between.
            val finish = FloorKit.Name.entries.filter { it.isFinish }
            for ((i, name) in finish.withIndex()) handler.post {
                runCatching { kit.make(name) }
                if (i == finish.size - 1) become(State.WHOLE)
            }
        }
    }
    private fun become(next: State) {
        main.post {
            if (state == State.CLOSED) return@post
            state = next
            waiting.toList().forEach { it(next) }
        }
    }

    /** Told of each state from here on, and of the one there is now. */
    fun watch(told: (State) -> Unit) {
        waiting += told
        if (state != State.MAKING) told(state)
    }
    fun unwatch(told: (State) -> Unit) {
        waiting -= told
    }

    /** Runs with the chip, after everything asked for before. An error is told to [failed], on the main thread. */
    fun run(failed: (String) -> Unit = {}, body: () -> Unit) {
        handler.post {
            try {
                body()
            } catch (e: Exception) {
                Log.e(FloorSteps.TAG, "drawing", e)
                main.post { failed(e.message ?: e.toString()) }
            }
        }
    }

    /** As [run], and waited for, though never for good: a chip that has stopped would take the whole app with it. */
    fun runNow(body: () -> Unit) {
        val done = java.util.concurrent.CountDownLatch(1)
        run {
            try {
                body()
            } finally {
                done.countDown()
            }
        }
        done.await(1, java.util.concurrent.TimeUnit.SECONDS)
    }

    fun leave() {
        users--
        if (users == 0) main.postDelayed(farewell, LINGERS)
    }

    /** So that the next is made from nothing. */
    fun forget() {
        if (open === this) open = null
        if (state == State.CLOSED) return
        state = State.CLOSED
        waiting.clear()
        main.removeCallbacks(farewell)
        handler.post { runCatching { egl.close() } }
        thread.quitSafely()
    }

    companion object {
        /** Milliseconds it stands with nobody in it: from a crew's page to its floor, or back. */
        private const val LINGERS = 10_000L
        private var open: FloorShop? = null

        /** The one there is, or a new one. Whoever takes it leaves it again. Main thread. */
        fun take(sources: Map<String, FloorShaders.Source>? = null): FloorShop {
            // One that could not be made, or that was made of others, is no good to the next.
            val shop = open?.takeIf { it.state != State.FAILED && it.sources === sources } ?: FloorShop(sources).also {
                open?.forget()
                open = it
            }
            shop.main.removeCallbacks(shop.farewell)
            shop.users++
            return shop
        }
    }
}
