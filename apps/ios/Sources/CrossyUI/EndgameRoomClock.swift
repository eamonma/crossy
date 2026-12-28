// What the endgame tells the room around it (design/post-game/ENDGAME-SURFACE.md section 6).
// Paper sets no head line of its own: the room's time pill is its clock. While the replay is away
// from the finished board the pill shows the playhead's solve time, ticking as the replay runs; at
// rest it shows the room's final time as it always has. The room's clue list opens on the word
// open in Story. Both travel up from the endgame's forms as preferences, so the room reads them
// without the endgame knowing the room.

import CrossyCopy
import CrossyProtocol
import Observation
import SwiftUI

/// The replay's moment, for the room's time pill: the playhead's solve clock in whole seconds,
/// and the squares in place then, for the pill's spoken value.
public struct EndgameReplayClock: Equatable, Sendable {
    public let seconds: Int
    public let placed: Int
    public let total: Int

    public init(seconds: Int, placed: Int, total: Int) {
        self.seconds = seconds
        self.placed = placed
        self.total = total
    }

    /// The pill's reading of one frame of the play, or nil where the pill keeps the room's final
    /// time: at rest on the finished board, and while a word is open in Story (the board shows the
    /// finished board then, the word replaying on it). During play, and paused or scrubbed away
    /// from the end, it is the playhead's.
    public static func reading(
        playing: Bool, pos: Double, count: Int, wordOpen: Bool, clock: Double, placed: Int,
        total: Int
    ) -> EndgameReplayClock? {
        guard !wordOpen else { return nil }
        guard playing || pos < Double(count) - 1e-9 else { return nil }
        return EndgameReplayClock(
            seconds: Int(max(0, clock).rounded(.down)), placed: placed, total: total)
    }

    /// What the pill shows: the replay's clock in the pill's own digits, else the final time.
    public static func shown(final: String, replay: EndgameReplayClock?) -> String {
        replay.map { AmbientClock.display(seconds: $0.seconds) } ?? final
    }

    /// The pill's spoken value during the replay: the moment the board shows, as the board's own
    /// label says it, the clock and the squares in place.
    public var spoken: String {
        Copy.endgame.board.moment(
            time: EndgameSentences.clockDigits(Double(seconds)), placed: placed, total: total)
    }

    public static func spokenValue(_ replay: EndgameReplayClock?) -> String? { replay?.spoken }

    /// The play button's spoken hint: how long the replay plays from the top, or once it is under
    /// way how long is left. The line Paper's head used to print.
    public static func playHint(underWay: Bool, length: Double, left: Double) -> String {
        underWay
            ? Copy.endgame.play.left(time: EndgameSentences.clockDigits(left.rounded(.up)))
            : Copy.endgame.play.length(time: EndgameSentences.clockDigits(length.rounded(.up)))
    }
}

/// The replay's moment as the room holds it. It changes on most frames of a play or a scroll through the log,
/// and the pill alone reads it, so the pill alone is drawn again.
@MainActor @Observable
final class EndgameReplayReading {
    var now: EndgameReplayClock?
}

/// The replay's moment, from the endgame up to the room's time pill.
struct EndgameReplayClockKey: PreferenceKey {
    static let defaultValue: EndgameReplayClock? = nil
    static func reduce(value: inout EndgameReplayClock?, nextValue: () -> EndgameReplayClock?) {
        value = nextValue() ?? value
    }
}

/// The word open in the endgame, from the endgame up to the room's clue list.
struct EndgameOpenWordKey: PreferenceKey {
    static let defaultValue: EndgameClue? = nil
    static func reduce(value: inout EndgameClue?, nextValue: () -> EndgameClue?) {
        value = nextValue() ?? value
    }
}
