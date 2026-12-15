// Room playback (PROTOCOL.md §9a): the room's place in the replay of a completed game, as the
// follower reads and sends it. The Swift twins of `packages/protocol/src/playback.ts`'s types. No
// time, no speed, no schedule: a position is a row and a state, and how long anything takes is
// each screen's.

/// Whether the room is playing on from `row` or resting on it (PROTOCOL.md §9a).
public enum PlaybackState: String, Sendable, Hashable, CaseIterable {
    case playing
    case paused
}

/// What kind of touch a `movePlayback` is (PROTOCOL.md §9a): `press` (play, pause, a step, "play
/// from here for everyone"), `scrub` (an interim position under a finger, always `paused`),
/// `release` (the finger lifts), `cue` (the pacing device reached a pick's row or the end, always
/// `playing`).
public enum PlaybackVia: String, Sendable, Hashable, CaseIterable {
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
public struct RoomPlayback: Sendable, Hashable {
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
/// of the room, the sender's included. Ordered by `rev` alone.
public struct PlaybackNotice: Sendable, Hashable {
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
}

/// Move the room's replay (PROTOCOL.md §5, §9a): a touch (press, scrub or release) or a cue from
/// the pacing device. `nonce` comes back on the sender's own `playback` notice.
public enum MovePlaybackMessage: Sendable, Hashable {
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
