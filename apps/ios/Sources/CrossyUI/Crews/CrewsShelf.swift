// What this phone remembers of an account's crews between runs: how many there were, for the blank row
// that holds their place on a cold start (docs/design/loading.md, rule 4), that the person closed the
// card for someone in no crew, and that they have answered about notifications.

import Foundation

public struct CrewsShelfStore: @unchecked Sendable {
    private let defaults: UserDefaults

    public init(_ defaults: UserDefaults = .standard) { self.defaults = defaults }

    /// How many crews the account's last visit showed. Nil where the account had none of this on.
    func count(for userId: String) -> Int? {
        defaults.object(forKey: "crews.count.\(userId)") as? Int
    }

    func remember(_ count: Int?, for userId: String) {
        defaults.set(count, forKey: "crews.count.\(userId)")
    }

    func hidesCard(for userId: String) -> Bool { defaults.bool(forKey: "crews.cardClosed.\(userId)") }

    func hideCard(for userId: String) { defaults.set(true, forKey: "crews.cardClosed.\(userId)") }

    func answeredNotifications(for userId: String) -> Bool {
        defaults.bool(forKey: "crews.notificationsAnswered.\(userId)")
    }

    func answerNotifications(for userId: String) {
        defaults.set(true, forKey: "crews.notificationsAnswered.\(userId)")
    }
}
