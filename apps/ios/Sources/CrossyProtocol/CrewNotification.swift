// An invitation as a notification on this phone (PROTOCOL.md section 12d, "Notifications"), read as
// vectors/crews/notification.json says: which invitation it is, what a press on it does, and which of those
// on the lock screen have been answered. What the system does with all this is the app target's.

import Foundation

public struct CrewNotification: Sendable, Equatable {
    public enum Kind: Sendable, Equatable {
        case puzzle(gameId: String)
        /// The question whether to join a crew.
        case crew
    }

    /// What the person did with it.
    public enum Press: Sendable, Equatable {
        /// The notification itself.
        case notification
        case join
        case notNow
        /// Swiped away or cleared.
        case dismissal
    }

    public enum Answer: Sendable, Equatable {
        /// Join, and go where that leads.
        case join(String)
        /// Show the invitation, which the person has not answered.
        case open(String)
        case notNow(String)
    }

    /// The category that gives it its two buttons.
    public static let category = "INVITATION"

    /// The invitation's own.
    public let id: String
    public let kind: Kind
    public let crewId: String

    public init(id: String, kind: Kind, crewId: String) {
        self.id = id
        self.kind = kind
        self.crewId = crewId
    }

    /// Nil for a notification that is not an invitation this app can answer. A newer server's kind is one of
    /// those, and pressing it opens the app and nothing more.
    public init?(_ payload: [AnyHashable: Any]) {
        guard let invitation = payload["invitation"] as? [String: Any],
            let id = invitation["id"] as? String, let crewId = invitation["crewId"] as? String
        else { return nil }
        switch (invitation["kind"] as? String, invitation["gameId"] as? String) {
        case ("puzzle", let gameId?):
            self.init(id: id, kind: .puzzle(gameId: gameId), crewId: crewId)
        case ("crew", _): self.init(id: id, kind: .crew, crewId: crewId)
        default: return nil
        }
    }

    /// Nil for no answer. Swiping one away is not one, and tells the server nothing.
    public func answer(to press: Press) -> Answer? {
        switch (press, kind) {
        case (.join, _), (.notification, .puzzle): return .join(id)
        case (.notification, .crew): return .open(id)
        case (.notNow, _): return .notNow(id)
        case (.dismissal, _): return nil
        }
    }
}

/// One notification of this app's that the system still shows.
public struct DeliveredNotification: Sendable, Equatable {
    /// The system's name for it.
    public let request: String
    /// Nil for one that is no invitation.
    public let invitation: CrewNotification?

    public init(request: String, invitation: CrewNotification?) {
        self.request = request
        self.invitation = invitation
    }

    /// The ones to take away: invitations that no longer wait, answered here or anywhere else. `waiting`
    /// has to have been read after `shown`, or one that arrived in between would be taken for answered.
    public static func answered(
        _ shown: [DeliveredNotification], waiting: Set<String>
    ) -> [String] {
        shown.filter { one in
            guard let invitation = one.invitation else { return false }
            return !waiting.contains(invitation.id)
        }.map(\.request)
    }
}
