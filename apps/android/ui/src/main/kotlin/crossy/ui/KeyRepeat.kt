// Held Backspace (design/solve/UX.md, 17.6), twin of apps/ios KeyRepeat.swift. The first delete is the
// press path's, at touch-down, like every key. If the finger is still down after 350 ms, Backspace
// repeats about twelve times a second, each step through the same Backspace rules as a tap
// (SolveKeys, HardwareKeyAction.HeldBackspace), with a soft tick. The repeat ends itself when a step
// would change nothing, which includes the word's start: a held key never crosses into the previous
// word, whatever the per-device pref says; only a fresh press does. Release, a second key, and the deck
// going away stop it too.
//
// The timing is a pure state machine over an injected clock, pinned in KeyRepeatTests without real
// timers. The deck owns only the coroutine that feeds it. No other key repeats.

package crossy.ui

/** The repeat's timing. Idle until a key goes down; armed through the delay; then repeating, one step
 *  per interval. `tick(now)` reports whether a step is due. Times are seconds. */
class KeyRepeat {
    sealed interface Phase {
        data object Idle : Phase

        /** Held, waiting out the delay: the first repeat is due at `firesAt`. */
        data class Armed(val firesAt: Double) : Phase

        /** Repeating: the next step is due at `nextAt`. */
        data class Repeating(val nextAt: Double) : Phase
    }

    var phase: Phase = Phase.Idle
        private set

    /** When the next step is due, or null when idle: the driver sleeps until then. */
    val nextDeadline: Double?
        get() = when (val p = phase) {
            Phase.Idle -> null
            is Phase.Armed -> p.firesAt
            is Phase.Repeating -> p.nextAt
        }

    /** The key went down (its own press already fired): arm from this instant. */
    fun down(now: Double) {
        phase = Phase.Armed(now + DELAY)
    }

    /** Whether a step is due at `now`. At most one step per tick: a late tick fires once and
     *  reschedules from now, never a burst. */
    fun tick(now: Double): Boolean {
        val due = nextDeadline ?: return false
        if (now < due) return false
        val next = due + INTERVAL
        phase = Phase.Repeating(if (next > now) next else now + INTERVAL)
        return true
    }

    /** The finger lifted. */
    fun up() {
        phase = Phase.Idle
    }

    /** Every other stop: a second key, the deck leaving, a step that changed nothing. */
    fun cancel() {
        phase = Phase.Idle
    }

    companion object {
        /** How long a key must stay down before it repeats. */
        const val DELAY: Double = 0.35

        /** The repeat's pitch: about twelve steps a second. */
        const val INTERVAL: Double = 0.083
    }
}
