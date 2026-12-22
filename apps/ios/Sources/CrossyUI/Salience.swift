// What the board does when your clue names another clue (design/solve/SALIENCE.md): friends'
// marks and the stickers step back by half, and the entries it names come forward, for as long as
// you are on the clue. Values only, pinned by vectors/salience, with the time passed in:
//
// - `Salience`: the board's facts in, the squares that stay forward out, or nil at rest.
// - `SalienceClock`: told what the board wants and when, it says how far back the board is.
// - `SalienceState`: the clock with the entries last linked, which is all a board keeps.
//
// None of it knows a room, a store or a view, so a small made-up board can run on it. The board
// paints it (CrossyGridView). A call's duck (BoardDuck) is separate, and nothing here changes it.

import Foundation

/// The board as it stands, for the decision.
public struct SalienceFacts: Equatable, Sendable {
    /// The setting (Y4).
    public var isOn: Bool
    /// A live board in an ongoing game (Y3).
    public var isLive: Bool
    /// The viewer's square and word; nil on a board drawn without a cursor (Y3).
    public var cell: Int?
    public var word: Set<Int>
    /// The squares of the entries the viewer's clue names (D26).
    public var linked: Set<Int>
    /// Whether another person's cursor is on the board.
    public var hasFriends: Bool
    /// The squares a call to the room is marking (Y6, Y17).
    public var called: Set<Int>

    public init(
        isOn: Bool = true, isLive: Bool, cell: Int?, word: Set<Int>, linked: Set<Int>,
        hasFriends: Bool, called: Set<Int> = []
    ) {
        self.isOn = isOn
        self.isLive = isLive
        self.cell = cell
        self.word = word
        self.linked = linked
        self.hasFriends = hasFriends
        self.called = called
    }

    /// What the clock is told: whether the rule is at work here at all (Y3, Y4), and whether the
    /// board has something to make room for and someone to make it from (Y2, Y5).
    public var ask: SalienceAsk {
        SalienceAsk(
            applies: isOn && isLive && cell != nil, wants: !linked.isEmpty && hasFriends)
    }
}

public struct SalienceAsk: Equatable, Sendable {
    public var applies: Bool
    public var wants: Bool

    public init(applies: Bool, wants: Bool) {
        self.applies = applies
        self.wants = wants
    }
}

/// The squares that stay forward on a board that has stepped back (Y6).
public struct Salience: Equatable, Sendable {
    /// How much of its strength a layer that steps back gives up (Y9).
    public static let stepBack: Double = 0.5

    public let cell: Int
    public let word: Set<Int>
    /// The linked entries and a call's marks.
    public let asks: Set<Int>
    /// What was linked, on a board still waiting to come forward (Y14).
    public let kept: Set<Int>

    /// What a stepped-back board keeps forward, or nil for a board at rest. `leaving` is the
    /// squares that were linked, while the board waits to come forward.
    public static func decide(_ facts: SalienceFacts, leaving: Set<Int>? = nil) -> Salience? {
        let ask = facts.ask
        guard ask.applies, let cell = facts.cell, ask.wants || leaving != nil else { return nil }
        return Salience(
            cell: cell, word: facts.word, asks: facts.linked.union(facts.called),
            kept: leaving ?? [])
    }

    /// A square's place on a stepped-back board.
    public enum Place: Equatable, Sendable {
        /// The viewer's square or word.
        case own
        case asks
        case kept
        /// One whose marks step back.
        case rest
    }

    public func place(_ square: Int) -> Place {
        if square == cell { return .own }
        if asks.contains(square) { return .asks }
        if word.contains(square) { return .own }
        return kept.contains(square) ? .kept : .rest
    }

    /// How much a mark on one square gives up.
    public func yield(_ square: Int) -> Double {
        place(square) == .rest ? Self.stepBack : 0
    }

    /// How much a mark covering several squares gives up: nothing only when all are forward (Y6).
    public func yield(covering squares: Set<Int>) -> Double {
        squares.allSatisfy { place($0) != .rest } ? 0 : Self.stepBack
    }
}

/// When the board steps back and comes forward (Y12 to Y16).
public struct SalienceClock: Equatable, Sendable {
    /// How long an answer must stand before the board changes (Y12).
    public static let wait: TimeInterval = 0.3
    /// The two legs (Y13). Neither is longer than the wait, so none is cut short by the next.
    public static let stepping: TimeInterval = 0.2
    public static let returning: TimeInterval = 0.25

    /// At rest, on the way back, stepped back, on the way forward.
    public enum Stage: Equatable, Sendable { case forward, stepping, back, returning }

    private var ask = SalienceAsk(applies: false, wants: false)
    /// When `ask` last changed.
    private var since: TimeInterval = 0
    private var isBack = false
    /// When `isBack` last changed; nil at rest with no leg behind it (Y15).
    private var turnedAt: TimeInterval?

    public init() {}

    /// Tell the clock what the board wants. Saying the same thing again changes nothing.
    public mutating func tell(_ told: SalienceAsk, at now: TimeInterval) {
        settle(at: now)
        guard told.applies else {
            // It stopped applying: the board is whole at once, with no wait and no leg (Y15).
            if ask.applies { self = SalienceClock() }
            return
        }
        guard told != ask else { return }
        ask = told
        since = now
    }

    /// Take an answer that has stood long enough (Y12).
    public mutating func settle(at now: TimeInterval) {
        guard let turn, now >= turn else { return }
        isBack = ask.wants
        turnedAt = turn
    }

    /// When a standing answer turns the board, or nil when it already has.
    private var turn: TimeInterval? {
        ask.applies && ask.wants != isBack ? since + Self.wait : nil
    }

    /// Where the board stands. Under Reduce Motion each leg is a cut (Y16).
    public func stage(at now: TimeInterval, reduceMotion: Bool) -> Stage {
        var clock = self
        clock.settle(at: now)
        if let end = clock.legEnd(reduceMotion: reduceMotion), now < end {
            return clock.isBack ? .stepping : .returning
        }
        return clock.isBack ? .back : .forward
    }

    /// How far back the board is: 0 at rest, 1 stepped back. Down easing out, up easing in and
    /// out (Y13).
    public func level(at now: TimeInterval, reduceMotion: Bool) -> Double {
        var clock = self
        clock.settle(at: now)
        switch clock.stage(at: now, reduceMotion: reduceMotion) {
        case .forward: return 0
        case .back: return 1
        case .stepping:
            let left = 1 - (now - (clock.turnedAt ?? now)) / Self.stepping
            return 1 - left * left * left
        case .returning:
            let t = (now - (clock.turnedAt ?? now)) / Self.returning
            return 1 - t * t * (3 - 2 * t)
        }
    }

    /// Whether a leg is under way, so the board draws frames for it.
    public func isMoving(at now: TimeInterval, reduceMotion: Bool) -> Bool {
        switch stage(at: now, reduceMotion: reduceMotion) {
        case .stepping, .returning: return true
        case .forward, .back: return false
        }
    }

    /// When the stage next changes, or nil until the clock is told something new.
    public func nextChange(after now: TimeInterval, reduceMotion: Bool) -> TimeInterval? {
        var clock = self
        clock.settle(at: now)
        return [clock.turn, clock.legEnd(reduceMotion: reduceMotion)]
            .compactMap { $0 }.filter { $0 > now }.min()
    }

    private func legEnd(reduceMotion: Bool) -> TimeInterval? {
        guard !reduceMotion else { return nil }
        return turnedAt.map { $0 + (isBack ? Self.stepping : Self.returning) }
    }
}

/// What a board keeps between renders: the clock, and the entries last linked, which stay forward
/// while it waits (Y14).
public struct SalienceState: Equatable, Sendable {
    public private(set) var clock = SalienceClock()
    private var lastLinked: Set<Int> = []

    public init() {}

    public mutating func tell(_ facts: SalienceFacts, at now: TimeInterval) {
        clock.tell(facts.ask, at: now)
        if !facts.linked.isEmpty { lastLinked = facts.linked }
    }

    /// The squares that stay forward right now, or nil at rest. It reads the facts as they are,
    /// told or not, so new entries come forward in the frame the cursor moves (Y14) and nothing
    /// is left behind when the rule stops applying (Y15).
    public func salience(
        _ facts: SalienceFacts, at now: TimeInterval, reduceMotion: Bool
    ) -> Salience? {
        guard clock.stage(at: now, reduceMotion: reduceMotion) != .forward else { return nil }
        return Salience.decide(facts, leaving: facts.ask.wants ? nil : lastLinked)
    }
}
