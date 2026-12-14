// Crosstopher's wake on Welcome: asleep when the screen appears, he wakes once and looks at the gold
// seat beside him, the one the person is about to take; then he watches it and blinks now and then.
// A short beat, not a show, on the iOS WelcomeWake's clock. Reduce Motion (animations removed): awake
// and still from the first frame. Pure, so the moments pin headlessly (WelcomeWakeTests).

package crossy.design.crosstopher

object WelcomeWake {
    enum class Moment {
        /** Eyes shut, the arcs hanging. */
        ASLEEP,

        /** One eye opening, half lidded, toward the gold. */
        WAKING,

        /** Awake, watching the gold, blinking on his own. */
        WATCHING,
    }

    /** The plate set he opens on: the Scene's phone crop, the one the web wears at phone widths
     *  (apps/web/src/ui/scene/plate.ts, `scene-wide`): him in his cell, the gold seat beside him. */
    const val PLATE_SET = "scene-wide"

    /** The plate's width over its height (2048 by 1600), so the screen sizes his band before the
     *  pictures decode. CrosstopherPlatesTests holds it to the bundled manifest. */
    const val PLATE_ASPECT = 2048.0 / 1600.0

    /** The wordmark's size, sp. */
    const val WORDMARK_SIZE = 30.0

    /** When each moment begins, seconds after the screen appears (after ASLEEP, which is first). He
     *  sleeps a beat so the screen lands, then wakes over the finish wake's own beat. */
    val beats: List<Pair<Moment, Double>> = listOf(Moment.WAKING to 0.9, Moment.WATCHING to 1.32)

    /** The moment `elapsed` seconds after the screen appeared. */
    fun moment(elapsed: Double, reduceMotion: Boolean): Moment {
        if (reduceMotion) return Moment.WATCHING
        var current = Moment.ASLEEP
        for ((moment, at) in beats) if (elapsed >= at) current = moment
        return current
    }

    fun expression(m: Moment): CrosstopherExpression = when (m) {
        Moment.ASLEEP -> CrosstopherExpression.ASLEEP
        Moment.WAKING -> CrosstopherExpression.WAKING
        Moment.WATCHING -> CrosstopherExpression.WATCHING
    }

    // Where he looks: no target, his expression's own gaze. The plate is rendered with the gold where
    // the icon has it, so `watching`'s own glance (scene.py's `look=5`) lands on the gold, as the
    // Scene's stills and the launcher icon show it. A touch is not a pointer to watch: on a phone a
    // touch presses a button.

    /** He blinks on his own only once he is awake (Reduce Motion stops it in the view). */
    fun blinks(m: Moment): Boolean = m == Moment.WATCHING
}
