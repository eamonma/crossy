// The room's copy maps: which branch of a catalog select an app enum reads. The words live
// in copy/room.yaml, copy/solve.yaml and copy/check.yaml and arrive through the generated
// `Copy` accessors (docs/design/copy-catalog.md); only the choosing lives here. Each map is
// an exhaustive switch into a code enum whose raw values are the select's codes, so a new
// app case is a compile error here and RoomCopyMapsTests proves every code reaches its own
// branch, never the select's `other` by accident.

import CrossyCopy
import CrossyProtocol
import CrossyStore

/// The `direction` select of solve.direction.name, solve.clueTag, solve.clueName,
/// solve.switchDirection and solve.directionKey.hint.
public enum CopyDirection: String, CaseIterable, Sendable {
    case across
    case down

    public init(isAcross: Bool) {
        self = isAcross ? .across : .down
    }
}

/// The `connection` select of room.clock.live and room.connection.status.
public enum CopyConnection: String, CaseIterable, Sendable {
    case live
    case resyncing
    case reconnecting
    case connecting

    public init(_ sync: SyncState) {
        switch sync {
        case .live: self = .live
        case .resyncing: self = .resyncing
        case .reconnecting: self = .reconnecting
        case .connecting: self = .connecting
        }
    }
}

/// The `reason` select of check.vote.closed, check.vote.announce.closed and
/// .closedTally: the calm line a non-passing close shows. A pass reveals through the mark
/// wash and a terminal close is silent (PROTOCOL.md §10), so neither has a code.
public enum CopyCloseReason: String, CaseIterable, Sendable {
    case rejected
    case expired
    case gridBroken

    public init?(outcome: CheckVoteOutcome, reason: CheckVoteCloseReason?) {
        switch (outcome, reason) {
        case (.failed, .rejected): self = .rejected
        case (.failed, .expired): self = .expired
        case (.cancelled, .gridBroken): self = .gridBroken
        case (.passed, _), (.cancelled, .terminal): return nil
        default: return nil
        }
    }
}

/// What a room that would not open says (the app's RealRoom): one heading, join.failed.title,
/// and under it the lobby's sentence for the failure's §12 code (ArrivalCopy.sentence), so the
/// raw code or a Swift error dump never reaches the screen (PROTOCOL.md §12).
public struct RoomOpenFailureMessage: Equatable, Sendable {
    public let sentence: String
    /// Trying again may open the room: the reason was the network or the server.
    public let canRetry: Bool

    public var title: String { Copy.join.failed.title }

    /// A refused or failed open, keyed on its code the lobby's way: network weather, a
    /// known code's own sentence, or the plain fallback.
    public init(_ failure: ArrivalFailure) {
        sentence = failure.sentence
        canRetry = failure.mayPass
    }

    /// The room opened but its session endpoint was unusable: nothing a person can act on.
    public static var unusableEndpoint: RoomOpenFailureMessage {
        RoomOpenFailureMessage(sentence: Copy.common.errors.unknown)
    }

    private init(sentence: String) {
        self.sentence = sentence
        canRetry = true
    }
}

/// Joins the parts of a spoken list in a row (common.list.series), folding right to left:
/// "P, 5 blank, T, blank". A locale-aware list formatter is a later decision
/// (copy-catalog.md §8); one part reads as itself, none as empty.
public enum CopyList {
    public static func series(_ parts: [String]) -> String {
        guard let last = parts.last else { return "" }
        return parts.dropLast().reversed().reduce(last) {
            Copy.common.list.series(first: $1, rest: $0)
        }
    }

    /// People's names as one phrase (common.list): "Mara", "Ivo and Sena", "Ana, Ben, and Cleo".
    public static func names(_ names: [String]) -> String {
        switch names.count {
        case 0: return ""
        case 1: return names[0]
        case 2: return Copy.common.list.two(first: names[0], second: names[1])
        default:
            return Copy.common.list.last(
                rest: series(Array(names.dropLast())), last: names[names.count - 1])
        }
    }
}
