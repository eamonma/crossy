// What opening a room from its card asks of it. A card opens its room as it stands; Watch replay
// on a recently solved card opens the room and plays its replay from the top. The composition root
// carries the opening on the push, the room's chrome holds it, and the endgame takes it once, as
// it first stands with a play.

/// How a room is opened from the Rooms screen.
public enum RoomOpening: Hashable, Sendable {
    /// The room as it stands: a live room to solve, a finished one at rest on its board.
    case room
    /// A solved room, its replay playing from the top.
    case replay
}

extension EndgamePlayer {
    /// The endgame's arrival. For Watch replay, press play as the person would: from the finished
    /// board that starts at the top, and the press is heard, so a room following a TV plays too.
    /// A replay already playing is left alone, since a press would pause it. Returns whether it
    /// pressed.
    @discardableResult
    func arrive(_ opening: RoomOpening, at t: Double) -> Bool {
        guard opening == .replay, playState == .paused else { return false }
        toggle(at: t)
        return true
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension RoomChromeModel {
    /// The opening, for the endgame's one read: what the push asked, then `.room` after, so a
    /// second look (a rebuild, Reduce Motion turned off) never plays the replay again.
    public func takeOpening() -> RoomOpening {
        defer { opening = .room }
        return opening
    }
}
