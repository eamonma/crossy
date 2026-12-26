// What has been on so far (apps/web/src/slop/looks/scenes.ts), and the decks the jokes are dealt from
// (looks/kit/deal.ts, looks/pick.ts). A wait has a few real steps, and a step can take half a minute, so each
// is played as scenes: one joke and one picture. A scene says nothing of how far the puzzle is. Another comes
// while a step goes on, and a step that goes on long turns to its quiet cards.

package crossy.slop

/** What the jokes are dealt from: each step, and [QUIET] for a step with nothing new to say. */
public enum class SlopSuit {
    AHEAD, FINDING, PLACING, WRITING, CHECKING, QUIET, READY, OVER;

    public companion object {
        /** The step a line stands for. How a puzzle came to nothing is one step, whatever the reason: a
         *  refusal is said to one person alone, by the line and never by the art. */
        public fun of(line: WaitScreen.Line): SlopSuit = when (line) {
            WaitScreen.Line.AHEAD -> AHEAD
            WaitScreen.Line.FINDING -> FINDING
            WaitScreen.Line.PLACING -> PLACING
            WaitScreen.Line.WRITING -> WRITING
            WaitScreen.Line.CHECKING -> CHECKING
            WaitScreen.Line.READY -> READY
            WaitScreen.Line.STOPPED, WaitScreen.Line.UNFINISHED, WaitScreen.Line.NO_CROSSWORD, WaitScreen.Line.REFUSED -> OVER
        }
    }
}

public data class SlopScene(
    /** Its place among all that have been on. */
    val id: Int,
    val step: SlopSuit,
    val suit: SlopSuit,
    /** How many of its suit came before it. */
    val n: Int,
    /** How many of its step came before it. */
    val inStep: Int,
)

@ConsistentCopyVisibility
public data class SlopScenes private constructor(
    val now: SlopScene,
    private val suits: Map<SlopSuit, Int>,
    private val steps: Map<SlopSuit, Int>,
) {
    /** One more scene of the step that is on, or the first of the next. */
    public fun next(step: SlopSuit): SlopScenes {
        val inStep = steps[step] ?: 0
        val past = inStep - QUIET_FROM
        val suit = if (step != SlopSuit.READY && step != SlopSuit.OVER && past >= 0 && past % 2 == 0) SlopSuit.QUIET else step
        val n = suits[suit] ?: 0
        return SlopScenes(SlopScene(now.id + 1, step, suit, n, inStep), suits + (suit to n + 1), steps + (step to inStep + 1))
    }

    public companion object {
        /** How long a scene is on before the clock brings another. */
        public const val MILLISECONDS: Long = 5_400

        /** From this scene of a step on, every other one is quiet. */
        private const val QUIET_FROM = 3

        public fun of(step: SlopSuit): SlopScenes = SlopScenes(SlopScene(0, step, step, 0, 0), mapOf(step to 1), mapOf(step to 1))
    }
}

/** Mulberry32: a run of numbers from 0 to 1 that starts over the same for the same seed. */
public class SlopDice(private var a: UInt) {
    public fun roll(): Double {
        a += 0x6d2b79f5u
        var t = (a xor (a shr 15)) * (1u or a)
        t = (t + ((t xor (t shr 7)) * (61u or t))) xor t
        return (t xor (t shr 14)).toDouble() / 4_294_967_296.0
    }
}

/** Shuffled decks. The same ask deals the same cards on every screen, so friends in one room get the same
 *  jokes in the same order and two waits in a row differ. */
public object SlopDeal {
    /** The number an ask deals by, which is the web's: FNV-1a, then murmur3's last mix. */
    public fun seed(askId: String): UInt {
        var h = "deal $askId".fold(0x811c9dc5u) { h, char -> (h xor char.code.toUInt()) * 0x01000193u }
        h = (h xor (h shr 16)) * 0x85ebca6bu
        h = (h xor (h shr 13)) * 0xc2b2ae35u
        return h xor (h shr 16)
    }

    /** The card a deck gives the [n]th time. */
    public fun <T> card(deck: List<T>, seed: UInt, n: Int): T = shuffled(deck, seed)[n % deck.size]

    /** The whole deck, in the order it is dealt. */
    public fun <T> shuffled(deck: List<T>, seed: UInt): List<T> {
        val dice = SlopDice(seed * 7919u + deck.size.toUInt())
        val cards = deck.toMutableList()
        for (i in cards.lastIndex downTo 1) {
            val j = (dice.roll() * (i + 1)).toInt()
            cards[i] = cards[j].also { cards[j] = cards[i] }
        }
        return cards
    }
}
