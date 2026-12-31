// The months of a floor. At rest nothing says when a puzzle was solved. Under a slow hand the lights go down on every
// puzzle but those of one month: the one of the puzzle under the crystal, or the one the table's rim stands at. Only light
// tells them apart, and only how much of it there is: no line, and no colour that is not the puzzles' own. Pure.

import Foundation
import simd

public struct FloorRings: Sendable {
    /// Every number there is to be settled by a hand. A debug build changes them on the phone (RingsPanel).
    public struct Numbers: Codable, Equatable, Sendable {
        /// The crystal goes slower than this, in points a second, for so many seconds, and its month shows. A hand that
        /// has come down and has not moved rests for longer, since it may only be pressing something.
        public var slow: Float = 150
        public var slowFor: Float = 0.16
        public var rest: Float = 0.42
        /// Faster than this it is thrown, and there is none at once.
        public var fast: Float = 620
        /// The same for the rim, in turns a second. It is turned to look back, so nearly any turning is slow.
        public var rimSlow: Float = 1.1
        public var rimFast: Float = 2.2
        /// Seconds another month is under the hand before that one shows, so that none flickers past.
        public var changes: Float = 0.1
        /// Seconds a month stays once the hand has gone.
        public var lingers: Float = 0.5
        /// Seconds the light takes to go down and to come back. Twice as quick for a hand that is about something else.
        public var comes: Float = 0.2
        public var goes: Float = 0.3
        /// How much light the other puzzles keep, how much the ground and the table do, and how much more the month has.
        public var others = Pair(day: 0.24, night: 0.3)
        public var ground = Pair(day: 0.62, night: 0.7)
        public var month = Pair(day: 1, night: 1.35)
        /// The light the month has besides, of no colour and the same at every place: by night the lamp is far from most.
        public var even = Pair(day: 0.12, night: 0.3)
        /// How large the month's name is, in points.
        public var name: Float = 44
        /// Whether the crystal has to be off the table. Else a hand that rests on it there has the last month too.
        public var isLifted = false
        /// For whoever has never seen a month: how much faster still counts as slow, and how much longer it stays.
        public var firstSlow: Float = 1.5
        public var firstLingers: Float = 2.5

        public struct Pair: Codable, Equatable, Sendable {
            public var day: Float
            public var night: Float
            public init(day: Float, night: Float) { (self.day, self.night) = (day, night) }
            func at(_ isDark: Bool) -> Float { isDark ? night : day }
        }
        public init() {}
        public static let own = Numbers()
    }

    /// What a hand is at now.
    enum Hand {
        case none
        /// It is for something else, or the crystal is thrown: whatever shows goes at once.
        case other
        /// On the crystal, over a puzzle of this month, going at so many points a second. `isBusy` while an animal gets up
        /// on it.
        case crystal(Int?, speed: Float, isBusy: Bool)
        /// On the table, which stands at this month, and its rim goes at so many turns a second.
        case table(Int?, speed: Float)
    }

    public var numbers = Numbers.own
    /// Which month each slab's puzzle was solved in, counted from any. Nil while that is not known.
    public private(set) var months: [Int?]
    /// The one that has the light. Nil from the moment it begins to go.
    public private(set) var month: Int?
    /// How far the light is down, 0 to 1, and how much each slab is of the month, 0 to 1.
    public private(set) var down: Float = 0
    private var share: [Float]
    private var isSettled = true
    /// Whoever this is has never seen a month, until one has come and gone.
    public internal(set) var isNew = false

    /// The hand that is there now has moved. How long it has been slow, which other month is under it and for how long, how
    /// long the month still stays, and how fast the rim goes, evened out: a finger is not told of at every step.
    var hasMoved = false
    private var slowly: Float = 0
    private var next: (month: Int, since: Float)?
    private var stays: Float = 0
    private(set) var rim: Float = 0
    /// It goes at once.
    private var isCut = false
    /// Shown for somebody with no hand on it.
    private var asked: Int?
    /// There is more than one to be told apart.
    private var areMany = false

    init(count: Int) {
        months = [Int?](repeating: nil, count: count)
        share = [Float](repeating: 0, count: count)
    }

    mutating func set(_ months: [Int?]) {
        guard months != self.months, months.count == share.count else { return }
        self.months = months
        areMany = Set(months.compactMap { $0 }).count > 1
        isSettled = false
        if !areMany { (month, down, asked, next) = (nil, 0, nil, nil) }
    }
    mutating func show(_ month: Int?) {
        asked = areMany ? month : nil
        if asked == nil { stays = 0 }
    }
    /// A hand comes. What it does from here on is its own.
    mutating func handComes() { (hasMoved, slowly, asked, rim) = (false, 0, nil, 0) }
    mutating func handMoves() {
        // It rested before it went, which says nothing of how it goes.
        if !hasMoved, month == nil { slowly = 0 }
        hasMoved = true
    }
    mutating func turns(by radians: Float, _ dt: Float) { rim = ease(rim, to: abs(radians) / (2 * .pi) / dt, rate: 20, dt) }

    /// Whether anything of it still moves, or is waited for.
    mutating func step(_ dt: Float, _ hand: Hand, told: inout [FloorTold]) -> Bool {
        guard areMany else { return false }
        var waits = false
        switch hand {
        case .other: leave(atOnce: true)
        case .none:
            slowly = 0
            next = nil
            if let asked {
                if month != asked { light(asked) }
            } else if month != nil {
                stays -= dt
                waits = stays > 0
                if !waits { leave(atOnce: false) }
            }
        case .crystal(let on, let speed, let isBusy):
            let slow = numbers.slow * (isNew ? numbers.firstSlow : 1)
            waits = follow(isBusy && month == nil ? nil : on, speed, slow: slow, fast: numbers.fast, dt, &told)
        case .table(let on, let speed): waits = follow(on, speed, slow: numbers.rimSlow, fast: numbers.rimFast, dt, &told)
        }
        return fade(dt) || waits
    }

    /// Under a hand that is on this month. Whether another may still come of it if it only keeps still.
    private mutating func follow(
        _ on: Int?, _ speed: Float, slow: Float, fast: Float, _ dt: Float, _ told: inout [FloorTold]
    ) -> Bool {
        if speed > fast {
            leave(atOnce: true)
            return false
        }
        stays = isNew ? numbers.firstLingers : numbers.lingers
        guard let now = month else {
            slowly = speed < slow && on != nil ? slowly + dt : 0
            guard let on, slowly >= (hasMoved ? numbers.slowFor : numbers.rest) else { return slowly > 0 }
            light(on)
            told.append(.month)
            return false
        }
        // Between two puzzles it keeps the one it had.
        guard let on, on != now else {
            next = nil
            return false
        }
        let since = next?.month == on ? next!.since + dt : dt
        next = (on, since)
        guard since >= numbers.changes else { return true }
        light(on)
        told.append(.month)
        return false
    }
    private mutating func light(_ month: Int) {
        (self.month, next, isCut, isSettled) = (month, nil, false, false)
        if down == 0 { share = months.map { $0 == month ? 1 : 0 } }
    }
    private mutating func leave(atOnce: Bool) {
        (slowly, next, stays, asked) = (0, nil, 0, nil)
        isCut = isCut || atOnce
        guard month != nil else { return }
        month = nil
        // One that was only beginning has not been seen.
        if down > 0.9 { isNew = false }
    }
    /// Three times a rate is as good as all the way there, so each of the seconds is three of them.
    private mutating func fade(_ dt: Float) -> Bool {
        let to: Float = month == nil ? 0 : 1
        if down != to {
            down = ease(down, to: to, rate: 3 / max(0.01, to > 0 ? numbers.comes : numbers.goes * (isCut ? 0.5 : 1)), dt)
            if abs(down - to) < 0.004 { down = to }
        }
        if let month, !isSettled {
            isSettled = true
            for index in share.indices {
                let to: Float = months[index] == month ? 1 : 0
                guard share[index] != to else { continue }
                share[index] = ease(share[index], to: to, rate: 3 / max(0.01, numbers.comes), dt)
                if abs(share[index] - to) < 0.004 { share[index] = to } else { isSettled = false }
            }
        }
        return down != to || (month != nil && !isSettled)
    }

    /// How much light a slab has, against what it has at rest; how much of its own colour it shows for being of the month; and
    /// how much light the ground has.
    func light(_ index: Int, _ isDark: Bool) -> Float {
        1 + down * (mix(numbers.others.at(isDark), numbers.month.at(isDark), share[index]) - 1)
    }
    func colour(_ index: Int) -> Float { down * share[index] }
    func ground(_ isDark: Bool) -> Float { 1 - down * (1 - numbers.ground.at(isDark)) }
}

extension FloorWorld {
    /// Which month each slab's puzzle was solved in, in the plan's order.
    public mutating func setMonths(_ months: [Int?]) { rings.set(months) }
    /// Whoever this is has never seen one.
    public mutating func setMonthsNew(_ isNew: Bool) { rings.isNew = isNew }
    public mutating func setMonths(by numbers: FloorRings.Numbers) { rings.numbers = numbers }
    /// One month without a hand, until there is one. Nil for none.
    public mutating func showMonth(_ month: Int?) { rings.show(month) }

    /// How much light a slab has while a month shows, over what the ground has then (`dim`).
    public func ringLight(_ index: Int) -> Float { rings.down == 0 ? 1 : rings.light(index, isDark) / rings.ground(isDark) }
    /// How much of its own colour it shows for being of the month, 0 to 1, and the light it has for that alone.
    public func ringColour(_ index: Int) -> Float { rings.colour(index) }
    public func ringEven(_ index: Int) -> Float { rings.colour(index) * rings.numbers.even.at(isDark) }

    mutating func stepRings(_ dt: Float) -> Bool { rings.step(dt, ringHand, told: &told) }
    private var ringHand: FloorRings.Hand {
        if held != nil || takes != nil || hockey != nil || playing != nil || mallets?.isPressed == true { return .other }
        let points = simd_length(crystal.speed) * camera.scale
        if turning.isInHand {
            return .table(shown > 0 ? rings.months[shown - 1] : nil, speed: rings.rim)
        }
        guard crystal.hold != nil else { return points > rings.numbers.fast ? .other : .none }
        if crystal.isOnTable {
            // Caught on its way down it goes on down, and nobody rests on it.
            guard !rings.numbers.isLifted, !crystal.isLanding else { return .none }
            return .table(rings.months.last ?? nil, speed: 0)
        }
        return .crystal(
            slab(at: crystal.at).flatMap { rings.months[$0] }, speed: points, isBusy: rider.map { herd[$0].up < 0.95 } ?? false)
    }
}
