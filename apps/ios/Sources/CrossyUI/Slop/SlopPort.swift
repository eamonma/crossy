// What Slop's screens ask the server for (PROTOCOL.md section 12e), as a port: the composition root answers
// it with the REST client, a test or the offline walk with a stand-in. Every answer is a value or why there is
// none, never a throw, so each screen has a sentence for both.

import CrossyProtocol

/// Why a call came to nothing: the server's own code with what it carries, or one of a few kinds any call can
/// meet.
public struct SlopFailure: Error, Equatable, Sendable {
    public enum Why: Equatable, Sendable {
        /// The network, or a server that did not answer.
        case offline
        /// Asked too often.
        case often
        case signedOut
        /// Asking is not open to this account.
        case notOpen
        case code(APIErrorCode)
        /// There was no crew to ask for, and why, in the crews' own words.
        case noCrew(String)
        /// Nothing a screen has words for.
        case unknown
    }

    public let why: Why
    /// `SLOP_RUNNING`: where the ask that is running can be watched.
    public let waitingRoomId: String?
    /// `SLOP_OVER` with `solved`: what a room of one's own is started from.
    public let puzzleId: String?
    /// `SLOP_WORDS`.
    public let no: String?
    /// `SLOP_DAY_FULL`.
    public let nextAt: String?

    public init(
        _ why: Why, waitingRoomId: String? = nil, puzzleId: String? = nil, no: String? = nil, nextAt: String? = nil
    ) {
        self.why = why
        self.waitingRoomId = waitingRoomId
        self.puzzleId = puzzleId
        self.no = no
        self.nextAt = nextAt
    }

    public func has(_ code: APIErrorCode) -> Bool { why == .code(code) }
}

/// `GET /slop/rooms/{id}`: the waiting room with its tag, or that nothing changed.
public enum SlopWaitAnswer: Equatable, Sendable {
    case wait(SlopWait, tag: String?)
    case unchanged
}

public typealias SlopAnswer<T> = Result<T, SlopFailure>

public protocol SlopPort: Sendable {
    /// Whether this person can ask now, and how many more they can ask for.
    func asking() async -> SlopAnswer<SlopAsking>
    /// Ask in a waiting room of its own, or for another try in one that is there.
    func ask(_ request: AskSlopRequest, in roomId: String?) async -> SlopAnswer<SlopWait>
    func wait(_ roomId: String, tag: String?) async -> SlopAnswer<SlopWaitAnswer>
    /// The square to start on.
    func start(at cell: Int, in roomId: String) async -> SlopAnswer<Void>
    func stop(in roomId: String) async -> SlopAnswer<SlopWait>
    func keepWords(_ on: Bool, of askId: String) async -> SlopAnswer<Void>
    func linkView(_ token: SlopToken) async -> SlopAnswer<SlopLinkView>
    func join(_ token: SlopToken) async -> SlopAnswer<JoinedSlop>
    /// A room of one's own on a puzzle that others have solved. Answers its id.
    func startGame(puzzleId: String) async -> SlopAnswer<String>
}
