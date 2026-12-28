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
//    - `canAsk` and `ask()`: the system's question, which it asks once in the life of the app. It
//      comes only after somebody has pressed Turn on notifications.
//    - `pending`, a press waiting for a screen: join an invitation, or open one, by its id.
//    - `pendingAsk`, a press on somebody asking about a clue (section 12h), which opens its room there.
//    - `permission` and `openSettings()`, for the one line that says notifications are off.
//

import CrossyAPI
import CrossyCopy
import CrossyProtocol
import CrossyUI
import Observation
import UIKit
import UserNotifications

@MainActor
@Observable
final class CrewNotifications: NSObject {
    static let shared = CrewNotifications(model: .shared)

    enum Permission {
        /// The system has not said yet.
        case unknown
        case notAsked
        case allowed
        /// Only iPhone Settings can change it now.
        case refused
    }

    private(set) var permission = Permission.unknown
    /// The system has never asked this phone's person.
    var canAsk: Bool { permission == .notAsked }
    /// A press the shell has still to act on. A launch from the lock screen has it before there is a
    /// screen. Whoever acts on it clears it.
    var pending: CrewNotification.Answer?
    /// The same for a clue somebody was asked about.
    var pendingAsk: AskNotification?

    private nonisolated enum Action {
        static let join = "JOIN"
        static let notNow = "NOT_NOW"
        static let mute = "MUTE_ROOM"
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
        // -i3PressJoin <invitation>, -i3PressOpen <invitation> (evidence only): a launch from the lock screen.
        pending =
            LaunchFacts.value("i3PressJoin").map { .join($0) }
            ?? LaunchFacts.value("i3PressOpen").map { .open($0) }
        // -i3NotificationsAsk (evidence only): a phone whose person has never been asked, with no account.
        if LaunchFacts.flag("i3NotificationsAsk") { permission = .notAsked }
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
        // Muting a room is done with the app closed as well, and by the phone's owner.
        let mute = UNNotificationAction(
            identifier: Action.mute, title: Copy.asking.mute.mute, options: [.authenticationRequired])
        let invitations = CrewNotification.categories.map { category in
            UNNotificationCategory(
                identifier: category, actions: [join, notNow], intentIdentifiers: [], options: [])
        }
        let ask = UNNotificationCategory(
            identifier: AskNotification.category, actions: [mute], intentIdentifiers: [], options: [])
        center.setNotificationCategories(Set(invitations + [ask]))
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
            if let gameId = model.openRoom.gameId { takeAwayAsks(in: gameId) }
            await takeAwayOldAsks()
        }
    }

    /// Bring this phone round to who is signed in and what they allow.
    private func settleAccount() async {
        guard model.isSignedIn else {
            hasAskedApple = false
            pending = nil
            pendingAsk = nil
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

    /// Somebody pressed Turn on notifications. The system asks once in the life of the app, so any
    /// later call does nothing.
    func ask() {
        guard api != nil else {
            if canAsk { permission = .allowed }
            return
        }
        guard model.isSignedIn else { return }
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

    private func answer(_ answer: CrewNotification.Answer) async {
        guard model.isSignedIn else { return }
        guard case .notNow(let id) = answer else {
            pending = answer
            return
        }
        // Answered with the app closed, and gone from Rooms by the time it is opened.
        await model.crews.notNow(id, fromNotification: true)
    }

    /// Somebody's own switch for one room. Nothing on any screen changes but the switch.
    private func mute(_ ask: AskNotification) async {
        guard model.isSignedIn, let api else { return }
        guard (try? await api.muteAsks(true, in: ask.gameId)) != nil else { return }
        model.asks.wasMuted(true, in: ask.gameId)
        if model.openRoom.gameId == ask.gameId { model.openRoom.asks?.wasMuted(true) }
    }

    // MARK: - Taking away

    private func shown() async -> [DeliveredNotification] {
        await center.deliveredNotifications().map { one in
            let payload = one.request.content.userInfo
            return DeliveredNotification(
                request: one.request.identifier, invitation: CrewNotification(payload),
                ask: AskNotification(payload))
        }
    }

    /// The person has opened the room, where the clue is marked.
    func takeAwayAsks(in gameId: String) {
        guard api != nil else { return }
        Task {
            center.removeDeliveredNotifications(
                withIdentifiers: DeliveredNotification.asks(await shown(), in: gameId))
        }
    }

    /// Home has read what waits. One that is shown for a room not among them may have come since, so the
    /// question is put again before any is taken away.
    func asksWait(in rooms: Set<String>) {
        guard api != nil else { return }
        Task {
            guard !DeliveredNotification.asks(await shown(), notIn: rooms).isEmpty else { return }
            await takeAwayOldAsks()
        }
    }

    /// Those of rooms where nothing waits any more.
    private func takeAwayOldAsks() async {
        guard model.isSignedIn, let api else { return }
        let shown = await shown()
        guard shown.contains(where: { $0.ask != nil }) else { return }
        // After what is shown was read, as below.
        guard case .value(let asks, _)? = try? await api.asks(ifNoneMatch: nil) else { return }
        let rooms = Set(asks.rooms.map(\.face.gameId))
        center.removeDeliveredNotifications(
            withIdentifiers: DeliveredNotification.asks(shown, notIn: rooms))
    }

    /// Those answered in the app, on another device or by the puzzle being over.
    private func takeAwayAnswered() async {
        guard model.isSignedIn, let api else { return }
        let shown = await shown()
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
        let payload = response.notification.request.content.userInfo
        let invitation = CrewNotification(payload)
        let answer = press.flatMap { invitation?.answer(to: $0) }
        let ask = AskNotification(payload)
        let isMuting = response.actionIdentifier == Action.mute
        let isPressed = press == .notification
        Task { @MainActor in
            if let answer { await self.answer(answer) }
            if let ask, isMuting { await self.mute(ask) }
            if let ask, isPressed, self.model.isSignedIn { self.pendingAsk = ask }
            // The system may put the app to sleep from here.
            done()
        }
    }

    /// The app in front shows its own invitation, and an ask in the room that is open is marked there. One
    /// about another room comes as it would with the app closed: a quiet one goes to the list without a word.
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
        withCompletionHandler show: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let payload = notification.request.content.userInfo
        let isInvitation = CrewNotification(payload) != nil
        let isQuiet = notification.request.content.sound == nil
        let gameId = AskNotification(payload)?.gameId
        nonisolated(unsafe) let show = show
        Task { @MainActor in
            let isOpenRoom = gameId != nil && self.model.openRoom.gameId == gameId
            guard !isInvitation, !isOpenRoom else { return show([]) }
            show(gameId != nil && isQuiet ? [.list] : [.banner, .list, .sound])
            if gameId != nil { await self.model.asks.read() }
        }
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
