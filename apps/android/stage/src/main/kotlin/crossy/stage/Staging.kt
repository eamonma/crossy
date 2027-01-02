// A show made ready: what it does to each actor and to the lights, each thing in the order of its times.

package crossy.stage

internal enum class Track { X, Y, TURN, SIZE, SEE, GLOW, EYES, PAPER }

/** What a show does to one actor. */
internal class Part(val actor: Actor) {
    /** All that turn about one place, as one. */
    class Swing(val about: StagePlace, val legs: MutableList<Leg> = ArrayList())
    class Shake(val at: Double, val takes: Double, val by: Double)
    class Coat(val at: Double, val color: String)

    /** [to] is a place, or another [actor] that it follows. */
    class Look(val at: Double, val to: StagePlace?, val actor: Int?)

    private val tracks = arrayOfNulls<MutableList<Leg>>(Track.entries.size)
    val swings = ArrayList<Swing>()
    val shakes = ArrayList<Shake>()
    val coats = ArrayList<Coat>()
    val looks = ArrayList<Look>()

    /** When it first leaves its place, its turn or its size. */
    var leaves = Double.POSITIVE_INFINITY
        private set

    /** Null where the show never says anything of it. */
    fun legs(track: Track): List<Leg>? = tracks[track.ordinal]

    fun go(track: Track, leg: Leg) {
        val legs = tracks[track.ordinal] ?: ArrayList<Leg>().also { tracks[track.ordinal] = it }
        legs += leg
        if (track == Track.X || track == Track.TURN || track == Track.SIZE) leaves = minOf(leaves, leg.at)
    }

    fun swing(about: StagePlace, leg: Leg) {
        val swing = swings.find { it.about == about } ?: Swing(about).also { swings += it }
        swing.legs += leg
        leaves = minOf(leaves, leg.at)
    }

    /** Of two at one time the first said stays the first. */
    fun putInOrder() {
        for (legs in tracks) legs?.sortBy { it.at }
        for (swing in swings) swing.legs.sortBy { it.at }
        coats.sortBy { it.at }
        looks.sortBy { it.at }
    }
}

internal class Lights {
    val dark = ArrayList<Leg>()
    private val torchX = ArrayList<Leg>()
    private val torchY = ArrayList<Leg>()
    private val torchWide = ArrayList<Leg>()

    fun take(event: StageEvent) {
        event.dark?.let { dark += Leg(event.at, event.takes, StageEase.GLIDE, to = it) }
        val torch = event.torch ?: return
        // One that is off opens where it is wanted.
        val isOn = (torchWide.lastOrNull()?.to ?: 0.0) > 0
        fun goes(to: Double) = Leg(event.at, if (isOn) event.takes else 0.0, event.ease ?: StageEase.GLIDE, to)
        torchX += goes(torch.at.x + 0.5)
        torchY += goes(torch.at.y + 0.5)
        torchWide += Leg(event.at, minOf(TORCH_TAKES, event.takes), StageEase.GLIDE, to = torch.wide)
    }

    fun torchAt(t: Double): StageTorch =
        StageTorch(StagePlace(torchX.valueAt(t, before = 0.0), torchY.valueAt(t, before = 0.0)), torchWide.valueAt(t, before = 0.0))

    private companion object {
        /** In seconds, at the most. */
        const val TORCH_TAKES = 0.3
    }
}

internal class Staging(show: StageShow, private val cast: Cast) {
    val parts: List<Part> = cast.all.map(::Part)
    val lights = Lights()

    init {
        for (event in show.events) {
            lights.take(event)
            act(event)
        }
        parts.forEach(Part::putInOrder)
    }

    private fun act(event: StageEvent) {
        val who = event.who.flatMap(cast::named).map(parts::get)
        val pivot = if (event.swing == null || who.isEmpty()) null else pivot(event, who[0].actor)
        who.forEachIndexed { i, part -> act(event, part, i, pivot) }
    }

    /** What [part], the one numbered [i] of those who do it, does. */
    private fun act(event: StageEvent, part: Part, i: Int, pivot: Pivot?) {
        val at = event.at + i * (event.each ?: 0.0)
        val ease = event.ease ?: StageEase.GLIDE
        val home = part.actor.home
        val middle = part.actor.kind.middle
        val hop = event.hop ?: 0.0
        fun go(track: Track, to: Double?) = to?.let { part.go(track, Leg(at, event.takes, ease, it)) }

        event.to?.let {
            part.go(Track.X, Leg(at, event.takes, ease, to = it.x + i * (event.row ?: 0.0) + middle - home.x))
            part.go(Track.Y, Leg(at, event.takes, ease, to = it.y + middle - home.y, hop = hop))
        }
        // One that only jumps goes nowhere else.
        val by = event.by ?: if (event.hop != null && event.to == null) StagePlace(0.0, 0.0) else null
        by?.let {
            part.go(Track.X, Leg(at, event.takes, ease, by = it.x))
            part.go(Track.Y, Leg(at, event.takes, ease, by = it.y, hop = if (event.to == null) hop else 0.0))
        }
        go(Track.TURN, event.turn)
        go(Track.SIZE, event.size)
        go(Track.SEE, event.see)
        go(Track.GLOW, event.glow)
        go(Track.EYES, event.eyes)
        go(Track.PAPER, event.paper)
        event.shake?.let { part.shakes += Part.Shake(at, event.takes, it) }
        event.color?.let { part.coats += Part.Coat(at, it) }
        event.look?.let { look(it, at)?.let(part.looks::add) }
        // All of them swing as one, so none is later than another.
        if (event.swing != null && pivot != null) part.swing(pivot.of(part.actor), Leg(event.at, event.takes, ease, to = event.swing))
    }

    private fun look(to: StageTarget, at: Double): Part.Look? = when (to) {
        is StageTarget.Place -> Part.Look(at, StagePlace(to.at.x + 0.5, to.at.y + 0.5), actor = null)
        is StageTarget.Actor -> cast.named(to.name).firstOrNull()?.let { Part.Look(at, to = null, actor = it) }
    }

    /** What is turned about. A [said] place is the corner of a square, and its middle is meant. */
    private class Pivot(private val at: StagePlace, private val said: Boolean) {
        fun of(actor: Actor): StagePlace = if (said) StagePlace(at.x + actor.kind.middle, at.y + actor.kind.middle) else at
    }

    private fun pivot(event: StageEvent, first: Actor): Pivot = when (val said = event.pivot) {
        is StageTarget.Place -> Pivot(said.at, said = true)
        is StageTarget.Actor -> Pivot((cast.named(said.name).firstOrNull()?.let(cast.all::get) ?: first).home, said = false)
        null -> Pivot(first.home, said = false)
    }
}
