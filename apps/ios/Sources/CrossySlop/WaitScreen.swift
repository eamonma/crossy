// What a screen draws for a waiting room's answer (PROTOCOL.md section 12e), pinned by the `screen` cases
// of vectors/slop/wait.json; the twin of `waitScreen` in packages/protocol/src/slop/wait.ts. Nothing here
// has a field for a letter or a clue (INV-6).
import CrossyProtocol

public struct WaitScreen: Sendable, Equatable {
    /// What stands in the middle. `asking`, that somebody is asking; `note`, words this person cannot see;
    /// `tries`, the patterns tried, played at the screen's own pace; `pattern`, the one settled.
    public enum Stage: String, Sendable, Equatable, CaseIterable {
        case asking, words, note, tries, pattern
    }
    /// What is being done, or how it ended.
    public enum Line: String, Sendable, Equatable, CaseIterable {
        case ahead, finding, placing, writing, checking, ready, stopped, unfinished, noCrossword, refused

        /// There is no puzzle, and none is being made.
        public var isOver: Bool {
            switch self {
            case .stopped, .unfinished, .noCrossword, .refused: return true
            default: return false
            }
        }
    }
    /// What this person can press.
    public enum Press: String, Sendable, Hashable, CaseIterable {
        case start, stop, again, keepWords, showWords
    }

    /// The game to go to. Everything else is then only what the screen leaves from.
    public let open: String?
    public let stage: Stage
    public let line: Line
    public let may: Set<Press>

    public init(open: String? = nil, stage: Stage, line: Line, may: Set<Press> = []) {
        self.open = open
        self.stage = stage
        self.line = line
        self.may = may
    }

    /// `yours`: the reader asked.
    public init(_ ask: SlopAsk, gameId: String?, yours: Bool) {
        let stage: Stage =
            if ask.mask != nil {
                .pattern
            } else if !ask.tries.isEmpty {
                .tries
            } else if ask.words != nil {
                .words
            } else {
                ask.wordsPrivate ? .note : .asking
            }
        if let gameId {
            self.init(open: gameId, stage: stage, line: .ready)
            return
        }
        let line = Self.line(ask)
        var may: Set<Press> = []
        if ask.mask != nil { may.insert(.start) }
        if yours {
            may.insert(line.isOver ? .again : .stop)
            if ask.words != nil, ask.state != .refused { may.insert(ask.wordsPrivate ? .showWords : .keepWords) }
        }
        self.init(stage: stage, line: line, may: may)
    }

    public init(_ wait: SlopWait, you: String) {
        self.init(wait.ask, gameId: wait.gameId, yours: wait.host == you)
    }

    private static func line(_ ask: SlopAsk) -> Line {
        switch ask.state {
        case .queued: return ask.ahead > 0 ? .ahead : .finding
        case .words: return .finding
        case .grid: return .placing
        case .clues: return .writing
        case .checks: return .checking
        case .ready: return .ready
        case .stopped: return .stopped
        case .refused: return .refused
        case .failed: return ask.why == .noCrossword ? .noCrossword : .unfinished
        }
    }
}
