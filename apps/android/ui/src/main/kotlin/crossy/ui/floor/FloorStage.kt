// A crew's floor on the screen: its frames, its fingers and what is felt and heard. It belongs to the page and not to
// the view that draws, since Compose makes the view of a page anew whenever it likes and may throw away one it has just
// made: the floor, a puzzle in the hand and all, is here, and a view is only a surface to draw on. A frame is drawn only
// while something moves. What moves, and how, is FloorWorld's. All of it is on the main thread but the drawing itself,
// which FloorShop's thread does from numbers it is handed. The twin of iOS FloorSurface.

package crossy.ui.floor

import android.content.Context
import android.content.pm.ApplicationInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Choreographer
import android.view.Surface
import crossy.floor.FloorFrame
import crossy.floor.FloorHeld
import crossy.floor.FloorPace
import crossy.floor.FloorStart
import crossy.floor.FloorStart.Need
import crossy.floor.FloorTimes
import crossy.floor.FloorTold
import crossy.floor.FloorWorld
import crossy.floor.V2
import crossy.floor.comeBack
import crossy.floor.goThrough
import crossy.floor.letGoPinch
import crossy.floor.play
import crossy.floor.putBack
import crossy.floor.setMonths
import crossy.floor.setMonthsNew
import crossy.floor.setSound
import crossy.floor.showMonth
import crossy.floor.slab
import crossy.floor.stand
import crossy.floor.standUp
import crossy.floor.takeOpened
import crossy.floor.takeUp
import crossy.floor.turnBack
import crossy.floor.turnForward
import crossy.floor.turnOver
import crossy.floor.turnedBack
import crossy.floor.wakesAt
import crossy.longplayer.BackFacts
import crossy.longplayer.Baked
import crossy.longplayer.Numbers
import crossy.ui.floor.FloorSight.Looking
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** What stands over each edge of the floor, in the phone's points. [strip]: how much of what is at the foot is the card's and the bell's, over whatever is the phone's own. */
internal data class FloorInsets(val top: Float, val left: Float, val bottom: Float, val right: Float, val strip: Float)

/** [draws] is false only in the tests, which have no graphics chip and are not to wait for one. */
class FloorStage internal constructor(context: Context, private val draws: Boolean) {
    constructor(context: Context) : this(context, draws = true)

    private val context = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    internal val isDebug = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

    internal val sight = FloorSight()
    internal val rink: FloorRink = FloorRink(object : FloorRink.Home {
        override val world get() = this@FloorStage.world
        override val sight get() = this@FloorStage.sight
        override fun wake() = this@FloorStage.wake()
        override fun wakeIn(seconds: Double) = this@FloorStage.wakeIn(seconds)
    })
    internal val times = FloorTimes()
    internal var world: FloorWorld? = null
        private set

    /** Into a puzzle's room, by the puzzle's place in the plan. */
    internal var onOpen: (Int) -> Unit = {}

    /** What the back of a puzzle has on it. */
    internal var backOf: (Int) -> BackFacts? = { null }

    /** Called when a debug build's read-out is asked for: three fingers, tapped. */
    internal var onThree: () -> Unit = {}

    /** Where the crystal is on the screen, for whoever keeps the system's own swipes off it. In points. */
    internal var onCrystal: (V2, Float) -> Unit = { _, _ -> }

    private val prefs = this.context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val start = FloorStart()
    private val hand = FloorHand(this.context)
    private val speaker = FloorSpeaker(this.context)
    private val tilt = FloorTilt(this.context) { tipped() }
    private var laid: FloorLaid? = null
    private var look: FloorLook? = null
    private var chairs: List<FloorChair> = emptyList()

    // What it is drawn with

    private var shop: FloorShop? = null

    /** On the shop's thread alone, and this one's while [shop] is. */
    private class Pen(val shop: FloorShop) {
        var renderer: FloorRenderer? = null
        @Volatile var layers = FloorNumbers.LAYERS
        val timer = FloorTimer()
    }
    private var pen: Pen? = null

    /** The animals whose pictures have been sent, with the layer of each. The pictures are kept: a chip that is taken
     *  away is given them again. */
    private val kinds = LinkedHashMap<String, Int>()
    private val pictures = HashMap<String, ByteBuffer>()
    internal var isFetching = false
        private set

    /** The puzzle whose back is wanted now, by its place in the plan, that back, and how far it has come up on the clay. */
    private var turned: Int? = null
    private var back: FloorBack? = null
    private var backThere = 0f

    /** The backs that have been sent, and what bakes the next. */
    private val shelf = FloorShelf()
    private var baker: FloorBaker? = null

    // Where it is drawn

    /** The view that is on the screen, and its surface. */
    private var seat: Any? = null
    private var surface: Surface? = null
    private var size = V2(0f, 0f)
    private var points = 0 to 0
    private var period = 1.0 / 60
    internal var pace: FloorPace? = null
        private set

    /** The view is asked for a surface of so many points to each of its own. */
    private var onDensity: (Float) -> Unit = {}

    init {
        sight.hasSound = speaker.isOn
    }

    /** Makes what the floor is drawn with, at first and again from nothing. */
    private fun begin() {
        leaveShop()
        val shop = FloorShop.take()
        this.shop = shop
        val pen = Pen(shop)
        this.pen = pen
        shop.watch(watcher)
    }
    private val watcher: (FloorShop.State) -> Unit = { shopIs(it) }
    private fun shopIs(state: FloorShop.State) {
        when (state) {
            FloorShop.State.READY -> {
                if (start.has(Need.SHADERS)) return
                chip(failed = { why ->
                    broke(why)
                    start.failed()
                }) {
                    val renderer = FloorRenderer(it.shop)
                    it.renderer = renderer
                    it.layers = renderer.layers
                }
                aim()
                sendAll()
                start.set(Need.SHADERS, true)
                wake()
            }
            // The finish has come: the light the crystal gathers, and its shoulder drawn finer.
            FloorShop.State.WHOLE -> {
                if (!start.has(Need.SHADERS)) shopIs(FloorShop.State.READY)
                // And with it, on any chip that will have it, air hockey.
                chip {
                    val hasIce = it.shop.kit.hasIce
                    main.post { if (pen === it) rink.canDraw = hasIce }
                }
                wake()
            }
            FloorShop.State.FAILED -> start.failed()
            FloorShop.State.MAKING, FloorShop.State.CLOSED -> Unit
        }
    }
    private fun leaveShop() {
        val pen = pen ?: return
        this.pen = null
        pen.shop.unwatch(watcher)
        pen.shop.run {
            pen.renderer?.close()
            pen.renderer = null
            pen.shop.egl.aim(null)
        }
        pen.shop.leave()
        shop = null
        start.set(Need.SHADERS, false)
        flying = AtomicInteger(0)
    }

    /** Everything from nothing: what may have gone wrong is not known. */
    private fun beginAgain(isLost: Boolean) {
        times.note(if (isLost) "the chip was taken away" else "again, from nothing")
        shop?.forget()
        begin()
    }

    /** What the renderer is given, all of it, for one that has just been made. */
    private fun sendAll() {
        laid?.let { laid -> chip { it.renderer?.lay(laid.puzzles) } }
        for ((kind, layer) in kinds) pictures[kind]?.let { send(layer, it) }
        // The pictures of the backs were on the old chip and nowhere else.
        shelf.clear()
        turned = null
    }

    /** With the chip, on its own thread, after everything asked for before. */
    private fun chip(failed: (String) -> Unit = ::broke, body: (Pen) -> Unit) {
        val pen = pen ?: return
        pen.shop.run(failed = { if (this.pen === pen) failed(it) }) { body(pen) }
    }
    private fun send(layer: Int, picture: ByteBuffer) = chip { it.renderer?.add(layer, picture) }
    private fun broke(why: String) = times.broke(why)

    // The page

    /** The floor's page has come up with the app in front, or goes. The page says so, and not the view: one that never
     *  got on to the screen could not. */
    fun show(isUp: Boolean) {
        start.show(isUp)
        main.removeCallbacks(warden)
        if (isUp && draws) {
            if (pen == null) begin()
            if (baker == null) baker = FloorBaker(FloorBackOven(), ::keep)
            if (!start.hasGivenUp) main.post(warden)
            world?.comeBack()
            wake()
        } else if (!isUp) {
            hush()
        }
        follow()
    }

    /** Looks now and then whether a frame has come, for as long as there is a floor to be seen. */
    private val warden = object : Runnable {
        override fun run() {
            check()
            if (!start.hasGivenUp) main.postDelayed(this, 250)
        }
    }
    private var stepsSeen = 0
    private fun check() {
        val now = seconds()
        val steps = shop?.steps?.steps.orEmpty()
        if (steps.size != stepsSeen) {
            stepsSeen = steps.size
            start.stepped(now)
        }
        val done = times.takeDone()
        if (done.seen > 0) start.drew(now)
        repeat(done.broken) { start.broke() }
        when (start.check(now)) {
            FloorStart.Action.AGAIN -> beginAgain(isLost = false)
            FloorStart.Action.GIVE_UP -> {
                times.note("given up")
                hush()
                sight.hasGivenUp = true
            }
            null -> Unit
        }
        sight.waited = start.waited(now)
        if (isDebug) {
            sight.steps = floorSteps(
                times.notes, steps, Need.entries.filter { !start.has(it) }, isAsking = isAsking, hasView = seat != null, points, pace?.density ?: 0f,
                times.counts,
            )
        }
    }

    /** Whoever has the floor is done with it, for good. */
    fun close() {
        show(false)
        leaveSurface()
        leaveShop()
        speaker.close()
        baker?.close()
        baker = null
        tilt.want(false)
        onOpen = { _ -> }
        onThree = {}
        backOf = { null }
    }
    private fun hush() {
        isAsking = false
        Choreographer.getInstance().removeFrameCallback(frames)
        rink.stop()
        fingers.cancel(uptime())
        world?.letGo(V2.ZERO)
        world?.letGoPinch()
        world?.turnForward()
        speaker.close()
    }

    // What it shows

    internal var insets = FloorInsets(0f, 0f, 0f, 0f, 0f)
        set(value) {
            if (field == value) return
            field = value
            fit()
        }

    /** What is not the rink's at the top and at the foot of the screen: the phone's own, and the score. */
    internal var rinkRoom = V2(46f, 6f)
        set(value) {
            if (field == value) return
            field = value
            fit()
        }
    internal var isCalm = false
        set(value) {
            if (field == value) return
            field = value
            world?.isCalm = value
            follow()
            wake()
        }

    internal fun dress(look: FloorLook) {
        if (look == this.look) return
        this.look = look
        chip { it.renderer?.dress() }
        start.set(Need.LOOK, true)
        world?.isDark = look.isDark
        world?.tones = laid?.puzzles?.map { it?.tone(look.people) }.orEmpty()
        turned = null
        wake()
    }

    internal fun lay(laid: FloorLaid, chairs: List<FloorChair>) {
        val was = this.laid
        if (laid.puzzles == was?.puzzles && laid.months == was.months && chairs == this.chairs) return
        this.laid = laid
        this.chairs = chairs
        if (laid.puzzles != was?.puzzles) chip { it.renderer?.lay(laid.puzzles) }
        val tones = look?.let { look -> laid.puzzles.map { it?.tone(look.people) } }.orEmpty()
        val known = world
        // More colours on the same floor leave everything on it where it is, a crystal in a hand included.
        val world = if (known != null && laid.plan == was?.plan) known.also { it.tones = tones } else FloorWorld(laid.plan, tones, laid.inHand).also {
            it.isDark = look?.isDark ?: false
            it.isCalm = isCalm
            it.setSound(speaker.isOn)
            it.setMonthsNew(!prefs.getBoolean(MONTH_SEEN, false))
            if (known != null) rink.moves()
            this.world = it
            // Another puzzle may lie where the one that was looked at did.
            if (known != null) sight.looking = null
            turned = null
            fit()
            it.arrive(hints = isNew())
            start.set(Need.PUZZLES, true)
        }
        world.paint(laid.puzzles.map { it != null })
        world.setMonths(laid.months)
        world.chairs = chairs.map { it.turn }
        world.stand(laid.standing(world.shown))
        world.canOpen = laid.puzzles.map { it?.opens ?: false }
        rink.open()
        takeUpWanted()
        wake()
        fetchAnimals()
    }

    /** The puzzle somebody came for, by its place, once its colours are there. It is taken up once: whatever they do with it
     *  after that is theirs. */
    internal var wanted: Int? = null
        set(value) {
            field = value
            takeUpWanted()
        }
    private var hasHadWanted = false

    /** The puzzle in the hand, or on its way there, is the one they came for, and they have seen no floor without it: back is
     *  the way they came, and not down on to the floor. */
    internal var isAsTheyCame = false
        private set
    private fun takeUpWanted() {
        val wanted = wanted ?: return
        if (hasHadWanted || world == null || laid?.puzzles?.getOrNull(wanted) == null) return
        hasHadWanted = true
        takeUp(wanted)
        isAsTheyCame = true
    }

    /** Nobody with this phone has been here before, or turned the table. Asked once for a floor. */
    private fun isNew(): Boolean {
        if (isCalm || wanted != null || prefs.getBoolean(HINTED, false)) return false
        prefs.edit().putBoolean(HINTED, true).apply()
        return true
    }

    /** One at a time, away from the main thread, each coming up in its place as it is ready. */
    private fun fetchAnimals() {
        if (isFetching) return
        val kind = laid?.standing()?.map { it.kind }?.firstOrNull { it !in pictures } ?: return
        isFetching = true
        Thread({
            val picture = runCatching { FloorPicture.porcelain(context, kind) }.getOrNull() ?: ByteBuffer.allocateDirect(0)
            main.post {
                isFetching = false
                pictures[kind] = picture
                if (picture.capacity() > 0) {
                    kinds[kind] = kinds.size
                    send(kinds.getValue(kind), picture)
                    world?.standUp(kind)
                    wake()
                }
                fetchAnimals()
            }
        }, "crossy-floor-animal").start()
    }

    private fun fit() {
        val (wide, high) = points
        start.set(Need.SURFACE, surface != null && wide > 0 && high > 0)
        if (size.x <= 0 || size.y <= 0) return
        world?.hockeyRoom = rinkRoom
        world?.frame = FloorFrame(size, insets.top, insets.left, insets.bottom, insets.right, insets.strip)
        wake()
    }

    // The view's surface

    /** A view is on the screen with somewhere to draw: so large in the phone's points, and in its own. */
    internal fun take(by: Any, surface: Surface, wide: Int, high: Int, size: V2, screen: Float, period: Double, rotation: Int, onDensity: (Float) -> Unit) {
        val isNew = this.surface !== surface || seat !== by || points != wide to high
        seat = by
        this.surface = surface
        this.size = size
        this.onDensity = onDensity
        this.period = period
        points = wide to high
        tilt.rotation = rotation
        if (pace == null) pace = FloorPace(screen, period)
        pace?.let { onDensity(it.density) }
        if (isNew) aim()
        fit()
        follow()
    }

    /** Its surface goes, and when this returns nothing more is drawn there. */
    internal fun give(by: Any) {
        // Another view has the floor already, and what was on its way to this one is let finish.
        if (seat !== by) return pen?.shop?.runNow {} ?: Unit
        leaveSurface()
        fit()
        follow()
    }
    private fun leaveSurface() {
        seat = null
        surface = null
        points = 0 to 0
        sight.hasDrawn = false
        onCrystal = { _, _ -> }
        onDensity = {}
        val pen = pen ?: return
        pen.shop.runNow {
            pen.shop.egl.aim(null)
            pen.renderer?.rest()
        }
        flying = AtomicInteger(0)
    }
    private fun aim() {
        val surface = surface ?: return
        chip { if (!it.shop.egl.aim(surface)) throw FloorWrong("no window to draw on") }
    }

    // Frames

    private var isAsking = false

    /** When the last frame was, on the screen's clock, and null after a rest. */
    private var last: Long? = null
    private var stepped: Long? = null
    /** Frames handed over and not yet done, since the screen or the chip last changed. */
    private var flying = AtomicInteger(0)

    /** Frames in a row that were not the size of the screen. */
    private var behind = 0

    /** Numbers for a frame, two more than are ever on their way at once. */
    private val spare = ArrayDeque(List(3) { FloorNumbers() })
    private var tippedFor = V2.ZERO

    /** There is something new to draw. */
    internal fun wake() {
        start.wake()
        if (isAsking || !start.runs || surface == null) return
        isAsking = true
        last = null
        stepped = null
        ask(fast = true)
        Choreographer.getInstance().postFrameCallback(frames)
    }

    /** The fastest the screen goes while something moves, and whatever it likes while nothing does. */
    private fun ask(fast: Boolean) {
        val surface = surface?.takeIf { it.isValid } ?: return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        val rate = if (fast) (1 / (pace?.every ?: period)).toFloat() else 0f
        runCatching { surface.setFrameRate(rate, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT) }
    }

    private val frames = Choreographer.FrameCallback { nanos -> frame(nanos) }
    private fun frame(nanos: Long) {
        val world = world
        val look = look
        val pen = pen
        val pace = pace
        if (world == null || look == null || pen == null || pace == null || !start.runs) {
            isAsking = false
            return
        }
        Choreographer.getInstance().postFrameCallback(frames)
        val apart = last?.let { (nanos - it) / 1e9 }
        // The chip is behind, or the screen is faster than this phone can draw.
        if (flying.get() >= 2 || (apart != null && !pace.isDue(apart))) return
        val numbers = spare.removeFirstOrNull() ?: return
        last = nanos
        val dt = (stepped?.let { (nanos - it) / 1e9 } ?: pace.every).coerceIn(0.001, 0.05)
        stepped = nanos
        val began = SystemClock.elapsedRealtimeNanos()
        tilt.step(dt.toFloat())
        tippedFor = tilt.value
        world.tip = tippedFor
        world.doors.elapse(nanos / 1e9)
        val steps = world.step(dt.toFloat())
        rink.step(world, nanos / 1e9)
        feel(world, dt)
        tell(world)
        val moves = comeUp(world, dt.toFloat()) || steps
        numbers.fill(world, look, laid?.puzzles.orEmpty(), chairs, kinds, pen.layers, back?.let { shelf[it] }, backThere)
        times.asked()
        draw(pen, numbers)
        times.frame(apart, pace.every, (SystemClock.elapsedRealtimeNanos() - began) / 1e9)
        keepUp(pace)
        if (moves) return
        start.rests()
        isAsking = false
        Choreographer.getInstance().removeFrameCallback(frames)
        ask(fast = false)
        // Something stands that is to go down by itself. Nothing is drawn until then.
        world.wakesAt?.let { wakeIn(max(0.0, it - uptime()) + 0.01) }
        val seen = world.onScreen(world.crystal.at, high = world.crystal.high)
        onCrystal(seen, world.crystalSize * world.camera.scale)
    }

    private fun draw(pen: Pen, numbers: FloorNumbers) {
        val (wide, high) = points
        val flight = flying.also { it.incrementAndGet() }
        pen.shop.run {
            var why: String? = null
            var isLost = false
            var drawn = 0 to 0
            try {
                val renderer = pen.renderer
                val (w, h) = pen.shop.egl.size
                drawn = w to h
                if (renderer == null || w == 0) {
                    why = "nothing to draw with"
                } else {
                    pen.timer.begin()
                    renderer.draw(numbers, w, h, onScreen = true)
                    pen.timer.end()
                    when (pen.shop.egl.swap()) {
                        FloorEgl.Swapped.SEEN -> times.seen()
                        FloorEgl.Swapped.SURFACE_GONE -> why = "the surface went"
                        FloorEgl.Swapped.CONTEXT_LOST -> isLost = true
                    }
                    pen.timer.read()?.let(times::drawn)
                }
            } catch (e: Exception) {
                why = e.message ?: e.toString()
                android.util.Log.e(FloorSteps.TAG, "a frame of $wide by $high", e)
            }
            if (why != null) times.broke(why)
            main.post {
                spare.addLast(numbers)
                flight.decrementAndGet()
                if (flying !== flight) return@post
                if (isLost) {
                    start.lost(seconds())
                    beginAgain(isLost = true)
                } else if (why == null) {
                    sight.hasDrawn = true
                    // The surface may be a size behind what was asked for, for a frame or two, and is then seen stretched. If
                    // nothing else moves there would be no other frame.
                    if (drawn == points) behind = 0 else if (behind++ < 5) wake()
                } else {
                    // Asked for once more, since nothing else may move. A few in a row and it is all made again.
                    wake()
                }
            }
        }
    }

    /** Fewer points, and never fewer frames, on a phone that cannot keep up (FloorPace). */
    private fun keepUp(pace: FloorPace) {
        val isLess = times.takeDraw(over = 40)?.let(pace::took) ?: (pen?.timer?.isThere == false && times.takeLate(over = 90)?.let(pace::late) == true)
        if (!isLess) return
        onDensity(pace.density)
        ask(fast = true)
    }

    private fun feel(world: FloorWorld, dt: Double) {
        val told = world.takeTold()
        val time = seconds()
        for ((i, one) in told.withIndex()) {
            // A few in a frame are all a hand can tell apart.
            if (i < 3 || one is FloorTold.Table) hand.feel(one, time)
            speaker.hear(one, note(one, world), time)
        }
        if (FloorTold.Stands in told) laid?.let { world.stand(it.standing(world.shown)) }
        val crystal = world.crystal
        // In play the glass is in nobody's hand.
        val speed = if (crystal.isOnTable || crystal.high > 0.08f || world.hockey != null) 0f else crystal.speed.long * world.camera.scale
        hand.drag(speed, world.plan.slab(crystal.at) != null, dt, time)
    }

    /** Each puzzle sounds a note of its own, and so does each animal. */
    private fun note(told: FloorTold, world: FloorWorld): Int = when (told) {
        FloorTold.Night -> world.shown
        FloorTold.Plays -> world.playing?.begun ?: 0
        FloorTold.Climbs, is FloorTold.Bump, is FloorTold.Foot -> world.rider ?: world.herd.size
        else -> world.held?.slab ?: world.plan.slab(world.crystal.at) ?: 0
    }

    // What there is to be said

    /** As a frame would, for the tests, which have none. */
    internal fun sayNow() {
        val world = world ?: return
        if (FloorTold.Stands in world.takeTold()) laid?.let { world.stand(it.standing(world.shown)) }
        tell(world)
    }

    private var pressedAt = -9.0
    private val saysAgain = Runnable { world?.let(::tell) }
    private val hushesBell = Runnable { sight.hasRung = false }

    private fun tell(world: FloorWorld) {
        if (rink.tell(world)) {
            sight.month = null
            return
        }
        world.takeOpened()?.let(onOpen)
        val held = world.held?.takeIf { !it.isReleased }
        sight.held = held?.slab
        if (held == null && world.takes == null) isAsTheyCame = false
        sight.isOver = held?.isOver ?: false
        val month = world.rings.month
        if (sight.month != null && month == null && !world.rings.isNew && !prefs.getBoolean(MONTH_SEEN, false)) prefs.edit().putBoolean(MONTH_SEEN, true).apply()
        sight.month = month
        sight.isPlaying = world.playing?.isStopped == false
        sight.isNear = world.isNear
        // A press says what going on would do, and says it a moment longer than it lasts.
        if ((held?.effort ?: 0f) > 0.05f) {
            pressedAt = seconds()
            main.removeCallbacks(saysAgain)
            main.postDelayed(saysAgain, 1000)
        }
        sight.isPressed = held != null && seconds() - pressedAt < 0.9
        world.takes?.let(::turnTo)
        if (held != null) return tellHeld(held)
        sight.placed = null
        if (sight.looking is Looking.Table) {
            sight.look(Looking.Table(world.shown))
            sight.isTableFresh = world.isRaised && world.shown == world.plan.slabs.size && world.turnedBack < 0.03f
            // The table is down again and in today: the crystal's puzzle, or the last of all.
            if (!world.isRaised && !world.turning.isAway && world.playing == null) lookDown(world)
        } else {
            lookDown(world)
        }
    }
    private fun tellHeld(held: FloorHeld) {
        sight.look(Looking.Puzzle(held.slab))
        turnTo(held.slab)
        val puzzle = laid?.puzzles?.getOrNull(held.slab)
        val count = puzzle?.order?.size ?: 0
        val placed = if (held.along < 1) (held.along * count).roundToInt() else null
        if (puzzle != null && count > 0 && placed != null && placed != sight.placed && held.isBeingPlayed) {
            speaker.square(puzzle.squares[puzzle.order[max(0, min(count, placed) - 1)]], seconds())
        }
        sight.placed = placed
    }

    /** Whatever is under the crystal, and the last puzzle solved while it is in its place. */
    private fun lookDown(world: FloorWorld) {
        if (sight.looking is Looking.Animal) return
        if (world.crystal.isOnTable) {
            if (world.shown > 0) sight.look(Looking.Puzzle(world.shown - 1))
        } else if (world.takes == null) {
            world.slab(world.crystal.at)?.let { sight.look(Looking.Puzzle(it)) }
        }
    }

    /** The back of a puzzle is baked as that leaves the floor, and is there by the time a hand has turned it. */
    private fun turnTo(index: Int) {
        val look = look ?: return
        if (turned == index) return
        turned = index
        val back = backOf(index)?.let { FloorBack(it, look.isDark) }
        this.back = back ?: return
        val isKept = shelf[back] != null
        backThere = if (isKept) 1f else 0f
        if (!isKept) baker?.want(back)
    }

    /** It has been baked. */
    private fun keep(back: FloorBack, baked: Baked) {
        if (pen == null) return
        val kept = shelf.keep(back)
        chip { pen ->
            pen.renderer?.keep(kept.id, baked)
            kept.gone?.let { pen.renderer?.drop(it) }
        }
        wake()
    }

    /** Where it was not ready what is on it comes up on the clay. Not seen, it is there at once. */
    private fun comeUp(world: FloorWorld, dt: Float): Boolean {
        val back = back
        if (back == null || backThere >= 1 || shelf[back] == null) return false
        val isSeen = world.held?.isOver == true && !world.isCalm
        backThere = if (isSeen) min(1f, backThere + dt / Numbers.hand.comes) else 1f
        return true
    }

    // For whoever does not touch it

    internal fun takeUp(index: Int) {
        if (laid?.puzzles?.getOrNull(index) == null) return
        world?.takeUp(index)
        sight.look(Looking.Puzzle(index))
        wake()
    }
    internal fun putBack() = onWorld { putBack() }

    /** The puzzle's room did not open, or somebody is back from it. The puzzle is still in the hand. */
    fun comeBack() = onWorld { comeBack() }
    internal fun turnOver() = onWorld { turnOver() }
    internal fun goThrough() = onWorld { goThrough() }

    /** So many squares of the puzzle in the hand. Null lets the rest come. */
    internal fun play(placed: Int?) = onWorld {
        val count = held?.let { laid?.puzzles?.getOrNull(it.slab)?.order?.size } ?: 0
        if (count > 0) play(placed?.let { it.toFloat() / count })
    }

    /** Back to when so many were solved. Null lets it come forward to today. */
    internal fun turn(shown: Int?) = onWorld {
        if (shown == null) return@onWorld turnForward()
        turnBack(shown)
        sight.look(Looking.Table(shown))
    }

    /** Only the puzzles of this month in the light, or all of them. */
    internal fun show(month: Int?) = onWorld { showMonth(month) }
    internal fun playAll() = onWorld {
        showAll()
        sitDown()
    }
    internal fun showAll() = onWorld { showAll() }
    internal fun setSound(on: Boolean) = onWorld {
        setSound(on)
        speaker.set(on, seconds())
        sight.hasSound = on
        sight.hasRung = true
        main.removeCallbacks(hushesBell)
        main.postDelayed(hushesBell, 1600)
    }
    private inline fun onWorld(change: FloorWorld.() -> Unit) {
        world?.change()
        wake()
    }

    // Under a finger

    internal val fingers = FloorFingers(object : FloorFingers.Home {
        override val world get() = this@FloorStage.world
        override val sight get() = this@FloorStage.sight
        override fun homeOf(kind: String) = laid?.standing(this@FloorStage.world?.shown ?: 0)?.firstOrNull { it.kind == kind }?.slab
        override fun takeUp(index: Int) = this@FloorStage.takeUp(index)
        override fun setSound(on: Boolean) = this@FloorStage.setSound(on)
        override fun onTurned() = prefs.edit().putBoolean(HINTED, true).apply()
        override fun onThree() = this@FloorStage.onThree()
        override val rink get() = this@FloorStage.rink
        override fun onMallet() = hand.feel(FloorTold.Gives, seconds())
        override fun later(seconds: Double, body: () -> Unit) {
            main.postDelayed(body, (seconds * 1000).toLong())
        }
    })

    // Air hockey

    private val wakesLater = Runnable { wake() }
    private fun wakeIn(seconds: Double) {
        main.removeCallbacks(wakesLater)
        main.postDelayed(wakesLater, (seconds * 1000).toLong())
    }

    /** A finger has come down. */
    internal fun touched() {
        hand.wake()
        speaker.wake()
    }

    // The light goes by how the phone is held

    private fun follow() = tilt.want(surface != null && !isCalm && start.isUp)

    /** While nothing is drawn it only looks whether the phone has been tipped. */
    private fun tipped() {
        // The light over a rink is the same however the phone is held.
        if (isAsking || world?.hockey?.isUp == true) return
        tilt.step(0.02f)
        if (tilt.value.far(tippedFor) > 0.06f) wake()
    }

    private fun seconds(): Double = SystemClock.elapsedRealtime() / 1000.0

    /** By the clock that a finger and a frame are timed by. */
    private fun uptime(): Double = SystemClock.uptimeMillis() / 1000.0

    internal companion object {
        private const val PREFS = "crossy.floor"

        /** Whoever has this phone has been here, or has turned the table, whose rim hints that it turns only the first time. */
        private const val HINTED = "hinted"

        /** And has seen a month: until then one shows to a hand that is a little quicker, and stays longer. */
        private const val MONTH_SEEN = "monthSeen"

        /** As on a phone where nobody has seen one, for the lab. */
        fun forgetMonth(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(MONTH_SEEN).apply()
    }
}
