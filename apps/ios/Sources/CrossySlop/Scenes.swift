// What has been on so far (apps/web/src/slop/looks/scenes.ts). A wait has a few real steps, and a step can
// take half a minute, so each is played as scenes: one joke and one picture. A scene says nothing of how far
// the puzzle is. Another comes while a step goes on, and a step that goes on long turns to its quiet cards.

/// What the jokes are dealt from: each step, and `quiet` for a step with nothing new to say.
public enum SlopSuit: String, Sendable, Hashable, CaseIterable {
    case ahead, finding, placing, writing, checking, quiet, ready, over

    /// The step a line stands for. How a puzzle came to nothing is one step, whatever the reason: a refusal
    /// is said to one person alone, by the line and never by the art.
    public init(_ line: WaitScreen.Line) {
        switch line {
        case .ahead: self = .ahead
        case .finding: self = .finding
        case .placing: self = .placing
        case .writing: self = .writing
        case .checking: self = .checking
        case .ready: self = .ready
        case .stopped, .unfinished, .noCrossword, .refused: self = .over
        }
    }
}

public struct SlopScene: Sendable, Equatable {
    /// Its place among all that have been on.
    public let id: Int
    public let step: SlopSuit
    public let suit: SlopSuit
    /// How many of its suit came before it.
    public let n: Int
    /// How many of its step came before it.
    public let inStep: Int
}

public struct SlopScenes: Sendable, Equatable {
    /// How long a scene is on before the clock brings another.
    public static let seconds = 5.4
    /// From this scene of a step on, every other one is quiet.
    private static let quietFrom = 3

    public private(set) var now: SlopScene
    private var suits: [SlopSuit: Int] = [:]
    private var steps: [SlopSuit: Int] = [:]

    public init(_ step: SlopSuit) {
        now = SlopScene(id: 0, step: step, suit: step, n: 0, inStep: 0)
        suits[step] = 1
        steps[step] = 1
    }

    /// One more scene of the step that is on, or the first of the next.
    public mutating func next(_ step: SlopSuit) {
        let inStep = steps[step] ?? 0
        let past = inStep - Self.quietFrom
        let suit = step != .ready && step != .over && past >= 0 && past % 2 == 0 ? SlopSuit.quiet : step
        now = SlopScene(id: now.id + 1, step: step, suit: suit, n: suits[suit] ?? 0, inStep: inStep)
        suits[suit, default: 0] += 1
        steps[step, default: 0] += 1
    }
}
