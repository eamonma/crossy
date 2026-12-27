// An ask as a notification on this phone (PROTOCOL.md section 12h, "On a phone"), read as
// vectors/asks/notification.json says: which room and which clue. Its words are Apple's to show, as they
// came. What the system does with all this is the app target's.

import Foundation

public struct AskNotification: Sendable, Equatable {
    /// The category that gives one its button, `asking.mute.mute`.
    public static let category = "CLUE_ASK"

    public let gameId: String
    public let clue: ClueName

    public init(gameId: String, clue: ClueName) {
        self.gameId = gameId
        self.clue = clue
    }

    /// Nil for a notification that is no ask.
    public init?(_ payload: [AnyHashable: Any]) {
        guard let ask = payload["ask"] as? [String: Any], let gameId = ask["gameId"] as? String,
            let clue = ask["clue"] as? [String: Any], let number = clue["number"] as? Int,
            let direction = (clue["direction"] as? String).flatMap(Direction.init(rawValue:))
        else { return nil }
        self.init(gameId: gameId, clue: ClueName(number: number, direction: direction))
    }
}

extension DeliveredNotification {
    /// A room's own, to take away when its person opens the room.
    public static func asks(_ shown: [DeliveredNotification], in gameId: String) -> [String] {
        shown.filter { $0.ask?.gameId == gameId }.map(\.request)
    }

    /// Those of rooms where nothing waits any more. `rooms` has to have been read after `shown`, or one that
    /// arrived in between would be taken for answered.
    public static func asks(_ shown: [DeliveredNotification], notIn rooms: Set<String>) -> [String] {
        shown.filter { one in one.ask.map { !rooms.contains($0.gameId) } ?? false }.map(\.request)
    }
}
