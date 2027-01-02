// What the fourteen sounds of a show sound like (vectors/stage/README.md, "Sounds"), each made from arithmetic: a struck
// thing from its modes, a breath from filtered noise. The twin of apps/web/src/art/ending/sound/kit.ts, which is where a
// recipe is changed, by ear: a test holds this one to the website's numbers (heard.json, beside the website's).
//
// They belong to one small theater of wood, paper and string, and lie under the picture and not over it. The honk
// alone is loud.

package crossy.showsound

import crossy.stage.StageSound
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

internal object ShowKit {
    /**
     * @property note the note where a show says none, as midi has it
     * @property level how loud its loudest tenth of a second is, in dB under full
     * @property room how much of the room is heard round it, in dB against itself
     */
    class Recipe(val note: Int, val level: Double, val room: Double, val make: (rate: Double, hz: Double, random: Dsp.Random) -> List<FloatArray>)

    /** One sound at one note, as loud as it is to be heard. */
    fun sound(name: StageSound, note: Int?, rate: Double): ShowTone {
        val recipe = recipe(name)
        val random = Dsp.Random(name.word.length * 977 + name.word[1].code)
        val raw = Dsp.finish(recipe.make(rate, Dsp.midi(note ?: recipe.note), random), rate)
        val gain = 10.0.pow((recipe.level - Dsp.loudest(raw, rate)) / 20)
        val by = minOf(gain, 0.89 / Dsp.peak(raw))
        return ShowTone(raw.map { side -> FloatArray(side.size) { (side[it] * by).toFloat() } })
    }

    fun recipe(sound: StageSound): Recipe = when (sound) {
        StageSound.STEP -> step
        StageSound.PLUCK -> pluck
        StageSound.POP -> pop
        StageSound.BELL -> bell
        StageSound.HONK -> honk
        StageSound.SQUEAK -> squeak
        StageSound.TICK -> tick
        StageSound.TOCK -> tock
        StageSound.THUD -> thud
        StageSound.PAPER -> paper
        StageSound.CREAK -> creak
        StageSound.WHOOSH -> whoosh
        StageSound.SPLASH -> splash
        StageSound.DRONE -> drone
    }

    private class Mode(val hz: Double, val loud: Double, val t60: Double)

    private fun struck(rate: Double, seconds: Double, vararg modes: Mode, attack: Double = 0.0006): FloatArray =
        Dsp.blank(rate, seconds).also { out -> Dsp.ring(out, rate, modes.map { Dsp.Partial(it.hz, it.loud, it.t60, attack) }) }

    /** A block of wood set down on a table, by its own weight. */
    private val step = Recipe(note = 52, level = -27.0, room = -14.0) { rate, hz, random ->
        val out = struck(rate, 0.3, Mode(hz, 1.0, 0.11), Mode(hz * 2.57, 0.5, 0.06), Mode(hz * 4.9, 0.22, 0.03))
        Dsp.mix(out, Dsp.puff(rate, random, seconds = 0.06, t60 = 0.03, low = 900.0), rate, gain = 0.8)
        listOf(out)
    }

    /** A string of gut, plucked a third of the way along. The high ones die first. */
    private val pluck = Recipe(note = 72, level = -21.0, room = -9.0) { rate, hz, random ->
        val out = Dsp.blank(rate, 1.6)
        val long = 1.5 * (262 / hz).pow(0.35)
        Dsp.ring(out, rate, (1..14).map { n ->
            Dsp.Partial(
                f = hz * n * sqrt(1 + 0.00012 * n * n), a = abs(sin(PI * n / 3.3)) / n.toDouble().pow(1.55),
                t60 = long / (1 + 0.32 * (n - 1.0).pow(1.25)), attack = 0.0012,
            )
        })
        Dsp.mix(out, Dsp.puff(rate, random, seconds = 0.03, t60 = 0.012, band = 1500.0 to 0.8), rate, gain = 0.25)
        listOf(out)
    }

    /** A cork, or a mouth that says p. */
    private val pop = Recipe(note = 76, level = -24.0, room = -12.0) { rate, hz, random ->
        val out = Dsp.voice(
            rate, 0.12, pitch = Dsp.slide(hz * 0.42, hz, 0.035), level = { minOf(1.0, it / 0.002) * exp(-it / 0.018) }, harmonics = 2,
        ) { _, n -> if (n == 1) 1.0 else 0.12 }
        Dsp.mix(out, Dsp.puff(rate, random, seconds = 0.02, t60 = 0.008, band = 1200.0 to 1.0), rate, gain = 0.5)
        listOf(out)
    }

    /** A small bar of metal, two that are not quite alike, so it shimmers. */
    private val bell = Recipe(note = 84, level = -22.0, room = -6.0) { rate, hz, random ->
        listOf(0.9994, 1.0007).map { by ->
            val bar = struck(
                rate, 2.6, Mode(hz * by, 1.0, 2.3), Mode(hz * 2.756 * by, 0.3, 0.9), Mode(hz * 5.404 * by, 0.12, 0.34), Mode(hz * 0.5 * by, 0.1, 1.4),
            )
            Dsp.mix(bar, Dsp.puff(rate, random, seconds = 0.012, t60 = 0.005, high = 3000.0), rate, gain = 0.18)
            bar
        }
    }

    private class Ring(val hz: Double, val wide: Double, val much: Double)

    /** How much a tube or a throat lets through at a pitch, where it rings at these. */
    private fun through(rings: List<Ring>, hz: Double): Double {
        var sum = 0.03
        for (ring in rings) {
            val off = (hz - ring.hz) / ring.wide
            sum += ring.much / (1 + off * off)
        }
        return sum
    }

    /** A goose: a reed that breaks upward, falls, and rasps, through a long throat. */
    private val honk = Recipe(note = 55, level = -13.0, room = -11.0) { rate, hz, random ->
        // A throat is as long as it is. A low note says how large the goose is, and only a little of it.
        val size = (hz / 196).pow(0.35)
        val throat = listOf(Ring(620 * size, 190.0, 1.0), Ring(1180 * size, 230.0, 0.85), Ring(2500 * size, 480.0, 0.3))
        val quieter = DoubleArray(41) { n -> n.toDouble().pow(0.15) }
        val up = Dsp.slide(hz * 0.9, hz * 1.5, 0.05)
        val down = Dsp.slide(hz * 1.5, hz * 1.14, 0.42)
        val swell = Dsp.swell(0.54, 0.022, 0.16)
        val honk = Dsp.voice(
            rate, 0.56, pitch = { t -> (if (t < 0.05) up(t) else down(t - 0.05)) * (1 + 0.012 * sin(Dsp.TAU * 31 * t)) },
            level = { t -> swell(t) * (1 - 0.3 * (0.5 + 0.5 * sin(Dsp.TAU * 62 * t))) }, harmonics = 40,
        ) { f, n -> through(throat, f) / quieter[n] }
        val air = Dsp.breath(rate, 0.5, random, middle = { 1500 * size }, level = Dsp.swell(0.48, 0.02, 0.2), width = 0.7)
        Dsp.mix(honk, air, rate, gain = 0.35)
        listOf(Dsp.filter(honk, rate, Dsp.Filter.LOW, 5200.0))
    }

    /** A rubber toy, or a shoe that turned on a wet floor. */
    private val squeak = Recipe(note = 88, level = -25.0, room = -11.0) { rate, hz, _ ->
        val up = Dsp.slide(hz * 0.94, hz * 1.34, 0.07)
        val down = Dsp.slide(hz * 1.34, hz * 1.12, 0.09)
        val loud = doubleArrayOf(1.0, 0.38, 0.2, 0.07)
        listOf(
            Dsp.voice(
                rate, 0.19, pitch = { t -> (if (t < 0.07) up(t) else down(t - 0.07)) * (1 + 0.016 * sin(Dsp.TAU * 43 * t)) },
                level = Dsp.swell(0.18, 0.014, 0.08), harmonics = 4,
            ) { _, n -> loud[n - 1] },
        )
    }

    /** The two halves of one clock in a wooden case, the second lower. */
    private val tick = Recipe(note = 84, level = -28.0, room = -12.0) { rate, hz, random -> listOf(escapement(rate, hz * 2.3, random)) }
    private val tock = Recipe(note = 79, level = -27.0, room = -12.0) { rate, hz, random -> listOf(escapement(rate, hz * 2.3, random)) }

    private fun escapement(rate: Double, main: Double, random: Dsp.Random): FloatArray {
        val out = struck(
            rate, 0.2, Mode(main, 1.0, 0.03), Mode(main * 1.63, 0.6, 0.022), Mode(main * 2.41, 0.35, 0.014), Mode(main * 0.27, 0.45, 0.06),
            Mode(main * 0.16, 0.3, 0.07), attack = 0.0002,
        )
        // The pallet touches, and a moment later the wheel is held.
        val touch = Dsp.puff(rate, random, seconds = 0.006, t60 = 0.003, high = 2500.0)
        Dsp.mix(out, touch, rate, gain = 0.5)
        Dsp.mix(out, touch, rate, at = 0.011, gain = 0.25)
        return out
    }

    /** Something heavy comes to rest. What a phone can play of it is the wood. */
    private val thud = Recipe(note = 36, level = -16.0, room = -15.0) { rate, hz, random ->
        val out = Dsp.voice(
            rate, 0.5, pitch = Dsp.slide(hz * 2.3, hz * 0.95, 0.09), level = { minOf(1.0, it / 0.003) * exp(-it / 0.085) }, harmonics = 1,
        ) { _, _ -> 1.0 }
        Dsp.mix(out, struck(rate, 0.3, Mode(hz * 2.9, 0.5, 0.16), Mode(hz * 4.3, 0.3, 0.1), Mode(hz * 7.1, 0.14, 0.05)), rate)
        Dsp.mix(out, Dsp.puff(rate, random, seconds = 0.12, t60 = 0.07, low = 650.0), rate, gain = 1.1)
        listOf(out)
    }

    /** A scrap of a page, pressed down: it crackles, and then the hand is on it. */
    private val paper = Recipe(note = 60, level = -27.0, room = -16.0) { rate, _, random ->
        val swell = Dsp.swell(0.15, 0.05, 0.08)
        val out = Dsp.breath(rate, 0.3, random, middle = Dsp.slide(5200.0, 2600.0, 0.14), level = { 0.35 * swell(it) }, width = 0.9)
        repeat(26) {
            val t60 = 0.002 + 0.004 * random.next()
            val band = 2200 + 4200 * random.next()
            val grain = Dsp.puff(rate, random, seconds = 0.008, t60 = t60, band = band to 1.4)
            val at = 0.13 * random.next().pow(0.8)
            Dsp.mix(out, grain, rate, at, gain = 0.4 + 0.9 * random.next())
        }
        Dsp.mix(out, Dsp.puff(rate, random, seconds = 0.07, t60 = 0.035, low = 1100.0), rate, at = 0.12, gain = 1.5)
        listOf(out)
    }

    /** Wood that gives under a weight: it sticks and slips, quicker as it goes, and each slip knocks on the plank. */
    private val creak = Recipe(note = 60, level = -24.0, room = -11.0) { rate, hz, random ->
        val out = Dsp.blank(rate, 0.95)
        val by = hz / 262
        val knocks = Dsp.swell(0.8, 0.22, 0.26)
        val modes = listOf(Mode(395.0, 1.0, 0.05), Mode(742.0, 0.8, 0.036), Mode(1290.0, 0.55, 0.022), Mode(2080.0, 0.3, 0.014))
        var t = 0.01
        while (t < 0.78) {
            val wander = 1 + 0.05 * (random.next() - 0.5)
            Dsp.ring(out, rate, modes.map { mode ->
                Dsp.Partial(
                    f = mode.hz * by * (1 + 0.12 * t) * wander, a = mode.loud * knocks(t) * (0.6 + 0.4 * random.next()), t60 = mode.t60,
                    attack = 0.0008, at = t,
                )
            })
            val quick = 34 + 62 * sin(PI * minOf(1.0, t / 0.7) / 1.5)
            t += (1 + 0.22 * (random.next() - 0.5)) / quick
        }
        listOf(Dsp.filter(out, rate, Dsp.Filter.HIGH, 200.0))
    }

    /** Air that something large pushes aside, from one ear to the other. */
    private val whoosh = Recipe(note = 60, level = -23.0, room = -13.0) { rate, _, random ->
        listOf(0.22, 0.36).map { rise ->
            Dsp.breath(
                rate, 0.72, random, middle = { t -> sin(PI * (t / 0.7)).let { 340 + 1500 * (it * it) } }, level = Dsp.swell(0.7, rise, 0.66 - rise),
                width = 0.85,
            )
        }
    }

    /** It goes in, throws up a spray, and the air it took with it comes up again. */
    private val splash = Recipe(note = 60, level = -20.0, room = -10.0) { rate, _, random ->
        List(2) {
            val out = Dsp.blank(rate, 1.3)
            Dsp.mix(out, Dsp.puff(rate, random, seconds = 0.2, t60 = 0.16, attack = 0.004, low = 900.0), rate, gain = 1.3)
            val spray = Dsp.breath(
                rate, 0.95, random, middle = Dsp.slide(3400.0, 1100.0, 0.7), level = { minOf(1.0, it / 0.035) * exp(-it / 0.2) }, width = 1.1,
            )
            Dsp.mix(out, spray, rate, at = 0.015, gain = 0.8)
            repeat(17) {
                val hz = 380 + 1100 * random.next().pow(1.6)
                val long = 0.022 + 0.05 * random.next()
                val drop = Dsp.voice(
                    rate, 4 * long, pitch = Dsp.slide(hz, hz * (1.25 + 0.5 * random.next()), 2 * long),
                    level = { minOf(1.0, it / 0.003) * exp(-it / long) }, harmonics = 1,
                ) { _, _ -> 1.0 }
                val at = 0.08 + 0.75 * random.next().pow(1.3)
                Dsp.mix(out, drop, rate, at, gain = 0.07 + 0.16 * random.next())
            }
            out
        }
    }

    /** Two low strings a fifth apart, bowed softly. They beat against each other a little. */
    private val drone = Recipe(note = 43, level = -25.0, room = -8.0) { rate, hz, _ ->
        val level = Dsp.swell(2.6, 0.45, 1.6)
        fun bow(f: Double, much: Double): FloatArray {
            // Its pitch never moves, so how loud each harmonic is is found once.
            val loud = DoubleArray(10) { n -> 1 / n.toDouble().pow(1.15) / (1 + (n * f / 900).let { it * it }) }
            return Dsp.voice(rate, 2.6, pitch = { f }, level = { much * level(it) }, harmonics = 9) { _, n -> loud[n] }
        }
        listOf(0.9988, 1.0012).map { by ->
            val side = bow(hz * by, 1.0)
            Dsp.mix(side, bow(hz * 1.4983 * (2 - by), 0.55), rate)
            side
        }
    }
}
