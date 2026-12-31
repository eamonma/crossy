//
//  ArrivalRootView.swift
//  Crossy
//
//  The end-to-end journey's spine (EXPERIENCE.md §2): signed out shows Welcome;
//  signed in shows the shell — the system tab bar carrying two places (Rooms, Puzzles),
//  and the person's avatar at the top of Rooms opening Settings as a sheet, the account
//  button of the App Store and Music (owner ruling 2026-12-16). The bar is the
//  system's: Liquid Glass on iOS 26+ by adoption, the plain material bar on the 18
//  floor, never a hand-built imitation (DESIGN.md §4). Join with a code opens a
//  glass sheet that flows out of the button (arrival notes, DESIGN.md §4); a joined
//  or tapped room pushes inside the Rooms tab and hides the bar — the board and
//  deck own the whole screen (the full-bleed ruling). A tapped room card grows the
//  room out of that card via the system zoom navigation transition, and the pop
//  pours it back into the card (native continuity, DESIGN.md §4). Join success
//  sequences the same read: the sheet melts back into the Join capsule first, then
//  the room grows out of the capsule; the room is still the only pushed element, so
//  back from the room lands on Rooms, never on a stale code field. The kicked exit
//  (SolveScreen onExit) pops home the same way.
//

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import CrossyStudioUI
import CrossyUI
import SwiftUI
import UIKit

/// Everything the arrival flow can push. Join is a sheet now, not a push, so it is
/// no longer a route: the room is the only thing the join lands.
enum ArrivalRoute: Hashable {
    /// `opening` is how the push opened the room: as it stands, or Watch replay's replay from
    /// the top (RoomOpening). It rides the route, so it belongs to this one push.
    case room(gameId: String, opening: RoomOpening)
    /// The -i3Fixture composition's room: the loopback DemoRoom, no network.
    case fixtureRoom
    /// A crew's page, over Rooms. A room of the crew's is pushed over the page.
    case crew(String)
    /// A crew's solved puzzles round its table, over the crew's page: all of them, one, or air hockey on them. A room is
    /// pushed over them.
    case crewFloor(String, CrewFloorVisit)
    /// Asking Slop for a puzzle (PROTOCOL.md section 12e).
    case slopAsk
    /// Waiting for one. The same page is the room of the game the puzzle becomes, so that its board stays.
    case slopWait(String)
    /// One of the Studio's pages, over Puzzles (design/studio/PHONE.md). A room on a puzzle published there is
    /// pushed over them.
    case studio(StudioPage)

    var isRoom: Bool {
        switch self {
        case .crew, .crewFloor, .studio: return false
        default: return true
        }
    }
    var studioPage: StudioPage? {
        if case .studio(let page) = self { return page }
        return nil
    }
    /// It has the whole screen, the tab bar's part included.
    var isWhole: Bool {
        if case .crew = self { return false }
        return true
    }
}

extension ShellLaunch {
    /// Where this launch opens the shell: `-i3Tab puzzles|settings` (fixture demos and
    /// screenshots of a specific place; `settings` raises the Settings sheet over Rooms),
    /// absent or unrecognized lands on Rooms, the home (ShellTab and ShellLaunch, CrossyUI).
    static var current: ShellLaunch { ShellLaunch(i3Tab: LaunchFacts.value("i3Tab")) }
}

struct ArrivalRootView: View {
    @State private var model = ArrivalModel.shared
    /// The app has been out of sight since it last read the account.
    @State private var hasBeenBehind = false
    /// An invitation pressed on the lock screen, waiting for this view to act on it.
    @State private var notifications = CrewNotifications.shared
    @State private var path: [ArrivalRoute] = []
    /// The Puzzles tab's own navigation path: starting a game from a puzzle pushes
    /// the created room inside this tab, the same way an opened room card pushes
    /// inside Rooms. A per-tab path keeps a room started from Puzzles landing back on
    /// Puzzles, and its own tab bar hides while the room is up (the full-bleed ruling).
    @State private var puzzlesPath: [ArrivalRoute] = []
    /// The puzzle a crossy://play deep link preselects in the library (CrossyApp set it via
    /// PendingPlay): handed to PuzzlesScreen, which scrolls to and briefly rings that card.
    @State private var puzzlesPlayIntent: PlayIntent?
    /// Join and Settings, one at a time (ArrivalSheets), and the join sheet's zoom namespace. Settings
    /// is raised by the person's avatar at the top of Rooms (Settings is no tab); `-i3Tab settings`
    /// raises it once the shell has appeared (signedInShell's task). A Universal Link's code, when a
    /// direct join failed, opens Join with the code standing in its squares and the reason under it (no
    /// camera, so no camera prompt for a tapped link); a hand-tapped Join gets the camera. The namespace
    /// lives here, not in RoomsScreen, because the sheet is presented from this
    /// hierarchy; the button downstream stamps itself as the matching source.
    /// `-i3Join` opens it at launch (fixture demos and screenshots of the panel).
    @State private var sheets = ArrivalSheets(join: LaunchFacts.flag("i3Join"))
    @State private var tab: ShellTab = ShellLaunch.current.tab
    /// Settings was opened to read the plan.
    @State private var wantsPlan = false
    /// The legal page a footer button staged (Welcome and Settings each present
    /// from their own context): one Safari sheet per context, the URL resolved
    /// from the model's web-origin facts.
    @State private var welcomeLegal: LegalSheetItem?
    @State private var settingsLegal: LegalSheetItem?
    /// The source id that initiated the room currently being pushed (native
    /// continuity, DESIGN.md §4): a tapped card's per-room id, or the Join capsule's
    /// id on a code-join. The room destination zooms from this source, so the room
    /// grows out of the surface it was launched from and pours back into it on the
    /// pop. Deliberately never cleared on the pop: the path empties at the START of
    /// the pop (the tab-bar note below), so clearing on emptiness would flip the
    /// zoom modifier's branch and restructure the exiting room mid-animation, the
    /// very snap this zoom exists to avoid. Staleness is handled at the source
    /// instead: every push site assigns it (a card tap its card's id, a code-join
    /// the capsule's, a deep link nil for the default push, there being no visible
    /// source on screen), so no push ever inherits a stale id. Sign-out resets it
    /// with the paths. NOTE: Puzzles-tab pushes stay default (no zoom) in this PR;
    /// the puzzle card as a zoom source is a follow-up.
    @State private var roomZoomSourceID: String?
    /// The tapped card's true facts, recorded beside the path at tap time (the
    /// seeded-birth rule, DESIGN.md §4, §12), keyed by gameId exactly as
    /// `roomZoomSourceID` is: a card tap records its member stack and invite code, so
    /// the pushed room is born identity-true and the goo plays on live data. A deep
    /// link or a code-join records nothing (no card), so its room reads nil here and
    /// keeps the one-beat arrival. Cleared on sign-out with the paths and the zoom
    /// source (the room's card is gone). Keyed rather than single-slotted because two
    /// pushes can be staged in the two navigating tabs, and a stale seed must never
    /// dress the wrong room.
    @State private var roomSeeds: [String: RoomArrivalSeed] = [:]
    /// Whether each game was over, as whatever was pressed to go in said it: a card, a crew's row, a puzzle
    /// on its table. A game nothing here has spoken of has none.
    @State private var roomEndings: [String: GameEnding] = [:]
    /// A code-join staged for after the sheet melts back into the Join capsule
    /// (slice 2): join success dismisses the sheet, and the room pushes only when
    /// the sheet's dismissal completes (the sheet's .onDisappear), so the read is
    /// the sheet pouring into the capsule, then the room growing out of it.
    @State private var pendingJoinGameId: String?
    /// Who the next game is for, chosen on a crew's page or at a finish before a puzzle was.
    @State private var nextGame: NextGame?
    /// Puzzles has its New game sheet up.
    @State private var isChoosing = false
    /// The card a room pushed inside Puzzles grows from. Nil for a game started as before crews, which
    /// keeps the plain push.
    @State private var puzzlesZoomSourceID: String?
    @Namespace private var puzzleZoom
    /// The app's own question about notifications, while it is up.
    @State private var notificationAsk: NotificationReason?
    /// A crew's link put by while somebody signs in another way.
    @State private var linkWaits: CrewToken?
    /// The Slop waiting room that has become a game, and which game.
    @State private var slopGame: (waitingRoomId: String, gameId: String)?
    /// A waiting room's link put by while somebody signs in another way.
    @State private var slopLinkWaits: SlopToken?
    /// The Studio's puzzle somebody left to sign in again, and who they were.
    @State private var studioWaits: (userId: String, puzzleId: String)?
    /// The link to a room on a puzzle of the Studio's, in the system share sheet.
    @State private var studioInvite: ShareInvitePayload?
    /// A crew's link in the system share sheet.
    @State private var sharedCrewLink: SharedCrewLink?
    /// From the press that shares a crew's link to the end of its sheet: a new crew is made in between.
    @State private var isSharingCrew = false
    /// How the person came into the room they are in, where it was from their crews.
    @State private var arrival: CrewsArrival?
    /// The clue the room being pushed opens on, for somebody asked about one.
    @State private var askedAbout: (gameId: String, clue: ClueName)?
    @Namespace private var joinZoom
    /// The room push's zoom namespace, distinct from the join sheet's: room cards
    /// and the Join capsule stamp themselves as sources here, and the room
    /// destination zooms from the matching source. The namespace lives here, not in
    /// RoomsScreen, because the push lives in this hierarchy (AD-2, mirroring the
    /// join sheet's namespace ownership).
    @Namespace private var roomZoom
    /// The per-device typing settings (personal-settings slice 1), owned here so both
    /// the Settings sheet that edits them and every room that reads them share one store;
    /// a change in Settings reaches an open room live (SelectionModel re-reads the prefs
    /// closure on each keystroke). Persisted in UserDefaults, off the wire entirely.
    @State private var typingPrefs = NavigationSettingsStore()
    /// Whether iOS allows Crossy's Live Activities, for the Settings switch's third state
    /// (design/settings/UX.md, "Live Activity"). Watched while the Settings sheet is up and
    /// re-read on each foreground return, since the person changes it in iOS Settings.
    @State private var liveActivityAvailability = LiveActivityAvailability()
    /// This device's app icon (Settings > App icon), through UIApplication's alternate icons.
    @State private var appIcons = AppIconStore(port: SystemAppIcon())
    /// Display-name onboarding (docs/design/name-onboarding.md §9): on entering the
    /// signed-in shell the composition root reads `/me`; a nameless permanent account
    /// (`needsName`) gates the shell behind a light scrim and presents the onboarding sheet
    /// until a name lands. `onboardingChecked` guards the one-shot per sign-in so a
    /// re-render never re-runs the read; it resets on sign-out. The model is built when the
    /// sheet is armed, carrying the prefill and the resilient submit (R4).
    @State private var onboardingChecked = false
    @State private var showNameOnboarding = false
    @State private var onboardingModel: DisplayNameOnboardingModel?
    @Environment(\.gridGround) private var ground
    /// The invite a Universal Link delivered (CrossyApp set it via InviteScan).
    @Environment(PendingInvite.self) private var pendingInvite
    /// The puzzle a crossy://play deep link delivered (CrossyApp set it): the Safari
    /// extension's "Play in Crossy" hand-off, played here via the library's startGame.
    @Environment(PendingPlay.self) private var pendingPlay
    /// The room a tapped Live Activity named (CrossyApp set it via DeepLinkRouter): returned
    /// to here, pushed into Rooms unless it is already the room on screen.
    @Environment(PendingRoom.self) private var pendingRoom
    /// A crew's link (CrossyApp set it via DeepLinkRouter): a sheet over whatever is on screen,
    /// signed in or out.
    @Environment(PendingCrew.self) private var pendingCrew
    /// A waiting room's link, on the same terms as a crew's.
    @Environment(PendingSlop.self) private var pendingSlop
    /// The magic link a Universal Link or crossy://auth/confirm delivered (CrossyApp set
    /// it via DeepLinkRouter, roadmap I3b): completed against the session here, the PendingInvite precedent.
    @Environment(PendingMagicLink.self) private var pendingMagicLink
    /// The analytics port CrossyApp built (the noop in every rig composition, so
    /// nothing here checks). Identify and signed_in live on this view because it is
    /// the one observer of the session phase; the seam the routing already reads.
    @Environment(\.analytics) private var analytics
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if model.isSignedIn {
                signedInShell
                    // A light scrim gates the shell content while a nameless account is
                    // onboarding (§9.1), so the goal (always a name) holds; it clears the
                    // instant a name lands and the sheet dismisses. Only visible while the
                    // onboarding sheet is up.
                    .overlay {
                        if showNameOnboarding {
                            Color.black.opacity(0.18).ignoresSafeArea()
                                .allowsHitTesting(true)
                        }
                    }
                    // The one onboarding read per sign-in: on entering the shell, load
                    // /me; if the account is nameless, arm the sheet. INV-11: this runs
                    // only on a true signed-in session (the shell is shown), and a
                    // transient read failure retries with backoff rather than presenting
                    // onboarding on a maybe or signing out. Keyed on the user id so a
                    // re-sign-in as a different account re-checks.
                    .task(id: model.session.userId) { await checkOnboarding() }
                    .sheet(isPresented: $showNameOnboarding) {
                        if let onboardingModel, let userId = model.session.userId {
                            DisplayNameOnboardingSheet(
                                ground: ground,
                                userId: userId,
                                avatarUrl: model.selfProfile?.avatarUrl,
                                model: onboardingModel)
                        }
                    }
            } else {
                WelcomeScreen(
                    state: model.welcomeState,
                    onContinueApple: { Task { await model.session.signInWithApple() } },
                    onContinueDiscord: { Task { await model.session.signIn() } },
                    // The secondary methods (roadmap I3b): hisbaan rides the web leg
                    // like Discord, the email pair is the sheet's own OTP flow. Their
                    // completion flips the phase to signed in exactly as the primary
                    // buttons do, so the shell swaps in without any extra wiring here.
                    onContinueHisbaan: { Task { await model.session.continueWithHisbaan() } },
                    // The email OTP send mints an invisible Turnstile token first, then
                    // sends with it (Supabase has captcha on project-wide, so a send
                    // without a token is refused). When this build carries no site key
                    // (the fixture/unconfigured paths, or an empty plist slot) the token
                    // step is skipped and the send carries nil, exactly the pre-captcha
                    // behavior. A token-acquisition failure throws, which the sheet
                    // renders as the calm send-failure sentence.
                    sendEmailOTP: { email in
                        let token = try await captchaTokenIfNeeded()
                        try await model.session.sendEmailOTP(email: email, captchaToken: token)
                    },
                    verifyEmailOTP: { email, code in
                        try await model.session.verifyEmailOTP(email: email, code: code)
                    },
                    onOpenLegal: { welcomeLegal = legalItem(for: $0) },
                    // The hidden captcha web view, only when this build has a site key.
                    // Type-erased so CrossyUI never sees WebKit; it renders nothing until
                    // a forced interactive challenge reveals it in place.
                    captchaView: {
                        if model.turnstile.siteKey != nil {
                            AnyView(TurnstileCaptchaView(provider: model.turnstile))
                        } else {
                            AnyView(EmptyView())
                        }
                    }
                )
                .sheet(item: $welcomeLegal) { item in
                    SafariSheet(url: item.url)
                        .ignoresSafeArea()
                }
            }
        }
        .sheet(isPresented: $sheets.join) {
            joinSheet
        }
        .sheet(isPresented: showsCrewLink) { crewLinkSheet }
        .sheet(isPresented: showsSlopLink) { slopLinkSheet }
        .sheet(item: $sharedCrewLink, onDismiss: { isSharingCrew = false }) { link in
            ShareSheet(activityItems: [link.url]).presentationDetents([.medium, .large])
        }
        .sheet(item: $notificationAsk, onDismiss: { model.crews.answerNotifications() }) { reason in
            NotificationAskSheet(
                reason: reason, you: model.crews.you,
                onTurnOn: {
                    notificationAsk = nil
                    notifications.ask()
                }, onNotNow: { notificationAsk = nil })
        }
        // A push or a sheet that is still moving finishes first, and going into a room puts this off.
        .task(id: wantsNotificationAsk) {
            guard wantsNotificationAsk else { return }
            try? await Task.sleep(for: .seconds(1))
            guard !Task.isCancelled else { return }
            notificationAsk = model.crews.notificationReason
        }
        // A cold launch straight from an invite link, already signed in: the code
        // is set before this view's observers register, so honor it once on appear.
        // A restored session is likewise already signed in before this view exists,
        // so the standing user is identified here; signed_in stays reserved for the
        // observed transition below, never a relaunch or resume of a standing session.
        .task {
            if let userId = model.session.userId { analytics.identify(userId: userId) }
            honorPendingInvite()
            honorPendingPlay()
            honorPendingRoom()
            leadCrews()
            leadAsks()
            if let userId = model.session.userId {
                model.slop.expect(userId)
                model.studio.expect(userId)
            }
            honorPendingInvitation()
            honorPendingAsk()
            #if DEBUG || SLOP_FRAMES
                if FixtureSlop.opensRoom { openSlopRoom(FixtureSlop.roomId) }
                if FixtureSlop.opensAsking { askSlop() }
            #endif
            // A cold launch straight from a magic link: the link is set before this
            // view's observers register (the invite's cold-launch reasoning), so
            // complete it once on appear. AuthSession no-ops it when already signing in.
            completePendingMagicLink()
        }
        // A link arriving while the app runs.
        .onChange(of: pendingInvite.code) { honorPendingInvite() }
        .onChange(of: pendingPlay.puzzleId) { honorPendingPlay() }
        .onChange(of: pendingRoom.gameId) { honorPendingRoom() }
        .onChange(of: pendingCrew.token) { _, token in
            guard token != nil else { return }
            sheets.close()
        }
        .onChange(of: pendingSlop.token) { _, token in
            guard token != nil else { return }
            sheets.close()
        }
        .onChange(of: notifications.pending) { honorPendingInvitation() }
        .onChange(of: pendingMagicLink.link) { completePendingMagicLink() }
        .onChange(of: crewsScreen, initial: true) { _, screen in
            model.crews.stand(at: screen)
            model.asks.stand(atHome: screen == .home)
        }
        .onChange(of: scenePhase, initial: true) { _, phase in
            // Inactive is a glance at Control Centre: still in front.
            if phase != .inactive {
                model.crews.inFront(phase == .active)
                model.asks.inFront(phase == .active)
                model.plan.inFront(phase == .active)
            }
            model.studio.phase(phase)
            if phase == .background { hasBeenBehind = true }
            if phase == .active, hasBeenBehind {
                hasBeenBehind = false
                Task { await model.readFeaturesAgain() }
            }
        }
        // The Studio's own part of the stack: a page left for good lets go of what it held.
        .onChange(of: puzzlesPath) { _, path in model.studio.stand(on: path.compactMap(\.studioPage)) }
        .background { StudioFiller(model.studio) }
        .modifier(AsksWatch(model: model, notifications: notifications, onPressed: honorPendingAsk))
        .onChange(of: model.isSignedIn) { _, signedIn in
            if signedIn {
                // The one transition into signed in: an interactive sign-in
                // completing (a restored session never passes here). The person
                // becomes known and the shared-vocabulary event fires exactly once
                // per sign-in, matching web and server funnels.
                if let userId = model.session.userId { analytics.identify(userId: userId) }
                analytics.capture("signed_in")
                // Sign-in completed: honor an invite that was held while signed out
                // (the held-invite promise, EXPERIENCE.md §3).
                honorPendingInvite()
                honorPendingPlay()
                honorPendingRoom()
                if let linkWaits { pendingCrew.token = linkWaits }
                linkWaits = nil
                if let userId = model.session.userId {
                    model.slop.expect(userId)
                    model.studio.expect(userId)
                }
                if let slopLinkWaits { pendingSlop.token = slopLinkWaits }
                slopLinkWaits = nil
                comeBackToStudio()
            } else {
                // Sign-out, deletion, or a terminal refresh refusal: the identity is
                // no longer standing, so analytics forgets it too.
                analytics.reset()
                // Sign-out or deletion drops the shell; a stale pushed room (in
                // either navigating tab) or a live join sheet must not greet the next
                // sign-in.
                path.removeAll()
                puzzlesPath.removeAll()
                sheets.join = false
                // The Rooms path is empty now, so the zoom source, the recorded seeds,
                // and a staged join are stale: clear them with the paths (the room's
                // card is gone).
                roomZoomSourceID = nil
                roomSeeds.removeAll()
                askedAbout = nil
                roomEndings.removeAll()
                pendingJoinGameId = nil
                // Onboarding is per sign-in: drop the sheet and re-arm the one-shot so the
                // next sign-in (possibly a different, nameless account) checks /me afresh.
                showNameOnboarding = false
                onboardingModel = nil
                onboardingChecked = false
                model.selfProfile = nil
                model.crews.forget()
                model.slop.forget()
                model.plan.forget()
                model.studio.forget()
                model.forgetPictures()
                slopGame = nil
                nextGame = nil
                puzzlesZoomSourceID = nil
                // The selected tab is shell state too, and it survives the sign-out
                // because this view (and its `tab` @State) outlives the shell, only its
                // body swaps to Welcome. Sign-out happens FROM the Settings sheet, so
                // without this reset the next sign-in reopens Settings over a stale
                // tab instead of the home. Return both to the launch default (Rooms,
                // absent an -i3Tab rig fact), the values this view initializes them to,
                // so a re-entry always lands home.
                tab = ShellLaunch.current.tab
                sheets.settings = false
            }
        }
    }

    /// The invisible Turnstile token the OTP send needs, or nil when this build carries
    /// no site key (the fixture/unconfigured paths, or an empty plist slot): the send then
    /// runs with no token, the pre-captcha behavior. When a key is present this drives the
    /// hidden web view to mint a fresh single-use token (a challenge reveals itself in the
    /// sheet if Turnstile forces one); a failure throws, which the sheet renders as the
    /// calm send-failure sentence.
    private func captchaTokenIfNeeded() async throws -> String? {
        guard model.turnstile.siteKey != nil else { return nil }
        return try await model.turnstile.token()
    }

    /// The one onboarding read per sign-in (§9.1). Read /me with a bounded backoff retry;
    /// present the sheet iff the server reports `needsName` (R3: the trigger is the
    /// server's own answer, no client policy). INV-11: armed only by a true signed-in
    /// session (this runs inside the shell), never by a transient failure; a failed read
    /// retries a few times and then gives up quietly (the next shell entry re-checks),
    /// never signing out. Guarded so a re-render never re-onboards mid-session.
    private func checkOnboarding() async {
        guard model.session.userId != nil, !onboardingChecked else { return }
        onboardingChecked = true

        // Bounded backoff: a brand-new email sign-up hits /me the instant the shell
        // appears, so a blip must not skip onboarding. A handful of tries is plenty; if
        // all fail, the account is still nameless on the next entry and re-checks.
        var attempt = 0
        while attempt < 4 {
            if let loaded = await model.loadSelfProfile() {
                if loaded.needsName, let userId = model.session.userId {
                    armOnboarding(userId: userId)
                }
                return
            }
            attempt += 1
            try? await Task.sleep(for: .seconds(Double(attempt) * 0.6))
        }
    }

    /// Build the onboarding model (the prefill + the resilient submit) and present the
    /// sheet. The submit rides the model's digested /me write; on a confirmed save the
    /// name is adopted into selfProfile (so Settings shows it) and the sheet dismisses.
    private func armOnboarding(userId: String) {
        onboardingModel = DisplayNameOnboardingModel(
            prefill: model.onboardingPrefill(for: userId),
            submit: { name in await model.setDisplayName(name) },
            onSaved: { _ in
                // The name landed (the model already adopted it into selfProfile); drop
                // the scrim and the sheet, revealing the shell.
                showNameOnboarding = false
                onboardingModel = nil
            })
        showNameOnboarding = true
    }

    /// Honor a Universal Link's invite code. Signed in: join at once and push the
    /// room — the QR's whole point, scan the projector and land in the room. A rare
    /// failure (the room ended, or the host removed you) opens the join panel
    /// pre-filled with the code, so the reason is one tap away and never silent.
    /// Signed out: the code stays pending until sign-in flips (this runs again on
    /// that edge). Cleared on consumption, so it fires exactly once.
    private func honorPendingInvite() {
        guard model.isSignedIn, let code = pendingInvite.code else { return }
        pendingInvite.code = nil
        Task {
            switch await model.rooms.join(code: code) {
            case .success(let gameId):
                sheets.join = false
                // A deep link has no visible source on screen (the Join capsule may
                // never have shown, and no card was tapped), so the room takes the
                // default push: name no zoom source (native continuity, DESIGN.md §4).
                roomZoomSourceID = nil
                // The room pushes into the Rooms tab's own NavigationStack (`path`),
                // which the TabView renders only while Rooms is the selected tab. A scan
                // foregrounds the app wherever it stood: the system Camera's QR banner
                // opens the link from Puzzles, or with Settings up over Rooms. So close
                // Settings and select Rooms before the push. Without this the room lands
                // in a hidden stack and the scan reads as doing nothing (the reported bug).
                sheets.settings = false
                tab = .rooms
                path = [roomRoute(for: gameId)]
            case .failure(let failure):
                sheets.refused(code: code, failure)
            }
        }
    }

    /// Return to the room a tapped Live Activity named (crossy://room/<gameId>). The person
    /// is a member already, so no join runs: the room pushes into Rooms the way a deep-linked
    /// invite's does (default push, no zoom source on screen). The common tap comes from a
    /// person who backgrounded the open room, so a room already on top of the selected tab's
    /// stack stays put rather than being rebuilt. Held through sign-in when signed out (runs
    /// again on that edge), cleared on consumption so it fires exactly once.
    private func honorPendingRoom() {
        guard model.isSignedIn, let gameId = pendingRoom.gameId else { return }
        pendingRoom.gameId = nil
        let route = roomRoute(for: gameId)
        let onScreen =
            (tab == .rooms && path.last == route) || (tab == .puzzles && puzzlesPath.last == route)
            || openGame == gameId
        guard !onScreen else { return }
        sheets.close()
        roomZoomSourceID = nil
        tab = .rooms
        path = [route]
    }

    /// Act on a press on an invitation's notification (PROTOCOL.md section 12d). Its puzzle's room opens, or
    /// the waiting room of a puzzle being made, or its crew's page, or Rooms, where the invitation is or what
    /// became of it is said. A cold launch comes here before `GET /me` has answered, so the crews are told
    /// whose they are. Cleared on consumption, so it fires exactly once.
    private func honorPendingInvitation() {
        guard model.isSignedIn, let answer = notifications.pending else { return }
        notifications.pending = nil
        if let userId = model.session.userId { model.crews.expect(userId) }
        Task {
            switch answer {
            case .join(let id): await model.crews.join(invitation: id, fromNotification: true)
            case .open(let id): await model.crews.open(invitation: id)
            case .notNow(let id): await model.crews.notNow(id, fromNotification: true)
            }
        }
    }

    /// Act on a press on an ask's notification (design/solve/ASKING.md A18): in by the ask, and the room on
    /// the clue. Too late is said where the person stands.
    private func honorPendingAsk() {
        guard model.isSignedIn, let ask = notifications.pendingAsk else { return }
        notifications.pendingAsk = nil
        Task { await model.asks.open(ask.gameId, on: ask.clue) }
    }

    /// Honor a crossy://play/<id> deep link from the Safari extension's "Play in Crossy".
    /// The extension already imported the puzzle (POST /puzzles); this just lands the solver
    /// in the library where it appears, and they start a game manually from there. Puzzle
    /// import NEVER auto-starts a game: the web app enforces the manual start (nav.ts, the
    /// `?play=` preselect intent), and forking that on iOS would be wrong. Held through
    /// sign-in when signed out (runs again on that edge), cleared on consumption so it fires
    /// exactly once. Preselecting the specific card, the web's `?play=`, is a follow-up.
    private func honorPendingPlay() {
        guard model.isSignedIn, let puzzleId = pendingPlay.puzzleId else { return }
        pendingPlay.puzzleId = nil
        sheets.close()
        puzzlesPath.removeAll()
        puzzlesPlayIntent = PlayIntent(puzzleId: puzzleId)
        tab = .puzzles
    }

    /// Complete a magic link a Universal Link delivered (roadmap I3b): hand its
    /// token_hash and type to the session, which drives the same signed-in outcome the
    /// email OTP and the primary buttons do (the shell swaps in through the phase alone).
    /// Cleared on consumption so it fires exactly once. A verify failure is swallowed
    /// here: the session lands in .failed, and Welcome shows the plain retry for that phase
    /// (or, when the Continue another way sheet covers it, the sheet shows the failure
    /// itself, AnotherWayFailure). Already signing in
    /// (a code entry in flight) makes completeMagicLink a no-op, which is the honest
    /// outcome.
    private func completePendingMagicLink() {
        guard let link = pendingMagicLink.link else { return }
        pendingMagicLink.link = nil
        Task {
            try? await model.session.completeMagicLink(
                tokenHash: link.tokenHash, type: link.type)
        }
    }

    /// The signed-in shell: two tabs, named by their places. Rooms and Puzzles both
    /// navigate (a room pushes inside whichever list opened it, each with its own
    /// path). Settings is a sheet over the shell, raised by the avatar at the top of
    /// Rooms; SettingsScreen hosts its own NavigationStack (the Ledger tree,
    /// design/settings/UX.md), so its pages push within the sheet.
    private var signedInShell: some View {
        TabView(selection: $tab) {
            Tab(value: ShellTab.rooms) {
                NavigationStack(path: $path) {
                    RoomsScreen(
                        loadPage: { before in await model.rooms.loadPage(before: before) },
                        onOpenRoom: { room, opening in
                            // The tapped card is the push's zoom source: name it
                            // BEFORE appending, so the room grows out of this card
                            // and pours back into it on the pop (native continuity,
                            // DESIGN.md §4). The id matches the card's stamp exactly.
                            roomZoomSourceID = RoomZoomSource.sourceID(for: room.gameId)
                            // Record the card's true facts beside the path (the
                            // seeded-birth rule, DESIGN.md §4, §12): its member stack
                            // and invite code seed the room identity-true, so the
                            // players and share pills stand from the push's first
                            // frame and the goo plays on live data. Keyed by gameId,
                            // read at construction, cleared on sign-out.
                            roomSeeds[room.gameId] = RoomArrivalSeed(
                                members: room.members, inviteCode: room.inviteCode)
                            roomEndings[room.gameId] = GameEnding(
                                completedAt: room.completedAt, abandonedAt: room.abandonedAt)
                            arrival = nil
                            path.append(roomRoute(for: room.gameId, opening: opening))
                        },
                        onJoinWithCode: { sheets.join = true },
                        joinSheetSource: JoinSheetSource(namespace: joinZoom),
                        roomZoomSource: RoomZoomSource(namespace: roomZoom),
                        // The evidence walk (-i3AutoOpen): the first loaded room
                        // opens through the production tap seam, so a headless
                        // capture can watch the seeded birth and the goo against
                        // a live stack. Evidence only, false on every real path.
                        autoOpenFirstRoom: LaunchFacts.flag("i3AutoOpen"),
                        // The person's avatar beside the title opens Settings (no tab).
                        // The harness identity carries no person, so it draws no avatar.
                        account: model.selfIdentity,
                        onOpenSettings: { sheets.settings = true },
                        crews: crewsOnRooms,
                        asks: model.asks
                    )
                    .safeAreaInset(edge: .bottom) { planCard }
                    // The Rooms nav bar is VISIBLE but title-less now (the
                    // toolbar-adoption ruling, DESIGN.md §4): the screen keeps
                    // its in-content 32pt "Rooms" title, and the bar carries only
                    // the Join item, which goos into the room's trailing cluster
                    // across the #132 zoom push. An empty inline title claims the
                    // strip without a system title fighting the hand-set one.
                    .navigationTitle("")
                    .navigationBarTitleDisplayMode(.inline)
                    .navigationDestination(for: ArrivalRoute.self) { route in
                        // Only the Rooms tab zooms: the room grows out of the card
                        // (or the Join capsule) that launched it. The zoom is applied
                        // here, at the Rooms call site, so a Puzzles-tab push (the
                        // shared destination reused there) never inherits a Rooms
                        // source id (native continuity, DESIGN.md §4). A nil id (a
                        // deep-link push) skips the zoom for a default push.
                        //
                        // The route is the page's identity. A link or a notification can put one
                        // room where another stands, and without it the page is taken for the same
                        // one: the old room stays on screen and the new one is never opened.
                        if case .crew(let crewId) = route {
                            crewPage(crewId).id(route)
                        } else if case .crewFloor(let crewId, let comesFor) = route {
                            crewFloor(crewId, comesFor).id(route)
                        } else {
                            destination(route, pop: { popRoom() })
                                .id(route)
                                .roomZoom(
                                    from: RoomZoomSource(namespace: roomZoom),
                                    sourceID: roomZoomSourceID)
                                // A deep-link / QR push names no zoom source (roomZoomSourceID
                                // nil), so roomZoom falls back to a plain push and the hidden
                                // back button leaves the interactive pop disabled, the same
                                // bug as the Puzzles tab. Re-enable it exactly there; a card
                                // or Join-capsule push (non-nil source) keeps the zoom
                                // transition's own pop and must not be touched.
                                .background {
                                    if roomZoomSourceID == nil { InteractivePopEnabler() }
                                }
                        }
                    }
                }
                // The room owns the whole screen (the full-bleed ruling), so the bar
                // hides while anything is pushed. Keyed off the path, NOT attached to
                // the pushed room: attaching `.toolbar(.hidden, for: .tabBar)` to the
                // destination broke the FIRST push per process (the nav bar's items and
                // the interactive-pop gesture both failed to materialize until a
                // re-push warmed them, owner report 2026-07-12); keying off the path
                // here has no such race, and the path empties at the start of a button
                // pop so the bar rides that animation.
                .toolbar(path.contains(where: \.isWhole) ? .hidden : .visible, for: .tabBar)
            } label: {
                Label { Text(verbatim: Copy.shell.nav.rooms) } icon: { SquareIcon.rooms.image }
            }
            .badge(model.crews.waiting)
            Tab(value: ShellTab.puzzles) {
                NavigationStack(path: $puzzlesPath) {
                    PuzzlesScreen(
                        loadPage: { before in await model.puzzles.loadPage(before: before) },
                        startGame: { puzzle in
                            await model.puzzles.startGame(puzzleId: puzzle.puzzleId)
                        },
                        onOpenRoom: { gameId in
                            puzzlesZoomSourceID = nil
                            puzzlesPath.append(roomRoute(for: gameId))
                        },
                        playIntent: puzzlesPlayIntent,
                        crews: CrewsOnPuzzles(
                            model: model.crews, next: nextGame,
                            zoom: RoomZoomSource(namespace: puzzleZoom),
                            onStarted: { gameId, puzzleId, isForCrew in
                                nextGame = nil
                                arrival = CrewsArrival(
                                    gameId: gameId, you: model.crews.you, kind: isForCrew ? .started : .byLink,
                                    line: model.crews.takeRoomLine())
                                puzzlesZoomSourceID = RoomZoomSource.sourceID(forPuzzle: puzzleId)
                                puzzlesPath = [roomRoute(for: gameId)]
                            },
                            onSheet: { isChoosing = $0 }),
                        slop: SlopOnPuzzles(
                            slop: model.slop, onAsk: askSlop, onRoom: openSlopRoom,
                            onGame: { gameId in
                                puzzlesZoomSourceID = nil
                                puzzlesPath = [roomRoute(for: gameId)]
                            }),
                        onStudio: toStudio)
                    // The list draws its own big "Puzzles" title, so the system
                    // navigation bar stays hidden (the RoomsScreen pattern); the room
                    // hides its own bar in the destination.
                    .toolbar(.hidden, for: .navigationBar)
                    .safeAreaInset(edge: .bottom) { CrewBanner(crews: model.crews) }
                    .safeAreaInset(edge: .bottom) { planCard }
                    .navigationDestination(for: ArrivalRoute.self) { route in
                        // The Puzzles push is a plain push (no zoom transition to keep
                        // the interactive pop alive) and the room hides the back button,
                        // so the left-edge swipe-back is disabled by default. Re-enable
                        // it here (owner report 2026-07-13); the Rooms tab does not need
                        // this, its zoom push already keeps the pop.
                        if case .studio(let page) = route {
                            // It keeps the system's own back button and swipe.
                            studioPage(page).id(route)
                        } else {
                            destination(route, pop: { popPuzzlesRoom() })
                                .id(route)
                                .roomZoom(
                                    from: RoomZoomSource(namespace: puzzleZoom),
                                    sourceID: puzzlesZoomSourceID)
                                .background {
                                    if puzzlesZoomSourceID == nil { InteractivePopEnabler() }
                                }
                        }
                    }
                }
                // The room owns the whole screen (the full-bleed ruling); the bar
                // hides while a room started here is pushed, keyed off this tab's own
                // path exactly as Rooms keys off its own (and for the same first-push
                // reason: never attached to the destination).
                .toolbar(puzzlesPath.isEmpty ? .visible : .hidden, for: .tabBar)
            } label: {
                Label { Text(verbatim: Copy.shell.nav.puzzles) } icon: { SquareIcon.puzzles.image }
            }
        }
        // What a board says of the invitations: how many, on its way out.
        .environment(\.crewsWaiting, model.crews.waiting)
        // Who the next game is for is asked on Puzzles, and forgotten on leaving it.
        .onChange(of: tab) { if tab != .puzzles { nextGame = nil } }
        // The selected tab wears ink, not the system blue: chrome stays achromatic
        // (people and the destructive tone are the only color, DESIGN.md §1).
        .tint(Color(rgb: ground.tokens.ink))
        // Settings rises over the shell as a sheet, the native home of an account button's
        // destination (the App Store, Music); Done or a swipe down closes it.
        .sheet(isPresented: $sheets.settings, onDismiss: { wantsPlan = false }) {
            settingsSheet
        }
        // `-i3Tab settings` raises the sheet once the shell stands, not in the first frame:
        // presented before the shell appeared, the sheet never took the person /me loads.
        .task {
            if ShellLaunch.current.settingsOpen { sheets.settings = true }
        }
    }

    /// The join surface: the camera sheet (CodeSheet through JoinCodeScreen), grown
    /// from the Join capsule (DESIGN.md §4). A joined code stages the room, the sheet
    /// shows its closed mark for a beat and asks to be closed, and the room is made
    /// the sole pushed element once it has gone (the old push replaced the join
    /// route on the path; the sheet replaces that step exactly), so back from the
    /// room is Rooms, never a stale code. The camera's standing resolves as the
    /// sheet rises, inside the sheet's own model; scanning works in every
    /// composition (a payload is digested locally), the fixture just stubs where
    /// the join goes.
    private var joinSheet: some View {
        // A failed deep link opens this with its code standing and no camera: a
        // tapped invite must never trigger a camera prompt. A hand-tapped Join is
        // the camera sheet.
        JoinCodeScreen(
            camera: .launch,
            cursor: model.selfIdentity.map { IdentityRoster.color(for: $0.userId) },
            standing: sheets.refusal.map { (code: $0.code, failure: $0.failure) },
            onJoin: { code in
                switch await model.rooms.join(code: code) {
                case .success(let gameId):
                    // Sequence the continuity (slice 2, DESIGN.md §4): stage the room
                    // here; the sheet closes after its beat (onDone), melting back into
                    // the Join capsule, and the room pushes only when the dismissal
                    // completes (the .onDisappear below), growing out of that same
                    // capsule. Pushing while the sheet is still mid-dismiss would jolt
                    // the room over the melting sheet.
                    pendingJoinGameId = gameId
                    return nil
                case .failure(let failure):
                    return failure
                }
            },
            onDone: { sheets.join = false }
        )
        .id(sheets.refusals)
        // The sheet owns its detents, because it owns the focus that raises them:
        // the squares taking the keyboard lifts the camera sheet so the live window
        // and the squares clear the keys (camera stays live under the keyboard,
        // owner ruling). The drag indicator and the zoom source stay here, where the
        // sheet is presented.
        .presentationDragIndicator(.visible)
        .joinSheetZoom(from: JoinSheetSource(namespace: joinZoom))
        // The dismissal's completion hook (slice 2): when the sheet has fully melted
        // back into the Join capsule, push the staged room so it grows out of that
        // same capsule (native continuity, DESIGN.md §4). Naming the capsule as the
        // zoom source pairs the push to the capsule the sheet just poured into. A
        // hand dismiss with no join stages nothing, so this is a no-op there; a hand
        // dismiss during a joined code's beat opens the room just the same.
        .onDisappear {
            guard let gameId = pendingJoinGameId else { return }
            pendingJoinGameId = nil
            roomZoomSourceID = RoomZoomSource.joinCapsuleID
            path = [roomRoute(for: gameId)]
        }
    }

    /// The Settings sheet (design/settings/UX.md: the Ledger tree), its own view
    /// (SettingsSheet, below) that holds the model and reads the person in its own body.
    private var settingsSheet: some View {
        SettingsSheet(
            model: model,
            typingPrefs: typingPrefs,
            liveActivityAvailability: liveActivityAvailability,
            appIcons: appIcons,
            legal: $settingsLegal,
            legalItem: legalItem(for:),
            plan: PlanOnSettings(plan: model.plan, isWanted: wantsPlan, onOpenGame: openPlanGame),
            // Evidence only (`-settingsPage profile|reactions|solving|appIcon|account`, and
            // `colors` in debug builds; the -i3Tab pattern): open on a page so a headless
            // capture can walk the tree.
            initialPath: Self.settingsLaunchPath,
            onDone: { sheets.settings = false })
    }

    /// The `-settingsPage` evidence rig's opening path; empty on every real launch.
    private static var settingsLaunchPath: [SettingsRoute] {
        switch LaunchFacts.value("settingsPage") {
        case "profile": return [.profile]
        case "reactions": return [.reactions]
        case "solving": return [.solving]
        #if DEBUG
            case "colors": return [.colors]
        #endif
        case "appIcon": return [.appIcon]
        case "account": return [.account]
        default: return []
        }
    }

    /// Map a screen's legal intent to the model's URL (the screens hold no URLs,
    /// AD-2); the item's identity is that URL.
    private func legalItem(for page: LegalPage) -> LegalSheetItem {
        switch page {
        case .privacy: LegalSheetItem(url: model.privacyURL)
        case .terms: LegalSheetItem(url: model.termsURL)
        }
    }

    /// `pop` empties the presenting tab's path (Rooms or Puzzles), so back and the
    /// kicked exit both land on that tab's list. The room is the only pushed element
    /// in either tab (join and a start both set the path to just the room, and an
    /// opened card appended onto an empty path), so a clear is the right pop.
    @ViewBuilder
    private func destination(_ route: ArrivalRoute, pop: @escaping () -> Void) -> some View {
        switch route {
        case .room(let gameId, let opening):
            if model.liveRoomFacts != nil {
                realRoom(gameId, opening: opening, landing: nil, pop: pop)
            } else {
                // Unreachable: roomRoute(for:) only builds .room with live facts.
                DemoRoomView(
                    reactionSets: model.reactionSets, typingPrefs: typingPrefs, onBack: pop)
                    .modifier(RoomNavBarChrome())
            }
        case .crew(let crewId):
            // Only Rooms pushes one, from its own closure.
            crewPage(crewId)
        case .crewFloor(let crewId, let comesFor):
            crewFloor(crewId, comesFor)
        case .studio(let page):
            // Only Puzzles pushes one, from its own closure.
            studioPage(page)
        case .slopAsk:
            SlopAskScreen(
                slop: model.slop, plan: model.plan, crews: model.crews, crewId: nextGame?.crewId, onRoom: openSlopRoom,
                onPlan: {
                    wantsPlan = true
                    sheets.settings = true
                })
                .navigationTitle("")
                .navigationBarTitleDisplayMode(.inline)
        case .slopWait(let roomId):
            SlopWaitView(
                slop: model.slop, roomId: roomId, onLeave: pop,
                onRoom: { gameId in slopGame = (roomId, gameId) },
                room: { gameId, landing in slopRoom(gameId, landing: landing, pop: pop) })
        case .fixtureRoom:
            DemoRoomView(
                reactionSets: model.reactionSets, typingPrefs: typingPrefs, onBack: pop)
                .environment(\.crewFinish, crewFinish("fixture", CrewRoom(), title: nil))
                .modifier(RoomNavBarChrome())
        }
    }

    @ViewBuilder
    private func realRoom(
        _ gameId: String, opening: RoomOpening, landing: SlopLanding?, pop: @escaping () -> Void
    ) -> some View {
        if let facts = model.liveRoomFacts {
            RealRoomView(
                room: RealRoom(
                    apiBaseURL: facts.apiBaseURL,
                    sessionBaseURL: facts.sessionBaseURL,
                    gameId: gameId,
                    tokenProvider: model.session.tokenProvider,
                    // The tapped card's seed (the seeded-birth rule, DESIGN.md §4,
                    // §12), recorded at tap time and keyed by gameId. nil for a
                    // deep link or a code-join (no card), which keeps the one-beat
                    // arrival. RealRoom seeds the store's roster and the share
                    // payload from it before the REST fetch.
                    me: model.session.userId,
                    seed: roomSeeds[gameId],
                    ending: roomEndings[gameId] ?? .unsaid,
                    opening: opening,
                    askedAbout: askedAbout?.gameId == gameId ? askedAbout?.clue : nil,
                    navigationPrefs: { typingPrefs.navigationPrefs },
                    swipeTuning: { typingPrefs.swipeTuning },
                    outlinedMarks: { typingPrefs.outlinedBoardMarks },
                    makesRoom: { typingPrefs.makesRoom }, prefs: typingPrefs, shelf: model.pictures,
                    places: model.crews.places),
                arrival: arrival?.gameId == gameId ? arrival : nil,
                landing: landing,
                finish: { crewFinish(gameId, $0, title: $1) },
                asking: roomAsking,
                // The model's shared personal-set store (D25): the fan is born
                // wearing the synced five and follows a Settings edit live.
                reactionSets: model.reactionSets,
                onBack: pop,
                onExit: pop
            )
            .modifier(RoomNavBarChrome())
        }
    }

    // MARK: - Crews (PROTOCOL.md section 12d)

    /// A crew's link waits for the name prompt, which is a sheet as well, and closes what else is up.
    private var showsCrewLink: Binding<Bool> {
        Binding(
            get: { pendingCrew.token != nil && !showNameOnboarding && !sheets.join && !sheets.settings },
            set: { if !$0 { pendingCrew.token = nil } })
    }

    @ViewBuilder private var crewLinkSheet: some View {
        if let token = pendingCrew.token {
            CrewLinkSheet(
                token: token, crews: model.crews,
                signIn: model.isSignedIn ? nil : linkSignIn { linkWaits = token; pendingCrew.token = nil },
                onJoined: { crewId in
                    pendingCrew.token = nil
                    guard let userId = model.session.userId else { return }
                    Task {
                        await model.crews.joined(byLink: crewId, as: userId)
                        tab = .rooms
                        path = [.crew(crewId)]
                    }
                }, onClose: { pendingCrew.token = nil })
        }
    }

    /// `putBy`: they go to Welcome, and the link shows again once somebody is signed in.
    private func linkSignIn(putBy: @escaping () -> Void) -> CrewLinkSignIn {
        CrewLinkSignIn(
            isBusy: model.welcomeState == .authenticating,
            onApple: { Task { await model.session.signInWithApple() } },
            onDiscord: { Task { await model.session.signIn() } },
            // Welcome has the rest.
            onOther: putBy)
    }

    /// Where the person is, for where an invitation shows. Under a sheet no page is home: a card nobody
    /// can see has not been seen.
    private var crewsScreen: CrewsScreen {
        let isCovered =
            sheets.join || sheets.settings || showNameOnboarding || isChoosing || pendingCrew.token != nil
            || pendingSlop.token != nil || isSharingCrew
            || notificationAsk != nil
        switch tab == .rooms ? path.last : puzzlesPath.last {
        case .room(let gameId, _): return .room(gameId)
        case .fixtureRoom: return .room("fixture")
        case .crew(let crewId): return .elsewhere("crew \(crewId)", covered: isCovered)
        // It has no banner, so nothing that shows there has been seen.
        case .crewFloor(let crewId, _): return .elsewhere("floor \(crewId)", covered: true)
        case .slopAsk: return .elsewhere(CrewsScreen.slop, covered: isCovered)
        case .slopWait: return openGame.map(CrewsScreen.room) ?? .elsewhere(CrewsScreen.slop, covered: isCovered)
        // No banner over somebody making a puzzle, so nothing that shows there has been seen.
        case .studio: return .elsewhere("studio", covered: true)
        case nil:
            if tab == .rooms, !isCovered { return .home }
            return .elsewhere(tab == .rooms ? "rooms" : CrewsScreen.puzzles, covered: isCovered)
        }
    }

    /// Somebody with a reason to want notifications has not been asked, and is on Rooms or a crew's
    /// page with nothing over it, the plan's card included. Never in a room.
    private var wantsNotificationAsk: Bool {
        guard notifications.canAsk, model.crews.notificationReason != nil, scenePhase == .active else { return false }
        if planCardStands, model.plan.hasCard { return false }
        if case .crew? = path.last, tab == .rooms, case .elsewhere(_, covered: false) = crewsScreen { return true }
        return crewsScreen == .home
    }

    private var crewsOnRooms: CrewsOnRooms {
        CrewsOnRooms(
            model: model.crews,
            onOpenCrew: { path = [.crew($0)] },
            onOpenPuzzle: { crew, puzzle in Task { await model.crews.enter(puzzle, of: crew.crewId) } },
            onOpenMaking: { crew, making in Task { await model.crews.enter(making, of: crew.crewId) } },
            onStart: startPuzzle(for:))
    }

    /// Where the crews' answers lead, said once.
    private func leadCrews() {
        if let userId = model.session.userId { model.crews.expect(userId) }
        model.crews.onGo = { to, _ in
            switch to {
            case .room(let gameId): openCrewRoom(gameId)
            case .waitingRoom(let roomId): openCrewWait(roomId)
            case .crew(let crewId):
                sheets.close()
                tab = .rooms
                path = [.crew(crewId)]
            }
        }
        model.crews.onShowInvitations = {
            sheets.close()
            tab = .rooms
            path.removeAll()
        }
    }

    // MARK: - Asking about a clue (PROTOCOL.md section 12h)

    /// Where a press on an ask leads, and what else in the app hears of one, said once.
    private func leadAsks() {
        model.asks.onOpen = { gameId, clue in openAskedRoom(gameId, on: clue) }
        model.asks.onUnheard = { [openRoom = model.openRoom] gameId, clue in
            if openRoom.gameId == gameId { openRoom.asks?.release(dismissed: clue) }
        }
        model.asks.onRead = { rooms in notifications.asksWait(in: rooms) }
        model.asks.onMuted = { gameId, muted in
            if model.openRoom.gameId == gameId { model.openRoom.asks?.wasMuted(muted) }
        }
    }

    private var roomAsking: RoomAsking {
        RoomAsking(
            crews: model.crews.known, isGuest: model.selfIdentity?.isGuest == true,
            onOpen: { gameId, asks in
                askedAbout = nil
                asks.onMuted = { [weak home = model.asks] in home?.wasMuted($0, in: gameId) }
                asks.onVisited = { [weak home = model.asks] in home?.visited($0, askedAt: $1, in: gameId) }
                asks.hold(dismissed: model.asks.dismissals(in: gameId))
                asks.onDismissed = { [weak home = model.asks, weak asks, openRoom = model.openRoom] clue, askedAt in
                    // Undone from what this room said before it was left, with the room open again.
                    if let now = openRoom.asks, openRoom.gameId == gameId, now !== asks {
                        Task { await now.follow(clue, dismissedAt: askedAt) }
                    }
                    if let askedAt {
                        home?.holdDismissed(clue, askedAt: askedAt, in: gameId)
                    } else {
                        home?.releaseDismissed(clue, in: gameId)
                    }
                }
                model.openRoom.opened(gameId, asks)
                notifications.takeAwayAsks(in: gameId)
            },
            onLeave: { model.openRoom.left($0) })
    }

    /// Into the room somebody was asked in, on the clue. The room that is open already only moves there.
    private func openAskedRoom(_ gameId: String, on clue: ClueName) {
        sheets.close()
        if openGame == gameId {
            model.openRoom.asks?.land(on: clue)
            return
        }
        arrival = nil
        askedAbout = (gameId, clue)
        if tab == .puzzles {
            puzzlesZoomSourceID = nil
            puzzlesPath = [roomRoute(for: gameId)]
        } else {
            roomZoomSourceID = RoomZoomSource.sourceID(for: gameId)
            path = path.filter { !$0.isRoom } + [roomRoute(for: gameId)]
        }
    }

    private var notificationsAreRefused: Bool {
        // -i3NotificationsOff (evidence only): a phone whose person has said no.
        notifications.permission == .refused || LaunchFacts.flag("i3NotificationsOff")
    }

    private func crewPage(_ crewId: String) -> some View {
        let settings: (() -> Void)? = notificationsAreRefused ? { notifications.openSettings() } : nil
        let turnOn: (() -> Void)? = notifications.canAsk ? { notifications.ask() } : nil
        return CrewPageScreen(
            crewId: crewId, crews: model.crews, zoom: RoomZoomSource(namespace: roomZoom),
            onRoom: { openCrewRoom($0) }, onSolved: { openCrewRoom($0, solvedAt: $1) },
            onWait: openCrewWait(_:), onStart: startPuzzle(for:),
            onShare: shareCrewLink(_:), onHome: { path.removeAll() },
            onFloor: { path.append(.crewFloor($0, $1)) }, onNotificationSettings: settings, onTurnOnNotifications: turnOn
        )
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) { CrewBanner(crews: model.crews) }
    }

    private func crewFloor(_ crewId: String, _ comesFor: CrewFloorVisit) -> some View {
        CrewFloorScreen(
            crewId: crewId, crews: model.crews, comesFor: comesFor, onSolved: { openCrewRoom($0, solvedAt: $1) })
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.hidden, for: .navigationBar)
            .background(FloorPopHold())
    }

    private func shareCrewLink(_ link: @escaping () async -> URL?) {
        guard !isSharingCrew else { return }
        isSharingCrew = true
        Task {
            // Somebody who has gone back meanwhile finds the crew on Rooms.
            if let url = await link(), tab == .rooms, case .crew? = path.last {
                sharedCrewLink = SharedCrewLink(url: url)
            } else {
                isSharingCrew = false
            }
        }
    }

    /// Into a crew's room, out of the picture that was pressed where there is one on screen.
    private func openCrewRoom(_ gameId: String, solvedAt: String? = nil) {
        sheets.close()
        if let solvedAt { roomEndings[gameId] = .completed(at: solvedAt) }
        // Already in: its notification was still on the lock screen.
        if openGame == gameId { return }
        arrival = CrewsArrival(
            gameId: gameId, you: model.session.userId ?? model.crews.you, kind: .joined)
        if tab == .puzzles {
            puzzlesZoomSourceID = nil
            puzzlesPath = [roomRoute(for: gameId)]
        } else {
            roomZoomSourceID = RoomZoomSource.sourceID(for: gameId)
            path = path.filter { !$0.isRoom } + [roomRoute(for: gameId)]
        }
    }

    /// Into the waiting room of a crew's puzzle, over the page it was pressed on.
    private func openCrewWait(_ roomId: String) {
        let wait = ArrivalRoute.slopWait(roomId)
        // Two pages of one waiting room would be two of its game.
        guard tab == .rooms, puzzlesPath.last != wait else { return openSlopRoom(roomId) }
        sheets.close()
        if path.last == wait { return }
        roomZoomSourceID = nil
        path = path.filter { !$0.isRoom } + [wait]
    }

    /// What a finished room offers its people, and where that leads.
    private func crewFinish(_ gameId: String, _ room: CrewRoom, title: String?) -> CrewFinishRoom? {
        guard model.crews.isOn else { return nil }
        return CrewFinishRoom(
            crews: model.crews, gameId: gameId, title: title, room: room, onNext: choosePuzzle(for:),
            onCrew: { crewId in
                puzzlesPath.removeAll()
                tab = .rooms
                path = [.crew(crewId)]
            })
    }

    /// Back from a room: to the crew's page it was opened from, or to the list.
    private func popRoom() {
        if path.last?.isRoom == true { path.removeLast() }
    }

    /// To Puzzles, with who the game is for already chosen.
    private func startPuzzle(for crewId: String) {
        choosePuzzle(for: NextGame(crewId: crewId))
    }

    private func choosePuzzle(for next: NextGame) {
        nextGame = next
        path.removeAll()
        puzzlesPath.removeAll()
        tab = .puzzles
    }

    /// The game whose board is on the screen, if one is.
    private var openGame: String? {
        switch tab == .rooms ? path.last : puzzlesPath.last {
        case .room(let gameId, _): return gameId
        case .slopWait(let roomId): return slopGame?.waitingRoomId == roomId ? slopGame?.gameId : nil
        case .fixtureRoom, .crew, .crewFloor, .slopAsk, .studio, nil: return nil
        }
    }

    // MARK: - The plan (PROTOCOL.md section 12f)

    private var planCard: some View {
        PlanCard(plan: model.plan, stands: planCardStands) {
            puzzlesPath.removeAll()
            tab = .puzzles
        }
    }

    /// This page has room for the plan's card now.
    private var planCardStands: Bool {
        PlanCardPlace.stands(on: crewsScreen, invitations: model.crews.standing)
    }

    /// Into the room of a puzzle that was pressed in Settings, in the tab Settings stood over.
    private func openPlanGame(_ gameId: String) {
        sheets.settings = false
        if openGame == gameId { return }
        arrival = nil
        if tab == .puzzles {
            puzzlesZoomSourceID = nil
            puzzlesPath = [roomRoute(for: gameId)]
        } else {
            roomZoomSourceID = nil
            path = [roomRoute(for: gameId)]
        }
    }

    // MARK: - The Studio (design/studio/PHONE.md)

    /// The way in, for an account that has the Studio.
    private var toStudio: (() -> Void)? { model.studio.isShown ? { openStudio() } : nil }
    private func openStudio() {
        puzzlesZoomSourceID = nil
        model.studio.enter()
        puzzlesPath = [.studio(.puzzles)]
    }

    private func studioPage(_ page: StudioPage) -> some View {
        let toPuzzle = { (id: String) in puzzlesPath = [.studio(.puzzles), .studio(.puzzle(id))] }
        let ways = StudioWays(
            link: { ArrivalRoute.studio($0) }, puzzle: toPuzzle,
            room: { gameId in
                puzzlesZoomSourceID = nil
                arrival = nil
                puzzlesPath.append(roomRoute(for: gameId))
            },
            share: { studioInvite = ShareInvitePayload(url: $0, message: nil) },
            signIn: signInForStudio(_:), back: { puzzlesPath = [.studio(.puzzles)] })
        #if DEBUG
            let tools = AnyView(StudioTools(door: model.studio, open: toPuzzle))
        #else
            let tools: AnyView? = nil
        #endif
        // Only a puzzle's page shares a room, and one page alone may put the sheet up.
        var invite = Binding<ShareInvitePayload?>.constant(nil)
        if case .puzzle = page { invite = $studioInvite }
        return StudioPageView(model.studio, page, ways: ways, tools: tools).shareInviteSheet(invite: invite)
    }

    /// The server no longer takes this phone's sign-in. Their work is on the phone, under their name.
    private func signInForStudio(_ puzzleId: String) {
        guard let userId = model.session.userId else { return }
        studioWaits = (userId, puzzleId)
        Task { await model.session.signOut() }
    }
    private func comeBackToStudio() {
        defer { studioWaits = nil }
        guard let waits = studioWaits, waits.userId == model.session.userId, model.studio.isShown else { return }
        openStudio()
        puzzlesPath = [.studio(.puzzles), .studio(.puzzle(waits.puzzleId))]
        tab = .puzzles
    }

    /// Back from a room inside Puzzles: to the Studio's puzzle it was started from, or to the list.
    private func popPuzzlesRoom() {
        if puzzlesPath.dropLast().last?.studioPage != nil { puzzlesPath.removeLast() } else { puzzlesPath.removeAll() }
    }

    // MARK: - Slop (PROTOCOL.md section 12e)

    private func askSlop() {
        puzzlesZoomSourceID = nil
        tab = .puzzles
        puzzlesPath = [.slopAsk]
    }

    /// Into a waiting room. Back from it is Puzzles, where its row leads in again.
    private func openSlopRoom(_ roomId: String) {
        puzzlesZoomSourceID = nil
        sheets.close()
        tab = .puzzles
        // Two pages of one waiting room would be two of its game.
        if path.last == .slopWait(roomId) { path.removeLast() }
        if puzzlesPath != [.slopWait(roomId)] { puzzlesPath = [.slopWait(roomId)] }
    }

    @ViewBuilder
    private func slopRoom(_ gameId: String, landing: SlopLanding, pop: @escaping () -> Void) -> some View {
        #if DEBUG || SLOP_FRAMES
            if model.liveRoomFacts == nil {
                FixtureSlopRoom(landing: landing, onBack: pop)
            } else {
                realRoom(gameId, opening: .room, landing: landing, pop: pop)
            }
        #else
            realRoom(gameId, opening: .room, landing: landing, pop: pop)
        #endif
    }

    private var showsSlopLink: Binding<Bool> {
        Binding(
            get: {
                pendingSlop.token != nil && pendingCrew.token == nil && !showNameOnboarding && !sheets.join && !sheets.settings
            },
            set: { if !$0 { pendingSlop.token = nil } })
    }

    @ViewBuilder private var slopLinkSheet: some View {
        if let token = pendingSlop.token {
            SlopLinkSheet(
                token: token, slop: model.slop,
                signIn: model.isSignedIn ? nil : linkSignIn { slopLinkWaits = token; pendingSlop.token = nil },
                onJoined: { to in
                    pendingSlop.token = nil
                    switch to {
                    case .waitingRoom(let roomId): openSlopRoom(roomId)
                    case .game(let gameId):
                        guard openGame != gameId else { return }
                        puzzlesZoomSourceID = nil
                        tab = .puzzles
                        puzzlesPath = [roomRoute(for: gameId)]
                    }
                }, onClose: { pendingSlop.token = nil })
                .id(token)
        }
    }

    private func roomRoute(for gameId: String, opening: RoomOpening = .room) -> ArrivalRoute {
        model.liveRoomFacts == nil ? .fixtureRoom : .room(gameId: gameId, opening: opening)
    }
}

/// Who may be asked, and a press on the lock screen, for asking about a clue.
private struct AsksWatch: ViewModifier {
    let model: ArrivalModel
    let notifications: CrewNotifications
    let onPressed: () -> Void

    func body(content: Content) -> some View {
        content
            .onChange(of: model.isSignedIn, initial: true) { _, signedIn in
                model.asks.account(isSignedIn: signedIn)
            }
            .onChange(of: notifications.pendingAsk) { onPressed() }
    }
}

private struct SharedCrewLink: Identifiable {
    let url: URL
    var id: URL { url }
}

/// The room's navigation-bar chrome (the toolbar-adoption ruling, DESIGN.md §4).
/// The bar is VISIBLE and title-less now (the room draws no title; the board
/// bleeds to the top edge under the bar's glass items, the full-bleed
/// amendment), the SYSTEM back button hidden so OUR back item is the only way
/// out (onBack/kicked-exit semantics), and the bar transparent so it floats over
/// the board rather than owning a strip. SolveScreen supplies the items through
/// `.toolbar`; this only sets the container's disposition. The floor is iOS 18,
/// and every API here lives at 18 or has an inert older path. Internal, not
/// private: ContentView's standalone room compositions (the harness, -i2*,
/// -demoRoom) wrap in their own NavigationStack and wear this same chrome, so
/// the rigs render the identical bar the pushed room does.
struct RoomNavBarChrome: ViewModifier {
    /// The finish's titles ceremony holds the room (RoomCeremonyHoldKey): no swipe takes it away.
    @State private var ceremony = false

    func body(content: Content) -> some View {
        content
            .onPreferenceChange(RoomCeremonyHoldKey.self) { held in
                Task { @MainActor in ceremony = held }
            }
            .background(CeremonyPopHold(held: ceremony))
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            // OUR back item leads the toolbar; the system back would double it
            // (the gate rig showed two chevrons), so it is hidden here. The edge
            // swipe-back survives the hiding (device census 2026-07-12: the pop
            // machinery stays enabled and delegated); what starved it was the
            // grid claiming every touch, fixed at the edge-pop gutter
            // (CrossyGridView).
            .navigationBarBackButtonHidden(true)
            // The board runs under the bar (the full-bleed amendment): a
            // transparent bar floats its glass items over the grid instead of
            // owning the top strip. The items carry their own glass on 26 and the
            // plain material below.
            .toolbarBackground(.hidden, for: .navigationBar)
            // The tab bar is NOT hidden here: attaching `.toolbar(.hidden, for:
            // .tabBar)` to the destination broke the first push per process (the nav
            // bar's items and the swipe-back both failed to materialize until a re-push
            // warmed them, owner report 2026-07-12). The tab bar hides at the tab level
            // instead, keyed on the path (see the Rooms/Puzzles tabs above).
            // Pinch-to-close is disabled in every room (owner ruling 2026-07-12):
            // the zoom transition's pinch dismiss fought the board's own pinch-zoom
            // at the camera floor (a pinch-in meaning "zoom out" instead left the
            // room), and it is a conflict, not a preference, so there is no toggle.
            // Swipe-to-close and the leading-edge pop are untouched.
            .background(ZoomPinchDismissDisabler())
    }
}

/// Settings as the shell's sheet (design/settings/UX.md: the Ledger tree; SettingsScreen hosts
/// the sheet's own NavigationStack and its Done). A view of its own that holds the model, so its
/// body reads the person afresh whenever /me lands or changes. Sign out and a confirmed delete both
/// flip the session phase to signed out, so the shell swaps to Welcome and the sheet goes with
/// it; a delete failure renders inline on the Account page and stays retryable. The harness
/// identity (an injected token) carries no display facts, so its sheet (reachable only through
/// `-i3Tab settings`) is a quiet canvas rather than an invented person.
private struct SettingsSheet: View {
    let model: ArrivalModel
    let typingPrefs: NavigationSettingsStore
    let liveActivityAvailability: LiveActivityAvailability
    let appIcons: AppIconStore
    @Binding var legal: LegalSheetItem?
    let legalItem: (LegalPage) -> LegalSheetItem
    let plan: PlanOnSettings
    let initialPath: [SettingsRoute]
    let onDone: () -> Void

    /// This device's Live Activity switch, read here for its sweep: turning it off ends every
    /// island at once, including an orphan no open room owns (each open room's own island host
    /// also unregisters its push token).
    @AppStorage(LiveActivityPreference.key) private var liveActivityOn =
        LiveActivityPreference.defaultValue
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.gridGround) private var ground

    var body: some View {
        if let identity = model.selfIdentity {
            SettingsScreen(
                identity: identity,
                typingPrefs: typingPrefs,
                appVersion: model.appVersion,
                appBuild: model.appBuild,
                onSignOut: {
                    Task {
                        await model.crews.sendLeavings()
                        await model.session.signOut()
                    }
                },
                onDeleteAccount: {
                    await model.crews.whileDeleting { await model.deleteAccount() }
                },
                // The Profile page's name editor: PATCH /me digested to the typed outcome
                // the row keys on. On success the model adopts the canonical name into
                // selfProfile too, so the identity stays consistent across the shell.
                onSaveDisplayName: { name in await model.setDisplayName(name) },
                // The Reactions page (D25): the model's ONE shared store, the same
                // instance every room's fan reads, so an edit here reaches an open room
                // live. The save is PATCH /me digested to the typed outcome; the model
                // mirrors a saved canonical set into the store itself.
                reactionSets: model.reactionSets,
                onSaveReactionSet: { set in await model.setReactionSet(set) },
                onOpenLegal: { legal = legalItem($0) },
                // The Live Activity switch's third state: off in iOS Settings, with a row
                // that opens Crossy's own page there.
                liveActivitySystemEnabled: liveActivityAvailability.systemEnabled,
                onOpenSystemSettings: {
                    guard let url = URL(string: UIApplication.openSettingsURLString) else {
                        return
                    }
                    UIApplication.shared.open(url)
                },
                appIcons: appIcons,
                plan: plan,
                initialPath: initialPath,
                onDone: onDone)
                .sheet(item: $legal) { item in
                    SafariSheet(url: item.url)
                        .ignoresSafeArea()
                }
                .task { await liveActivityAvailability.watch() }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active { liveActivityAvailability.refresh() }
                }
                .onChange(of: liveActivityOn) { _, on in
                    if !on { SolveActivityController.endEveryActivity() }
                }
        } else {
            Color(rgb: ground.tokens.canvas)
                .ignoresSafeArea()
        }
    }
}
