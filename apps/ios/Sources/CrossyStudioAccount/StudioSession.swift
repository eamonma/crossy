// Whether the Studio keeps puzzles in an account, decided here and nowhere else: from who is signed in, the
// features `GET /me` names for them, and whether that account is being deleted on this phone. The server
// decides again on every call. The twin of apps/web/src/studio/account/session.ts and of
// apps/web/src/identity/deletingAccount.ts.
import Foundation

@MainActor
public final class StudioSession: SessionSource {
    /// What `GET /me` said, and of whom.
    public struct Profile: Sendable {
        let account: String
        let mayStart: Bool

        /// `mayStart`: the account has the Studio's feature, and is a full one.
        public init(account: String, mayStart: Bool) {
            self.account = account
            self.mayStart = mayStart
        }
    }

    /// Whether an account being deleted has been signed out here since. If so, a session of its own is a
    /// fresh one.
    private enum Mark: String {
        case signedIn
        case signedOut
    }

    public let changed = Listeners()
    private let account: () -> String?
    private let profile: () async -> Profile?
    private let store: UserDefaults?
    /// What `/me` has said since the app started. What it said last time stands until then, so an app
    /// that starts offline still knows.
    private var heard: [String: Bool] = [:]
    private var marks: [String: Mark]
    private var asking: String?
    private var told = MakerSession.nobody

    private static let mayStart = "studio.mayStart"
    private static let deleting = "studio.deletingAccounts"

    /// `account` is who is signed in at this moment. `profile` is nil when it could not be asked.
    public init(
        account: @escaping () -> String?, profile: @escaping () async -> Profile?,
        store: UserDefaults?
    ) {
        self.account = account
        self.profile = profile
        self.store = store
        let kept = store?.dictionary(forKey: Self.deleting) as? [String: String] ?? [:]
        marks = kept.compactMapValues(Mark.init)
        see()
        told = now
        ask()
    }

    public var now: MakerSession {
        guard let account = account() else { return .nobody }
        return MakerSession(
            account: account, mayStart: heard[account] ?? remembered.contains(account),
            isPaused: marks[account] != nil)
    }

    /// Someone may have signed in or out.
    public func look() {
        see()
        tell()
        ask()
    }

    /// A moment when a question that got no answer may get one.
    public func moment(_ moment: Moment) {
        if moment != .tick { ask() }
    }

    /// Tell only of a difference.
    private func tell() {
        guard now != told else { return }
        told = now
        changed.tell()
    }

    private var remembered: [String] { store?.stringArray(forKey: Self.mayStart) ?? [] }

    private func ask() {
        guard let account = account(), heard[account] == nil, asking != account else { return }
        asking = account
        Task {
            let profile = await profile()
            asking = nil
            guard let profile else { return }  // Asked again when it may work.
            heard[profile.account] = profile.mayStart
            let others = remembered.filter { $0 != profile.account }
            store?.set(others + (profile.mayStart ? [profile.account] : []), forKey: Self.mayStart)
            tell()
        }
    }

    // MARK: - An account being deleted on this phone

    /// Before the request goes, so nothing of the account's is sent beside it. It stands when the request
    /// fails, since a deletion that failed may have partly happened.
    public func isDeleting(_ account: String) { mark(account, .signedIn) }

    /// The answer said the request was never accepted.
    public func isNotDeleting(_ account: String) { mark(account, nil) }

    private func mark(_ account: String, _ mark: Mark?) {
        marks[account] = mark
        store?.set(marks.mapValues(\.rawValue), forKey: Self.deleting)
        tell()
    }

    /// A fresh sign-in ends it: the account is there.
    private func see() {
        let here = account()
        for (account, mark) in marks {
            if account != here {
                if mark != .signedOut { self.mark(account, .signedOut) }
            } else if mark == .signedOut {
                self.mark(account, nil)
            }
        }
    }
}
