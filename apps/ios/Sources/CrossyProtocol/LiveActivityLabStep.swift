#if DEBUG
import Foundation

/// The Live Activity lab's steps (Debug only): a room the person left, walked from rest through
/// a join, half, three quarters and the finish to the end. Each step is a content-state with
/// counts only (INV-6). A full grid alone never implies a correct solve: the finish says so with
/// its status.
public enum LiveActivityLabStep: String, CaseIterable, Sendable, Codable {
    case idle = "At rest"
    case join = "M joins"
    case half = "Halfway"
    case threeQuarters = "Three quarters"
    case finish = "Solved"
    case ended = "End activity"

    public var next: Self {
        switch self {
        case .idle: .join
        case .join: .half
        case .half: .threeQuarters
        case .threeQuarters: .finish
        case .finish, .ended: .ended
        }
    }

    /// The step before, or nil at rest and at the end.
    public var previous: Self? {
        switch self {
        case .idle, .ended: nil
        case .join: .idle
        case .half: .join
        case .threeQuarters: .half
        case .finish: .threeQuarters
        }
    }

    /// The beat this step should wake him for (IslandWake decides; the lab shows the length).
    public var beat: IslandBeat? {
        switch self {
        case .idle, .ended: nil
        case .join: .join
        case .half: .half
        case .threeQuarters: .threeQuarters
        case .finish: .finish
        }
    }

    public func room(at now: Date) -> IslandContentState {
        var crew = [
            IslandPuck(initial: "E", red: 147, green: 182, blue: 229, connected: true, userId: "lab-e"),
            IslandPuck(initial: "A", red: 183, green: 163, blue: 233, connected: true, userId: "lab-a"),
        ]
        if self != .idle {
            crew.append(
                IslandPuck(initial: "M", red: 119, green: 207, blue: 172, connected: true, userId: "lab-m"))
        }
        let total = 120
        let filled =
            switch self {
            case .idle, .join: 32
            case .half: total / 2
            case .threeQuarters: total * 3 / 4
            case .finish, .ended: total
            }
        let solved = self == .finish || self == .ended
        return IslandContentState(
            pucks: crew, filled: filled, total: total, status: solved ? .completed : .ongoing,
            completedAt: solved ? ISO8601DateFormatter().string(from: now) : nil)
    }
}
#endif
