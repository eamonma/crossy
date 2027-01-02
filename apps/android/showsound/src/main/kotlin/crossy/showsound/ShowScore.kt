// All that is heard of one show, as one sound from its first moment until its last chord has rung out. Sounds started
// one by one would drift from each other, so they are put together before the show begins and started once. Loudness is
// the website's (apps/web/src/art/ending/sound/outlet.ts and speaker.ts).

package crossy.showsound

import crossy.stage.StageShow
import crossy.stage.StageSound
import java.util.stream.Collectors
import kotlin.math.pow

/**
 * @property beginsMs when the first of it is heard, from the show's first moment
 * @property homeMs when the chord that it comes home on is
 */
class ShowScore private constructor(val rate: Double, val sound: ShowTone, val beginsMs: Long, val homeMs: Long) {
    private data class Line(val sound: StageSound, val note: Int?)

    companion object {
        private const val LOUD = 0.9

        /** The chord is under everything that went before it, in dB. */
        private const val HOME_LOUD = -4.0

        /** What the chord takes to come in, in seconds. */
        private const val RISE = 0.006

        /** [chord] is what a show comes home on, [landing] of the finish's piece. Without it that is silent. */
        fun of(show: StageShow, rate: Double, chord: ShowTone?): ShowScore {
            val lines = show.heard.mapNotNull { one -> one.sound?.let { Line(it, one.note) } }.distinct()
            // On as many threads as there are.
            val tones = lines.parallelStream().collect(Collectors.toMap({ it }, { ShowKit.sound(it.sound, it.note, rate) }))
            return of(show.heard, rate) { one -> if (one.sound == null) chord else tones[Line(one.sound!!, one.note)] }
        }

        internal fun of(heard: List<StageShow.Heard>, rate: Double, tone: (StageShow.Heard) -> ShowTone?): ShowScore {
            fun start(one: StageShow.Heard): Int = Math.round(one.atMs / 1000.0 * rate).toInt()
            val (staged, home) = heard.mapNotNull { one -> tone(one)?.let { one to it } }.partition { (one) -> one.sound != null }
            val walls = ShowRoom.response(rate)
            fun end(all: List<Pair<StageShow.Heard, ShowTone>>, tail: Int): Int = all.maxOfOrNull { (one, tone) -> start(one) + tone.left.size + tail } ?: 1
            val length = maxOf(end(staged, walls.left.size), end(home, 0))
            val level = ShowRoom.level(walls, rate)
            val ears = listOf(ShowTone::left, ShowTone::right).map { ear ->
                val dry = FloatArray(length)
                val sent = FloatArray(length)
                for ((one, tone) in staged) {
                    val room = ShowKit.recipe(one.sound!!).room + ShowRoom.BACK
                    Dsp.add(dry, ear(tone), start(one), LOUD)
                    Dsp.add(sent, ear(tone), start(one), LOUD * 10.0.pow(room / 20))
                }
                for ((one, tone) in home) Dsp.add(dry, ear(tone), start(one), LOUD * 10.0.pow(HOME_LOUD / 20))
                if (staged.isNotEmpty()) Dsp.add(dry, ShowRoom.convolved(sent, ear(walls)), start = 0, level)
                dry
            }
            return ShowScore(rate, ShowTone(ears), beginsMs = heard.minOf { it.atMs }, homeMs = heard.last().atMs)
        }

        /** The finish's [piece] from its landing on. What is left of the chord before is 19 dB under it there, and goes. */
        fun landing(piece: ShowTone, atMs: Int, rate: Double): ShowTone {
            val rise = Math.round(RISE * rate).toInt()
            val from = Math.round(atMs / 1000.0 * rate).toInt() - rise
            return ShowTone(piece.sides.map { side ->
                val cut = side.copyOfRange(from, side.size)
                for (i in 0 until minOf(rise, cut.size)) cut[i] = cut[i] * i / rise
                cut
            })
        }
    }
}
