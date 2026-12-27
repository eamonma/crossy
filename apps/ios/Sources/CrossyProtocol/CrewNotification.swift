// An invitation as a notification on this phone (PROTOCOL.md section 12d, "Notifications"), read as
// vectors/crews/notification.json says: which invitation it is, what a press on it does, and which of those
// on the lock screen have been answered. What the system does with all this is the app target's.

import Foundation

public struct CrewNotification: Sendable, Equatable {
    public enum Kind: Sendable, Equatable {
        case puzzle(gameId: String)
        /// A puzzle that is still being made.
        case wait(waitingRoomId: String)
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

    /// The categories that give one its two buttons, Join and Not now. A puzzle being made has its own, so
    /// that a build from before there were any shows no buttons it could not answer.
    public static let categories = ["INVITATION", "WAIT_INVITATION"]
    public var category: String {
        if case .wait = kind { return Self.categories[1] }
        return Self.categories[0]
    }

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
        switch invitation["kind"] as? String {
        case "puzzle":
            guard let gameId = invitation["gameId"] as? String else { return nil }
            self.init(id: id, kind: .puzzle(gameId: gameId), crewId: crewId)
        case "wait":
            guard let roomId = invitation["waitingRoomId"] as? String else { return nil }
            self.init(id: id, kind: .wait(waitingRoomId: roomId), crewId: crewId)
        case "crew": self.init(id: id, kind: .crew, crewId: crewId)
        default: return nil
        }
    }

    /// Nil for no answer. Swiping one away is not one, and tells the server nothing.
    public func answer(to press: Press) -> Answer? {
        switch (press, kind) {
        case (.join, _), (.notification, .puzzle), (.notification, .wait): return .join(id)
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
    /// Nil for one that asks about no clue.
    public let ask: AskNotification?

    public init(request: String, invitation: CrewNotification?, ask: AskNotification? = nil) {
        self.request = request
        self.invitation = invitation
        self.ask = ask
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
