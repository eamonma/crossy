// The floor's sound, as numbers: glazed clay on clay, made from sums and no recordings, the twin of
// apps/web/src/crews/floor/sound.ts. Every slab is one struck plate, a few tones that are not in tune with each
// other and gone in a tenth of a second, on the scale the party TV rings on (C D E G A). A run of slabs is
// thinned, so it is heard as a run and not as something breaking. Off until asked for. Pure.

import Foundation

public struct FloorSounds: Sendable {
    public struct Note: Equatable, Sendable {
        public let kind: Kind
        /// Which of its kind's notes, and how loud.
        public let note: Int
        public let loud: Float
    }

    public enum Kind: CaseIterable, Sendable {
        case slab, heavy, tick, small, bell

        /// A tone of a struck plate: how many times the note, how loud, and seconds to fade.
        private typealias Tone = (times: Double, loud: Double, fade: Double)
        private var made: (times: Double, seconds: Double, tones: [Tone], knock: Double, dull: Double) {
            switch self {
            case .slab: (1, 0.3, [(1, 1, 0.075), (1.73, 0.5, 0.05), (2.41, 0.3, 0.032), (3.6, 0.14, 0.018)], 0.24, 1500)
            case .heavy: (0.5, 0.5, [(1, 1, 0.11), (1.52, 0.55, 0.075), (2.35, 0.26, 0.04), (0.5, 0.5, 0.06)], 0.5, 700)
            // An animal, which is small and hollow.
            case .small: (2, 0.16, [(1, 1, 0.035), (1.61, 0.4, 0.02), (2.7, 0.16, 0.012)], 0.2, 2600)
            case .tick: (1.5, 0.07, [(1, 1, 0.014), (2.1, 0.25, 0.008)], 0.1, 2200)
            case .bell: (3, 0.95, [(1, 1, 0.24), (1.004, 0.6, 0.2), (2.74, 0.34, 0.1), (5.2, 0.12, 0.04)], 0.12, 3200)
            }
        }
        private static let scale = [523.25, 587.33, 659.26, 783.99, 880]
        /// The bell has one note.
        public var notes: Int { self == .bell ? 1 : Self.scale.count }

        /// One struck piece of clay: its tones, and the knock of the thing that struck it.
        public func wave(_ note: Int, rate: Double) -> [Float] {
            let made = made
            let pitch = Self.scale[self == .bell ? 3 : note % Self.scale.count] * made.times
            let count = Int(made.seconds * rate)
            let open = 1 - exp(-2 * .pi * made.dull / rate)
            var (low, dice) = (0.0, UInt64(note + 1) &* 0x9E37_79B9_7F4A_7C15)
            return (0..<count).map { i in
                let t = Double(i) / rate
                let v = made.tones.reduce(0) { $0 + $1.loud * exp(-t / $1.fade) * sin(2 * .pi * pitch * $1.times * t) }
                dice = dice &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
                let hiss = Double(dice >> 32) / Double(UInt32.max) * 2 - 1
                low += open * (hiss * exp(-t / 0.006) - low)
                let edge = min(1, t / 0.0012) * min(1, Double(count - 1 - i) / 400)
                return Float((v * 0.42 + low * made.knock * 2) * edge)
            }
        }
    }

    public var isOn: Bool
    private var last = -1.0
    /// The least time between two, in seconds.
    private static let apart = 0.028

    public init(isOn: Bool) { self.isOn = isOn }

    /// What is heard for what happened. `note` is a number of its own for whatever it happened to.
    public mutating func hear(_ told: FloorTold, note: Int, at time: Double) -> Note? {
        switch told {
        case .joint(let force): play(.slab, note, 0.16 + 0.35 * force, time)
        case .lifts, .turns: play(.slab, note, 0.3, time)
        case .night: play(.slab, note, 0.22, time)
        case .lands(let force): play(.heavy, note, 0.35 + 0.9 * force, time, apart: 0)
        case .table(let force): play(.heavy, 0, 0.6 * force, time, apart: 0)
        case .edge(let force): play(.heavy, 0, 0.6 * force, time, apart: 0.05)
        case .gives: play(.heavy, 0, 0.9, time, apart: 0.05)
        case .stuck: play(.heavy, 0, 0.5, time, apart: 0.05)
        case .climbs: play(.small, note, 0.25, time, apart: 0.02)
        case .bump(let force), .foot(let force): play(.small, note, 0.1 + 0.25 * force, time, apart: 0.02)
        case .plays: play(.tick, note, 0.16, time, apart: 0.045)
        case .button: play(.tick, 0, 0.3, time, apart: 0)
        case .still: nil
        }
    }
    /// One square goes in. Each person in a puzzle has a note of their own.
    public mutating func square(of person: Int, at time: Double) -> Note? { play(.tick, person, 0.16, time, apart: 0.045) }
    /// The bell rings.
    public mutating func ring(at time: Double) -> Note? { play(.bell, 0, 0.5, time, apart: 0) }

    private mutating func play(_ kind: Kind, _ note: Int, _ loud: Float, _ time: Double, apart: Double = apart) -> Note? {
        guard isOn, time - last >= apart else { return nil }
        last = time
        return Note(kind: kind, note: abs(note) % kind.notes, loud: loud)
    }
}
