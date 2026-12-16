// The party's port (ARCHITECTURE.md §4): the room's playback frames in, `movePlayback` out. The
// session implements it (CrossySession's PartyLine routes the frames off the socket); the
// endgame's remote uses it (CrossyUI's RoomFollower). Defined here, beside the fold the frames
// feed, so neither side names the other.

import CrossyProtocol

/// One frame of the room's playback (PROTOCOL.md §9a, §12b), as the link delivers it.
public enum PartyFrame: Sendable, Hashable {
    /// A `welcome` or `sync`: `board.playback` and `board.screens`. It replaces the room whole and
    /// resets the `rev` ordering, whatever `rev` was.
    case snapshot(playback: RoomPlayback?, screens: Int)
    /// A `playback` notice.
    case playback(PlaybackNotice)
    /// A `screens` notice: the new `board.screens`.
    case screens(Int)
}

/// The room as last known from the frames: a snapshot replaces it, a notice moves it when its
/// `rev` is newer (§9a, ordering 1), and a `screens` notice sets the count. What a listener that
/// joins late is told first, as a snapshot.
public struct PartyKnown: Sendable, Hashable {
    public private(set) var playback: RoomPlayback?
    public private(set) var screens: Int

    public init(playback: RoomPlayback?, screens: Int) {
        self.playback = playback
        self.screens = screens
    }

    /// Fold one frame in.
    public mutating func take(_ frame: PartyFrame) {
        switch frame {
        case .snapshot(let playback, let screens):
            self.playback = playback
            self.screens = screens
        case .playback(let notice):
            if notice.rev > (playback?.rev ?? 0) { playback = notice.playback }
        case .screens(let count):
            screens = count
        }
    }

    /// The room as a snapshot, for a listener joining now.
    public var snapshot: PartyFrame { .snapshot(playback: playback, screens: screens) }
}

/// The room's playback, as a device's endgame reaches it.
@MainActor
public protocol PartyLink: AnyObject {
    /// Hear the frames in arrival order. A listener first hears the room as last known, as a
    /// snapshot, once any snapshot has arrived. Returns the cancel.
    func listen(_ listener: @escaping @MainActor (PartyFrame) -> Void) -> @MainActor () -> Void

    /// Send a `movePlayback`. Best effort: one made while offline is lost, and nothing is re-sent
    /// (PROTOCOL.md §9a, "What a client may assume" 4).
    func send(_ message: MovePlaybackMessage)
}
