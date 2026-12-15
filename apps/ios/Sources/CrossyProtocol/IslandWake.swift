// The island's wake rules (the Quarters Live Activity, owner ruling 2026-12-14): Crosstopher
// sits asleep in the island and wakes for a beat when something happens in the room the person
// left, then sleeps again. Which event wakes him, for how long, what wins when two overlap, and
// that each milestone fires once per game all live here, pure: content-states and instants in,
// the moment out. IslandWakeTests pins every rule headlessly.
//
// The beats and their lengths: a join 8 s, half and three quarters 10 s each, the finish 15 s.
// A higher beat takes over a lower one; a lower beat arriving while a higher one is awake is
// spent without waking him; the same beat again restarts the window. Each milestone fires once
// per game: an erase back under half and a refill never wakes him twice, and crossing both
// quarters in one push wakes him for three quarters alone. The finish runs from the
// completion stamp, not from when the push landed, so a finish seen late does not wake him
// (the board's finish wake has the same rule: a finish seen live). An abandoned room puts him
// to sleep. A join is a connected puck this game has never shown; a member coming back from
// away is a return, not a join.
//
// The memory is per game, not per activity: the island ends when the person returns to the room
// and starts again when they leave, so the app seeds the memory at each start with what the
// person saw in the room, and only what happens while they are away can wake him. A render with
// no memory for its game seeds one silently: no history, no beats.
//
// A render is the only clock the island has. He wakes on the render a push causes and sleeps on
// the first render after the beat's end; the widget cannot schedule that render itself.

import Foundation

/// One event that wakes him, ordered by rank: a later case outranks an earlier one.
public enum IslandBeat: String, Sendable, Hashable, Codable, CaseIterable, Comparable {
    case join
    case half
    case threeQuarters
    case finish

    /// How long he stays awake for this beat.
    public var seconds: TimeInterval {
        switch self {
        case .join: 8
        case .half, .threeQuarters: 10
        case .finish: 15
        }
    }

    private var rank: Int {
        switch self {
        case .join: 0
        case .half: 1
        case .threeQuarters: 2
        case .finish: 3
        }
    }

    public static func < (lhs: IslandBeat, rhs: IslandBeat) -> Bool { lhs.rank < rhs.rank }
}

/// One game's wake memory: who the island has seen, which milestones have fired, and the beat he
/// is awake for, if any.
public struct IslandWake: Sendable, Hashable, Codable {
    /// A beat and when it ends. `initial` names who joined, for a join; nil otherwise.
    public struct Moment: Sendable, Hashable, Codable {
        public let beat: IslandBeat
        public let initial: String?
        public let until: Date

        public init(beat: IslandBeat, initial: String?, until: Date) {
            self.beat = beat
            self.initial = initial
            self.until = until
        }
    }

    /// Every puck identity this game has shown, connected or away.
    public private(set) var seen: Set<String> = []
    /// The milestones already spent for this game (half, three quarters, the finish).
    public private(set) var fired: Set<IslandBeat> = []
    /// The latest beat, which may have ended.
    public private(set) var moment: Moment?
    /// The last time this memory was seeded or observed, for the book's pruning.
    public private(set) var touched: Date

    /// A memory that starts from what the person saw: nothing in `state` can wake him.
    public init(seeding state: IslandContentState, at now: Date) {
        touched = now
        seed(state, at: now)
    }

    /// Mark everything in `state` as known without waking him: its pucks seen, the milestones it
    /// has reached spent, and any beat ended. The app calls this as each island starts.
    public mutating func seed(_ state: IslandContentState, at now: Date) {
        touched = now
        moment = nil
        guard !state.pucks.isEmpty else { return }
        seen.formUnion(state.pucks.map(Self.identity))
        fired.formUnion(Self.milestones(state))
    }

    /// Fold one rendered state in and return the moment he is awake for at `now`, if any. A state
    /// with no pucks (the empty decode floor, before any push) is not an observation.
    @discardableResult
    public mutating func observe(_ state: IslandContentState, at now: Date) -> Moment? {
        guard !state.pucks.isEmpty else { return awake(at: now) }
        touched = now
        if state.status == .abandoned {
            moment = nil
            return nil
        }

        var candidates: [Moment] = []
        // Joins: a connected puck the game has never shown. Every puck becomes seen.
        if let newcomer = state.pucks.first(where: { $0.connected && !seen.contains(Self.identity($0)) }) {
            candidates.append(Moment(beat: .join, initial: newcomer.initial, until: now + IslandBeat.join.seconds))
        }
        seen.formUnion(state.pucks.map(Self.identity))

        // Milestones: the highest one reached and not yet spent; all reached are spent.
        let reached = Self.milestones(state).subtracting(fired)
        fired.formUnion(reached)
        if let top = reached.max() {
            let start = top == .finish ? Self.finishStart(state, now: now) : now
            candidates.append(Moment(beat: top, initial: nil, until: start + top.seconds))
        }

        if let next = candidates.max(by: { $0.beat < $1.beat }), next.until > now {
            if let current = awake(at: now), current.beat > next.beat {
                // A lower beat during a higher one is spent without waking him.
            } else {
                moment = next
            }
        }
        return awake(at: now)
    }

    /// The moment he is awake for at `now`, or nil when he is asleep.
    public func awake(at now: Date) -> Moment? {
        guard let moment, now < moment.until else { return nil }
        return moment
    }

    /// A puck's identity across pushes: its user id, or its initial and color on a server that
    /// predates the id.
    static func identity(_ puck: IslandPuck) -> String {
        puck.userId ?? "\(puck.initial)-\(puck.red)-\(puck.green)-\(puck.blue)"
    }

    /// The milestones a state has reached: half and three quarters by fill, the finish by status.
    static func milestones(_ state: IslandContentState) -> Set<IslandBeat> {
        if state.status == .completed { return [.half, .threeQuarters, .finish] }
        guard let fraction = IslandPresentation.fraction(filled: state.filled, total: state.total)
        else { return [] }
        var reached: Set<IslandBeat> = []
        if fraction >= 0.5 { reached.insert(.half) }
        if fraction >= 0.75 { reached.insert(.threeQuarters) }
        return reached
    }

    /// The finish runs from the completion stamp, never later than now (a stamp ahead of the
    /// device clock starts the beat now).
    private static func finishStart(_ state: IslandContentState, now: Date) -> Date {
        guard let stamp = state.completedAt.flatMap(parseISO) else { return now }
        return min(stamp, now)
    }

    private static func parseISO(_ string: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: string) { return date }
        return ISO8601DateFormatter().date(from: string)
    }
}

/// The wake memories of the most recent games, keyed by game. The app and the widget share one
/// book through the App Group; it keeps `capacity` games, dropping the least recently touched.
public struct IslandWakeBook: Sendable, Hashable, Codable {
    public static let capacity = 16

    public private(set) var games: [String: IslandWake] = [:]

    public init() {}

    /// The key a game's memory is filed under: its id, or its anchor when the activity carries no
    /// id (the offline fixture).
    public static func key(gameId: String?, firstFillAt: Date) -> String {
        gameId ?? "anchor-\(Int(firstFillAt.timeIntervalSince1970))"
    }

    /// Seed a game's memory with what the person saw (an island starting).
    public mutating func seed(game: String, state: IslandContentState, at now: Date) {
        if games[game] == nil {
            games[game] = IslandWake(seeding: state, at: now)
        } else {
            games[game]?.seed(state, at: now)
        }
        prune()
    }

    /// Fold a rendered state into its game and return the moment he is awake for. A game the book
    /// has never seen is seeded silently.
    @discardableResult
    public mutating func observe(game: String, state: IslandContentState, at now: Date) -> IslandWake.Moment? {
        guard var wake = games[game] else {
            if !state.pucks.isEmpty { seed(game: game, state: state, at: now) }
            return nil
        }
        let moment = wake.observe(state, at: now)
        games[game] = wake
        return moment
    }

    public mutating func forget(game: String) {
        games[game] = nil
    }

    private mutating func prune() {
        guard games.count > Self.capacity else { return }
        let oldest = games.sorted { $0.value.touched < $1.value.touched }
            .prefix(games.count - Self.capacity).map(\.key)
        for key in oldest { games[key] = nil }
    }
}
