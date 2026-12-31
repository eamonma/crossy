// The way into the Studio for the account that is signed in: whether it is shown, and what there is of it
// while somebody is inside. It is the only part of the Studio that is there before the Studio is opened, and
// it reads and asks for nothing by itself.
//
// Who sees it is who the website links to it: a full account with the `studio` feature (ANALYTICS.md, "The
// Studio"). The website also opens by its address, for any full account. The app has no address, so for
// everybody else there is no trace of it.

import CrossyStudioAccount
import CrossyStudioDesk
import Foundation
import Observation
import SwiftUI

/// What the app gives the Studio.
public struct StudioPorts {
    /// One maker's puzzles in their account, and publishing them.
    let account: (String) -> any AccountPort & PublishingPort
    /// Where this phone keeps the makers' puzzles.
    let folder: URL
    /// The desk's program, the word list and the definitions. Read when a puzzle opens, and not before.
    let files: () -> StudioFiles
    /// Asks for time to finish with the app behind another. Call what this answers when it is over.
    let stayAwake: () -> () -> Void

    public init(
        account: @escaping (String) -> any AccountPort & PublishingPort, folder: URL,
        files: @escaping () -> StudioFiles, stayAwake: @escaping () -> () -> Void
    ) {
        self.account = account
        self.folder = folder
        self.files = files
        self.stayAwake = stayAwake
    }
}

@MainActor
@Observable
public final class StudioDoor {
    /// Whoever is signed in may make puzzles, so there is a way in to draw.
    public private(set) var isShown = false
    /// While somebody is in the Studio, and after that until what they left is sent or cannot be.
    public private(set) var home: StudioHome?

    /// Nil: this build has nowhere to keep puzzles.
    @ObservationIgnored private let ports: StudioPorts?
    @ObservationIgnored private let signedIn: () -> String?
    @ObservationIgnored private let store: UserDefaults
    @ObservationIgnored private let heard = Heard()
    /// Who puzzles are kept for. It is there with the Studio closed as well: an account being deleted is
    /// marked before the request goes, and only a fresh sign-in takes the mark away.
    @ObservationIgnored private var session: StudioSession
    @ObservationIgnored private var isInFront = true

    /// What `GET /me` last said, and of whom.
    @MainActor private final class Heard { var profile: StudioSession.Profile? }

    /// `signedIn` is who is signed in at that moment.
    public init(ports: StudioPorts?, signedIn: @escaping () -> String?, store: UserDefaults = .standard) {
        self.ports = ports
        self.signedIn = signedIn
        self.store = store
        session = Self.session(signedIn, heard, store)
    }

    private static func session(_ signedIn: @escaping () -> String?, _ heard: Heard, _ store: UserDefaults) -> StudioSession {
        StudioSession(account: signedIn, profile: { heard.profile }, store: store)
    }
    /// A session hears of an account once, so what is new about one takes a new session.
    private func hearAgain() {
        guard home == nil else { return session.look() }
        session = Self.session(signedIn, heard, store)
    }

    // MARK: Who is here

    /// `GET /me` has answered. The same rule as the server's: the feature, and never a guest.
    public func account(_ userId: String, features: [String], isGuest: Bool) {
        let mayStart = features.contains("studio") && !isGuest
        heard.profile = StudioSession.Profile(account: userId, mayStart: mayStart)
        hearAgain()
        isShown = ports != nil && mayStart
    }
    /// Signed in, and `GET /me` has not answered. What it said the last time stands until it does.
    public func expect(_ userId: String) {
        guard heard.profile == nil else { return }
        session.look()
        isShown = ports != nil && session.now.account == userId && session.now.mayStart
    }
    /// Signed out. What was open is on the phone, under its maker's name.
    public func forget() {
        heard.profile = nil
        isShown = false
        home?.leave()
        home?.forget()
        session.look()
    }
    /// Before the request that deletes the account goes, so nothing of the account's goes beside it.
    public func isDeleting(_ userId: String) { session.isDeleting(userId) }
    /// The server never accepted that request.
    public func isNotDeleting(_ userId: String) { session.isNotDeleting(userId) }

    // MARK: In and out

    /// Somebody presses the way in. Call this before a page of the Studio's is shown.
    public func enter() {
        guard let ports else { return }
        if home == nil {
            let made = StudioHome(ports, session)
            made.onOver = { [weak self, weak made] in
                guard let self, home === made else { return }
                home = nil
                // What was said of the account during the visit.
                hearAgain()
            }
            home = made
        }
        home?.comeIn(isInFront: isInFront)
    }
    /// The Studio's pages that are on the stack now, whatever stands over them.
    public func stand(on pages: [StudioPage]) {
        if pages.isEmpty { home?.leave() } else { home?.stand(on: pages) }
    }
    public func phase(_ phase: ScenePhase) {
        isInFront = phase == .active
        home?.phase(phase)
    }
}

public enum StudioPage: Hashable, Sendable {
    case puzzles
    case trash
    case puzzle(String)
}
