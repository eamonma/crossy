//
//  CrewNotifications.swift
//  Crossy
//
//  Invitations as notifications on this iPhone (PROTOCOL.md section 12d, "Notifications"): the
//  system's side of it. What a notification says of an invitation, what a press on one does and
//  which are answered is CrossyProtocol's CrewNotification; which account this phone is sent
//  notifications for is CrossyAPI's PushRegistrar. Both are tested there. Here is only what needs
//  UserNotifications and UIKit.
//
//  The crews screens meet this in three places:
//    - `askAfterFirstCrew()`, once somebody has made or joined a crew. Nothing else asks for
//      permission.
//    - `pending`, a press waiting for a screen: join an invitation, or open one, by its id.
//    - `permission` and `openSettings()`, for the one line that says notifications are off.
//

import CrossyAPI
import CrossyCopy
import CrossyProtocol
import Observation
import UIKit
import UserNotifications

@MainActor
@Observable
final class CrewNotifications: NSObject {
    static let shared = CrewNotifications(model: .shared)

    enum Permission {
        case notAsked
        case allowed
        /// Only iPhone Settings can change it now.
        case refused
    }

    private(set) var permission = Permission.notAsked
    /// A press the shell has still to act on. A launch from the lock screen has it before there is a
    /// screen. Whoever acts on it clears it.
    var pending: CrewNotification.Answer?

    private enum Action {
        static let join = "JOIN"
        static let notNow = "NOT_NOW"
    }

    @ObservationIgnored private let model: ArrivalModel
    /// Nil in a composition with no account of its own (fixtures, the harness): nothing here runs.
    @ObservationIgnored private let api: CrossyAPIClient?
    @ObservationIgnored private let registrar: PushRegistrar?
    @ObservationIgnored private let center = UNUserNotificationCenter.current()
    /// Apple has been asked for this phone's token since somebody signed in.
    @ObservationIgnored private var hasAskedApple = false

    private init(model: ArrivalModel) {
        self.model = model
        if model.session is RealArrivalSession, let facts = model.liveRoomFacts {
            let api = CrossyAPIClient(
                baseURL: facts.apiBaseURL, tokenProvider: model.session.tokenProvider)
            self.api = api
            registrar = Self.host.map { host in
                PushRegistrar(
                    store: SystemKeychain(),
                    register: { await api.registerDevice($0, environment: host) },
                    forget: { await api.forgetDevice($0) })
            }
        } else {
            api = nil
            registrar = nil
        }
        super.init()
    }

    /// Which of Apple's hosts takes this build's tokens, by how it was signed. A simulator has no
    /// profile, and Apple's sandbox is what it is given.
    private static let host: LiveActivityEnvironment? = {
        #if targetEnvironment(simulator)
            return .sandbox
        #else
            let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision")
            // One that is there and cannot be read says nothing, which is not that there is none.
            return PushSigning.host(profile: url.map { (try? Data(contentsOf: $0)) ?? Data() })
        #endif
    }()

    // MARK: - The app's life

    /// Before launching ends, so a press that launched the app finds somebody to take it.
    func start() {
        guard api != nil else { return }
        center.delegate = self
        // Join opens the app, where the room or the crew is. Not now is answered with the app closed.
        // It asks for the phone's owner, so nobody else answers for them, and because a phone that has
        // not been unlocked since it was turned on cannot read who is signed in.
        let join = UNNotificationAction(
            identifier: Action.join, title: Copy.notifications.join, options: [.foreground])
        let notNow = UNNotificationAction(
            identifier: Action.notNow, title: Copy.notifications.notNow,
            options: [.authenticationRequired])
        center.setNotificationCategories([
            UNNotificationCategory(
                identifier: CrewNotification.category, actions: [join, notNow],
                intentIdentifiers: [], options: [])
        ])
        NotificationCenter.default.addObserver(
            self, selector: #selector(cameToFront),
            name: UIApplication.didBecomeActiveNotification, object: nil)
        watchAccount()
        Task { await settleAccount() }
    }

    /// Who is signed in changes in many ways, and the session's own phase knows all of them.
    private func watchAccount() {
        withObservationTracking {
            _ = model.isSignedIn
        } onChange: { [weak self] in
            Task { @MainActor in
                self?.watchAccount()
                await self?.settleAccount()
            }
        }
    }

    @objc private func cameToFront() {
        registrar?.again()
        Task {
            await settleAccount()
            await takeAwayAnswered()
        }
    }

    /// Bring this phone round to who is signed in and what they allow.
    private func settleAccount() async {
        guard model.isSignedIn else {
            hasAskedApple = false
            pending = nil
            registrar?.signedOut()
            // Heard by iOS at once, whether or not the server hears.
            UIApplication.shared.unregisterForRemoteNotifications()
            center.removeAllDeliveredNotifications()
            return
        }
        switch await center.notificationSettings().authorizationStatus {
        case .notDetermined: permission = .notAsked
        case .denied: permission = .refused
        default: permission = .allowed
        }
        // Signed out while the system was answering.
        guard model.isSignedIn else { return }
        if permission != .allowed {
            hasAskedApple = false
            registrar?.signedOut()
        } else if !hasAskedApple {
            hasAskedApple = true
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    func gave(_ token: Data) {
        guard model.isSignedIn, permission == .allowed else { return }
        registrar?.signedIn(token: PushToken(token))
    }

    /// No token this time. The next time the app is in front it asks again.
    func gaveNoToken() { hasAskedApple = false }

    // MARK: - Permission

    /// Somebody has just made or joined a crew, and it worked. The system asks once in the life of
    /// the app, so any later call does nothing.
    func askAfterFirstCrew() {
        guard api != nil, model.isSignedIn else { return }
        Task {
            guard await center.notificationSettings().authorizationStatus == .notDetermined else {
                return
            }
            // Never a number on the icon: nobody could clear it from the lock screen.
            _ = try? await center.requestAuthorization(options: [.alert, .sound])
            await settleAccount()
        }
    }

    /// This app's own page in iPhone Settings.
    func openSettings() {
        guard let url = URL(string: UIApplication.openNotificationSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }

    // MARK: - Answers

    /// Join an invitation. Answers the room to open, or nil for a crew or for one that is over. The
    /// crews screens have words for each, and take this over with `CrewsModel.join(invitation:)`.
    func join(_ invitationId: String) async -> String? {
        guard case .game(let game)? = try? await api?.joinInvitation(invitationId) else {
            return nil
        }
        return game.gameId
    }

    private func answer(_ answer: CrewNotification.Answer) async {
        guard model.isSignedIn else { return }
        guard case .notNow(let id) = answer else {
            pending = answer
            return
        }
        // Lost with the network away: the invitation still waits on Rooms.
        try? await api?.markInvitation(id, .passed)
    }

    // MARK: - Taking away

    /// Those answered in the app, on another device or by the puzzle being over.
    private func takeAwayAnswered() async {
        guard model.isSignedIn, let api else { return }
        let shown = await center.deliveredNotifications().map { one in
            DeliveredNotification(
                request: one.request.identifier,
                invitation: CrewNotification(one.request.content.userInfo))
        }
        guard shown.contains(where: { $0.invitation != nil }) else { return }
        // After what is shown was read, so one that arrives meanwhile is not taken for answered.
        guard case .list(let list, _)? = try? await api.invitations(ifNoneMatch: nil) else { return }
        let waiting = Set(list.waiting.map(\.invitation.invitationId))
        center.removeDeliveredNotifications(
            withIdentifiers: DeliveredNotification.answered(shown, waiting: waiting))
    }
}

extension CrewNotifications: UNUserNotificationCenterDelegate {
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
        withCompletionHandler done: @escaping () -> Void
    ) {
        let press: CrewNotification.Press? =
            switch response.actionIdentifier {
            case UNNotificationDefaultActionIdentifier: .notification
            case UNNotificationDismissActionIdentifier: .dismissal
            case Action.join: .join
            case Action.notNow: .notNow
            default: nil
            }
        let invitation = CrewNotification(response.notification.request.content.userInfo)
        let answer = press.flatMap { invitation?.answer(to: $0) }
        Task { @MainActor in
            if let answer { await self.answer(answer) }
            // The system may put the app to sleep from here.
            done()
        }
    }

    /// The app in front shows its own invitation.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler show: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let isInvitation = CrewNotification(notification.request.content.userInfo) != nil
        show(isInvitation ? [] : [.banner, .list, .sound])
    }
}

/// The three things only an application delegate is told. SwiftUI keeps the scenes.
final class CrossyAppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        CrewNotifications.shared.start()
        return true
    }

    func application(
        _ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data
    ) {
        CrewNotifications.shared.gave(token)
    }

    func application(
        _ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error
    ) {
        CrewNotifications.shared.gaveNoToken()
    }
}
