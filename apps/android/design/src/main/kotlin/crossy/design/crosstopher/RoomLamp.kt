// The room's lamp: Crosstopher's gold cell. He watches the gold, someone else's move; while the room
// is reconnecting there is no one's move to watch, so the cell goes grey, and it relights when the
// room is back. He stays asleep throughout. Never on a screen's first connect: the lamp goes out only
// in a room this screen has seen live. The Kotlin twin of apps/web/src/crosstopher/roomLamp.ts and
// the iOS CrosstopherLamp.swift, held to vectors/crosstopher/lamp-fold.json and room-lamp.json.
// Pure over observed states and the clock the caller passes (the RoomWeather pattern), so the grace
// pins headlessly.

package crossy.design.crosstopher

/** The fold over a room's sync states. Mutable, one per screen; the caller passes the time. */
class RoomLamp(
    /** A drop shorter than this never reaches the lamp. */
    private val graceMs: Double = GRACE_MS,
) {
    /** The web store's sync states, the vectors' vocabulary. :ui maps the store's SyncState onto
     *  these by their shared wire names. */
    enum class Sync(val wire: String) {
        /** Before the first snapshot. */
        CONNECTING("connecting"),
        LIVE("live"),

        /** Catching up over a live socket. */
        RESYNCING("resyncing"),

        /** The socket is down. */
        RECONNECTING("reconnecting"),
        ;

        companion object {
            fun fromWire(wire: String): Sync? = entries.firstOrNull { it.wire == wire }
        }
    }

    enum class State(val wire: String) {
        LIT("lit"),
        OUT("out"),
    }

    private var seen = false

    /** When the current drop began, ms, while one runs. A reconnecting during it does not restart it. */
    private var dropSince: Double? = null

    /** The room's sync state, every time it changes, at `nowMs`. */
    fun feed(sync: Sync, nowMs: Double) {
        seen = observe(seen, sync)
        if (lamp(seen, sync) == State.LIT) {
            dropSince = null
        } else if (dropSince == null) {
            dropSince = nowMs
        }
    }

    /** The room is gone: lit, and the next room starts fresh. */
    fun leave() {
        seen = false
        dropSince = null
    }

    fun state(nowMs: Double): State {
        val since = dropSince ?: return State.LIT
        // A hair of slack so a clock that lands on the grace by sums of steps still counts it.
        return if (nowMs - since >= graceMs - 1e-3) State.OUT else State.LIT
    }

    /** When the lamp would next change by time alone, ms, or null. The view schedules one redraw. */
    fun nextChange(nowMs: Double): Double? {
        val since = dropSince ?: return null
        return if (state(nowMs) == State.LIT) since + graceMs else null
    }

    companion object {
        /** An edge proxy cycle recovers in about 200 ms, so the mark never blinks for one. */
        const val GRACE_MS = 600.0

        /** Whether this screen has seen the room live, folded over its sync states. */
        fun observe(seenLive: Boolean, sync: Sync): Boolean = seenLive || sync == Sync.LIVE

        /** The lamp for a sync state, with no grace. A resync over a live socket is catching up, not
         *  reconnecting. */
        fun lamp(seenLive: Boolean, sync: Sync): State =
            if (seenLive && sync == Sync.RECONNECTING) State.OUT else State.LIT
    }
}
