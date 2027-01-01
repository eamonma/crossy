// What the fourteen sounds of a show sound like (vectors/stage/README.md, "Sounds"), each made from arithmetic: a struck
// thing from its modes, a breath from filtered noise. The twin of apps/web/src/art/ending/sound/kit.ts, which is where a
// recipe is changed, by ear: a test holds this one to the website's numbers (heard.json, beside the website's).
//
// They belong to one small theater of wood, paper and string, and lie under the picture and not over it. The honk
// alone is loud.

import CrossyProtocol
import Foundation

public enum ShowKit {
    struct Recipe: Sendable {
        /// The note where a show says none, as midi has it.
        let note: Int
        /// How loud its loudest tenth of a second is, in dB under full.
        let level: Double
        /// How much of the room is heard round it, in dB against itself.
        let room: Double
        let make: @Sendable (_ rate: Double, _ hz: Double, _ random: Dsp.Random) -> [Mono]
    }

    /// One sound at one note, as loud as it is to be heard.
    public static func sound(_ name: StageSound, note: Int? = nil, rate: Double) -> ShowTone {
        let recipe = recipe(name)
        let word = Array(name.rawValue.utf8)
        let raw = Dsp.finish(
            recipe.make(rate, Dsp.midi(note ?? recipe.note), Dsp.Random(word.count * 977 + Int(word[1]))), rate)
        let gain = pow(10, (recipe.level - Dsp.loudest(raw, rate)) / 20)
        let by = min(gain, 0.89 / Dsp.peak(raw))
        return ShowTone(raw.map { side in side.map { Float(Double($0) * by) } })
    }

    private static func struck(
        _ rate: Double, _ seconds: Double, _ modes: [(hz: Double, loud: Double, t60: Double)], attack: Double = 0.0006
    ) -> Mono {
        var out = Dsp.blank(rate, seconds)
        Dsp.ring(&out, rate, modes.map { Dsp.Partial(f: $0.hz, a: $0.loud, t60: $0.t60, attack: attack) })
        return out
    }

    static func recipe(_ sound: StageSound) -> Recipe {
        switch sound {
        case .step: step
        case .pluck: pluck
        case .pop: pop
        case .bell: bell
        case .honk: honk
        case .squeak: squeak
        case .tick: Recipe(note: 84, level: -28, room: -12) { [escapement($0, $1 * 2.3, $2)] }
        case .tock: Recipe(note: 79, level: -27, room: -12) { [escapement($0, $1 * 2.3, $2)] }
        case .thud: thud
        case .paper: paper
        case .creak: creak
        case .whoosh: whoosh
        case .splash: splash
        case .drone: drone
        }
    }

    /// A block of wood set down on a table, by its own weight.
    private static let step = Recipe(note: 52, level: -27, room: -14) { rate, hz, random in
        var out = struck(rate, 0.3, [(hz, 1, 0.11), (hz * 2.57, 0.5, 0.06), (hz * 4.9, 0.22, 0.03)])
        Dsp.mix(&out, Dsp.puff(rate, random, seconds: 0.06, t60: 0.03, low: 900), rate, gain: 0.8)
        return [out]
    }

    /// A string of gut, plucked a third of the way along. The high ones die first.
    private static let pluck = Recipe(note: 72, level: -21, room: -9) { rate, hz, random in
        var out = Dsp.blank(rate, 1.6)
        let long = 1.5 * pow(262 / hz, 0.35)
        Dsp.ring(&out, rate, (1...14).map { i in
            let n = Double(i)
            return Dsp.Partial(
                f: hz * n * (1 + 0.00012 * n * n).squareRoot(), a: abs(sin(.pi * n / 3.3)) / pow(n, 1.55),
                t60: long / (1 + 0.32 * pow(n - 1, 1.25)), attack: 0.0012)
        })
        Dsp.mix(&out, Dsp.puff(rate, random, seconds: 0.03, t60: 0.012, band: (1500, 0.8)), rate, gain: 0.25)
        return [out]
    }

    /// A cork, or a mouth that says p.
    private static let pop = Recipe(note: 76, level: -24, room: -12) { rate, hz, random in
        var out = Dsp.voice(
            rate, 0.12, pitch: Dsp.slide(hz * 0.42, hz, 0.035), level: { min(1, $0 / 0.002) * exp(-$0 / 0.018) },
            harmonics: 2, loud: { $1 == 1 ? 1 : 0.12 })
        Dsp.mix(&out, Dsp.puff(rate, random, seconds: 0.02, t60: 0.008, band: (1200, 1)), rate, gain: 0.5)
        return [out]
    }

    /// A small bar of metal, two that are not quite alike, so it shimmers.
    private static let bell = Recipe(note: 84, level: -22, room: -6) { rate, hz, random in
        [0.9994, 1.0007].map { by in
            var bar = struck(rate, 2.6, [
                (hz * by, 1, 2.3), (hz * 2.756 * by, 0.3, 0.9), (hz * 5.404 * by, 0.12, 0.34), (hz * 0.5 * by, 0.1, 1.4),
            ])
            Dsp.mix(&bar, Dsp.puff(rate, random, seconds: 0.012, t60: 0.005, high: 3000), rate, gain: 0.18)
            return bar
        }
    }

    /// How much a tube or a throat lets through at a pitch, where it rings at these.
    private static func rings(_ at: [(hz: Double, wide: Double, much: Double)]) -> (Double) -> Double {
        { hz in
            at.reduce(0.03) { sum, ring in
                let off = (hz - ring.hz) / ring.wide
                return sum + ring.much / (1 + off * off)
            }
        }
    }

    /// A goose: a reed that breaks upward, falls, and rasps, through a long throat.
    private static let honk = Recipe(note: 55, level: -13, room: -11) { rate, hz, random in
        // A throat is as long as it is. A low note says how large the goose is, and only a little of it.
        let size = pow(hz / 196, 0.35)
        let throat = rings([(620 * size, 190, 1), (1180 * size, 230, 0.85), (2500 * size, 480, 0.3)])
        let (up, down) = (Dsp.slide(hz * 0.9, hz * 1.5, 0.05), Dsp.slide(hz * 1.5, hz * 1.14, 0.42))
        let swell = Dsp.swell(0.54, 0.022, 0.16)
        var honk = Dsp.voice(
            rate, 0.56,
            pitch: { t in (t < 0.05 ? up(t) : down(t - 0.05)) * (1 + 0.012 * sin(Dsp.tau * 31 * t)) },
            level: { t in swell(t) * (1 - 0.3 * (0.5 + 0.5 * sin(Dsp.tau * 62 * t))) }, harmonics: 40,
            loud: { f, n in throat(f) / pow(Double(n), 0.15) })
        let air = Dsp.breath(
            rate, 0.5, random, middle: { _ in 1500 * size }, level: Dsp.swell(0.48, 0.02, 0.2), width: 0.7)
        Dsp.mix(&honk, air, rate, gain: 0.35)
        return [Dsp.filter(honk, rate, .low, 5200)]
    }

    /// A rubber toy, or a shoe that turned on a wet floor.
    private static let squeak = Recipe(note: 88, level: -25, room: -11) { rate, hz, _ in
        let (up, down) = (Dsp.slide(hz * 0.94, hz * 1.34, 0.07), Dsp.slide(hz * 1.34, hz * 1.12, 0.09))
        let loud = [1, 0.38, 0.2, 0.07]
        return [
            Dsp.voice(
                rate, 0.19,
                pitch: { t in (t < 0.07 ? up(t) : down(t - 0.07)) * (1 + 0.016 * sin(Dsp.tau * 43 * t)) },
                level: Dsp.swell(0.18, 0.014, 0.08), harmonics: 4, loud: { loud[$1 - 1] })
        ]
    }

    /// The two halves of one clock in a wooden case, the second lower.
    private static func escapement(_ rate: Double, _ main: Double, _ random: Dsp.Random) -> Mono {
        var out = struck(
            rate, 0.2,
            [
                (main, 1, 0.03), (main * 1.63, 0.6, 0.022), (main * 2.41, 0.35, 0.014), (main * 0.27, 0.45, 0.06),
                (main * 0.16, 0.3, 0.07),
            ], attack: 0.0002)
        // The pallet touches, and a moment later the wheel is held.
        let touch = Dsp.puff(rate, random, seconds: 0.006, t60: 0.003, high: 2500)
        Dsp.mix(&out, touch, rate, gain: 0.5)
        Dsp.mix(&out, touch, rate, at: 0.011, gain: 0.25)
        return out
    }

    /// Something heavy comes to rest. What a phone can play of it is the wood.
    private static let thud = Recipe(note: 36, level: -16, room: -15) { rate, hz, random in
        var out = Dsp.voice(
            rate, 0.5, pitch: Dsp.slide(hz * 2.3, hz * 0.95, 0.09), level: { min(1, $0 / 0.003) * exp(-$0 / 0.085) },
            harmonics: 1, loud: { _, _ in 1 })
        Dsp.mix(&out, struck(rate, 0.3, [(hz * 2.9, 0.5, 0.16), (hz * 4.3, 0.3, 0.1), (hz * 7.1, 0.14, 0.05)]), rate)
        Dsp.mix(&out, Dsp.puff(rate, random, seconds: 0.12, t60: 0.07, low: 650), rate, gain: 1.1)
        return [out]
    }

    /// A scrap of a page, pressed down: it crackles, and then the hand is on it.
    private static let paper = Recipe(note: 60, level: -27, room: -16) { rate, _, random in
        let swell = Dsp.swell(0.15, 0.05, 0.08)
        var out = Dsp.breath(
            rate, 0.3, random, middle: Dsp.slide(5200, 2600, 0.14), level: { 0.35 * swell($0) }, width: 0.9)
        for _ in 0..<26 {
            let t60 = 0.002 + 0.004 * random.next()
            let band = 2200 + 4200 * random.next()
            let grain = Dsp.puff(rate, random, seconds: 0.008, t60: t60, band: (band, 1.4))
            let at = 0.13 * pow(random.next(), 0.8)
            Dsp.mix(&out, grain, rate, at: at, gain: 0.4 + 0.9 * random.next())
        }
        Dsp.mix(&out, Dsp.puff(rate, random, seconds: 0.07, t60: 0.035, low: 1100), rate, at: 0.12, gain: 1.5)
        return [out]
    }

    /// Wood that gives under a weight: it sticks and slips, quicker as it goes, and each slip knocks on the plank.
    private static let creak = Recipe(note: 60, level: -24, room: -11) { rate, hz, random in
        var out = Dsp.blank(rate, 0.95)
        let (by, knocks) = (hz / 262, Dsp.swell(0.8, 0.22, 0.26))
        let modes: [(f: Double, a: Double, t60: Double)] = [(395, 1, 0.05), (742, 0.8, 0.036), (1290, 0.55, 0.022), (2080, 0.3, 0.014)]
        var t = 0.01
        while t < 0.78 {
            let wander = 1 + 0.05 * (random.next() - 0.5)
            let partials = modes.map { mode -> Dsp.Partial in
                let f = mode.f * by * (1 + 0.12 * t) * wander
                let a = mode.a * knocks(t) * (0.6 + 0.4 * random.next())
                return Dsp.Partial(f: f, a: a, t60: mode.t60, attack: 0.0008, at: t)
            }
            Dsp.ring(&out, rate, partials)
            let quick = 34 + 62 * sin(.pi * min(1, t / 0.7) / 1.5)
            t += (1 + 0.22 * (random.next() - 0.5)) / quick
        }
        return [Dsp.filter(out, rate, .high, 200)]
    }

    /// Air that something large pushes aside, from one ear to the other.
    private static let whoosh = Recipe(note: 60, level: -23, room: -13) { rate, _, random in
        [0.22, 0.36].map { rise in
            Dsp.breath(
                rate, 0.72, random,
                middle: { t in
                    let s = sin(.pi * (t / 0.7))
                    return 340 + 1500 * (s * s)
                }, level: Dsp.swell(0.7, rise, 0.66 - rise), width: 0.85)
        }
    }

    /// It goes in, throws up a spray, and the air it took with it comes up again.
    private static let splash = Recipe(note: 60, level: -20, room: -10) { rate, _, random in
        (0..<2).map { _ in
            var out = Dsp.blank(rate, 1.3)
            Dsp.mix(&out, Dsp.puff(rate, random, seconds: 0.2, t60: 0.16, attack: 0.004, low: 900), rate, gain: 1.3)
            let spray = Dsp.breath(
                rate, 0.95, random, middle: Dsp.slide(3400, 1100, 0.7),
                level: { min(1, $0 / 0.035) * exp(-$0 / 0.2) }, width: 1.1)
            Dsp.mix(&out, spray, rate, at: 0.015, gain: 0.8)
            for _ in 0..<17 {
                let hz = 380 + 1100 * pow(random.next(), 1.6)
                let long = 0.022 + 0.05 * random.next()
                let drop = Dsp.voice(
                    rate, 4 * long, pitch: Dsp.slide(hz, hz * (1.25 + 0.5 * random.next()), 2 * long),
                    level: { min(1, $0 / 0.003) * exp(-$0 / long) }, harmonics: 1, loud: { _, _ in 1 })
                let at = 0.08 + 0.75 * pow(random.next(), 1.3)
                Dsp.mix(&out, drop, rate, at: at, gain: 0.07 + 0.16 * random.next())
            }
            return out
        }
    }

    /// Two low strings a fifth apart, bowed softly. They beat against each other a little.
    private static let drone = Recipe(note: 43, level: -25, room: -8) { rate, hz, _ in
        let level = Dsp.swell(2.6, 0.45, 1.6)
        func bow(_ f: Double, _ much: Double) -> Mono {
            // Its pitch never moves, so how loud each harmonic is is found once.
            let loud = (1...9).map { n in
                let off = Double(n) * f / 900
                return 1 / pow(Double(n), 1.15) / (1 + off * off)
            }
            return Dsp.voice(
                rate, 2.6, pitch: { _ in f }, level: { much * level($0) }, harmonics: 9, loud: { loud[$1 - 1] })
        }
        return [0.9988, 1.0012].map { by in
            var side = bow(hz * by, 1)
            Dsp.mix(&side, bow(hz * 1.4983 * (2 - by), 0.55), rate)
            return side
        }
    }
}
