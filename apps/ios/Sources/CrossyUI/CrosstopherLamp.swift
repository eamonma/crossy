// The room's lamp: Crosstopher's gold cell. He watches the gold, someone else's move; while the
// room is reconnecting there is no one's move to watch, so the cell goes grey, and it relights when
// the room is back. He stays asleep throughout. Never on a screen's first connect: the lamp goes
// out only in a room this screen has seen live. The Swift twin of
// apps/web/src/crosstopher/roomLamp.ts, held to vectors/crosstopher/lamp-fold.json and
// room-lamp.json. Pure over observed states and the clock the caller passes (the RoomWeather
// pattern), so the grace pins headlessly.

import CrossyStore
import Foundation

public enum RoomLampState: String, Equatable, Sendable {
    case lit
    case out
}

public struct RoomLamp: Equatable, Sendable {
    /// A drop shorter than this never reaches the lamp: an edge proxy cycle recovers in about
    /// 200 ms, so the mark never blinks for one.
    public static let graceSeconds: TimeInterval = 0.6

    /// Whether this screen has seen the room live, folded over its sync states.
    public static func observe(seenLive: Bool, _ sync: SyncState) -> Bool {
        seenLive || sync == .live
    }

    /// The lamp for a sync state, with no grace. A resync over a live socket is catching up, not
    /// reconnecting.
    public static func lamp(seenLive: Bool, _ sync: SyncState) -> RoomLampState {
        seenLive && sync == .reconnecting ? .out : .lit
    }

    private let grace: TimeInterval
    private var seen = false
    /// When the current drop began, while one runs. A reconnecting during it does not restart it.
    private var dropSince: Date?

    public init(grace: TimeInterval = RoomLamp.graceSeconds) {
        self.grace = grace
    }

    /// The room's sync state, every time it changes.
    public mutating func feed(_ sync: SyncState, now: Date) {
        seen = Self.observe(seenLive: seen, sync)
        if Self.lamp(seenLive: seen, sync) == .lit {
            dropSince = nil
        } else if dropSince == nil {
            dropSince = now
        }
    }

    /// The room is gone: lit, and the next room starts fresh.
    public mutating func leave() {
        seen = false
        dropSince = nil
    }

    public func state(at now: Date) -> RoomLampState {
        guard let since = dropSince else { return .lit }
        // A hair of slack so a clock that lands on the grace by sums of steps still counts it.
        return now.timeIntervalSince(since) >= grace - 1e-6 ? .out : .lit
    }

    /// When the lamp would next change by time alone, or nil. The view schedules one redraw there.
    public func nextChange(after now: Date) -> Date? {
        guard let since = dropSince, state(at: now) == .lit else { return nil }
        return since.addingTimeInterval(grace)
    }
}
