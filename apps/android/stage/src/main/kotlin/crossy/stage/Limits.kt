// What is too much, and the numbers that are the stage's own.

package crossy.stage

internal object StageLimit {
    const val EVENTS = 160
    const val PROPS = 24
    const val SHAPES = 12

    /** Names in one event, lists in it counted through. */
    const val NAMES = 120

    /** Of the JSON of a show once it is read. */
    const val BYTES = 48 * 1024

    /** What comes after `home`: everything goes back, and a tenth of a second when nothing moves. */
    const val BACK = 0.8
    const val AFTER = 0.9

    /** A show is 15 seconds at the most, and everybody waits for it. */
    val HOME = 1.0..15 - AFTER

    /** A change of the lights takes this long at the least, and the next may begin this long after. */
    const val LIGHTS_LEAST = 0.2
    const val LIGHTS_APART = 0.4

    /** Once it is home, the lights are up again in this long. */
    const val LIGHTS_UP = 0.6
}
