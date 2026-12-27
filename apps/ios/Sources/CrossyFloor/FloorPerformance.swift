// The whole floor performs: every puzzle the crew ever solved, one after another in the order they were, each
// square in its person's colour, and at the end all of those squares together make one of the crew's animals.
// Pure: how each slab stands at a moment of it.

import Foundation

public struct FloorPerformance: Sendable {
    public struct Slab: Sendable {
        /// How much of its puzzle is in, and how far its colours have run together since.
        public let along: Float
        public let settled: Float
        /// How high it stands, and how far it has turned over.
        public let up: Float
        public let turn: Float
    }

    private let count: Int
    private let isCalm: Bool
    private var time: Float = 0
    /// 1 while it goes on, and quickly 0 once somebody touches the floor.
    private var strength: Float = 1
    public private(set) var isStopped = false
    /// When the playing starts, how long the row of them takes and how long each one, and when that is over.
    private let starts: Float = 1.05
    private let row: Float
    private let one: Float
    private let ends: Float
    /// Puzzles that have begun.
    public private(set) var begun = 0

    /// `isCalm` for less motion: nothing turns over, and the picture comes and goes.
    public init(count: Int, isCalm: Bool) {
        self.count = count
        self.isCalm = isCalm
        row = clamp(Float(count) * 0.32, 0.6, 8.6)
        one = count < 30 ? 2.5 : 1.9
        ends = isCalm ? 0.1 : starts + row + one + 0.25
    }

    var hasStarted: Bool { time > 0 }
    /// The puzzles are flat once the table is a fifth of its way up.
    private static let flatBy: Float = 5

    public mutating func stop() { isStopped = true }

    /// False once it is over.
    public mutating func step(_ dt: Float) -> Bool {
        time += dt
        if isStopped {
            strength = max(0, strength - dt * 3.6)
        } else {
            let now = Int(((time - starts) / row * Float(count)).rounded(.down)) + 1
            begun = min(count, max(begun, isCalm ? 0 : now))
        }
        return strength > 0 && time < ends + (makesPicture ? 3.5 : 0.4)
    }
    /// A picture wants enough slabs to be seen in.
    private var makesPicture: Bool { count >= 60 }
    /// How much of the last picture there is.
    public var picture: Float {
        guard makesPicture else { return 0 }
        let t = time - ends
        return smooth(0, 1, t) * (1 - smooth(2.6, 3.3, t)) * strength
    }

    /// `covered` is how far up the table is.
    public func slab(_ index: Int, covered: Float = 0) -> Slab {
        guard !isCalm else { return Slab(along: 1, settled: 1, up: 0, turn: 0) }
        let place = Float(index) / Float(max(1, count - 1))
        // First they turn over in one wave from the table, and come round with nothing on them.
        let turns = clamp((time - place * 0.62) / 0.62, 0, 1)
        let begins = starts + place * row
        let plays = clamp((time - begins) / one, 0, 1)
        let isBlank = turns > 0.5
        // Quick at first and slower near the end, as somebody solving is not.
        let along = isBlank ? 1 - pow(1 - plays, 1.6) : 1
        let rests = smooth(0, 0.5, time - begins - one)
        let bump = sin(.pi * clamp((time - begins) / 0.62, 0, 1))
        let free = strength * clamp(1 - covered * Self.flatBy, 0, 1)
        return Slab(
            along: 1 - (1 - along) * strength, settled: isBlank ? 1 - (1 - rests) * strength : 1,
            up: max(0, sin(.pi * turns) * 0.62 + bump * 0.2) * free,
            turn: turns < 1 ? smooth(0, 1, turns) * .pi * 2 * free : 0)
    }
}
