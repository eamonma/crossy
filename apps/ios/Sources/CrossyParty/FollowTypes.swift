// The follower's types (PROTOCOL.md §9a, "What a client may assume"), the Swift twins of
// `packages/protocol/src/follow.ts`. The fold that uses them is `follow` in Follow.swift, pinned by
// `vectors/party/follow.json`. The wire shapes it speaks (`RoomPlayback`, `PlaybackNotice`,
// `MovePlaybackMessage`) are CrossyProtocol's.

import CrossyProtocol

/// A row of the play's log, by kind: `vectors/endgame/log-rows.json`'s word, pick and end rows.
public enum LogRowKind: String, Sendable, Hashable, CaseIterable {
    case word
    case pick
    case end
}

/// Who runs the fold: a member (a person, by user id) or a screen (a paired TV's seat, which has
/// none). The TypeScript field is `self`.
public enum FollowSelf: Sendable, Hashable {
    case member(userId: String)
    case screen
}

/// This device's rows of the play, as kinds in the shared row index, and their fingerprint.
public struct FollowLog: Sendable, Hashable {
    public let fp: String
    public let rows: [LogRowKind]

    public init(fp: String, rows: [LogRowKind]) {
        self.fp = fp
        self.rows = rows
    }
}

/// What never changes while the fold runs. `log` is `nil` for a member who joined after
/// completion, who has no keystrokes and so no rows: that member can neither follow nor drive.
/// `reduceMotion`: the device follows by pick and moves by steps, never glides.
public struct FollowConfig: Sendable, Hashable {
    public let me: FollowSelf
    public let log: FollowLog?
    public let reduceMotion: Bool

    public init(me: FollowSelf, log: FollowLog?, reduceMotion: Bool) {
        self.me = me
        self.log = log
        self.reduceMotion = reduceMotion
    }
}

/// How a device relates to the room. `alone`: Watching together is off; the player is the
/// person's and nothing is sent. `following`: the screen mirrors the room and the person's
/// transport drives it. `out`: Watching together is on but the person stepped out; the pill offers
/// the way back. A screen is always `following`.
public enum FollowMode: String, Sendable, Hashable, CaseIterable {
    case alone
    case following
    case out
}

/// A word's view is open; `moved` once a touch or snapshot moved the room meanwhile.
public struct FollowPeek: Sendable, Hashable {
    public var moved: Bool

    public init(moved: Bool) {
        self.moved = moved
    }
}

/// The fold's state, all of it asserted by the vectors.
///
/// - `screens`: connected screen seats in the room, as the room last said.
/// - `lastRev`, `room`: the last applied playback and its `rev` (§9a ordering).
/// - `pending`: the nonces of this device's touches sent and not yet echoed, oldest first.
/// - `myTouchRev`: the `rev` of this device's last echoed touch. The device paces the room while
///   it equals `room.touchRev` and no screen is connected.
/// - `at`: the row the fold last knew the player at.
/// - `holding`: the pick the player is held at, waiting for the room's cue, or `nil`.
/// - `paceLost`: a hold lapsed with no cue, so no pick is held until a cue on this device's rows or
///   a change in `screens` shows the pace is back.
/// - `dragging`: the person's finger is on the log.
/// - `peek`: a word's view is open.
public struct FollowState: Sendable, Hashable {
    public var mode: FollowMode
    public var screens: Int
    public var lastRev: Int
    public var room: RoomPlayback?
    public var pending: [String]
    public var myTouchRev: Int?
    public var at: Int
    public var holding: Int?
    public var paceLost: Bool
    public var dragging: Bool
    public var peek: FollowPeek?

    /// A fresh state is `0` and `nil` before any playback. The platform picks the starting `mode`:
    /// Watching together starts on when a screen is in the room and off otherwise.
    public init(
        mode: FollowMode, screens: Int = 0, lastRev: Int = 0, room: RoomPlayback? = nil,
        pending: [String] = [], myTouchRev: Int? = nil, at: Int = 0, holding: Int? = nil,
        paceLost: Bool = false, dragging: Bool = false, peek: FollowPeek? = nil
    ) {
        self.mode = mode
        self.screens = screens
        self.lastRev = lastRev
        self.room = room
        self.pending = pending
        self.myTouchRev = myTouchRev
        self.at = at
        self.holding = holding
        self.paceLost = paceLost
        self.dragging = dragging
        self.peek = peek
    }
}

/// A touch, as the endgame player's handle classifies the person's gestures (each platform maps
/// its own gestures and its own rows; `row` here is the shared index). `state` is the player's
/// once the touch applied. `showWord` and `closeWord` are the phone's Show on TV and its Close:
/// they act on the room's screens, not the player, so they carry no row.
public enum FollowTouch: Sendable, Hashable {
    case press(row: Int, state: PlaybackState)
    case scrub(row: Int)
    case release(row: Int, state: PlaybackState)
    case browse(row: Int)
    case peekOpen
    case peekClose
    case showWord(PlaybackWord)
    case closeWord

    /// The row the touch put the player at, for the touches that carry one.
    public var row: Int? {
        switch self {
        case .press(let row, _), .scrub(let row), .release(let row, _), .browse(let row): row
        case .peekOpen, .peekClose, .showWord, .closeWord: nil
        }
    }
}

/// One of the out pill's two choices. Play from here for everyone carries the player's row and
/// the nonce its press is sent with.
public enum FollowPillChoice: Sendable, Hashable {
    case back
    case playFromHere(row: Int, nonce: String)
}

/// One input to the fold. A `nonce` rides every input that may send, fresh each time, and is used
/// only if it does.
///
/// - `touch`: the person touched the player.
/// - `notice`: a `playback` frame arrived. `snapshot`: a `welcome` or `sync` carried
///   `board.playback`.
/// - `reached`: the player, playing, arrived at a pick row or the end row.
/// - `watching`: the Watching together toggle. `pill`: one of the pill's two choices.
/// - `screens`: the room's count of connected screen seats changed.
/// - `echoLate`: 2 s passed since the touch with this nonce was sent, as the platform measures it.
/// - `holdLapsed`: the hold at this row has lasted as long as the platform waits for a cue.
public enum FollowInput: Sendable, Hashable {
    case touch(FollowTouch, nonce: String)
    case notice(PlaybackNotice)
    case snapshot(RoomPlayback?)
    case reached(row: Int, nonce: String)
    case watching(on: Bool)
    case pill(FollowPillChoice)
    case screens(count: Int)
    case echoLate(nonce: String)
    case holdLapsed(row: Int)
}

/// After a move, play on or rest.
public enum FollowThen: String, Sendable, Hashable, CaseIterable {
    case play
    case pause
}

/// What the platform does. Abstract: each says where and in what order, never how long.
///
/// - `glideTo`: travel to the row, then play or pause. `stepTo`: the same, landing at once
///   (Reduce Motion), the row already the pick at or before the room's.
/// - `holdAtPick`: stay on this pick past its floor until released.
/// - `releaseHold`: play on from the held pick.
/// - `catchUpAfterFloor`: finish the current pick's floor, then travel through the routine rows to
///   the row and play on; at the end row, rest there.
/// - `showPill`, `hidePill`: the out pill.
/// - `nameMover`: say who moved the room.
/// - `send`: send this `movePlayback`.
/// - `outOfDate`: this device's rows differ from the room's (`true`), or agree again (`false`).
/// - `showWord`: a screen opens the word, saying who showed it; for the word already open, plays it
///   again. `hideWord`: a screen closes the word.
/// - `wordShown`: a member's phone says the word is up on the room's screens, and who showed it;
///   it never opens the word. `wordCleared`: a member's phone says the word is down.
public enum FollowEffect: Sendable, Hashable {
    case glideTo(Int, then: FollowThen)
    case stepTo(Int, then: FollowThen)
    case holdAtPick(Int)
    case releaseHold(Int)
    case catchUpAfterFloor(Int)
    case showPill
    case hidePill
    case nameMover(String)
    case send(MovePlaybackMessage)
    case outOfDate(Bool)
    case showWord(PlaybackWord, by: String)
    case hideWord
    case wordShown(PlaybackWord, by: String)
    case wordCleared
}

/// The result of one `follow` call.
public struct FollowResult: Sendable, Hashable {
    public let state: FollowState
    public let effects: [FollowEffect]

    public init(state: FollowState, effects: [FollowEffect]) {
        self.state = state
        self.effects = effects
    }
}
