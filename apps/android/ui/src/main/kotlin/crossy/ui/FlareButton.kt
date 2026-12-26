// The call button (design/solve/FLARE.md F3, F5) and what it sends (F4), as pure values over a clock
// passed in as data. Hold about half a second to call the room; a tap only teaches the hold; an
// assistive activation (TalkBack, Switch Access, Voice Access) is already deliberate and sends at
// once. After a call the button rests about eight seconds, longer than the session's limit of one per
// five on purpose, so a well-behaved phone never meets the limit.

package crossy.ui

data class FlareButton(
    val holdStartedAt: Double? = null,
    val restUntil: Double? = null,
    val hintUntil: Double? = null,
) {
    enum class Effect { NONE, SEND, HINT }

    data class Step(val button: FlareButton, val effect: Effect = Effect.NONE)

    val isHolding: Boolean get() = holdStartedAt != null

    fun isResting(now: Double): Boolean = restUntil?.let { now < it } ?: false

    fun showsHint(now: Double): Boolean = hintUntil?.let { now < it } ?: false

    /** The finger came down. A resting button takes no hold. */
    fun pressed(now: Double): FlareButton =
        if (isResting(now)) this else copy(holdStartedAt = now, hintUntil = null)

    /** The fill, 0 to 1, tracking the hold (F3). */
    fun holdProgress(now: Double): Float {
        val start = holdStartedAt ?: return 0f
        return ((now - start) / HOLD_SECONDS).coerceIn(0.0, 1.0).toFloat()
    }

    /** A frame while the finger is down: the hold completes and sends exactly once. */
    fun ticked(now: Double): Step {
        val start = holdStartedAt ?: return Step(this)
        if (now - start < HOLD_SECONDS) return Step(this)
        return Step(copy(holdStartedAt = null, restUntil = now + REST_SECONDS), Effect.SEND)
    }

    /** The finger lifted. Short of the hold it cancels, sends nothing, and shows the hint. */
    fun released(now: Double): Step {
        val start = holdStartedAt ?: return Step(this)
        if (now - start >= HOLD_SECONDS) return ticked(now)
        return Step(copy(holdStartedAt = null, hintUntil = now + HINT_SECONDS), Effect.HINT)
    }

    /** An assistive activation: sends at once unless resting (F3, F5). */
    fun activated(now: Double): Step =
        if (isResting(now)) Step(this) else Step(copy(holdStartedAt = null, restUntil = now + REST_SECONDS), Effect.SEND)

    /** The button left mid-hold (the game ended, the fan closed): nothing sends. */
    fun cancelled(): FlareButton = copy(holdStartedAt = null)

    /** How much of the rest is left, 1 just after a call to 0 when ready (F5). */
    fun restRemaining(now: Double): Float {
        val until = restUntil ?: return 0f
        return ((until - now) / REST_SECONDS).coerceIn(0.0, 1.0).toFloat()
    }

    companion object {
        const val HOLD_SECONDS: Double = 0.5
        const val REST_SECONDS: Double = 8.0

        /** How long the line that teaches the hold stands (F3). */
        const val HINT_SECONDS: Double = 2.5

        /** How long the sender's quiet line stands (F5). */
        const val SENT_SECONDS: Double = 2.5
    }
}

/** What the button sends (F4): the cursor's square and direction, or the other direction when no word
 *  runs through the square this way. The sender's own direction never changes. */
object FlareTarget {
    fun of(selection: GridSelection, hasWord: (cell: Int, isAcross: Boolean) -> Boolean): GridSelection =
        if (hasWord(selection.cell, selection.isAcross)) selection
        else GridSelection(selection.cell, !selection.isAcross)
}
