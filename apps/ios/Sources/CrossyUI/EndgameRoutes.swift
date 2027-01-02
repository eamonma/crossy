// The endgame's two reads, as the surface waits on them (design/post-game/ENDGAME.md sections 3
// and 7). The composition root does the HTTP (CrossyUI stays out of the REST ring, AD-2) and
// hands each answer in as an `EndgameAnswer`; this file owns the retry and names the state the
// two answers add up to.

import CrossyProtocol
import Foundation

/// One attempt at one route, as the composition root saw it.
public enum EndgameAnswer: Sendable, Equatable {
    case ok(Data)
    /// 403: for keystrokes, a person who joined after the game completed. Never retried.
    case forbidden
    /// The next answer may be another: a 404, since the room's completion may not have reached the
    /// server yet, a server error, or nobody answering. Asked again.
    case notYet
    /// Anything else: another refusal, a signed-out bearer. Never asked again.
    case failed

    /// What a refusal with this status comes to.
    public static func refusal(status: Int) -> EndgameAnswer {
        switch status {
        case 403: .forbidden
        case 404, 500...: .notYet
        default: .failed
        }
    }
}

/// One route's answer. `absent` is everything that is not a usable body and not a 403.
public enum EndgameRoute<T: Sendable & Equatable>: Sendable, Equatable {
    case ok(T)
    case forbidden
    case absent
}

extension EndgameRoute {
    /// How long to wait, in seconds, before each time a read is asked for again.
    public static var retryWaits: [Double] { [0.7, 1.4, 2.8] }

    public static func read(
        fetch: @Sendable () async -> EndgameAnswer,
        parse: @Sendable (Data) -> T?,
        sleep: (@Sendable (Double) async -> Void)? = nil
    ) async -> EndgameRoute<T> {
        let sleep = sleep ?? { try? await Task.sleep(for: .seconds($0)) }
        for attempt in 0...retryWaits.count {
            if attempt > 0 { await sleep(retryWaits[attempt - 1]) }
            if Task.isCancelled { break }
            switch await fetch() {
            case .ok(let data):
                return parse(data).map(EndgameRoute.ok) ?? .absent
            case .forbidden:
                return .forbidden
            case .failed:
                return .absent
            case .notYet:
                continue
            }
        }
        return .absent
    }
}

/// What the surface has to work with (ENDGAME.md section 3).
public enum EndgameData: Sendable, Equatable {
    case loading
    /// The play: the board, the log and the word detail.
    case play(EndgameKeystrokes, [EndgamePick])
    /// The picks as a list on the finished board. No play and no word detail, because the
    /// keystrokes are not this person's to see, or did not arrive.
    case list([EndgamePick])
    /// Neither route answered: the finished board at rest, no play control, no notice.
    case rest

    /// The state the two answers add up to. It waits for both, so the bay never shows one form
    /// and then another. The keystrokes decide whether there is a play; the picks only add rows
    /// to it, so a play without picks still runs every word row.
    public static func from(
        keystrokes: EndgameRoute<EndgameKeystrokes>?, picks: EndgameRoute<[EndgamePick]>?
    ) -> EndgameData {
        guard let keystrokes, let picks else { return .loading }
        let said: [EndgamePick]? = if case .ok(let p) = picks { p } else { nil }
        if case .ok(let log) = keystrokes { return .play(log, said ?? []) }
        if let said { return .list(said) }
        return .rest
    }
}

/// What the two reads add up to, with the titles the picks route carried (ENDGAME.md section 5.9):
/// none for a room stored before titles, or when the picks did not arrive; and what everyone was
/// like (PERSONALITIES.md), none likewise.
public struct EndgameLoad: Sendable, Equatable {
    public let data: EndgameData
    public let titles: [EndgameTitle]
    public let personalities: [EndgamePersonality]

    public init(
        data: EndgameData, titles: [EndgameTitle] = [], personalities: [EndgamePersonality] = []
    ) {
        self.data = data
        self.titles = titles
        self.personalities = personalities
    }
}

/// The two reads, injected by the composition root. Each returns one attempt's answer.
public struct EndgameSource: Sendable {
    public let keystrokes: @Sendable () async -> EndgameAnswer
    public let picks: @Sendable () async -> EndgameAnswer
    /// The room, for what this device remembers of it (its titles' reveal, seen once). Nil where
    /// nothing is remembered (labs, demos): the reveal plays every time.
    public let gameId: String?

    public init(
        keystrokes: @escaping @Sendable () async -> EndgameAnswer,
        picks: @escaping @Sendable () async -> EndgameAnswer, gameId: String? = nil
    ) {
        self.keystrokes = keystrokes
        self.picks = picks
        self.gameId = gameId
    }

    /// Both routes, read together, added up.
    public func load() async -> EndgameData { await loadTitled().data }

    /// Both routes, read together, added up, with what rides beside the picks.
    public func loadTitled() async -> EndgameLoad {
        async let k = EndgameRoute.read(fetch: keystrokes, parse: EndgameWire.readKeystrokes)
        async let p = EndgameRoute.read(fetch: picks, parse: EndgameWire.readPicksBody)
        let body = await p
        let picks: EndgameRoute<[EndgamePick]> =
            switch body {
            case .ok(let b): .ok(b.picks)
            case .forbidden: .forbidden
            case .absent: .absent
            }
        let beside: EndgamePicksBody? = if case .ok(let b) = body { b } else { nil }
        return EndgameLoad(
            data: EndgameData.from(keystrokes: await k, picks: picks), titles: beside?.titles ?? [],
            personalities: beside?.personalities ?? [])
    }
}
