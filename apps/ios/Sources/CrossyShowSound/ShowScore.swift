// All that is heard of one show, as one sound from its first moment until its last chord has rung out. Sounds started
// one by one would drift from each other, so they are put together before the show begins and started once. Loudness is
// the website's (apps/web/src/art/ending/sound/outlet.ts and speaker.ts).

import Accelerate
import CrossyProtocol
import CrossyStage
import Foundation

public struct ShowScore: Sendable {
    public let rate: Double
    public let sound: ShowTone
    /// When the first of it is heard, in seconds from the show's first moment.
    public let begins: Double
    /// When the chord that it comes home on is, in seconds.
    public let home: Double

    private struct Line: Hashable {
        let sound: StageSound
        let note: Int?
    }

    private static let loud = 0.9
    /// The chord is under everything that went before it, in dB.
    private static let homeLoud = -4.0

    /// `chord` is what a show comes home on, `landing` of the finish's piece. Without it that is silent.
    public init(_ show: StageShow, rate: Double, chord: ShowTone?) {
        let heard = show.sounds
        let lines = Array(Set(heard.compactMap { one in one.sound.map { Line(sound: $0, note: one.note) } }))
        let made = Made(count: lines.count)
        DispatchQueue.concurrentPerform(iterations: lines.count) { i in
            made.keep(ShowKit.sound(lines[i].sound, note: lines[i].note, rate: rate), at: i)
        }
        let tones = Dictionary(uniqueKeysWithValues: zip(lines, made.tones))
        self.init(heard, rate: rate) { one in
            one.sound.flatMap { tones[Line(sound: $0, note: one.note)] } ?? chord
        }
    }

    init(_ heard: [StageShow.Heard], rate: Double, tone: (StageShow.Heard) -> ShowTone?) {
        func start(_ one: StageShow.Heard) -> Int { Int((one.at / 1000 * rate).rounded()) }
        let all = heard.compactMap { one in tone(one).map { (one, $0) } }
        let walls = ShowRoom.response(rate)
        let tail = walls.left.count
        let length = all.map { one, tone in start(one) + tone.left.count + (one.sound == nil ? 0 : tail) }.max() ?? 1
        var dry = [[Float]](repeating: [Float](repeating: 0, count: length), count: 2)
        var sent = dry
        for (one, tone) in all {
            let gain = Self.loud * (one.sound == nil ? pow(10, Self.homeLoud / 20) : 1)
            for (ear, side) in [tone.left, tone.right].enumerated() {
                Self.add(side, to: &dry[ear], at: start(one), gain)
                guard let sound = one.sound else { continue }
                let room = pow(10, (ShowKit.recipe(sound).room + ShowRoom.back) / 20)
                Self.add(side, to: &sent[ear], at: start(one), Self.loud * room)
            }
        }
        if all.contains(where: { $0.0.sound != nil }) {
            let level = ShowRoom.level(walls, rate)
            for (ear, wall) in [walls.left, walls.right].enumerated() {
                Self.add(ShowRoom.convolved(sent[ear], wall), to: &dry[ear], at: 0, level)
            }
        }
        self.rate = rate
        sound = ShowTone(dry)
        begins = (heard.map(\.at).min() ?? 0) / 1000
        home = (heard.last?.at ?? 0) / 1000
    }

    /// The finish's piece from its landing on. What is left of the chord before is 19 dB under it there, and goes.
    public static func landing(of piece: ShowTone, at ms: Int, rate: Double) -> ShowTone {
        let rise = Int((0.006 * rate).rounded())
        let from = Int((Double(ms) / 1000 * rate).rounded()) - rise
        return ShowTone(piece.sides.map { side in
            var cut = Array(side.dropFirst(from))
            for i in 0..<min(rise, cut.count) { cut[i] *= Float(Double(i) / Double(rise)) }
            return cut
        })
    }

    private static func add(_ sound: [Float], to all: inout [Float], at: Int, _ gain: Double) {
        let count = min(sound.count, all.count - at)
        guard count > 0 else { return }
        all.withUnsafeMutableBufferPointer { all in
            let to = all.baseAddress! + at
            vDSP_vsma(sound, 1, [Float(gain)], to, 1, to, 1, vDSP_Length(count))
        }
    }

    /// Each made on a thread of its own.
    private final class Made: @unchecked Sendable {
        // @unchecked: `all` is read and written under the lock.
        private let lock = NSLock()
        private var all: [ShowTone?]
        init(count: Int) { all = Array(repeating: nil, count: count) }
        func keep(_ tone: ShowTone, at i: Int) { lock.withLock { all[i] = tone } }
        var tones: [ShowTone] { lock.withLock { all.map { $0! } } }
    }
}
