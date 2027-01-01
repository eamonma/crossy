// Sound made from arithmetic: a sample rate and numbers in, samples out. The twin of apps/web/src/sound/dsp.ts, operation
// for operation, so that a sound made here is the website's. Every sum is a Double and every sample a Float, as there.
// The loops go through buffers, since a debug build is slow at everything else.

import Foundation

typealias Mono = [Float]

/// One side, or both.
public struct ShowTone: Equatable, Sendable {
    public var sides: [[Float]]

    public init(_ sides: [[Float]]) { self.sides = sides }
    public var left: [Float] { sides[0] }
    public var right: [Float] { sides[sides.count - 1] }
}

enum Dsp {
    static let tau = 2 * Double.pi

    /// The hertz of a midi note.
    static func midi(_ note: Int) -> Double { 440 * pow(2, Double(note - 69) / 12) }

    static func blank(_ rate: Double, _ seconds: Double) -> Mono {
        Mono(repeating: 0, count: max(1, Int((rate * seconds).rounded(.up))))
    }

    /// A seeded random source (mulberry32), so every build of a sound is the same sound.
    final class Random {
        private var a: UInt32
        init(_ seed: Int) { a = UInt32(truncatingIfNeeded: seed) }
        func next() -> Double {
            a = a &+ 0x6d2b_79f5
            var t = a
            t = (t ^ (t >> 15)) &* (t | 1)
            t ^= t &+ (t ^ (t >> 7)) &* (t | 61)
            return Double(t ^ (t >> 14)) / 4_294_967_296
        }
    }

    // MARK: - Partials: the modes of a struck thing

    struct Partial {
        /// Hertz.
        let f: Double
        /// Linear amplitude.
        let a: Double
        /// Seconds to fall 60 dB.
        let t60: Double
        /// Seconds of rise; a struck thing has almost none.
        var attack = 0.0004
        /// Start, in seconds.
        var at = 0.0
    }

    /// Add decaying sines.
    static func ring(_ out: inout Mono, _ rate: Double, _ partials: [Partial]) {
        out.withUnsafeMutableBufferPointer { out in
            for p in partials where p.f < rate * 0.47 {
                let start = Int(p.at * rate)
                let attack = max(1 / rate, p.attack)
                let (k, w) = (6.908 / p.t60, tau * p.f / rate)
                var i = start
                while i < out.count {
                    let n = Double(i - start)
                    let t = n / rate
                    let decay = exp(-k * t)
                    if decay < 1e-5 { break }
                    let rise = 1 - exp(-t / attack)
                    out[i] = Float(Double(out[i]) + p.a * rise * decay * sin(w * n))
                    i += 1
                }
            }
        }
    }

    // MARK: - Noise and filters

    static func noise(_ rate: Double, _ seconds: Double, _ random: Random) -> Mono {
        var out = blank(rate, seconds)
        for i in out.indices { out[i] = Float(random.next() * 2 - 1) }
        return out
    }

    enum Filter { case low, high, band }

    /// One biquad (the Audio EQ Cookbook's).
    static func filter(_ input: Mono, _ rate: Double, _ kind: Filter, _ f: Double, _ q: Double = 0.707) -> Mono {
        let w0 = tau * min(f, rate * 0.45) / rate
        let (c, s) = (cos(w0), sin(w0))
        let alpha = s / (2 * q)
        let b: (Double, Double, Double) =
            switch kind {
            case .low: ((1 - c) / 2, 1 - c, (1 - c) / 2)
            case .high: ((1 + c) / 2, -(1 + c), (1 + c) / 2)
            case .band: (alpha, 0, -alpha)
            }
        let (a0, a1, a2) = (1 + alpha, -2 * c, 1 - alpha)
        var out = input
        var (x1, x2, y1, y2) = (0.0, 0.0, 0.0, 0.0)
        out.withUnsafeMutableBufferPointer { out in
            var i = 0
            while i < out.count {
                let x = Double(out[i])
                let fed = b.0 * x + b.1 * x1 + b.2 * x2
                let y = (fed - a1 * y1 - a2 * y2) / a0
                (x2, x1) = (x1, x)
                (y2, y1) = (y1, y)
                out[i] = Float(y)
                i += 1
            }
        }
        return out
    }

    /// Multiply by an envelope: a rise, then an exponential fall.
    static func shape(_ input: Mono, _ rate: Double, _ attack: Double, _ t60: Double) -> Mono {
        var out = input
        let k = 6.908 / t60
        for i in out.indices {
            let t = Double(i) / rate
            let rise = attack <= 0 ? 1 : min(1, t / attack)
            out[i] = Float(Double(out[i]) * rise * exp(-k * t))
        }
        return out
    }

    /// A filtered, shaped breath of noise: the contact in an impact, a mallet's felt.
    static func puff(
        _ rate: Double, _ random: Random, seconds: Double, t60: Double, attack: Double = 0, high: Double? = nil,
        low: Double? = nil, band: (Double, Double)? = nil
    ) -> Mono {
        var n = noise(rate, seconds, random)
        if let band { n = filter(n, rate, .band, band.0, band.1) }
        if let high { n = filter(n, rate, .high, high) }
        if let low { n = filter(n, rate, .low, low) }
        return shape(n, rate, attack, t60)
    }

    // MARK: - Voices

    typealias Curve = (Double) -> Double

    /// From nothing up in `rise` seconds and down in the last `fall` of `length`, both gently.
    static func swell(_ length: Double, _ rise: Double, _ fall: Double) -> Curve {
        { t in
            let up = sin(min(1, t / rise) * .pi / 2)
            let down = sin(min(1, max(0, (length - t) / fall)) * .pi / 2)
            return up * up * (down * down)
        }
    }
    /// From one to the other along `seconds`, as the ear hears it even.
    static func slide(_ from: Double, _ to: Double, _ seconds: Double) -> Curve {
        { from * pow(to / from, min(1, $0 / seconds)) }
    }

    /// A voice whose pitch moves, of harmonics that are each as loud as `loud` says of their hertz and number.
    static func voice(
        _ rate: Double, _ seconds: Double, pitch: Curve, level: Curve, harmonics: Int,
        loud: (_ hz: Double, _ n: Int) -> Double
    ) -> Mono {
        var out = blank(rate, seconds)
        var phase = 0.0
        out.withUnsafeMutableBufferPointer { out in
            var i = 0
            while i < out.count {
                let t = Double(i) / rate
                let hz = pitch(t)
                phase += tau * hz / rate
                var (sum, n) = (0.0, 1)
                while n <= harmonics, Double(n) * hz < rate * 0.45 {
                    sum += loud(Double(n) * hz, n) * sin(Double(n) * phase)
                    n += 1
                }
                out[i] = Float(sum * level(t))
                i += 1
            }
        }
        return out
    }

    /// Noise through a band that moves (a state variable filter, so it can).
    static func breath(
        _ rate: Double, _ seconds: Double, _ random: Random, middle: Curve, level: Curve, width: Double
    ) -> Mono {
        var out = noise(rate, seconds, random)
        var (low, band) = (0.0, 0.0)
        for i in out.indices {
            let t = Double(i) / rate
            let f = 2 * sin(.pi * min(middle(t), rate / 7) / rate)
            low += f * band
            band += f * (Double(out[i]) - low - width * band)
            out[i] = Float(band * level(t))
        }
        return out
    }

    // MARK: - Assembly

    static func mix(_ out: inout Mono, _ sound: Mono, _ rate: Double, at: Double = 0, gain: Double = 1) {
        let start = Int(at * rate)
        let count = min(sound.count, out.count - start)
        var i = 0
        while i < count {
            out[start + i] = Float(Double(out[start + i]) + Double(sound[i]) * gain)
            i += 1
        }
    }

    static func peak(_ sides: [Mono]) -> Double {
        sides.reduce(0) { most, side in side.reduce(most) { max($0, Double(abs($1))) } }
    }

    /// Scale to a peak, fade the last few milliseconds to nothing, and trim trailing silence.
    static func finish(_ sides: [Mono], _ rate: Double, peak: Double = 0.9) -> [Mono] {
        let now = self.peak(sides)
        let g = now > 0 ? peak / now : 1
        var last = 0
        for side in sides {
            var i = side.count - 1
            while i > last {
                if Double(abs(side[i])) * g > 0.0004 {
                    last = i
                    break
                }
                i -= 1
            }
        }
        let end = min(sides[0].count, last + Int(rate * 0.02))
        let fade = min(end, Int(rate * 0.012))
        return sides.map { side in
            var out = side[0..<end].map { Float(Double($0) * g) }
            for i in 0..<fade { out[end - 1 - i] = Float(Double(out[end - 1 - i]) * (Double(i) / Double(fade))) }
            return out
        }
    }

    /// The loudness of a sound's loudest stretch: the RMS of its loudest tenth of a second, both ears averaged, in dB
    /// below full scale.
    static func loudest(_ sides: [Mono], _ rate: Double) -> Double {
        let length = sides[0].count
        let window = max(1, min(length, Int(rate * 0.1)))
        // Added up once, so that each stretch is a difference.
        var sums = [Double](repeating: 0, count: length + 1)
        for i in 0..<length {
            sums[i + 1] = sides.reduce(sums[i]) { $0 + Double($1[i]) * Double($1[i]) }
        }
        var best = 0.0
        for i in stride(from: 0, through: length - window, by: max(1, window / 4)) {
            best = max(best, (sums[i + window] - sums[i]) / Double(window * sides.count))
        }
        return 10 * log10(best + 1e-12)
    }
}
