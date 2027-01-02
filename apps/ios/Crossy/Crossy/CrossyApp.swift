//
//  CrossyApp.swift
//  Crossy
//
//  Created by Eamon Ma on 2026-07-10.
//

import CrossyProtocol
import CrossyUI
import Foundation
import SwiftUI
import UIKit

@main
struct CrossyApp: App {
    /// For what only an application delegate is told: this phone's push token, and a notification
    /// pressed with the app closed (Notifications/CrewNotifications.swift).
    @UIApplicationDelegateAdaptor(CrossyAppDelegate.self) private var delegate

    /// The one invite a Universal Link delivered, waiting for the arrival flow to
    /// honor it (the environment carries it down to ArrivalRootView).
    @State private var pendingInvite = PendingInvite()

    /// The one puzzle a crossy://play deep link delivered (the Safari extension's "Play in
    /// Crossy"), waiting for the arrival flow to start a game from it. Its own channel down
    /// to ArrivalRootView, the PendingInvite precedent.
    @State private var pendingPlay = PendingPlay()

    /// The one room a tapped Live Activity named (crossy://room/<gameId>), waiting for the
    /// arrival flow to return to it. Its own channel, the PendingInvite precedent: the
    /// person is already a member, so it opens the room rather than joining one.
    @State private var pendingRoom = PendingRoom()

    /// The one crew's link the app was opened with (crossy://crew/<token>), waiting for the arrival
    /// flow to show it. Its own channel, the PendingInvite precedent; signed out it shows as well.
    @State private var pendingCrew = PendingCrew()

    /// The one waiting room's link the app was opened with, on the same terms as a crew's.
    @State private var pendingSlop = PendingSlop()

    /// The one magic link a Universal Link delivered (roadmap I3b), waiting for the
    /// arrival flow to complete it against the session. Its own channel, distinct from
    /// the invite, because it drives sign-in rather than a room join (the environment
    /// carries it down to ArrivalRootView, the PendingInvite precedent).
    @State private var pendingMagicLink = PendingMagicLink()

    /// How a room in a wide window is laid out, on this iPad.
    @State private var wideRoom = WideChoice()

    /// The analytics port, built once from the committed config (Analytics/). The
    /// noop when the token slot is empty or the composition is a rig (previews,
    /// labs, demo room, fixture, harness), so the capture below is safe to fire
    /// unconditionally.
    private let analytics: any Analytics

    init() {
        analytics = makeAnalytics(config: ArrivalConfig.load())
        HardwareKeyboards.areUnseen = LaunchFacts.flag("noKeyboardAttached")
        HardwareKeyboards.startLooking()
        // Once per cold launch: the App is instantiated exactly once per process,
        // so this never repeats on a foreground resume.
        analytics.capture("app_opened")
        // Evidence only (-deckClaimRefused): walk the deck claim's fail-safe, for the app
        // UI tests. False without the flag.
        DeckClaimEvidence.readsClosed = LaunchFacts.flag("deckClaimRefused")
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                // Evidence only (-deckClaimProbe): the keyboard frame the system published,
                // for the app UI tests. Mounts nothing without the flag.
                .modifier(DeckClaimProbe())
                // The appearance and the day and night looks this device chose (Settings,
                // Colours), for every screen below; a change there repaints in place.
                // `-appearance dark`, `-themeDay pink`, `-themeNight oled` and `-themesUnlocked YES`
                // on the launch line set them for a run.
                .deviceTheme()
                .wideRoom(wideRoom)
                .modifier(DeviceAppearance())
                .environment(pendingInvite)
                .environment(pendingPlay)
                .environment(pendingRoom)
                .environment(pendingCrew)
                .environment(pendingSlop)
                .environment(pendingMagicLink)
                .environment(\.analytics, analytics)
                // Every URL the app is handed goes through one router, from either handler.
                // SwiftUI delivers a tapped Universal Link to onOpenURL as a plain URL, not as
                // a browsing activity ("SwiftUI passes a Universal Link to your app directly as
                // a URL", onOpenURL's documentation; confirmed on the simulator, cold and warm).
                // The magic link used to be recognized only in the browsing-activity handler,
                // so the email link opened the app and was silently dropped. The router
                // classifies a URL the same way wherever it lands: the email magic link (https
                // /auth/confirm, or crossy://auth/confirm from the web confirm page's "Open in
                // the Crossy app"), the Safari extension's crossy://play hand-off, an invite in
                // any shape InviteScan reads (the Camera banner, the web invite gate's
                // crossy://game button), a tapped Live Activity's crossy://room, a puzzle file from another app, or nothing.
                // crossy://auth/callback is ignored:
                // ASWebAuthenticationSession owns it.
                .modifier(WindowURLs(onURL: route))
        }
        .commands { HomeCommands() }
    }

    /// Hand a URL to the arrival flow's pending channels. A magic link passes the
    /// PendingMagicLink gate, so one tap delivered to both handlers completes once.
    private func route(_ url: URL, _ files: PendingFiles) {
        // The endgame's hidden escape hatch rides any link the app is handed (ROADMAP 18.5.6):
        // endgame=0 opts this device out, endgame=1 clears it, and the link still means what it
        // otherwise means. `crossy://endgame?endgame=0` is the smallest such link.
        EndgameOptOut.apply(url)
        #if DEBUG
            // Debug builds only: `crossy://debug?pipRestLine=1` draws the line a Picture in
            // Picture window's bottom edge should rest on in a room, `=0` clears it
            // (PictureInPictureRestLineSwitch). The same kind of link-borne switch.
            PictureInPictureRestLineSwitch.apply(url)
            // `crossy://debug?liveActivityLab=1` opens the Live Activity lab, `=0` closes it.
            LiveActivityLab.apply(url)
            // `crossy://debug?partyRemote=1` opens the party remote lab, `=0` closes it.
            RoomStandInLab.apply(url)
            // `crossy://debug?floor=1` opens the floor lab, `=0` closes it.
            FloorLab.apply(url)
            // `crossy://debug?boardPictures=1` opens the lab of pictures on the board, `=0` closes it.
            PictureLab.apply(url)
            // `crossy://debug?notifications=1` brings the system's question about notifications.
            if url.absoluteString == "crossy://debug?notifications=1" {
                CrewNotifications.shared.ask()
            }
        #endif
        switch DeepLinkRouter.route(url) {
        case .magicLink(let link):
            pendingMagicLink.deliver(link)
        case .play(let puzzleId):
            pendingPlay.puzzleId = puzzleId
        case .invite(let code):
            pendingInvite.code = code
        case .room(let gameId):
            pendingRoom.gameId = gameId
        case .crew(let token):
            pendingCrew.token = token
        case .slop(let token):
            pendingSlop.token = token
        case .file(let url):
            files.urls.append(url)
        case .web(let url):
            // Opened from the app that claims it, a link goes to the browser and does not come back here.
            UIApplication.shared.open(url)
        case .ignore:
            break
        }
    }
}

/// What one window is handed. An iPad may have several, and the system gives a URL to one of them: a file is opened
/// in that one, so each window has files of its own.
private struct WindowURLs: ViewModifier {
    let onURL: (URL, PendingFiles) -> Void
    @State private var files = PendingFiles()

    func body(content: Content) -> some View {
        content
            .environment(files)
            .onOpenURL { onURL($0, files) }
            // Kept for any path that still hands over a browsing activity. Same router,
            // so the two handlers cannot disagree.
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                guard let url = activity.webpageURL else { return }
                onURL(url, files)
            }
    }
}

/// Light, Dark or System (Settings, Colours; AppearancePreference), set as every window's
/// interface style, so presented sheets follow and System hands the choice back to the device at
/// once. A SwiftUI preferredColorScheme set and then cleared left the Settings sheet in the old
/// scheme. The Live Activity, the widgets and the icon are drawn outside these windows and keep
/// following the system.
private struct DeviceAppearance: ViewModifier {
    @AppStorage(AppearancePreference.key) private var appearance = AppearancePreference.system
        .rawValue

    func body(content: Content) -> some View {
        content.onChange(of: appearance, initial: true) { _, raw in
            let style: UIUserInterfaceStyle =
                switch AppearancePreference.parse(raw) {
                case .system: .unspecified
                case .light: .light
                case .dark: .dark
                }
            for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
                for window in scene.windows { window.overrideUserInterfaceStyle = style }
            }
        }
    }
}

/// The pending invite code a Universal Link delivered, cleared the moment the
/// arrival flow consumes it (so it fires exactly once).
@MainActor
@Observable
final class PendingInvite {
    var code: String?
}

/// The pending puzzle a crossy://play deep link delivered (the Safari extension's "Play in
/// Crossy" hand-off), cleared the moment the arrival flow plays it, so it fires exactly
/// once. The PendingInvite twin on its own channel: it starts a game from a puzzle rather
/// than joining a room from a code.
@MainActor
@Observable
final class PendingPlay {
    var puzzleId: String?
}

/// The pending room a tapped Live Activity named (crossy://room/<gameId>), cleared the
/// moment the arrival flow returns to it, so it fires exactly once. The PendingInvite twin:
/// it opens a room the person already belongs to, so no join runs.
@MainActor
@Observable
final class PendingRoom {
    var gameId: String?
}

/// The pending crew's link (crossy://crew/<token>), cleared once its sheet has closed. The token is a
/// secret: it never prints, and nothing here logs it (PROTOCOL.md section 12d, "The link").
@MainActor
@Observable
final class PendingCrew {
    var token: CrewToken?
}

/// The pending link to a Slop waiting room, cleared once its sheet has closed. Its token is a secret as a
/// crew's is (PROTOCOL.md section 12e, "The link").
@MainActor
@Observable
final class PendingSlop {
    var token: SlopToken?
}

/// The puzzle files another app opened in this window, each a URL of its own however many were chosen there. Taken
/// by the arrival flow at once, signed in or out.
@MainActor
@Observable
final class PendingFiles {
    var urls: [URL] = []
}

/// The pending magic link a Universal Link or crossy://auth/confirm delivered (roadmap
/// I3b), cleared the moment the arrival flow completes it against the session (so it fires
/// exactly once). The PendingInvite twin, on its own channel because it drives sign-in, not
/// a room join. Delivery passes a gate that admits each token once: a second copy of the
/// same link (both handlers firing for one tap) would re-verify a spent token and flip a
/// fresh sign-in to failed.
@MainActor
@Observable
final class PendingMagicLink {
    var link: AuthConfirmLink?
    @ObservationIgnored private var gate = MagicLinkGate()

    func deliver(_ link: AuthConfirmLink) {
        guard gate.admit(link) else { return }
        self.link = link
    }
}
