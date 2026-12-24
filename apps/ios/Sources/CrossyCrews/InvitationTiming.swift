// When `GET /invitations` is asked (PROTOCOL.md section 12d, "When to ask"). There is no push channel:
// the app asks while its person is looking at it, and never otherwise. A state machine with no clock of
// its own: each input comes with the time, and `dueAt` is when to send the next `.tick`. One belongs to
// one signed-in account; another account starts with a new one, so no tag crosses.
import CrossyProtocol

public struct InvitationTiming: Sendable, Equatable {
    /// Milliseconds since 1970.
    public typealias Millis = Int64

    /// Between two asks.
    public static let slow: Millis = 30_000
    /// At a finish, where the others are being asked.
    public static let fast: Millis = 10_000
    /// How long a finish stays fast.
    public static let fastFor: Millis = 180_000

    public enum Input: Sendable, Equatable {
        /// `MeResponse.features`, each time they are read.
        case features([String])
        /// The app came in front, or went behind.
        case inFront(Bool)
        /// The network is back.
        case online
        /// The screen the person is on, by any name that tells it from the others. `solvedAt` is when
        /// the puzzle on it was solved, for a finish, as the wire says it.
        case screen(String, solvedAt: String?)
        /// The person pressed something that changes the list. An ask still out was sent before that,
        /// and would put back what they have just answered.
        case acting
        /// The server has answered that press, well or not. What the app shows is ahead of the list it
        /// was last sent, so the next one is asked for whole.
        case acted
        /// `dueAt` has come.
        case tick
        /// What asking `turn` came to.
        case answered(turn: Int, Answer)
    }

    public enum Answer: Sendable, Equatable {
        case list(tag: String?)
        case unchanged
        case failed
    }

    public enum Effect: Sendable, Equatable {
        /// Ask now, naming the tag if there is one. An ask still out is out of date from here on.
        case ask(turn: Int, tag: String?)
        /// The answer is the latest: show it. Without this effect it is dropped.
        case take(turn: Int)
    }

    /// When to send `.tick`. Nil when nothing is to be asked.
    public private(set) var dueAt: Millis?

    private var hasCrews = false
    private var inFront = false
    private var screen: Screen?
    private var tag: String?
    /// Counts the asks.
    private var turn = 0
    /// The ask whose answer is still wanted.
    private var waitingFor: Int?

    private struct Screen: Sendable, Equatable {
        let name: String
        let solvedAt: String?
        /// `solvedAt` on this phone's clock, and never later than when the screen opened: on a phone
        /// whose clock is behind, a finish would stay fast for as long as it is behind.
        let fastFrom: Millis?
    }

    public init() {}

    public mutating func handle(_ input: Input, at now: Millis) -> [Effect] {
        switch input {
        case .features(let names):
            let on = names.contains(AccountFeature.crews)
            guard on != hasCrews else { return [] }
            hasCrews = on
            tag = nil
            return ask(at: now)

        case .inFront(let front):
            guard front != inFront else { return [] }
            inFront = front
            return ask(at: now)

        case .screen(let name, let solvedAt):
            guard name != screen?.name || solvedAt != screen?.solvedAt else { return [] }
            let solved = solvedAt.flatMap(WireTime.milliseconds)
            screen = Screen(name: name, solvedAt: solvedAt, fastFrom: solved.map { min($0, now) })
            return ask(at: now)

        case .online:
            return ask(at: now)

        case .acting:
            waitingFor = nil
            return []

        case .acted:
            tag = nil
            return ask(at: now)

        case .tick:
            // Due, or so far ahead that the clock was set back.
            guard let dueAt, now >= dueAt || dueAt - now > Self.slow else { return [] }
            return ask(at: now)

        case .answered(let turn, let answer):
            guard turn == waitingFor else { return [] }
            waitingFor = nil
            switch answer {
            case .failed: return []
            case .unchanged: break
            case .list(let newTag): tag = newTag
            }
            return [.take(turn: turn)]
        }
    }

    /// Ask, and set when the next is due; or nothing at all, where nothing is to be asked.
    private mutating func ask(at now: Millis) -> [Effect] {
        guard hasCrews else {
            dueAt = nil
            waitingFor = nil
            return []
        }
        guard inFront else {
            dueAt = nil
            return []
        }
        turn += 1
        waitingFor = turn
        dueAt = now + interval(at: now)
        return [.ask(turn: turn, tag: tag)]
    }

    private func interval(at now: Millis) -> Millis {
        guard let from = screen?.fastFrom, now - from < Self.fastFor else { return Self.slow }
        return Self.fast
    }
}
