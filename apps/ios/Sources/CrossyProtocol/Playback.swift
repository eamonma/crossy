// Room playback (PROTOCOL.md §9a): the room's place in the replay of a completed game. One
// presence-family command (`movePlayback`), one notice (`playback`), one snapshot field
// (`board.playback`), and the count of screen seats the room paces by (`screens`, §12b). The
// Swift twins of `packages/protocol/src/playback.ts` and the `screens` notice in `seat.ts`. No
// time, no speed, no schedule: a position is a row and a state, and how long anything takes is
// each screen's.
//
// The codec checks shape only, as codec.ts does: the patterns of `fp` and `nonce`, the range of
// `row` and every rule past shape are the session's step (`stepPlayback`), which drops what it
// refuses. A cue must carry `since` and `playing`, and a touch ignores `since` whatever it holds.

import Foundation

/// Whether the room is playing on from `row` or resting on it (PROTOCOL.md §9a).
public enum PlaybackState: String, Sendable, Hashable, CaseIterable, Codable {
    case playing
    case paused
}

/// What kind of touch a `movePlayback` is (PROTOCOL.md §9a): `press` (play, pause, a step, "play
/// from here for everyone"), `scrub` (an interim position under a finger, always `paused`),
/// `release` (the finger lifts), `cue` (the pacing device reached a pick's row or the end, always
/// `playing`).
public enum PlaybackVia: String, Sendable, Hashable, CaseIterable, Codable {
    case press
    case scrub
    case release
    case cue
}

/// The room's playback, carried as `board.playback` (PROTOCOL.md §4, §9a). `rev` is per game
/// actor; `touchRev` is the `rev` of the last accepted press, scrub or release. `fp` is the
/// fingerprint of the log rows the room is anchored to (`vectors/endgame/log-rows.json`) and `row`
/// an index into those rows. `by` is the member whose touch made this state; a cue never changes
/// it.
public struct RoomPlayback: Sendable, Hashable, Codable {
    public let rev: Int
    public let touchRev: Int
    public let fp: String
    public let row: Int
    public let state: PlaybackState
    public let by: String

    public init(rev: Int, touchRev: Int, fp: String, row: Int, state: PlaybackState, by: String) {
        self.rev = rev
        self.touchRev = touchRev
        self.fp = fp
        self.row = row
        self.state = state
        self.by = by
    }
}

/// The room's replay moved (PROTOCOL.md §6, §9a): the `playback` frame, sent to every connection
/// of the room, the sender's included. Ordered by `rev` alone, never by `seq`.
public struct PlaybackNotice: Sendable, Hashable, Codable {
    public static let wireType = "playback"

    public let rev: Int
    public let touchRev: Int
    public let fp: String
    public let row: Int
    public let state: PlaybackState
    public let by: String
    public let via: PlaybackVia
    public let nonce: String

    public init(
        rev: Int, touchRev: Int, fp: String, row: Int, state: PlaybackState, by: String,
        via: PlaybackVia, nonce: String
    ) {
        self.rev = rev
        self.touchRev = touchRev
        self.fp = fp
        self.row = row
        self.state = state
        self.by = by
        self.via = via
        self.nonce = nonce
    }

    /// The room this notice puts the playback in: the notice less its `type`, `via` and `nonce`.
    public var playback: RoomPlayback {
        RoomPlayback(rev: rev, touchRev: touchRev, fp: fp, row: row, state: state, by: by)
    }

    private enum CodingKeys: String, CodingKey {
        case type, rev, touchRev, fp, row, state, by, via, nonce
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(container, CodingKeys.type, Self.wireType)
        rev = try container.decode(Int.self, forKey: .rev)
        touchRev = try container.decode(Int.self, forKey: .touchRev)
        fp = try container.decode(String.self, forKey: .fp)
        row = try container.decode(Int.self, forKey: .row)
        state = try container.decode(PlaybackState.self, forKey: .state)
        by = try container.decode(String.self, forKey: .by)
        via = try container.decode(PlaybackVia.self, forKey: .via)
        nonce = try container.decode(String.self, forKey: .nonce)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.wireType, forKey: .type)
        try container.encode(rev, forKey: .rev)
        try container.encode(touchRev, forKey: .touchRev)
        try container.encode(fp, forKey: .fp)
        try container.encode(row, forKey: .row)
        try container.encode(state, forKey: .state)
        try container.encode(by, forKey: .by)
        try container.encode(via, forKey: .via)
        try container.encode(nonce, forKey: .nonce)
    }
}

/// The announced number of connected screen seats with the play-log entitlement changed
/// (PROTOCOL.md §6, §12b): `count` is the new `board.screens`. Pacing goes by it (§9a).
public struct ScreensMessage: Sendable, Hashable, Codable {
    public static let wireType = "screens"

    public let count: Int

    public init(count: Int) {
        self.count = count
    }

    private enum CodingKeys: String, CodingKey {
        case type, count
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(container, CodingKeys.type, Self.wireType)
        count = try decodeCount(container, .count)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.wireType, forKey: .type)
        try container.encode(count, forKey: .count)
    }
}

/// A non-negative integer, the twin of the codec's `asNonNegativeInt`.
func decodeCount<Key: CodingKey>(_ container: KeyedDecodingContainer<Key>, _ key: Key) throws -> Int {
    let count = try container.decode(Int.self, forKey: key)
    guard count >= 0 else {
        throw DecodingError.dataCorruptedError(
            forKey: key, in: container, debugDescription: "\(key.stringValue) must not be negative")
    }
    return count
}

/// Move the room's replay (PROTOCOL.md §5, §9a): a touch (press, scrub or release) or a cue from
/// the pacing device. `nonce` comes back on the sender's own `playback` notice.
public enum MovePlaybackMessage: Sendable, Hashable, Codable {
    public static let wireType = "movePlayback"

    case touch(MovePlaybackTouch)
    case cue(MovePlaybackCue)

    public var fp: String {
        switch self {
        case .touch(let t): t.fp
        case .cue(let c): c.fp
        }
    }

    public var row: Int {
        switch self {
        case .touch(let t): t.row
        case .cue(let c): c.row
        }
    }

    public var state: PlaybackState {
        switch self {
        case .touch(let t): t.state
        case .cue: .playing
        }
    }

    public var via: PlaybackVia {
        switch self {
        case .touch(let t): t.via.via
        case .cue: .cue
        }
    }

    public var nonce: String {
        switch self {
        case .touch(let t): t.nonce
        case .cue(let c): c.nonce
        }
    }

    private enum CodingKeys: String, CodingKey {
        case type, fp, row, state, via, since, nonce
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(container, CodingKeys.type, Self.wireType)
        let fp = try container.decode(String.self, forKey: .fp)
        let row = try container.decode(Int.self, forKey: .row)
        let state = try container.decode(PlaybackState.self, forKey: .state)
        let via = try container.decode(PlaybackVia.self, forKey: .via)
        let nonce = try container.decode(String.self, forKey: .nonce)
        guard via == .cue else {
            // A touch ignores `since`, whatever it holds (§9a).
            let touchVia = MovePlaybackTouch.Via(rawValue: via.rawValue) ?? .press
            self = .touch(MovePlaybackTouch(fp: fp, row: row, state: state, via: touchVia, nonce: nonce))
            return
        }
        guard state == .playing else {
            throw DecodingError.dataCorruptedError(
                forKey: .state, in: container, debugDescription: "a cue carries playing (§9a)")
        }
        let since = try container.decode(Int.self, forKey: .since)
        self = .cue(MovePlaybackCue(fp: fp, row: row, since: since, nonce: nonce))
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.wireType, forKey: .type)
        try container.encode(fp, forKey: .fp)
        try container.encode(row, forKey: .row)
        try container.encode(state, forKey: .state)
        try container.encode(via, forKey: .via)
        if case .cue(let cue) = self { try container.encode(cue.since, forKey: .since) }
        try container.encode(nonce, forKey: .nonce)
    }
}

/// A touch: a press, scrub or release (PROTOCOL.md §9a). It carries no `since`.
public struct MovePlaybackTouch: Sendable, Hashable {
    /// The vias a touch may carry: every `PlaybackVia` but `cue`.
    public enum Via: String, Sendable, Hashable, CaseIterable {
        case press
        case scrub
        case release

        public var via: PlaybackVia {
            switch self {
            case .press: .press
            case .scrub: .scrub
            case .release: .release
            }
        }
    }

    public let fp: String
    public let row: Int
    public let state: PlaybackState
    public let via: Via
    public let nonce: String

    public init(fp: String, row: Int, state: PlaybackState, via: Via, nonce: String) {
        self.fp = fp
        self.row = row
        self.state = state
        self.via = via
        self.nonce = nonce
    }
}

/// A cue from the pacing device (PROTOCOL.md §9a), always `playing`. `since` is the `rev` of the
/// playback it is pacing, the sender's `lastRev`.
public struct MovePlaybackCue: Sendable, Hashable {
    public let fp: String
    public let row: Int
    public let since: Int
    public let nonce: String

    public init(fp: String, row: Int, since: Int, nonce: String) {
        self.fp = fp
        self.row = row
        self.since = since
        self.nonce = nonce
    }
}
