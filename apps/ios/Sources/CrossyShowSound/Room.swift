// The small room that a show's sounds are in, as the website has it: the same walls (apps/web/src/sound/dsp.ts,
// `roomResponse`), and a convolver that levels them as a browser's does.

import Accelerate
import Foundation

public enum ShowRoom {
    private static let walls = (t60: 0.42, low: 6200.0, preDelay: 0.006, early: 0.5, seed: 20_261_231)
    /// How much louder it comes back than it goes, in dB.
    static let back = 6.0

    /// What comes back of one click: a short pre-delay, a few early reflections, and a tail of noise that darkens as it
    /// dies. Of unit energy.
    public static func response(_ rate: Double) -> ShowTone {
        let seconds = walls.t60 * 1.15 + walls.preDelay
        func make(_ seed: Int) -> Mono {
            let random = Dsp.Random(seed)
            var tail = Dsp.blank(rate, seconds)
            let k = 6.908 / walls.t60
            let pre = Int(walls.preDelay * rate)
            for i in pre..<tail.count {
                let t = Double(i - pre) / rate
                // Density builds over the first 40 ms, the way a room's does.
                tail[i] = Float((random.next() * 2 - 1) * exp(-k * t) * min(1, t / 0.04))
            }
            for _ in 0..<6 {
                let at = pre + Int((0.004 + random.next() * 0.03) * rate)
                if at < tail.count {
                    tail[at] = Float(Double(tail[at]) + (random.next() > 0.5 ? 1 : -1) * walls.early)
                }
            }
            // Brighter early, darker late: a crossfade between two lowpasses.
            let (dark, bright) = (
                Dsp.filter(tail, rate, .low, walls.low * 0.55), Dsp.filter(tail, rate, .low, walls.low)
            )
            for i in tail.indices {
                let x = min(1, Double(i) / rate / (walls.t60 * 0.5))
                tail[i] = Float(Double(bright[i]) * (1 - x) + Double(dark[i]) * x)
            }
            return Dsp.filter(tail, rate, .high, 180)
        }
        let (l, r) = (make(walls.seed), make(walls.seed + 7919))
        let energy = l.reduce(0) { $0 + Double($1) * Double($1) }
        let g = 1 / (energy > 0 ? energy : 1).squareRoot()
        return ShowTone([l, r].map { side in side.map { Float(Double($0) * g) } })
    }

    /// A browser levels a room by its power before anything sounds in it (Web Audio, ConvolverNode, `normalize`).
    static func level(_ room: ShowTone, _ rate: Double) -> Double {
        let count = room.sides.reduce(0) { $0 + $1.count }
        let energy = room.sides.joined().reduce(0) { $0 + Double($1) * Double($1) }
        return 0.00125 * 44_100 / rate / max(0.000125, (energy / Double(count)).squareRoot())
    }

    /// `sound` as it comes back from walls that answer a click with `room`, as long as both together.
    static func convolved(_ sound: Mono, _ room: Mono) -> Mono {
        let length = sound.count + room.count - 1
        let log = vDSP_Length(ceil(log2(Double(max(4, length)))))
        let size = 1 << Int(log)
        guard let setup = vDSP_create_fftsetup(log, FFTRadix(kFFTRadix2)) else { return [] }
        defer { vDSP_destroy_fftsetup(setup) }
        let half = size / 2
        func spectrum(_ of: Mono) -> (re: [Float], im: [Float]) {
            var (re, im) = ([Float](repeating: 0, count: half), [Float](repeating: 0, count: half))
            let padded = of + [Float](repeating: 0, count: size - of.count)
            re.withUnsafeMutableBufferPointer { re in
                im.withUnsafeMutableBufferPointer { im in
                    var split = DSPSplitComplex(realp: re.baseAddress!, imagp: im.baseAddress!)
                    padded.withUnsafeBytes {
                        vDSP_ctoz($0.bindMemory(to: DSPComplex.self).baseAddress!, 2, &split, 1, vDSP_Length(half))
                    }
                    vDSP_fft_zrip(setup, &split, 1, log, FFTDirection(kFFTDirection_Forward))
                }
            }
            return (re, im)
        }
        var (a, b) = (spectrum(sound), spectrum(room))
        // The first of each is two numbers that have no other half: what does not move, and what moves fastest.
        let ends = (a.re[0] * b.re[0], a.im[0] * b.im[0])
        var out = [Float](repeating: 0, count: size)
        a.re.withUnsafeMutableBufferPointer { ar in
            a.im.withUnsafeMutableBufferPointer { ai in
                b.re.withUnsafeMutableBufferPointer { br in
                    b.im.withUnsafeMutableBufferPointer { bi in
                        var one = DSPSplitComplex(realp: ar.baseAddress!, imagp: ai.baseAddress!)
                        var other = DSPSplitComplex(realp: br.baseAddress!, imagp: bi.baseAddress!)
                        vDSP_zvmul(&one, 1, &other, 1, &one, 1, vDSP_Length(half), 1)
                        (one.realp[0], one.imagp[0]) = ends
                        vDSP_fft_zrip(setup, &one, 1, log, FFTDirection(kFFTDirection_Inverse))
                        out.withUnsafeMutableBytes {
                            vDSP_ztoc(&one, 1, $0.bindMemory(to: DSPComplex.self).baseAddress!, 2, vDSP_Length(half))
                        }
                    }
                }
            }
        }
        // Each of the two ways there doubles it, and the way back is longer by its size.
        var scale = 1 / Float(4 * size)
        vDSP_vsmul(out, 1, &scale, &out, 1, vDSP_Length(size))
        return Array(out[0..<length])
    }
}
